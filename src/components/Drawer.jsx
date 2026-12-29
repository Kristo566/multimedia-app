import { useEffect } from 'react'

// Panel samping (side window). Di layar lebar, halaman bergeser sehingga jadwal tetap terlihat dan bisa diklik.
// Di layar sempit tampil menutupi halaman dengan latar gelap.
export default function Drawer({ title, subtitle, onClose, children }) {
  useEffect(() => {
    document.body.classList.add('drawer-open')
    const onKey = (e) => { if (e.key === 'Escape' && !document.querySelector('.overlay')) onClose() }
    window.addEventListener('keydown', onKey)
    return () => { document.body.classList.remove('drawer-open'); window.removeEventListener('keydown', onKey) }
  }, [onClose])

  return (
    <>
      <div className="drawer-backdrop" onMouseDown={onClose} />
      <aside className="drawer" role="dialog" aria-label={title}>
        <div className="drawer-head">
          <div>
            <h3>{title}</h3>
            {subtitle && <div className="sub">{subtitle}</div>}
          </div>
          <button type="button" className="btn small ghost" onClick={onClose} aria-label="Tutup">✕</button>
        </div>
        {children}
      </aside>
    </>
  )
}
