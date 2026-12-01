import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import Modal from './Modal.jsx'

// Pengganti window.confirm / window.alert dengan pop-up yang sesuai tema aplikasi.
//   const dlg = useDialog()
//   if (await dlg.confirm({ title, message, items, confirmLabel, cancelLabel, danger })) { ... }
//   await dlg.alert({ title, message, items })
const Ctx = createContext(null)
export const useDialog = () => useContext(Ctx)

export function DialogProvider({ children }) {
  const [d, setD] = useState(null)
  const resolver = useRef(null)

  const open = useCallback((opts) => new Promise((resolve) => { resolver.current = resolve; setD(opts) }), [])
  const close = useCallback((nilai) => { setD(null); resolver.current?.(nilai); resolver.current = null }, [])
  const api = useMemo(() => ({
    confirm: (o) => open({ ...o, type: 'confirm' }),
    alert: (o) => open({ ...o, type: 'alert' }),
  }), [open])

  useEffect(() => {
    if (!d) return
    const onKey = (e) => { if (e.key === 'Escape') close(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [d, close])

  return (
    <Ctx.Provider value={api}>
      {children}
      {d && (
        <Modal title={d.title ?? (d.type === 'confirm' ? 'Konfirmasi' : 'Info')} onClose={() => close(false)}>
          <div className="dlg">
            {d.message && <p className="dlg-msg">{d.message}</p>}
            {d.items?.length > 0 && (
              <ul className="dlg-items">{d.items.map((it, i) => <li key={i}>{it}</li>)}</ul>
            )}
            <div className="actions">
              {d.type === 'confirm' && <button className="btn" onClick={() => close(false)}>{d.cancelLabel ?? 'Batal'}</button>}
              <button autoFocus className={'btn ' + (d.danger ? 'danger-solid' : 'primary')} onClick={() => close(true)}>
                {d.confirmLabel ?? (d.type === 'confirm' ? 'OK' : 'Tutup')}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </Ctx.Provider>
  )
}
