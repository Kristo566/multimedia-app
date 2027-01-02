import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { supabase } from '../supabase.js'
import { useAuth } from '../auth.jsx'
import { useVolunteer } from '../volunteerSession.jsx'
import { MONTH_NAMES, dateParts, computeWarnings, dateLabel, routineName, routinePositions, routinePlan, routineSummary, monthRange, timeMinutes, pad, displayTime, toISO, compareSessions, dayUnavailability, statusAt } from '../lib.js'
import Avatar from '../components/Avatar.jsx'
import ActionMenu from '../components/ActionMenu.jsx'
import { useDialog } from '../components/Dialog.jsx'
import SessionEditor from '../components/SessionEditor.jsx'
import DayEditor from '../components/DayEditor.jsx'
import VolunteerFilter from '../components/VolunteerFilter.jsx'
import ExportMessage from '../components/ExportMessage.jsx'
import Summary from '../components/Summary.jsx'
import { downloadExcel } from '../exportExcel.js'

const sameMinutes = (a, b) => timeMinutes(a) === timeMinutes(b)

// Filter petugas terakhir diingat di perangkat ini. localStorage bisa diblokir browser, jadi dibungkus try.
const FILTER_KEY = 'jadwal.petugas'
const savedFilter = () => { try { return localStorage.getItem(FILTER_KEY) || '' } catch { return '' } }
const saveFilter = (id) => {
  try { if (id) localStorage.setItem(FILTER_KEY, id); else localStorage.removeItem(FILTER_KEY) } catch { /* abaikan */ }
}

