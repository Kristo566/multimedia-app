// Alur satu pesan masuk. `db` disuntikkan (lihat db.js), jadi bisa diuji tanpa Supabase.
// Tahap ini belum mengubah jadwal: perintah tukar hanya melaporkan hasil deteksi.
import { parseCommand, normalizePhone } from './commands.js'
// Dipakai bersama web, supaya isi /lihatjadwal selalu sama dengan tombol ekspor pesan
import { buildMessage } from '../../../src/lib.js'

const DAY_NAMES = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab']
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
const tgl = (s) => { const d = new Date(s); return `${DAY_NAMES[d.getUTCDay()]} ${d.getUTCDate()} ${MONTH_SHORT[d.getUTCMonth()]}` }
const addDays = (s, n) => new Date(Date.parse(s) + n * 864e5).toISOString().slice(0, 10)
const sameTime = (a, b) => String(a ?? '').replace(':', '.').padStart(5, '0') === b

export const MAX_PER_MINUTE = 5

const helpText = (contact) => [
  'Perintah yang tersedia:',
  '/lihatjadwal [bulan|minggu|me]',
  '/tukerjadwal 10-Jan @pengganti (masih uji coba, jadwal belum diubah)',
  '/bantuan',
  contact ? `Butuh bantuan: ${contact}` : 'Butuh bantuan: hubungi pengurus.',
].join('\n')

const taskLine = (t) => `- ${tgl(t.tanggal)} ${t.jam ?? ''} ${t.sesi}: ${t.posisi}`.replace('  ', ' ')

// Baris datar dari bot_jadwal -> bentuk yang dipakai buildMessage: hari > sesi > penugasan
function monthMessage(rows, today) {
  const days = new Map(), sessions = new Map(), names = {}
  for (const r of rows) {
    if (!days.has(r.tanggal)) days.set(r.tanggal, { tanggal: r.tanggal, judul: r.judul, sesi: [] })
    if (!sessions.has(r.sesi_id)) {
      sessions.set(r.sesi_id, { nama: r.sesi, jam: r.jam, urutan: r.urutan, penugasan: [] })
      days.get(r.tanggal).sesi.push(sessions.get(r.sesi_id))
    }
    sessions.get(r.sesi_id).penugasan.push({ posisi: r.posisi, utama: r.utama, petugas_id: r.petugas_id })
    if (r.petugas_id) names[r.petugas_id] = r.nama
  }
  const [year, month] = today.split('-').map(Number)
  return buildMessage([...days.values()], names, year, month - 1).text
}

async function showSchedule(range, volunteer, today, db) {
  if (range === 'me') {
    const duties = (await db.getSchedule(today, addDays(today, 62))).filter((t) => t.petugas_id === volunteer.id).slice(0, 10)
    return duties.length ? `Tugas ${volunteer.nama} berikutnya:\n${duties.map(taskLine).join('\n')}`
      : `${volunteer.nama}, belum ada tugas untukmu di jadwal yang sudah terbit.`
  }
  let from, until
  if (range === 'minggu') {
    from = addDays(today, -((new Date(today).getUTCDay() + 6) % 7)) // Senin
    until = addDays(from, 6)
  } else {
    const [y, m] = today.split('-').map(Number)
    from = `${today.slice(0, 7)}-01`
    until = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)
  }
  const rows = await db.getSchedule(from, until)
  if (!rows.length) return `Belum ada jadwal terbit untuk ${range} ini.`
  if (range === 'bulan') return monthMessage(rows, today)
  const session = new Map()
  for (const t of rows) {
    const k = `${tgl(t.tanggal)} ${t.jam ?? ''} ${t.sesi}`
    if (!session.has(k)) session.set(k, [])
    session.get(k).push(`${t.nama ?? '-'} (${t.posisi})`)
  }
  return `Jadwal ${range} ini:\n` + [...session].map(([k, v]) => `${k}: ${v.join(', ')}`).join('\n')
}

