import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY
const db = url && key ? createClient(url, key) : null

export async function loadState() {
  if (!db) throw new Error('Database not configured')
  const { data, error } = await db.from('app_state').select('state').eq('id', 1).maybeSingle()
  if (error) throw error
  return data?.state ?? null
}

export async function saveState(state) {
  const { error } = await db.from('app_state').upsert({ id: 1, state })
  if (error) throw error
}