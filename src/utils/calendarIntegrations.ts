import { DAYS, OneTimeCalendarEvent, ScheduledEvent } from '../types/planner'

export type CalendarProvider = 'google' | 'outlook'

export type OAuthCallbackMessage = {
  type: 'tamie-oauth-callback'
  provider: CalendarProvider
  code?: string
  error?: string
  state?: string
}

type OAuthConfig = {
  authorizeUrl: string
  tokenUrl: string
  clientId: string
  redirectUri: string
  scope: string
  extraAuthorizeParams?: Record<string, string>
}

type GoogleTokenResponse = {
  access_token?: string
  error?: string
  error_description?: string
}

type GoogleTokenClient = {
  requestAccessToken: (options?: { prompt?: string }) => void
}

type ApiErrorBody = {
  error?: string | { message?: string }
  error_description?: string
  message?: string
}

type JwtPayload = {
  aud?: string
  scp?: string
  tid?: string
  oid?: string
  sub?: string
  exp?: number
  email?: string
  preferred_username?: string
  unique_name?: string
  upn?: string
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: {
          initTokenClient: (config: {
            client_id: string
            scope: string
            callback: (response: GoogleTokenResponse) => void
            error_callback?: (error: { type?: string; message?: string }) => void
          }) => GoogleTokenClient
        }
      }
    }
  }
}

const providerConfig = (provider: CalendarProvider): OAuthConfig => {
  if (provider === 'google') {
    return {
      authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
      tokenUrl: 'https://oauth2.googleapis.com/token',
      clientId: import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '',
      redirectUri: import.meta.env.VITE_GOOGLE_REDIRECT_URI ?? `${window.location.origin}/auth/google/callback`,
      scope: import.meta.env.VITE_GOOGLE_CALENDAR_SCOPE ?? 'https://www.googleapis.com/auth/calendar.events',
      extraAuthorizeParams: {
        access_type: 'offline',
        prompt: 'consent',
      },
    }
  }

  const tenantId = import.meta.env.VITE_OUTLOOK_TENANT_ID ?? 'common'

  return {
    authorizeUrl: `https://login.microsoftonline.com/${tenantId}/oauth2/v2.0/authorize`,
    tokenUrl: `https://login.microsoftonline.com/${tenantId}/oauth2/v2.0/token`,
    clientId: import.meta.env.VITE_OUTLOOK_CLIENT_ID ?? '',
    redirectUri: import.meta.env.VITE_OUTLOOK_REDIRECT_URI ?? `${window.location.origin}/auth/outlook/callback`,
    scope: `${
      import.meta.env.VITE_OUTLOOK_CALENDAR_SCOPE ?? 'https://graph.microsoft.com/Calendars.ReadWrite'
    } https://graph.microsoft.com/User.Read openid profile email offline_access`,
    extraAuthorizeParams: {
      prompt: 'consent',
    },
  }
}

const randomString = (length = 64) => {
  const values = new Uint8Array(length)
  crypto.getRandomValues(values)

  return Array.from(values, (value) => ('0' + value.toString(16)).slice(-2)).join('')
}

const base64UrlEncode = (buffer: ArrayBuffer) => {
  const bytes = new Uint8Array(buffer)
  let binary = ''

  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte)
  })

  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

const createCodeChallenge = async (verifier: string) => {
  const data = new TextEncoder().encode(verifier)
  const digest = await crypto.subtle.digest('SHA-256', data)

  return base64UrlEncode(digest)
}

const openOAuthPopup = (url: string) => {
  const width = 520
  const height = 680
  const left = window.screenX + (window.outerWidth - width) / 2
  const top = window.screenY + (window.outerHeight - height) / 2

  return window.open(
    url,
    'tamie-calendar-auth',
    `width=${width},height=${height},left=${left},top=${top},popup=yes`,
  )
}

const callbackChannelName = 'tamie-oauth-callback'

const callbackStorageKey = (state?: string) => `tamie-oauth-callback-${state ?? 'unknown'}`

const localDevHosts = new Set(['localhost', '127.0.0.1'])

const isAllowedCallbackOrigin = (origin: string) => {
  try {
    const incoming = new URL(origin)
    const current = new URL(window.location.origin)

    if (incoming.origin === current.origin) {
      return true
    }

    return (
      incoming.protocol === current.protocol &&
      incoming.port === current.port &&
      localDevHosts.has(incoming.hostname) &&
      localDevHosts.has(current.hostname)
    )
  } catch {
    return false
  }
}

