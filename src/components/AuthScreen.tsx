import { useMemo, useState, type FormEvent } from 'react'
import { ArrowRight, Check, Copy, ExternalLink, HelpCircle, KeyRound, LogIn, ShieldCheck } from 'lucide-react'
import type { GoogleSignInOptions } from '../firebase/authContext'
import {
  buildAndroidChromeIntentUrl,
  detectEmbeddedInAppBrowser,
  normalizeLoginHint,
  shouldSuggestExternalChrome,
} from '../firebase/mobileAuthHelper'
import type { UserProfileDoc } from '../firebase/types'
import { normalizeMemberCode } from '../data/memberCodeModel'
import { PWAInstallButton } from './PWAInstallButton'

type AuthScreenProps = {
  authError: string
  codeError?: string
  codeBusy?: boolean
  onMemberCodeSubmit: (code: string) => Promise<void>
  onGoogleSignIn: (options?: GoogleSignInOptions) => Promise<void>
  onGoogleRedirectSignIn?: (options?: GoogleSignInOptions) => Promise<void>
}

function isStandaloneMobile(): boolean {
  if (typeof window === 'undefined') return false
  const matchesDisplayMode =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches
  return (
    matchesDisplayMode ||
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
  const [copiedLink, setCopiedLink] = useState(false)
  const [showPhoneHelp, setShowPhoneHelp] = useState(false)
  const [emailHint, setEmailHint] = useState('')

  const userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : ''
  const isStandalone = isStandaloneMobile()

  const embeddedInfo = useMemo(() => detectEmbeddedInAppBrowser(userAgent), [userAgent])

  const suggestExternalChrome = useMemo(
    () => shouldSuggestExternalChrome(userAgent, isStandalone),
    [userAgent, isStandalone],
  )

  const chromeIntentUrl = useMemo(() => {
    if (!embeddedInfo.isAndroid || typeof window === 'undefined') return null
    return buildAndroidChromeIntentUrl(window.location.href)
  }, [embeddedInfo.isAndroid])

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

  const handleGoogle = async (options?: GoogleSignInOptions) => {
    setLocalError('')
    setSubmitting(true)
    try {
      await onGoogleSignIn(options)
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Sign-in failed.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleGoogleRedirect = async (options?: GoogleSignInOptions) => {
    if (!onGoogleRedirectSignIn) return
    setLocalError('')
    setSubmitting(true)
    try {
      await onGoogleRedirectSignIn(options)
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Sign-in failed.')
      setSubmitting(false)
    }
  }

  const handleHintSubmit = async (e: FormEvent) => {
    e.preventDefault()
    const normalized = normalizeLoginHint(emailHint)
    if (!normalized) {
      setLocalError('Enter a valid Gmail address first.')
      return
    }
    await handleGoogle({ loginHint: normalized })
  }

  const handleCopyCurrentUrl = async () => {
    if (typeof window === 'undefined') return
    try {
      await navigator.clipboard?.writeText(window.location.href)
      setCopiedLink(true)
      setTimeout(() => setCopiedLink(false), 2500)
    } catch {
      setLocalError('Copy failed. Open the browser menu (⋮) and choose Open in Chrome or Safari.')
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
            id="ls-tab-member"
            type="button"
            role="tab"
            aria-selected={entryMode === 'member'}
            aria-controls="ls-panel-member"
            tabIndex={entryMode === 'member' ? 0 : -1}
            className={`ls-segment-btn ${entryMode === 'member' ? 'ls-segment-active' : ''}`}
            onClick={() => {
              setEntryMode('member')
              setLocalError('')
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight' || e.key === 'ArrowLeft' || e.key === 'End') {
                e.preventDefault()
                setEntryMode('admin')
                setLocalError('')
                document.getElementById('ls-tab-admin')?.focus()
              } else if (e.key === 'Home') {
                e.preventDefault()
              }
            }}
          >
            Member
          </button>
          <button
            id="ls-tab-admin"
            type="button"
            role="tab"
            aria-selected={entryMode === 'admin'}
            aria-controls="ls-panel-admin"
            tabIndex={entryMode === 'admin' ? 0 : -1}
            className={`ls-segment-btn ${entryMode === 'admin' ? 'ls-segment-active' : ''}`}
            onClick={() => {
              setEntryMode('admin')
              setLocalError('')
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Home') {
                e.preventDefault()
                setEntryMode('member')
                setLocalError('')
                document.getElementById('ls-tab-member')?.focus()
              } else if (e.key === 'End') {
                e.preventDefault()
              }
            }}
          >
            Admin
          </button>
        </div>

        {entryMode === 'member' ? (
          <form
            id="ls-panel-member"
            role="tabpanel"
            aria-labelledby="ls-tab-member"
            className="ls-form"
            onSubmit={handleCodeSubmit}
          >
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
          <div
            id="ls-panel-admin"
            role="tabpanel"
            aria-labelledby="ls-tab-admin"
            className="ls-form"
          >
            {embeddedInfo.isEmbedded || suggestExternalChrome ? (
              <div className="ls-auth-notice" role="status">
                <p>
                  {embeddedInfo.isEmbedded ? (
                    <>
                      Opened inside <strong>{embeddedInfo.appName ?? 'an in-app browser'}</strong>.
                      Google often asks for your password or says “account already exists” inside
                      in-app browsers. Open this page in{' '}
                      <strong>{embeddedInfo.isIOS ? 'Safari' : 'Chrome'}</strong> to sign in
                      cleanly.
                    </>
                  ) : (
                    <>
                      Installed app views on Android can trigger Google’s “account already exists”
                      loop. Open this link in <strong>Chrome</strong> if sign-in asks for your
                      password.
                    </>
                  )}
                </p>
                <div className="ls-auth-notice-actions">
                  {chromeIntentUrl ? (
                    <a
                      href={chromeIntentUrl}
                      className="ls-btn ls-btn-primary ls-btn-sm ls-auth-link-btn"
                    >
                      <ExternalLink size={15} aria-hidden="true" />
                      <span>Open in Chrome</span>
                    </a>
                  ) : null}
                  <button
                    type="button"
                    className="ls-btn ls-btn-ghost ls-btn-sm"
                    onClick={handleCopyCurrentUrl}
                  >
                    {copiedLink ? (
                      <Check size={15} aria-hidden="true" />
                    ) : (
                      <Copy size={15} aria-hidden="true" />
                    )}
                    <span>{copiedLink ? 'Link copied' : 'Copy link'}</span>
                  </button>
                </div>
              </div>
            ) : null}

            <button
              type="button"
              className="ls-btn ls-btn-primary ls-btn-full"
              onClick={() => handleGoogle()}
              disabled={submitting}
            >
              <LogIn size={17} aria-hidden="true" />
              <span>{submitting ? 'Signing in…' : 'Continue with Google'}</span>
            </button>

            <button
              type="button"
              className="ls-text-btn ls-auth-secondary-btn"
              onClick={() => handleGoogle({ promptSelectAccount: true })}
              disabled={submitting}
            >
              Use a different Google account
            </button>

            {onGoogleRedirectSignIn &&
            !embeddedInfo.isEmbedded &&
            (activeError || isStandalone || showPhoneHelp) ? (
              <button
                type="button"
                className="ls-btn ls-btn-ghost ls-btn-full"
                onClick={() => handleGoogleRedirect()}
                disabled={submitting}
              >
                <span>Full-page Google sign-in</span>
              </button>
            ) : null}

            <button
              type="button"
              className="ls-text-btn ls-auth-secondary-btn"
              aria-expanded={showPhoneHelp}
              onClick={() => setShowPhoneHelp((prev) => !prev)}
            >
              <HelpCircle size={14} aria-hidden="true" />
              <span>Says “account already exists” on phone?</span>
            </button>

            {showPhoneHelp ? (
              <div className="ls-auth-help-box">
                <p>
                  Android shows <strong>“This account already exists on your device”</strong> when
                  Google opens inside a browser or popup that isn’t signed into your Google web
                  account and tries to re-add it to Android.
                </p>
                <p>
                  Open this link in regular <strong>Chrome</strong> (signed in to your Gmail in
                  Chrome, not Incognito or Telegram), or enter your Admin Gmail below to jump
                  straight to that account:
                </p>
                <form className="ls-auth-hint-form" onSubmit={handleHintSubmit}>
                  <input
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    aria-label="Admin Gmail hint"
                    placeholder="your-admin@gmail.com"
                    className="ls-auth-hint-input"
                    value={emailHint}
                    onChange={(e) => setEmailHint(e.target.value)}
                  />
                  <button
                    type="submit"
                    className="ls-btn ls-btn-ghost ls-btn-sm ls-btn-full"
                    disabled={submitting}
                  >
                    <span>Sign in directly with this Gmail</span>
                  </button>
                </form>
                {!embeddedInfo.isEmbedded && !suggestExternalChrome ? (
                  <div className="ls-auth-notice-actions">
                    {chromeIntentUrl ? (
                      <a
                        href={chromeIntentUrl}
                        className="ls-btn ls-btn-ghost ls-btn-sm ls-auth-link-btn"
                      >
                        <ExternalLink size={15} aria-hidden="true" />
                        <span>Open in Chrome</span>
                      </a>
                    ) : null}
                    <button
                      type="button"
                      className="ls-btn ls-btn-ghost ls-btn-sm"
                      onClick={handleCopyCurrentUrl}
                    >
                      {copiedLink ? (
                        <Check size={15} aria-hidden="true" />
                      ) : (
                        <Copy size={15} aria-hidden="true" />
                      )}
                      <span>{copiedLink ? 'Link copied' : 'Copy link'}</span>
                    </button>
                  </div>
                ) : null}
              </div>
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
