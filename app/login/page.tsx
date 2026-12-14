'use client'

import { useState } from 'react'
import { Button, Field, Input } from '@/components/ui'
import { Logo } from '@/components/shell/logo'
import { createClient } from '@/lib/supabase/client'
import { isCloud } from '@/lib/env'

export default function LoginPage() {
  const [mode, setMode] = useState<'in' | 'up'>('in')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ tone: 'bad' | 'good'; text: string } | null>(null)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!isCloud) { window.location.href = '/'; return }
    setBusy(true); setMsg(null)
    const sb = createClient()
    const { data, error } = mode === 'in'
      ? await sb.auth.signInWithPassword({ email, password })
      : await sb.auth.signUp({ email, password, options: { data: { name } } })
    setBusy(false)
    if (error) { setMsg({ tone: 'bad', text: error.message }); return }
    if (mode === 'up' && !data.session) { setMsg({ tone: 'good', text: 'Check your inbox to confirm your email, then sign in.' }); setMode('in'); return }
    window.location.href = '/'
  }

  return (
    <div className="relative flex min-h-dvh items-center justify-center overflow-hidden px-4">
      <div className="pointer-events-none absolute top-[-20%] left-1/2 h-[600px] w-[900px] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(124,109,255,0.22),transparent)]" />
      <div className="relative w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center text-center">
          <Logo className="mb-4 size-12" />
          <h1 className="text-2xl font-semibold tracking-tight">Scale Storm</h1>
          <p className="mt-1 text-sm text-muted">{mode === 'in' ? 'Welcome back. Sign in to your HQ.' : 'Create your account'}</p>
        </div>
        <form onSubmit={submit} className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-6 shadow-pop">
          {mode === 'up' && <Field label="Your first name"><Input value={name} onChange={(e) => setName(e.target.value)} autoComplete="given-name" required /></Field>}
          <Field label="Email"><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required autoFocus /></Field>
          <Field label="Password">
            <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={8}
              autoComplete={mode === 'in' ? 'current-password' : 'new-password'} required />
          </Field>
          {msg && <p className={msg.tone === 'bad' ? 'text-sm text-bad' : 'text-sm text-good'}>{msg.text}</p>}
          <Button type="submit" variant="primary" size="lg" disabled={busy}>{busy ? 'One sec…' : mode === 'in' ? 'Sign in' : 'Create account'}</Button>
        </form>
        <p className="mt-5 text-center text-sm text-muted">
          {mode === 'in' ? 'First time here? ' : 'Already have an account? '}
          <button className="font-medium text-fg underline-offset-4 hover:underline" onClick={() => { setMode(mode === 'in' ? 'up' : 'in'); setMsg(null) }}>
            {mode === 'in' ? 'Create an account' : 'Sign in'}
          </button>
        </p>
      </div>
    </div>
  )
}
