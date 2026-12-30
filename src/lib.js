export const BIDANG = ['Visual', 'Audio', 'Monitoring', 'Camera', 'Magang']

const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu']
export const NAMA_BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus',
  'September', 'Oktober', 'November', 'Desember']

// "2026-12-06" -> Date lokal (hindari geser zona waktu)
export function parseTanggal(s) {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}
export const pad = (n) => String(n).padStart(2, '0')
export const toISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export function labelTanggal(s) {
  const d = parseTanggal(s)
  return `${HARI[d.getDay()]}, ${d.getDate()} ${NAMA_BULAN[d.getMonth()]} ${d.getFullYear()}`
}
export const hariIndex = (s) => parseTanggal(s).getDay()

export function rentangBulan(year, month /* 0-based */) {
  const awal = new Date(year, month, 1)
  const akhir = new Date(year, month + 1, 0)
  return [toISO(awal), toISO(akhir)]
}

// Jadwal menampilkan petugas yang boleh mengisi posisi tertentu
export function petugasUntukPosisi(petugas, posisiList, namaPosisi, tampilSemua) {
  const p = posisiList.find((x) => x.nama === namaPosisi)
  const aktif = petugas.filter((x) => x.aktif)
  if (tampilSemua || !p || !p.bidang?.length) return aktif
  return aktif.filter((x) => x.bidang?.some((b) => p.bidang.includes(b)))
}

// Peringatan: posisi kosong & petugas ganda di sesi yang jamnya sama pada hari yang sama
export function hitungPeringatan(hari) {
  const kosong = new Set() // penugasan.id
  const bentrok = new Map() // penugasan.id -> nama sesi lain
  const perJam = {}
  for (const s of hari.sesi) {
    for (const p of s.penugasan) {
      if (!p.petugas_id) kosong.add(p.id)
      else (perJam[s.jam ?? '-'] ||= {}, (perJam[s.jam ?? '-'][p.petugas_id] ||= []).push({ p, s }))
    }
  }
  for (const jam of Object.values(perJam))
    for (const list of Object.values(jam))
      if (list.length > 1) list.forEach(({ p }) => bentrok.set(p.id, true))
  return { kosong, bentrok }
}

const HARI_PENDEK = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab']
export function bagianTanggal(str) {
  const d = parseTanggal(str)
  return { dow: HARI_PENDEK[d.getDay()], hari: d.getDate(), bln: NAMA_BULAN[d.getMonth()].slice(0, 3), idx: d.getDay() }
}
export const inisial = (nama = '') => nama.trim().split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase()
export function hue(nama = '') {
  let h = 0
  for (const c of nama) h = (h * 31 + c.charCodeAt(0)) % 360
  return h
}

export const menitJam = (j) => {
  const m = /^(\d{1,2})[.:](\d{2})$/.exec(j || '')
  return m ? Number(m[1]) * 60 + Number(m[2]) : 99999
}
export const urutSesi = (a, b) => menitJam(a.jam) - menitJam(b.jam) || a.urutan - b.urutan
export const tampilJam = (j) => (j ? j.replace(':', '.') : '')

// Template boleh punya beberapa jam bawaan; disimpan di kolom `jam` sebagai teks dipisah koma, mis. "06.00, 18.00".
// Template lama dengan satu jam tetap valid.
const rapikanJam = (x) => { const m = /^(\d{1,2})[.:](\d{2})$/.exec(x.trim()); return m ? `${m[1].padStart(2, '0')}.${m[2]}` : x.trim() }
export const daftarJam = (j) => [...new Set(String(j ?? '').split(',').map(rapikanJam).filter(Boolean))]
  .sort((a, b) => menitJam(a) - menitJam(b))
export const gabungJam = (list) => daftarJam(list.join(',')).join(', ')

// ---- Ibadah rutin (dipakai tombol "Muat ibadah rutin") ----
// Ubah daftar ini jika jadwal rutin berubah. Nama sesi & posisi diambil dari template di halaman Template:
//   1) template yang namanya ada di `template` (nama sekarang + nama lama), atau
//   2) template dengan jam bawaan `jamTemplate` dan susunan posisi sama dengan `fallback` (bila template diganti nama).
// Jika tidak ada yang cocok, dipakai `nama` dan `fallback`.
const POS_NON_LIVE = [['Visual', false], ['Audio', true], ['Monitoring', false]]
const POS_LIVE = [['Slide', false], ['Stream', false], ['Audio', false], ['Camera', false], ['Switcher', true], ['Monitoring', false], ['Magang', false]]
export const IBADAH_RUTIN = [
  { nama: 'KM Non Streaming', jam: '06.00', template: ['KM Non Streaming', 'IM'], jamTemplate: '06.00', fallback: POS_NON_LIVE },
  { nama: 'KM Live Streaming', jam: '10.00', template: ['KM Live Streaming', 'LS'], jamTemplate: '10.00', fallback: POS_LIVE },
  { nama: 'KM Non Streaming', jam: '18.00', template: ['KM Non Streaming', 'IM'], jamTemplate: '06.00', fallback: POS_NON_LIVE },
]

