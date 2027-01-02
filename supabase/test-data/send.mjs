// Mengirim pesan WA tiruan ke wa-webhook. Contoh: node supabase/test-data/send.mjs "/lihatjadwal"
// Argumen kedua (opsional): nomor pengirim. Bawaan: Budi (628111111111).
import fs from 'node:fs'

const env = Object.fromEntries(fs.readFileSync(new URL('../functions/.env', import.meta.url), 'utf8')
  .split(/\r?\n/).filter((b) => /^\w+=/.test(b)).map((b) => [b.slice(0, b.indexOf('=')), b.slice(b.indexOf('=') + 1).trim()]))

const [text = '/bantuan', sender = '628111111111'] = process.argv.slice(2)
const res = await fetch(env.WA_URL, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'x-webhook-token': env.WA_WEBHOOK_TOKEN },
  body: JSON.stringify({ id: 'uji-' + Date.now(), sender, group: env.WA_GRUP_ID, text, mentions: [] }),
})
const content = await res.text()
console.log('Status', res.status)
try {
  const h = JSON.parse(content)
  if (h.replies?.length) for (const b of h.replies) console.log(`\nBot -> ${b.to}\n${b.text}`)
  else console.log(h.error ?? `${h.action}: ${h.reason ?? ''}`)
} catch { console.log(content) }
