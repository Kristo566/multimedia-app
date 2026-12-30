import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { supabase } from '../supabase.js'
import { useAuth } from '../auth.jsx'
import { usePetugas } from '../sesiPetugas.jsx'
import { NAMA_BULAN, bagianTanggal, hitungPeringatan, labelTanggal, namaRutin, posisiUntukRutin, rencanaRutin, ringkasRutin, rentangBulan, menitJam, pad, tampilJam, toISO, urutSesi, halanganHari, statusPada } from '../lib.js'
import Avatar from '../components/Avatar.jsx'
import MenuAksi from '../components/MenuAksi.jsx'
import { useDialog } from '../components/Dialog.jsx'
import SesiEditor from '../components/SesiEditor.jsx'
import HariEditor from '../components/HariEditor.jsx'
import PetugasFilter from '../components/PetugasFilter.jsx'
import ExportPesan from '../components/ExportPesan.jsx'
import Ringkasan from '../components/Ringkasan.jsx'
import { unduhExcel } from '../exportExcel.js'

const menitSama = (a, b) => menitJam(a) === menitJam(b)

// Filter petugas terakhir diingat di perangkat ini. localStorage bisa diblokir browser, jadi dibungkus try.
const KUNCI_FILTER = 'jadwal.petugas'
const filterTersimpan = () => { try { return localStorage.getItem(KUNCI_FILTER) || '' } catch { return '' } }
const simpanFilter = (id) => {
  try { if (id) localStorage.setItem(KUNCI_FILTER, id); else localStorage.removeItem(KUNCI_FILTER) } catch { /* abaikan */ }
}

