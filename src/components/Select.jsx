import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

// Dropdown kustom pengganti <select> bawaan browser.
// options: [{ value, label, icon?, meta?, dim?, warn? }]
//   icon  = elemen di kiri (mis. <Avatar/>), meta = teks kecil di kanan (mis. "3×")
//   dim   = tampil redup, warn = meta berwarna merah
// searchable: tampilkan kotak cari (bawaan: otomatis bila opsi > 8)
export default function Select({ value, onChange, options, placeholder = 'Pilih...', searchable, className = '',
  highlight = false, 'aria-label': ariaLabel, searchPlaceholder = 'Cari...' }) {
  const [isOpen, setIsOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const [pos, setPos] = useState(null)
  const buttonRef = useRef(null)
  const popupRef = useRef(null)
  const inputRef = useRef(null)
  const listRef = useRef(null)
  const canSearch = searchable ?? options.length > 8

  const selected = options.find((o) => o.value === value)
  const list = useMemo(() => {
    const q = query.trim().toLowerCase()
    return q ? options.filter((o) => String(o.label).toLowerCase().includes(q)) : options
  }, [options, query])

  const close = useCallback((returnFocus = true) => {
    setIsOpen(false)
    if (returnFocus) buttonRef.current?.focus()
  }, [])

  // Posisi popover: di bawah tombol, atau di atas bila ruang di bawah tidak cukup
  const reposition = useCallback(() => {
    const b = buttonRef.current?.getBoundingClientRect()
    if (!b) return
    const width = Math.max(b.width, popupRef.current?.offsetWidth ?? 0)
    const left = Math.max(8, Math.min(b.left, window.innerWidth - width - 8))
    const bottom = window.innerHeight - b.bottom
    const top = bottom < 280 && b.top > bottom
    setPos({ left, minWidth: b.width, ...(top ? { bottom: window.innerHeight - b.top + 6 } : { top: b.bottom + 6 }),
      maxH: Math.max(160, Math.min(320, (top ? b.top : bottom) - 70)) })
  }, [])

  useLayoutEffect(() => { if (isOpen) reposition() }, [isOpen, reposition])

  useEffect(() => {
    if (!isOpen) return
    const outside = (e) => {
      if (!buttonRef.current?.contains(e.target) && !popupRef.current?.contains(e.target)) close(false)
    }
    const shift = (e) => { if (!popupRef.current?.contains(e.target)) reposition() }
    // Esc hanya menutup dropdown ini, tidak ikut menutup drawer/modal di belakangnya
    const esc = (e) => {
      if (e.key !== 'Escape') return
      e.preventDefault(); e.stopImmediatePropagation(); close()
    }
    window.addEventListener('keydown', esc, true)
    document.addEventListener('mousedown', outside)
    window.addEventListener('resize', reposition)
    window.addEventListener('scroll', shift, true)
    return () => {
      window.removeEventListener('keydown', esc, true)
      document.removeEventListener('mousedown', outside)
      window.removeEventListener('resize', reposition)
      window.removeEventListener('scroll', shift, true)
    }
  }, [isOpen, close, reposition])

  // Saat dibuka: kosongkan pencarian, sorot pilihan sekarang, fokus
  useEffect(() => {
    if (!isOpen) return
    setQuery('')
    setActive(Math.max(0, options.findIndex((o) => o.value === value)))
    requestAnimationFrame(() => (canSearch ? inputRef.current : popupRef.current)?.focus())
  }, [isOpen]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (query) setActive(0) }, [query])

  useEffect(() => {
    if (isOpen) listRef.current?.children[active]?.scrollIntoView({ block: 'nearest' })
  }, [active, isOpen])

  function choose(o) { onChange(o.value); close() }

  function onKeyPop(e) {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => Math.min(list.length - 1, i + 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => Math.max(0, i - 1)) }
    else if (e.key === 'Enter') { e.preventDefault(); if (list[active]) choose(list[active]) }
    else if (e.key === 'Tab') close(false)
  }
  function onKeyBtn(e) {
    if (['ArrowDown', 'ArrowUp'].includes(e.key)) { e.preventDefault(); setIsOpen(true) }
  }

  return (
    <>
      <button type="button" ref={buttonRef} className={'sel-trigger ' + className + (isOpen ? ' open' : '') + (highlight ? ' on' : '')}
        onClick={() => setIsOpen((b) => !b)} onKeyDown={onKeyBtn} aria-haspopup="listbox" aria-expanded={isOpen} aria-label={ariaLabel}>
        {selected?.icon}
        <span className={'sel-label' + (!selected || selected.dim ? ' ph' : '')}>{selected ? selected.label : placeholder}</span>
        {selected?.meta != null && <span className={'sel-meta' + (selected.warn ? ' warn' : '')}>{selected.meta}</span>}
        <span className="sel-caret" aria-hidden="true" />
      </button>

      {isOpen && createPortal(
        <div className="sel-pop" ref={popupRef} tabIndex={-1} onKeyDown={onKeyPop}
          style={pos ? { left: pos.left, top: pos.top, bottom: pos.bottom, minWidth: pos.minWidth } : { visibility: 'hidden' }}>
          {canSearch && (
            <input ref={inputRef} className="sel-search" placeholder={searchPlaceholder} value={query}
              onChange={(e) => setQuery(e.target.value)} aria-label={searchPlaceholder} />
          )}
          <ul className="sel-list" role="listbox" ref={listRef} style={{ maxHeight: pos?.maxH }}>
            {list.map((o, i) => (
              <li key={o.value || '__kosong'} role="option" aria-selected={o.value === value}
                className={'sel-item' + (i === active ? ' active' : '') + (o.value === value ? ' sel' : '') + (o.dim ? ' dim' : '')}
                onMouseEnter={() => setActive(i)} onMouseDown={(e) => e.preventDefault()} onClick={() => choose(o)}>
                {o.icon}
                <span className="sel-name">{o.label}</span>
                {o.value === value
                  ? <span className="sel-check" aria-hidden="true">✓</span>
                  : o.meta != null && <span className={'sel-meta' + (o.warn ? ' warn' : '')}>{o.meta}</span>}
              </li>
            ))}
            {list.length === 0 && <li className="sel-empty">Tidak ada yang cocok.</li>}
          </ul>
        </div>,
        document.body,
      )}
    </>
  )
}
