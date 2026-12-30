import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { supabase } from './supabase.js'

// Login petugas (terpisah dari login admin di auth.jsx). Token sesi disimpan di perangkatnya.
const KUNCI = 'sesi-petugas'
function baca() { try { return localStorage.getItem(KUNCI) } catch { return null } }
function tulis(v) { try { if (v) localStorage.setItem(KUNCI, v); else localStorage.removeItem(KUNCI) } catch { /* mode privat: sesi hanya selama halaman terbuka */ } }

const Ctx = createContext({ sesi: null, profil: null })
export const usePetugas = () => useContext(Ctx)

export function PetugasProvider({ children }) {
  const [sesi, setSesi] = useState(baca)
  const [profil, setProfil] = useState(undefined) // undefined = memuat, false = gagal dimuat

  const masuk = useCallback((token) => { tulis(token); setProfil(undefined); setSesi(token) }, [])
  const keluar = useCallback(async () => {
    const token = baca() ?? sesi
    masuk(null)
    if (token) await supabase.rpc('form_keluar', { p_sesi: token })
  }, [masuk, sesi])
  const muatProfil = useCallback(async () => {
    if (!sesi || !supabase) return
    const { data, error } = await supabase.rpc('profil_baca', { p_sesi: sesi })
    if (error) setProfil((p) => p || false)
    else if (!data) masuk(null) // sesi habis
    else setProfil(data)
  }, [sesi, masuk])
  useEffect(() => { muatProfil() }, [muatProfil])

  return <Ctx.Provider value={{ sesi, profil, masuk, keluar, muatProfil }}>{children}</Ctx.Provider>
}
