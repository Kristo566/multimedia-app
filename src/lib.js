export const SKILLS = ['Visual', 'Audio', 'Monitoring', 'Camera', 'Magang']
// Level senioritas petugas, hanya terlihat admin
export const LEVEL = ['Junior', 'Mid', 'Senior']

const DAY_NAMES = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu']
export const MONTH_NAMES = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus',
  'September', 'Oktober', 'November', 'Desember']

// "2026-12-06" -> Date lokal (hindari geser zona waktu)
export function parseDate(s) {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}
export const pad = (n) => String(n).padStart(2, '0')
export const toISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export function dateLabel(s) {
  const d = parseDate(s)
  return `${DAY_NAMES[d.getDay()]}, ${d.getDate()} ${MONTH_NAMES[d.getMonth()]} ${d.getFullYear()}`
}
export const weekdayIndex = (s) => parseDate(s).getDay()

export function monthRange(year, month /* 0-based */) {
  const start = new Date(year, month, 1)
  const end = new Date(year, month + 1, 0)
  return [toISO(start), toISO(end)]
}

// Jadwal menampilkan petugas yang boleh mengisi posisi tertentu
export function volunteersForPosition(volunteers, positionList, positionName, showAll) {
  const p = positionList.find((x) => x.nama === positionName)
  const active = volunteers.filter((x) => x.aktif)
  if (showAll || !p || !p.bidang?.length) return active
  return active.filter((x) => x.bidang?.some((b) => p.bidang.includes(b)))
}

// Peringatan: posisi kosong & petugas ganda di sesi yang jamnya sama pada hari yang sama
export function computeWarnings(day) {
  const empty = new Set() // penugasan.id
  const clash = new Map() // penugasan.id -> nama sesi lain
  const byTime = {}
  for (const s of day.sesi) {
    for (const p of s.penugasan) {
      if (!p.petugas_id) empty.add(p.id)
      else (byTime[s.jam ?? '-'] ||= {}, (byTime[s.jam ?? '-'][p.petugas_id] ||= []).push({ p, s }))
    }
  }
  for (const time of Object.values(byTime))
    for (const list of Object.values(time))
      if (list.length > 1) list.forEach(({ p }) => clash.set(p.id, true))
  return { empty, clash }
}

const DAY_NAMES_SHORT = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab']
export function dateParts(str) {
  const d = parseDate(str)
  return { dow: DAY_NAMES_SHORT[d.getDay()], dayOfMonth: d.getDate(), monthShort: MONTH_NAMES[d.getMonth()].slice(0, 3), dayIndex: d.getDay() }
}
export const initials = (name = '') => name.trim().split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase()
export function hue(name = '') {
  let h = 0
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 360
  return h
}

export const timeMinutes = (j) => {
  const m = /^(\d{1,2})[.:](\d{2})$/.exec(j || '')
  return m ? Number(m[1]) * 60 + Number(m[2]) : 99999
}
export const compareSessions = (a, b) => timeMinutes(a.jam) - timeMinutes(b.jam) || a.urutan - b.urutan
export const displayTime = (j) => (j ? j.replace(':', '.') : '')

// Template boleh punya beberapa jam bawaan; disimpan di kolom `jam` sebagai teks dipisah koma, mis. "06.00, 18.00".
// Template lama dengan satu jam tetap valid.
const tidyTime = (x) => { const m = /^(\d{1,2})[.:](\d{2})$/.exec(x.trim()); return m ? `${m[1].padStart(2, '0')}.${m[2]}` : x.trim() }
export const timeList = (j) => [...new Set(String(j ?? '').split(',').map(tidyTime).filter(Boolean))]
  .sort((a, b) => timeMinutes(a) - timeMinutes(b))
export const joinTimes = (list) => timeList(list.join(',')).join(', ')

