import { MONTH_NAMES, dateLabel, displayTime } from './lib.js'

// Export lengkap satu bulan ke Excel, mengikuti susunan Excel jadwal lama:
// per tanggal ada beberapa sesi; tiap sesi = baris nama posisi + baris nama petugas; catatan hari di kolom kanan.
// Sheet kedua berisi catatan per petugas (constraint umum). exceljs dimuat saat dibutuhkan saja.
const LINE = { style: 'thin', color: { argb: 'FFBFC5CE' } }
const BORDER = { top: LINE, left: LINE, bottom: LINE, right: LINE }
const content = (argb) => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } })
const COLORS = { title: 'FF1F2A44', date: 'FFE8EDF7', special: 'FFFFF1D6', session: 'FFDDE6F5', position: 'FFF1F4FA', empty: 'FFFFE3CC', note: 'FFFFF8E1' }

export function excelFileName(month, year) {
  return `Jadwal Multimedia - ${MONTH_NAMES[month]} ${year}.xlsx`
}

// dayList: [{ tanggal, judul, catatan, sesi: [{ nama, jam, penugasan: [{ posisi, utama, petugas_id }] }] }]
// names: { petugas_id: nama }, volunteers: baris tabel petugas (untuk sheet catatan)
export async function buildExcel({ dayList, names: name, volunteers = [], year, month }) {
  const { default: ExcelJS } = await import('exceljs')
  const wb = new ExcelJS.Workbook()
  wb.creator = 'Jadwal Multimedia'
  wb.created = new Date()

  const ws = wb.addWorksheet(`${MONTH_NAMES[month]} ${year}`, {
    views: [{ state: 'frozen', ySplit: 2 }],
    pageSetup: { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  })

  const maxPos = Math.max(1, ...dayList.flatMap((h) => h.sesi.map((s) => s.penugasan.length)))
  const noteColumn = 3 + maxPos // A tanggal, B sesi, C.. posisi, lalu catatan
  ws.getColumn(1).width = 26
  ws.getColumn(2).width = 24
  for (let c = 3; c < noteColumn; c++) ws.getColumn(c).width = 17
  ws.getColumn(noteColumn).width = 36

  // Judul + header kolom
  ws.mergeCells(1, 1, 1, noteColumn)
  const title = ws.getCell(1, 1)
  title.value = `Jadwal Petugas Multimedia — ${MONTH_NAMES[month]} ${year}`
  title.font = { bold: true, size: 14, color: { argb: 'FFFFFFFF' } }
  title.fill = content(COLORS.title)
  title.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 }
  ws.getRow(1).height = 28
  const head = ws.getRow(2)
  head.values = ['Tanggal', 'Sesi', 'Petugas per posisi', ...Array(maxPos - 1).fill(''), 'Catatan']
  if (maxPos > 1) ws.mergeCells(2, 3, 2, noteColumn - 1)
  head.eachCell((c) => { c.font = { bold: true }; c.fill = content(COLORS.session); c.border = BORDER; c.alignment = { vertical: 'middle', horizontal: 'center' } })
  head.height = 20

  let r = 3
  for (const h of dayList) {
    const start = r
    const session = h.sesi.length ? h.sesi : [null]
    for (const s of session) {
      if (!s) { r += 1; continue }
      const rxPosition = r, rxName = r + 1
      const label = `${s.jam ? displayTime(s.jam) + '  ' : ''}${s.nama}`
      ws.mergeCells(rxPosition, 2, rxName, 2)
      const cs = ws.getCell(rxPosition, 2)
      cs.value = label
      cs.font = { bold: true }
      cs.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true, indent: 1 }
      cs.fill = content(COLORS.session)
      for (let c = 3; c < noteColumn; c++) {
        const p = s.penugasan[c - 3]
        const a = ws.getCell(rxPosition, c), b = ws.getCell(rxName, c)
        a.border = BORDER; b.border = BORDER
        a.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true }
        b.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true }
        if (!p) continue
        a.value = p.posisi + (p.utama ? '*' : '')
        a.font = { bold: true, size: 10, color: { argb: 'FF44506B' } }
        a.fill = content(COLORS.position)
        if (p.petugas_id) {
          b.value = name[p.petugas_id] ?? '?'
          if (p.utama) b.font = { bold: true }
        } else {
          b.value = '—'
          b.font = { italic: true, color: { argb: 'FF9A5B1A' } }
          b.fill = content(COLORS.empty)
        }
      }
      ws.getRow(rxPosition).height = 18
      ws.getRow(rxName).height = 22
      r += 2
    }
    const end = r - 1

    // Tanggal (+ judul hari) dan catatan, digabung selama satu hari
    if (end > start) { ws.mergeCells(start, 1, end, 1); ws.mergeCells(start, noteColumn, end, noteColumn) }
    const ct = ws.getCell(start, 1)
    ct.value = h.judul ? `${h.judul}\n${dateLabel(h.tanggal)}` : dateLabel(h.tanggal)
    ct.font = { bold: true }
    ct.fill = content(h.judul ? COLORS.special : COLORS.date)
    ct.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true, indent: 1 }
    const cc = ws.getCell(start, noteColumn)
    cc.value = h.catatan || null
    cc.alignment = { vertical: 'top', horizontal: 'left', wrapText: true }
    if (h.catatan) cc.fill = content(COLORS.note)
    for (let rr = start; rr <= end; rr++) for (const c of [1, 2, noteColumn]) ws.getCell(rr, c).border = BORDER
    if (!h.sesi.length) ws.getRow(start).height = 22
  }

  // Sheet 2: catatan per petugas
  const withNote = volunteers.filter((p) => (p.catatan ?? '').trim())
  if (withNote.length) {
    const w2 = wb.addWorksheet('Catatan Petugas', { views: [{ state: 'frozen', ySplit: 1 }] })
    w2.columns = [{ header: 'Petugas', width: 24 }, { header: 'Bidang', width: 28 }, { header: 'Status', width: 12 }, { header: 'Catatan', width: 60 }]
    withNote.forEach((p) => w2.addRow([p.nama, (p.bidang ?? []).join(', '), p.aktif ? 'Aktif' : 'Nonaktif', p.catatan.trim()]))
    w2.getRow(1).eachCell((c) => { c.font = { bold: true }; c.fill = content(COLORS.session) })
    w2.eachRow((row) => row.eachCell((c) => { c.border = BORDER; c.alignment = { vertical: 'top', wrapText: true } }))
  }

  return wb.xlsx.writeBuffer()
}

export async function downloadExcel(options) {
  const buf = await buildExcel(options)
  const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }))
  const a = document.createElement('a')
  a.href = url
  a.download = excelFileName(options.month, options.year)
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
