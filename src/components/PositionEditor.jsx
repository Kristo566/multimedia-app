// Editor daftar posisi: dipakai di Template dan di Tambah/Edit Sesi.
// rows: [{ posisi, utama, petugas_id? }]; withPetugas menampilkan dropdown petugas.
import { memo, useCallback, useLayoutEffect, useRef } from 'react'
import { volunteersForPosition } from '../lib.js'
import Avatar from './Avatar.jsx'
import Select from './Select.jsx'

// Identitas stabil per baris (data baris tidak punya id), supaya React memindahkan elemen
// DOM-nya alih-alih menimpa isi baris -- ini yang memungkinkan animasi perpindahan.
const ids = new WeakMap()
let seq = 0
const keyOf = (r) => { let k = ids.get(r); if (!k) { k = ++seq; ids.set(r, k) } return k }

const DURATION = 220
const EASING = 'cubic-bezier(.2, .8, .2, 1)'

// Offset Y yang sedang berlaku dari animasi yang masih berjalan pada elemen
const offsetY = (el) => {
  const t = getComputedStyle(el).transform
  return t && t !== 'none' ? new DOMMatrixReadOnly(t).m42 : 0
}

// Pertahankan referensi objek selama isinya sama, supaya baris yang tidak berubah tidak dirender ulang
const useStable = (obj) => {
  const ref = useRef(obj)
  const a = ref.current, b = obj
  const same = a === b || (a && b && Object.keys(a).length === Object.keys(b).length && Object.keys(b).every((k) => a[k] === b[k]))
  if (!same) ref.current = obj
  return ref.current
}

const Row = memo(function Row({ row, i, isFirst, isLast, grid, withVolunteers, showAll, volunteers, positionList, load, clashIds, absent, update, remove, move }) {
  const options = withVolunteers ? volunteersForPosition(volunteers, positionList, row.posisi, showAll) : []
  // pastikan petugas terpilih tetap tampil meski di luar bidang
  const selected = volunteers.find((p) => p.id === row.petugas_id)
  const list = selected && !options.includes(selected) ? [selected, ...options] : options
  return (
    <div className={grid + ' pos-row'} data-k={keyOf(row)}>
      <Select className="c-pos" aria-label="Posisi" value={row.posisi} onChange={(v) => update(i, { posisi: v, petugas_id: null })}
        options={[
          ...(positionList.some((p) => p.nama === row.posisi) ? [] : [{ value: row.posisi, label: row.posisi }]),
          ...positionList.map((p) => ({ value: p.nama, label: p.nama })),
        ]} />
      <button type="button" className={'star-btn c-star' + (row.utama ? ' on' : '')} aria-pressed={row.utama}
        title={row.utama ? 'Posisi utama (klik untuk batalkan)' : 'Tandai sebagai posisi utama / penanggung jawab'}
        onClick={() => update(i, { utama: !row.utama })}>{row.utama ? '★' : '☆'}</button>
      {withVolunteers && (
        <Select className="c-ptg" aria-label="Petugas" value={row.petugas_id ?? ''} onChange={(v) => update(i, { petugas_id: v || null })}
          searchPlaceholder="Cari nama petugas..."
          options={[
            { value: '', label: 'Kosong', dim: true },
            ...list.map((p) => {
              const clash = clashIds?.has(p.id), unavailability = absent?.[p.id]
              return {
                value: p.id, label: p.nama, icon: <Avatar name={p.nama} size={20} />, warn: clash || !!unavailability,
                meta: [unavailability && (unavailability === 'ragu' ? '? ragu' : '✕ tidak'), clash && '⚠ jam sama', load && !unavailability && `${load[p.id] ?? 0}×`].filter(Boolean).join(' · ') || undefined,
              }
            }),
          ]} />
      )}
      <div className="mv c-mv">
        <button type="button" className="btn ghost small" title="Naikkan" aria-label="Naikkan" disabled={isFirst} onClick={() => move(i, -1)}>↑</button>
        <button type="button" className="btn ghost small" title="Turunkan" aria-label="Turunkan" disabled={isLast} onClick={() => move(i, 1)}>↓</button>
      </div>
      <button type="button" className="btn ghost danger small c-del" title="Hapus posisi" aria-label="Hapus posisi" onClick={() => remove(i)}>✕</button>
    </div>
  )
})

