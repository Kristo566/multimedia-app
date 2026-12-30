import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../supabase.js'
import { useAuth } from '../auth.jsx'
import { BIDANG, nomorLokal, nomorWa } from '../lib.js'
import Modal from '../components/Modal.jsx'
import Avatar from '../components/Avatar.jsx'
import Select from '../components/Select.jsx'
import MenuAksi from '../components/MenuAksi.jsx'
import Ringkasan from '../components/Ringkasan.jsx'
import { useDialog } from '../components/Dialog.jsx'

// data: baris data_petugas milik item; bisaData = false bila tabelnya belum ada (migrasi belum dijalankan)
function PetugasForm({ item, data, bisaData, onClose, onSaved }) {
  const [lengkap, setLengkap] = useState(data?.nama_lengkap ?? '')
  const [wa, setWa] = useState(nomorLokal(data?.wa)) // tanpa 62; awalan +62 tampil di depan kotak
  // Petugas baru yang sudah tersimpan tapi data tambahannya gagal: simpan ulang tidak membuat duplikat
  const [idBaru, setIdBaru] = useState(null)
  const [nama, setNama] = useState(item?.nama ?? '')
  const [bidang, setBidang] = useState(item?.bidang ?? [])
  const [aktif, setAktif] = useState(item?.aktif ?? true)
  const [err, setErr] = useState('')
  const toggle = (b) => setBidang(bidang.includes(b) ? bidang.filter((x) => x !== b) : [...bidang, b])

  async function simpan(e) {
    e.preventDefault()
    if (wa && !/^8\d{7,11}$/.test(wa)) return setErr('Nomor WhatsApp tidak valid. Contoh: 81234567890.')
    const payload = { nama: nama.trim(), bidang, aktif }
    const id = item?.id ?? idBaru
    const { data: baris, error } = id
      ? await supabase.from('petugas').update(payload).eq('id', id).select('id').single()
      : await supabase.from('petugas').insert(payload).select('id').single()
    if (error) return setErr(error.code === '23505' ? 'Nama petugas sudah ada.' : error.message)
    if (!item) setIdBaru(baris.id)
    if (bisaData) {
      const { error: e2 } = await supabase.from('data_petugas').upsert({
        petugas_id: baris.id, nama_lengkap: lengkap.trim() || null, wa: wa ? nomorWa(wa) : null,
      })
      if (e2) return setErr(e2.message)
    }
    onSaved()
  }
  return (
    <Modal title={item ? 'Edit petugas' : 'Tambah petugas'} onClose={onClose}>
      <form className="form" onSubmit={simpan}>
        <label>{bisaData ? 'Nama panggilan' : 'Nama'}<input value={nama} onChange={(e) => setNama(e.target.value)} required /></label>
        {bisaData ? (
          <>
            <label>Nama lengkap<input value={lengkap} onChange={(e) => setLengkap(e.target.value)} /></label>
            <label>Nomor WhatsApp
              <span className="wa-input">
                <span aria-hidden="true">+62</span>
                <input type="tel" inputMode="numeric" value={wa} onChange={(e) => setWa(nomorLokal(e.target.value))} placeholder="81234567890" aria-label="Nomor WhatsApp, sesudah +62" />
              </span>
            </label>
            <p className="hint">Nama lengkap dan WhatsApp hanya terlihat admin.</p>
          </>
        ) : <p className="hint">Untuk nama lengkap dan WhatsApp, jalankan supabase/migrasi_data_petugas.sql.</p>}
        <div>
          <div className="lbl">Bidang <span className="opt">boleh lebih dari satu</span></div>
          <div className="chips">
            {BIDANG.map((b) => (
              <label key={b} className={'chip' + (bidang.includes(b) ? ' on' : '')}>
                <input type="checkbox" checked={bidang.includes(b)} onChange={() => toggle(b)} />{b}
              </label>
            ))}
          </div>
        </div>
        <label className="switch-row">
          <span><b>Aktif</b><small>Muncul di pilihan petugas saat menyusun jadwal</small></span>
          <span className="switch"><input type="checkbox" checked={aktif} onChange={(e) => setAktif(e.target.checked)} /><span className="track" /></span>
        </label>
        {err && <p className="err">{err}</p>}
        <div className="actions">
          <button type="button" className="btn" onClick={onClose}>Batal</button>
          <button className="btn primary">Simpan</button>
        </div>
      </form>
    </Modal>
  )
}