const callbackTargetOrigins = () => {
  const current = new URL(window.location.origin)
  const origins = new Set([current.origin])

  if (current.hostname === 'localhost') {
    origins.add(`${current.protocol}//127.0.0.1${current.port ? `:${current.port}` : ''}`)
  }

  if (current.hostname === '127.0.0.1') {
    origins.add(`${current.protocol}//localhost${current.port ? `:${current.port}` : ''}`)
  }

  return Array.from(origins)
}

const loadScript = (src: string, id: string) =>
  new Promise<void>((resolve, reject) => {
    const existing = document.getElementById(id) as HTMLScriptElement | null

    if (existing) {
      if (existing.dataset.loaded === 'true') {
        resolve()
        return
      }

      existing.addEventListener('load', () => resolve(), { once: true })
      existing.addEventListener('error', () => reject(new Error('Could not load calendar sign-in.')), {
        once: true,
      })
      return
    }

    const script = document.createElement('script')

    script.id = id
    script.src = src
    script.async = true
    script.defer = true
    script.onload = () => {
      script.dataset.loaded = 'true'
      resolve()
    }
    script.onerror = () => reject(new Error('Could not load calendar sign-in.'))
    document.head.appendChild(script)
  })

const authorizeGoogleWithTokenClient = async () => {
  const config = providerConfig('google')

  if (!config.clientId) {
    throw new Error('Missing Google client ID. Check your .env file.')
  }

  await loadScript('https://accounts.google.com/gsi/client', 'google-identity-services')

  if (!window.google?.accounts?.oauth2) {
    throw new Error('Google sign-in was not available. Please try again.')
  }

  return new Promise<string>((resolve, reject) => {
    const tokenClient = window.google?.accounts?.oauth2?.initTokenClient({
      client_id: config.clientId,
      scope: config.scope,
      callback: (response) => {
        if (response.error) {
          reject(new Error(response.error_description ?? response.error))
          return
        }

        if (!response.access_token) {
          reject(new Error('Google Calendar sign-in did not return an access token.'))
          return
        }

        resolve(response.access_token)
      },
      error_callback: (error) => {
      reject(new Error(error.message ?? error.type ?? 'Google Calendar sign-in was cancelled.'))
      },
    })

    tokenClient?.requestAccessToken({ prompt: 'consent' })
  })
}

const readResponseBody = async <T>(response: Response) => {
  const text = await response.text()

  if (!text.trim()) {
    return { data: null, text: '' }
  }

  try {
    return { data: JSON.parse(text) as T, text }
  } catch {
    return { data: null, text }
  }
}

const apiErrorMessage = async (response: Response, fallback: string) => {
  const { data, text } = await readResponseBody<ApiErrorBody>(response)
  const authHeader = response.headers.get('www-authenticate')
  const requestId = response.headers.get('request-id')
  const diagnosticParts = [
    `${response.status} ${response.statusText}`,
    requestId ? `request-id: ${requestId}` : null,
    authHeader ? `auth: ${authHeader}` : null,
  ].filter(Boolean)

  if (typeof data?.error === 'string') {
    return data.error_description ?? data.error
  }

  const message = data?.error?.message ?? data?.message

  if (message) {
    return message
  }

  return text.trim()
    ? `${fallback} (${diagnosticParts.join('; ')}; body: ${text.slice(0, 500)})`
    : `${fallback} (${diagnosticParts.join('; ')})`
}

const decodeJwtPayload = (token: string) => {
  const [, payload] = token.split('.')

  if (!payload) {
    return null
  }

  try {
    const normalizedPayload = payload.replace(/-/g, '+').replace(/_/g, '/')
    const paddedPayload = normalizedPayload.padEnd(
      normalizedPayload.length + ((4 - (normalizedPayload.length % 4)) % 4),
      '=',
    )

    return JSON.parse(atob(paddedPayload)) as JwtPayload
  } catch {
    return null
  }
}

