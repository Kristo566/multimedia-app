import { useEffect, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { supabase } from '../supabase.js'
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

// Form ketersediaan yang dibuka petugas lewat link pribadi, tanpa login.
export default function IsiForm() {
  const { token } = useParams()
  const [params] = useSearchParams()
  const nanti = bulanBerikut()
  const bulan = params.get('bulan') || kunciBulan(nanti.y, nanti.m)
  const [data, setData] = useState(undefined) // undefined = memuat, null = tidak bisa dibuka
  const [pilih, setPilih] = useState(() => new Map()) // kunci -> 'ragu' | 'tidak'; tidak ada = bisa
  const [catatan, setCatatan] = useState('')
  const [status, setStatus] = useState('') // '' | 'simpan' | 'ok'
  const [err, setErr] = useState('')

  useEffect(() => {
    (async () => {
      const { data: d, error } = await supabase.rpc('form_baca', { p_token: token, p_bulan: bulan })
      if (error || !d) { setData(null); return }
      const awal = new Map()
      for (const t of d.tidak_bisa) {
        const st = t.status === 'ragu' ? 'ragu' : 'tidak'
        if (t.jam !== '') { awal.set(kunci(t.tanggal, kunciJam(t.jam)), st); continue }
        const h = d.hari.find((x) => x.tanggal === t.tanggal)
        jamSehari(h?.sesi).forEach((j) => awal.set(kunci(t.tanggal, j), st))
      }
      setPilih(awal); setCatatan(d.catatan ?? ''); setData(d)
    })()
  }, [token, bulan])

  function ubah(k, nilai) {
    setStatus('')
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
  // Minggu yang di-off penuh tidak ikut menentukan pilihan KM
  const slotAktif = offSebulan ? semua : minggu.filter((w) => !w.off).flatMap((w) => w.slot)
  const jamKm = [...new Set(semua.filter(slotKm).map((s) => s.jam))].sort((a, b) => menitJam(a) - menitJam(b))
  const kmBisa = jamKm.filter((j) => !slotAktif.filter((s) => slotKm(s) && s.jam === j).every(off))
  const kmDipilih = kmBisa.length < jamKm.length ? kmBisa : [] // kosong = tidak dibatasi

  function aturBanyak(slot, nilai) {
    setStatus('')
    setPilih((lama) => {
      const n = new Map(lama)
      for (const s of slot) { const v = nilai(s); if (v === 'bisa') n.delete(s.k); else if (v) n.set(s.k, v) }
      return n
    })
  }
  const offBulan = () => aturBanyak(semua, () => (offSebulan ? 'bisa' : 'tidak'))
  // Saat minggu diaktifkan lagi, batasan KM yang sedang dipilih tetap berlaku
  const offMinggu = (w) => aturBanyak(w.slot, (s) => (!w.off || (kmDipilih.length && slotKm(s) && !kmDipilih.includes(s.jam)) ? 'tidak' : 'bisa'))
  function hanyaKm(jam) {
    const baru = kmDipilih.includes(jam) ? kmDipilih.filter((j) => j !== jam) : [...kmDipilih, jam]
    aturBanyak(slotAktif.filter(slotKm), (s) => {
      if (baru.length && !baru.includes(s.jam)) return 'tidak'
      return pilih.get(s.k) === 'ragu' ? null : 'bisa' // Ragu yang sudah dipilih tidak ditimpa
    })
  }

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
    const { error } = await supabase.rpc('form_simpan', { p_token: token, p_bulan: bulan, p_tidak_bisa: isi, p_catatan: catatan })
    if (error) { setErr(`Gagal menyimpan. Coba lagi, atau hubungi pengurus. (${error.message})`); setStatus('') } else setStatus('ok')
  }

  if (data === undefined) return <p className="muted">Memuat...</p>
  if (data === null) {
    return <div className="card empty">Link ini tidak bisa dibuka. Minta link terbaru kepada pengurus, atau cek koneksi lalu muat ulang.</div>
  }

  const [y, m] = bulan.split('-').map(Number)
  return (
    <form className="isi" onSubmit={simpan}>
      <div className="eyebrow">Ketersediaan {NAMA_BULAN[m - 1]} {y}</div>
      <h1 className="h1">Halo, {data.nama}</h1>
      <p className="muted">Pilih <b>Tidak</b> kalau tidak bisa melayani, atau <b>Ragu</b> kalau belum pasti. Selain itu dianggap bisa.
        {data.diisi_pada && ' Kamu sudah pernah mengisi; perubahan akan menggantikan isian lama.'}</p>

      {data.hari.length === 0 ? <div className="card empty">Jadwal bulan ini belum disiapkan pengurus.</div> : (
        <>
          <section className="card isi-cepat" aria-label="Pilihan cepat">
            <h3>Pilihan cepat</h3>
            <div>
              <span className="hint">Libur sebulan</span>
              <div className="isi-chip">
                <button type="button" className={offSebulan ? 'off' : ''} aria-pressed={offSebulan} onClick={offBulan}>✕ Off satu bulan</button>
              </div>
            </div>
            <div>
              <span className="hint">Off per minggu, Senin–Minggu (boleh lebih dari satu)</span>
              <div className="isi-chip">
                {minggu.map((w) => (
                  <button type="button" key={w.label} className={w.off ? 'off' : ''} aria-pressed={w.off} onClick={() => offMinggu(w)}>{w.label}</button>
                ))}
              </div>
            </div>
            {jamKm.length > 1 && (
              <div>
                <span className="hint">Hanya bisa KM (boleh lebih dari satu)</span>
                <div className="isi-chip">
                  {jamKm.map((j, i) => (
                    <button type="button" key={j} className={kmDipilih.includes(j) ? 'on' : ''} aria-pressed={kmDipilih.includes(j)} onClick={() => hanyaKm(j)}>KM {i + 1} · {j}</button>
                  ))}
                </div>
                <span className="hint">Hanya mengubah kebaktian Minggu; kegiatan lain tetap seperti pilihanmu.</span>
              </div>
            )}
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
            <textarea rows={3} maxLength={500} value={catatan} onChange={(e) => { setCatatan(e.target.value); setStatus('') }} />
          </label>
          {err && <p className="err">{err}</p>}
          {status === 'ok' && <p className="isi-ok">✓ Tersimpan. Bisa diubah lagi lewat link yang sama.</p>}
          <button className="btn primary isi-kirim" disabled={status === 'simpan'}>{status === 'simpan' ? 'Menyimpan...' : 'Simpan'}</button>
        </>
      )}
    </form>
  )
}
