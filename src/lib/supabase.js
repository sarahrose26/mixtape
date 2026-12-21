import { createClient } from '@supabase/supabase-js'

// Accept the address with or without the /rest/v1/ that Supabase's settings page shows
const url = (import.meta.env.VITE_SUPABASE_URL || '').trim().replace(/\/rest\/v1\/?$/, '').replace(/\/+$/, '')
const key = import.meta.env.VITE_SUPABASE_ANON_KEY

export const supabase = url && key ? createClient(url, key) : null

export function supabaseConfigured() {
  return Boolean(supabase)
}
