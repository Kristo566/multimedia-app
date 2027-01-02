import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'

// Tombol ⋯ untuk layar sempit: membuka daftar aksi sebagai lembar di bawah layar.
// Dipasang di body lewat portal supaya tidak terpotong overflow kartu hari.
export default function ActionMenu({ heading, items }) {
  const [isOpen, setIsOpen] = useState(false)

  useEffect(() => {
    if (!isOpen) return
    const close = (e) => { if (e.key === 'Escape') setIsOpen(false) }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [isOpen])

  return (
    <>
      <button type="button" className="menu-aksi" onClick={() => setIsOpen(true)}
        aria-haspopup="dialog" aria-expanded={isOpen} aria-label={`Aksi untuk ${heading}`}>⋯</button>
      {isOpen && createPortal(
        <div className="overlay sheet-overlay" onClick={() => setIsOpen(false)}>
          <div className="sheet" role="dialog" aria-label={heading} onClick={(e) => e.stopPropagation()}>
            <p className="sheet-judul">{heading}</p>
            {items.map((it) => (
              <button type="button" key={it.label} className={it.danger ? 'danger' : ''}
                onClick={() => { setIsOpen(false); it.onClick() }}>{it.label}</button>
            ))}
            <button type="button" className="batal" onClick={() => setIsOpen(false)}>Batal</button>
          </div>
        </div>,
        document.body,
      )}
    </>
  )
}
