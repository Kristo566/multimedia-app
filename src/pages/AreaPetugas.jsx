import { useState } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { supabase } from '../supabase.js'
import { usePetugas } from '../sesiPetugas.jsx'
import { nomorLokal, nomorWa } from '../lib.js'
import { useDialog } from '../components/Dialog.jsx'
import Login from './Login.jsx'
import IsiForm from './IsiForm.jsx'

function Profil() {
  const { sesi, profil, masuk, muatProfil } = usePetugas()
  const dlg = useDialog()
  const [lengkap, setLengkap] = useState(profil.nama_lengkap ?? '')
  const [wa, setWa] = useState(nomorLokal(profil.wa))
  const [aktif, setAktif] = useState(profil.aktif)
  const [err, setErr] = useState('')
  const [status, setStatus] = useState('') // '' | 'simpan' | 'ok'
  const ubah = (set) => (v) => { set(v); setStatus(''); setErr('') }

  async function simpan(e) {
    e.preventDefault()
    if (!/^8\d{7,11}$/.test(wa)) return setErr('Nomor WhatsApp tidak valid. Contoh: 81234567890.')
    if (nomorWa(wa) !== profil.wa && !(await dlg.confirm({
      title: 'Ganti nomor WhatsApp?', message: `Password login kamu berubah menjadi ${wa.slice(-4)}.`, confirmLabel: 'Ganti nomor',
    }))) return
    if (profil.aktif && !aktif && !(await dlg.confirm({
      title: 'Jadi nonaktif?', message: 'Kamu tidak akan dipilih saat jadwal disusun. Bisa diaktifkan lagi dari sini.', confirmLabel: 'Nonaktifkan', danger: true,
    }))) return
    setStatus('simpan'); setErr('')
    const { error } = await supabase.rpc('profil_simpan', { p_sesi: sesi, p_nama_lengkap: lengkap, p_wa: nomorWa(wa), p_aktif: aktif })
    if (error?.message.includes('sesi berakhir')) return masuk(null)
    if (error) { setErr(`Gagal menyimpan. Coba lagi, atau hubungi pengurus. (${error.message})`); setStatus(''); return }
    await muatProfil()
    setStatus('ok')
  }

  return (
    <form className="card form" onSubmit={simpan}>
      <label>Nama lengkap<input value={lengkap} maxLength={100} onChange={(e) => ubah(setLengkap)(e.target.value)} /></label>
      <label>Nomor WhatsApp
        <span className="wa-input">
          <span aria-hidden="true">+62</span>
          <input type="tel" inputMode="numeric" value={wa} onChange={(e) => ubah(setWa)(nomorLokal(e.target.value))} placeholder="81234567890" aria-label="Nomor WhatsApp, sesudah +62" />
        </span>
      </label>
      <p className="hint">4 digit terakhir nomor ini menjadi password kamu.</p>
      <label className="switch-row">
        <span><b>Aktif</b><small>Bisa dipilih saat jadwal disusun</small></span>
        <span className="switch"><input type="checkbox" checked={aktif} onChange={(e) => ubah(setAktif)(e.target.checked)} /><span className="track" /></span>
      </label>
      {err && <p className="err">{err}</p>}
      {status === 'ok' && <p className="isi-ok">✓ Tersimpan.</p>}
      <button className="btn primary" disabled={status === 'simpan'}>{status === 'simpan' ? 'Menyimpan...' : 'Simpan'}</button>
    </form>
  )
}

// Halaman /akun/ketersediaan (link umum yang dibagikan ke grup) dan /akun/profil.
// Petugas masuk dulu, lalu hanya mengurus miliknya sendiri.
export default function AreaPetugas() {
  const { sesi, profil, keluar, muatProfil } = usePetugas()
  const { pathname, search } = useLocation()
  const nav = useNavigate()
  const tab = pathname.startsWith('/akun/profil') ? 'profil' : 'sedia'
  // ?bulan= ikut dibawa, supaya form tidak berganti bulan (dan isian belum disimpan tidak hilang)
  const buka = (nama) => nav({ pathname: `/akun/${nama}`, search }, { replace: true })

  if (!/^\/akun\/(ketersediaan|profil)\/?$/.test(pathname)) return <Navigate to={{ pathname: '/akun/ketersediaan', search }} replace />
  if (!sesi) return <Login />
  if (profil === undefined) return <p className="muted">Memuat...</p>
  if (profil === false) {
    return (
      <div className="card empty">Data kamu gagal dimuat. Cek koneksi, lalu coba lagi.
        <button type="button" className="btn small" onClick={muatProfil}>Coba lagi</button>
        <button type="button" className="btn small ghost" onClick={keluar}>Keluar</button>
      </div>
    )
  }

  return (
    <div className="area-petugas">
      <h1 className="h1">Halo, {profil.nama}</h1>
      <div className="seg sedia-tab" role="group" aria-label="Tampilan">
        <button type="button" className={tab === 'sedia' ? 'on' : ''} onClick={() => buka('ketersediaan')}>Ketersediaan</button>
        <button type="button" className={tab === 'profil' ? 'on' : ''} onClick={() => buka('profil')}>Profil</button>
      </div>
      {/* Form ketersediaan tetap terpasang saat pindah tab, supaya pilihan yang belum disimpan tidak hilang */}
      <div hidden={tab !== 'sedia'}>
        {profil.aktif ? <IsiForm /> : <div className="card empty">Kamu sedang nonaktif. Aktifkan dulu di tab Profil untuk mengisi ketersediaan.</div>}
      </div>
      {tab === 'profil' && <Profil />}
    </div>
  )
}
