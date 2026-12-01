import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../supabase.js'
import { useAuth } from '../auth.jsx'
import { BIDANG } from '../lib.js'
import Modal from '../components/Modal.jsx'
import PosisiEditor from '../components/PosisiEditor.jsx'
import { useDialog } from '../components/Dialog.jsx'

function TemplateForm({ item, posisiList, onClose, onSaved }) {
  const dlg = useDialog()
  const [nama, setNama] = useState(item?.nama ?? '')
  const [jam, setJam] = useState(item?.jam ?? '')
  const [rows, setRows] = useState(item?.posisi ?? [])
  const [err, setErr] = useState('')

  async function simpan(e) {
    e.preventDefault()
    const payload = { nama: nama.trim(), jam: jam || null, posisi: rows.map((r) => ({ posisi: r.posisi, utama: !!r.utama })) }
    const { error } = item
      ? await supabase.from('template_sesi').update(payload).eq('id', item.id)
      : await supabase.from('template_sesi').insert(payload)
    if (error) return setErr(error.code === '23505' ? 'Nama template sudah ada.' : error.message)
    if (item && payload.nama !== item.nama) await gantiNamaSesi(item.nama, payload.nama)
    onSaved()
  }

  // Nama sesi di jadwal adalah salinan, jadi tawarkan untuk ikut mengganti sesi bernama lama
  async function gantiNamaSesi(lama, baru) {
    const { count, error } = await supabase.from('sesi').select('id', { count: 'exact', head: true }).eq('nama', lama)
    if (error || !count) return
    const ok = await dlg.confirm({
      title: 'Ganti juga nama sesi di jadwal?',
      message: `Ada ${count} sesi bernama "${lama}" di jadwal. Ganti semuanya menjadi "${baru}"?`,
      items: ['Petugas dan posisi di sesi tersebut tidak berubah', 'Berlaku untuk semua bulan'],
      confirmLabel: 'Ganti nama', cancelLabel: 'Biarkan',
    })
    if (!ok) return
    const { error: e2 } = await supabase.from('sesi').update({ nama: baru }).eq('nama', lama)
    if (e2) await dlg.alert({ title: 'Gagal mengganti nama sesi', message: e2.message })
  }
  return (
    <Modal title={item ? 'Edit template' : 'Tambah template'} onClose={onClose} wide>
      <form className="form" onSubmit={simpan}>
        <div className="grid2">
          <label>Nama template<input value={nama} onChange={(e) => setNama(e.target.value)} required /></label>
          <label>Jam bawaan<input value={jam} onChange={(e) => setJam(e.target.value)} inputMode="numeric" /></label>
        </div>
        <div className="section">
          <div className="section-head"><div className="section-title">Posisi<span className="count">{rows.length}</span></div></div>
          <PosisiEditor rows={rows} setRows={setRows} posisiList={posisiList} petugas={[]} />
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

function PosisiForm({ item, onClose, onSaved }) {
  const [nama, setNama] = useState(item?.nama ?? '')
  const [bidang, setBidang] = useState(item?.bidang ?? [])
  const [err, setErr] = useState('')
  const toggle = (b) => setBidang(bidang.includes(b) ? bidang.filter((x) => x !== b) : [...bidang, b])
  async function simpan(e) {
    e.preventDefault()
    const { error } = item
      ? await supabase.from('posisi').update({ bidang }).eq('nama', item.nama)
      : await supabase.from('posisi').insert({ nama: nama.trim(), bidang, urutan: 99 })
    if (error) setErr(error.code === '23505' ? 'Posisi sudah ada.' : error.message)
    else onSaved()
  }
  return (
    <Modal title={item ? `Edit posisi ${item.nama}` : 'Tambah posisi'} onClose={onClose}>
      <form className="form" onSubmit={simpan}>
        {!item && <label>Nama posisi<input value={nama} onChange={(e) => setNama(e.target.value)} required /></label>}
        <div className="lbl">Bidang yang boleh mengisi <span className="opt">kosongkan = semua petugas</span></div>
        <div className="chips">
          {BIDANG.map((b) => (
            <label key={b} className={'chip' + (bidang.includes(b) ? ' on' : '')}>
              <input type="checkbox" checked={bidang.includes(b)} onChange={() => toggle(b)} />{b}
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
  const [editT, setEditT] = useState(null)
  const [editP, setEditP] = useState(null)

  const muat = useCallback(async () => {
    const [t, p] = await Promise.all([
      supabase.from('template_sesi').select('*').order('nama'),
      supabase.from('posisi').select('*').order('urutan'),
    ])
    if (t.error || p.error) setErr((t.error || p.error).message)
    setTpl(t.data ?? []); setPos(p.data ?? [])
  }, [])
  useEffect(() => { muat() }, [muat])

  async function hapus(tabel, kolom, nilai, label) {
    if (!(await dlg.confirm({ title: `Hapus ${label}?`, message: 'Data yang sudah dipakai di jadwal tidak berubah.', confirmLabel: 'Hapus', danger: true }))) return
    const { error } = await supabase.from(tabel).delete().eq(kolom, nilai)
    if (error) await dlg.alert({ title: 'Gagal menghapus', message: error.message }); else muat()
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <div className="eyebrow">Pengaturan</div>
          <h1 className="h1">Template <span>&amp; posisi</span></h1>
        </div>
      </div>
      {err && <p className="err">{err}</p>}
      <div className="two-col">
        <section>
          <div className="sec-head">
            <h2>Template sesi <span className="count">{tpl.length}</span></h2>
            {isAdmin && <button className="btn primary small-ish" onClick={() => setEditT({ item: null })}>+ Template</button>}
          </div>
          <div className="card flush">
            {tpl.map((t) => (
              <div className="tpl" key={t.id}>
                <div className="tpl-main">
                  <div className="tpl-title"><strong>{t.nama}</strong>{t.jam && <span className="jam">{t.jam}</span>}</div>
                  <div className="tpl-tags">
                    {t.posisi.map((p, i) => <span className="tag" key={i}>{p.posisi}{p.utama && <b className="s"> ★</b>}</span>)}
                  </div>
                </div>
                {isAdmin && (
                  <div className="btns nowrap">
                    <button className="btn small" onClick={() => setEditT({ item: t })}>Edit</button>
                    <button className="btn small danger" onClick={() => hapus('template_sesi', 'id', t.id, `template ${t.nama}`)}>Hapus</button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
        <section>
          <div className="sec-head">
            <h2>Posisi &amp; bidang <span className="count">{pos.length}</span></h2>
            {isAdmin && <button className="btn primary small-ish" onClick={() => setEditP({ item: null })}>+ Posisi</button>}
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
                    <button className="btn small" onClick={() => setEditP({ item: p })}>Edit</button>
                    <button className="btn small danger" onClick={() => hapus('posisi', 'nama', p.nama, `posisi ${p.nama}`)}>Hapus</button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      </div>
      {editT && <TemplateForm item={editT.item} posisiList={pos} onClose={() => setEditT(null)} onSaved={() => { setEditT(null); muat() }} />}
      {editP && <PosisiForm item={editP.item} onClose={() => setEditP(null)} onSaved={() => { setEditP(null); muat() }} />}
    </div>
  )
}
