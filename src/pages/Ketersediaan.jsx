import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { supabase } from '../supabase.js'
import { NAMA_BULAN, bulanBerikut, kunciBulan, labelTanggal, rentangBulan, halanganHari, gabungCuti, tanggalPendek } from '../lib.js'
import Avatar from '../components/Avatar.jsx'
import Ringkasan from '../components/Ringkasan.jsx'
import Select from '../components/Select.jsx'
import { useDialog } from '../components/Dialog.jsx'

// Khusus admin: bagikan link form, pantau siapa yang sudah mengisi, lihat rekap per tanggal.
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
  const [disalin, setDisalin] = useState('')
  const [tab, setTab] = useState('petugas') // 'petugas' | 'tanggal'
  const [cari, setCari] = useState('')
  const [saring, setSaring] = useState('') // '' | 'belum' | 'sudah'
  const bulan = kunciBulan(ym.y, ym.m)

  const muat = useCallback(async () => {
    setErr('')
    const [a, b] = rentangBulan(ym.y, ym.m)
    const [p, h, i, k, d] = await Promise.all([
      supabase.from('petugas').select('*').eq('aktif', true).order('nama'),
      supabase.from('hari').select('tanggal, judul, sesi(id)').gte('tanggal', a).lte('tanggal', b).order('tanggal'),
      supabase.from('isian_form').select('*').eq('bulan', a.slice(0, 7)),
      supabase.from('ketersediaan').select('*').gte('tanggal', a).lte('tanggal', b),
      supabase.from('data_petugas').select('*'), // gagal (belum dimigrasi) tidak menghalangi halaman
    ])
    // Buat link untuk petugas yang belum punya, lalu baca semuanya (salin jadi bisa langsung saat diklik)
    const baru = (p.data ?? []).map((x) => ({ petugas_id: x.id }))
    const u = baru.length ? await supabase.from('link_petugas').upsert(baru, { onConflict: 'petugas_id', ignoreDuplicates: true }) : {}
    const l = await supabase.from('link_petugas').select('*')
    const e = p.error || h.error || i.error || k.error || u.error || l.error
    if (e) { setErr(`${e.message}. Pastikan supabase/migrasi_ketersediaan.sql sudah dijalankan.`); return }
    setData({
      bulan: a.slice(0, 7),
      petugas: p.data,
      hari: h.data.filter((x) => x.sesi.length),
      isian: Object.fromEntries(i.data.map((x) => [x.petugas_id, x])),
      tidak: gabungCuti(k.data, d.data ?? [], a, b),
      tambahan: Object.fromEntries((d.data ?? []).map((x) => [x.petugas_id, x])),
      rentang: [a, b],
      token: Object.fromEntries(l.data.map((x) => [x.petugas_id, x.token])),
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
  const link = (id) => `${window.location.origin}/isi/${data.token[id]}?bulan=${data.bulan}`

  const linkWa = (p) => {
    const pesan = `Halo ${p.nama}, tolong isi ketersediaan pelayanan ${NAMA_BULAN[ym.m]} ${ym.y} di link ini: ${link(p.id)}`
    return `https://wa.me/${data.tambahan[p.id].wa}?text=${encodeURIComponent(pesan)}`
  }

  async function salin(p) {
    try {
      await navigator.clipboard.writeText(link(p.id))
      setDisalin(p.id); setTimeout(() => setDisalin(''), 1800)
    } catch {
      await dlg.alert({ title: `Link ${p.nama}`, message: link(p.id) })
    }
  }

  async function gantiLink(p) {
    const ok = await dlg.confirm({ title: `Ganti link ${p.nama}?`, message: 'Link lama tidak bisa dipakai lagi. Kirim link yang baru kepadanya.', confirmLabel: 'Ganti link', danger: true })
    if (!ok) return
    const { error } = await supabase.from('link_petugas').update({ token: crypto.randomUUID() }).eq('petugas_id', p.id)
    if (error) await dlg.alert({ title: 'Gagal mengganti link', message: error.message }); else muat()
  }

  const siap = data && data.bulan === bulan
  const nama = siap ? Object.fromEntries(data.petugas.map((p) => [p.id, p.nama])) : {}
  const belum = siap ? data.petugas.filter((p) => !data.isian[p.id]) : []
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
          {data.hari.length === 0 && <p className="err">Belum ada sesi bulan ini. Jalankan "Muat ibadah rutin" di halaman Jadwal sebelum membagikan link, supaya form tidak kosong.</p>}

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
                  const isi = data.isian[p.id], x = data.tambahan[p.id]
                  const cuti = x?.cuti_mulai && x.cuti_mulai <= data.rentang[1] && x.cuti_sampai >= data.rentang[0]
                  return (
                    <div className={'sedia-orang' + (isi ? ' sudah' : '')} key={p.id}>
                      <Avatar nama={p.nama} size={30} />
                      <div className="who">
                        <strong>{p.nama}</strong>
                        <span className="sedia-status">{isi ? '✓ Sudah isi' : '○ Belum isi'}</span>
                        {cuti && <span className="hint">Cuti {tanggalPendek(x.cuti_mulai)} – {tanggalPendek(x.cuti_sampai)}</span>}
                      </div>
                      <div className="btns">
                        <button className="btn small" onClick={() => salin(p)}>{disalin === p.id ? '✓ Tersalin' : 'Salin link'}</button>
                        {x?.wa && <a className="btn small" href={linkWa(p)} target="_blank" rel="noreferrer" title="Buka WhatsApp dengan pesan berisi link form">WA</a>}
                        <button className="btn small ghost" onClick={() => gantiLink(p)} title="Buat link baru; link lama tidak berlaku">Ganti</button>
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
