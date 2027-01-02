import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../supabase.js'
import { SKILLS, MONTH_NAMES, monthRange } from '../lib.js'
import { useAuth } from '../auth.jsx'
import Avatar from '../components/Avatar.jsx'
import Select from '../components/Select.jsx'
import Summary from '../components/Summary.jsx'

export default function Recap() {
  const { isAdmin } = useAuth()
  const now = new Date()
  const [ym, setYm] = useState({ y: now.getFullYear(), m: now.getMonth() })
  const [volunteers, setVolunteers] = useState([])
  const [assignment, setPen] = useState([])
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState('')
  const [skill, setSkill] = useState('')

  useEffect(() => {
    (async () => {
      setLoading(true); setErr('')
      const [a, b] = monthRange(ym.y, ym.m)
      const [p, h] = await Promise.all([
        supabase.from('petugas').select('*').order('nama'),
        supabase.from('hari').select('tanggal, sesi(id, penugasan(petugas_id))').gte('tanggal', a).lte('tanggal', b),
      ])
      if (p.error || h.error) setErr((p.error || h.error).message)
      setVolunteers(p.data ?? [])
      setPen((h.data ?? []).flatMap((x) => x.sesi.flatMap((s) => s.penugasan.map((q) => q.petugas_id))).filter(Boolean))
      setLoading(false)
    })()
  }, [ym])

  const rows = useMemo(() => {
    const c = {}; assignment.forEach((id) => { c[id] = (c[id] || 0) + 1 })
    return volunteers.filter((p) => p.aktif && (!isAdmin || !skill || p.bidang?.includes(skill)))
      .map((p) => ({ ...p, total: c[p.id] || 0 })).sort((x, y) => y.total - x.total || x.nama.localeCompare(y.nama))
  }, [volunteers, assignment, skill, isAdmin])
  const max = Math.max(1, ...rows.map((b) => b.total))
  const shift = (d) => setYm(({ y, m }) => { const x = new Date(y, m + d, 1); return { y: x.getFullYear(), m: x.getMonth() } })

  const total = rows.reduce((n, b) => n + b.total, 0)
  const flat = rows.length ? (total / rows.length).toFixed(1) : 0

  return (
    <div>
      <div className="page-head">
        <div>
          <div className="eyebrow">Rekap tugas</div>
          <div className="month-nav">
            <button className="btn icon" onClick={() => shift(-1)} aria-label="Bulan sebelumnya">‹</button>
            <h1>{MONTH_NAMES[ym.m]} <span>{ym.y}</span></h1>
            <button className="btn icon" onClick={() => shift(1)} aria-label="Bulan berikutnya">›</button>
          </div>
        </div>
        {isAdmin && (
          <div className="head-right">
            <Select className="sel-filter" value={skill} onChange={setSkill} highlight={!!skill} aria-label="Filter bidang"
              options={[{ value: '', label: 'Semua bidang' }, ...SKILLS.map((b) => ({ value: b, label: b }))]} />
          </div>
        )}
      </div>
      <Summary items={[
        { n: total, label: 'total penugasan' },
        { n: rows.filter((b) => b.total > 0).length, label: 'petugas bertugas' },
        { n: flat, label: 'rata-rata / petugas' },
        { n: rows.filter((b) => b.total === 0).length, label: 'belum dapat tugas', tone: rows.some((b) => b.total === 0) ? 'warn' : 'ok' },
      ]} />
      {err && <p className="err">{err}</p>}
      {loading ? <p className="muted">Memuat...</p> : (
        <div className="card flush">
          <ul className="rank">
            {rows.map((b, i) => (
              <li key={b.id} className={b.total === 0 ? 'zero' : ''}>
                <span className={'pos' + (i < 3 && b.total > 0 ? ' top' : '')}>{i + 1}</span>
                <Avatar name={b.nama} size={30} />
                <div className="who"><strong>{b.nama}</strong>{isAdmin && <span>{b.bidang?.join(' · ')}</span>}</div>
                <div className="barcell"><div className="bar" style={{ width: `${(b.total / max) * 100}%` }} /></div>
                <span className="num">{b.total}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
