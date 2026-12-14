import { useState, type FormEvent } from 'react'
import { ArrowRight, KeyRound, LogIn, ShieldCheck } from 'lucide-react'
import type { UserProfileDoc } from '../firebase/types'
import { normalizeMemberCode } from '../data/memberCodeModel'
import { PWAInstallButton } from './PWAInstallButton'

type AuthScreenProps = {
  authError: string
  codeError?: string
  codeBusy?: boolean
  onMemberCodeSubmit: (code: string) => Promise<void>
  onGoogleSignIn: () => Promise<void>
  onGoogleRedirectSignIn?: () => Promise<void>
}

function isStandaloneMobile(): boolean {
  if (typeof window === 'undefined') return false
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone)
  )
}

export function AuthScreen({
  authError,
  codeError = '',
  codeBusy = false,
  onMemberCodeSubmit,
  onGoogleSignIn,
  onGoogleRedirectSignIn,
}: AuthScreenProps) {
  const [entryMode, setEntryMode] = useState<'member' | 'admin'>('member')
  const [memberCode, setMemberCode] = useState('')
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

  const handleGoogleRedirect = async () => {
    if (!onGoogleRedirectSignIn) return
    setLocalError('')
    setSubmitting(true)
    try {
      await onGoogleRedirectSignIn()
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Sign-in failed.')
      setSubmitting(false)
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

            {onGoogleRedirectSignIn && (activeError || isStandaloneMobile()) ? (
              <button
                type="button"
                className="ls-btn ls-btn-ghost ls-btn-full"
                onClick={handleGoogleRedirect}
                disabled={submitting}
              >
                <span>Full-page Google sign-in</span>
              </button>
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
          <div className="ls-form">
            <p className="ls-muted-sm" style={{ margin: 0, lineHeight: 1.5 }}>
              <strong>Regular family members don’t need a Google account or invite code.</strong>{' '}
              Sign in with your <strong>3-Digit Member ID</strong> to view your profile and play
              Family Mystery Quest immediately.
            </p>
            <button
              type="button"
              className="ls-btn ls-btn-primary ls-btn-full"
              onClick={onSignOut}
              data-testid="ls-switch-to-member-code-btn"
            >
              <ArrowRight size={16} aria-hidden="true" />
              <span>Play &amp; View Profile with 3-Digit ID Instead</span>
            </button>

            <hr style={{ border: 0, borderTop: '1px solid var(--ls-border, #e2e8f0)', margin: '4px 0' }} />

            <form className="ls-form" onSubmit={handleClaim}>
              <div className="ls-field">
                <label htmlFor="ls-invite-code">Leader / Admin Invite Code (given by your leader, not emailed)</label>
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
              <button type="submit" className="ls-btn ls-btn-ghost ls-btn-full" disabled={busy}>
                <KeyRound size={16} aria-hidden="true" />
                <span>{busy ? 'Verifying…' : 'Activate Admin Invite'}</span>
              </button>
            </form>
          </div>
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
