import { useState } from 'react'
import { supabase } from '../supabase.js'
import Modal from './Modal.jsx'

export default function HariEditor({ hari, fokus, defaultTanggal, onClose, onSaved }) {
  const [tanggal, setTanggal] = useState(hari?.tanggal ?? defaultTanggal)
  const [judul, setJudul] = useState(hari?.judul ?? '')
  const [catatan, setCatatan] = useState(hari?.catatan ?? '')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  async function simpan(e) {
    e.preventDefault()
    setBusy(true); setErr('')
    const payload = { tanggal, judul: judul.trim() || null, catatan: catatan.trim() || null }
    const { error } = hari
      ? await supabase.from('hari').update(payload).eq('id', hari.id)
      : await supabase.from('hari').insert(payload)
    if (error) {
      setErr(error.code === '23505' ? 'Tanggal itu sudah ada di jadwal.' : error.message)
      setBusy(false)
    } else onSaved()
  }

  return (
    <Modal title={hari ? 'Edit hari' : 'Tambah hari'} onClose={onClose}>
      <form onSubmit={simpan} className="form">
        <div className="grid2 eq">
          <label>Tanggal<input type="date" value={tanggal} onChange={(e) => setTanggal(e.target.value)} required /></label>
          <label>Judul hari <span className="opt">opsional</span><input value={judul} onChange={(e) => setJudul(e.target.value)} placeholder="mis. Adven 2, Malam Natal" /></label>
        </div>
        <label>Catatan hari ini <span className="opt">opsional</span>
          <textarea rows={4} autoFocus={fokus === 'catatan'} value={catatan} onChange={(e) => setCatatan(e.target.value)}
            placeholder={'mis. Req tidak bisa: Helen, Nathan\nBaju: putih · Gladi resik jam 5 sore'} />
          <span className="hint">Tampil di kartu hari pada jadwal, dan bisa dibaca semua orang.</span>
        </label>
        {err && <p className="err">{err}</p>}
        <div className="actions">
          <button type="button" className="btn" onClick={onClose}>Batal</button>
          <button className="btn primary" disabled={busy}>{busy ? 'Menyimpan...' : 'Simpan'}</button>
        </div>
      </form>
    </Modal>
  )
}
