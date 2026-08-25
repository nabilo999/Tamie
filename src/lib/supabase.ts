type SessionUser = {
  id: string
  email?: string
  user_metadata?: { full_name?: string; name?: string; avatar_url?: string; picture?: string }
}

export type SupabaseSession = {
  access_token: string
  refresh_token: string
  expires_at?: number
  user: SessionUser
}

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

const storageKey = 'tamie-supabase-session'
const sessionStorageKey = 'tamie-supabase-session-temporary'
const persistenceKey = 'tamie-supabase-persistent-login'
const url = import.meta.env.VITE_SUPABASE_URL
const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

export const isSupabaseConfigured = Boolean(url && publishableKey)

const readPayload = async (response: Response) => {
  if (response.status === 204) return null
  const text = await response.text()
  if (!text) return null
  try { return JSON.parse(text) } catch { return { message: text } }
}

const request = async <T>(path: string, init: RequestInit = {}, accessToken?: string, retried = false): Promise<T> => {
  if (!url || !publishableKey) throw new Error('Supabase is not configured yet.')

  const response = await fetch(`${url}${path}`, {
    ...init,
    headers: {
      apikey: publishableKey,
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init.headers ?? {}),
    },
  })
  const payload = await readPayload(response)
  // A page can stay open longer than a Supabase access token. Refresh and retry the
  // original request once so a valid saved schedule does not become uneditable.
  if (response.status === 401 && accessToken && !retried && !path.startsWith('/auth/v1/token')) {
    const stored = supabase.getStoredSession()
    if (stored?.refresh_token) {
      const refreshed = await supabase.refreshSession(stored)
      return request<T>(path, init, refreshed.access_token, true)
    }
  }
  if (!response.ok) throw new Error(payload?.msg ?? payload?.message ?? 'Supabase request failed.')
  return payload as T
}

const saveSession = (session: SupabaseSession | null) => {
  const persistent = window.sessionStorage.getItem(persistenceKey) !== 'false'
  window.localStorage.removeItem(storageKey)
  window.sessionStorage.removeItem(sessionStorageKey)
  if (session) (persistent ? window.localStorage : window.sessionStorage).setItem(persistent ? storageKey : sessionStorageKey, JSON.stringify(session))
}

const sessionFromPayload = (payload: Record<string, unknown>): SupabaseSession => ({
  access_token: String(payload.access_token),
  refresh_token: String(payload.refresh_token),
  expires_at: typeof payload.expires_at === 'number' ? payload.expires_at : undefined,
  user: payload.user as SessionUser,
})

export const supabase = {
  setSessionPersistence: (persistent: boolean) => window.sessionStorage.setItem(persistenceKey, String(persistent)),
  getStoredSession: () => {
    const raw = window.localStorage.getItem(storageKey) ?? window.sessionStorage.getItem(sessionStorageKey)
    if (!raw) return null
    try { return JSON.parse(raw) as SupabaseSession } catch { saveSession(null); return null }
  },
  consumeCallbackSession: () => {
    const hash = new URLSearchParams(window.location.hash.slice(1))
    if (!hash.get('access_token') || !hash.get('refresh_token')) return null
    const session = sessionFromPayload({
      access_token: hash.get('access_token'),
      refresh_token: hash.get('refresh_token'),
      expires_at: Number(hash.get('expires_at') ?? 0) || undefined,
      user: JSON.parse(hash.get('user') ?? '{}'),
    })
    saveSession(session)
    window.history.replaceState({}, document.title, window.location.pathname + window.location.search)
    return session
  },
  refreshSession: async (session: SupabaseSession) => {
    const payload = await request<Record<string, unknown>>('/auth/v1/token?grant_type=refresh_token', {
      method: 'POST', body: JSON.stringify({ refresh_token: session.refresh_token }),
    })
    const next = sessionFromPayload(payload)
    saveSession(next)
    return next
  },
  getUser: (session: SupabaseSession) => request<SessionUser>('/auth/v1/user', {}, session.access_token),
  sendMagicLink: (email: string) => request('/auth/v1/otp', {
    method: 'POST', body: JSON.stringify({ email, create_user: true, options: { email_redirect_to: window.location.origin } }),
  }),
  signInWithGoogle: () => {
    if (!url || !publishableKey) throw new Error('Supabase is not configured yet.')
    window.location.assign(`${url}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(window.location.origin)}`)
  },
  signOut: async (session: SupabaseSession | null) => {
    try { if (session) await request('/auth/v1/logout', { method: 'POST' }, session.access_token) } finally { saveSession(null) }
  },
  select: <T>(table: string, accessToken: string, query = '') =>
    request<T[]>(`/rest/v1/${table}?${query}`, { headers: { Accept: 'application/json' } }, accessToken),
  insert: <T>(table: string, accessToken: string, body: unknown) =>
    request<T[]>(`/rest/v1/${table}`, {
      method: 'POST', body: JSON.stringify(body), headers: { Prefer: 'return=representation' },
    }, accessToken),
  upsert: <T>(table: string, accessToken: string, body: unknown, onConflict?: string) =>
    request<T[]>(`/rest/v1/${table}${onConflict ? `?on_conflict=${onConflict}` : ''}`, {
      method: 'POST', body: JSON.stringify(body), headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
    }, accessToken),
  update: <T>(table: string, accessToken: string, filter: string, body: unknown) =>
    request<T[]>(`/rest/v1/${table}?${filter}`, {
      method: 'PATCH', body: JSON.stringify(body), headers: { Prefer: 'return=representation' },
    }, accessToken),
  remove: <T>(table: string, accessToken: string, filter: string) =>
    request<T[]>(`/rest/v1/${table}?${filter}`, {
      method: 'DELETE', headers: { Prefer: 'return=representation' },
    }, accessToken),
}
