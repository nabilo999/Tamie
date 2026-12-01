import { createContext, FormEvent, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import guestImage from '../assets/guest.png'
import signUpImage from '../assets/sign_up.png'
import { client, getClient, setPersistence, SupabaseSession } from '../lib/supabase'

type AuthMode = 'loading' | 'welcome' | 'guest' | 'authenticated'

type AuthContextValue = {
  mode: AuthMode
  session: SupabaseSession | null
  error: string
  continueAsGuest: () => void
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<AuthMode>('loading')
  const [session, setSession] = useState<SupabaseSession | null>(null)
  const [error, setError] = useState('')

  const [recovering, setRecovering] = useState(false)

  useEffect(() => {
    if (!client) {
      setError('Account saving is not configured yet.')
      setMode('welcome')
      return
    }
    const { data } = client.auth.onAuthStateChange((event, next) => {
      if (event === 'PASSWORD_RECOVERY' && next) sessionStorage.setItem('tamie-password-recovery', next.user.id)
      if (!next) sessionStorage.removeItem('tamie-password-recovery')
      setRecovering(Boolean(next && sessionStorage.getItem('tamie-password-recovery') === next.user.id))
      setSession(next)
      if (next) setError('')
      setMode((current) => next ? 'authenticated' : current === 'guest' ? 'guest' : 'welcome')
    })
    return () => data.subscription.unsubscribe()
  }, [])

  const continueAsGuest = useCallback(() => { setError(''); setMode('guest') }, [])
  const signOut = useCallback(async () => {
    const { error } = await getClient().auth.signOut({ scope: 'local' })
    if (error) throw error
  }, [])
  const value = useMemo(() => ({ mode, session, error, continueAsGuest, signOut }), [mode, session, error, continueAsGuest, signOut])
  return <AuthContext.Provider value={value}>{recovering
    ? <SignInDialog recovery onClose={() => { sessionStorage.removeItem('tamie-password-recovery'); setRecovering(false) }} />
    : children}</AuthContext.Provider>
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

type FormMode = 'login' | 'signup' | 'reset' | 'password'

export function SignInDialog({ onClose, recovery = false }: { onClose: (signedIn?: boolean) => void; recovery?: boolean }) {
  const [formMode, setFormMode] = useState<FormMode>(recovery ? 'password' : 'login')
  const [staySignedIn, setStaySignedIn] = useState(true)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const title = { login: 'Sign in', signup: 'Create account', reset: 'Send password reset email', password: 'Set new password' }[formMode]
  const switchMode = (next: FormMode) => { setFormMode(next); setMessage('') }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const form = new FormData(event.currentTarget)
    const email = String(form.get('email') ?? '').trim()
    const password = String(form.get('password') ?? '')
    setBusy(true)
    setMessage('')
    try {
      const auth = getClient().auth
      if (!recovery) setPersistence(staySignedIn)
      if (formMode === 'reset') {
        const { error } = await auth.resetPasswordForEmail(email, { redirectTo: location.origin })
        if (error) throw error
        setMessage('Check your email for a password reset link.')
      } else if (formMode === 'password') {
        const { error } = await auth.updateUser({ password })
        if (error) throw error
        onClose(true)
      } else if (formMode === 'signup') {
        const { data, error } = await auth.signUp({ email, password, options: { emailRedirectTo: location.origin } })
        if (error) throw error
        if (data.session) onClose(true)
        else { setFormMode('login'); setMessage('Check your email to confirm your account, then sign in.') }
      } else {
        const { error } = await auth.signInWithPassword({ email, password })
        if (error) throw error
        onClose(true)
      }
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : 'Unable to complete this request.')
    } finally { setBusy(false) }
  }

  return <div className="fixed inset-0 z-[200] grid place-items-center bg-[#3f3028]/45 p-4" role="dialog" aria-modal="true" aria-labelledby="auth-title">
    <section className="relative w-full max-w-sm rounded-[24px] border border-[#f0d4bd] bg-[#fff8ee] p-6 text-center shadow-[0_24px_64px_rgba(76,49,33,.28)]">
      <button type="button" disabled={busy} className="absolute right-4 top-3 text-xl text-[#766358]" onClick={() => onClose()} aria-label="Close sign in">×</button>
      <h2 id="auth-title" className="text-2xl font-black text-black">{title}</h2>
      <form onSubmit={submit} className="mt-4 grid gap-3 text-left">
        {!recovery && <label>Email<input className="w-full rounded-lg border p-2" name="email" type="email" autoComplete="email" required autoFocus /></label>}
        {formMode !== 'reset' && <label>Password<input key={formMode} className="w-full rounded-lg border p-2" type="password" name="password" autoComplete={formMode === 'login' ? 'current-password' : 'new-password'} required /></label>}
        {(formMode === 'login' || formMode === 'signup') && <label><input type="checkbox" checked={staySignedIn} onChange={(event) => setStaySignedIn(event.target.checked)} /> Stay logged in</label>}
        <button disabled={busy} className="rounded-xl bg-white px-4 py-3 font-extrabold shadow-sm">{busy ? 'Please wait…' : title}</button>
      </form>
      {message && <p role="status" className="mt-3 text-sm font-semibold">{message}</p>}
      {!recovery && <div className="mt-4 flex justify-center gap-4 text-sm font-bold">
        <button disabled={busy} onClick={() => switchMode(formMode === 'login' ? 'signup' : 'login')}>{formMode === 'login' ? 'Create an account' : 'Back to sign in'}</button>
        {formMode === 'login' && <button disabled={busy} onClick={() => switchMode('reset')}>Forgot password?</button>}
      </div>}
    </section>
  </div>
}
