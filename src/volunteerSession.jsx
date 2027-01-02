import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { supabase } from './supabase.js'

// Login petugas (terpisah dari login admin di auth.jsx). Token sesi disimpan di perangkatnya.
const STORAGE_KEY = 'sesi-petugas'
function read() { try { return localStorage.getItem(STORAGE_KEY) } catch { return null } }
function write(v) { try { if (v) localStorage.setItem(STORAGE_KEY, v); else localStorage.removeItem(STORAGE_KEY) } catch { /* mode privat: sesi hanya selama halaman terbuka */ } }

const Ctx = createContext({ session: null, profile: null })
export const useVolunteer = () => useContext(Ctx)

export function VolunteerProvider({ children }) {
  const [session, setSession] = useState(read)
  const [profile, setProfile] = useState(undefined) // undefined = memuat, false = gagal dimuat

  const signIn = useCallback((token) => { write(token); setProfile(undefined); setSession(token) }, [])
  const signOut = useCallback(async () => {
    const token = read() ?? session
    signIn(null)
    if (token) await supabase.rpc('form_keluar', { p_sesi: token })
  }, [signIn, session])
  const loadProfile = useCallback(async () => {
    if (!session || !supabase) return
    const { data, error } = await supabase.rpc('profil_baca', { p_sesi: session })
    if (error) setProfile((p) => p || false)
    else if (!data) signIn(null) // sesi habis
    else setProfile(data)
  }, [session, signIn])
  useEffect(() => { loadProfile() }, [loadProfile])

  return <Ctx.Provider value={{ session, profile, signIn, signOut, loadProfile }}>{children}</Ctx.Provider>
}
