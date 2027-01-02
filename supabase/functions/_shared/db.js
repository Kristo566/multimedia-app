// Akses database untuk bot. `supabase` harus memakai service_role key.
export function createDb(supabase) {
  const check = ({ data, error }) => { if (error) throw new Error(error.message); return data }
  return {
    findVolunteer: async (wa, name) => check(await supabase.rpc('bot_cari_petugas', { p_wa: wa, p_nama: name })),
    getSchedule: async (from, until) => check(await supabase.rpc('bot_jadwal', { p_dari: from, p_sampai: until })),
    async recordInbound(messageId, phone, kind) {
      const { error } = await supabase.from('wa_pesan').insert({ message_id: messageId, arah: 'masuk', nomor: phone, jenis: kind })
      if (error?.code === '23505') return false // sudah pernah diterima
      if (error) throw new Error(error.message)
      return true
    },
    async countInbound(phone, since) {
      const { count, error } = await supabase.from('wa_pesan').select('id', { count: 'exact', head: true })
        .eq('arah', 'masuk').eq('nomor', phone).gte('dibuat', since.toISOString())
      if (error) throw new Error(error.message)
      return count
    },
    recordOutbound: async (phone, content, status) => check(await supabase.from('wa_pesan').insert({ arah: 'keluar', nomor: phone, isi: content, status })),
  }
}
