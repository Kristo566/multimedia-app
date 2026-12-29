// Editor daftar posisi: dipakai di Template dan di Tambah/Edit Sesi.
// rows: [{ posisi, utama, petugas_id? }]; withPetugas menampilkan dropdown petugas.
import { memo, useCallback, useLayoutEffect, useRef } from 'react'
import { petugasUntukPosisi } from '../lib.js'
import Avatar from './Avatar.jsx'
import Select from './Select.jsx'

// Identitas stabil per baris (data baris tidak punya id), supaya React memindahkan elemen
// DOM-nya alih-alih menimpa isi baris -- ini yang memungkinkan animasi perpindahan.
const ids = new WeakMap()
let seq = 0
const keyOf = (r) => { let k = ids.get(r); if (!k) { k = ++seq; ids.set(r, k) } return k }

const DURASI = 220
const EASING = 'cubic-bezier(.2, .8, .2, 1)'

// Offset Y yang sedang berlaku dari animasi yang masih berjalan pada elemen
const offsetY = (el) => {
  const t = getComputedStyle(el).transform
  return t && t !== 'none' ? new DOMMatrixReadOnly(t).m42 : 0
}

// Pertahankan referensi objek selama isinya sama, supaya baris yang tidak berubah tidak dirender ulang
const useStabil = (obj) => {
  const ref = useRef(obj)
  const a = ref.current, b = obj
  const sama = a === b || (a && b && Object.keys(a).length === Object.keys(b).length && Object.keys(b).every((k) => a[k] === b[k]))
  if (!sama) ref.current = obj
  return ref.current
}

const Baris = memo(function Baris({ r, i, pertama, terakhir, grid, withPetugas, tampilSemua, petugas, posisiList, beban, bentrokIds, absen, upd, del, move }) {
  const opsi = withPetugas ? petugasUntukPosisi(petugas, posisiList, r.posisi, tampilSemua) : []
  // pastikan petugas terpilih tetap tampil meski di luar bidang
  const terpilih = petugas.find((p) => p.id === r.petugas_id)
  const daftar = terpilih && !opsi.includes(terpilih) ? [terpilih, ...opsi] : opsi
  return (
    <div className={grid + ' pos-row'} data-k={keyOf(r)}>
      <Select className="c-pos" aria-label="Posisi" value={r.posisi} onChange={(v) => upd(i, { posisi: v, petugas_id: null })}
        options={[
          ...(posisiList.some((p) => p.nama === r.posisi) ? [] : [{ value: r.posisi, label: r.posisi }]),
          ...posisiList.map((p) => ({ value: p.nama, label: p.nama })),
        ]} />
      <button type="button" className={'star-btn c-star' + (r.utama ? ' on' : '')} aria-pressed={r.utama}
        title={r.utama ? 'Posisi utama (klik untuk batalkan)' : 'Tandai sebagai posisi utama / penanggung jawab'}
        onClick={() => upd(i, { utama: !r.utama })}>{r.utama ? '★' : '☆'}</button>
      {withPetugas && (
        <Select className="c-ptg" aria-label="Petugas" value={r.petugas_id ?? ''} onChange={(v) => upd(i, { petugas_id: v || null })}
          searchPlaceholder="Cari nama petugas..."
          options={[
            { value: '', label: 'Kosong', dim: true },
            ...daftar.map((p) => {
              const bentrok = bentrokIds?.has(p.id), halangan = absen?.[p.id]
              return {
                value: p.id, label: p.nama, icon: <Avatar nama={p.nama} size={20} />, warn: bentrok || !!halangan,
                meta: [halangan && (halangan === 'ragu' ? '? ragu' : '✕ tidak'), bentrok && '⚠ jam sama', beban && !halangan && `${beban[p.id] ?? 0}×`].filter(Boolean).join(' · ') || undefined,
              }
            }),
          ]} />
      )}
      <div className="mv c-mv">
        <button type="button" className="btn ghost small" title="Naikkan" aria-label="Naikkan" disabled={pertama} onClick={() => move(i, -1)}>↑</button>
        <button type="button" className="btn ghost small" title="Turunkan" aria-label="Turunkan" disabled={terakhir} onClick={() => move(i, 1)}>↓</button>
      </div>
      <button type="button" className="btn ghost danger small c-del" title="Hapus posisi" aria-label="Hapus posisi" onClick={() => del(i)}>✕</button>
    </div>
  )
})