export function hariMingguDiBulan(year, month /* 0-based */) {
  const hasil = []
  const akhir = new Date(year, month + 1, 0).getDate()
  for (let d = 1; d <= akhir; d++) if (new Date(year, month, d).getDay() === 0) hasil.push(toISO(new Date(year, month, d)))
  return hasil
}

export function templateUntukRutin(rutin, templates) {
  for (const n of rutin.template) {
    const t = templates.find((x) => x.nama === n)
    if (t) return t
  }
  const kunci = (ps) => ps.map((p) => p.join(':')).sort().join('|')
  const target = kunci(rutin.fallback)
  return templates.find((t) => daftarJam(t.jam).some((j) => menitJam(j) === menitJam(rutin.jamTemplate))
    && kunci((t.posisi ?? []).map((p) => [p.posisi, !!p.utama])) === target)
}
export const namaRutin = (rutin, templates) => templateUntukRutin(rutin, templates)?.nama ?? rutin.nama

export function posisiUntukRutin(rutin, templates) {
  const t = templateUntukRutin(rutin, templates)
  if (t && t.posisi?.length) return t.posisi.map((p) => ({ posisi: p.posisi, utama: !!p.utama }))
  return rutin.fallback.map(([posisi, utama]) => ({ posisi, utama }))
}
// Teks ringkas untuk dialog/tooltip, mis. "KM Non Streaming 06.00, KM Live Streaming 10.00, ..."
export const ringkasRutin = (templates) => IBADAH_RUTIN.map((r) => `${namaRutin(r, templates)} ${r.jam}`).join(', ')

// Hitung apa yang akan ditambahkan, tanpa menulis apa pun.
// hariAda: [{ tanggal, sesi: [{ jam }] }]
export function rencanaRutin(year, month, hariAda) {
  const ada = Object.fromEntries(hariAda.map((h) => [h.tanggal, h]))
  const rencana = []; let dilewati = 0
  for (const tanggal of hariMingguDiBulan(year, month)) {
    const jamAda = new Set((ada[tanggal]?.sesi ?? []).map((s) => menitJam(s.jam)))
    for (const r of IBADAH_RUTIN) {
      if (jamAda.has(menitJam(r.jam))) dilewati++
      else rencana.push({ tanggal, rutin: r })
    }
  }
  return { rencana, dilewati, jumlahMinggu: hariMingguDiBulan(year, month).length }
}

// ---- Ekspor pesan (broadcast WhatsApp) ----
// Sesi ibadah raya (IM, LS, Ibadah, KM ..., "Malam Tahun Baru LS", dst.) cukup ditulis dengan jamnya;
// sesi lain (KOREM, Katekisasi, Seminar ...) ditulis lengkap dengan namanya.
const IBADAH_UMUM = /^(ibadah|km\b.*|(.*\s)?(im|ls))$/i
export const sesiIbadahUmum = (s) => IBADAH_UMUM.test((s.nama ?? '').trim())

export const SAPAAN_PESAN = (bulan, tahun) =>
  `Semangat Pagi! Berikut jadwal pelayanan Multimedia selama bulan ${NAMA_BULAN[bulan]} ${tahun} ya ✨`
export const PENUTUP_PESAN =
  'Mohon kehadirannya minimal 30 menit sebelum ibadah dimulai untuk koordinasi dan persiapan teknis. Tetap semangat melayani! 🙏'

// hariList: [{ tanggal, judul, sesi: [{ nama, jam, penugasan: [{ posisi, utama, petugas_id }] }] }], nama: { petugas_id: nama }
// Mengembalikan { teks, kosong } — `kosong` = jumlah posisi belum terisi (ditulis "- (Posisi)" di pesan).
export function susunPesan(hariList, nama, tahun, bulan) {
  const blok = []; let kosong = 0; let terisi = 0
  for (const h of hariList) {
    const baris = []
    // Ibadah raya dulu, lalu sesi lain; masing-masing urut jam (sort stabil)
    const sesi = [...h.sesi].sort((a, b) => sesiIbadahUmum(b) - sesiIbadahUmum(a) || urutSesi(a, b))
    for (const s of sesi) {
      const orang = []
      for (const p of s.penugasan) {
        if (!p.petugas_id) { kosong++; orang.push(`- (${p.posisi})`); continue }
        terisi++
        orang.push(`${nama[p.petugas_id] ?? '?'}${p.utama ? '*' : ''} (${p.posisi})`)
      }
      if (!orang.length) continue
      const jam = tampilJam(s.jam)
      const label = sesiIbadahUmum(s) ? (jam || s.nama) : `${s.nama}${jam ? ` (${jam})` : ''}`
      baris.push(`${label}: ${orang.join(', ')}`)
    }
    if (!baris.length) continue
    blok.push([labelTanggal(h.tanggal) + (h.judul ? ` (${h.judul})` : ''), ...baris].join('\n'))
  }
  const teks = [SAPAAN_PESAN(bulan, tahun), ...blok, PENUTUP_PESAN].join('\n\n')
  return { teks, kosong, adaJadwal: terisi > 0 }
}