// Mencocokkan penukar (pengirim) dan tertukar (tag/nama) dengan database
async function detectSwap(c, message, requester, today, botNumber, db) {
  if (c.reporterName && c.reporterName.toLowerCase() !== requester.nama.toLowerCase())
    return `Nama "${c.reporterName}" tidak sama dengan pemilik nomor ini (${requester.nama}). Laporan hanya bisa untuk tugas sendiri.`

  const tag = (message.mentions ?? []).filter((t) => normalizePhone(t) !== normalizePhone(botNumber) || !botNumber)
  const taggedNumbers = tag.map(normalizePhone).filter(Boolean)
  if (tag.length > 1) return 'Tag satu orang saja sebagai pengganti.'

  const missing = []
  if (!c.tanggal) missing.push('tanggal')
  if (!taggedNumbers.length && !c.replacementName) missing.push('pengganti')
  if (missing.length) return `Belum lengkap: ${missing.join(' dan ')}. Contoh: /tukerjadwal 10-Jan @Andi`

  const source = taggedNumbers.length ? 'tag' : 'nama'
  const [replacement] = await db.findVolunteer(taggedNumbers[0] ?? null, taggedNumbers.length ? null : c.replacementName)
  if (!replacement) return source === 'tag' ? 'Nomor yang di-tag belum terdaftar sebagai petugas.' : `Petugas "${c.replacementName}" tidak ditemukan.`
  if (replacement.id === requester.id) return 'Pengganti tidak boleh diri sendiri.'
  if (!replacement.aktif) return `${replacement.nama} sedang nonaktif, pilih pengganti lain.`
  if (c.tanggal < today) return 'Tanggal itu sudah lewat.'

  let duties = (await db.getSchedule(c.tanggal, c.tanggal)).filter((t) => t.petugas_id === requester.id)
  if (c.jam) duties = duties.filter((t) => sameTime(t.jam, c.jam))
  if (c.service) {
    const matching = duties.filter((t) => t.sesi.toLowerCase().includes(c.service.toLowerCase()))
    if (matching.length) duties = matching
  }
  if (!duties.length) return `${requester.nama} tidak punya tugas itu di jadwal yang sudah terbit.\n` + await showSchedule('me', requester, today, db)
  if (duties.length > 1) return `Ada ${duties.length} tugas pada tanggal itu, sebutkan jam atau ibadahnya:\n${duties.map(taskLine).join('\n')}`

  return [
    'UJI DETEKSI (jadwal BELUM diubah)',
    `Penukar: ${requester.nama} (dari nomor pengirim)`,
    `Tertukar: ${replacement.nama} (dari ${source})`,
    `Tugas: ${taskLine(duties[0]).slice(2)}`,
  ].join('\n')
}

// message: { id, sender, group | null, text, mentions: [] }
export async function processMessage(message, { db, config = {}, now = new Date() }) {
  const ignore = (reason) => ({ action: 'diabaikan', reason, replies: [] })
  if (!message || typeof message.id !== 'string' || !message.id || typeof message.text !== 'string') return ignore('format pesan tidak dikenal')
  if (message.group && message.group !== config.group) return ignore('grup lain')

  const today = new Date(now.getTime() + 7 * 36e5).toISOString().slice(0, 10) // WIB
  const c = parseCommand(message.text, { today, botNumber: config.botNumber })
  if (!c) return ignore('bukan untuk bot')
  if (c.kind === 'konfirmasi') return ignore('tidak ada yang menunggu konfirmasi')

  const phone = normalizePhone(message.sender)
  if (!phone) return ignore('nomor pengirim tidak terbaca')
  if (!await db.recordInbound(message.id, phone, c.kind)) return ignore('pesan sudah diproses')
  if (await db.countInbound(phone, new Date(now.getTime() - 60_000)) > MAX_PER_MINUTE) return ignore('terlalu banyak perintah')

  const room = message.group || phone
  const reply = (target, text) => ({ action: c.kind, replies: [{ to: target, text }] })
  const [volunteer] = await db.findVolunteer(phone, null)
  if (!volunteer) return reply(room, 'Nomormu belum terdaftar. Hubungi pengurus untuk verifikasi.')

  if (c.kind === 'bantuan') return reply(room, helpText(config.contact))
  if (c.kind === 'lihatjadwal') return reply(phone, await showSchedule(c.range, volunteer, today, db)) // selalu lewat DM
  if (c.kind === 'tukar') return reply(room, await detectSwap(c, message, volunteer, today, config.botNumber, db))
  if (c.kind === 'batal') return reply(room, '/batal belum aktif.')
  return reply(room, 'Maaf, perintah itu belum dikenal.\n' + helpText(config.contact))
}
