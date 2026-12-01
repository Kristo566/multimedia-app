import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

// Dropdown kustom pengganti <select> bawaan browser.
// options: [{ value, label, icon?, meta?, dim?, warn? }]
//   icon  = elemen di kiri (mis. <Avatar/>), meta = teks kecil di kanan (mis. "3×")
//   dim   = tampil redup, warn = meta berwarna merah
// searchable: tampilkan kotak cari (bawaan: otomatis bila opsi > 8)
export default function Select({ value, onChange, options, placeholder = 'Pilih...', searchable, className = '',
  highlight = false, 'aria-label': ariaLabel, searchPlaceholder = 'Cari...' }) {
  const [buka, setBuka] = useState(false)
  const [cari, setCari] = useState('')
  const [aktif, setAktif] = useState(0)
  const [pos, setPos] = useState(null)
  const btnRef = useRef(null)
  const popRef = useRef(null)
  const inputRef = useRef(null)
  const listRef = useRef(null)
  const bisaCari = searchable ?? options.length > 8

  const terpilih = options.find((o) => o.value === value)
  const daftar = useMemo(() => {
    const q = cari.trim().toLowerCase()
    return q ? options.filter((o) => String(o.label).toLowerCase().includes(q)) : options
  }, [options, cari])

  const tutup = useCallback((fokusBalik = true) => {
    setBuka(false)
    if (fokusBalik) btnRef.current?.focus()
  }, [])

  // Posisi popover: di bawah tombol, atau di atas bila ruang di bawah tidak cukup
  const posisikan = useCallback(() => {
    const b = btnRef.current?.getBoundingClientRect()
    if (!b) return
    const lebar = Math.max(b.width, popRef.current?.offsetWidth ?? 0)
    const left = Math.max(8, Math.min(b.left, window.innerWidth - lebar - 8))
    const bawah = window.innerHeight - b.bottom
    const atas = bawah < 280 && b.top > bawah
    setPos({ left, minWidth: b.width, ...(atas ? { bottom: window.innerHeight - b.top + 6 } : { top: b.bottom + 6 }),
      maxH: Math.max(160, Math.min(320, (atas ? b.top : bawah) - 70)) })
  }, [])

  useLayoutEffect(() => { if (buka) posisikan() }, [buka, posisikan])

  useEffect(() => {
    if (!buka) return
    const luar = (e) => {
      if (!btnRef.current?.contains(e.target) && !popRef.current?.contains(e.target)) tutup(false)
    }
    const geser = (e) => { if (!popRef.current?.contains(e.target)) posisikan() }
    // Esc hanya menutup dropdown ini, tidak ikut menutup drawer/modal di belakangnya
    const esc = (e) => {
      if (e.key !== 'Escape') return
      e.preventDefault(); e.stopImmediatePropagation(); tutup()
    }
    window.addEventListener('keydown', esc, true)
    document.addEventListener('mousedown', luar)
    window.addEventListener('resize', posisikan)
    window.addEventListener('scroll', geser, true)
    return () => {
      window.removeEventListener('keydown', esc, true)
      document.removeEventListener('mousedown', luar)
      window.removeEventListener('resize', posisikan)
      window.removeEventListener('scroll', geser, true)
    }
  }, [buka, tutup, posisikan])

  // Saat dibuka: kosongkan pencarian, sorot pilihan sekarang, fokus
  useEffect(() => {
    if (!buka) return
    setCari('')
    setAktif(Math.max(0, options.findIndex((o) => o.value === value)))
    requestAnimationFrame(() => (bisaCari ? inputRef.current : popRef.current)?.focus())
  }, [buka]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (cari) setAktif(0) }, [cari])

  useEffect(() => {
    if (buka) listRef.current?.children[aktif]?.scrollIntoView({ block: 'nearest' })
  }, [aktif, buka])

  function pilih(o) { onChange(o.value); tutup() }

  function onKeyPop(e) {
    if (e.key === 'ArrowDown') { e.preventDefault(); setAktif((i) => Math.min(daftar.length - 1, i + 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setAktif((i) => Math.max(0, i - 1)) }
    else if (e.key === 'Enter') { e.preventDefault(); if (daftar[aktif]) pilih(daftar[aktif]) }
    else if (e.key === 'Tab') tutup(false)
  }
  function onKeyBtn(e) {
    if (['ArrowDown', 'ArrowUp'].includes(e.key)) { e.preventDefault(); setBuka(true) }
  }

  return (
    <>
      <button type="button" ref={btnRef} className={'sel-trigger ' + className + (buka ? ' open' : '') + (highlight ? ' on' : '')}
        onClick={() => setBuka((b) => !b)} onKeyDown={onKeyBtn} aria-haspopup="listbox" aria-expanded={buka} aria-label={ariaLabel}>
        {terpilih?.icon}
        <span className={'sel-label' + (!terpilih || terpilih.dim ? ' ph' : '')}>{terpilih ? terpilih.label : placeholder}</span>
        {terpilih?.meta != null && <span className={'sel-meta' + (terpilih.warn ? ' warn' : '')}>{terpilih.meta}</span>}
        <span className="sel-caret" aria-hidden="true" />
      </button>

      {buka && createPortal(
        <div className="sel-pop" ref={popRef} tabIndex={-1} onKeyDown={onKeyPop}
          style={pos ? { left: pos.left, top: pos.top, bottom: pos.bottom, minWidth: pos.minWidth } : { visibility: 'hidden' }}>
          {bisaCari && (
            <input ref={inputRef} className="sel-search" placeholder={searchPlaceholder} value={cari}
              onChange={(e) => setCari(e.target.value)} aria-label={searchPlaceholder} />
          )}
          <ul className="sel-list" role="listbox" ref={listRef} style={{ maxHeight: pos?.maxH }}>
            {daftar.map((o, i) => (
              <li key={o.value || '__kosong'} role="option" aria-selected={o.value === value}
                className={'sel-item' + (i === aktif ? ' active' : '') + (o.value === value ? ' sel' : '') + (o.dim ? ' dim' : '')}
                onMouseEnter={() => setAktif(i)} onMouseDown={(e) => e.preventDefault()} onClick={() => pilih(o)}>
                {o.icon}
                <span className="sel-name">{o.label}</span>
                {o.value === value
                  ? <span className="sel-check" aria-hidden="true">✓</span>
                  : o.meta != null && <span className={'sel-meta' + (o.warn ? ' warn' : '')}>{o.meta}</span>}
              </li>
            ))}
            {daftar.length === 0 && <li className="sel-empty">Tidak ada yang cocok.</li>}
          </ul>
        </div>,
        document.body,
      )}
    </>
  )
}
