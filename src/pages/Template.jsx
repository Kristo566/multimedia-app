import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../supabase.js'
import { useAuth } from '../auth.jsx'
import { SKILLS, timeList, joinTimes, timeMinutes } from '../lib.js'
import Modal from '../components/Modal.jsx'
import PositionEditor from '../components/PositionEditor.jsx'
import { useDialog } from '../components/Dialog.jsx'

function TemplateForm({ item, positionList, onClose, onSaved }) {
  const dlg = useDialog()
  const [name, setName] = useState(item?.nama ?? '')
  const [times, setTimes] = useState(() => { const l = timeList(item?.jam); return l.length ? l : [''] })
  const [rows, setRows] = useState(item?.posisi ?? [])
  const [err, setErr] = useState('')
  const setTimeAt = (i, v) => setTimes(times.map((x, k) => (k === i ? v : x)))
  const removeTime = (i) => setTimes(times.length > 1 ? times.filter((_, k) => k !== i) : [''])

  async function save(e) {
    e.preventDefault()
    const content = times.map((j) => j.trim()).filter(Boolean)
    if (content.some((j) => timeMinutes(j) === 99999)) return setErr('Format jam harus HH.MM, contoh 06.00.')
    const payload = { nama: name.trim(), jam: joinTimes(content) || null, posisi: rows.map((r) => ({ posisi: r.posisi, utama: !!r.utama })) }
    const { error } = item
      ? await supabase.from('template_sesi').update(payload).eq('id', item.id)
      : await supabase.from('template_sesi').insert(payload)
    if (error) return setErr(error.code === '23505' ? 'Nama template sudah ada.' : error.message)
    if (item && payload.nama !== item.nama) await renameSessions(item.nama, payload.nama)
    onSaved()
  }

  // Nama sesi di jadwal adalah salinan, jadi tawarkan untuk ikut mengganti sesi bernama lama
  async function renameSessions(previous, fresh) {
    const { count, error } = await supabase.from('sesi').select('id', { count: 'exact', head: true }).eq('nama', previous)
    if (error || !count) return
    const ok = await dlg.confirm({
      title: 'Ganti juga nama sesi di jadwal?',
      message: `Ada ${count} sesi bernama "${previous}" di jadwal. Ganti semuanya menjadi "${fresh}"?`,
      items: ['Petugas dan posisi di sesi tersebut tidak berubah', 'Berlaku untuk semua bulan'],
      confirmLabel: 'Ganti nama', cancelLabel: 'Biarkan',
    })
    if (!ok) return
    const { error: e2 } = await supabase.from('sesi').update({ nama: fresh }).eq('nama', previous)
    if (e2) await dlg.alert({ title: 'Gagal mengganti nama sesi', message: e2.message })
  }
  return (
    <Modal title={item ? 'Edit template' : 'Tambah template'} onClose={onClose} wide>
      <form className="form" onSubmit={save}>
        <label>Nama template<input value={name} onChange={(e) => setName(e.target.value)} required /></label>
        <div>
          <div className="lbl">Jam bawaan <span className="opt">bisa lebih dari satu</span></div>
          <div className="jam-edit">
            {times.map((j, i) => (
              <span className="jam-input" key={i}>
                <input value={j} onChange={(e) => setTimeAt(i, e.target.value)} inputMode="numeric" placeholder="06.00" aria-label={`Jam ${i + 1}`}
                  pattern="\s*\d{1,2}[.:]\d{2}\s*" title="Format HH.MM, contoh 06.00" />
                {(times.length > 1 || j) && <button type="button" className="btn ghost small" aria-label="Hapus jam" title="Hapus jam" onClick={() => removeTime(i)}>✕</button>}
              </span>
            ))}
            <button type="button" className="btn small" onClick={() => setTimes([...times, ''])}>+ Jam</button>
          </div>
        </div>
        <div className="section">
          <div className="section-head"><div className="section-title">Posisi<span className="count">{rows.length}</span></div></div>
          <PositionEditor rows={rows} setRows={setRows} positionList={positionList} volunteers={[]} />
        </div>
        {err && <p className="err">{err}</p>}
        <div className="actions">
          <button type="button" className="btn" onClick={onClose}>Batal</button>
          <button className="btn primary">Simpan</button>
        </div>
      </form>
    </Modal>
  )
}

