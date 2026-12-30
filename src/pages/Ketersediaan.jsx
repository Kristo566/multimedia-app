import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { supabase } from '../supabase.js'
import { NAMA_BULAN, bulanBerikut, kunciBulan, labelTanggal, rentangBulan, halanganHari } from '../lib.js'
import Avatar from '../components/Avatar.jsx'
import Ringkasan from '../components/Ringkasan.jsx'
import Select from '../components/Select.jsx'
import { useDialog } from '../components/Dialog.jsx'

// Khusus admin: bagikan satu link form ke grup, pantau siapa yang sudah mengisi, lihat rekap per tanggal.
export default function Ketersediaan() {
  const dlg = useDialog()
  const [params] = useSearchParams()
  // ?bulan=2027-01 (dari halaman Jadwal); tanpa itu: bulan depan
  const [ym, setYm] = useState(() => {
    const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(params.get('bulan') ?? '')
    return m ? { y: Number(m[1]), m: Number(m[2]) - 1 } : bulanBerikut()
  })
  const [data, setData] = useState(null)
  const [err, setErr] = useState('')
  const [disalin, setDisalin] = useState(false)
  const [tab, setTab] = useState('petugas') // 'petugas' | 'tanggal'
  const [cari, setCari] = useState('')
  const [saring, setSaring] = useState('') // '' | 'belum' | 'sudah'
  const bulan = kunciBulan(ym.y, ym.m)

  const muat = useCallback(async () => {
    setErr('')
    const [a, b] = rentangBulan(ym.y, ym.m)
    const [p, h, i, k, d, f] = await Promise.all([
      supabase.from('petugas').select('*').eq('aktif', true).order('nama'),
      supabase.from('hari').select('tanggal, judul, sesi(id)').gte('tanggal', a).lte('tanggal', b).order('tanggal'),
      supabase.from('isian_form').select('*').eq('bulan', a.slice(0, 7)),
      supabase.from('ketersediaan').select('*').gte('tanggal', a).lte('tanggal', b),
      supabase.from('data_petugas').select('*'), // gagal (belum dimigrasi) tidak menghalangi halaman
      supabase.from('form_buka').select('bulan').eq('bulan', a.slice(0, 7)),
    ])
    const e = p.error || h.error || i.error || k.error
    if (e) { setErr(`${e.message}. Pastikan supabase/migrasi_ketersediaan.sql sudah dijalankan.`); return }
    if (f.error) { setErr(`${f.error.message}. Jalankan supabase/migrasi_login_petugas.sql.`); return }
    setData({
      buka: f.data.length > 0,
      bulan: a.slice(0, 7),
      petugas: p.data,
      hari: h.data.filter((x) => x.sesi.length),
      isian: Object.fromEntries(i.data.map((x) => [x.petugas_id, x])),
      tidak: k.data,
      tambahan: Object.fromEntries((d.data ?? []).map((x) => [x.petugas_id, x])),
      adaData: !d.error,
    })
  }, [ym])
  // Muat ulang saat kembali ke tab ini, supaya isian yang baru masuk langsung terlihat
  useEffect(() => {
    muat()
    const lagi = () => { if (!document.hidden) muat() }
    document.addEventListener('visibilitychange', lagi)
    window.addEventListener('focus', lagi)
    return () => { document.removeEventListener('visibilitychange', lagi); window.removeEventListener('focus', lagi) }
  }, [muat])

  const geser = (d) => setYm(({ y, m }) => { const x = new Date(y, m + d, 1); return { y: x.getFullYear(), m: x.getMonth() } })
  // Satu link untuk semua bulan: form langsung membuka bulan terdekat yang dibuka admin
  const link = `${window.location.origin}/akun/ketersediaan`
  const pesanWa = `Halo tim multimedia, tolong isi ketersediaan pelayanan ${NAMA_BULAN[ym.m]} ${ym.y} di link ini: ${link}\n\nMasuk dengan pilih nama kamu, password = 4 digit terakhir nomor WA.`

  async function salin() {
    try {
      await navigator.clipboard.writeText(link)
      setDisalin(true); setTimeout(() => setDisalin(false), 1800)
    } catch {
      await dlg.alert({ title: 'Link form', message: link })
    }
  }

  async function aturForm(buka) {
    const label = `${NAMA_BULAN[ym.m]} ${ym.y}`
    const ok = await dlg.confirm(buka
      ? { title: `Buka form ${label}?`, message: 'Petugas bisa mulai mengisi ketersediaan bulan ini.', confirmLabel: 'Buka form' }
      : { title: `Tutup form ${label}?`, message: 'Petugas tidak bisa mengisi atau mengubah isian. Isian yang sudah masuk tetap tersimpan.', confirmLabel: 'Tutup form', danger: true })
    if (!ok) return
    const { error } = buka
      ? await supabase.from('form_buka').upsert({ bulan })
      : await supabase.from('form_buka').delete().eq('bulan', bulan)
    if (error) await dlg.alert({ title: 'Gagal', message: error.message }); else muat()
  }

  const siap = data && data.bulan === bulan
  const kini = new Date()
  const lewat = bulan < kunciBulan(kini.getFullYear(), kini.getMonth())
  const nama = siap ? Object.fromEntries(data.petugas.map((p) => [p.id, p.nama])) : {}
  const belum = siap ? data.petugas.filter((p) => !data.isian[p.id]) : []
  const tanpaWa = siap && data.adaData ? data.petugas.filter((p) => !data.tambahan[p.id]?.wa) : []
  // Yang sudah isi di atas
  const tampil = siap
    ? [...data.petugas.filter((p) => data.isian[p.id]), ...belum].filter((p) =>
        p.nama.toLowerCase().includes(cari.trim().toLowerCase())
        && (!saring || (saring === 'sudah') === Boolean(data.isian[p.id])))
    : []

  return (
    <div>
      <div className="page-head">
        <div>
          <div className="eyebrow">Ketersediaan petugas</div>
          <div className="month-nav">
            <button className="btn icon" onClick={() => geser(-1)} aria-label="Bulan sebelumnya">‹</button>
            <h1>{NAMA_BULAN[ym.m]} <span>{ym.y}</span></h1>
            <button className="btn icon" onClick={() => geser(1)} aria-label="Bulan berikutnya">›</button>
          </div>
        </div>
      </div>
      {err && <p className="err">{err}</p>}
      {!siap ? !err && <p className="muted">Memuat...</p> : (
        <>
          <Ringkasan items={[
            { n: data.petugas.length - belum.length, label: 'sudah isi' },
            { n: belum.length, label: 'belum isi', tone: belum.length ? 'warn' : 'ok' },
          ]} />
          {data.hari.length === 0 && <p className="err">Belum ada sesi bulan ini. Jalankan "Muat ibadah rutin" di halaman Jadwal lalu buka formnya.</p>}

          <div className="sedia-aksi">
            {data.buka
              ? <button className="btn" onClick={() => aturForm(false)}>Tutup form {NAMA_BULAN[ym.m]}</button>
              // Bulan lewat tidak bisa diisi; tanpa sesi, formnya kosong
              : <button className="btn primary" onClick={() => aturForm(true)} disabled={lewat || data.hari.length === 0}>Buka form {NAMA_BULAN[ym.m]}</button>}
            <button className="btn" onClick={salin} title={link}>{disalin ? '✓ Tersalin' : 'Salin link'}</button>
            {data.buka && <a className="btn" href={`https://wa.me/?text=${encodeURIComponent(pesanWa)}`} target="_blank" rel="noreferrer">Bagikan ke WA</a>}
          </div>
          {tanpaWa.length > 0 && (
            <div className="sedia-peringatan">
              <p><b>{tanpaWa.length} petugas belum bisa masuk</b> karena belum ada nomor WA. <Link to="/petugas">Lengkapi</Link></p>
              <details>
                <summary>Lihat nama</summary>
                <p>{tanpaWa.map((p) => p.nama).join(', ')}</p>
              </details>
            </div>
          )}

          <div className="seg sedia-tab" role="group" aria-label="Tampilan">
            <button type="button" className={tab === 'petugas' ? 'on' : ''} onClick={() => setTab('petugas')}>Petugas</button>
            <button type="button" className={tab === 'tanggal' ? 'on' : ''} onClick={() => setTab('tanggal')}>Per tanggal</button>
          </div>

          {tab === 'petugas' ? (
            <>
              <div className="sedia-alat">
                <input className="search" placeholder="Cari nama..." aria-label="Cari nama" value={cari} onChange={(e) => setCari(e.target.value)} />
                <Select className="sel-filter" value={saring} onChange={setSaring} highlight={!!saring} aria-label="Filter status"
                  options={[{ value: '', label: 'Semua status' }, { value: 'belum', label: 'Belum isi' }, { value: 'sudah', label: 'Sudah isi' }]} />
              </div>
              {tampil.length === 0 && <div className="card empty">Tidak ada petugas yang cocok.</div>}
              <div className="sedia-grid">
                {tampil.map((p) => {
                  const isi = data.isian[p.id]
                  return (
                    <div className={'sedia-orang' + (isi ? ' sudah' : '')} key={p.id}>
                      <Avatar nama={p.nama} size={30} />
                      <div className="who">
                        <strong>{p.nama}</strong>
                        <span className="sedia-status">{isi ? '✓ Sudah isi' : '○ Belum isi'}</span>
                      </div>
                    </div>
                  )
                })}
              </div>
            </>
          ) : data.hari.length > 0 && (
            <div className="card flush">
              {data.hari.map((h) => {
                const daftar = halanganHari(data.tidak, h.tanggal).filter((t) => nama[t.petugas_id])
                return (
                  <div className="sedia-hari" key={h.tanggal}>
                    <div>
                      <strong>{labelTanggal(h.tanggal)}</strong>
                      {h.judul && <span className="hint">{h.judul}</span>}
                    </div>
                    <div className="sedia-nama">
                      {daftar.length
                        ? daftar.map((t) => <span className={'tag halangan ' + t.status} key={t.petugas_id + t.status}>{t.status === 'ragu' ? '? ' : '✕ '}{nama[t.petugas_id]}{t.jam.length ? ` · ${t.jam.join(', ')}` : ''}</span>)
                        : <span className="muted">{belum.length ? 'Belum ada yang tidak bisa atau ragu' : 'Semua bisa'}</span>}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </>
      )}
    </div>
  )
}