const assertOutlookGraphToken = (accessToken: string) => {
  const payload = decodeJwtPayload(accessToken)

  if (!payload) {
    return
  }

  const hasGraphAudience =
    payload.aud === 'https://graph.microsoft.com' || payload.aud === '00000003-0000-0000-c000-000000000000'
  const hasCalendarScope = payload.scp?.split(' ').includes('Calendars.ReadWrite')

  if (!hasGraphAudience || !hasCalendarScope) {
    throw new Error(
      `Outlook sign-in returned a token that cannot write Microsoft Graph calendar events. Token: ${outlookTokenSummary(
        accessToken,
      )}. In Azure, confirm the app supports personal Microsoft accounts and has Microsoft Graph > delegated Calendars.ReadWrite, then sign in again.`,
    )
  }
}

const outlookTokenSummary = (accessToken: string) => {
  const payload = decodeJwtPayload(accessToken)

  if (!payload) {
    return 'token could not be decoded'
  }

  return [
    `aud=${payload.aud ?? 'missing'}`,
    `scp=${payload.scp ?? 'missing'}`,
    `tid=${payload.tid ?? 'missing'}`,
    `oid=${payload.oid ?? 'missing'}`,
    `sub=${payload.sub ?? 'missing'}`,
    `user=${payload.preferred_username ?? payload.upn ?? payload.unique_name ?? payload.email ?? 'missing'}`,
    `exp=${payload.exp ? new Date(payload.exp * 1000).toISOString() : 'missing'}`,
  ].join(', ')
}

const verifyOutlookUserAccess = async (accessToken: string) => {
  const response = await fetch('https://graph.microsoft.com/v1.0/me?$select=id,userPrincipalName,mail', {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  })

  if (!response.ok) {
    throw new Error(
      `${await apiErrorMessage(response, 'Outlook could not identify the signed-in Microsoft Graph user.')} Token: ${outlookTokenSummary(
        accessToken,
      )}`,
    )
  }
}

const verifyOutlookCalendarAccess = async (accessToken: string) => {
  const response = await fetch('https://graph.microsoft.com/v1.0/me/calendar', {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  })

  if (!response.ok) {
    throw new Error(
      `${await apiErrorMessage(response, 'Outlook could not access the default calendar.')} Token: ${outlookTokenSummary(
        accessToken,
      )}`,
    )
  }
}

export const consumeOAuthCallback = () => {
  const path = window.location.pathname
  const provider = path.includes('/auth/google/callback')
    ? 'google'
    : path.includes('/auth/outlook/callback')
      ? 'outlook'
      : null

  if (!provider) {
    return false
  }

  const params = new URLSearchParams(window.location.search)
  const message: OAuthCallbackMessage = {
    type: 'tamie-oauth-callback',
    provider,
    code: params.get('code') ?? undefined,
    error: params.get('error') ?? undefined,
    state: params.get('state') ?? undefined,
  }

  if (message.state) {
    localStorage.setItem(callbackStorageKey(message.state), JSON.stringify(message))
  }

  if ('BroadcastChannel' in window) {
    const channel = new BroadcastChannel(callbackChannelName)

    channel.postMessage(message)
    channel.close()
  }

  if (window.opener) {
    callbackTargetOrigins().forEach((origin) => {
      window.opener?.postMessage(message, origin)
    })
    window.setTimeout(() => window.close(), 100)
  }

  return true
}

