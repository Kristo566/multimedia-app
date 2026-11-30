import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../auth.jsx'

export default function Login() {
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
    <form className="card login" onSubmit={submit}>
      <h2>Login admin</h2>
      <label>Email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
      <label>Password<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required /></label>
      {err && <p className="err">{err}</p>}
      <button className="btn primary" disabled={busy}>{busy ? 'Masuk...' : 'Masuk'}</button>
      <p className="muted">Jadwal bisa dilihat tanpa login. Login hanya untuk admin.</p>
    </form>
  )
}
