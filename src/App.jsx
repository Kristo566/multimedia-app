import { NavLink, Route, Routes, Navigate } from 'react-router-dom'
import { configured } from './supabase.js'
import { useAuth } from './auth.jsx'
import Jadwal from './pages/Jadwal.jsx'
import Rekap from './pages/Rekap.jsx'
import Petugas from './pages/Petugas.jsx'
import Template from './pages/Template.jsx'
import Login from './pages/Login.jsx'

export default function App() {
  const { isAdmin, user, signOut } = useAuth()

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
      <header className="topbar">
        <div className="brand"><span className="logo">◉</span><span>Jadwal <b>Multimedia</b></span></div>
        <nav>
          <NavLink to="/" end>Jadwal</NavLink>
          <NavLink to="/rekap">Rekap</NavLink>
          <NavLink to="/petugas">Petugas</NavLink>
          <NavLink to="/template">Template</NavLink>
        </nav>
        <div className="auth">
          {user ? (
            <>
              <span className={isAdmin ? 'badge admin' : 'badge'}>{isAdmin ? 'Admin' : 'Bukan admin'}</span>
              <button className="btn small" onClick={signOut}>Keluar</button>
            </>
          ) : (
            <NavLink to="/login" className="btn small">Login admin</NavLink>
          )}
        </div>
      </header>
      <main>
        <Routes>
          <Route path="/" element={<Jadwal />} />
          <Route path="/rekap" element={<Rekap />} />
          <Route path="/petugas" element={<Petugas />} />
          <Route path="/template" element={<Template />} />
          <Route path="/login" element={<Login />} />
          <Route path="*" element={<Navigate to="/" />} />
        </Routes>
      </main>
    </div>
  )
}