export default function Schedule() {
  const { isAdmin, loading: memuatAuth } = useAuth()
  const { session, profile } = useVolunteer()
  const dlg = useDialog()
  const now = new Date()
  const [ym, setYm] = useState({ y: now.getFullYear(), m: now.getMonth() })
  const [dayList, setDayList] = useState([])
  const [volunteers, setVolunteers] = useState([])
  const [positionList, setPositionList] = useState([])
  const [templates, setTemplates] = useState([])
  // Bulan yang datanya sudah tampil. "Memuat..." hanya muncul saat bulan berganti, bukan saat memuat ulang
  // setelah simpan/hapus, supaya posisi gulir halaman tidak lompat ke atas.
  const [loadedMonth, setLoadedMonth] = useState(null)
  const [err, setErr] = useState('')
  // Filter petugas disimpan di URL (?petugas=<id>) supaya tetap saat ganti bulan dan bisa dibagikan
  const [params, setParams] = useSearchParams()
  const filterId = params.get('petugas') || ''
  const changeParam = (id) => setParams((prev) => {
    const n = new URLSearchParams(prev)
    if (id) n.set('petugas', id); else n.delete('petugas')
    return n
  }, { replace: true })
  // Hanya pilihan sendiri yang diingat; membuka tautan orang lain tidak menimpanya
  const setFilterId = (id) => { saveFilter(id); changeParam(id) }
  useEffect(() => {
    const id = savedFilter()
    if (!session && !filterId && id) changeParam(id)
  }, [filterId]) // eslint-disable-line react-hooks/exhaustive-deps
  const [published, setPublished] = useState(null) // null = belum diketahui
  const [publishBusy, setPublishBusy] = useState(false)
  const scrolled = useRef(null) // bulan yang sudah digulir ke jadwal terdekat
  const monthKey = `${ym.y}-${pad(ym.m + 1)}`
  const today = toISO(now)
  const [copied, setCopied] = useState(false)
  const [editSession, setEditSession] = useState(null) // { day, session|null }
  const [editDay, setEditDay] = useState(null) // { day|null }
  const [routineBusy, setRoutineBusy] = useState(false)
  // Buka/tutup per hari; hanya menyimpan yang diubah pengguna. Bawaan: hari yang sudah lewat tertutup.
  const [openDays, setOpenDays] = useState({})
  const [showMessageExport, setShowMessageExport] = useState(false)
  const [excelBusy, setExcelBusy] = useState(false)
  // Isian form ketersediaan (hanya admin yang bisa membacanya). null = belum tersedia.
  const [availability, setAvailability] = useState(null)

  const loadData = useCallback(async () => {
    setErr('')
    const [a, b] = monthRange(ym.y, ym.m)
    const [h, p, ps, t, pub] = await Promise.all([
      supabase.from('hari').select('*, sesi(*, penugasan(*))').gte('tanggal', a).lte('tanggal', b).order('tanggal'),
      supabase.from('petugas').select('*').order('nama'),
      supabase.from('posisi').select('*').order('urutan'),
      supabase.from('template_sesi').select('*').order('nama'),
      supabase.from('publikasi').select('bulan').eq('bulan', a.slice(0, 7)),
    ])
    const e = h.error || p.error || ps.error || t.error || pub.error
    if (e) setErr(e.message)
    const hh = (h.data ?? []).map((x) => ({
      ...x,
      sesi: [...x.sesi].sort(compareSessions)
        .map((s) => ({ ...s, penugasan: [...s.penugasan].sort((q1, q2) => q1.urutan - q2.urutan) })),
    }))
    setPublished(pub.error ? null : pub.data.length > 0)
    setDayList(hh); setVolunteers(p.data ?? []); setPositionList(ps.data ?? []); setTemplates(t.data ?? [])
    // Gagal (mis. migrasi belum dijalankan) tidak boleh mengganggu jadwal
    if (isAdmin) {
      const [k, i] = await Promise.all([
        supabase.from('ketersediaan').select('*').gte('tanggal', a).lte('tanggal', b),
        supabase.from('isian_form').select('petugas_id').eq('bulan', a.slice(0, 7)),
      ])
      setAvailability(k.error || i.error ? null : { unavailability: k.data, done: new Set(i.data.map((x) => x.petugas_id)) })
    } else setAvailability(null)
    setLoadedMonth(`${ym.y}-${ym.m}`)
  }, [ym, isAdmin])

  useEffect(() => { loadData() }, [loadData])

  const name = useMemo(() => Object.fromEntries(volunteers.map((p) => [p.id, p.nama])), [volunteers])
  const shift = (d) => setYm(({ y, m }) => { const x = new Date(y, m + d, 1); return { y: x.getFullYear(), m: x.getMonth() } })

  const summary = useMemo(() => {
    let empty = 0, clash = 0
    dayList.forEach((h) => { const w = computeWarnings(h); empty += w.empty.size; clash += w.clash.size })
    return { empty, clash }
  }, [dayList])

  // Penugasan yang petugasnya menandai tidak bisa (hanya admin)
  const misassigned = useMemo(() => {
    if (!isAdmin || !availability) return 0
    let n = 0
    for (const h of dayList) for (const s of h.sesi) for (const p of s.penugasan)
      if (p.petugas_id && statusAt(availability.unavailability, p.petugas_id, h.tanggal, s.jam) === 'tidak') n++
    return n
  }, [isAdmin, availability, dayList])

  async function loadRoutine() {
    const { plan, skipped, weekCount } = routinePlan(ym.y, ym.m, dayList)
    if (plan.length === 0) {
      await dlg.alert({
        title: 'Tidak ada yang ditambahkan',
        message: `Semua ibadah rutin untuk ${weekCount} hari Minggu di ${MONTH_NAMES[ym.m]} ${ym.y} sudah ada.`,
      })
      return
    }
    const newDayCount = new Set(plan.map((r) => r.tanggal).filter((tg) => !dayList.some((h) => h.tanggal === tg))).size
    const ok = await dlg.confirm({
      title: `Muat ibadah rutin ${MONTH_NAMES[ym.m]} ${ym.y}?`,
      message: `Tiap hari Minggu mendapat ${routineSummary(templates)} bila belum ada.`,
      items: [
        `${plan.length} sesi akan ditambahkan di ${weekCount} hari Minggu (${newDayCount} hari baru dibuat)`,
        `${skipped} sesi sudah ada (jam sama) dan tidak diubah`,
        'Petugas dibiarkan kosong untuk diisi',
      ],
      confirmLabel: 'Muat sekarang',
    })
    if (!ok) return
    let added = 0
    setRoutineBusy(true); setErr('')
    try {
      const neededDates = [...new Set(plan.map((r) => r.tanggal))]
      // 1) buat hari yang belum ada (yang sudah ada dibiarkan)
      const { error: e1 } = await supabase.from('hari')
        .upsert(neededDates.map((date) => ({ tanggal: date })), { onConflict: 'tanggal', ignoreDuplicates: true })
      if (e1) throw e1
      // 2) ambil data terbaru supaya tidak bergantung pada tampilan yang mungkin usang
      const { data: dbDays, error: e2 } = await supabase.from('hari').select('id, tanggal, sesi(id, jam, urutan)').in('tanggal', neededDates)
      if (e2) throw e2
      const byDate = Object.fromEntries(dbDays.map((h) => [h.tanggal, h]))
      // 3) tambah sesi hanya jika jamnya belum ada pada hari itu
      const newSessions = []; const nextOrder = {}
      for (const { tanggal: date, routine } of plan) {
        const h = byDate[date]
        if (h.sesi.some((s) => sameMinutes(s.jam, routine.jam))) continue
        nextOrder[h.id] ??= h.sesi.reduce((m, s) => Math.max(m, s.urutan + 1), 0)
        newSessions.push({ hari_id: h.id, nama: routineName(routine, templates), jam: routine.jam, urutan: nextOrder[h.id]++, _routine: routine })
      }
      if (newSessions.length) {
        const { data: dbSessions, error: e3 } = await supabase.from('sesi')
          .insert(newSessions.map(({ _routine, ...row }) => row)).select('id, hari_id, jam')
        if (e3) throw e3
        const assignments = []
        for (const row of newSessions) {
          const created = dbSessions.find((x) => x.hari_id === row.hari_id && x.jam === row.jam)
          routinePositions(row._routine, templates).forEach((p, k) =>
            assignments.push({ sesi_id: created.id, posisi: p.posisi, utama: p.utama, petugas_id: null, urutan: k }))
        }
        const { error: e4 } = await supabase.from('penugasan').insert(assignments)
        if (e4) throw e4
        added = newSessions.length
      }
    } catch (ex) {
      setErr('Gagal memuat ibadah rutin: ' + (ex.message || ex))
    }
    setRoutineBusy(false)
    await loadData()
    if (added > 0) await dlg.alert({ title: 'Ibadah rutin dimuat', message: `${added} sesi ditambahkan ke ${MONTH_NAMES[ym.m]} ${ym.y}. Silakan isi petugasnya.` })
  }

  async function togglePublish() {
    const month = `${MONTH_NAMES[ym.m]} ${ym.y}`
    const ok = await dlg.confirm(published
      ? { title: `Tarik ${month} ke draft?`, message: 'Pengunjung tidak akan bisa melihat jadwal bulan ini sampai diterbitkan lagi.', confirmLabel: 'Tarik ke draft', danger: true }
      : {
          title: `Publikasikan ${month}?`,
          message: 'Jadwal bulan ini akan bisa dilihat semua orang. Perubahan setelahnya juga langsung terlihat.',
          items: [summary.empty && `${summary.empty} posisi masih kosong`, summary.clash && `${summary.clash} penugasan bentrok`].filter(Boolean),
          confirmLabel: 'Publikasikan',
        })
    if (!ok) return
    setPublishBusy(true)
    const { error } = published
      ? await supabase.from('publikasi').delete().eq('bulan', monthKey)
      : await supabase.from('publikasi').insert({ bulan: monthKey })
    // 23505: admin lain sudah menerbitkannya lebih dulu
    if (error && error.code !== '23505') await dlg.alert({ title: 'Gagal mengubah status', message: error.message })
    await loadData()
    setPublishBusy(false)
  }

  async function deleteSession(s) {
    if (!(await dlg.confirm({ title: 'Hapus sesi?', message: `Sesi ${s.nama} ${s.jam ? displayTime(s.jam) : ''} beserta penugasannya akan dihapus.`, confirmLabel: 'Hapus', danger: true }))) return
    const { error } = await supabase.from('sesi').delete().eq('id', s.id)
    if (error) await dlg.alert({ title: 'Gagal menghapus', message: error.message }); else loadData()
  }
  async function deleteDay(h) {
    if (!(await dlg.confirm({ title: 'Hapus hari?', message: `${dateLabel(h.tanggal)} beserta semua sesinya akan dihapus.`, confirmLabel: 'Hapus', danger: true }))) return
    const { error } = await supabase.from('hari').delete().eq('id', h.id)
    if (error) await dlg.alert({ title: 'Gagal menghapus', message: error.message }); else loadData()
  }

  // Jumlah tugas tiap petugas di bulan ini (untuk label dropdown)
  const tasksPer = useMemo(() => {
    const m = {}
    for (const h of dayList) for (const s of h.sesi) for (const p of s.penugasan)
      if (p.petugas_id) m[p.petugas_id] = (m[p.petugas_id] || 0) + 1
    return m
  }, [dayList])
  const volunteerOptions = useMemo(
    () => volunteers.filter((p) => p.aktif || tasksPer[p.id] || p.id === filterId),
    [volunteers, tasksPer, filterId])

  const visible = filterId
    ? dayList.map((h) => ({ ...h, sesi: h.sesi.filter((s) => s.penugasan.some((p) => p.petugas_id === filterId)) }))
        .filter((h) => h.sesi.length)
    : dayList

  // Ringkasan untuk petugas yang difilter
  const volunteerSummary = useMemo(() => {
    if (!filterId) return null
    let tasks = 0, utama = 0, clash = 0, dayCount = 0
    for (const h of dayList) {
      const w = computeWarnings(h); let existing = false
      for (const s of h.sesi) for (const p of s.penugasan) {
        if (p.petugas_id !== filterId) continue
        tasks++; existing = true
        if (p.utama) utama++
        if (w.clash.has(p.id)) clash++
      }
      if (existing) dayCount++
    }
    return { tasks, utama, clash, days: dayCount }
  }, [dayList, filterId])
  const filterName = name[filterId] ?? (filterId ? '?' : '')

  // Petugas yang login langsung melihat jadwalnya sendiri. Sekali per buka halaman, jadi filter tetap bisa dilepas;
  // tautan ?petugas= milik orang lain tidak ditimpa. Nama petugas unik, jadi cukup dicocokkan lewat nama.
  const selfId = session && profile ? volunteers.find((p) => p.nama === profile.nama)?.id : undefined
  const filledSelf = useRef(false)
  useEffect(() => {
    if (!selfId || memuatAuth || filledSelf.current) return
    filledSelf.current = true
    if (!isAdmin && !filterId) changeParam(selfId)
  }, [selfId, memuatAuth]) // eslint-disable-line react-hooks/exhaustive-deps
  // Tampilan petugas lebih ringkas: tanpa tanda posisi utama dan tanpa judul di hari yang tertutup
  const asVolunteer = Boolean(session) && !isAdmin

  // Petugas yang diingat sudah dihapus: lupakan supaya jadwal tidak tampak kosong
  useEffect(() => {
    if (filterId && filterId === savedFilter() && volunteers.length && !name[filterId]) setFilterId('')
  }, [filterId, volunteers, name]) // eslint-disable-line react-hooks/exhaustive-deps

  // HP: saat membuka bulan berjalan, langsung ke jadwal terdekat. Sekali per bulan, tidak saat memuat ulang.
  useEffect(() => {
    if (loadedMonth !== `${ym.y}-${ym.m}`) { scrolled.current = null; return }
    if (scrolled.current === loadedMonth) return
    scrolled.current = loadedMonth
    if (!today.startsWith(monthKey) || !window.matchMedia('(max-width: 640px)').matches) return
    const i = visible.findIndex((h) => h.tanggal >= today)
    if (i > 0) document.querySelector(`[data-tanggal="${visible[i].tanggal}"]`)?.scrollIntoView({ block: 'start' })
  }, [loadedMonth]) // eslint-disable-line react-hooks/exhaustive-deps

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href)
      setCopied(true); setTimeout(() => setCopied(false), 1800)
    } catch {
      await dlg.alert({ title: 'Tautan', message: window.location.href })
    }
  }

  async function exportExcel() {
    setExcelBusy(true)
    try {
      await downloadExcel({ dayList, names: name, volunteers, year: ym.y, month: ym.m })
    } catch (ex) {
      await dlg.alert({ title: 'Gagal membuat Excel', message: ex.message || String(ex) })
    }
    setExcelBusy(false)
  }

  const totalSesi = dayList.reduce((n, h) => n + h.sesi.length, 0)

  return (
    <div>
      <div className="page-head">
        <div>
          <div className="eyebrow">{asVolunteer && filterId && filterId === selfId
            ? 'Kapan saja kamu bertugas'
            : 'Jadwal bulanan'}</div>
          <div className="month-nav">
            <button className="btn icon" onClick={() => shift(-1)} aria-label="Bulan sebelumnya">‹</button>
            <h1>{MONTH_NAMES[ym.m]} <span>{ym.y}</span></h1>
            <button className="btn icon" onClick={() => shift(1)} aria-label="Bulan berikutnya">›</button>
          </div>
        </div>
        <div className="head-right">
          <VolunteerFilter choices={volunteerOptions} tasks={tasksPer} value={filterId} onChange={setFilterId} />
          {isAdmin && <button className="btn" onClick={loadRoutine} disabled={routineBusy} title={`Tambahkan ${routineSummary(templates)} untuk setiap hari Minggu. Yang sudah ada tidak diubah.`}>{routineBusy ? 'Memuat...' : '↻ Muat ibadah rutin'}</button>}
          {isAdmin && <button className="btn primary" onClick={() => setEditDay({ day: null })}>+ Tambah hari</button>}
        </div>
      </div>

      {filterId && (
        <div className="filter-bar">
          <Avatar name={filterName} size={30} />
          <div className="who">
            <span>Jadwal petugas</span>
            <strong>{filterName}</strong>
          </div>
          <div className="btns">
            {isAdmin && <button className="btn small ghost" onClick={copyLink} title="Salin tautan jadwal ini untuk dibagikan ke petugas">{copied ? '✓ Tersalin' : 'Salin tautan'}</button>}
            <button className="btn small" onClick={() => setFilterId('')} aria-label="Hapus filter" title="Hapus filter">✕<span className="hide-sm"> Hapus filter</span></button>
          </div>
        </div>
      )}

      {volunteerSummary ? (
        <Summary items={[
          { n: volunteerSummary.tasks, label: 'tugas bulan ini' },
          { n: volunteerSummary.days, label: 'hari bertugas' },
          ...(asVolunteer ? [] : [{ n: volunteerSummary.utama, label: 'posisi utama ★' }]),
          { n: volunteerSummary.clash, label: 'bentrok', tone: volunteerSummary.clash ? 'bad' : 'ok' },
        ]} />
      ) : (
        <Summary items={[
          { n: dayList.length, label: 'hari ibadah' },
          { n: totalSesi, label: 'sesi' },
          { n: summary.empty, label: 'posisi kosong', tone: summary.empty ? 'warn' : 'ok' },
          { n: summary.clash, label: 'bentrok', tone: summary.clash ? 'bad' : 'ok' },
          ...(misassigned ? [{ n: misassigned, label: 'ditugaskan tapi tidak bisa', tone: 'bad' }] : []),
        ]} />
      )}

      {isAdmin && published !== null && loadedMonth === `${ym.y}-${ym.m}` && (
        <div className="terbit-bar">
          <span className={'badge ' + (published ? 'terbit' : 'draft')}>{published ? 'Terbit' : 'Draft'}</span>
          <span className="ket">{published ? 'Bisa dilihat semua orang.' : 'Hanya terlihat oleh admin.'}</span>
          <button className={'btn small' + (published ? '' : ' primary')} onClick={togglePublish} disabled={publishBusy || (!published && totalSesi === 0)}>
            {published ? 'Tarik ke draft' : 'Publikasikan'}
          </button>
        </div>
      )}

      {/* Status form cukup sekali per bulan; bulan yang sudah lewat tidak perlu */}
      {isAdmin && availability && loadedMonth === `${ym.y}-${ym.m}` && monthKey >= today.slice(0, 7) && totalSesi > 0 && (() => {
        const active = volunteers.filter((p) => p.aktif)
        const done = active.filter((p) => availability.done.has(p.id)).length
        return (
          <div className="sedia-bar">
            <span><b>Form ketersediaan</b> {done} dari {active.length} petugas sudah isi</span>
            <Link className="btn small" to={`/ketersediaan?bulan=${monthKey}`}>Lihat rekap</Link>
          </div>
        )
      })()}

      {err && <p className="err">{err}</p>}
      {loadedMonth !== `${ym.y}-${ym.m}` ? <p className="muted">Memuat...</p> : visible.length === 0 ? (
        <div className="card empty">{filterId ? `${filterName} tidak bertugas di ${MONTH_NAMES[ym.m]} ${ym.y}.` : isAdmin ? 'Belum ada jadwal bulan ini.' : 'Belum ada jadwal yang diterbitkan untuk bulan ini.'}{isAdmin && !filterId && <div className="empty-cta"><button className="btn primary" onClick={loadRoutine} disabled={routineBusy}>↻ Muat ibadah rutin</button></div>}</div>
      ) : (
        <div className="hari-list">
          {visible.map((h) => {
            const w = computeWarnings(h)
            const t = dateParts(h.tanggal)
            const className = h.judul ? 'khusus' : t.dayIndex === 0 ? 'minggu' : ''
            const past = h.tanggal < today
            const isOpen = openDays[h.id] ?? !past
            const setOpen = (v) => setOpenDays((m) => ({ ...m, [h.id]: v }))
            // Tertutup: cukup satu baris; tombol admin & detail muncul setelah dibuka
            if (!isOpen) return (
              <button type="button" className={'day-ringkas ' + className + (past ? ' lewat' : '')} key={h.id} data-tanggal={h.tanggal}
                onClick={() => setOpen(true)} aria-expanded={false}>
                <span className="panah" aria-hidden="true">›</span>
                <span className="tgl">{t.dow}, {t.dayOfMonth} {t.monthShort}</span>
                {!asVolunteer && <span className="judul-ringkas">{h.judul}</span>}
              </button>
            )
            return (
              <section className={'day ' + className + (past ? ' lewat' : '')} key={h.id} data-tanggal={h.tanggal}>
                <div className="day-date">
                  {/* Layar sempit: seluruh bar tanggal bisa diketuk untuk menutup */}
                  <button type="button" className="date-toggle only-sm" onClick={() => setOpen(false)} aria-expanded
                    aria-label={`Tutup jadwal ${dateLabel(h.tanggal)}`}>
                    <span className="panah" aria-hidden="true">›</span>
                  </button>
                  <span className="dow">{t.dow}</span>
                  <span className="dnum">{t.dayOfMonth}</span>
                  <span className="mon">{t.monthShort}</span>
                  {h.tanggal === today && <span className="hari-ini">Hari ini</span>}
                </div>
                <div className="day-body">
                  <div className="day-head">
                    <div className="day-title">
                      <button type="button" className="day-toggle" onClick={() => setOpen(false)} aria-expanded
                        aria-label={`Tutup jadwal ${dateLabel(h.tanggal)}`}>
                        <span className="panah" aria-hidden="true">›</span>
                      </button>
                      {h.judul && <span className="judul">{h.judul}</span>}
                      <h3>{dateLabel(h.tanggal)}</h3>
                    </div>
                    {isAdmin && (
                      <div className="btns hide-sm">
                        {!h.catatan && <button className="btn small ghost" onClick={() => setEditDay({ day: h, focus: 'catatan' })}>+ Catatan</button>}
                        <button className="btn small" onClick={() => { setOpen(true); setEditSession({ day: h, session: null }) }}>+ Sesi</button>
                        <button className="btn small" onClick={() => setEditDay({ day: h })}>Edit</button>
                        <button className="btn small danger" onClick={() => deleteDay(h)}>Hapus</button>
                      </div>
                    )}
                    {isAdmin && (
                      <div className="day-actions only-sm">
                        <button className="btn small" onClick={() => setEditSession({ day: h, session: null })}>+ Sesi</button>
                        <ActionMenu heading={dateLabel(h.tanggal)} items={[
                          { label: h.catatan ? 'Ubah catatan' : 'Tambah catatan', onClick: () => setEditDay({ day: h, focus: 'catatan' }) },
                          { label: 'Edit hari', onClick: () => setEditDay({ day: h }) },
                          { label: 'Hapus hari', danger: true, onClick: () => deleteDay(h) },
                        ]} />
                      </div>
                    )}
                  </div>
                  {isAdmin && h.catatan && (
                    <div className="catatan">
                      <span>Catatan</span>
                      <p>{h.catatan}</p>
                    </div>
                  )}
                  {isAdmin && availability && (() => {
                    const list = dayUnavailability(availability.unavailability, h.tanggal).filter((x) => name[x.petugas_id])
                    if (!list.length) return null
                    return (
                      <div className="sedia-info">
                        <span>Tidak bisa / ragu</span>
                        {list.map((x) => <b className={'tag halangan ' + x.status} key={x.petugas_id + x.status}>{x.status === 'ragu' ? '? ' : '✕ '}{name[x.petugas_id]}{x.jam.length ? ` · ${x.jam.join(', ')}` : ''}</b>)}
                      </div>
                    )
                  })()}
                  <ol className="timeline">
                    {h.sesi.map((s) => (
                      <li className="tl-item" key={s.id}>
                        <div className="tl-time">{s.jam ? displayTime(s.jam) : '—'}</div>
                        <div className="tl-rail" aria-hidden="true" />
                        <div className={'sesi' + (editSession?.session?.id === s.id ? ' editing' : '')}>
                          <div className="sesi-head">
                            {s.jam && <span className="jam sesi-jam">{displayTime(s.jam)}</span>}
                            <strong>{s.nama}</strong>
                            {isAdmin && (
                              <span className="btns hide-sm">
                                <button className="btn small ghost" onClick={() => setEditSession({ day: h, session: s })}>Edit</button>
                                <button className="btn small ghost danger" onClick={() => deleteSession(s)}>Hapus</button>
                              </span>
                            )}
                            {isAdmin && (
                              <span className="sesi-aksi only-sm">
                                <ActionMenu heading={[s.nama, s.jam && displayTime(s.jam)].filter(Boolean).join(' · ')} items={[
                                  { label: 'Edit sesi', onClick: () => setEditSession({ day: h, session: s }) },
                                  { label: 'Hapus sesi', danger: true, onClick: () => deleteSession(s) },
                                ]} />
                              </span>
                            )}
                          </div>
                          <ul className="plist">
                            {s.penugasan.map((p) => {
                              const empty = w.empty.has(p.id), clash = w.clash.has(p.id)
                              const hit = filterId && p.petugas_id === filterId
                              const absent = isAdmin && availability && p.petugas_id && statusAt(availability.unavailability, p.petugas_id, h.tanggal, s.jam)
                              return (
                                <li key={p.id} className={(hit ? 'hit ' : '') + (clash ? 'bentrok' : '')}>
                                  <span className="plabel">{p.posisi}{p.utama && !asVolunteer && <i className="star" title="Posisi utama / penanggung jawab">★</i>}</span>
                                  <span className="pname">
                                    {p.petugas_id ? (<><Avatar name={name[p.petugas_id] ?? '?'} /><span>{name[p.petugas_id] ?? '?'}</span></>) : <span className="empty">Belum terisi</span>}
                                    {clash && <span className="warn-ico" title="Petugas ini juga bertugas di sesi lain pada jam yang sama">⚠</span>}
                                    {absent && <span className={'absen ' + absent} title={absent === 'ragu' ? 'Petugas menandai ragu pada jam ini' : 'Petugas menandai tidak bisa pada jam ini'}>{absent === 'ragu' ? 'ragu' : 'tidak bisa'}</span>}
                                  </span>
                                </li>
                              )
                            })}
                          </ul>
                        </div>
                      </li>
                    ))}
                    {h.sesi.length === 0 && <p className="muted">Belum ada sesi.</p>}
                  </ol>
                </div>
              </section>
            )
          })}
        </div>
      )}

      {editSession && (
        <SessionEditor key={editSession.session?.id ?? 'baru-' + editSession.day.id} {...editSession} dayList={dayList} templates={templates} positionList={positionList} volunteers={volunteers} unavailability={availability?.unavailability}
          onClose={() => setEditSession(null)} onSaved={() => { setEditSession(null); loadData() }} />
      )}
      {isAdmin && loadedMonth === `${ym.y}-${ym.m}` && totalSesi > 0 && (
        <div className="page-foot">
          <button className="btn" onClick={() => setShowMessageExport(true)} title="Buat draf pesan jadwal bulan ini untuk dibroadcast (mis. WhatsApp)">✉ Export ke pesan</button>
          <button className="btn" onClick={exportExcel} disabled={excelBusy} title="Unduh file Excel jadwal bulan ini beserta catatan hari dan catatan petugas">{excelBusy ? 'Menyiapkan...' : '⬇ Export lengkap (Excel)'}</button>
        </div>
      )}

      {showMessageExport && (
        <ExportMessage dayList={dayList} names={name} year={ym.y} month={ym.m} onClose={() => setShowMessageExport(false)} />
      )}
      {editDay && (
        <DayEditor day={editDay.day} focus={editDay.focus} defaultDate={toISO(new Date(ym.y, ym.m, 1))}
          onClose={() => setEditDay(null)} onSaved={() => { setEditDay(null); loadData() }} />
      )}
    </div>
  )
}
