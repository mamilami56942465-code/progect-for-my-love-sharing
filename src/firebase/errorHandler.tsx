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
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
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
  try {
    const parsed = JSON.parse(error.message) as Partial<FirestoreErrorInfo>
    if (typeof parsed.error === 'string') {
      if (parsed.error.toLowerCase().includes('permission-denied') || parsed.error.toLowerCase().includes('missing or insufficient permissions')) {
        return 'Permission denied for this operation. Confirm your account role and try again.'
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
