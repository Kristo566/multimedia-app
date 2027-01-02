import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../supabase.js'
import { useAuth } from '../auth.jsx'
import { SKILLS, LEVEL, localNumber, waNumber } from '../lib.js'
import Modal from '../components/Modal.jsx'
import Avatar from '../components/Avatar.jsx'
import Select from '../components/Select.jsx'
import ActionMenu from '../components/ActionMenu.jsx'
import Summary from '../components/Summary.jsx'
import { useDialog } from '../components/Dialog.jsx'

// data: baris data_petugas milik item; bisaData = false bila tabelnya belum ada (migrasi belum dijalankan)
function VolunteerForm({ item, data, hasData, hasLevel, onClose, onSaved }) {
  const [level, setLevel] = useState(data?.level ?? '')
  const [note, setNote] = useState(data?.catatan ?? '')
  const [fullName, setFullName] = useState(data?.nama_lengkap ?? '')
  const [wa, setWa] = useState(localNumber(data?.wa)) // tanpa 62; awalan +62 tampil di depan kotak
  // Petugas baru yang sudah tersimpan tapi data tambahannya gagal: simpan ulang tidak membuat duplikat
  const [newId, setNewId] = useState(null)
  const [name, setName] = useState(item?.nama ?? '')
  const [skill, setSkill] = useState(item?.bidang ?? [])
  const [active, setActive] = useState(item?.aktif ?? true)
  const [err, setErr] = useState('')
  const toggle = (b) => setSkill(skill.includes(b) ? skill.filter((x) => x !== b) : [...skill, b])

  async function save(e) {
    e.preventDefault()
    if (wa && !/^8\d{7,11}$/.test(wa)) return setErr('Nomor WhatsApp tidak valid. Contoh: 81234567890.')
    const payload = { nama: name.trim(), bidang: skill, aktif: active }
    const id = item?.id ?? newId
    const { data: rows, error } = id
      ? await supabase.from('petugas').update(payload).eq('id', id).select('id').single()
      : await supabase.from('petugas').insert(payload).select('id').single()
    if (error) return setErr(error.code === '23505' ? 'Nama petugas sudah ada.' : error.message)
    if (!item) setNewId(rows.id)
    if (hasData) {
      const { error: e2 } = await supabase.from('data_petugas').upsert({
        petugas_id: rows.id, nama_lengkap: fullName.trim() || null, wa: wa ? waNumber(wa) : null,
        ...(hasLevel ? { level: level || null, catatan: note.trim() || null } : {}),
      })
      if (e2) return setErr(e2.code === '23505' ? 'Nomor WhatsApp sudah dipakai petugas lain.' : e2.message)
    }
    onSaved()
  }
  return (
    <Modal title={item ? 'Edit petugas' : 'Tambah petugas'} onClose={onClose}>
      <form className="form" onSubmit={save}>
        <label>{hasData ? 'Nama panggilan' : 'Nama'}<input value={name} onChange={(e) => setName(e.target.value)} required /></label>
        {hasData ? (
          <>
            <label>Nama lengkap<input value={fullName} onChange={(e) => setFullName(e.target.value)} /></label>
            <label>Nomor WhatsApp
              <span className="wa-input">
                <span aria-hidden="true">+62</span>
                <input type="tel" inputMode="numeric" value={wa} onChange={(e) => setWa(localNumber(e.target.value))} placeholder="81234567890" aria-label="Nomor WhatsApp, sesudah +62" />
              </span>
            </label>
            <p className="hint">Nama lengkap dan WhatsApp hanya terlihat admin.</p>
          </>
        ) : <p className="hint">Untuk nama lengkap dan WhatsApp, jalankan supabase/migration_volunteer_data.sql.</p>}
        <div>
          <div className="lbl">Bidang <span className="opt">boleh lebih dari satu</span></div>
          <div className="chips">
            {SKILLS.map((b) => (
              <label key={b} className={'chip' + (skill.includes(b) ? ' on' : '')}>
                <input type="checkbox" checked={skill.includes(b)} onChange={() => toggle(b)} />{b}
              </label>
            ))}
          </div>
        </div>
        {hasLevel ? (
          <>
            <div>
              <div className="lbl">Level <span className="opt">hanya terlihat admin</span></div>
              <div className="chips">
                {LEVEL.map((l) => (
                  <label key={l} className={'chip' + (level === l ? ' on' : '')}>
                    <input type="checkbox" checked={level === l} onChange={() => setLevel(level === l ? '' : l)} />{l}
                  </label>
                ))}
              </div>
            </div>
            <label>Catatan admin<textarea rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Hanya terlihat admin" /></label>
          </>
        ) : hasData && <p className="hint">Untuk level dan catatan, jalankan supabase/migration_volunteer_level.sql.</p>}
        <label className="switch-row">
          <span><b>Aktif</b><small>Muncul di pilihan petugas saat menyusun jadwal</small></span>
          <span className="switch"><input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} /><span className="track" /></span>
        </label>
        {err && <p className="err">{err}</p>}
        <div className="actions">
          <button type="button" className="btn" onClick={onClose}>Batal</button>
          <button className="btn primary">Simpan</button>
        </div>
      </form>
    </Modal>
  )
}

