import { useState, type FormEvent } from 'react'
import { ArrowRight, KeyRound, LogIn, Mail, ShieldCheck } from 'lucide-react'
import type { UserProfileDoc } from '../firebase/types'
import { normalizeMemberCode } from '../data/memberCodeModel'
import { PWAInstallButton } from './PWAInstallButton'

type AuthScreenProps = {
  authError: string
  codeError?: string
  codeBusy?: boolean
  onMemberCodeSubmit: (code: string) => Promise<void>
  onGoogleSignIn: () => Promise<void>
  onEmailSignIn: (email: string, password: string) => Promise<void>
  onResetPassword: (email: string) => Promise<void>
}

export function AuthScreen({
  authError,
  codeError = '',
  codeBusy = false,
  onMemberCodeSubmit,
  onGoogleSignIn,
  onEmailSignIn,
  onResetPassword,
}: AuthScreenProps) {
  const [entryMode, setEntryMode] = useState<'member' | 'admin'>('member')
  const [memberCode, setMemberCode] = useState('')
  const [showEmailForm, setShowEmailForm] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [resetSent, setResetSent] = useState(false)
  const [localError, setLocalError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const handleCodeSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setLocalError('')
    const normalized = normalizeMemberCode(memberCode)
    if (normalized.length !== 3) {
      setLocalError('Enter 3 digits.')
      return
    }
    try {
      await onMemberCodeSubmit(normalized)
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'ID not found.')
    }
  }

  const handleGoogle = async () => {
    setLocalError('')
    setSubmitting(true)
    try {
      await onGoogleSignIn()
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Sign-in failed.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleEmailSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setLocalError('')
    setSubmitting(true)
    try {
      await onEmailSignIn(email, password)
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Sign-in failed.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleReset = async () => {
    setLocalError('')
    setResetSent(false)
    if (!email.trim()) {
      setLocalError('Enter your email first.')
      return
    }
    try {
      await onResetPassword(email)
      setResetSent(true)
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Reset failed.')
    }
  }

  const activeError = localError || (entryMode === 'member' ? codeError : authError)

  return (
    <main className="ls-auth-shell">
      <section className="ls-auth-card" aria-labelledby="ls-auth-heading">
        <div className="ls-auth-brand">
          <img src="/pwa-192x192.png" alt="Love Sharing" className="ls-brand-icon" />
          <div>
            <h1 id="ls-auth-heading" className="ls-auth-title">
              Love Sharing
            </h1>
            <p className="ls-auth-sub">AMUECSF</p>
          </div>
        </div>

        <div className="ls-segment" role="tablist" aria-label="Sign-in mode">
          <button
            type="button"
            role="tab"
            aria-selected={entryMode === 'member'}
            className={`ls-segment-btn ${entryMode === 'member' ? 'ls-segment-active' : ''}`}
            onClick={() => {
              setEntryMode('member')
              setLocalError('')
            }}
          >
            Member
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={entryMode === 'admin'}
            className={`ls-segment-btn ${entryMode === 'admin' ? 'ls-segment-active' : ''}`}
            onClick={() => {
              setEntryMode('admin')
              setLocalError('')
            }}
          >
            Admin
          </button>
        </div>

        {entryMode === 'member' ? (
          <form className="ls-form" onSubmit={handleCodeSubmit}>
            <div className="ls-field">
              <label htmlFor="ls-member-code">3-Digit ID</label>
              <input
                id="ls-member-code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={3}
                placeholder="101"
                className="ls-code-input ls-mono"
                value={memberCode}
                onChange={(e) => setMemberCode(normalizeMemberCode(e.target.value))}
                required
              />
            </div>

            {activeError ? (
              <p className="ls-error-line" role="alert">
                {activeError}
              </p>
            ) : null}

            <button
              type="submit"
              className="ls-btn ls-btn-primary ls-btn-full"
              disabled={codeBusy || memberCode.length !== 3}
            >
              <span>{codeBusy ? 'Opening…' : 'Open Profile'}</span>
              <ArrowRight size={17} aria-hidden="true" />
            </button>
          </form>
        ) : (
          <div className="ls-form">
            <button
              type="button"
              className="ls-btn ls-btn-primary ls-btn-full"
              onClick={handleGoogle}
              disabled={submitting}
            >
              <LogIn size={17} aria-hidden="true" />
              <span>{submitting ? 'Signing in…' : 'Continue with Google'}</span>
            </button>

            <button
              type="button"
              className="ls-btn ls-btn-ghost ls-btn-full"
              onClick={() => setShowEmailForm((v) => !v)}
            >
              <Mail size={16} aria-hidden="true" />
              <span>{showEmailForm ? 'Hide email login' : 'Email & password'}</span>
            </button>

            {showEmailForm ? (
              <form className="ls-form" onSubmit={handleEmailSubmit}>
                <div className="ls-field">
                  <label htmlFor="ls-email">Email</label>
                  <input
                    id="ls-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </div>
                <div className="ls-field">
                  <label htmlFor="ls-password">Password</label>
                  <input
                    id="ls-password"
                    type="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                </div>
                <div className="ls-inline-between">
                  <button type="button" className="ls-text-btn" onClick={handleReset}>
                    Reset password
                  </button>
                  <button type="submit" className="ls-btn ls-btn-primary ls-btn-sm" disabled={submitting}>
                    Sign in
                  </button>
                </div>
                {resetSent ? <p className="ls-meta-line">Reset link sent.</p> : null}
              </form>
            ) : null}

            {activeError ? (
              <p className="ls-error-line" role="alert">
                {activeError}
              </p>
            ) : null}
          </div>
        )}

        <PWAInstallButton fullWidth />
      </section>
    </main>
  )
}

type AccessPendingScreenProps = {
  email: string
  emailVerified: boolean
  profile: UserProfileDoc | null
  authError?: string
  canInitializeFirstLeader?: boolean
  onInitializeFirstLeader?: () => Promise<void>
  onClaimInvitation: (code: string) => Promise<void>
  onSignOut: () => Promise<void>
}

export function AccessPendingScreen({
  email,
  emailVerified,
  profile,
  authError = '',
  canInitializeFirstLeader = false,
  onInitializeFirstLeader,
  onClaimInvitation,
  onSignOut,
}: AccessPendingScreenProps) {
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const status = profile?.status ?? 'pending'
  const isBlocked = status === 'suspended' || status === 'revoked'

  const handleClaim = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      await onClaimInvitation(code)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid code.')
    } finally {
      setBusy(false)
    }
  }

  const handleBootstrapLeader = async () => {
    if (!onInitializeFirstLeader) return
    setError('')
    setBusy(true)
    try {
      await onInitializeFirstLeader()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Activation failed.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="ls-auth-shell">
      <section className="ls-auth-card" aria-labelledby="ls-pending-heading">
        <div className="ls-auth-brand">
          <img src="/pwa-192x192.png" alt="Love Sharing" className="ls-brand-icon" />
          <div>
            <h1 id="ls-pending-heading" className="ls-auth-title">
              {!emailVerified
                ? 'Verify email'
                : isBlocked
                  ? `Access ${status}`
                  : canInitializeFirstLeader
                    ? 'Admin setup'
                    : 'Pending approval'}
            </h1>
            <p className="ls-auth-sub">{email}</p>
          </div>
        </div>

        {canInitializeFirstLeader && emailVerified && !isBlocked && onInitializeFirstLeader ? (
          <button
            type="button"
            className="ls-btn ls-btn-primary ls-btn-full"
            onClick={handleBootstrapLeader}
            disabled={busy}
          >
            <ShieldCheck size={17} aria-hidden="true" />
            <span>{busy ? 'Activating…' : 'Activate Admin'}</span>
          </button>
        ) : null}

        {emailVerified && !isBlocked && !canInitializeFirstLeader ? (
          <form className="ls-form" onSubmit={handleClaim}>
            <div className="ls-field">
              <label htmlFor="ls-invite-code">Invite code</label>
              <input
                id="ls-invite-code"
                type="text"
                placeholder="LS-XXXXXX-XXXXXX"
                className="ls-mono"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                required
              />
            </div>
            <button type="submit" className="ls-btn ls-btn-primary ls-btn-full" disabled={busy}>
              <KeyRound size={16} aria-hidden="true" />
              <span>{busy ? 'Verifying…' : 'Activate'}</span>
            </button>
          </form>
        ) : null}

        {error || authError ? (
          <p className="ls-error-line" role="alert">
            {error || authError}
          </p>
        ) : null}

        <button type="button" className="ls-btn ls-btn-ghost ls-btn-full" onClick={onSignOut}>
          Sign out
        </button>
      </section>
    </main>
  )
}
