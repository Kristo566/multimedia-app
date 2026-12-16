// Ringkasan satu baris di bawah judul halaman (pengganti kartu statistik).
// items: [{ n, label, tone? }] — tone: 'ok' | 'warn' | 'bad'. 'warn' dan 'bad' tampil sebagai chip supaya menarik perhatian.
export default function Ringkasan({ items }) {
  return (
    <div className="summary">
      {items.map((it) => (
        <span key={it.label} className={'sum' + (it.tone ? ' ' + it.tone : '')}>
          <b>{it.n}</b> {it.label}
        </span>
      ))}
    </div>
  )
}
