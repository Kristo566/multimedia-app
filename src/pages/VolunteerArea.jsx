import { useState } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { supabase } from '../supabase.js'
import { useVolunteer } from '../volunteerSession.jsx'
import { localNumber, waNumber } from '../lib.js'
import { useDialog } from '../components/Dialog.jsx'
import Login from './Login.jsx'
import AvailabilityForm from './AvailabilityForm.jsx'

function Profile() {
  const { session, profile, signIn: login, loadProfile } = useVolunteer()
  const dlg = useDialog()
  const [fullName, setFullName] = useState(profile.nama_lengkap ?? '')
  const [wa, setWa] = useState(localNumber(profile.wa))
  const [err, setErr] = useState('')
  const [status, setStatus] = useState('') // '' | 'simpan' | 'ok'
  const change = (set) => (v) => { set(v); setStatus(''); setErr('') }

  async function save(e) {
    e.preventDefault()
    if (!/^8\d{7,11}$/.test(wa)) return setErr('Nomor WhatsApp tidak valid. Contoh: 81234567890.')
    if (waNumber(wa) !== profile.wa && !(await dlg.confirm({
      title: 'Ganti nomor WhatsApp?', message: `Password login kamu berubah menjadi ${wa.slice(-4)}.`, confirmLabel: 'Ganti nomor',
    }))) return
    setStatus('simpan'); setErr('')
    const { error } = await supabase.rpc('profil_simpan', { p_sesi: session, p_nama_lengkap: fullName, p_wa: waNumber(wa), p_aktif: profile.aktif })
    if (error?.message.includes('sesi berakhir')) return login(null)
    if (error?.code === '23505') { setErr('Nomor ini sudah dipakai petugas lain. Hubungi pengurus.'); setStatus(''); return }
    if (error) { setErr(`Gagal menyimpan. Coba lagi, atau hubungi pengurus. (${error.message})`); setStatus(''); return }
    await loadProfile()
    setStatus('ok')
  }

  return (
    <form className="card form" onSubmit={save}>
      <label>Nama lengkap<input value={fullName} maxLength={100} onChange={(e) => change(setFullName)(e.target.value)} /></label>
      <label>Nomor WhatsApp
        <span className="wa-input">
          <span aria-hidden="true">+62</span>
          <input type="tel" inputMode="numeric" value={wa} onChange={(e) => change(setWa)(localNumber(e.target.value))} placeholder="81234567890" aria-label="Nomor WhatsApp, sesudah +62" />
        </span>
      </label>
      <p className="hint">4 digit terakhir nomor ini menjadi password kamu.</p>
      {err && <p className="err">{err}</p>}
      {status === 'ok' && <p className="isi-ok">✓ Tersimpan.</p>}
      <button className="btn primary" disabled={status === 'simpan'}>{status === 'simpan' ? 'Menyimpan...' : 'Simpan'}</button>
    </form>
  )
}

// Halaman /akun/ketersediaan (link umum yang dibagikan ke grup) dan /akun/profil.
// Petugas masuk dulu, lalu hanya mengurus miliknya sendiri.
export default function VolunteerArea() {
  const { session, profile, signOut: signOutItem, loadProfile } = useVolunteer()
  const { pathname, search } = useLocation()
  const nav = useNavigate()
  const tab = pathname.startsWith('/akun/profil') ? 'profil' : 'sedia'
  // ?bulan= ikut dibawa, supaya form tidak berganti bulan (dan isian belum disimpan tidak hilang)
  const isOpen = (name) => nav({ pathname: `/akun/${name}`, search }, { replace: true })

  if (!/^\/akun\/(ketersediaan|profil)\/?$/.test(pathname)) return <Navigate to={{ pathname: '/akun/ketersediaan', search }} replace />
  if (!session) return <Login />
  if (profile === undefined) return <p className="muted">Memuat...</p>
  if (profile === false) {
    return (
      <div className="card empty">Data kamu gagal dimuat. Cek koneksi, lalu coba lagi.
        <button type="button" className="btn small" onClick={loadProfile}>Coba lagi</button>
        <button type="button" className="btn small ghost" onClick={signOutItem}>Keluar</button>
      </div>
    )
  }

  return (
    <div className="area-petugas">
      <h1 className="h1">Halo, {profile.nama}</h1>
      <div className="seg sedia-tab" role="group" aria-label="Tampilan">
        <button type="button" className={tab === 'sedia' ? 'on' : ''} onClick={() => isOpen('ketersediaan')}>Ketersediaan</button>
        <button type="button" className={tab === 'profil' ? 'on' : ''} onClick={() => isOpen('profil')}>Profil</button>
      </div>
      {/* Form ketersediaan tetap terpasang saat pindah tab, supaya pilihan yang belum disimpan tidak hilang */}
      <div hidden={tab !== 'sedia'}>
        {profile.aktif ? <AvailabilityForm /> : <div className="card empty">Kamu sedang nonaktif. Hubungi pengurus untuk mengisi ketersediaan.</div>}
      </div>
      {tab === 'profil' && <Profile />}
    </div>
  )
}
