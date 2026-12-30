import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../supabase.js'
import { useAuth } from '../auth.jsx'
import { BIDANG, nomorLokal, nomorWa, tanggalPendek, toISO } from '../lib.js'
import Modal from '../components/Modal.jsx'
import Avatar from '../components/Avatar.jsx'
import Select from '../components/Select.jsx'
import { useDialog } from '../components/Dialog.jsx'

// data: baris data_petugas milik item; bisaData = false bila tabelnya belum ada (migrasi belum dijalankan)
function PetugasForm({ item, data, bisaData, onClose, onSaved }) {
  const [lengkap, setLengkap] = useState(data?.nama_lengkap ?? '')
  const [wa, setWa] = useState(nomorLokal(data?.wa)) // tanpa 62; awalan +62 tampil di depan kotak
  const [mulai, setMulai] = useState(data?.cuti_mulai ?? '')
  const [sampai, setSampai] = useState(data?.cuti_sampai ?? '')
  const [cuti, setCuti] = useState(Boolean(data?.cuti_mulai))
  const [lahir, setLahir] = useState(data?.tanggal_lahir ?? '')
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
    if (cuti && !(mulai && sampai)) return setErr('Isi tanggal mulai dan sampai, atau matikan Cuti.')
    if (cuti && sampai < mulai) return setErr('Tanggal akhir cuti harus sama atau sesudah tanggal mulai.')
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
        cuti_mulai: cuti ? mulai : null, cuti_sampai: cuti ? sampai : null,
        // Tidak dikirim bila tidak berubah, supaya simpan tetap jalan sebelum migrasi kolom ini dijalankan
        ...(lahir !== (data?.tanggal_lahir ?? '') && { tanggal_lahir: lahir || null }),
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
            <label>Tanggal ulang tahun<input type="date" value={lahir} max={toISO(new Date())} onChange={(e) => setLahir(e.target.value)} /></label>
            <label className="switch-row">
              <span><b>Cuti</b><small>Dianggap tidak bisa selama masa cuti</small></span>
              <span className="switch"><input type="checkbox" checked={cuti} onChange={(e) => setCuti(e.target.checked)} /><span className="track" /></span>
            </label>
            {cuti && (
              <div className="grid2">
                <label>Dari<input type="date" value={mulai} onChange={(e) => setMulai(e.target.value)} /></label>
                <label>Sampai<input type="date" value={sampai} min={mulai || undefined} onChange={(e) => setSampai(e.target.value)} /></label>
              </div>
            )}
            <p className="hint">Nama lengkap, WhatsApp, ulang tahun, dan cuti hanya terlihat admin.</p>
          </>
        ) : <p className="hint">Untuk nama lengkap, WhatsApp, dan cuti, jalankan supabase/migrasi_data_petugas.sql.</p>}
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

  const tampil = list.filter((p) => (!bidang || p.bidang?.includes(bidang)) && `${p.nama} ${tambahan?.[p.id]?.nama_lengkap ?? ''}`.toLowerCase().includes(cari.trim().toLowerCase()))
  const hariIni = toISO(new Date())

  return (
    <div>
      <div className="page-head">
        <div>
          <div className="eyebrow">Tim multimedia</div>
          <h1 className="h1">Petugas <span>{tampil.length}</span></h1>
        </div>
        <div className="head-right">
          <input className="search" placeholder="Cari nama..." value={cari} onChange={(e) => setCari(e.target.value)} />
          <Select className="sel-filter" value={bidang} onChange={setBidang} highlight={!!bidang} aria-label="Filter bidang"
            options={[{ value: '', label: 'Semua bidang' }, ...BIDANG.map((b) => ({ value: b, label: b }))]} />
          {isAdmin && <button className="btn primary" onClick={() => setEdit({ item: null })}>+ Tambah petugas</button>}
        </div>
      </div>
      {err && <p className="err">{err}</p>}
      {loading ? <p className="muted">Memuat...</p> : (
        <div className="card flush">
          <table className="list">
            <thead><tr><th>Nama</th><th>Bidang</th>{isAdmin && <th></th>}</tr></thead>
            <tbody>
              {tampil.map((p) => {
                const x = tambahan?.[p.id]
                return (
                <tr key={p.id} className={p.aktif ? '' : 'zero'}>
                  <td><span className="namecell"><Avatar nama={p.nama} size={28} /><span className="ptg-nama"><strong>{p.nama}</strong>{x?.cuti_sampai >= hariIni && <small className="cuti">Cuti {tanggalPendek(x.cuti_mulai)} – {tanggalPendek(x.cuti_sampai)}</small>}</span>{!p.aktif && <span className="badge">nonaktif</span>}</span></td>
                  <td>{p.bidang?.map((b) => <span className={"tag t-" + b.toLowerCase()} key={b}>{b}</span>)}</td>
                  {isAdmin && (
                    <td className="act">
                      <div className="btns">
                        <button className="btn small" onClick={() => setEdit({ item: p })}>Edit</button>
                        <button className="btn small danger" onClick={() => hapus(p)}>Hapus</button>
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
