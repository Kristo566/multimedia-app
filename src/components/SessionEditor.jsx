import { useMemo, useState } from 'react'
import { supabase } from '../supabase.js'
import { SKILLS, MONTH_NAMES, timeList, timeMinutes, parseDate, statusAt } from '../lib.js'
import Drawer from './Drawer.jsx'
import Avatar from './Avatar.jsx'
import PositionEditor from './PositionEditor.jsx'
import Select from './Select.jsx'
import { useDialog } from './Dialog.jsx'

// sesi: sesi yang diedit (null = baru). hari: hari induk. hariList: seluruh hari di bulan yang sedang dibuka.
// halangan: isian form ketersediaan bulan itu (lihat statusPada di lib.js).
export default function SessionEditor({ day, session, dayList, templates, positionList, volunteers, unavailability, onClose, onSaved }) {
  const dlg = useDialog()
  const [tplId, setTplId] = useState('')
  const [name, setName] = useState(session?.nama ?? '')
  const [time, setTime] = useState(session?.jam ?? '')
  const [rows, setRows] = useState(
    session ? session.penugasan.map((p) => ({ id: p.id, posisi: p.posisi, utama: p.utama, petugas_id: p.petugas_id })) : []
  )
  const [showAll, setShowAll] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [query, setQuery] = useState('')
  const [skill, setSkill] = useState('')
  const [sort, setSort] = useState('asc')

  const templateTimes = useMemo(() => timeList(templates.find((x) => x.id === tplId)?.jam), [templates, tplId])

  const tgl = parseDate(day.tanggal)
  const monthLabel = `${MONTH_NAMES[tgl.getMonth()]} ${tgl.getFullYear()}`

  // Jumlah tugas per petugas di bulan ini, TANPA sesi yang sedang diedit (supaya tidak terhitung dua kali)
  const baseLoad = useMemo(() => {
    const m = {}
    for (const h of dayList ?? [day])
      for (const s of h.sesi) {
        if (session && s.id === session.id) continue
        for (const p of s.penugasan) if (p.petugas_id) m[p.petugas_id] = (m[p.petugas_id] || 0) + 1
      }
    return m
  }, [dayList, day, session])

  // + isi form saat ini (termasuk yang belum disimpan)
  const load = useMemo(() => {
    const m = { ...baseLoad }
    for (const r of rows) if (r.petugas_id) m[r.petugas_id] = (m[r.petugas_id] || 0) + 1
    return m
  }, [baseLoad, rows])

  const inThisSession = useMemo(() => new Set(rows.map((r) => r.petugas_id).filter(Boolean)), [rows])

  // Petugas yang sudah bertugas di sesi lain pada hari yang sama dengan jam yang sama
  const clashIds = useMemo(() => {
    const set = new Set(); const mj = timeMinutes(time)
    if (mj === 99999) return set
    for (const s of day.sesi)
      if (!(session && s.id === session.id) && timeMinutes(s.jam) === mj)
        for (const p of s.penugasan) if (p.petugas_id) set.add(p.petugas_id)
    return set
  }, [day, session, time])

  // Petugas yang menandai tidak bisa / ragu pada tanggal & jam sesi ini: { id: 'tidak' | 'ragu' }
  const absent = useMemo(() => {
    const m = {}
    for (const p of volunteers) {
      const st = statusAt(unavailability ?? [], p.id, day.tanggal, time)
      if (st) m[p.id] = st
    }
    return m
  }, [unavailability, volunteers, day.tanggal, time])
  const assigned = (status) => volunteers.filter((p) => inThisSession.has(p.id) && absent[p.id] === status).map((p) => p.nama)
  const assignedNo = assigned('tidak'), assignedMaybe = assigned('ragu')

  const loadList = useMemo(() => {
    const q = query.trim().toLowerCase()
    return volunteers
      .filter((p) => p.aktif && (!skill || p.bidang?.includes(skill)) && p.nama.toLowerCase().includes(q))
      .map((p) => ({ ...p, total: load[p.id] || 0 }))
      .sort((a, b) => (sort === 'asc' ? a.total - b.total : b.total - a.total) || a.nama.localeCompare(b.nama))
  }, [volunteers, load, query, skill, sort])
  const max = Math.max(1, ...Object.values(load), 1)

  function chooseTemplate(id) {
    setTplId(id)
    const t = templates.find((x) => x.id === id)
    if (!t) return
    setName(t.nama === 'Natal / Event Khusus' ? '' : t.nama)
    setTime(timeList(t.jam)[0] ?? '') // template dengan beberapa jam: mulai dari yang pertama, jam lain bisa dipilih di bawah kolom Jam
    setRows(t.posisi.map((p) => ({ posisi: p.posisi, utama: !!p.utama, petugas_id: null })))
  }

  async function save(e) {
    e.preventDefault()
    if (!name.trim()) return setErr('Nama sesi wajib diisi.')
    if (assignedNo.length) {
      const ok = await dlg.confirm({
        title: 'Ada petugas yang tidak bisa',
        message: 'Mereka menandai tidak bisa pada jadwal ini. Tetap simpan?',
        items: assignedNo,
        confirmLabel: 'Tetap simpan', cancelLabel: 'Periksa lagi', danger: true,
      })
      if (!ok) return
    }
    setBusy(true); setErr('')
    // Satu transaksi di database: ID penugasan tetap, dan ditolak bila sesi sudah diubah pihak lain
    const { error } = await supabase.rpc('simpan_sesi', {
      p_sesi: session?.id ?? null, p_versi: session?.versi ?? null, p_hari: day.id,
      p_nama: name.trim(), p_jam: time || null,
      p_baris: rows.map((r) => ({ id: r.id ?? null, posisi: r.posisi, utama: r.utama, petugas_id: r.petugas_id })),
    })
    if (!error) return onSaved()
    if (error.message.includes('KONFLIK_VERSI')) {
      await dlg.alert({
        title: 'Sesi sudah berubah',
        message: 'Sesi ini diubah dari tempat lain sesudah halaman dimuat. Perubahanmu belum disimpan; jadwal akan dimuat ulang.',
      })
      return onSaved()
    }
    setErr(error.message || 'Gagal menyimpan.')
    setBusy(false)
  }

  return (
    <Drawer title={session ? 'Edit sesi' : 'Tambah sesi'} subtitle={`${day.tanggal.split('-').reverse().join('/')} · ${monthLabel}`} onClose={onClose}>
      <form onSubmit={save} className="drawer-form">
        <div className="drawer-body form">
          {!session && (
            <label>Pakai template
              <Select value={tplId} onChange={chooseTemplate} aria-label="Pakai template"
                options={[{ value: '', label: 'Mulai kosong', dim: true },
                  ...templates.map((t) => ({ value: t.id, label: t.nama, meta: timeList(t.jam).join(' · ') || undefined }))]} />
              <span className="hint">Posisi terisi otomatis dan masih bisa diubah.</span>
            </label>
          )}
          <div className="grid2">
            <label>Nama sesi<input value={name} onChange={(e) => setName(e.target.value)} required /></label>
            <label>Jam<input value={time} onChange={(e) => setTime(e.target.value)} inputMode="numeric" pattern="\d{1,2}[.:]\d{2}" title="Format HH.MM, contoh 06.00" /></label>
          </div>
          {templateTimes.length > 1 && (
            <div className="jam-pick">
              <span className="hint">Jam template:</span>
              {templateTimes.map((j) => (
                <button type="button" key={j} className={'btn small' + (timeMinutes(time) === timeMinutes(j) ? ' on' : '')} onClick={() => setTime(j)}>{j}</button>
              ))}
            </div>
          )}

          <div className="section">
            <div className="section-head">
              <div className="section-title">Posisi &amp; petugas<span className="count">{rows.length}</span></div>
              <label className="switch" title="Secara bawaan, pilihan petugas disaring sesuai bidang posisinya">
                <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} />
                <span className="track" /><span>Tampilkan semua petugas</span>
              </label>
            </div>
            <PositionEditor rows={rows} setRows={setRows} positionList={positionList} volunteers={volunteers} withVolunteers
              showAll={showAll} load={load} clashIds={clashIds} absent={absent} />
            {assignedNo.length > 0 && <p className="peringatan tidak" role="alert">✕ Tidak bisa tapi ditugaskan: <b>{assignedNo.join(', ')}</b></p>}
            {assignedMaybe.length > 0 && <p className="peringatan ragu">? Masih ragu: <b>{assignedMaybe.join(', ')}</b></p>}
            {clashIds.size > 0 && <p className="hint">⚠ menandai petugas yang sudah bertugas di sesi lain pada jam yang sama hari ini.</p>}
          </div>

          <div className="section">
            <div className="section-head">
              <div className="section-title">Beban tugas {monthLabel}</div>
              <div className="seg" role="group" aria-label="Urutan">
                <button type="button" className={sort === 'asc' ? 'on' : ''} onClick={() => setSort('asc')}>Paling sedikit</button>
                <button type="button" className={sort === 'desc' ? 'on' : ''} onClick={() => setSort('desc')}>Paling banyak</button>
              </div>
            </div>
            <p className="hint">Jumlah penugasan per petugas di bulan ini, sudah termasuk pilihan di form yang belum disimpan.</p>
            <div className="load-tools">
              <input className="search" placeholder="Cari nama..." value={query} onChange={(e) => setQuery(e.target.value)} />
              <Select value={skill} onChange={setSkill} highlight={!!skill} aria-label="Filter bidang"
                options={[{ value: '', label: 'Semua bidang' }, ...SKILLS.map((b) => ({ value: b, label: b }))]} />
            </div>
            <ul className="load-list">
              {loadList.map((p) => (
                <li key={p.id} className={'load-item' + (inThisSession.has(p.id) ? ' here' : '')}>
                  <Avatar name={p.nama} size={26} />
                  <div className="who">
                    <strong>{p.nama}{clashIds.has(p.id) && <span className="warn-ico" title="Sudah bertugas di sesi lain pada jam yang sama"> ⚠</span>}</strong>
                    <span>{inThisSession.has(p.id) ? 'di sesi ini · ' : ''}{p.bidang?.join(' · ')}</span>
                  </div>
                  <div className="barcell"><div className="bar" style={{ width: `${(p.total / max) * 100}%` }} /></div>
                  <span className="num">{p.total}×</span>
                </li>
              ))}
              {loadList.length === 0 && <li className="muted load-empty">Tidak ada petugas yang cocok.</li>}
            </ul>
          </div>
          {err && <p className="err">{err}</p>}
        </div>
        <div className="drawer-foot">
          <button type="button" className="btn" onClick={onClose}>Batal</button>
          <button className="btn primary" disabled={busy}>{busy ? 'Menyimpan...' : 'Simpan'}</button>
        </div>
      </form>
    </Drawer>
  )
}
