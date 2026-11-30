// Editor daftar posisi: dipakai di Template dan di Tambah/Edit Sesi.
// rows: [{ posisi, utama, petugas_id? }]; withPetugas menampilkan dropdown petugas.
import { petugasUntukPosisi } from '../lib.js'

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
                <select className="c-pos" aria-label="Posisi" value={r.posisi} onChange={(e) => upd(i, { posisi: e.target.value, petugas_id: null })}>
                  {!posisiList.some((p) => p.nama === r.posisi) && <option>{r.posisi}</option>}
                  {posisiList.map((p) => <option key={p.nama}>{p.nama}</option>)}
                </select>
                <button type="button" className={'star-btn c-star' + (r.utama ? ' on' : '')} aria-pressed={r.utama}
                  title={r.utama ? 'Posisi utama (klik untuk batalkan)' : 'Tandai sebagai posisi utama / penanggung jawab'}
                  onClick={() => upd(i, { utama: !r.utama })}>{r.utama ? '★' : '☆'}</button>
                {withPetugas && (
                  <select className="c-ptg" aria-label="Petugas" value={r.petugas_id ?? ''} onChange={(e) => upd(i, { petugas_id: e.target.value || null })}>
                    <option value="">— kosong —</option>
                    {daftar.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nama}{beban ? ` · ${beban[p.id] ?? 0}×` : ''}{bentrokIds?.has(p.id) ? ' ⚠ jam sama' : ''}
                      </option>
                    ))}
                  </select>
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
