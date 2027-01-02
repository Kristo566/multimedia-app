// Jalankan: node --test tests/bot.test.js   (tanpa Supabase, tanpa nomor WA, semua data palsu)
import test from 'node:test'
import assert from 'node:assert/strict'
import { parseCommand, normalizePhone } from '../supabase/functions/_shared/commands.js'
import { handleRequest } from '../supabase/functions/_shared/http.js'
import { processMessage } from '../supabase/functions/_shared/handler.js'

const today = '2027-01-02'
const people = [
  { id: 'b', nama: 'Budi', aktif: true, wa: '628111111111' },
  { id: 'a', nama: 'Andi', aktif: true, wa: '628222222222' },
  { id: 'c', nama: 'Cici', aktif: false, wa: '628333333333' },
]
const duties = [
  { tanggal: '2027-01-10', jam: '06.00', sesi: 'IM', posisi: 'Audio', petugas_id: 'b', nama: 'Budi' },
  { tanggal: '2027-01-17', jam: '06.00', sesi: 'IM', posisi: 'Audio', petugas_id: 'b', nama: 'Budi' },
  { tanggal: '2027-01-17', jam: '10.00', sesi: 'LS', posisi: 'Camera', petugas_id: 'b', nama: 'Budi' },
]
function fakeDb() {
  const inbound = [], outbound = []
  return {
    inbound, outbound,
    findVolunteer: async (wa, name) => people.filter((o) => (wa ? o.wa === wa : o.nama.toLowerCase() === name?.toLowerCase())),
    getSchedule: async (from, until) => duties.filter((t) => t.tanggal >= from && t.tanggal <= until),
    recordInbound: async (id, phone) => (inbound.some((m) => m.id === id) ? false : (inbound.push({ id, phone }), true)),
    countInbound: async (phone) => inbound.filter((m) => m.phone === phone).length,
    recordOutbound: async (target, replyText) => { outbound.push({ to: target, text: replyText }) },
  }
}
const config = { group: 'grup-uji', botNumber: '628999999999' }
let sort = 0
const makeMessage = (replyText, other = {}) => ({ id: 'm' + ++sort, sender: '628111111111', group: 'grup-uji', text: replyText, mentions: [], ...other })
const send = (p, db = fakeDb()) => processMessage(p, { db, config, now: new Date('2027-01-02T05:00:00Z') })
const replyText = async (p, db) => (await send(p, db)).replies[0].text

test('nomor diseragamkan, ID @lid ditolak', () => {
  assert.equal(normalizePhone('0812-3456-7890'), '6281234567890')
  assert.equal(normalizePhone('6281234567890@c.us'), '6281234567890')
  assert.equal(normalizePhone('111111111111111@lid'), null)
})

test('membaca dua bentuk perintah tukar', () => {
  const a = parseCommand('/tukerjadwal 10-Jan @Andi', { today })
  assert.deepEqual([a.tanggal, a.replacementName], ['2027-01-10', 'Andi'])
  const b = parseCommand('@bot Budi bertukar dengan Andi pada Minggu, 10 Jan 06.00 IM', { today })
  assert.deepEqual([b.reporterName, b.replacementName, b.tanggal, b.jam, b.service], ['Budi', 'Andi', '2027-01-10', '06.00', 'IM'])
  assert.equal(parseCommand('besok aku diganti siapa ya', { today }), null)
})

test('penukar dari nomor pengirim, tertukar dari tag', async () => {
  const r = await replyText(makeMessage('@bot saya digantikan @628222222222 pada 10 Jan 06.00 IM', { mentions: ['628222222222'] }))
  assert.match(r, /Penukar: Budi/)
  assert.match(r, /Tertukar: Andi \(dari tag\)/)
})

test('tag tidak terbaca (@lid): pakai nama', async () => {
  assert.match(await replyText(makeMessage('/tukerjadwal 10-Jan @Andi', { mentions: ['123456789012345@lid'] })), /Tertukar: Andi \(dari nama\)/)
})

