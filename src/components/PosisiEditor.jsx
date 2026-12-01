// Editor daftar posisi: dipakai di Template dan di Tambah/Edit Sesi.
// rows: [{ posisi, utama, petugas_id? }]; withPetugas menampilkan dropdown petugas.
import { petugasUntukPosisi } from '../lib.js'
import Avatar from './Avatar.jsx'
import Select from './Select.jsx'

export default function PosisiEditor({ rows, setRows, posisiList, petugas, withPetugas, tampilSemua, beban, bentrokIds }) {
  const upd = (i, patch) => setRows(rows.map((r, k) => (k === i ? { ...r, ...patch } : r)))
  const del = (i) => setRows(rows.filter((_, k) => k !== i))
  const move = (i, d) => {
    const j = i + d
    if (j < 0 || j >= rows.length) return
    const c = [...rows]; [c[i], c[j]] = [c[j], c[i]]; setRows(c)
  }
  const tambah = () => {
    const dipakai = new Set(rows.map((r) => r.posisi))
    const pilih = posisiList.find((p) => !dipakai.has(p.nama)) ?? posisiList[0]
    setRows([...rows, { posisi: pilih?.nama ?? 'Audio', utama: false, petugas_id: null }])
  }
  const grid = 'pos-grid' + (withPetugas ? ' with-p' : '')

  return (
    <div className="pos-editor">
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
          {rows.map((r, i) => {
            const opsi = withPetugas ? petugasUntukPosisi(petugas, posisiList, r.posisi, tampilSemua) : []
            // pastikan petugas terpilih tetap tampil meski di luar bidang
            const terpilih = petugas.find((p) => p.id === r.petugas_id)
            const daftar = terpilih && !opsi.includes(terpilih) ? [terpilih, ...opsi] : opsi
            return (
              <div className={grid + ' pos-row'} key={i}>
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
                        const bentrok = bentrokIds?.has(p.id)
                        return {
                          value: p.id, label: p.nama, icon: <Avatar nama={p.nama} size={20} />, warn: bentrok,
                          meta: [bentrok && '⚠ jam sama', beban && `${beban[p.id] ?? 0}×`].filter(Boolean).join(' · ') || undefined,
                        }
                      }),
                    ]} />
                )}
                <div className="mv c-mv">
                  <button type="button" className="btn ghost small" title="Naikkan" aria-label="Naikkan" disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
                  <button type="button" className="btn ghost small" title="Turunkan" aria-label="Turunkan" disabled={i === rows.length - 1} onClick={() => move(i, 1)}>↓</button>
                </div>
                <button type="button" className="btn ghost danger small c-del" title="Hapus posisi" aria-label="Hapus posisi" onClick={() => del(i)}>✕</button>
              </div>
            )
          })}
        </>
      )}
      <button type="button" className="btn add" onClick={tambah}>+ Tambah posisi</button>
    </div>
  )
}
