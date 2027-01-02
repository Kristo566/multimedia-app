import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { supabase } from '../supabase.js'
import { MONTH_NAMES, nextMonth, monthKey, dateLabel, monthRange, dayUnavailability } from '../lib.js'
import Avatar from '../components/Avatar.jsx'
import Summary from '../components/Summary.jsx'
import Select from '../components/Select.jsx'
import { useDialog } from '../components/Dialog.jsx'

// Khusus admin: bagikan satu link form ke grup, pantau siapa yang sudah mengisi, lihat rekap per tanggal.
export default function Availability() {
  const dlg = useDialog()
  const [params] = useSearchParams()
  // ?bulan=2027-01 (dari halaman Jadwal); tanpa itu: bulan depan
  const [ym, setYm] = useState(() => {
    const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(params.get('bulan') ?? '')
    return m ? { y: Number(m[1]), m: Number(m[2]) - 1 } : nextMonth()
  })
  const [data, setData] = useState(null)
  const [err, setErr] = useState('')
  const [copied, setCopied] = useState(false)
  const [tab, setTab] = useState('petugas') // 'petugas' | 'tanggal'
  const [query, setQuery] = useState('')
  const [filterBy, setFilter] = useState('') // '' | 'belum' | 'sudah'
  const month = monthKey(ym.y, ym.m)

  const loadData = useCallback(async () => {
    setErr('')
    const [a, b] = monthRange(ym.y, ym.m)
    const [p, h, i, k, d, f] = await Promise.all([
      supabase.from('petugas').select('*').eq('aktif', true).order('nama'),
      supabase.from('hari').select('tanggal, judul, sesi(id)').gte('tanggal', a).lte('tanggal', b).order('tanggal'),
      supabase.from('isian_form').select('*').eq('bulan', a.slice(0, 7)),
      supabase.from('ketersediaan').select('*').gte('tanggal', a).lte('tanggal', b),
      supabase.from('data_petugas').select('*'), // gagal (belum dimigrasi) tidak menghalangi halaman
      supabase.from('form_buka').select('bulan').eq('bulan', a.slice(0, 7)),
    ])
    const e = p.error || h.error || i.error || k.error
    if (e) { setErr(`${e.message}. Pastikan supabase/migration_availability.sql sudah dijalankan.`); return }
    if (f.error) { setErr(`${f.error.message}. Jalankan supabase/migration_volunteer_login.sql.`); return }
    setData({
      buka: f.data.length > 0,
      month: a.slice(0, 7),
      volunteers: p.data,
      days: h.data.filter((x) => x.sesi.length),
      submissions: Object.fromEntries(i.data.map((x) => [x.petugas_id, x])),
      unavailability: k.data,
      extra: Object.fromEntries((d.data ?? []).map((x) => [x.petugas_id, x])),
      hasData: !d.error,
    })
  }, [ym])
  // Muat ulang saat kembali ke tab ini, supaya isian yang baru masuk langsung terlihat
  useEffect(() => {
    loadData()
    const again = () => { if (!document.hidden) loadData() }
    document.addEventListener('visibilitychange', again)
    window.addEventListener('focus', again)
    return () => { document.removeEventListener('visibilitychange', again); window.removeEventListener('focus', again) }
  }, [loadData])

  const shift = (d) => setYm(({ y, m }) => { const x = new Date(y, m + d, 1); return { y: x.getFullYear(), m: x.getMonth() } })
  // Satu link untuk semua bulan: form langsung membuka bulan terdekat yang dibuka admin
  const link = `${window.location.origin}/akun/ketersediaan`
  const waMessage = `Halo tim multimedia, tolong isi ketersediaan pelayanan ${MONTH_NAMES[ym.m]} ${ym.y} di link ini: ${link}\n\nMasuk dengan pilih nama kamu, password = 4 digit terakhir nomor WA.`

  async function copyText() {
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true); setTimeout(() => setCopied(false), 1800)
    } catch {
      await dlg.alert({ title: 'Link form', message: link })
    }
  }

  async function updateForm(isOpen) {
    const label = `${MONTH_NAMES[ym.m]} ${ym.y}`
    const ok = await dlg.confirm(isOpen
      ? { title: `Buka form ${label}?`, message: 'Petugas bisa mulai mengisi ketersediaan bulan ini.', confirmLabel: 'Buka form' }
      : { title: `Tutup form ${label}?`, message: 'Petugas tidak bisa mengisi atau mengubah isian. Isian yang sudah masuk tetap tersimpan.', confirmLabel: 'Tutup form', danger: true })
    if (!ok) return
    const { error } = isOpen
      ? await supabase.from('form_buka').upsert({ bulan: month })
      : await supabase.from('form_buka').delete().eq('bulan', month)
    if (error) await dlg.alert({ title: 'Gagal', message: error.message }); else loadData()
  }

  const ready = data && data.month === month
  const current = new Date()
  const past = month < monthKey(current.getFullYear(), current.getMonth())
  const name = ready ? Object.fromEntries(data.volunteers.map((p) => [p.id, p.nama])) : {}
  const pending = ready ? data.volunteers.filter((p) => !data.submissions[p.id]) : []
  const withoutWa = ready && data.hasData ? data.volunteers.filter((p) => !data.extra[p.id]?.wa) : []
  // Yang sudah isi di atas
  const visible = ready
    ? [...data.volunteers.filter((p) => data.submissions[p.id]), ...pending].filter((p) =>
        p.nama.toLowerCase().includes(query.trim().toLowerCase())
        && (!filterBy || (filterBy === 'sudah') === Boolean(data.submissions[p.id])))
    : []

  return (
    <div>
      <div className="page-head">
        <div>
          <div className="eyebrow">Ketersediaan petugas</div>
          <div className="month-nav">
            <button className="btn icon" onClick={() => shift(-1)} aria-label="Bulan sebelumnya">‹</button>
            <h1>{MONTH_NAMES[ym.m]} <span>{ym.y}</span></h1>
            <button className="btn icon" onClick={() => shift(1)} aria-label="Bulan berikutnya">›</button>
          </div>
        </div>
      </div>
      {err && <p className="err">{err}</p>}
      {!ready ? !err && <p className="muted">Memuat...</p> : (
        <>
          <Summary items={[
            { n: data.volunteers.length - pending.length, label: 'sudah isi' },
            { n: pending.length, label: 'belum isi', tone: pending.length ? 'warn' : 'ok' },
          ]} />
          {data.days.length === 0 && <p className="err">Belum ada sesi bulan ini. Jalankan "Muat ibadah rutin" di halaman Jadwal lalu buka formnya.</p>}

          <div className="sedia-aksi">
            {data.buka
              ? <button className="btn" onClick={() => updateForm(false)}>Tutup form {MONTH_NAMES[ym.m]}</button>
              // Bulan lewat tidak bisa diisi; tanpa sesi, formnya kosong
              : <button className="btn primary" onClick={() => updateForm(true)} disabled={past || data.days.length === 0}>Buka form {MONTH_NAMES[ym.m]}</button>}
            <button className="btn" onClick={copyText} title={link}>{copied ? '✓ Tersalin' : 'Salin link'}</button>
            {data.buka && <a className="btn" href={`https://wa.me/?text=${encodeURIComponent(waMessage)}`} target="_blank" rel="noreferrer">Bagikan ke WA</a>}
          </div>
          {withoutWa.length > 0 && (
            <div className="sedia-peringatan">
              <p><b>{withoutWa.length} petugas belum bisa masuk</b> karena belum ada nomor WA. <Link to="/petugas">Lengkapi</Link></p>
              <details>
                <summary>Lihat nama</summary>
                <p>{withoutWa.map((p) => p.nama).join(', ')}</p>
              </details>
            </div>
          )}

          <div className="seg sedia-tab" role="group" aria-label="Tampilan">
            <button type="button" className={tab === 'petugas' ? 'on' : ''} onClick={() => setTab('petugas')}>Petugas</button>
            <button type="button" className={tab === 'tanggal' ? 'on' : ''} onClick={() => setTab('tanggal')}>Per tanggal</button>
          </div>

          {tab === 'petugas' ? (
            <>
              <div className="sedia-alat">
                <input className="search" placeholder="Cari nama..." aria-label="Cari nama" value={query} onChange={(e) => setQuery(e.target.value)} />
                <Select className="sel-filter" value={filterBy} onChange={setFilter} highlight={!!filterBy} aria-label="Filter status"
                  options={[{ value: '', label: 'Semua status' }, { value: 'belum', label: 'Belum isi' }, { value: 'sudah', label: 'Sudah isi' }]} />
              </div>
              {visible.length === 0 && <div className="card empty">Tidak ada petugas yang cocok.</div>}
              <div className="sedia-grid">
                {visible.map((p) => {
                  const content = data.submissions[p.id]
                  return (
                    <div className={'sedia-orang' + (content ? ' sudah' : '')} key={p.id}>
                      <Avatar name={p.nama} size={30} />
                      <div className="who">
                        <strong>{p.nama}</strong>
                        <span className="sedia-status">{content ? '✓ Sudah isi' : '○ Belum isi'}</span>
                      </div>
                    </div>
                  )
                })}
              </div>
            </>
          ) : data.days.length > 0 && (
            <div className="card flush">
              {data.days.map((h) => {
                const list = dayUnavailability(data.unavailability, h.tanggal).filter((t) => name[t.petugas_id])
                return (
                  <div className="sedia-hari" key={h.tanggal}>
                    <div>
                      <strong>{dateLabel(h.tanggal)}</strong>
                      {h.judul && <span className="hint">{h.judul}</span>}
                    </div>
                    <div className="sedia-nama">
                      {list.length
                        ? list.map((t) => <span className={'tag halangan ' + t.status} key={t.petugas_id + t.status}>{t.status === 'ragu' ? '? ' : '✕ '}{name[t.petugas_id]}{t.jam.length ? ` · ${t.jam.join(', ')}` : ''}</span>)
                        : <span className="muted">{pending.length ? 'Belum ada yang tidak bisa atau ragu' : 'Semua bisa'}</span>}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </>
      )}
    </div>
  )
}