test('kasus yang ditolak', async () => {
  assert.match(await replyText(makeMessage('/tukerjadwal 10-Jan @Cici')), /nonaktif/)
  assert.match(await replyText(makeMessage('/tukerjadwal 10-Jan @Budi')), /diri sendiri/)
  assert.match(await replyText(makeMessage('/tukerjadwal @Andi')), /tanggal/)
  assert.match(await replyText(makeMessage('/tukerjadwal 24-Jan @Andi')), /tidak punya tugas/)
  assert.match(await replyText(makeMessage('/tukerjadwal 17-Jan @Andi')), /sebutkan jam/)
  assert.match(await replyText(makeMessage('@bot Andi bertukar dengan Cici pada 10 Jan')), /tidak sama/)
  assert.match(await replyText(makeMessage('/bantuan', { sender: '628000000000' })), /belum terdaftar/)
})

test('lihatjadwal dibalas lewat DM', async () => {
  const r = await send(makeMessage('/lihatjadwal me'))
  assert.equal(r.replies[0].to, '628111111111')
  assert.match(r.replies[0].text, /10 Jan 06\.00 IM: Audio/)
})

test('diabaikan: obrolan biasa, grup lain, pesan dobel, terlalu cepat', async () => {
  const db = fakeDb()
  assert.equal((await send(makeMessage('halo semua'), db)).action, 'diabaikan')
  assert.equal((await send(makeMessage('/bantuan', { group: 'lain' }), db)).action, 'diabaikan')
  assert.equal(db.inbound.length, 0)
  const p = makeMessage('/bantuan')
  await send(p, db)
  assert.equal((await send(p, db)).reason, 'pesan sudah diproses')
  for (let i = 0; i < 4; i++) await send(makeMessage('/bantuan'), db)
  assert.equal((await send(makeMessage('/bantuan'), db)).reason, 'terlalu banyak perintah')
})

test('webhook: token wajib, mode tiruan mencatat balasan', async () => {
  const db = fakeDb()
  const env = { WA_WEBHOOK_TOKEN: 'rahasia', WA_GRUP_ID: 'grup-uji' }
  const req = (token) => new Request(`http://x/wa-webhook?token=${token}`, { method: 'POST', body: JSON.stringify(makeMessage('/bantuan')) })
  assert.equal((await handleRequest(req('salah'), env, db)).status, 401)
  assert.equal((await handleRequest(req('rahasia'), env, db)).status, 200)
  assert.equal(db.outbound.length, 1)
  assert.equal((await handleRequest(req('rahasia'), { ...env, WA_MODE: 'fonnte' }, db)).status, 501)
})

test('/lihatjadwal = format ekspor pesan sebulan penuh', async () => {
  const row = (tanggal, sesi_id, sesi, jam, posisi, petugas_id, nama, extra = {}) =>
    ({ tanggal, sesi_id, sesi, jam, posisi, petugas_id, nama, judul: null, urutan: 1, utama: false, ...extra })
  const db = fakeDb()
  db.getSchedule = async (from, until) => {
    assert.deepEqual([from, until], ['2027-01-01', '2027-01-31'])
    return [
      row('2027-01-10', 's2', 'KOREM', '08.00', 'Audio', 'a', 'Andi'),
      row('2027-01-10', 's1', 'KM Non Streaming', '06.00', 'Visual', null, null),
      row('2027-01-10', 's1', 'KM Non Streaming', '06.00', 'Audio', 'b', 'Budi', { utama: true }),
    ]
  }
  const expected = [
    'Semangat Pagi! Berikut jadwal pelayanan Multimedia selama bulan Januari 2027 ya ✨',
    'Minggu, 10 Januari 2027\n06.00: - (Visual), Budi* (Audio)\nKOREM (08.00): Andi (Audio)',
    'Mohon kehadirannya minimal 60 menit sebelum ibadah dimulai untuk koordinasi dan persiapan teknis. Tetap semangat melayani! 🙏',
  ].join('\n\n')
  assert.equal(await replyText(makeMessage('/lihatjadwal'), db), expected)
  assert.equal(await replyText(makeMessage('@bot jadwal'), db), expected)
})