export default function Jadwal() {
  const { isAdmin, loading: memuatAuth } = useAuth()
  const { sesi, profil } = usePetugas()
  const dlg = useDialog()
  const now = new Date()
  const [ym, setYm] = useState({ y: now.getFullYear(), m: now.getMonth() })
  const [hariList, setHariList] = useState([])
  const [petugas, setPetugas] = useState([])
  const [posisiList, setPosisiList] = useState([])
  const [templates, setTemplates] = useState([])
  // Bulan yang datanya sudah tampil. "Memuat..." hanya muncul saat bulan berganti, bukan saat memuat ulang
  // setelah simpan/hapus, supaya posisi gulir halaman tidak lompat ke atas.
  const [bulanDimuat, setBulanDimuat] = useState(null)
  const [err, setErr] = useState('')
  // Filter petugas disimpan di URL (?petugas=<id>) supaya tetap saat ganti bulan dan bisa dibagikan
  const [params, setParams] = useSearchParams()
  const filterId = params.get('petugas') || ''
  const ubahParam = (id) => setParams((prev) => {
    const n = new URLSearchParams(prev)
    if (id) n.set('petugas', id); else n.delete('petugas')
    return n
  }, { replace: true })
  // Hanya pilihan sendiri yang diingat; membuka tautan orang lain tidak menimpanya
  const setFilterId = (id) => { simpanFilter(id); ubahParam(id) }
  useEffect(() => {
    const id = filterTersimpan()
    if (!sesi && !filterId && id) ubahParam(id)
  }, [filterId]) // eslint-disable-line react-hooks/exhaustive-deps
  const [terbit, setTerbit] = useState(null) // null = belum diketahui
  const [busyTerbit, setBusyTerbit] = useState(false)
  const sudahGulir = useRef(null) // bulan yang sudah digulir ke jadwal terdekat
  const kunciBulan = `${ym.y}-${pad(ym.m + 1)}`
  const hariIni = toISO(now)
  const [disalin, setDisalin] = useState(false)
  const [editSesi, setEditSesi] = useState(null) // { hari, sesi|null }
  const [editHari, setEditHari] = useState(null) // { hari|null }
  const [busyRutin, setBusyRutin] = useState(false)
  // Buka/tutup per hari; hanya menyimpan yang diubah pengguna. Bawaan: hari yang sudah lewat tertutup.
  const [bukaHari, setBukaHari] = useState({})
  const [exportPesan, setExportPesan] = useState(false)
  const [busyExcel, setBusyExcel] = useState(false)
  // Isian form ketersediaan (hanya admin yang bisa membacanya). null = belum tersedia.
  const [sedia, setSedia] = useState(null)

  const muat = useCallback(async () => {
    setErr('')
    const [a, b] = rentangBulan(ym.y, ym.m)
    const [h, p, ps, t, pub] = await Promise.all([
      supabase.from('hari').select('*, sesi(*, penugasan(*))').gte('tanggal', a).lte('tanggal', b).order('tanggal'),
      supabase.from('petugas').select('*').order('nama'),
      supabase.from('posisi').select('*').order('urutan'),
      supabase.from('template_sesi').select('*').order('nama'),
      supabase.from('publikasi').select('bulan').eq('bulan', a.slice(0, 7)),
    ])
    const e = h.error || p.error || ps.error || t.error || pub.error
    if (e) setErr(e.message)
    const hh = (h.data ?? []).map((x) => ({
      ...x,
      sesi: [...x.sesi].sort(urutSesi)
        .map((s) => ({ ...s, penugasan: [...s.penugasan].sort((q1, q2) => q1.urutan - q2.urutan) })),
    }))
    setTerbit(pub.error ? null : pub.data.length > 0)
    setHariList(hh); setPetugas(p.data ?? []); setPosisiList(ps.data ?? []); setTemplates(t.data ?? [])
    // Gagal (mis. migrasi belum dijalankan) tidak boleh mengganggu jadwal
    if (isAdmin) {
      const [k, i] = await Promise.all([
        supabase.from('ketersediaan').select('*').gte('tanggal', a).lte('tanggal', b),
        supabase.from('isian_form').select('petugas_id').eq('bulan', a.slice(0, 7)),
      ])
      setSedia(k.error || i.error ? null : { tidak: k.data, sudah: new Set(i.data.map((x) => x.petugas_id)) })
    } else setSedia(null)
    setBulanDimuat(`${ym.y}-${ym.m}`)
  }, [ym, isAdmin])

  useEffect(() => { muat() }, [muat])

  const nama = useMemo(() => Object.fromEntries(petugas.map((p) => [p.id, p.nama])), [petugas])
  const geser = (d) => setYm(({ y, m }) => { const x = new Date(y, m + d, 1); return { y: x.getFullYear(), m: x.getMonth() } })

  const ringkasan = useMemo(() => {
    let kosong = 0, bentrok = 0
    hariList.forEach((h) => { const w = hitungPeringatan(h); kosong += w.kosong.size; bentrok += w.bentrok.size })
    return { kosong, bentrok }
  }, [hariList])

  // Penugasan yang petugasnya menandai tidak bisa (hanya admin)
  const salahPasang = useMemo(() => {
    if (!isAdmin || !sedia) return 0
    let n = 0
    for (const h of hariList) for (const s of h.sesi) for (const p of s.penugasan)
      if (p.petugas_id && statusPada(sedia.tidak, p.petugas_id, h.tanggal, s.jam) === 'tidak') n++
    return n
  }, [isAdmin, sedia, hariList])

  async function muatRutin() {
    const { rencana, dilewati, jumlahMinggu } = rencanaRutin(ym.y, ym.m, hariList)
    if (rencana.length === 0) {
      await dlg.alert({
        title: 'Tidak ada yang ditambahkan',
        message: `Semua ibadah rutin untuk ${jumlahMinggu} hari Minggu di ${NAMA_BULAN[ym.m]} ${ym.y} sudah ada.`,
      })
      return
    }
    const hariBaru = new Set(rencana.map((r) => r.tanggal).filter((tg) => !hariList.some((h) => h.tanggal === tg))).size
    const ok = await dlg.confirm({
      title: `Muat ibadah rutin ${NAMA_BULAN[ym.m]} ${ym.y}?`,
      message: `Tiap hari Minggu mendapat ${ringkasRutin(templates)} bila belum ada.`,
      items: [
        `${rencana.length} sesi akan ditambahkan di ${jumlahMinggu} hari Minggu (${hariBaru} hari baru dibuat)`,
        `${dilewati} sesi sudah ada (jam sama) dan tidak diubah`,
        'Petugas dibiarkan kosong untuk diisi',
      ],
      confirmLabel: 'Muat sekarang',
    })
    if (!ok) return
    let ditambah = 0
    setBusyRutin(true); setErr('')
    try {
      const tanggalPerlu = [...new Set(rencana.map((r) => r.tanggal))]
      // 1) buat hari yang belum ada (yang sudah ada dibiarkan)
      const { error: e1 } = await supabase.from('hari')
        .upsert(tanggalPerlu.map((tanggal) => ({ tanggal })), { onConflict: 'tanggal', ignoreDuplicates: true })
      if (e1) throw e1
      // 2) ambil data terbaru supaya tidak bergantung pada tampilan yang mungkin usang
      const { data: hariDb, error: e2 } = await supabase.from('hari').select('id, tanggal, sesi(id, jam, urutan)').in('tanggal', tanggalPerlu)
      if (e2) throw e2
      const perTanggal = Object.fromEntries(hariDb.map((h) => [h.tanggal, h]))
      // 3) tambah sesi hanya jika jamnya belum ada pada hari itu
      const sesiBaru = []; const urutanBerikut = {}
      for (const { tanggal, rutin } of rencana) {
        const h = perTanggal[tanggal]
        if (h.sesi.some((s) => menitSama(s.jam, rutin.jam))) continue
        urutanBerikut[h.id] ??= h.sesi.reduce((m, s) => Math.max(m, s.urutan + 1), 0)
        sesiBaru.push({ hari_id: h.id, nama: namaRutin(rutin, templates), jam: rutin.jam, urutan: urutanBerikut[h.id]++, _rutin: rutin })
      }
      if (sesiBaru.length) {
        const { data: sesiDb, error: e3 } = await supabase.from('sesi')
          .insert(sesiBaru.map(({ _rutin, ...row }) => row)).select('id, hari_id, jam')
        if (e3) throw e3
        const peng = []
        for (const row of sesiBaru) {
          const dibuat = sesiDb.find((x) => x.hari_id === row.hari_id && x.jam === row.jam)
          posisiUntukRutin(row._rutin, templates).forEach((p, k) =>
            peng.push({ sesi_id: dibuat.id, posisi: p.posisi, utama: p.utama, petugas_id: null, urutan: k }))
        }
        const { error: e4 } = await supabase.from('penugasan').insert(peng)
        if (e4) throw e4
        ditambah = sesiBaru.length
      }
    } catch (ex) {
      setErr('Gagal memuat ibadah rutin: ' + (ex.message || ex))
    }
    setBusyRutin(false)
    await muat()
    if (ditambah > 0) await dlg.alert({ title: 'Ibadah rutin dimuat', message: `${ditambah} sesi ditambahkan ke ${NAMA_BULAN[ym.m]} ${ym.y}. Silakan isi petugasnya.` })
  }

  async function ubahTerbit() {
    const bulan = `${NAMA_BULAN[ym.m]} ${ym.y}`
    const ok = await dlg.confirm(terbit
      ? { title: `Tarik ${bulan} ke draft?`, message: 'Pengunjung tidak akan bisa melihat jadwal bulan ini sampai diterbitkan lagi.', confirmLabel: 'Tarik ke draft', danger: true }
      : {
          title: `Publikasikan ${bulan}?`,
          message: 'Jadwal bulan ini akan bisa dilihat semua orang. Perubahan setelahnya juga langsung terlihat.',
          items: [ringkasan.kosong && `${ringkasan.kosong} posisi masih kosong`, ringkasan.bentrok && `${ringkasan.bentrok} penugasan bentrok`].filter(Boolean),
          confirmLabel: 'Publikasikan',
        })
    if (!ok) return
    setBusyTerbit(true)
    const { error } = terbit
      ? await supabase.from('publikasi').delete().eq('bulan', kunciBulan)
      : await supabase.from('publikasi').insert({ bulan: kunciBulan })
    // 23505: admin lain sudah menerbitkannya lebih dulu
    if (error && error.code !== '23505') await dlg.alert({ title: 'Gagal mengubah status', message: error.message })
    await muat()
    setBusyTerbit(false)
  }

  async function hapusSesi(s) {
    if (!(await dlg.confirm({ title: 'Hapus sesi?', message: `Sesi ${s.nama} ${s.jam ? tampilJam(s.jam) : ''} beserta penugasannya akan dihapus.`, confirmLabel: 'Hapus', danger: true }))) return
    const { error } = await supabase.from('sesi').delete().eq('id', s.id)
    if (error) await dlg.alert({ title: 'Gagal menghapus', message: error.message }); else muat()
  }
  async function hapusHari(h) {
    if (!(await dlg.confirm({ title: 'Hapus hari?', message: `${labelTanggal(h.tanggal)} beserta semua sesinya akan dihapus.`, confirmLabel: 'Hapus', danger: true }))) return
    const { error } = await supabase.from('hari').delete().eq('id', h.id)
    if (error) await dlg.alert({ title: 'Gagal menghapus', message: error.message }); else muat()
  }

  // Jumlah tugas tiap petugas di bulan ini (untuk label dropdown)
  const tugasPer = useMemo(() => {
    const m = {}
    for (const h of hariList) for (const s of h.sesi) for (const p of s.penugasan)
      if (p.petugas_id) m[p.petugas_id] = (m[p.petugas_id] || 0) + 1
    return m
  }, [hariList])
  const opsiPetugas = useMemo(
    () => petugas.filter((p) => p.aktif || tugasPer[p.id] || p.id === filterId),
    [petugas, tugasPer, filterId])

  const tampil = filterId
    ? hariList.map((h) => ({ ...h, sesi: h.sesi.filter((s) => s.penugasan.some((p) => p.petugas_id === filterId)) }))
        .filter((h) => h.sesi.length)
    : hariList

  // Ringkasan untuk petugas yang difilter
  const ringkasanPetugas = useMemo(() => {
    if (!filterId) return null
    let tugas = 0, utama = 0, bentrok = 0, hari = 0
    for (const h of hariList) {
      const w = hitungPeringatan(h); let ada = false
      for (const s of h.sesi) for (const p of s.penugasan) {
        if (p.petugas_id !== filterId) continue
        tugas++; ada = true
        if (p.utama) utama++
        if (w.bentrok.has(p.id)) bentrok++
      }
      if (ada) hari++
    }
    return { tugas, utama, bentrok, hari }
  }, [hariList, filterId])
  const namaFilter = nama[filterId] ?? (filterId ? '?' : '')

  // Petugas yang login langsung melihat jadwalnya sendiri. Sekali per buka halaman, jadi filter tetap bisa dilepas;
  // tautan ?petugas= milik orang lain tidak ditimpa. Nama petugas unik, jadi cukup dicocokkan lewat nama.
  const diriId = sesi && profil ? petugas.find((p) => p.nama === profil.nama)?.id : undefined
  const sudahDiri = useRef(false)
  useEffect(() => {
    if (!diriId || memuatAuth || sudahDiri.current) return
    sudahDiri.current = true
    if (!isAdmin && !filterId) ubahParam(diriId)
  }, [diriId, memuatAuth]) // eslint-disable-line react-hooks/exhaustive-deps
  // Tampilan petugas lebih ringkas: tanpa tanda posisi utama dan tanpa judul di hari yang tertutup
  const sebagaiPetugas = Boolean(sesi) && !isAdmin

  // Petugas yang diingat sudah dihapus: lupakan supaya jadwal tidak tampak kosong
  useEffect(() => {
    if (filterId && filterId === filterTersimpan() && petugas.length && !nama[filterId]) setFilterId('')
  }, [filterId, petugas, nama]) // eslint-disable-line react-hooks/exhaustive-deps

  // HP: saat membuka bulan berjalan, langsung ke jadwal terdekat. Sekali per bulan, tidak saat memuat ulang.
  useEffect(() => {
    if (bulanDimuat !== `${ym.y}-${ym.m}`) { sudahGulir.current = null; return }
    if (sudahGulir.current === bulanDimuat) return
    sudahGulir.current = bulanDimuat
    if (!hariIni.startsWith(kunciBulan) || !window.matchMedia('(max-width: 640px)').matches) return
    const i = tampil.findIndex((h) => h.tanggal >= hariIni)
    if (i > 0) document.querySelector(`[data-tanggal="${tampil[i].tanggal}"]`)?.scrollIntoView({ block: 'start' })
  }, [bulanDimuat]) // eslint-disable-line react-hooks/exhaustive-deps

  async function salinTautan() {
    try {
      await navigator.clipboard.writeText(window.location.href)
      setDisalin(true); setTimeout(() => setDisalin(false), 1800)
    } catch {
      await dlg.alert({ title: 'Tautan', message: window.location.href })
    }
  }

  async function exportExcel() {
    setBusyExcel(true)
    try {
      await unduhExcel({ hariList, nama, petugas, tahun: ym.y, bulan: ym.m })
    } catch (ex) {
      await dlg.alert({ title: 'Gagal membuat Excel', message: ex.message || String(ex) })
    }
    setBusyExcel(false)
  }

  const totalSesi = hariList.reduce((n, h) => n + h.sesi.length, 0)

  return (
    <div>
      <div className="page-head">
        <div>
          <div className="eyebrow">{sebagaiPetugas && filterId && filterId === diriId
            ? 'Kapan saja kamu bertugas'
            : 'Jadwal bulanan'}</div>
          <div className="month-nav">
            <button className="btn icon" onClick={() => geser(-1)} aria-label="Bulan sebelumnya">‹</button>
            <h1>{NAMA_BULAN[ym.m]} <span>{ym.y}</span></h1>
            <button className="btn icon" onClick={() => geser(1)} aria-label="Bulan berikutnya">›</button>
          </div>
        </div>
        <div className="head-right">
          <PetugasFilter opsi={opsiPetugas} tugas={tugasPer} value={filterId} onChange={setFilterId} />
          {isAdmin && <button className="btn" onClick={muatRutin} disabled={busyRutin} title={`Tambahkan ${ringkasRutin(templates)} untuk setiap hari Minggu. Yang sudah ada tidak diubah.`}>{busyRutin ? 'Memuat...' : '↻ Muat ibadah rutin'}</button>}
          {isAdmin && <button className="btn primary" onClick={() => setEditHari({ hari: null })}>+ Tambah hari</button>}
        </div>
      </div>

      {filterId && (
        <div className="filter-bar">
          <Avatar nama={namaFilter} size={30} />
          <div className="who">
            <span>Jadwal petugas</span>
            <strong>{namaFilter}</strong>
          </div>
          <div className="btns">
            {isAdmin && <button className="btn small ghost" onClick={salinTautan} title="Salin tautan jadwal ini untuk dibagikan ke petugas">{disalin ? '✓ Tersalin' : 'Salin tautan'}</button>}
            <button className="btn small" onClick={() => setFilterId('')} aria-label="Hapus filter" title="Hapus filter">✕<span className="hide-sm"> Hapus filter</span></button>
          </div>
        </div>
      )}

      {ringkasanPetugas ? (
        <Ringkasan items={[
          { n: ringkasanPetugas.tugas, label: 'tugas bulan ini' },
          { n: ringkasanPetugas.hari, label: 'hari bertugas' },
          ...(sebagaiPetugas ? [] : [{ n: ringkasanPetugas.utama, label: 'posisi utama ★' }]),
          { n: ringkasanPetugas.bentrok, label: 'bentrok', tone: ringkasanPetugas.bentrok ? 'bad' : 'ok' },
        ]} />
      ) : (
        <Ringkasan items={[
          { n: hariList.length, label: 'hari ibadah' },
          { n: totalSesi, label: 'sesi' },
          { n: ringkasan.kosong, label: 'posisi kosong', tone: ringkasan.kosong ? 'warn' : 'ok' },
          { n: ringkasan.bentrok, label: 'bentrok', tone: ringkasan.bentrok ? 'bad' : 'ok' },
          ...(salahPasang ? [{ n: salahPasang, label: 'ditugaskan tapi tidak bisa', tone: 'bad' }] : []),
        ]} />
      )}

      {isAdmin && terbit !== null && bulanDimuat === `${ym.y}-${ym.m}` && (
        <div className="terbit-bar">
          <span className={'badge ' + (terbit ? 'terbit' : 'draft')}>{terbit ? 'Terbit' : 'Draft'}</span>
          <span className="ket">{terbit ? 'Bisa dilihat semua orang.' : 'Hanya terlihat oleh admin.'}</span>
          <button className={'btn small' + (terbit ? '' : ' primary')} onClick={ubahTerbit} disabled={busyTerbit || (!terbit && totalSesi === 0)}>
            {terbit ? 'Tarik ke draft' : 'Publikasikan'}
          </button>
        </div>
      )}

      {/* Status form cukup sekali per bulan; bulan yang sudah lewat tidak perlu */}
      {isAdmin && sedia && bulanDimuat === `${ym.y}-${ym.m}` && kunciBulan >= hariIni.slice(0, 7) && totalSesi > 0 && (() => {
        const aktif = petugas.filter((p) => p.aktif)
        const sudah = aktif.filter((p) => sedia.sudah.has(p.id)).length
        return (
          <div className="sedia-bar">
            <span><b>Form ketersediaan</b> {sudah} dari {aktif.length} petugas sudah isi</span>
            <Link className="btn small" to={`/ketersediaan?bulan=${kunciBulan}`}>Lihat rekap</Link>
          </div>
        )
      })()}

      {err && <p className="err">{err}</p>}
      {bulanDimuat !== `${ym.y}-${ym.m}` ? <p className="muted">Memuat...</p> : tampil.length === 0 ? (
        <div className="card empty">{filterId ? `${namaFilter} tidak bertugas di ${NAMA_BULAN[ym.m]} ${ym.y}.` : isAdmin ? 'Belum ada jadwal bulan ini.' : 'Belum ada jadwal yang diterbitkan untuk bulan ini.'}{isAdmin && !filterId && <div className="empty-cta"><button className="btn primary" onClick={muatRutin} disabled={busyRutin}>↻ Muat ibadah rutin</button></div>}</div>
      ) : (
        <div className="hari-list">
          {tampil.map((h) => {
            const w = hitungPeringatan(h)
            const t = bagianTanggal(h.tanggal)
            const kelas = h.judul ? 'khusus' : t.idx === 0 ? 'minggu' : ''
            const lewat = h.tanggal < hariIni
            const buka = bukaHari[h.id] ?? !lewat
            const aturBuka = (v) => setBukaHari((m) => ({ ...m, [h.id]: v }))
            // Tertutup: cukup satu baris; tombol admin & detail muncul setelah dibuka
            if (!buka) return (
              <button type="button" className={'day-ringkas ' + kelas + (lewat ? ' lewat' : '')} key={h.id} data-tanggal={h.tanggal}
                onClick={() => aturBuka(true)} aria-expanded={false}>
                <span className="panah" aria-hidden="true">›</span>
                <span className="tgl">{t.dow}, {t.hari} {t.bln}</span>
                {!sebagaiPetugas && <span className="judul-ringkas">{h.judul}</span>}
              </button>
            )
            return (
              <section className={'day ' + kelas + (lewat ? ' lewat' : '')} key={h.id} data-tanggal={h.tanggal}>
                <div className="day-date">
                  {/* Layar sempit: seluruh bar tanggal bisa diketuk untuk menutup */}
                  <button type="button" className="date-toggle only-sm" onClick={() => aturBuka(false)} aria-expanded
                    aria-label={`Tutup jadwal ${labelTanggal(h.tanggal)}`}>
                    <span className="panah" aria-hidden="true">›</span>
                  </button>
                  <span className="dow">{t.dow}</span>
                  <span className="dnum">{t.hari}</span>
                  <span className="mon">{t.bln}</span>
                  {h.tanggal === hariIni && <span className="hari-ini">Hari ini</span>}
                </div>
                <div className="day-body">
                  <div className="day-head">
                    <div className="day-title">
                      <button type="button" className="day-toggle" onClick={() => aturBuka(false)} aria-expanded
                        aria-label={`Tutup jadwal ${labelTanggal(h.tanggal)}`}>
                        <span className="panah" aria-hidden="true">›</span>
                      </button>
                      {h.judul && <span className="judul">{h.judul}</span>}
                      <h3>{labelTanggal(h.tanggal)}</h3>
                    </div>
                    {isAdmin && (
                      <div className="btns hide-sm">
                        {!h.catatan && <button className="btn small ghost" onClick={() => setEditHari({ hari: h, fokus: 'catatan' })}>+ Catatan</button>}
                        <button className="btn small" onClick={() => { aturBuka(true); setEditSesi({ hari: h, sesi: null }) }}>+ Sesi</button>
                        <button className="btn small" onClick={() => setEditHari({ hari: h })}>Edit</button>
                        <button className="btn small danger" onClick={() => hapusHari(h)}>Hapus</button>
                      </div>
                    )}
                    {isAdmin && (
                      <div className="day-actions only-sm">
                        <button className="btn small" onClick={() => setEditSesi({ hari: h, sesi: null })}>+ Sesi</button>
                        <MenuAksi judul={labelTanggal(h.tanggal)} items={[
                          { label: h.catatan ? 'Ubah catatan' : 'Tambah catatan', onClick: () => setEditHari({ hari: h, fokus: 'catatan' }) },
                          { label: 'Edit hari', onClick: () => setEditHari({ hari: h }) },
                          { label: 'Hapus hari', danger: true, onClick: () => hapusHari(h) },
                        ]} />
                      </div>
                    )}
                  </div>
                  {isAdmin && h.catatan && (
                    <div className="catatan">
                      <span>Catatan</span>
                      <p>{h.catatan}</p>
                    </div>
                  )}
                  {isAdmin && sedia && (() => {
                    const daftar = halanganHari(sedia.tidak, h.tanggal).filter((x) => nama[x.petugas_id])
                    if (!daftar.length) return null
                    return (
                      <div className="sedia-info">
                        <span>Tidak bisa / ragu</span>
                        {daftar.map((x) => <b className={'tag halangan ' + x.status} key={x.petugas_id + x.status}>{x.status === 'ragu' ? '? ' : '✕ '}{nama[x.petugas_id]}{x.jam.length ? ` · ${x.jam.join(', ')}` : ''}</b>)}
                      </div>
                    )
                  })()}
                  <ol className="timeline">
                    {h.sesi.map((s) => (
                      <li className="tl-item" key={s.id}>
                        <div className="tl-time">{s.jam ? tampilJam(s.jam) : '—'}</div>
                        <div className="tl-rail" aria-hidden="true" />
                        <div className={'sesi' + (editSesi?.sesi?.id === s.id ? ' editing' : '')}>
                          <div className="sesi-head">
                            {s.jam && <span className="jam sesi-jam">{tampilJam(s.jam)}</span>}
                            <strong>{s.nama}</strong>
                            {isAdmin && (
                              <span className="btns hide-sm">
                                <button className="btn small ghost" onClick={() => setEditSesi({ hari: h, sesi: s })}>Edit</button>
                                <button className="btn small ghost danger" onClick={() => hapusSesi(s)}>Hapus</button>
                              </span>
                            )}
                            {isAdmin && (
                              <span className="sesi-aksi only-sm">
                                <MenuAksi judul={[s.nama, s.jam && tampilJam(s.jam)].filter(Boolean).join(' · ')} items={[
                                  { label: 'Edit sesi', onClick: () => setEditSesi({ hari: h, sesi: s }) },
                                  { label: 'Hapus sesi', danger: true, onClick: () => hapusSesi(s) },
                                ]} />
                              </span>
                            )}
                          </div>
                          <ul className="plist">
                            {s.penugasan.map((p) => {
                              const kosong = w.kosong.has(p.id), bentrok = w.bentrok.has(p.id)
                              const hit = filterId && p.petugas_id === filterId
                              const absen = isAdmin && sedia && p.petugas_id && statusPada(sedia.tidak, p.petugas_id, h.tanggal, s.jam)
                              return (
                                <li key={p.id} className={(hit ? 'hit ' : '') + (bentrok ? 'bentrok' : '')}>
                                  <span className="plabel">{p.posisi}{p.utama && !sebagaiPetugas && <i className="star" title="Posisi utama / penanggung jawab">★</i>}</span>
                                  <span className="pname">
                                    {p.petugas_id ? (<><Avatar nama={nama[p.petugas_id] ?? '?'} /><span>{nama[p.petugas_id] ?? '?'}</span></>) : <span className="empty">Belum terisi</span>}
                                    {bentrok && <span className="warn-ico" title="Petugas ini juga bertugas di sesi lain pada jam yang sama">⚠</span>}
                                    {absen && <span className={'absen ' + absen} title={absen === 'ragu' ? 'Petugas menandai ragu pada jam ini' : 'Petugas menandai tidak bisa pada jam ini'}>{absen === 'ragu' ? 'ragu' : 'tidak bisa'}</span>}
                                  </span>
                                </li>
                              )
                            })}
                          </ul>
                        </div>
                      </li>
                    ))}
                    {h.sesi.length === 0 && <p className="muted">Belum ada sesi.</p>}
                  </ol>
                </div>
              </section>
            )
          })}
        </div>
      )}

      {editSesi && (
        <SesiEditor key={editSesi.sesi?.id ?? 'baru-' + editSesi.hari.id} {...editSesi} hariList={hariList} templates={templates} posisiList={posisiList} petugas={petugas} halangan={sedia?.tidak}
          onClose={() => setEditSesi(null)} onSaved={() => { setEditSesi(null); muat() }} />
      )}
      {isAdmin && bulanDimuat === `${ym.y}-${ym.m}` && totalSesi > 0 && (
        <div className="page-foot">
          <button className="btn" onClick={() => setExportPesan(true)} title="Buat draf pesan jadwal bulan ini untuk dibroadcast (mis. WhatsApp)">✉ Export ke pesan</button>
          <button className="btn" onClick={exportExcel} disabled={busyExcel} title="Unduh file Excel jadwal bulan ini beserta catatan hari dan catatan petugas">{busyExcel ? 'Menyiapkan...' : '⬇ Export lengkap (Excel)'}</button>
        </div>
      )}

      {exportPesan && (
        <ExportPesan hariList={hariList} nama={nama} tahun={ym.y} bulan={ym.m} onClose={() => setExportPesan(false)} />
      )}
      {editHari && (
        <HariEditor hari={editHari.hari} fokus={editHari.fokus} defaultTanggal={toISO(new Date(ym.y, ym.m, 1))}
          onClose={() => setEditHari(null)} onSaved={() => { setEditHari(null); muat() }} />
      )}
    </div>
  )
}
