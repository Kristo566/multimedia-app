import { useMemo, useRef, useState } from 'react'
import Modal from './Modal.jsx'
import { susunPesan } from '../lib.js'

// Draf pesan broadcast WhatsApp dari jadwal satu bulan. Isinya bisa diedit sebelum disalin.
export default function ExportPesan({ hariList, nama, tahun, bulan, onClose }) {
  const draf = useMemo(() => susunPesan(hariList, nama, tahun, bulan), [hariList, nama, tahun, bulan])
  const [teks, setTeks] = useState(draf.teks)
  const [status, setStatus] = useState('') // '' | 'ok' | 'gagal'
  const area = useRef(null)
  const diubah = teks !== draf.teks

  async function salin() {
    try {
      await navigator.clipboard.writeText(teks)
    } catch {
      // Cadangan untuk konteks tanpa Clipboard API (mis. http biasa)
      area.current?.select()
      if (!document.execCommand('copy')) { setStatus('gagal'); return }
    }
    setStatus('ok'); setTimeout(() => setStatus(''), 2000)
  }

  async function reset() {
    if (diubah && !window.confirm('Kembalikan ke draf awal? Perubahan yang sudah Anda ketik akan hilang.')) return
    setTeks(draf.teks)
  }

  return (
    <Modal title="Export ke pesan" onClose={onClose} wide>
      <div className="form">
        <label>
          <span>Draf pesan <span className="opt">bisa diedit</span></span>
          <textarea ref={area} className="pesan-draf" rows={18} value={teks} onChange={(e) => setTeks(e.target.value)} spellCheck={false} />
          <span className="hint">
            Tanda * di samping nama = posisi utama.
            {draf.kosong > 0 && ` Posisi yang belum terisi ditulis "- (Posisi)" (${draf.kosong} posisi).`}
            {!draf.adaJadwal && ' Belum ada petugas terisi bulan ini.'}
          </span>
        </label>
        {status === 'gagal' && <p className="err">Gagal menyalin. Blok teks lalu salin manual (Ctrl+C).</p>}
        <div className="actions">
          <button type="button" className="btn ghost" onClick={reset} disabled={!diubah}>Reset draf</button>
          <button type="button" className="btn" onClick={onClose}>Tutup</button>
          <button type="button" className="btn primary" onClick={salin}>{status === 'ok' ? '✓ Tersalin' : 'Salin ke clipboard'}</button>
        </div>
      </div>
    </Modal>
  )
}
