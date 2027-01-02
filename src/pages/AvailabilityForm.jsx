import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { supabase } from '../supabase.js'
import { useVolunteer } from '../volunteerSession.jsx'
import { useDialog } from '../components/Dialog.jsx'
import { MONTH_NAMES, nextMonth, timesOfDay, timeMinutes, monthKey, timeKey, dateLabel, parseDate, toISO } from '../lib.js'

const key = (date, time) => `${date}|${time}`
const CHOICES = [['bisa', '✓ Bisa'], ['ragu', '? Ragu'], ['tidak', '✕ Tidak']]

// Kelompokkan hari per minggu (Senin–Minggu), untuk pilihan cepat
function byWeek(days) {
  const lookup = new Map()
  for (const h of days) {
    const d = parseDate(h.tanggal)
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
    const monday = toISO(d)
    if (!lookup.has(monday)) lookup.set(monday, [])
    lookup.get(monday).push(h)
  }
  return [...lookup]
}

// Rentang 7 hari penuh, mis. "4–10 Jan" atau "28 Des – 3 Jan"
function weekLabel(monday) {
  const a = parseDate(monday), b = parseDate(monday)
  b.setDate(b.getDate() + 6)
  const monthShort = (d) => MONTH_NAMES[d.getMonth()].slice(0, 3)
  return a.getMonth() === b.getMonth() ? `${a.getDate()}–${b.getDate()} ${monthShort(b)}` : `${a.getDate()} ${monthShort(a)} – ${b.getDate()} ${monthShort(b)}`
}
const daySlots = (days) => days.flatMap((h) => timesOfDay(h.sesi).map((time) => ({ k: key(h.tanggal, time), tanggal: h.tanggal, jam: time, sesi: h.sesi })))
// Slot kebaktian Minggu: sesi bernama "KM ..." di hari Minggu
const kmSlots = (s) => parseDate(s.tanggal).getDay() === 0 && s.sesi.some((x) => timeKey(x.jam) === s.jam && /^KM\b/i.test(x.nama))

