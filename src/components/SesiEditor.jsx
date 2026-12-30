import { useMemo, useState } from 'react'
import { supabase } from '../supabase.js'
import { BIDANG, NAMA_BULAN, daftarJam, menitJam, parseTanggal, statusPada } from '../lib.js'
import Drawer from './Drawer.jsx'
import Avatar from './Avatar.jsx'
import PosisiEditor from './PosisiEditor.jsx'
import Select from './Select.jsx'
import { useDialog } from './Dialog.jsx'

// sesi: sesi yang diedit (null = baru). hari: hari induk. hariList: seluruh hari di bulan yang sedang dibuka.
// halangan: isian form ketersediaan bulan itu (lihat statusPada di lib.js).
export default function SesiEditor({ hari, sesi, hariList, templates, posisiList, petugas, halangan, onClose, onSaved }) {
  const dlg = useDialog()
  const [tplId, setTplId] = useState('')
  const [nama, setNama] = useState(sesi?.nama ?? '')
  const [jam, setJam] = useState(sesi?.jam ?? '')
  const [rows, setRows] = useState(
    sesi ? sesi.penugasan.map((p) => ({ posisi: p.posisi, utama: p.utama, petugas_id: p.petugas_id })) : []
  )
  const [tampilSemua, setTampilSemua] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [cari, setCari] = useState('')
  const [bidang, setBidang] = useState('')
  const [urut, setUrut] = useState('asc')

  const jamTemplate = useMemo(() => daftarJam(templates.find((x) => x.id === tplId)?.jam), [templates, tplId])

  const tgl = parseTanggal(hari.tanggal)
  const bulanLabel = `${NAMA_BULAN[tgl.getMonth()]} ${tgl.getFullYear()}`

  // Jumlah tugas per petugas di bulan ini, TANPA sesi yang sedang diedit (supaya tidak terhitung dua kali)
  const bebanDasar = useMemo(() => {
    const m = {}
    for (const h of hariList ?? [hari])
      for (const s of h.sesi) {
        if (sesi && s.id === sesi.id) continue
        for (const p of s.penugasan) if (p.petugas_id) m[p.petugas_id] = (m[p.petugas_id] || 0) + 1
      }
    return m
  }, [hariList, hari, sesi])

  // + isi form saat ini (termasuk yang belum disimpan)
  const beban = useMemo(() => {
    const m = { ...bebanDasar }
    for (const r of rows) if (r.petugas_id) m[r.petugas_id] = (m[r.petugas_id] || 0) + 1
    return m
  }, [bebanDasar, rows])

  const diSesiIni = useMemo(() => new Set(rows.map((r) => r.petugas_id).filter(Boolean)), [rows])

  // Petugas yang sudah bertugas di sesi lain pada hari yang sama dengan jam yang sama
  const bentrokIds = useMemo(() => {
    const set = new Set(); const mj = menitJam(jam)
    if (mj === 99999) return set
    for (const s of hari.sesi)
      if (!(sesi && s.id === sesi.id) && menitJam(s.jam) === mj)
        for (const p of s.penugasan) if (p.petugas_id) set.add(p.petugas_id)
    return set
  }, [hari, sesi, jam])

  // Petugas yang menandai tidak bisa / ragu pada tanggal & jam sesi ini: { id: 'tidak' | 'ragu' }
  const absen = useMemo(() => {
    const m = {}
    for (const p of petugas) {
      const st = statusPada(halangan ?? [], p.id, hari.tanggal, jam)
      if (st) m[p.id] = st
    }
    return m
  }, [halangan, petugas, hari.tanggal, jam])
  const terpasang = (status) => petugas.filter((p) => diSesiIni.has(p.id) && absen[p.id] === status).map((p) => p.nama)
  const pasangTidak = terpasang('tidak'), pasangRagu = terpasang('ragu')

  const daftarBeban = useMemo(() => {
    const q = cari.trim().toLowerCase()
    return petugas
      .filter((p) => p.aktif && (!bidang || p.bidang?.includes(bidang)) && p.nama.toLowerCase().includes(q))
      .map((p) => ({ ...p, total: beban[p.id] || 0 }))
      .sort((a, b) => (urut === 'asc' ? a.total - b.total : b.total - a.total) || a.nama.localeCompare(b.nama))
  }, [petugas, beban, cari, bidang, urut])
  const maks = Math.max(1, ...Object.values(beban), 1)

  function pilihTemplate(id) {
    setTplId(id)
    const t = templates.find((x) => x.id === id)
    if (!t) return
    setNama(t.nama === 'Natal / Event Khusus' ? '' : t.nama)
    setJam(daftarJam(t.jam)[0] ?? '') // template dengan beberapa jam: mulai dari yang pertama, jam lain bisa dipilih di bawah kolom Jam
    setRows(t.posisi.map((p) => ({ posisi: p.posisi, utama: !!p.utama, petugas_id: null })))
  }

  async function simpan(e) {
    e.preventDefault()
    if (!nama.trim()) return setErr('Nama sesi wajib diisi.')
    if (pasangTidak.length) {
      const ok = await dlg.confirm({
        title: 'Ada petugas yang tidak bisa',
        message: 'Mereka menandai tidak bisa pada jadwal ini, atau sedang cuti. Tetap simpan?',
        items: pasangTidak,
        confirmLabel: 'Tetap simpan', cancelLabel: 'Periksa lagi', danger: true,
      })
      if (!ok) return
    }
    setBusy(true); setErr('')
    try {
      let sesiId = sesi?.id
      if (sesiId) {
        const { error } = await supabase.from('sesi').update({ nama: nama.trim(), jam: jam || null }).eq('id', sesiId)
        if (error) throw error
        const { error: e2 } = await supabase.from('penugasan').delete().eq('sesi_id', sesiId)
        if (e2) throw e2
      } else {
        const urutan = hari.sesi.reduce((m, s) => Math.max(m, s.urutan + 1), 0)
        const { data, error } = await supabase.from('sesi')
          .insert({ hari_id: hari.id, nama: nama.trim(), jam: jam || null, urutan }).select().single()
        if (error) throw error
        sesiId = data.id
      }
      if (rows.length) {
        const { error } = await supabase.from('penugasan').insert(
          rows.map((r, k) => ({ sesi_id: sesiId, posisi: r.posisi, utama: r.utama, petugas_id: r.petugas_id, urutan: k }))
        )
        if (error) throw error
      }
      onSaved()
    } catch (ex) {
      setErr(ex.message || 'Gagal menyimpan.')
      setBusy(false)
    }
  }

  return (
    <Drawer title={sesi ? 'Edit sesi' : 'Tambah sesi'} subtitle={`${hari.tanggal.split('-').reverse().join('/')} · ${bulanLabel}`} onClose={onClose}>
      <form onSubmit={simpan} className="drawer-form">
        <div className="drawer-body form">
          {!sesi && (
            <label>Pakai template
              <Select value={tplId} onChange={pilihTemplate} aria-label="Pakai template"
                options={[{ value: '', label: 'Mulai kosong', dim: true },
                  ...templates.map((t) => ({ value: t.id, label: t.nama, meta: daftarJam(t.jam).join(' · ') || undefined }))]} />
              <span className="hint">Posisi terisi otomatis dan masih bisa diubah.</span>
            </label>
          )}
          <div className="grid2">
            <label>Nama sesi<input value={nama} onChange={(e) => setNama(e.target.value)} required /></label>
            <label>Jam<input value={jam} onChange={(e) => setJam(e.target.value)} inputMode="numeric" pattern="\d{1,2}[.:]\d{2}" title="Format HH.MM, contoh 06.00" /></label>
          </div>
          {jamTemplate.length > 1 && (
            <div className="jam-pick">
              <span className="hint">Jam template:</span>
              {jamTemplate.map((j) => (
                <button type="button" key={j} className={'btn small' + (menitJam(jam) === menitJam(j) ? ' on' : '')} onClick={() => setJam(j)}>{j}</button>
              ))}
            </div>
          )}

          <div className="section">
            <div className="section-head">
              <div className="section-title">Posisi &amp; petugas<span className="count">{rows.length}</span></div>
              <label className="switch" title="Secara bawaan, pilihan petugas disaring sesuai bidang posisinya">
                <input type="checkbox" checked={tampilSemua} onChange={(e) => setTampilSemua(e.target.checked)} />
                <span className="track" /><span>Tampilkan semua petugas</span>
              </label>
            </div>
            <PosisiEditor rows={rows} setRows={setRows} posisiList={posisiList} petugas={petugas} withPetugas
              tampilSemua={tampilSemua} beban={beban} bentrokIds={bentrokIds} absen={absen} />
            {pasangTidak.length > 0 && <p className="peringatan tidak" role="alert">✕ Tidak bisa tapi ditugaskan: <b>{pasangTidak.join(', ')}</b></p>}
            {pasangRagu.length > 0 && <p className="peringatan ragu">? Masih ragu: <b>{pasangRagu.join(', ')}</b></p>}
            {bentrokIds.size > 0 && <p className="hint">⚠ menandai petugas yang sudah bertugas di sesi lain pada jam yang sama hari ini.</p>}
          </div>

          <div className="section">
            <div className="section-head">
              <div className="section-title">Beban tugas {bulanLabel}</div>
              <div className="seg" role="group" aria-label="Urutan">
                <button type="button" className={urut === 'asc' ? 'on' : ''} onClick={() => setUrut('asc')}>Paling sedikit</button>
                <button type="button" className={urut === 'desc' ? 'on' : ''} onClick={() => setUrut('desc')}>Paling banyak</button>
              </div>
            </div>
            <p className="hint">Jumlah penugasan per petugas di bulan ini, sudah termasuk pilihan di form yang belum disimpan.</p>
            <div className="load-tools">
              <input className="search" placeholder="Cari nama..." value={cari} onChange={(e) => setCari(e.target.value)} />
              <Select value={bidang} onChange={setBidang} highlight={!!bidang} aria-label="Filter bidang"
                options={[{ value: '', label: 'Semua bidang' }, ...BIDANG.map((b) => ({ value: b, label: b }))]} />
            </div>
            <ul className="load-list">
              {daftarBeban.map((p) => (
                <li key={p.id} className={'load-item' + (diSesiIni.has(p.id) ? ' here' : '')}>
                  <Avatar nama={p.nama} size={26} />
                  <div className="who">
                    <strong>{p.nama}{bentrokIds.has(p.id) && <span className="warn-ico" title="Sudah bertugas di sesi lain pada jam yang sama"> ⚠</span>}</strong>
                    <span>{diSesiIni.has(p.id) ? 'di sesi ini · ' : ''}{p.bidang?.join(' · ')}</span>
                  </div>
                  <div className="barcell"><div className="bar" style={{ width: `${(p.total / maks) * 100}%` }} /></div>
                  <span className="num">{p.total}×</span>
                </li>
              ))}
              {daftarBeban.length === 0 && <li className="muted load-empty">Tidak ada petugas yang cocok.</li>}
            </ul>
          </div>
          {err && <p className="err">{err}</p>}
        </div>
        <div className="drawer-foot">
          <button type="button" className="btn" onClick={onClose}>Batal</button>
          <button className="btn primary" disabled={busy}>{busy ? 'Menyimpan...' : 'Simpan'}</button>
        </div>
      </form>
    </Drawer>
  )
}