// ---- Ibadah rutin (dipakai tombol "Muat ibadah rutin") ----
// Ubah daftar ini jika jadwal rutin berubah. Nama sesi & posisi diambil dari template di halaman Template:
//   1) template yang namanya ada di `template` (nama sekarang + nama lama), atau
//   2) template dengan jam bawaan `jamTemplate` dan susunan posisi sama dengan `fallback` (bila template diganti nama).
// Jika tidak ada yang cocok, dipakai `nama` dan `fallback`.
const NON_LIVE_POSITIONS = [['Visual', false], ['Audio', true], ['Monitoring', false]]
const LIVE_POSITIONS = [['Slide', false], ['Stream', false], ['Audio', false], ['Camera', false], ['Switcher', true], ['Monitoring', false], ['Magang', false]]
export const ROUTINE_SERVICES = [
  { nama: 'KM Non Streaming', jam: '06.00', template: ['KM Non Streaming', 'IM'], templateTime: '06.00', fallback: NON_LIVE_POSITIONS },
  { nama: 'KM Live Streaming', jam: '10.00', template: ['KM Live Streaming', 'LS'], templateTime: '10.00', fallback: LIVE_POSITIONS },
  { nama: 'KM Non Streaming', jam: '18.00', template: ['KM Non Streaming', 'IM'], templateTime: '06.00', fallback: NON_LIVE_POSITIONS },
]

export function sundaysInMonth(year, month /* 0-based */) {
  const result = []
  const end = new Date(year, month + 1, 0).getDate()
  for (let d = 1; d <= end; d++) if (new Date(year, month, d).getDay() === 0) result.push(toISO(new Date(year, month, d)))
  return result
}

export function templateForRoutine(routine, templates) {
  for (const n of routine.template) {
    const t = templates.find((x) => x.nama === n)
    if (t) return t
  }
  const key = (ps) => ps.map((p) => p.join(':')).sort().join('|')
  const target = key(routine.fallback)
  return templates.find((t) => timeList(t.jam).some((j) => timeMinutes(j) === timeMinutes(routine.templateTime))
    && key((t.posisi ?? []).map((p) => [p.posisi, !!p.utama])) === target)
}
export const routineName = (routine, templates) => templateForRoutine(routine, templates)?.nama ?? routine.nama

export function routinePositions(routine, templates) {
  const t = templateForRoutine(routine, templates)
  if (t && t.posisi?.length) return t.posisi.map((p) => ({ posisi: p.posisi, utama: !!p.utama }))
  return routine.fallback.map(([position, utama]) => ({ posisi: position, utama }))
}
// Teks ringkas untuk dialog/tooltip, mis. "KM Non Streaming 06.00, KM Live Streaming 10.00, ..."
export const routineSummary = (templates) => ROUTINE_SERVICES.map((r) => `${routineName(r, templates)} ${r.jam}`).join(', ')

// Hitung apa yang akan ditambahkan, tanpa menulis apa pun.
// existingDays: [{ tanggal, sesi: [{ jam }] }]
export function routinePlan(year, month, existingDays) {
  const existing = Object.fromEntries(existingDays.map((h) => [h.tanggal, h]))
  const plan = []; let skipped = 0
  for (const date of sundaysInMonth(year, month)) {
    const existingTimes = new Set((existing[date]?.sesi ?? []).map((s) => timeMinutes(s.jam)))
    for (const r of ROUTINE_SERVICES) {
      if (existingTimes.has(timeMinutes(r.jam))) skipped++
      else plan.push({ tanggal: date, routine: r })
    }
  }
  return { plan, skipped, weekCount: sundaysInMonth(year, month).length }
}

// ---- Ekspor pesan (broadcast WhatsApp) ----
// Sesi ibadah raya (IM, LS, Ibadah, KM ..., "Malam Tahun Baru LS", dst.) cukup ditulis dengan jamnya;
// sesi lain (KOREM, Katekisasi, Seminar ...) ditulis lengkap dengan namanya.
const GENERAL_SERVICE = /^(ibadah|km\b.*|(.*\s)?(im|ls))$/i
export const isGeneralService = (s) => GENERAL_SERVICE.test((s.nama ?? '').trim())

export const MESSAGE_GREETING = (month, year) =>
  `Semangat Pagi! Berikut jadwal pelayanan Multimedia selama bulan ${MONTH_NAMES[month]} ${year} ya ✨`
export const MESSAGE_CLOSING =
  'Mohon kehadirannya minimal 60 menit sebelum ibadah dimulai untuk koordinasi dan persiapan teknis. Tetap semangat melayani! 🙏'

