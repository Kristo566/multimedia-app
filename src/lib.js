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

// ---- Ibadah rutin (dipakai tombol "Muat ibadah rutin") ----
// Ubah daftar ini jika jadwal rutin berubah. `template` = nama template di halaman Template
// (dipakai untuk menentukan posisi petugas); jika template tidak ditemukan, dipakai `fallback`.
export const IBADAH_RUTIN = [
  { nama: 'KM Non-Live', jam: '06.00', template: 'IM', fallback: [['Visual', false], ['Audio', true], ['Monitoring', false]] },
  { nama: 'KM Live', jam: '10.00', template: 'LS', fallback: [['Slide', false], ['Stream', false], ['Audio', false], ['Camera', false], ['Switcher', true], ['Monitoring', false], ['Magang', false]] },
  { nama: 'KM Non-Live', jam: '18.00', template: 'IM', fallback: [['Visual', false], ['Audio', true], ['Monitoring', false]] },
]

export function hariMingguDiBulan(year, month /* 0-based */) {
  const hasil = []
  const akhir = new Date(year, month + 1, 0).getDate()
  for (let d = 1; d <= akhir; d++) if (new Date(year, month, d).getDay() === 0) hasil.push(toISO(new Date(year, month, d)))
  return hasil
}

export function posisiUntukRutin(rutin, templates) {
  const t = templates.find((x) => x.nama === rutin.template)
  if (t && t.posisi?.length) return t.posisi.map((p) => ({ posisi: p.posisi, utama: !!p.utama }))
  return rutin.fallback.map(([posisi, utama]) => ({ posisi, utama }))
}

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
