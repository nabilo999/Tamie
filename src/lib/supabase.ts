import { createClient, type Session } from '@supabase/supabase-js'

export type SupabaseSession = Session

export type ProfileRow = {
  id: string
  display_name: string
  bio: string
  preferences: Record<string, unknown>
  selected_shell: 'cannon' | 'conveyor' | 'conveyor-belt' | 'alien'
  avatar_url?: string | null
  timezone?: string
  locale?: string
}

export type UserPreferenceRow = {
  user_id: string
  show_time_on_block: boolean
  allow_overlap: boolean
  default_start_hour: number
  default_end_hour: number
  default_snap_interval_minutes: number
  default_plan_timezone: string
  liked_designs?: string[]
  notification_settings: Record<string, unknown>
}

export type UserShellRow = {
  user_id: string
  shell_key: 'conveyor' | 'conveyor-belt' | 'alien'
  unlocked_at: string
  source: string
}

export type PlanKind = 'weekly' | 'itinerary' | 'template' | 'single_event'

export type PlanRow = {
  id: string
  owner_id: string
  kind: PlanKind
  visibility: 'private' | 'unlisted' | 'public'
  title: string
  description: string
  start_date: string | null
  end_date: string | null
  timezone: string
  start_hour: number
  end_hour: number
  snap_interval_minutes: number
  allow_overlap: boolean
  show_time_on_block: boolean
  accent_color: string | null
  cover_image_url: string | null
  metadata: Record<string, unknown>
  created_at: string
  updated_at: string
  archived_at: string | null
  deleted_at: string | null
}

export type PlanDayRow = {
  id: string
  plan_id: string
  day_index: number
  label: string
  calendar_date: string | null
  starts_at: string | null
  ends_at: string | null
  sort_order: number
  metadata: Record<string, unknown>
}

export type PlanItemRow = {
  id: string
  plan_id: string
  day_id: string | null
  client_key: string | null
  activity_name: string
  notes: string
  color: string
  day_index: number
  start_minute: number
  duration_minutes: number
  is_all_day: boolean
  location_name: string | null
  location_url: string | null
  url: string | null
  position: Record<string, unknown>
  recurrence_rule: string | null
  sort_order: number
  metadata: Record<string, unknown>
  created_at: string
  updated_at: string
  deleted_at: string | null
}

const url = import.meta.env.VITE_SUPABASE_URL ?? ''
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? ''
export const isSupabaseConfigured = Boolean(url && key)
const storageKey = 'tamie-supabase-session'
const temporaryKey = 'tamie-supabase-session-temporary'
const persistenceKey = 'tamie-supabase-persistent-login'

export function setPersistence(persistent: boolean) {
  sessionStorage.setItem(persistenceKey, String(persistent))
}

// Keep existing sessions and honor the user's choice on subsequent token refreshes.
const storage = {
  getItem(key: string) {
    if (key !== storageKey) return sessionStorage.getItem(key) ?? localStorage.getItem(key)
    return sessionStorage.getItem(temporaryKey) ?? localStorage.getItem(key)
  },
  setItem(key: string, value: string) {
    if (sessionStorage.getItem(persistenceKey) === 'false') {
      sessionStorage.setItem(key === storageKey ? temporaryKey : key, value)
      localStorage.removeItem(key)
    } else {
      localStorage.setItem(key, value)
      sessionStorage.removeItem(key === storageKey ? temporaryKey : key)
    }
  },
  removeItem(key: string) {
    sessionStorage.removeItem(key === storageKey ? temporaryKey : key)
    localStorage.removeItem(key)
  },
}

export const client = isSupabaseConfigured ? createClient(url, key, {
  auth: { storage, storageKey, detectSessionInUrl: !location.pathname.startsWith('/auth/') },
}) : null

export function getClient() {
  if (!client) throw new Error('Account saving is not configured yet.')
  return client
}

async function request<T>(path: string, userId: string, init: RequestInit = {}): Promise<T> {
  const { data, error } = await getClient().auth.getSession()
  if (error) throw error
  if (!data.session || data.session.user.id !== userId) throw new Error('Please sign in again.')
  const response = await fetch(`${url}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: key,
      Authorization: `Bearer ${data.session.access_token}`,
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...init.headers,
    },
  })
  if (!response.ok) {
    const payload = await response.json().catch(() => null)
    throw new Error(payload?.message ?? `Account request failed (${response.status}).`)
  }
  return response.json()
}

export const supabase = {
  select: <T>(table: string, userId: string, query: string) =>
    request<T[]>(`${table}?${query}`, userId),
  upsert: <T>(table: string, userId: string, body: unknown, conflict: string) =>
    request<T[]>(`${table}?on_conflict=${conflict}`, userId, {
      method: 'POST', body: JSON.stringify(body), headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
    }),
  update: <T>(table: string, userId: string, filter: string, body: unknown) =>
    request<T[]>(`${table}?${filter}`, userId, {
      method: 'PATCH', body: JSON.stringify(body), headers: { Prefer: 'return=representation' },
    }),
  remove: <T>(table: string, userId: string, filter: string) =>
    request<T[]>(`${table}?${filter}`, userId, { method: 'DELETE', headers: { Prefer: 'return=representation' } }),
  rpc: <T>(name: string, userId: string, body: unknown) =>
    request<T>(`rpc/${name}`, userId, { method: 'POST', body: JSON.stringify(body) }),
}
