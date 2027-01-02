import { useMemo } from 'react'
import Avatar from './Avatar.jsx'
import Select from './Select.jsx'

export function GroupIcon({ size = 22 }) {
  return (
    <span className="sel-ico" style={{ width: size, height: size }} aria-hidden="true">
      <svg width={size * 0.55} height={size * 0.55} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6" />
        <path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.3c2.1.7 3.5 2.8 3.5 5.7" />
      </svg>
    </span>
  )
}

// Filter jadwal per petugas. choices: [{ id, nama }], tasks: { [id]: jumlah bulan ini }, value: id ('' = semua)
export default function VolunteerFilter({ choices, tasks, value, onChange }) {
  const options = useMemo(() => [
    { value: '', label: 'Semua petugas', icon: <GroupIcon /> },
    ...choices.map((p) => {
      const n = tasks[p.id] || 0
      return { value: p.id, label: p.nama, icon: <Avatar name={p.nama} size={22} />, meta: `${n}×`, dim: !n }
    }),
  ], [choices, tasks])

  return (
    <Select className="pf-trigger" options={options} value={value} onChange={onChange} highlight={!!value}
      searchable aria-label="Filter petugas" searchPlaceholder="Cari nama petugas..." />
  )
}