const waitForOAuthCallback = (provider: CalendarProvider, state: string) => {
  let channel: BroadcastChannel | null = null
  let intervalId = 0
  let timeoutId = 0

  const cleanupCallbacks: Array<() => void> = []

  const promise = new Promise<OAuthCallbackMessage>((resolve, reject) => {
    const complete = (message?: OAuthCallbackMessage) => {
      if (
        message?.type !== 'tamie-oauth-callback' ||
        message.provider !== provider ||
        message.state !== state
      ) {
        return
      }

      window.clearTimeout(timeoutId)
      window.clearInterval(intervalId)
      cleanupCallbacks.forEach((cleanup) => cleanup())
      localStorage.removeItem(callbackStorageKey(state))
      resolve(message)
    }

    const readStoredCallback = () => {
      const storedMessage = localStorage.getItem(callbackStorageKey(state))

      if (!storedMessage) {
        return
      }

      try {
        complete(JSON.parse(storedMessage) as OAuthCallbackMessage)
      } catch {
        localStorage.removeItem(callbackStorageKey(state))
      }
    }

    const handleMessage = (event: MessageEvent<OAuthCallbackMessage>) => {
      if (!isAllowedCallbackOrigin(event.origin)) {
        return
      }

      complete(event.data)
    }

    const handleStorage = (event: StorageEvent) => {
      if (event.key !== callbackStorageKey(state) || !event.newValue) {
        return
      }

      try {
        complete(JSON.parse(event.newValue) as OAuthCallbackMessage)
      } catch {
        localStorage.removeItem(callbackStorageKey(state))
      }
    }

    window.addEventListener('message', handleMessage)
    window.addEventListener('storage', handleStorage)
    cleanupCallbacks.push(() => window.removeEventListener('message', handleMessage))
    cleanupCallbacks.push(() => window.removeEventListener('storage', handleStorage))

    if ('BroadcastChannel' in window) {
      channel = new BroadcastChannel(callbackChannelName)
      channel.onmessage = (event: MessageEvent<OAuthCallbackMessage>) => complete(event.data)
      cleanupCallbacks.push(() => channel?.close())
    }

    intervalId = window.setInterval(readStoredCallback, 500)
    timeoutId = window.setTimeout(() => {
      window.clearInterval(intervalId)
      cleanupCallbacks.forEach((cleanup) => cleanup())
      reject(new Error('Calendar sign-in timed out.'))
    }, 120000)

    readStoredCallback()
  })

  return {
    promise,
    cleanup: () => {
      window.clearTimeout(timeoutId)
      window.clearInterval(intervalId)
      cleanupCallbacks.forEach((cleanup) => cleanup())
    },
  }
}

export const authorizeCalendarProvider = async (provider: CalendarProvider) => {
  if (provider === 'google') {
    return authorizeGoogleWithTokenClient()
  }

  const config = providerConfig(provider)

  if (!config.clientId) {
    throw new Error(`Missing ${provider} client ID. Check your .env file.`)
  }

  const state = `${provider}-${randomString(16)}`
  const verifier = randomString(64)
  const challenge = await createCodeChallenge(verifier)
  const authParams = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    response_type: 'code',
    scope: config.scope,
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    ...config.extraAuthorizeParams,
  })

  sessionStorage.setItem(`tamie-oauth-verifier-${state}`, verifier)

  const callbackWaiter = waitForOAuthCallback(provider, state)
  const popup = openOAuthPopup(`${config.authorizeUrl}?${authParams.toString()}`)

  if (!popup) {
    callbackWaiter.cleanup()
    throw new Error('The sign-in popup was blocked. Please allow popups for this site.')
  }

  const callback = await callbackWaiter.promise

  if (callback.error) {
    throw new Error(callback.error)
  }

  if (!callback.code) {
    throw new Error('Calendar sign-in did not return an authorization code.')
  }

  const token = await exchangeCodeForToken(provider, callback.code, state)

  return token.access_token
}

const exchangeCodeForToken = async (provider: CalendarProvider, code: string, state: string) => {
  const config = providerConfig(provider)
  const verifier = sessionStorage.getItem(`tamie-oauth-verifier-${state}`)

  if (!verifier) {
    throw new Error('Missing OAuth verifier. Please try signing in again.')
  }

  sessionStorage.removeItem(`tamie-oauth-verifier-${state}`)

  const body = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    grant_type: 'authorization_code',
    code,
    code_verifier: verifier,
  })

  if (provider === 'outlook') {
    body.set('scope', config.scope)
  }

  const response = await fetch(config.tokenUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body,
  })

  if (!response.ok) {
    throw new Error(await apiErrorMessage(response, 'Could not complete calendar sign-in.'))
  }

  const { data } = await readResponseBody<{ access_token?: string }>(response)

  if (!data?.access_token) {
    throw new Error('Calendar sign-in did not return an access token.')
  }

  return { access_token: data.access_token }
}

const nextMonday = () => {
  const date = new Date()
  const day = date.getDay()
  const daysUntilNextMonday = ((8 - day) % 7) || 7

  date.setDate(date.getDate() + daysUntilNextMonday)
  date.setHours(0, 0, 0, 0)

  return date
}

const getEventStartDate = (weekStart: Date, event: ScheduledEvent) => {
  const date = new Date(weekStart)
  date.setDate(weekStart.getDate() + event.dayIndex)
  date.setHours(Math.floor(event.startMinute / 60), event.startMinute % 60, 0, 0)

  return date
}