export default function PositionEditor({ rows, setRows, positionList, volunteers, withVolunteers, showAll, load: loadProp, clashIds, absent }) {
  const wrapRef = useRef(null)
  const prevTop = useRef(new Map()) // key -> offsetTop (posisi layout, tanpa transform)
  const movedKey = useRef(null)
  const load = useStable(loadProp)

  // Callback stabil (memakai updater) agar baris yang tidak berubah tidak dirender ulang
  const upd = useCallback((i, patch) => setRows((rs) => rs.map((r, k) => {
    if (k !== i) return r
    const n = { ...r, ...patch }; ids.set(n, keyOf(r)); return n
  })), [setRows])
  const remove = useCallback((i) => setRows((rs) => rs.filter((_, k) => k !== i)), [setRows])
  const move = useCallback((i, d) => setRows((rs) => {
    const j = i + d
    if (j < 0 || j >= rs.length) return rs
    movedKey.current = keyOf(rs[i])
    const c = [...rs]; [c[i], c[j]] = [c[j], c[i]]; return c
  }), [setRows])

  const addItem = () => {
    const used = new Set(rows.map((r) => r.posisi))
    const choose = positionList.find((p) => !used.has(p.nama)) ?? positionList[0]
    setRows([...rows, { posisi: choose?.nama ?? 'Audio', utama: false, petugas_id: null }])
  }
  const grid = 'pos-grid' + (withVolunteers ? ' with-p' : '')

  // FLIP: bandingkan posisi layout baru dengan yang lama, lalu animasikan selisihnya (hanya transform,
  // supaya berjalan di compositor dan tetap mulus walau thread utama sibuk).
  useLayoutEffect(() => {
    const wrap = wrapRef.current
    if (!wrap) return
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const next = new Map()
    const canAnimate = !reduce && wrap.firstElementChild?.animate
    wrap.querySelectorAll(':scope > .pos-row').forEach((el) => {
      const k = el.dataset.k
      const top = el.offsetTop
      next.set(k, top)
      if (!canAnimate) return
      const was = prevTop.current.get(k)
      if (was === undefined) { // baris baru
        if (prevTop.current.size) el.animate([{ opacity: 0, transform: 'translateY(-6px)' }, { opacity: 1, transform: 'none' }], { duration: 180, easing: 'ease-out' })
        return
      }
      if (Math.abs(was - top) < 1) return // tidak bergeser: biarkan animasi yang sedang jalan
      // mulai dari posisi yang terlihat saat ini (termasuk animasi yang belum selesai)
      const dy = was + offsetY(el) - top
      el.getAnimations().forEach((a) => a.cancel())
      const moved = String(movedKey.current) === k
      el.animate(
        moved
          ? [{ transform: `translateY(${dy}px) scale(1)` }, { transform: `translateY(${dy / 2}px) scale(1.02)`, offset: .5 }, { transform: 'translateY(0) scale(1)' }]
          : [{ transform: `translateY(${dy}px)` }, { transform: 'none' }],
        { duration: DURATION, easing: EASING },
      )
    })
    movedKey.current = null
    prevTop.current = next
  })

  return (
    <div className="pos-editor" ref={wrapRef}>
      {rows.length === 0 ? (
        <p className="pos-empty">Belum ada posisi.{withVolunteers ? ' Pilih template di atas, atau tambah posisi satu per satu.' : ' Tambahkan posisi yang dibutuhkan.'}</p>
      ) : (
        <>
          <div className={grid + ' pos-head'} aria-hidden="true">
            <span className="c-pos">Posisi</span>
            <span className="c-star" title="Posisi utama / penanggung jawab (tanda * di Excel)">Utama</span>
            {withVolunteers && <span className="c-ptg">Petugas</span>}
            <span className="c-mv" /><span className="c-del" />
          </div>
          {rows.map((r, i) => (
            <Row key={keyOf(r)} row={r} i={i} isFirst={i === 0} isLast={i === rows.length - 1} grid={grid}
              withVolunteers={withVolunteers} showAll={showAll} volunteers={volunteers} positionList={positionList}
              load={load} clashIds={clashIds} absent={absent} update={upd} remove={remove} move={move} />
          ))}
        </>
      )}
      <button type="button" className="btn add" onClick={addItem}>+ Tambah posisi</button>
    </div>
  )
}
