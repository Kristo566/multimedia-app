// Membaca teks pesan menjadi perintah. Fungsi murni: tidak menyentuh database atau jaringan.

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, mei: 5, may: 5, jun: 6, jul: 7, agu: 8, agt: 8, aug: 8, sep: 9, okt: 10, oct: 10, nov: 11, des: 12, dec: 12 }
const pad = (n) => String(n).padStart(2, '0')

// "0812-..." / "+62 812..." / "62812...@c.us" -> "62812...". null bila bukan nomor telepon (mis. ID @lid).
export function normalizePhone(s) {
  const raw = String(s ?? '')
  if (/@(lid|g\.us)$/i.test(raw)) return null
  let d = raw.replace(/@.*$/, '').replace(/\D/g, '')
  if (d.startsWith('0')) d = '62' + d.slice(1)
  else if (d.startsWith('8')) d = '62' + d
  return /^\d{9,15}$/.test(d) ? d : null
}

// Tanggal tanpa tahun: tahun ini, kecuali sudah lewat lebih dari 6 bulan (berarti tahun depan).
export function parseDateText(text, today /* 'YYYY-MM-DD' */) {
  const m = /(?<!\d)(\d{1,2})[\s\-/]+(jan|feb|mar|apr|mei|may|jun|jul|agu|agt|aug|sep|okt|oct|nov|des|dec)[a-z]*(?:[\s\-/]+(20\d{2}))?/i.exec(text)
  if (!m) return null
  const day = Number(m[1]), month = MONTHS[m[2].toLowerCase()]
  let year = m[3] ? Number(m[3]) : Number(today.slice(0, 4))
  if (!m[3] && new Date(Date.parse(today) - 183 * 864e5).toISOString().slice(0, 10) > `${year}-${pad(month)}-${pad(day)}`) year++
  const d = new Date(Date.UTC(year, month - 1, day))
  if (d.getUTCMonth() !== month - 1) return null // mis. 31 Feb
  return d.toISOString().slice(0, 10)
}

function parseSwap(content, today) {
  const time = /(?<![\d.:])([01]?\d|2[0-3])[.:]([0-5]\d)(?![\d.:])/.exec(content)
  const keyword = /(?:bertukar dengan|digantikan(?: oleh)?|diganti(?: oleh| sama)?)/i.exec(content)
  // nama pengganti: sesudah kata kunci, atau sesudah tanda @
  const name = (keyword && /^\s*@?(.+?)(?=\s+pada\b|\s+\d|\s*$)/i.exec(content.slice(keyword.index + keyword[0].length)))?.[1]
    ?? /@([^\s@]+)/.exec(content)?.[1]
  const reporter = keyword ? content.slice(0, keyword.index).trim() : ''
  return {
    kind: 'tukar',
    tanggal: parseDateText(content, today),
    jam: time ? `${pad(time[1])}.${time[2]}` : null,
    service: time ? content.slice(time.index + time[0].length).replace(/@\S+/g, '').trim() || null : null,
    replacementName: name && !/^\+?\d+$/.test(name) ? name.trim() : null,
    reporterName: reporter && !/^(saya|aku|gw|gue)$/i.test(reporter) ? reporter : null,
  }
}

// null = pesan biasa, bukan untuk bot.
export function parseCommand(text, { today, botNumber = '' } = {}) {
  let content = String(text ?? '').trim()
  const botPattern = new RegExp(`(^|\\s)@(bot${botNumber ? '|' + botNumber.replace(/\D/g, '') : ''})(?=\\s|$)`, 'gi')
  const mentionsBot = botPattern.test(content)
  content = content.replace(botPattern, ' ').replace(/\s+/g, ' ').trim()

  if (/^(ya|tidak)$/i.test(content)) return { kind: 'konfirmasi', answer: content.toLowerCase() }

  const line = /^\/([a-z]+)\s*(.*)$/i.exec(content)
  if (line) {
    const [, command, rest] = [line[0], line[1].toLowerCase(), line[2].trim()]
    if (command === 'bantuan') return { kind: 'bantuan' }
    if (command === 'lihatjadwal') {
      const range = rest.toLowerCase() || 'bulan'
      return ['me', 'minggu', 'bulan'].includes(range) ? { kind: 'lihatjadwal', range } : { kind: 'lain' }
    }
    if (command === 'tukerjadwal' || command === 'tukarjadwal') return parseSwap(rest, today)
    if (command === 'batal') return { kind: 'batal' }
    return { kind: 'lain' }
  }
  if (/\b(bertukar dengan|digantikan|diganti)\b/i.test(content) && mentionsBot) return parseSwap(content, today)
  if (!mentionsBot) return null
  if (/^(bantuan|help)$/i.test(content)) return { kind: 'bantuan' }
  const view = /^(?:lihat ?)?jadwal(?: (me|saya|minggu|bulan))?$/i.exec(content)
  if (view) {
    const word = view[1]?.toLowerCase() ?? 'bulan'
    return { kind: 'lihatjadwal', range: word === 'saya' ? 'me' : word }
  }
  return { kind: 'lain' }
}