// dayList: [{ tanggal, judul, sesi: [{ nama, jam, penugasan: [{ posisi, utama, petugas_id }] }] }], names: { petugas_id: nama }
// Mengembalikan { text, empty } — `empty` = jumlah posisi belum terisi (ditulis "- (Posisi)" di pesan).
export function buildMessage(dayList, name, year, month) {
  const blok = []; let empty = 0; let filled = 0
  for (const h of dayList) {
    const rows = []
    // Ibadah raya dulu, lalu sesi lain; masing-masing urut jam (sort stabil)
    const session = [...h.sesi].sort((a, b) => isGeneralService(b) - isGeneralService(a) || compareSessions(a, b))
    for (const s of session) {
      const people = []
      for (const p of s.penugasan) {
        if (!p.petugas_id) { empty++; people.push(`- (${p.posisi})`); continue }
        filled++
        people.push(`${name[p.petugas_id] ?? '?'}${p.utama ? '*' : ''} (${p.posisi})`)
      }
      if (!people.length) continue
      const time = displayTime(s.jam)
      const label = isGeneralService(s) ? (time || s.nama) : `${s.nama}${time ? ` (${time})` : ''}`
      rows.push(`${label}: ${people.join(', ')}`)
    }
    if (!rows.length) continue
    blok.push([dateLabel(h.tanggal) + (h.judul ? ` (${h.judul})` : ''), ...rows].join('\n'))
  }
  const text = [MESSAGE_GREETING(month, year), ...blok, MESSAGE_CLOSING].join('\n\n')
  return { text, empty, hasSchedule: filled > 0 }
}

// ---- Ketersediaan petugas (dari form /akun/ketersediaan) ----
export const monthKey = (y, m /* 0-based */) => `${y}-${pad(m + 1)}`
export function nextMonth(from = new Date()) {
  const d = new Date(from.getFullYear(), from.getMonth() + 1, 1)
  return { y: d.getFullYear(), m: d.getMonth() }
}
// Jam disamakan bentuknya ("6:00" = "06.00"); sesi tanpa jam = ''
export const timeKey = (j) => (timeMinutes(j) === 99999 ? (j ?? '').trim() : tidyTime(j))

// Jam-jam sesi pada satu hari, tanpa duplikat
export const timesOfDay = (session) => [...new Set((session ?? []).map((s) => timeKey(s.jam)))]
  .sort((a, b) => timeMinutes(a) - timeMinutes(b))

// rows: [{ petugas_id, tanggal, jam, status: 'tidak' | 'ragu' }]; jam '' = seharian
// Mengembalikan 'tidak', 'ragu', atau null (bisa)
export function statusAt(rows, volunteerId, date, time) {
  const matching = rows.filter((k) =>
    k.petugas_id === volunteerId && k.tanggal === date && (k.jam === '' || timeKey(k.jam) === timeKey(time)))
  if (!matching.length) return null
  return matching.every((k) => k.status === 'ragu') ? 'ragu' : 'tidak'
}

// Siapa saja yang tidak bisa / ragu pada satu tanggal: [{ petugas_id, status, jam: ['06.00'] }], jam kosong = seharian.
// Yang tidak bisa lebih dulu, lalu yang ragu.
export function dayUnavailability(rows, date) {
  const m = new Map()
  for (const k of rows) {
    if (k.tanggal !== date) continue
    const status = k.status === 'ragu' ? 'ragu' : 'tidak'
    const key = `${k.petugas_id}|${status}`
    if (!m.has(key)) m.set(key, { petugas_id: k.petugas_id, status, jam: [] })
    m.get(key).jam.push(k.jam)
  }
  return [...m.values()]
    .map((x) => ({ ...x, jam: x.jam.includes('') ? [] : x.jam.sort((a, b) => timeMinutes(a) - timeMinutes(b)) }))
    .sort((a, b) => (a.status === 'ragu') - (b.status === 'ragu'))
}

// ---- Data tambahan petugas ----
// "0812-3456 7890" / "+62 812..." -> "6281234567890" (format wa.me). '' bila tidak masuk akal.
export function waNumber(s) {
  let d = String(s ?? '').replace(/\D/g, '')
  if (d.startsWith('0')) d = '62' + d.slice(1)
  else if (d.startsWith('8')) d = '62' + d
  return /^\d{9,15}$/.test(d) ? d : ''
}
// Bagian sesudah +62, hanya angka: "0895-0596 2043" / "+62 895..." -> "89505962043"
export const localNumber = (s) => String(s ?? '').replace(/\D/g, '').replace(/^(62)?0*/, '').slice(0, 12)
