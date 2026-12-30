import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { supabase } from '../supabase.js'
import { usePetugas } from '../sesiPetugas.jsx'
import { useDialog } from '../components/Dialog.jsx'
import { NAMA_BULAN, bulanBerikut, jamSehari, menitJam, kunciBulan, kunciJam, labelTanggal, parseTanggal, toISO } from '../lib.js'

const kunci = (tanggal, jam) => `${tanggal}|${jam}`
const PILIHAN = [['bisa', '✓ Bisa'], ['ragu', '? Ragu'], ['tidak', '✕ Tidak']]

// Kelompokkan hari per minggu (Senin–Minggu), untuk pilihan cepat
function perMinggu(hari) {
  const peta = new Map()
  for (const h of hari) {
    const d = parseTanggal(h.tanggal)
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
    const senin = toISO(d)
    if (!peta.has(senin)) peta.set(senin, [])
    peta.get(senin).push(h)
  }
  return [...peta]
}

// Rentang 7 hari penuh, mis. "4–10 Jan" atau "28 Des – 3 Jan"
function labelMinggu(senin) {
  const a = parseTanggal(senin), b = parseTanggal(senin)
  b.setDate(b.getDate() + 6)
  const bln = (d) => NAMA_BULAN[d.getMonth()].slice(0, 3)
  return a.getMonth() === b.getMonth() ? `${a.getDate()}–${b.getDate()} ${bln(b)}` : `${a.getDate()} ${bln(a)} – ${b.getDate()} ${bln(b)}`
}
const slotHari = (hari) => hari.flatMap((h) => jamSehari(h.sesi).map((jam) => ({ k: kunci(h.tanggal, jam), tanggal: h.tanggal, jam, sesi: h.sesi })))
// Slot kebaktian Minggu: sesi bernama "KM ..." di hari Minggu
const slotKm = (s) => parseTanggal(s.tanggal).getDay() === 0 && s.sesi.some((x) => kunciJam(x.jam) === s.jam && /^KM\b/i.test(x.nama))

