import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import guestImage from '../assets/guest.png'
import signUpImage from '../assets/sign_up.png'
import { isSupabaseConfigured, supabase, SupabaseSession } from '../lib/supabase'

type AuthMode = 'loading' | 'welcome' | 'guest' | 'authenticated'

type AuthContextValue = {
  mode: AuthMode
  session: SupabaseSession | null
  error: string
  continueAsGuest: () => void
  signInWithGoogle: (staySignedIn: boolean) => void
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<AuthMode>('loading')
  const [session, setSession] = useState<SupabaseSession | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    const restore = async () => {
      if (!isSupabaseConfigured) { setError('Account saving is not configured yet.'); setMode('welcome'); return }
      try {
        const current = supabase.consumeCallbackSession() ?? supabase.getStoredSession()
        if (!current) { setMode('welcome'); return }
        const active = current.expires_at && current.expires_at * 1000 < Date.now() + 30_000 ? await supabase.refreshSession(current) : current
        const user = await supabase.getUser(active)
        setSession({ ...active, user }); setMode('authenticated')
      } catch { setMode('welcome') }
    }
    void restore()
  }, [])

  useEffect(() => {
    if (!session?.expires_at) return
    const refreshInMs = Math.max(1_000, session.expires_at * 1000 - Date.now() - 60_000)
    const timer = window.setTimeout(() => {
      void supabase.refreshSession(session)
        .then(async (next) => setSession({ ...next, user: await supabase.getUser(next) }))
        .catch(() => { setSession(null); setMode('welcome'); setError('Your session expired. Please sign in again.') })
    }, refreshInMs)
    return () => window.clearTimeout(timer)
  }, [session])

  const continueAsGuest = useCallback(() => { setError(''); setMode('guest') }, [])
  const signInWithGoogle = useCallback((staySignedIn: boolean) => {
    setError('')
    try { supabase.setSessionPersistence(staySignedIn); supabase.signInWithGoogle() }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to start Google sign-in.') }
  }, [])
  const signOut = useCallback(async () => { await supabase.signOut(session); setSession(null); setMode('welcome') }, [session])
  const value = useMemo(() => ({ mode, session, error, continueAsGuest, signInWithGoogle, signOut }), [mode, session, error, continueAsGuest, signInWithGoogle, signOut])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export const useAuth = () => {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used inside AuthProvider')
  return context
}

export function AuthWelcome({ onSignIn }: { onSignIn: () => void }) {
  const { continueAsGuest, error } = useAuth()
  return <main className="grid min-h-screen place-items-center bg-[#fff0e4] p-5 text-[#3f3c3b]"><section className="w-full max-w-2xl rounded-[28px] border border-[#f0d4bd] bg-[#fff8ee] p-7 text-center shadow-[0_24px_64px_rgba(76,49,33,0.2)] sm:p-10"><h1 className="text-4xl font-black tracking-tight text-black">Welcome to Tamie</h1><p className="mx-auto mt-3 max-w-lg text-sm font-semibold leading-relaxed text-[#74655b]">Export any schedule. Sign in to save your schedules, templates, and progress.</p>{error ? <p className="mt-4 rounded-xl bg-[#ffe8df] px-4 py-3 text-sm font-bold text-[#a34c43]">{error}</p> : null}<div className="mt-7 grid gap-5 sm:grid-cols-2"><button type="button" onClick={continueAsGuest} className="rounded-2xl border-2 border-[#f0c8a9] bg-white p-3 transition hover:-translate-y-0.5 hover:shadow-lg"><img src={guestImage} alt="Continue as guest" className="h-48 w-full rounded-xl object-contain" /><span className="mt-3 block text-center text-lg font-extrabold">Log in as guest</span></button><button type="button" onClick={onSignIn} className="rounded-2xl border-2 border-[#f0c8a9] bg-white p-3 transition hover:-translate-y-0.5 hover:shadow-lg"><img src={signUpImage} alt="Sign up or log in" className="h-48 w-full rounded-xl object-contain" /><span className="mt-3 block text-center text-lg font-extrabold">Sign up / Log in</span></button></div></section></main>
}

export function SignInDialog({ onClose }: { onClose: () => void }) {
  const { signInWithGoogle, error } = useAuth()
  const [staySignedIn, setStaySignedIn] = useState(true)
  return <div className="fixed inset-0 z-[200] grid place-items-center bg-[#3f3028]/45 p-4" role="dialog" aria-modal="true"><section className="relative w-full max-w-sm rounded-[24px] border border-[#f0d4bd] bg-[#fff8ee] p-6 text-center shadow-[0_24px_64px_rgba(76,49,33,.28)]"><button type="button" className="absolute right-4 top-3 text-xl text-[#766358]" onClick={onClose} aria-label="Close sign in">×</button><h2 className="text-2xl font-black text-black">Welcome to Tamie</h2><p className="mt-2 text-sm font-semibold text-[#74655b]">Sign in to save your schedules and progress.</p><button type="button" onClick={() => signInWithGoogle(staySignedIn)} className="mt-6 flex w-full items-center justify-center gap-3 rounded-xl border border-[#d8d1cb] bg-white px-4 py-3 font-extrabold text-[#3f3c3b] shadow-sm transition hover:bg-[#fbfaf8]"><span className="grid h-5 w-5 place-items-center rounded-full bg-[#4285f4] text-xs text-white">G</span>Continue with Google</button><label className="mt-4 flex items-center justify-center gap-2 text-sm font-semibold text-[#5b514b]"><input type="checkbox" checked={staySignedIn} onChange={(event) => setStaySignedIn(event.target.checked)} className="h-4 w-4 accent-[#4fc36d]" />Stay logged in</label>{error ? <p className="mt-4 rounded-lg bg-[#ffe8df] p-3 text-sm font-bold text-[#a34c43]">{error}</p> : null}</section></div>
}
