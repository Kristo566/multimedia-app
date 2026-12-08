import { useEffect, useRef, useState } from 'react'
import { NavLink, Route, Routes, Navigate, useLocation } from 'react-router-dom'
import { configured } from './supabase.js'
import { useAuth } from './auth.jsx'
import { useDialog } from './components/Dialog.jsx'
import Jadwal from './pages/Jadwal.jsx'
import Rekap from './pages/Rekap.jsx'
import Petugas from './pages/Petugas.jsx'
import Template from './pages/Template.jsx'
import Login from './pages/Login.jsx'

const ikon = { width: 15, height: 15, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }
const IkonUser = () => <svg {...ikon}><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7" /></svg>
const IkonKeluar = () => <svg {...ikon}><path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3" /><path d="M10 17l-5-5 5-5M5 12h11" /></svg>

const MENU = [
  { to: '/', label: 'Jadwal', end: true },
  { to: '/rekap', label: 'Rekap' },
  { to: '/petugas', label: 'Petugas' },
  { to: '/template', label: 'Template Ibadah', admin: true },
]
const JUDUL = { '/': 'Jadwal', '/rekap': 'Rekap', '/petugas': 'Petugas', '/template': 'Template Ibadah', '/login': 'Login admin' }

export default function App() {
  const { isAdmin, user, loading, signOut } = useAuth()
  // Menu khusus admin disembunyikan dari pengunjung biasa
  const menu = MENU.filter((m) => !m.admin || isAdmin)
  const dlg = useDialog()
  const lokasi = useLocation()
  const [menuBuka, setMenuBuka] = useState(false)
  const headerRef = useRef(null)

  // Menu burger (mobile): tutup saat pindah halaman, tekan Esc, atau klik di luar
  useEffect(() => { setMenuBuka(false) }, [lokasi.pathname])
  useEffect(() => {
    if (!menuBuka) return
    const esc = (e) => { if (e.key === 'Escape') setMenuBuka(false) }
    const luar = (e) => { if (!headerRef.current?.contains(e.target)) setMenuBuka(false) }
    window.addEventListener('keydown', esc)
    document.addEventListener('mousedown', luar)
    return () => { window.removeEventListener('keydown', esc); document.removeEventListener('mousedown', luar) }
  }, [menuBuka])

  async function keluar() {
    setMenuBuka(false)
    const ok = await dlg.confirm({
      title: 'Keluar?',
      message: 'Yakin ingin keluar dari akun admin?',
      confirmLabel: 'Keluar',
      danger: true,
    })
    if (ok) signOut()
  }

  if (!configured) {
    return (
      <div className="setup">
        <h1>Konfigurasi belum lengkap</h1>
        <p>Salin <code>.env.example</code> menjadi <code>.env</code>, lalu isi <code>VITE_SUPABASE_URL</code> dan
          <code> VITE_SUPABASE_ANON_KEY</code> dari Supabase Dashboard &gt; Project Settings &gt; API. Restart <code>npm run dev</code>.</p>
      </div>
    )
  }

  return (
    <div className="app">
      <header className={'topbar' + (menuBuka ? ' menu-open' : '')} ref={headerRef}>
        <NavLink to="/" className="brand" title="mulmedgkid — Jadwal Multimedia GKI Depok">
          {/* Desktop: logo teks; tablet & HP: logo persegi */}
          <span className="logo-text">mulmedgkid</span>
          <img className="logo" src="/icon-192.png" alt="mulmedgkid" width="30" height="30" />
        </NavLink>
        <span className="page-name">{JUDUL[lokasi.pathname] ?? ''}</span>
        <nav>
          {menu.map((m) => <NavLink key={m.to} to={m.to} end={m.end}>{m.label}</NavLink>)}
        </nav>
        <div className="auth">
          {user ? (
            <>
              <span className={'hide-sm ' + (isAdmin ? 'badge admin' : 'badge')}>{isAdmin ? 'Admin' : 'Bukan admin'}</span>
              <button className={'btn small auth-btn' + (isAdmin ? ' is-admin' : '')} onClick={keluar} title="Keluar" aria-label="Keluar">
                <IkonKeluar /><span className="hide-sm">Keluar</span>
              </button>
            </>
          ) : (
            <NavLink to="/login" className="btn small auth-btn" title="Login admin" aria-label="Login admin">
              <IkonUser /><span className="hide-sm">Login admin</span>
            </NavLink>
          )}
        </div>

        {/* Mobile: tombol burger + panel menu */}
        <button type="button" className={'burger' + (isAdmin ? ' is-admin' : '')} onClick={() => setMenuBuka((b) => !b)}
          aria-label={menuBuka ? 'Tutup menu' : 'Buka menu'} aria-expanded={menuBuka} aria-controls="menu-mobile">
          <span /><span /><span />
        </button>
        {menuBuka && (
          <div className="mobile-menu" id="menu-mobile">
            <nav>
              {menu.map((m) => <NavLink key={m.to} to={m.to} end={m.end}>{m.label}</NavLink>)}
            </nav>
            <div className="mm-auth">
              {user ? (
                <>
                  <span className="mm-who">
                    <span className={isAdmin ? 'badge admin' : 'badge'}>{isAdmin ? 'Admin' : 'Bukan admin'}</span>
                    <span className="mm-email">{user.email}</span>
                  </span>
                  <button type="button" className="btn small" onClick={keluar}><IkonKeluar /> Keluar</button>
                </>
              ) : (
                <NavLink to="/login" className="btn small auth-btn"><IkonUser /> Login admin</NavLink>
              )}
            </div>
          </div>
        )}
      </header>
      {menuBuka && <div className="menu-backdrop" aria-hidden="true" />}
      <main>
        <Routes>
          <Route path="/" element={<Jadwal />} />
          <Route path="/rekap" element={<Rekap />} />
          <Route path="/petugas" element={<Petugas />} />
          {/* Khusus admin; tunggu status login selesai dimuat agar admin tidak terlempar saat refresh */}
          <Route path="/template" element={loading ? null : isAdmin ? <Template /> : <Navigate to="/" replace />} />
          <Route path="/login" element={<Login />} />
          <Route path="*" element={<Navigate to="/" />} />
        </Routes>
      </main>
      <footer className="footer">
        © 2026 <b>Urusan Multimedia GKI Depok</b> · Hak cipta dilindungi.
      </footer>
    </div>
  )
}