const toLocalDateTime = (date: Date) => {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  const hours = String(date.getHours()).padStart(2, '0')
  const minutes = String(date.getMinutes()).padStart(2, '0')
  const seconds = String(date.getSeconds()).padStart(2, '0')

  return `${year}-${month}-${day}T${hours}:${minutes}:${seconds}`
}

const outlookDays = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
]

const graphTimeZone = (timeZone: string) => {
  const map: Record<string, string> = {
    'Africa/Lagos': 'W. Central Africa Standard Time',
    UTC: 'UTC',
  }

  return map[timeZone] ?? 'UTC'
}

export const addEventsToCalendar = async (
  provider: CalendarProvider,
  accessToken: string,
  events: ScheduledEvent[],
) => {
  const weekStart = nextMonday()
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'

  if (provider === 'google') {
    await Promise.all(
      events.map((event) => {
        const startDate = getEventStartDate(weekStart, event)
        const endDate = new Date(startDate.getTime() + event.durationMinutes * 60 * 1000)

        return fetch('https://www.googleapis.com/calendar/v3/calendars/primary/events', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            summary: event.activityName,
            description: `Created in Tamie. Scheduled on ${DAYS[event.dayIndex]}.`,
            start: {
              dateTime: startDate.toISOString(),
              timeZone,
            },
            end: {
              dateTime: endDate.toISOString(),
              timeZone,
            },
            recurrence: ['RRULE:FREQ=WEEKLY'],
          }),
        }).then(async (response) => {
          if (!response.ok) {
            throw new Error(await apiErrorMessage(response, 'Could not add an event to Google Calendar.'))
          }
        })
      }),
    )
    return
  }

  const outlookTimeZone = graphTimeZone(timeZone)

  assertOutlookGraphToken(accessToken)
  await verifyOutlookUserAccess(accessToken)
  await verifyOutlookCalendarAccess(accessToken)

  await Promise.all(
    events.map((event) => {
      const startDate = getEventStartDate(weekStart, event)
      const endDate = new Date(startDate.getTime() + event.durationMinutes * 60 * 1000)

      return fetch('https://graph.microsoft.com/v1.0/me/calendar/events', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          subject: event.activityName,
          body: {
            contentType: 'text',
            content: `Created in Tamie. Scheduled on ${DAYS[event.dayIndex]}.`,
          },
          start: {
            dateTime: toLocalDateTime(startDate),
            timeZone: outlookTimeZone,
          },
          end: {
            dateTime: toLocalDateTime(endDate),
            timeZone: outlookTimeZone,
          },
          recurrence: {
            pattern: {
              type: 'weekly',
              interval: 1,
              daysOfWeek: [outlookDays[event.dayIndex]],
            },
            range: {
              type: 'noEnd',
              startDate: toLocalDateTime(startDate).slice(0, 10),
            },
          },
        }),
      }).then(async (response) => {
        if (!response.ok) {
          throw new Error(
            `${await apiErrorMessage(response, 'Could not add an event to Outlook Calendar.')} Token: ${outlookTokenSummary(
              accessToken,
            )}`,
          )
        }
      })
    }),
  )
}

export const addOneTimeEventToCalendar = async (
  provider: CalendarProvider,
  accessToken: string,
  event: OneTimeCalendarEvent,
) => {
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'

  if (provider === 'google') {
    const response = await fetch('https://www.googleapis.com/calendar/v3/calendars/primary/events', {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        summary: event.title,
        description: 'Created in Tamie.',
        start: { dateTime: event.start.toISOString(), timeZone },
        end: { dateTime: event.end.toISOString(), timeZone },
      }),
    })
    if (!response.ok) throw new Error(await apiErrorMessage(response, 'Could not add an event to Google Calendar.'))
    return
  }

  const outlookTimeZone = graphTimeZone(timeZone)
  assertOutlookGraphToken(accessToken)
  await verifyOutlookUserAccess(accessToken)
  await verifyOutlookCalendarAccess(accessToken)
  const response = await fetch('https://graph.microsoft.com/v1.0/me/calendar/events', {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      subject: event.title,
      body: { contentType: 'text', content: 'Created in Tamie.' },
      start: { dateTime: toLocalDateTime(event.start), timeZone: outlookTimeZone },
      end: { dateTime: toLocalDateTime(event.end), timeZone: outlookTimeZone },
    }),
  })
  if (!response.ok) throw new Error(await apiErrorMessage(response, 'Could not add an event to Outlook Calendar.'))
}