// Form ketersediaan milik petugas yang sedang masuk.
export default function IsiForm() {
  const { sesi, masuk } = usePetugas()
  const dlg = useDialog()
  const [params, setParams] = useSearchParams()
  const [awalBulan, setAwalBulan] = useState(null) // bulan bawaan bila link tanpa ?bulan=
  const minta = params.get('bulan')
  const bulan = /^\d{4}-(0[1-9]|1[0-2])$/.test(minta ?? '') ? minta : awalBulan
  const [kotor, setKotor] = useState(false) // ada pilihan yang belum disimpan
  const [data, setData] = useState(undefined) // undefined = memuat, null = tidak bisa dibuka
  const [pilih, setPilih] = useState(() => new Map()) // kunci -> 'ragu' | 'tidak'; tidak ada = bisa
  const [catatan, setCatatan] = useState('')
  const [status, setStatus] = useState('') // '' | 'simpan' | 'ok'
  const [err, setErr] = useState('')

  useEffect(() => {
    const kini = new Date(), nanti = bulanBerikut()
    supabase.from('form_buka').select('bulan').gte('bulan', kunciBulan(kini.getFullYear(), kini.getMonth())).order('bulan').limit(1)
      .then(({ data: d }) => setAwalBulan(d?.[0]?.bulan ?? kunciBulan(nanti.y, nanti.m)))
  }, [])

  useEffect(() => {
    if (!bulan) return
    setData(undefined); setStatus(''); setErr(''); setKotor(false)
    let batal = false // bulan digeser cepat: jawaban lama diabaikan
    ;(async () => {
      const { data: d, error } = await supabase.rpc('form_baca', { p_sesi: sesi, p_bulan: bulan })
      if (batal) return
      if (error) { setData(null); return }
      if (!d) { masuk(null); return } // sesi habis
      if (!d.buka) { setData(d); return }
      const awal = new Map()
      for (const t of d.tidak_bisa) {
        const st = t.status === 'ragu' ? 'ragu' : 'tidak'
        if (t.jam !== '') { awal.set(kunci(t.tanggal, kunciJam(t.jam)), st); continue }
        const h = d.hari.find((x) => x.tanggal === t.tanggal)
        jamSehari(h?.sesi).forEach((j) => awal.set(kunci(t.tanggal, j), st))
      }
      setPilih(awal); setCatatan(d.catatan ?? ''); setData(d)
    })()
    return () => { batal = true }
  }, [sesi, bulan, masuk])

  async function geser(n) {
    if (kotor && !(await dlg.confirm({ title: 'Pindah bulan?', message: 'Pilihan yang belum disimpan akan hilang.', confirmLabel: 'Pindah', danger: true }))) return
    const [y, m] = bulan.split('-').map(Number)
    const d = new Date(y, m - 1 + n, 1)
    setParams({ bulan: kunciBulan(d.getFullYear(), d.getMonth()) }, { replace: true })
  }

  function ubah(k, nilai) {
    setStatus(''); setKotor(true)
    setPilih((s) => { const n = new Map(s); if (nilai === 'bisa') n.delete(k); else n.set(k, nilai); return n })
  }

  // ---- Pilihan cepat ----
  const semua = slotHari(data?.hari ?? [])
  const off = (s) => pilih.get(s.k) === 'tidak'
  const minggu = perMinggu(data?.hari ?? []).map(([senin, hari]) => {
    const slot = slotHari(hari)
    return { slot, label: labelMinggu(senin), off: slot.length > 0 && slot.every(off) }
  })
  const offSebulan = semua.length > 0 && semua.every(off)
  // Minggu yang di-off penuh tidak ikut menentukan pilihan KM, kecuali tidak ada minggu lain
  const slotMingguAktif = minggu.filter((w) => !w.off).flatMap((w) => w.slot)
  const slotAktif = slotMingguAktif.some(slotKm) ? slotMingguAktif : semua
  const jamKm = [...new Set(semua.filter(slotKm).map((s) => s.jam))].sort((a, b) => menitJam(a) - menitJam(b))
  const kmTidak = jamKm.filter((j) => slotAktif.filter((s) => slotKm(s) && s.jam === j).every(off))

  function aturBanyak(slot, nilai) {
    setStatus(''); setKotor(true)
    setPilih((lama) => {
      const n = new Map(lama)
      for (const s of slot) { const v = nilai(s); if (v === 'bisa') n.delete(s.k); else if (v) n.set(s.k, v) }
      return n
    })
  }
  // Menyalakan menimpa semua pilihan, jadi ditanya dulu; mematikan langsung saja
  async function offBulan() {
    if (!offSebulan && !(await dlg.confirm({
      title: 'Libur sebulan penuh?',
      message: `Semua jadwal ${NAMA_BULAN[Number(bulan.slice(5)) - 1]} ${bulan.slice(0, 4)} ditandai Tidak, menggantikan pilihanmu sebelumnya.`,
      confirmLabel: 'Ya, libur', danger: true,
    }))) return
    aturBanyak(semua, () => (offSebulan ? 'bisa' : 'tidak'))
  }
  // Saat minggu diaktifkan lagi, KM yang ditandai tidak bisa tetap berlaku
  const offMinggu = (w) => aturBanyak(w.slot, (s) => (!w.off || (slotKm(s) && kmTidak.includes(s.jam)) ? 'tidak' : 'bisa'))
  // Hanya mengubah KM yang dipilih; jam lain dibiarkan
  const tidakKm = (jam) => aturBanyak(slotAktif.filter((s) => slotKm(s) && s.jam === jam), () => (kmTidak.includes(jam) ? 'bisa' : 'tidak'))

  const nTidak = semua.filter(off).length
  const nRagu = semua.filter((s) => pilih.get(s.k) === 'ragu').length
  const tersimpan = status === 'ok' || Boolean(data?.diisi_pada)

  async function simpan(e) {
    e.preventDefault()
    setStatus('simpan'); setErr('')
    const isi = []
    for (const h of data.hari) {
      const semua = jamSehari(h.sesi)
      const nilai = semua.map((j) => pilih.get(kunci(h.tanggal, j)))
      // Semua jam sama = seharian, supaya sesi yang ditambahkan belakangan ikut terhitung
      if (nilai[0] && nilai.every((v) => v === nilai[0])) isi.push({ tanggal: h.tanggal, jam: '', status: nilai[0] })
      else semua.forEach((jam, i) => { if (nilai[i]) isi.push({ tanggal: h.tanggal, jam, status: nilai[i] }) })
    }
    const { error } = await supabase.rpc('form_simpan', { p_sesi: sesi, p_bulan: bulan, p_tidak_bisa: isi, p_catatan: catatan })
    if (error?.message.includes('sesi berakhir')) masuk(null)
    else if (error?.message.includes('form belum dibuka')) setData({ buka: false })
    else if (error) { setErr(`Gagal menyimpan. Coba lagi, atau hubungi pengurus. (${error.message})`); setStatus('') } else { setStatus('ok'); setKotor(false) }
  }

  if (!bulan) return <p className="muted">Memuat...</p>
  const [y, m] = bulan.split('-').map(Number)
  const kepala = (
    <div>
      <div className="month-nav">
        <button type="button" className="btn icon" onClick={() => geser(-1)} aria-label="Bulan sebelumnya">‹</button>
        <h2>{NAMA_BULAN[m - 1]} <span>{y}</span></h2>
        <button type="button" className="btn icon" onClick={() => geser(1)} aria-label="Bulan berikutnya">›</button>
      </div>
    </div>
  )
  if (!data?.buka) {
    return (
      <div className="isi">
        {kepala}
        {data === undefined ? <p className="muted">Memuat...</p> : (
          <div className="card empty">
            {data === null ? 'Form bulan ini gagal dimuat. Cek koneksi, lalu muat ulang.'
              : `Form ${NAMA_BULAN[m - 1]} ${y} sedang tidak dibuka. Tunggu info dari pengurus.`}
          </div>
        )}
      </div>
    )
  }

  return (
    <form className="isi" onSubmit={simpan}>
      {kepala}
      <p className="muted">Tandai yang <b>Tidak</b> bisa atau masih <b>Ragu</b>. Sisanya dianggap bisa.</p>

      {/* Ringkasan isian + Simpan di atas; tombol kedua ada di bawah */}
      {data.hari.length > 0 && (
        <div className="isi-atas">
          <div>
            <strong>{nTidak || nRagu ? [nTidak && `${nTidak} tidak`, nRagu && `${nRagu} ragu`].filter(Boolean).join(' · ') : 'Semua bisa'}</strong>
            <span className={kotor ? 'belum' : tersimpan ? 'sudah' : ''}>{kotor ? '● Belum disimpan' : tersimpan ? '✓ Tersimpan' : 'Belum pernah disimpan'}</span>
          </div>
          <button className="btn primary" disabled={status === 'simpan'}>{status === 'simpan' ? 'Menyimpan...' : 'Simpan'}</button>
          {err && <p className="err">{err}</p>}
        </div>
      )}

      {data.hari.length === 0 ? <div className="card empty">Jadwal bulan ini belum disiapkan pengurus.</div> : (
        <>
          <section className="card isi-cepat" aria-label="Pilihan cepat">
            <h3>Pilihan cepat</h3>
            <div>
              <span className="hint">Libur per minggu (Senin–Minggu)</span>
              <div className="isi-chip rata">
                {minggu.map((w) => (
                  <button type="button" key={w.label} className={w.off ? 'off' : ''} aria-pressed={w.off} onClick={() => offMinggu(w)}>{w.label}</button>
                ))}
              </div>
            </div>
            {jamKm.length > 1 && (
              <div>
                <span className="hint">Tidak bisa di KM</span>
                <div className="isi-chip rata">
                  {jamKm.map((j, i) => (
                    <button type="button" key={j} className={kmTidak.includes(j) ? 'off' : ''} aria-pressed={kmTidak.includes(j)} onClick={() => tidakKm(j)}>KM {i + 1} · {j}</button>
                  ))}
                </div>
                <span className="hint">Kegiatan di luar kebaktian Minggu tidak berubah.</span>
              </div>
            )}
            <label className="isi-toggle">
              Libur sebulan penuh
              <span className="switch"><input type="checkbox" role="switch" checked={offSebulan} onChange={offBulan} /><span className="track" /></span>
            </label>
          </section>
          {data.hari.map((h) => (
            <section className="card isi-hari" key={h.tanggal}>
              <h3>{labelTanggal(h.tanggal)}</h3>
              {h.judul && <span className="hint">{h.judul}</span>}
              <div className="isi-jam">
                {jamSehari(h.sesi).map((j) => {
                  const k = kunci(h.tanggal, j), nilai = pilih.get(k) ?? 'bisa'
                  const nama = [...new Set(h.sesi.filter((s) => kunciJam(s.jam) === j).map((s) => s.nama))].join(', ')
                  return (
                    <div className={'isi-slot ' + nilai} key={k} role="group" aria-label={`${j || 'Seharian'} ${nama}`}>
                      <div className="isi-judul"><b>{j || 'Seharian'}</b><span>{nama}</span></div>
                      <div className="isi-opsi">
                        {PILIHAN.map(([v, label]) => (
                          <button type="button" key={v} className={v + (nilai === v ? ' on' : '')} aria-pressed={nilai === v} onClick={() => ubah(k, v)}>{label}</button>
                        ))}
                      </div>
                    </div>
                  )
                })}
              </div>
            </section>
          ))}
          <label className="isi-catatan">Catatan untuk pengurus (opsional)
            <textarea rows={3} maxLength={500} value={catatan} onChange={(e) => { setCatatan(e.target.value); setStatus(''); setKotor(true) }} />
          </label>
          {/* Pesan lengkap dan tombol simpan di akhir form */}
          <div className="isi-bawah">
            {err && <p className="err" role="alert">{err}</p>}
            {status === 'ok' && <p className="isi-ok" role="status">✓ Tersimpan. Masih bisa diubah selama form dibuka.</p>}
            <button className="btn primary isi-kirim" disabled={status === 'simpan'}>{status === 'simpan' ? 'Menyimpan...' : 'Simpan ketersediaan'}</button>
          </div>
        </>
      )}
    </form>
  )
}
