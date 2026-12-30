import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { supabase } from '../supabase.js'
import { usePetugas } from '../sesiPetugas.jsx'
import Select from '../components/Select.jsx'
import { useAuth } from '../auth.jsx'

function MasukPetugas() {
  const { masuk: simpanSesi } = usePetugas()
  const nav = useNavigate()
  const { pathname } = useLocation()
  const [petugas, setPetugas] = useState(null)
  const [id, setId] = useState('')
  const [sandi, setSandi] = useState('')
  const [err, setErr] = useState('')
  const [sibuk, setSibuk] = useState(false)

  useEffect(() => {
    supabase.from('petugas').select('id, nama').order('nama').then(({ data, error }) => {
      if (error) setErr('Daftar nama gagal dimuat. Cek koneksi lalu muat ulang.')
      setPetugas(data ?? [])
    })
  }, [])

  async function masuk(e) {
    e.preventDefault()
    if (!id) { setErr('Pilih nama kamu dulu.'); return }
    if (sandi.length !== 4) { setErr('Password harus 4 angka.'); return }
    setSibuk(true); setErr('')
    const { data, error } = await supabase.rpc('form_masuk', { p_petugas: id, p_sandi: sandi })
    setSibuk(false)
    if (error) setErr(`Gagal masuk. Coba lagi, atau hubungi pengurus. (${error.message})`)
    else if (data.sesi) { simpanSesi(data.sesi); if (pathname === '/login') nav('/') }
    else { setErr(data.pesan); setSandi('') }
  }

  return (
    <form className="login-isi" onSubmit={masuk}>
      <label>Nama
        <Select value={id} onChange={(v) => { setId(v); setErr('') }} searchable placeholder={petugas ? 'Pilih nama kamu' : 'Memuat...'}
          searchPlaceholder="Cari nama..." aria-label="Nama" options={(petugas ?? []).map((p) => ({ value: p.id, label: p.nama }))} />
      </label>
      <label>Password
        <input type="password" inputMode="numeric" autoComplete="off" maxLength={4} placeholder="4 digit terakhir no. WA"
          value={sandi} onChange={(e) => { setSandi(e.target.value.replace(/\D/g, '')); setErr('') }} />
      </label>
      {err && <p className="err" role="alert">{err}</p>}
      <button className="btn primary" disabled={sibuk}>{sibuk ? 'Masuk...' : 'Masuk'}</button>
    </form>
  )
}

function MasukAdmin() {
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
  const [tipe, setTipe] = useState('petugas') // 'petugas' | 'admin'
  return (
    <div className="card login">
      <h2>Masuk</h2>
      <div className="seg login-tipe" role="group" aria-label="Masuk sebagai">
        <button type="button" className={tipe === 'petugas' ? 'on' : ''} aria-pressed={tipe === 'petugas'} onClick={() => setTipe('petugas')}>Petugas</button>
        <button type="button" className={tipe === 'admin' ? 'on' : ''} aria-pressed={tipe === 'admin'} onClick={() => setTipe('admin')}>Admin</button>
      </div>
      {tipe === 'petugas' ? <MasukPetugas /> : <MasukAdmin />}
      <p className="muted">Melihat jadwal tidak perlu masuk.</p>
    </div>
  )
}