// ---- Ketersediaan petugas (dari form /isi/:token) ----
export const kunciBulan = (y, m /* 0-based */) => `${y}-${pad(m + 1)}`
export function bulanBerikut(dari = new Date()) {
  const d = new Date(dari.getFullYear(), dari.getMonth() + 1, 1)
  return { y: d.getFullYear(), m: d.getMonth() }
}
// Jam disamakan bentuknya ("6:00" = "06.00"); sesi tanpa jam = ''
export const kunciJam = (j) => (menitJam(j) === 99999 ? (j ?? '').trim() : rapikanJam(j))

// Jam-jam sesi pada satu hari, tanpa duplikat
export const jamSehari = (sesi) => [...new Set((sesi ?? []).map((s) => kunciJam(s.jam)))]
  .sort((a, b) => menitJam(a) - menitJam(b))

// baris: [{ petugas_id, tanggal, jam, status: 'tidak' | 'ragu' }]; jam '' = seharian
// Mengembalikan 'tidak', 'ragu', atau null (bisa)
export function statusPada(baris, petugasId, tanggal, jam) {
  const cocok = baris.filter((k) =>
    k.petugas_id === petugasId && k.tanggal === tanggal && (k.jam === '' || kunciJam(k.jam) === kunciJam(jam)))
  if (!cocok.length) return null
  return cocok.every((k) => k.status === 'ragu') ? 'ragu' : 'tidak'
}

// Siapa saja yang tidak bisa / ragu pada satu tanggal: [{ petugas_id, status, jam: ['06.00'] }], jam kosong = seharian.
// Yang tidak bisa lebih dulu, lalu yang ragu.
export function halanganHari(baris, tanggal) {
  const m = new Map()
  for (const k of baris) {
    if (k.tanggal !== tanggal) continue
    const status = k.status === 'ragu' ? 'ragu' : 'tidak'
    const kunci = `${k.petugas_id}|${status}`
    if (!m.has(kunci)) m.set(kunci, { petugas_id: k.petugas_id, status, jam: [] })
    m.get(kunci).jam.push(k.jam)
  }
  return [...m.values()]
    .map((x) => ({ ...x, jam: x.jam.includes('') ? [] : x.jam.sort((a, b) => menitJam(a) - menitJam(b)) }))
    .sort((a, b) => (a.status === 'ragu') - (b.status === 'ragu'))
}

// ---- Data tambahan petugas ----
// "0812-3456 7890" / "+62 812..." -> "6281234567890" (format wa.me). '' bila tidak masuk akal.
export function nomorWa(s) {
  let d = String(s ?? '').replace(/\D/g, '')
  if (d.startsWith('0')) d = '62' + d.slice(1)
  else if (d.startsWith('8')) d = '62' + d
  return /^\d{9,15}$/.test(d) ? d : ''
}
// Bagian sesudah +62, hanya angka: "0895-0596 2043" / "+62 895..." -> "89505962043"
export const nomorLokal = (s) => String(s ?? '').replace(/\D/g, '').replace(/^(62)?0*/, '').slice(0, 12)
export const tanggalPendek = (s) => { const d = parseTanggal(s); return `${d.getDate()} ${NAMA_BULAN[d.getMonth()].slice(0, 3)}` }

// Cuti dihitung "tidak bisa" seharian. Menggantikan isian form pada tanggal yang sama, dalam rentang a..b.
// data: [{ petugas_id, cuti_mulai, cuti_sampai }]
export function gabungCuti(baris, data, a, b) {
  const cuti = []
  for (const x of data) {
    if (!x.cuti_mulai || !x.cuti_sampai) continue
    const akhir = x.cuti_sampai < b ? x.cuti_sampai : b
    for (const d = parseTanggal(x.cuti_mulai > a ? x.cuti_mulai : a); toISO(d) <= akhir; d.setDate(d.getDate() + 1))
      cuti.push({ petugas_id: x.petugas_id, tanggal: toISO(d), jam: '', status: 'tidak' })
  }
  const kena = new Set(cuti.map((c) => `${c.petugas_id}|${c.tanggal}`))
  return [...baris.filter((k) => !kena.has(`${k.petugas_id}|${k.tanggal}`)), ...cuti]
}