export default function Volunteers() {
  const { isAdmin } = useAuth()
  const dlg = useDialog()
  const [list, setList] = useState([])
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState('')
  const [edit, setEdit] = useState(null)
  const [skill, setSkill] = useState('')
  const [query, setQuery] = useState('')
  const [extra, setExtra] = useState(null) // { petugas_id: data_petugas }; null = tidak tersedia
  const [hasLevel, setHasLevel] = useState(false) // false = kolom level/catatan belum ada
  const [waFilter, setWaFilter] = useState('') // '' | 'belum' | 'sudah'

  // Tanpa setLoading(true): memuat ulang setelah simpan tidak mengosongkan daftar, jadi posisi gulir tetap
  const loadData = useCallback(async () => {
    const { data, error } = await supabase.from('petugas').select('*').order('nama')
    if (error) setErr(error.message)
    if (isAdmin) {
      const d = await supabase.from('data_petugas').select('*')
      setExtra(d.error ? null : Object.fromEntries(d.data.map((x) => [x.petugas_id, x])))
      setHasLevel(!(await supabase.from('data_petugas').select('level,catatan').limit(1)).error)
    } else setExtra(null)
    setList(data ?? []); setLoading(false)
  }, [isAdmin])
  useEffect(() => { loadData() }, [loadData])

  async function deleteItem(p) {
    if (!(await dlg.confirm({ title: `Hapus ${p.nama}?`, message: 'Posisi yang ia isi di jadwal akan menjadi kosong. Lebih aman: nonaktifkan saja lewat Edit.', confirmLabel: 'Hapus', danger: true }))) return
    const { error } = await supabase.from('petugas').delete().eq('id', p.id)
    if (error) await dlg.alert({ title: 'Gagal menghapus', message: error.message }); else loadData()
  }

  const hasWa = (p) => Boolean(extra?.[p.id]?.wa)
  const activeCount = list.filter((p) => p.aktif).length
  const visible = list.filter((p) => (!extra || !waFilter || (p.aktif && (waFilter === 'sudah') === hasWa(p))) && (!skill || p.bidang?.includes(skill)) && `${p.nama} ${extra?.[p.id]?.nama_lengkap ?? ''}`.toLowerCase().includes(query.trim().toLowerCase()))

  return (
    <div>
      <div className="page-head">
        <div>
          <div className="eyebrow">Tim multimedia</div>
          <h1 className="h1">Petugas <span>{visible.length}</span></h1>
        </div>
        <div className="head-right ptg-filter">
          <input className="search" placeholder="Cari nama..." value={query} onChange={(e) => setQuery(e.target.value)} />
          <Select className="sel-filter" value={skill} onChange={setSkill} highlight={!!skill} aria-label="Filter bidang"
            options={[{ value: '', label: 'Semua bidang' }, ...SKILLS.map((b) => ({ value: b, label: b }))]} />
          {extra && <Select className="sel-filter" value={waFilter} onChange={setWaFilter} highlight={!!waFilter} aria-label="Filter no. WA"
            options={[{ value: '', label: 'Semua no. WA' }, { value: 'belum', label: 'Belum ada WA' }, { value: 'sudah', label: 'Sudah ada WA' }]} />}
          {isAdmin && <button className="btn primary" onClick={() => setEdit({ item: null })}>+ Tambah petugas</button>}
        </div>
      </div>
      {err && <p className="err">{err}</p>}
      {!loading && isAdmin && (
        <Summary items={[
          { n: activeCount, label: 'aktif' },
          { n: list.length - activeCount, label: 'tidak aktif' },
        ]} />
      )}
      {!loading && extra && !hasLevel && (
        <p className="hint">Level dan catatan belum aktif: jalankan supabase/migration_volunteer_level.sql di SQL Editor Supabase, lalu muat ulang.</p>
      )}
      {loading ? <p className="muted">Memuat...</p> : visible.length === 0 ? <div className="card empty">Tidak ada petugas yang cocok.</div> : (
        <div className="card flush">
          <table className="list tabel-petugas">
            <thead><tr><th>Nama</th><th>Bidang</th>{hasLevel && extra && <th>Level</th>}{extra && <th>No. WA</th>}{isAdmin && <th></th>}</tr></thead>
            <tbody>
              {visible.map((p) => {
                const x = extra?.[p.id]
                return (
                <tr key={p.id} className={p.aktif ? '' : 'zero'}>
                  <td><span className="namecell"><Avatar name={p.nama} size={28} /><span className="ptg-nama"><strong>{p.nama}</strong></span>{x?.level && <span className="badge ptg-level-hp">{x.level}</span>}{!p.aktif && <span className="badge">nonaktif</span>}</span></td>
                  <td>{p.bidang?.map((b) => <span className={"tag t-" + b.toLowerCase()} key={b}>{b}</span>)}
                    {extra && <span className={'ptg-wa hp' + (x?.wa ? ' ada' : '')}>{x?.wa ? '✓ WA' : '○ Belum ada WA'}</span>}</td>
                  {hasLevel && extra && <td className="lvl">{x?.level ? <span className="badge">{x.level}</span> : <span className="muted">—</span>}</td>}
                  {extra && <td className="wa"><span className={'ptg-wa' + (x?.wa ? ' ada' : '')}>{x?.wa ? '✓ WA terisi' : '○ Belum ada WA'}</span></td>}
                  {isAdmin && (
                    <td className="act">
                      {/* HP: aksi diringkas jadi satu tombol ⋯ */}
                      <span className="ptg-menu"><ActionMenu heading={p.nama} items={[
                        { label: 'Edit', onClick: () => setEdit({ item: p }) },
                        { label: 'Hapus', danger: true, onClick: () => deleteItem(p) },
                      ]} /></span>
                      <div className="btns">
                        <button className="btn small" onClick={() => setEdit({ item: p })}>Edit</button>
                        <button className="btn small ghost danger" onClick={() => deleteItem(p)}>Hapus</button>
                      </div>
                    </td>
                  )}
                </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      {edit && <VolunteerForm item={edit.item} data={extra?.[edit.item?.id]} hasData={extra !== null} hasLevel={hasLevel} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); loadData() }} />}
    </div>
  )
}