export default function PosisiEditor({ rows, setRows, posisiList, petugas, withPetugas, tampilSemua, beban: bebanProp, bentrokIds, absen }) {
  const wrapRef = useRef(null)
  const prevTop = useRef(new Map()) // key -> offsetTop (posisi layout, tanpa transform)
  const movedKey = useRef(null)
  const beban = useStabil(bebanProp)

  // Callback stabil (memakai updater) agar baris yang tidak berubah tidak dirender ulang
  const upd = useCallback((i, patch) => setRows((rs) => rs.map((r, k) => {
    if (k !== i) return r
    const n = { ...r, ...patch }; ids.set(n, keyOf(r)); return n
  })), [setRows])
  const del = useCallback((i) => setRows((rs) => rs.filter((_, k) => k !== i)), [setRows])
  const move = useCallback((i, d) => setRows((rs) => {
    const j = i + d
    if (j < 0 || j >= rs.length) return rs
    movedKey.current = keyOf(rs[i])
    const c = [...rs]; [c[i], c[j]] = [c[j], c[i]]; return c
  }), [setRows])

  const tambah = () => {
    const dipakai = new Set(rows.map((r) => r.posisi))
    const pilih = posisiList.find((p) => !dipakai.has(p.nama)) ?? posisiList[0]
    setRows([...rows, { posisi: pilih?.nama ?? 'Audio', utama: false, petugas_id: null }])
  }
  const grid = 'pos-grid' + (withPetugas ? ' with-p' : '')

  // FLIP: bandingkan posisi layout baru dengan yang lama, lalu animasikan selisihnya (hanya transform,
  // supaya berjalan di compositor dan tetap mulus walau thread utama sibuk).
  useLayoutEffect(() => {
    const wrap = wrapRef.current
    if (!wrap) return
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const next = new Map()
    const bisaAnimasi = !reduce && wrap.firstElementChild?.animate
    wrap.querySelectorAll(':scope > .pos-row').forEach((el) => {
      const k = el.dataset.k
      const top = el.offsetTop
      next.set(k, top)
      if (!bisaAnimasi) return
      const was = prevTop.current.get(k)
      if (was === undefined) { // baris baru
        if (prevTop.current.size) el.animate([{ opacity: 0, transform: 'translateY(-6px)' }, { opacity: 1, transform: 'none' }], { duration: 180, easing: 'ease-out' })
        return
      }
      if (Math.abs(was - top) < 1) return // tidak bergeser: biarkan animasi yang sedang jalan
      // mulai dari posisi yang terlihat saat ini (termasuk animasi yang belum selesai)
      const dy = was + offsetY(el) - top
      el.getAnimations().forEach((a) => a.cancel())
      const dipindah = String(movedKey.current) === k
      el.animate(
        dipindah
          ? [{ transform: `translateY(${dy}px) scale(1)` }, { transform: `translateY(${dy / 2}px) scale(1.02)`, offset: .5 }, { transform: 'translateY(0) scale(1)' }]
          : [{ transform: `translateY(${dy}px)` }, { transform: 'none' }],
        { duration: DURASI, easing: EASING },
      )
    })
    movedKey.current = null
    prevTop.current = next
  })

  return (
    <div className="pos-editor" ref={wrapRef}>
      {rows.length === 0 ? (
        <p className="pos-empty">Belum ada posisi.{withPetugas ? ' Pilih template di atas, atau tambah posisi satu per satu.' : ' Tambahkan posisi yang dibutuhkan.'}</p>
      ) : (
        <>
          <div className={grid + ' pos-head'} aria-hidden="true">
            <span className="c-pos">Posisi</span>
            <span className="c-star" title="Posisi utama / penanggung jawab (tanda * di Excel)">Utama</span>
            {withPetugas && <span className="c-ptg">Petugas</span>}
            <span className="c-mv" /><span className="c-del" />
          </div>
          {rows.map((r, i) => (
            <Baris key={keyOf(r)} r={r} i={i} pertama={i === 0} terakhir={i === rows.length - 1} grid={grid}
              withPetugas={withPetugas} tampilSemua={tampilSemua} petugas={petugas} posisiList={posisiList}
              beban={beban} bentrokIds={bentrokIds} absen={absen} upd={upd} del={del} move={move} />
          ))}
        </>
      )}
      <button type="button" className="btn add" onClick={tambah}>+ Tambah posisi</button>
    </div>
  )
}
