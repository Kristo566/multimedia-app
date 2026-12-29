import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'

// Tombol ⋯ untuk layar sempit: membuka daftar aksi sebagai lembar di bawah layar.
// Dipasang di body lewat portal supaya tidak terpotong overflow kartu hari.
export default function MenuAksi({ judul, items }) {
  const [buka, setBuka] = useState(false)

  useEffect(() => {
    if (!buka) return
    const tutup = (e) => { if (e.key === 'Escape') setBuka(false) }
    window.addEventListener('keydown', tutup)
    return () => window.removeEventListener('keydown', tutup)
  }, [buka])

  return (
    <>
      <button type="button" className="menu-aksi" onClick={() => setBuka(true)}
        aria-haspopup="dialog" aria-expanded={buka} aria-label={`Aksi untuk ${judul}`}>⋯</button>
      {buka && createPortal(
        <div className="overlay sheet-overlay" onClick={() => setBuka(false)}>
          <div className="sheet" role="dialog" aria-label={judul} onClick={(e) => e.stopPropagation()}>
            <p className="sheet-judul">{judul}</p>
            {items.map((it) => (
              <button type="button" key={it.label} className={it.danger ? 'danger' : ''}
                onClick={() => { setBuka(false); it.onClick() }}>{it.label}</button>
            ))}
            <button type="button" className="batal" onClick={() => setBuka(false)}>Batal</button>
          </div>
        </div>,
        document.body,
      )}
    </>
  )
}
