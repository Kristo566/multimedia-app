import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../supabase.js'
import { useAuth } from '../auth.jsx'
import { BIDANG } from '../lib.js'
import Modal from '../components/Modal.jsx'
import Avatar from '../components/Avatar.jsx'
import Select from '../components/Select.jsx'
import { useDialog } from '../components/Dialog.jsx'

function PetugasForm({ item, onClose, onSaved }) {
  const [nama, setNama] = useState(item?.nama ?? '')
  const [bidang, setBidang] = useState(item?.bidang ?? [])
  const [aktif, setAktif] = useState(item?.aktif ?? true)
  const [err, setErr] = useState('')
  const toggle = (b) => setBidang(bidang.includes(b) ? bidang.filter((x) => x !== b) : [...bidang, b])

  async function simpan(e) {
    e.preventDefault()
    const payload = { nama: nama.trim(), bidang, aktif }
    const { error } = item
      ? await supabase.from('petugas').update(payload).eq('id', item.id)
      : await supabase.from('petugas').insert(payload)
    if (error) setErr(error.code === '23505' ? 'Nama petugas sudah ada.' : error.message)
    else onSaved()
  }
  return (
    <Modal title={item ? 'Edit petugas' : 'Tambah petugas'} onClose={onClose}>
      <form className="form" onSubmit={simpan}>
        <label>Nama<input value={nama} onChange={(e) => setNama(e.target.value)} required /></label>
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

  // Tanpa setLoading(true): memuat ulang setelah simpan tidak mengosongkan daftar, jadi posisi gulir tetap
  const muat = useCallback(async () => {
    const { data, error } = await supabase.from('petugas').select('*').order('nama')
    if (error) setErr(error.message)
    setList(data ?? []); setLoading(false)
  }, [])
  useEffect(() => { muat() }, [muat])

  async function hapus(p) {
    if (!(await dlg.confirm({ title: `Hapus ${p.nama}?`, message: 'Posisi yang ia isi di jadwal akan menjadi kosong. Lebih aman: nonaktifkan saja lewat Edit.', confirmLabel: 'Hapus', danger: true }))) return
    const { error } = await supabase.from('petugas').delete().eq('id', p.id)
    if (error) await dlg.alert({ title: 'Gagal menghapus', message: error.message }); else muat()
  }

  const tampil = list.filter((p) => (!bidang || p.bidang?.includes(bidang)) && p.nama.toLowerCase().includes(cari.toLowerCase()))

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
              {tampil.map((p) => (
                <tr key={p.id} className={p.aktif ? '' : 'zero'}>
                  <td><span className="namecell"><Avatar nama={p.nama} size={28} /><strong>{p.nama}</strong>{!p.aktif && <span className="badge">nonaktif</span>}</span></td>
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
              ))}
            </tbody>
          </table>
        </div>
      )}
      {edit && <PetugasForm item={edit.item} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); muat() }} />}
    </div>
  )
}
