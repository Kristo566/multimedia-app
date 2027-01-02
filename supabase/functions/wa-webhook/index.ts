// Edge Function: alamat yang dipanggil gateway WA setiap ada pesan. Logikanya ada di ../_shared/.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { createDb } from '../_shared/db.js'
import { handleRequest } from '../_shared/http.js'

const ENV_NAMES = ['WA_WEBHOOK_TOKEN', 'WA_MODE', 'WA_GRUP_ID', 'WA_BOT_NOMOR', 'WA_KONTAK']

Deno.serve((req) => {
  const env = Object.fromEntries(ENV_NAMES.map((n) => [n, Deno.env.get(n)]))
  // SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY disediakan otomatis oleh Supabase
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  return handleRequest(req, env, createDb(supabase))
})