export default function Petugas() {
  const { isAdmin } = useAuth()
  const dlg = useDialog()
  const [list, setList] = useState([])
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState('')
  const [edit, setEdit] = useState(null)
  const [bidang, setBidang] = useState('')
  const [cari, setCari] = useState('')
  const [tambahan, setTambahan] = useState(null) // { petugas_id: data_petugas }; null = tidak tersedia
  const [saringWa, setSaringWa] = useState('') // '' | 'belum' | 'sudah'

  // Tanpa setLoading(true): memuat ulang setelah simpan tidak mengosongkan daftar, jadi posisi gulir tetap
  const muat = useCallback(async () => {
    const { data, error } = await supabase.from('petugas').select('*').order('nama')
    if (error) setErr(error.message)
    if (isAdmin) {
      const d = await supabase.from('data_petugas').select('*')
      setTambahan(d.error ? null : Object.fromEntries(d.data.map((x) => [x.petugas_id, x])))
    } else setTambahan(null)
    setList(data ?? []); setLoading(false)
  }, [isAdmin])
  useEffect(() => { muat() }, [muat])

  async function hapus(p) {
    if (!(await dlg.confirm({ title: `Hapus ${p.nama}?`, message: 'Posisi yang ia isi di jadwal akan menjadi kosong. Lebih aman: nonaktifkan saja lewat Edit.', confirmLabel: 'Hapus', danger: true }))) return
    const { error } = await supabase.from('petugas').delete().eq('id', p.id)
    if (error) await dlg.alert({ title: 'Gagal menghapus', message: error.message }); else muat()
  }

  const adaWa = (p) => Boolean(tambahan?.[p.id]?.wa)
  // Hitungan WA hanya untuk yang aktif: itu yang perlu ditagih
  const aktif = list.filter((p) => p.aktif)
  const belumWa = aktif.filter((p) => !adaWa(p)).length
  const tampil = list.filter((p) => (!tambahan || !saringWa || (p.aktif && (saringWa === 'sudah') === adaWa(p))) && (!bidang || p.bidang?.includes(bidang)) && `${p.nama} ${tambahan?.[p.id]?.nama_lengkap ?? ''}`.toLowerCase().includes(cari.trim().toLowerCase()))

  return (
    <div>
      <div className="page-head">
        <div>
          <div className="eyebrow">Tim multimedia</div>
          <h1 className="h1">Petugas <span>{tampil.length}</span></h1>
        </div>
        <div className="head-right ptg-filter">
          <input className="search" placeholder="Cari nama..." value={cari} onChange={(e) => setCari(e.target.value)} />
          <Select className="sel-filter" value={bidang} onChange={setBidang} highlight={!!bidang} aria-label="Filter bidang"
            options={[{ value: '', label: 'Semua bidang' }, ...BIDANG.map((b) => ({ value: b, label: b }))]} />
          {tambahan && <Select className="sel-filter" value={saringWa} onChange={setSaringWa} highlight={!!saringWa} aria-label="Filter no. WA"
            options={[{ value: '', label: 'Semua no. WA' }, { value: 'belum', label: 'Belum ada WA' }, { value: 'sudah', label: 'Sudah ada WA' }]} />}
          {isAdmin && <button className="btn primary" onClick={() => setEdit({ item: null })}>+ Tambah petugas</button>}
        </div>
      </div>
      {err && <p className="err">{err}</p>}
      {!loading && tambahan && (
        <Ringkasan items={[
          { n: aktif.length - belumWa, label: 'sudah ada no. WA' },
          { n: belumWa, label: 'belum', tone: belumWa ? 'warn' : 'ok' },
          // Supaya jumlahnya cocok dengan angka di judul
          ...(list.length > aktif.length ? [{ n: list.length - aktif.length, label: 'nonaktif' }] : []),
        ]} />
      )}
      {loading ? <p className="muted">Memuat...</p> : tampil.length === 0 ? <div className="card empty">Tidak ada petugas yang cocok.</div> : (
        <div className="card flush">
          <table className="list tabel-petugas">
            <thead><tr><th>Nama</th><th>Bidang</th>{tambahan && <th>No. WA</th>}{isAdmin && <th></th>}</tr></thead>
            <tbody>
              {tampil.map((p) => {
                const x = tambahan?.[p.id]
                return (
                <tr key={p.id} className={p.aktif ? '' : 'zero'}>
                  <td><span className="namecell"><Avatar nama={p.nama} size={28} /><span className="ptg-nama"><strong>{p.nama}</strong></span>{!p.aktif && <span className="badge">nonaktif</span>}</span></td>
                  <td>{p.bidang?.map((b) => <span className={"tag t-" + b.toLowerCase()} key={b}>{b}</span>)}
                    {tambahan && <span className={'ptg-wa hp' + (x?.wa ? ' ada' : '')}>{x?.wa ? '✓ WA' : '○ Belum ada WA'}</span>}</td>
                  {tambahan && <td className="wa"><span className={'ptg-wa' + (x?.wa ? ' ada' : '')}>{x?.wa ? '✓ WA terisi' : '○ Belum ada WA'}</span></td>}
                  {isAdmin && (
                    <td className="act">
                      {/* HP: aksi diringkas jadi satu tombol ⋯ */}
                      <span className="ptg-menu"><MenuAksi judul={p.nama} items={[
                        { label: 'Edit', onClick: () => setEdit({ item: p }) },
                        { label: 'Hapus', danger: true, onClick: () => hapus(p) },
                      ]} /></span>
                      <div className="btns">
                        <button className="btn small" onClick={() => setEdit({ item: p })}>Edit</button>
                        <button className="btn small ghost danger" onClick={() => hapus(p)}>Hapus</button>
                      </div>
                    </td>
                  )}
                </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      {edit && <PetugasForm item={edit.item} data={tambahan?.[edit.item?.id]} bisaData={tambahan !== null} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); muat() }} />}
    </div>
  )
}