function PositionForm({ item, onClose, onSaved }) {
  const [name, setName] = useState(item?.nama ?? '')
  const [skill, setSkill] = useState(item?.bidang ?? [])
  const [err, setErr] = useState('')
  const toggle = (b) => setSkill(skill.includes(b) ? skill.filter((x) => x !== b) : [...skill, b])
  async function save(e) {
    e.preventDefault()
    const { error } = item
      ? await supabase.from('posisi').update({ bidang: skill }).eq('nama', item.nama)
      : await supabase.from('posisi').insert({ nama: name.trim(), bidang: skill, urutan: 99 })
    if (error) setErr(error.code === '23505' ? 'Posisi sudah ada.' : error.message)
    else onSaved()
  }
  return (
    <Modal title={item ? `Edit posisi ${item.nama}` : 'Tambah posisi'} onClose={onClose}>
      <form className="form" onSubmit={save}>
        {!item && <label>Nama posisi<input value={name} onChange={(e) => setName(e.target.value)} required /></label>}
        <div className="lbl">Bidang yang boleh mengisi <span className="opt">kosongkan = semua petugas</span></div>
        <div className="chips">
          {SKILLS.map((b) => (
            <label key={b} className={'chip' + (skill.includes(b) ? ' on' : '')}>
              <input type="checkbox" checked={skill.includes(b)} onChange={() => toggle(b)} />{b}
            </label>
          ))}
        </div>
        {err && <p className="err">{err}</p>}
        <div className="actions">
          <button type="button" className="btn" onClick={onClose}>Batal</button>
          <button className="btn primary">Simpan</button>
        </div>
      </form>
    </Modal>
  )
}

export default function Template() {
  const { isAdmin } = useAuth()
  const dlg = useDialog()
  const [tpl, setTpl] = useState([])
  const [pos, setPos] = useState([])
  const [err, setErr] = useState('')
  const [editTemplate, setEditTemplate] = useState(null)
  const [editPosition, setEditPosition] = useState(null)

  const loadData = useCallback(async () => {
    const [t, p] = await Promise.all([
      supabase.from('template_sesi').select('*').order('nama'),
      supabase.from('posisi').select('*').order('urutan'),
    ])
    if (t.error || p.error) setErr((t.error || p.error).message)
    setTpl(t.data ?? []); setPos(p.data ?? [])
  }, [])
  useEffect(() => { loadData() }, [loadData])

  async function deleteItem(table, column, value, label) {
    if (!(await dlg.confirm({ title: `Hapus ${label}?`, message: 'Data yang sudah dipakai di jadwal tidak berubah.', confirmLabel: 'Hapus', danger: true }))) return
    const { error } = await supabase.from(table).delete().eq(column, value)
    if (error) await dlg.alert({ title: 'Gagal menghapus', message: error.message }); else loadData()
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <div className="eyebrow">Pengaturan</div>
          <h1 className="h1">Template Ibadah <span>&amp; posisi</span></h1>
        </div>
      </div>
      {err && <p className="err">{err}</p>}
      <div className="two-col">
        <section>
          <div className="sec-head">
            <h2>Template sesi <span className="count">{tpl.length}</span></h2>
            {isAdmin && <button className="btn primary small-ish" onClick={() => setEditTemplate({ item: null })}>+ Template</button>}
          </div>
          <div className="card flush">
            {tpl.map((t) => (
              <div className="tpl" key={t.id}>
                <div className="tpl-main">
                  <div className="tpl-title"><strong>{t.nama}</strong>{timeList(t.jam).map((j) => <span className="jam" key={j}>{j}</span>)}</div>
                  <div className="tpl-tags">
                    {t.posisi.map((p, i) => <span className="tag" key={i}>{p.posisi}{p.utama && <b className="s"> ★</b>}</span>)}
                  </div>
                </div>
                {isAdmin && (
                  <div className="btns nowrap">
                    <button className="btn small" onClick={() => setEditTemplate({ item: t })}>Edit</button>
                    <button className="btn small danger" onClick={() => deleteItem('template_sesi', 'id', t.id, `template ${t.nama}`)}>Hapus</button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
        <section>
          <div className="sec-head">
            <h2>Posisi &amp; bidang <span className="count">{pos.length}</span></h2>
            {isAdmin && <button className="btn primary small-ish" onClick={() => setEditPosition({ item: null })}>+ Posisi</button>}
          </div>
          <div className="card flush">
            {pos.map((p) => (
              <div className="tpl inline" key={p.nama}>
                <div className="tpl-main">
                  <div className="tpl-title"><strong>{p.nama}</strong></div>
                  <div className="tpl-tags">
                    {p.bidang.length
                      ? p.bidang.map((b) => <span className={'tag t-' + b.toLowerCase()} key={b}>{b}</span>)
                      : <span className="muted">Semua petugas</span>}
                  </div>
                </div>
                {isAdmin && (
                  <div className="btns nowrap">
                    <button className="btn small" onClick={() => setEditPosition({ item: p })}>Edit</button>
                    <button className="btn small danger" onClick={() => deleteItem('posisi', 'nama', p.nama, `posisi ${p.nama}`)}>Hapus</button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      </div>
      {editTemplate && <TemplateForm item={editTemplate.item} positionList={pos} onClose={() => setEditTemplate(null)} onSaved={() => { setEditTemplate(null); loadData() }} />}
      {editPosition && <PositionForm item={editPosition.item} onClose={() => setEditPosition(null)} onSaved={() => { setEditPosition(null); loadData() }} />}
    </div>
  )
}
