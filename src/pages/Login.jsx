import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { supabase } from '../supabase.js'
import { useVolunteer } from '../volunteerSession.jsx'
import Select from '../components/Select.jsx'
import { useAuth } from '../auth.jsx'

function VolunteerLogin() {
  const { signIn: storeSession } = useVolunteer()
  const nav = useNavigate()
  const { pathname } = useLocation()
  const [volunteers, setVolunteers] = useState(null)
  const [id, setId] = useState('')
  const [pin, setPin] = useState('')
  const [err, setErr] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    supabase.from('petugas').select('id, nama').order('nama').then(({ data, error }) => {
      if (error) setErr('Daftar nama gagal dimuat. Cek koneksi lalu muat ulang.')
      setVolunteers(data ?? [])
    })
  }, [])

  async function login(e) {
    e.preventDefault()
    if (!id) { setErr('Pilih nama kamu dulu.'); return }
    if (pin.length !== 4) { setErr('Password harus 4 angka.'); return }
    setSaving(true); setErr('')
    const { data, error } = await supabase.rpc('form_masuk', { p_petugas: id, p_sandi: pin })
    setSaving(false)
    if (error) setErr(`Gagal masuk. Coba lagi, atau hubungi pengurus. (${error.message})`)
    else if (data.sesi) { storeSession(data.sesi); if (pathname === '/login') nav('/') }
    else { setErr(data.pesan); setPin('') }
  }

  return (
    <form className="login-isi" onSubmit={login}>
      <label>Nama
        <Select value={id} onChange={(v) => { setId(v); setErr('') }} searchable placeholder={volunteers ? 'Pilih nama kamu' : 'Memuat...'}
          searchPlaceholder="Cari nama..." aria-label="Nama" options={(volunteers ?? []).map((p) => ({ value: p.id, label: p.nama }))} />
      </label>
      <label>Password
        <input type="password" inputMode="numeric" autoComplete="off" maxLength={4} placeholder="4 digit terakhir no. WA"
          value={pin} onChange={(e) => { setPin(e.target.value.replace(/\D/g, '')); setErr('') }} />
      </label>
      {err && <p className="err" role="alert">{err}</p>}
      <button className="btn primary" disabled={saving}>{saving ? 'Masuk...' : 'Masuk'}</button>
    </form>
  )
}

function AdminLogin() {
  const { signIn } = useAuth()
  const nav = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e) {
    e.preventDefault()
    setBusy(true); setErr('')
    const { error } = await signIn(email, password)
    setBusy(false)
    if (error) setErr('Email atau password salah.')
    else nav('/')
  }

  return (
    <form className="login-isi" onSubmit={submit}>
      <label>Email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
      <label>Password<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required /></label>
      {err && <p className="err">{err}</p>}
      <button className="btn primary" disabled={busy}>{busy ? 'Masuk...' : 'Masuk'}</button>
    </form>
  )
}

export default function Login() {
  const [type, setType] = useState('petugas') // 'petugas' | 'admin'
  return (
    <div className="card login">
      <h2>Masuk</h2>
      <div className="seg login-tipe" role="group" aria-label="Masuk sebagai">
        <button type="button" className={type === 'petugas' ? 'on' : ''} aria-pressed={type === 'petugas'} onClick={() => setType('petugas')}>Petugas</button>
        <button type="button" className={type === 'admin' ? 'on' : ''} aria-pressed={type === 'admin'} onClick={() => setType('admin')}>Admin</button>
      </div>
      {type === 'petugas' ? <VolunteerLogin /> : <AdminLogin />}
      <p className="muted">Melihat jadwal tidak perlu masuk.</p>
    </div>
  )
}
