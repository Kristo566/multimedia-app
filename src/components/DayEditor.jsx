import { useState } from 'react'
import { supabase } from '../supabase.js'
import Modal from './Modal.jsx'

export default function DayEditor({ day, focus, defaultDate, onClose, onSaved }) {
  const [date, setDate] = useState(day?.tanggal ?? defaultDate)
  const [heading, setHeading] = useState(day?.judul ?? '')
  const [note, setNote] = useState(day?.catatan ?? '')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  async function save(e) {
    e.preventDefault()
    setBusy(true); setErr('')
    const payload = { tanggal: date, judul: heading.trim() || null, catatan: note.trim() || null }
    const { error } = day
      ? await supabase.from('hari').update(payload).eq('id', day.id)
      : await supabase.from('hari').insert(payload)
    if (error) {
      setErr(error.code === '23505' ? 'Tanggal itu sudah ada di jadwal.' : error.message)
      setBusy(false)
    } else onSaved()
  }

  return (
    <Modal title={day ? 'Edit hari' : 'Tambah hari'} onClose={onClose}>
      <form onSubmit={save} className="form">
        <div className="grid2 eq">
          <label>Tanggal<input type="date" value={date} onChange={(e) => setDate(e.target.value)} required /></label>
          <label><span>Judul hari <span className="opt">opsional</span></span><input value={heading} onChange={(e) => setHeading(e.target.value)} /></label>
        </div>
        <label><span>Catatan hari ini <span className="opt">opsional</span></span>
          <textarea rows={4} autoFocus={focus === 'catatan'} value={note} onChange={(e) => setNote(e.target.value)} />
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