// Form ketersediaan milik petugas yang sedang masuk.
export default function AvailabilityForm() {
  const { session, signIn: login } = useVolunteer()
  const dlg = useDialog()
  const [params, setParams] = useSearchParams()
  const [monthStart, setMonthStart] = useState(null) // bulan bawaan bila link tanpa ?bulan=
  const request = params.get('bulan')
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(request ?? '') ? request : monthStart
  const [dirty, setDirty] = useState(false) // ada pilihan yang belum disimpan
  const [data, setData] = useState(undefined) // undefined = memuat, null = tidak bisa dibuka
  const [choose, setSelected] = useState(() => new Map()) // kunci -> 'ragu' | 'tidak'; tidak ada = bisa
  const [note, setNote] = useState('')
  const [status, setStatus] = useState('') // '' | 'simpan' | 'ok'
  const [err, setErr] = useState('')

  useEffect(() => {
    const current = new Date(), later = nextMonth()
    supabase.from('form_buka').select('bulan').gte('bulan', monthKey(current.getFullYear(), current.getMonth())).order('bulan').limit(1)
      .then(({ data: d }) => setMonthStart(d?.[0]?.bulan ?? monthKey(later.y, later.m)))
  }, [])

  useEffect(() => {
    if (!month) return
    setData(undefined); setStatus(''); setErr(''); setDirty(false)
    let cancel = false // bulan digeser cepat: jawaban lama diabaikan
    ;(async () => {
      const { data: d, error } = await supabase.rpc('form_baca', { p_sesi: session, p_bulan: month })
      if (cancel) return
      if (error) { setData(null); return }
      if (!d) { login(null); return } // sesi habis
      if (!d.buka) { setData(d); return }
      const start = new Map()
      for (const t of d.tidak_bisa) {
        const st = t.status === 'ragu' ? 'ragu' : 'tidak'
        if (t.jam !== '') { start.set(key(t.tanggal, timeKey(t.jam)), st); continue }
        const h = d.hari.find((x) => x.tanggal === t.tanggal)
        timesOfDay(h?.sesi).forEach((j) => start.set(key(t.tanggal, j), st))
      }
      setSelected(start); setNote(d.catatan ?? ''); setData(d)
    })()
    return () => { cancel = true }
  }, [session, month, login])

  async function shift(n) {
    if (dirty && !(await dlg.confirm({ title: 'Pindah bulan?', message: 'Pilihan yang belum disimpan akan hilang.', confirmLabel: 'Pindah', danger: true }))) return
    const [y, m] = month.split('-').map(Number)
    const d = new Date(y, m - 1 + n, 1)
    setParams({ bulan: monthKey(d.getFullYear(), d.getMonth()) }, { replace: true })
  }

  function change(k, value) {
    setStatus(''); setDirty(true)
    setSelected((s) => { const n = new Map(s); if (value === 'bisa') n.delete(k); else n.set(k, value); return n })
  }

  // ---- Pilihan cepat ----
  const all = daySlots(data?.hari ?? [])
  const off = (s) => choose.get(s.k) === 'tidak'
  const sunday = byWeek(data?.hari ?? []).map(([monday, weekDays]) => {
    const slot = daySlots(weekDays)
    return { slot, label: weekLabel(monday), off: slot.length > 0 && slot.every(off) }
  })
  const wholeMonthOff = all.length > 0 && all.every(off)
  // Minggu yang di-off penuh tidak ikut menentukan pilihan KM, kecuali tidak ada minggu lain
  const activeWeekSlots = sunday.filter((w) => !w.off).flatMap((w) => w.slot)
  const activeSlots = activeWeekSlots.some(kmSlots) ? activeWeekSlots : all
  const kmTime = [...new Set(all.filter(kmSlots).map((s) => s.jam))].sort((a, b) => timeMinutes(a) - timeMinutes(b))
  const kmUnavailable = kmTime.filter((j) => activeSlots.filter((s) => kmSlots(s) && s.jam === j).every(off))

  function setMany(slot, value) {
    setStatus(''); setDirty(true)
    setSelected((previous) => {
      const n = new Map(previous)
      for (const s of slot) { const v = value(s); if (v === 'bisa') n.delete(s.k); else if (v) n.set(s.k, v) }
      return n
    })
  }
  // Menyalakan menimpa semua pilihan, jadi ditanya dulu; mematikan langsung saja
  async function monthOff() {
    if (!wholeMonthOff && !(await dlg.confirm({
      title: 'Libur sebulan penuh?',
      message: `Semua jadwal ${MONTH_NAMES[Number(month.slice(5)) - 1]} ${month.slice(0, 4)} ditandai Tidak, menggantikan pilihanmu sebelumnya.`,
      confirmLabel: 'Ya, libur', danger: true,
    }))) return
    setMany(all, () => (wholeMonthOff ? 'bisa' : 'tidak'))
  }
  // Saat minggu diaktifkan lagi, KM yang ditandai tidak bisa tetap berlaku
  const weekOff = (w) => setMany(w.slot, (s) => (!w.off || (kmSlots(s) && kmUnavailable.includes(s.jam)) ? 'tidak' : 'bisa'))
  // Hanya mengubah KM yang dipilih; jam lain dibiarkan
  const kmNo = (time) => setMany(activeSlots.filter((s) => kmSlots(s) && s.jam === time), () => (kmUnavailable.includes(time) ? 'bisa' : 'tidak'))

  const noCount = all.filter(off).length
  const maybeCount = all.filter((s) => choose.get(s.k) === 'ragu').length
  const stored = status === 'ok' || Boolean(data?.diisi_pada)

  async function save(e) {
    e.preventDefault()
    setStatus('simpan'); setErr('')
    const content = []
    for (const h of data.hari) {
      const all = timesOfDay(h.sesi)
      const value = all.map((j) => choose.get(key(h.tanggal, j)))
      // Semua jam sama = seharian, supaya sesi yang ditambahkan belakangan ikut terhitung
      if (value[0] && value.every((v) => v === value[0])) content.push({ tanggal: h.tanggal, jam: '', status: value[0] })
      else all.forEach((time, i) => { if (value[i]) content.push({ tanggal: h.tanggal, jam: time, status: value[i] }) })
    }
    const { error } = await supabase.rpc('form_simpan', { p_sesi: session, p_bulan: month, p_tidak_bisa: content, p_catatan: note })
    if (error?.message.includes('sesi berakhir')) login(null)
    else if (error?.message.includes('form belum dibuka')) setData({ buka: false })
    else if (error) { setErr(`Gagal menyimpan. Coba lagi, atau hubungi pengurus. (${error.message})`); setStatus('') } else { setStatus('ok'); setDirty(false) }
  }

  if (!month) return <p className="muted">Memuat...</p>
  const [y, m] = month.split('-').map(Number)
  const header = (
    <div>
      <div className="month-nav">
        <button type="button" className="btn icon" onClick={() => shift(-1)} aria-label="Bulan sebelumnya">‹</button>
        <h2>{MONTH_NAMES[m - 1]} <span>{y}</span></h2>
        <button type="button" className="btn icon" onClick={() => shift(1)} aria-label="Bulan berikutnya">›</button>
      </div>
    </div>
  )
  if (!data?.buka) {
    return (
      <div className="isi">
        {header}
        {data === undefined ? <p className="muted">Memuat...</p> : (
          <div className="card empty">
            {data === null ? 'Form bulan ini gagal dimuat. Cek koneksi, lalu muat ulang.'
              : `Form ${MONTH_NAMES[m - 1]} ${y} sedang tidak dibuka. Tunggu info dari pengurus.`}
          </div>
        )}
      </div>
    )
  }

  return (
    <form className="isi" onSubmit={save}>
      {header}
      <p className="muted">Tandai yang <b>Tidak</b> bisa atau masih <b>Ragu</b>. Sisanya dianggap bisa.</p>

      {/* Ringkasan isian + Simpan di atas; tombol kedua ada di bawah */}
      {data.hari.length > 0 && (
        <div className="isi-atas">
          <div>
            <strong>{noCount || maybeCount ? [noCount && `${noCount} tidak`, maybeCount && `${maybeCount} ragu`].filter(Boolean).join(' · ') : 'Semua bisa'}</strong>
            <span className={dirty ? 'belum' : stored ? 'sudah' : ''}>{dirty ? '● Belum disimpan' : stored ? '✓ Tersimpan' : 'Belum pernah disimpan'}</span>
          </div>
          <button className="btn primary" disabled={status === 'simpan'}>{status === 'simpan' ? 'Menyimpan...' : 'Simpan'}</button>
          {err && <p className="err">{err}</p>}
        </div>
      )}

      {data.hari.length === 0 ? <div className="card empty">Jadwal bulan ini belum disiapkan pengurus.</div> : (
        <>
          <section className="card isi-cepat" aria-label="Pilihan cepat">
            <h3>Pilihan cepat</h3>
            <div>
              <span className="hint">Libur per minggu (Senin–Minggu)</span>
              <div className="isi-chip rata">
                {sunday.map((w) => (
                  <button type="button" key={w.label} className={w.off ? 'off' : ''} aria-pressed={w.off} onClick={() => weekOff(w)}>{w.label}</button>
                ))}
              </div>
            </div>
            {kmTime.length > 1 && (
              <div>
                <span className="hint">Tidak bisa di KM</span>
                <div className="isi-chip rata">
                  {kmTime.map((j, i) => (
                    <button type="button" key={j} className={kmUnavailable.includes(j) ? 'off' : ''} aria-pressed={kmUnavailable.includes(j)} onClick={() => kmNo(j)}>KM {i + 1} · {j}</button>
                  ))}
                </div>
                <span className="hint">Kegiatan di luar kebaktian Minggu tidak berubah.</span>
              </div>
            )}
            <label className="isi-toggle">
              Libur sebulan penuh
              <span className="switch"><input type="checkbox" role="switch" checked={wholeMonthOff} onChange={monthOff} /><span className="track" /></span>
            </label>
          </section>
          {data.hari.map((h) => (
            <section className="card isi-hari" key={h.tanggal}>
              <h3>{dateLabel(h.tanggal)}</h3>
              {h.judul && <span className="hint">{h.judul}</span>}
              <div className="isi-jam">
                {timesOfDay(h.sesi).map((j) => {
                  const k = key(h.tanggal, j), value = choose.get(k) ?? 'bisa'
                  const name = [...new Set(h.sesi.filter((s) => timeKey(s.jam) === j).map((s) => s.nama))].join(', ')
                  return (
                    <div className={'isi-slot ' + value} key={k} role="group" aria-label={`${j || 'Seharian'} ${name}`}>
                      <div className="isi-judul"><b>{j || 'Seharian'}</b><span>{name}</span></div>
                      <div className="isi-opsi">
                        {CHOICES.map(([v, label]) => (
                          <button type="button" key={v} className={v + (value === v ? ' on' : '')} aria-pressed={value === v} onClick={() => change(k, v)}>{label}</button>
                        ))}
                      </div>
                    </div>
                  )
                })}
              </div>
            </section>
          ))}
          <label className="isi-catatan">Catatan untuk pengurus (opsional)
            <textarea rows={3} maxLength={500} value={note} onChange={(e) => { setNote(e.target.value); setStatus(''); setDirty(true) }} />
          </label>
          {/* Pesan lengkap dan tombol simpan di akhir form */}
          <div className="isi-bawah">
            {err && <p className="err" role="alert">{err}</p>}
            {status === 'ok' && <p className="isi-ok" role="status">✓ Tersimpan. Masih bisa diubah selama form dibuka.</p>}
            <button className="btn primary isi-kirim" disabled={status === 'simpan'}>{status === 'simpan' ? 'Menyimpan...' : 'Simpan ketersediaan'}</button>
          </div>
        </>
      )}
    </form>
  )
}
