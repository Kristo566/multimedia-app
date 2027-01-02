// Lapisan HTTP webhook. Mode 'tiruan': balasan tidak dikirim ke WA, hanya dicatat dan dikembalikan di respons.
import { processMessage } from './handler.js'

const json = (content, status = 200) => new Response(JSON.stringify(content), { status, headers: { 'Content-Type': 'application/json' } })

export async function handleRequest(req, env, db) {
  if (req.method !== 'POST') return json({ error: 'gunakan POST' }, 405)
  const secret = env.WA_WEBHOOK_TOKEN
  if (!secret) return json({ error: 'WA_WEBHOOK_TOKEN belum diisi' }, 500)
  const token = req.headers.get('x-webhook-token') ?? new URL(req.url).searchParams.get('token')
  if (token !== secret) return json({ error: 'token salah' }, 401)
  if ((env.WA_MODE || 'tiruan') !== 'tiruan') return json({ error: 'adapter gateway belum dibuat; pakai WA_MODE=tiruan' }, 501)

  let message
  try { message = await req.json() } catch { return json({ error: 'body harus JSON' }, 400) }

  try {
    const result = await processMessage(message, {
      db, config: { group: env.WA_GRUP_ID, botNumber: env.WA_BOT_NOMOR, contact: env.WA_KONTAK },
    })
    for (const b of result.replies) await db.recordOutbound(b.to, b.text, 'tiruan')
    return json(result)
  } catch (e) {
    console.error(e)
    return json({ error: 'gagal memproses' }, 500)
  }
}
