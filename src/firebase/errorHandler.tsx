import { Component } from 'react'
import type { ErrorInfo, ReactNode } from 'react'
import { auth } from './config'

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string
  operationType: OperationType
  path: string | null
  authInfo: {
    userId: string | undefined
    email: string | null | undefined
    emailVerified: boolean | undefined
    emailVerifiedClaim?: boolean | null
    isAnonymous: boolean | undefined
    tenantId: string | null | undefined
    providerInfo: Array<{
      providerId: string
      displayName: string | null
      email: string | null
      photoUrl: string | null
    }>
  }
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
  options?: { emailVerifiedClaim?: boolean | null },
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      ...(options && 'emailVerifiedClaim' in options
        ? { emailVerifiedClaim: options.emailVerifiedClaim ?? null }
        : {}),
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData.map((provider) => ({
          providerId: provider.providerId,
          displayName: provider.displayName,
          email: provider.email,
          photoUrl: provider.photoURL,
        })) || [],
    },
    operationType,
    path,
  }
  console.error('Firestore Error: ', JSON.stringify(errInfo))
  throw new Error(JSON.stringify(errInfo))
}

export function extractUserFacingError(error: unknown): string {
  if (!(error instanceof Error)) return 'An unexpected error occurred. Please try again.'

  const code =
    'code' in error && typeof (error as { code?: unknown }).code === 'string'
      ? String((error as { code?: unknown }).code)
      : ''
  const raw = `${code} ${error.message}`.toLowerCase()

  if (raw.includes('auth/unauthorized-domain')) {
    const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain'
    return `Domain "${host}" is not authorized in Firebase Auth yet. Add "${host}" in Firebase Console → Authentication → Settings → Authorized domains.`
  }
  if (raw.includes('auth/account-exists-with-different-credential') || raw.includes('auth/credential-already-in-use')) {
    return 'This email already exists with Google. Tap Continue with Google (instead of creating or adding a new account), or open this page in Chrome/Safari.'
  }
  if (raw.includes('auth/disallowed-useragent') || raw.includes('disallowed_useragent')) {
    return 'Google blocks Admin sign-in inside in-app browsers. Open this page in Chrome or Safari and tap Continue with Google.'
  }
  if (
    raw.includes('auth/web-storage-unsupported') ||
    raw.includes('auth/operation-not-supported-in-this-environment')
  ) {
    return 'This browser view blocks Google sign-in storage. Open this page in Chrome or Safari and try again.'
  }
  if (
    raw.includes('auth/popup-closed-by-user') ||
    raw.includes('auth/cancelled-popup-request') ||
    raw.includes('auth/user-cancelled')
  ) {
    return 'Google sign-in closed before finishing. If your phone asked for email/password or said "this account already exists on your device", open this link in regular Chrome (signed into your Google account) or tap Full-page Google sign-in below.'
  }
  if (raw.includes('auth/popup-blocked')) {
    return 'Popup was blocked by your browser. Tap full-page sign-in below.'
  }
  if (raw.includes('auth/network-request-failed')) {
    return 'Network error while signing in. Check your connection and try again.'
  }
  if (raw.includes('auth/operation-not-allowed')) {
    return 'Use Continue with Google to sign in to Admin.'
  }

  if (raw.includes('resource-exhausted') || raw.includes('quota exceeded')) {
    return 'The database is temporarily busy or at its daily limit. Please wait a moment and try again.'
  }
  if (raw.includes('unavailable') || raw.includes('failed to get document because the client is offline')) {
    return 'You appear to be offline or the connection dropped. Check your internet and try again.'
  }
  if (raw.includes('deadline-exceeded')) {
    return 'The request took too long to finish. Please check your connection and try again.'
  }
  if (raw.includes('aborted') || raw.includes('contention')) {
    return 'Another update happened at the same time. Please try again.'
  }
  if (raw.includes('invalid-argument') || raw.includes('exceeds the maximum allowed size')) {
    return 'This post payload is too large or malformed for the server. Try posting fewer or smaller photos.'
  }
  if (raw.includes('failed-precondition') || raw.includes('requires an index')) {
    return 'The feed index is still preparing in the cloud. Refresh in a moment and try again.'
  }
  if (raw.includes('unauthenticated')) {
    return 'Your sign-in session expired. Please sign in again with Google and retry.'
  }

  try {
    const parsed = JSON.parse(error.message) as Partial<FirestoreErrorInfo>
    if (typeof parsed.error === 'string') {
      const inner = parsed.error.toLowerCase()
      if (inner.includes('permission-denied') || inner.includes('missing or insufficient permissions')) {
        if (parsed.authInfo?.emailVerified === false || parsed.authInfo?.emailVerifiedClaim === false) {
          return 'Please sign in with a verified Google account to continue.'
        }
        const rawPath = typeof parsed.path === 'string' ? parsed.path.toLowerCase() : ''
        const opTag = typeof parsed.operationType === 'string' ? parsed.operationType : 'write'
        if (rawPath.startsWith('moments/') && rawPath.includes('/comments/')) {
          return 'Could not save this comment right now. Please sign in again and try once more.'
        }
        if (rawPath.startsWith('moments/') || rawPath.startsWith('momentmedia/')) {
          const area = rawPath.startsWith('momentmedia/') ? 'momentMedia' : 'moments'
          return `Could not publish this post because the server rejected the upload permissions (${opTag} ${area}). Please refresh the page (or sign out and back in with Google) and try again.`
        }
        if (rawPath.startsWith('stories/') || rawPath.startsWith('storymedia/')) {
          const area = rawPath.startsWith('storymedia/') ? 'storyMedia' : 'stories'
          return `Could not publish this Story right now (${opTag} ${area}). Please refresh the page (or sign out and back in with Google) and try again.`
        }
        if (rawPath.startsWith('classicaltracks/')) {
          return 'Could not save this song to the shared library. Please refresh and try again.'
        }
        return `Permission denied for this action (${opTag}). Please refresh the page or sign in again with Google.`
      }
      if (inner.includes('invalid-argument') || inner.includes('exceeds the maximum allowed size')) {
        return 'This post payload is too large or malformed for the server. Try posting fewer or smaller photos.'
      }
      if (inner.includes('failed-precondition') || inner.includes('requires an index')) {
        return 'The feed index is still preparing in the cloud. Refresh in a moment and try again.'
      }
      if (inner.includes('unauthenticated')) {
        return 'Your sign-in session expired. Please sign in again with Google and retry.'
      }
      if (inner.includes('resource-exhausted') || inner.includes('quota exceeded')) {
        return 'The database is temporarily busy or at its daily limit. Please wait a moment and try again.'
      }
      if (inner.includes('unavailable') || inner.includes('offline')) {
        return 'Connection lost while contacting the server. Check your internet and try again.'
      }
      return parsed.error
    }
  } catch {
    // Plain error message
  }
  return error.message
}

type ErrorBoundaryProps = {
  children: ReactNode
}

type ErrorBoundaryState = {
  hasError: boolean
  message: string
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    message: '',
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: extractUserFacingError(error),
    }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Application boundary caught error:', error, info.componentStack)
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="ls-auth-shell" role="alert">
          <div className="ls-auth-card">
            <p className="ls-eyebrow">AMUECSF Love Sharing Department</p>
            <h1 className="ls-display-title">Something went wrong</h1>
            <p className="ls-muted">{this.state.message}</p>
            <div className="ls-actions-row">
              <button
                type="button"
                className="ls-btn ls-btn-primary"
                onClick={() => window.location.reload()}
              >
                Reload workspace
              </button>
            </div>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}
