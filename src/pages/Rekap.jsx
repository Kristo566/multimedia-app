import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../supabase.js'
import { BIDANG, NAMA_BULAN, rentangBulan } from '../lib.js'
import { useAuth } from '../auth.jsx'
import Avatar from '../components/Avatar.jsx'
import Select from '../components/Select.jsx'

export default function Rekap() {
  const { isAdmin } = useAuth()
  const now = new Date()
  const [ym, setYm] = useState({ y: now.getFullYear(), m: now.getMonth() })
  const [petugas, setPetugas] = useState([])
  const [pen, setPen] = useState([])
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState('')
  const [bidang, setBidang] = useState('')

  useEffect(() => {
    (async () => {
      setLoading(true); setErr('')
      const [a, b] = rentangBulan(ym.y, ym.m)
      const [p, h] = await Promise.all([
        supabase.from('petugas').select('*').order('nama'),
        supabase.from('hari').select('tanggal, sesi(id, penugasan(petugas_id))').gte('tanggal', a).lte('tanggal', b),
      ])
      if (p.error || h.error) setErr((p.error || h.error).message)
      setPetugas(p.data ?? [])
      setPen((h.data ?? []).flatMap((x) => x.sesi.flatMap((s) => s.penugasan.map((q) => q.petugas_id))).filter(Boolean))
      setLoading(false)
    })()
  }, [ym])

  const baris = useMemo(() => {
    const c = {}; pen.forEach((id) => { c[id] = (c[id] || 0) + 1 })
    return petugas.filter((p) => p.aktif && (!isAdmin || !bidang || p.bidang?.includes(bidang)))
      .map((p) => ({ ...p, total: c[p.id] || 0 })).sort((x, y) => y.total - x.total || x.nama.localeCompare(y.nama))
  }, [petugas, pen, bidang, isAdmin])
  const max = Math.max(1, ...baris.map((b) => b.total))
  const geser = (d) => setYm(({ y, m }) => { const x = new Date(y, m + d, 1); return { y: x.getFullYear(), m: x.getMonth() } })

  const total = baris.reduce((n, b) => n + b.total, 0)
  const rata = baris.length ? (total / baris.length).toFixed(1) : 0

  return (
    <div>
      <div className="page-head">
        <div>
          <div className="eyebrow">Rekap beban tugas</div>
          <div className="month-nav">
            <button className="btn icon" onClick={() => geser(-1)} aria-label="Bulan sebelumnya">‹</button>
            <h1>{NAMA_BULAN[ym.m]} <span>{ym.y}</span></h1>
            <button className="btn icon" onClick={() => geser(1)} aria-label="Bulan berikutnya">›</button>
          </div>
        </div>
        {isAdmin && (
          <div className="head-right">
            <Select className="sel-filter" value={bidang} onChange={setBidang} highlight={!!bidang} aria-label="Filter bidang"
              options={[{ value: '', label: 'Semua bidang' }, ...BIDANG.map((b) => ({ value: b, label: b }))]} />
          </div>
        )}
      </div>
      <div className="stats">
        <div className="stat"><b>{total}</b><span>total penugasan</span></div>
        <div className="stat"><b>{baris.filter((b) => b.total > 0).length}</b><span>petugas bertugas</span></div>
        <div className="stat"><b>{rata}</b><span>rata-rata / petugas</span></div>
        <div className={'stat' + (baris.some((b) => b.total === 0) ? ' warn' : ' ok')}><b>{baris.filter((b) => b.total === 0).length}</b><span>belum dapat tugas</span></div>
      </div>
      {err && <p className="err">{err}</p>}
      {loading ? <p className="muted">Memuat...</p> : (
        <div className="card flush">
          <ul className="rank">
            {baris.map((b, i) => (
              <li key={b.id} className={b.total === 0 ? 'zero' : ''}>
                <span className={'pos' + (i < 3 && b.total > 0 ? ' top' : '')}>{i + 1}</span>
                <Avatar nama={b.nama} size={30} />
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
