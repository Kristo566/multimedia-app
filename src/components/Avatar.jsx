import { hue, initials } from '../lib.js'

export default function Avatar({ name, size = 24 }) {
  const h = hue(name)
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.42,
      background: `hsl(${h} 45% 24%)`, color: `hsl(${h} 85% 82%)`, borderColor: `hsl(${h} 40% 34%)` }}>
      {initials(name)}
    </span>
  )
}
