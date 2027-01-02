import { useMemo, useRef, useState } from 'react'
import Modal from './Modal.jsx'
import { buildMessage } from '../lib.js'

// Draf pesan broadcast WhatsApp dari jadwal satu bulan. Isinya bisa diedit sebelum disalin.
export default function ExportMessage({ dayList, names, year, month, onClose }) {
  const draft = useMemo(() => buildMessage(dayList, names, year, month), [dayList, names, year, month])
  const [text, setText] = useState(draft.text)
  const [status, setStatus] = useState('') // '' | 'ok' | 'gagal'
  const area = useRef(null)
  const changed = text !== draft.text

  async function copyText() {
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      // Cadangan untuk konteks tanpa Clipboard API (mis. http biasa)
      area.current?.select()
      if (!document.execCommand('copy')) { setStatus('gagal'); return }
    }
    setStatus('ok'); setTimeout(() => setStatus(''), 2000)
  }

  async function reset() {
    if (changed && !window.confirm('Kembalikan ke draf awal? Perubahan yang sudah Anda ketik akan hilang.')) return
    setText(draft.text)
  }

  return (
    <Modal title="Export ke pesan" onClose={onClose} wide>
      <div className="form">
        <label>
          <span>Draf pesan <span className="opt">bisa diedit</span></span>
          <textarea ref={area} className="pesan-draf" rows={18} value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} />
          <span className="hint">
            Tanda * di samping nama = posisi utama.
            {draft.empty > 0 && ` Posisi yang belum terisi ditulis "- (Posisi)" (${draft.empty} posisi).`}
            {!draft.hasSchedule && ' Belum ada petugas terisi bulan ini.'}
          </span>
        </label>
        {status === 'gagal' && <p className="err">Gagal menyalin. Blok teks lalu salin manual (Ctrl+C).</p>}
        <div className="actions">
          <button type="button" className="btn ghost" onClick={reset} disabled={!changed}>Reset draf</button>
          <button type="button" className="btn" onClick={onClose}>Tutup</button>
          <button type="button" className="btn primary" onClick={copyText}>{status === 'ok' ? '✓ Tersalin' : 'Salin ke clipboard'}</button>
        </div>
      </div>
    </Modal>
  )
}
