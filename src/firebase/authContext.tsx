import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import {
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth'
import {
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  Timestamp,
  writeBatch,
} from 'firebase/firestore'
import {
  auth,
  BOOTSTRAPPED_LEADER_EMAIL,
  createGoogleAuthProvider,
  db,
} from './config'
import type { UserProfileDoc } from './types'
import { extractUserFacingError } from './errorHandler'
import { normalizeLoginHint, shouldFallbackToRedirect } from './mobileAuthHelper'
import { sha256StringHex } from '../data/backupCrypto'

const LAST_GOOGLE_EMAIL_KEY = 'ls_last_google_email_v1'

function readSavedGoogleLoginHint(): string | undefined {
  try {
    return normalizeLoginHint(localStorage.getItem(LAST_GOOGLE_EMAIL_KEY))
  } catch {
    return undefined
  }
}

function saveGoogleLoginHint(email?: string | null) {
  const normalized = normalizeLoginHint(email)
  if (!normalized) return
  try {
    localStorage.setItem(LAST_GOOGLE_EMAIL_KEY, normalized)
  } catch {
    // Ignore storage access errors
  }
}

function clearGoogleLoginHint() {
  try {
    localStorage.removeItem(LAST_GOOGLE_EMAIL_KEY)
  } catch {
    // Ignore storage access errors
  }
}

export type GoogleSignInOptions = {
  promptSelectAccount?: boolean
  loginHint?: string
}

type AuthContextValue = {
  firebaseUser: User | null
  profile: UserProfileDoc | null
  loading: boolean
  authError: string
  canInitializeFirstLeader: boolean
  clearAuthError: () => void
  signInWithGoogle: (options?: GoogleSignInOptions) => Promise<void>
  signInWithGoogleRedirect: (options?: GoogleSignInOptions) => Promise<void>
  initializeAsFirstLeader: () => Promise<void>
  claimInvitationCode: (rawCode: string) => Promise<void>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

function toIso(value: unknown): string {
  if (value instanceof Timestamp) return value.toDate().toISOString()
  if (typeof value === 'string') return value
  return new Date().toISOString()
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null)
  const [profile, setProfile] = useState<UserProfileDoc | null>(null)
  const [canInitializeFirstLeader, setCanInitializeFirstLeader] = useState(false)
  const [loading, setLoading] = useState(true)
  const [authError, setAuthError] = useState('')

  const clearAuthError = useCallback(() => setAuthError(''), [])

  useEffect(() => {
    let cancelled = false
    let unsubProfile: (() => void) | null = null
    let redirectCheckSettled = false
    let pendingRedirectError: string | null = null

    void getRedirectResult(auth)
      .catch((err) => {
        if (cancelled) return
        const msg = extractUserFacingError(err)
        pendingRedirectError = msg
        setAuthError(msg)
      })
      .finally(() => {
        redirectCheckSettled = true
        if (!cancelled && !auth.currentUser) {
          setLoading(false)
        }
      })

    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      if (cancelled) return
      if (unsubProfile) {
        unsubProfile()
        unsubProfile = null
      }

      setFirebaseUser(user)
      if (user) {
        pendingRedirectError = null
        setAuthError('')
      } else if (!pendingRedirectError) {
        setAuthError('')
      }

      if (!user) {
        setProfile(null)
        setCanInitializeFirstLeader(false)
        if (redirectCheckSettled) {
          setLoading(false)
        }
        return
      }

      if (!user.emailVerified) {
        setProfile(null)
        setCanInitializeFirstLeader(false)
        setLoading(false)
        return
      }

      const emailLower = (user.email ?? '').trim().toLowerCase()
      saveGoogleLoginHint(emailLower)
      const displayName = (user.displayName ?? emailLower.split('@')[0] ?? 'Fellowship Member')
        .trim()
        .slice(0, 160)
      const isBootstrapOwner = emailLower === BOOTSTRAPPED_LEADER_EMAIL.toLowerCase()

      try {
        const [userSnap, bootstrapSnap, adminSnap] = await Promise.all([
          getDoc(doc(db, 'users', user.uid)),
          getDoc(doc(db, 'system', 'bootstrap')),
          isBootstrapOwner ? getDoc(doc(db, 'admins', user.uid)) : Promise.resolve(null),
        ])

        const bootstrapExists = bootstrapSnap.exists()
        const adminExists = Boolean(adminSnap?.exists())
        setCanInitializeFirstLeader(!bootstrapExists)

        const userRef = doc(db, 'users', user.uid)

        if (!userSnap.exists()) {
          const batch = writeBatch(db)
          if (isBootstrapOwner) {
            if (!bootstrapExists) {
              batch.set(doc(db, 'system', 'bootstrap'), {
                initializedByUid: user.uid,
                initializedByEmail: emailLower,
                initializedAt: serverTimestamp(),
              })
            }
            if (!adminExists) {
              batch.set(doc(db, 'admins', user.uid), {
                uid: user.uid,
                email: emailLower,
                grantedAt: serverTimestamp(),
                grantedBy: user.uid,
              })
            }
            batch.set(userRef, {
              uid: user.uid,
              email: emailLower,
              displayName,
              status: 'active',
              isLeader: true,
              memberId: null,
              memberFamilyId: null,
              parentFamilyIds: [],
              claimedInvitationId: null,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            })
            await batch.commit()
            setCanInitializeFirstLeader(false)
          } else {
            batch.set(userRef, {
              uid: user.uid,
              email: emailLower,
              displayName,
              status: 'pending',
              isLeader: false,
              memberId: null,
              memberFamilyId: null,
              parentFamilyIds: [],
              claimedInvitationId: null,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            })
            await batch.commit()
          }
        } else if (
          isBootstrapOwner &&
          (userSnap.data().status !== 'active' || !userSnap.data().isLeader || !adminExists)
        ) {
          // Self-heal primary owner account if it was previously created in pending state
          const batch = writeBatch(db)
          if (!bootstrapExists) {
            batch.set(doc(db, 'system', 'bootstrap'), {
              initializedByUid: user.uid,
              initializedByEmail: emailLower,
              initializedAt: serverTimestamp(),
            })
          }
          if (!adminExists) {
            batch.set(doc(db, 'admins', user.uid), {
              uid: user.uid,
              email: emailLower,
              grantedAt: serverTimestamp(),
              grantedBy: user.uid,
            })
          }
          if (userSnap.data().status !== 'active' || !userSnap.data().isLeader) {
            batch.update(userRef, {
              status: 'active',
              isLeader: true,
              updatedAt: serverTimestamp(),
            })
          }
          await batch.commit()
          setCanInitializeFirstLeader(false)
        }
      } catch (err) {
        setAuthError(extractUserFacingError(err))
      }

      unsubProfile = onSnapshot(
        doc(db, 'users', user.uid),
        (snap) => {
          if (!snap.exists()) {
            if (isBootstrapOwner) {
              const nowIso = new Date().toISOString()
              setProfile({
                uid: user.uid,
                email: emailLower,
                displayName,
                status: 'active',
                isLeader: true,
                memberId: null,
                memberFamilyId: null,
                parentFamilyIds: [],
                claimedInvitationId: null,
                createdAt: nowIso,
                updatedAt: nowIso,
              })
            } else {
              setProfile(null)
            }
          } else {
            const data = snap.data()
            setProfile({
              uid: String(data.uid ?? user.uid),
              email: String(data.email ?? emailLower),
              displayName: String(data.displayName ?? displayName),
              status: isBootstrapOwner
                ? 'active'
                : ((data.status as UserProfileDoc['status']) ?? 'pending'),
              isLeader: Boolean(data.isLeader) || isBootstrapOwner,
              memberId: typeof data.memberId === 'string' ? data.memberId : null,
              memberFamilyId: typeof data.memberFamilyId === 'string' ? data.memberFamilyId : null,
              parentFamilyIds: Array.isArray(data.parentFamilyIds)
                ? data.parentFamilyIds.map(String)
                : [],
              claimedInvitationId:
                typeof data.claimedInvitationId === 'string' ? data.claimedInvitationId : null,
              createdAt: toIso(data.createdAt),
              updatedAt: toIso(data.updatedAt),
            })
          }
          setAuthError('')
          setLoading(false)
        },
        (err) => {
          setAuthError(extractUserFacingError(err))
          setLoading(false)
        },
      )
    })

    return () => {
      cancelled = true
      unsubAuth()
      if (unsubProfile) unsubProfile()
    }
  }, [])

  const buildProvider = useCallback((options?: GoogleSignInOptions) => {
    const explicitHint = normalizeLoginHint(options?.loginHint)
    if (options?.promptSelectAccount) {
      return createGoogleAuthProvider({ promptSelectAccount: true })
    }
    return createGoogleAuthProvider({
      loginHint: explicitHint ?? readSavedGoogleLoginHint(),
    })
  }, [])

  const signInWithGoogleRedirect = useCallback(
    async (options?: GoogleSignInOptions) => {
      setAuthError('')
      const provider = buildProvider(options)
      try {
        await signInWithRedirect(auth, provider)
      } catch (err) {
        setAuthError(extractUserFacingError(err))
      }
    },
    [buildProvider],
  )

  const signInWithGoogle = useCallback(
    async (options?: GoogleSignInOptions) => {
      setAuthError('')
      const provider = buildProvider(options)
      try {
        await signInWithPopup(auth, provider)
      } catch (err) {
        const code =
          typeof (err as { code?: unknown })?.code === 'string'
            ? (err as { code: string }).code
            : ''
        const isInsideIframe = typeof window !== 'undefined' && window.self !== window.top
        if (shouldFallbackToRedirect(code, isInsideIframe)) {
          try {
            await signInWithRedirect(auth, provider)
            return
          } catch (redirectErr) {
            setAuthError(extractUserFacingError(redirectErr))
            return
          }
        }
        setAuthError(extractUserFacingError(err))
      }
    },
    [buildProvider],
  )

  const initializeAsFirstLeader = useCallback(async () => {
    setAuthError('')
    if (!firebaseUser || !firebaseUser.email || !firebaseUser.emailVerified) {
      throw new Error('Sign in with a verified email address first.')
    }
    const emailLower = firebaseUser.email.trim().toLowerCase()
    const displayName = (
      firebaseUser.displayName ??
      emailLower.split('@')[0] ??
      'Department Leader'
    )
      .trim()
      .slice(0, 160)

    const userRef = doc(db, 'users', firebaseUser.uid)
    const userSnap = await getDoc(userRef)

    const batch = writeBatch(db)
    batch.set(doc(db, 'system', 'bootstrap'), {
      initializedByUid: firebaseUser.uid,
      initializedByEmail: emailLower,
      initializedAt: serverTimestamp(),
    })
    batch.set(doc(db, 'admins', firebaseUser.uid), {
      uid: firebaseUser.uid,
      email: emailLower,
      grantedAt: serverTimestamp(),
      grantedBy: firebaseUser.uid,
    })

    if (userSnap.exists()) {
      batch.update(userRef, {
        status: 'active',
        isLeader: true,
        updatedAt: serverTimestamp(),
      })
    } else {
      batch.set(userRef, {
        uid: firebaseUser.uid,
        email: emailLower,
        displayName,
        status: 'active',
        isLeader: true,
        memberId: null,
        memberFamilyId: null,
        parentFamilyIds: [],
        claimedInvitationId: null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    }

    await batch.commit()
    setCanInitializeFirstLeader(false)
  }, [firebaseUser])

  const claimInvitationCode = useCallback(
    async (rawCode: string) => {
      setAuthError('')
      if (!firebaseUser || !firebaseUser.email || !firebaseUser.emailVerified) {
        throw new Error('Sign in with a verified email address before claiming an invitation.')
      }
      const normalized = rawCode.trim().toUpperCase()
      if (!normalized) {
        throw new Error('Enter the one-time invitation code given by department leadership.')
      }

      const codeHash = await sha256StringHex(normalized)
      const invRef = doc(db, 'invitations', codeHash)
      const invSnap = await getDoc(invRef)
      if (!invSnap.exists()) {
        throw new Error(
          'Invitation code not found, expired, or issued for a different email address.',
        )
      }

      const inv = invSnap.data()
      if (inv.status !== 'pending') {
        throw new Error('This invitation code has already been used or revoked.')
      }

      const userRef = doc(db, 'users', firebaseUser.uid)
      const userSnap = await getDoc(userRef)
      const displayName = (
        firebaseUser.displayName ??
        firebaseUser.email.split('@')[0] ??
        'Fellowship Member'
      )
        .trim()
        .slice(0, 160)
      const isLeader = inv.role === 'leader'
      const memberId = typeof inv.memberId === 'string' ? inv.memberId : null
      const memberFamilyId = typeof inv.memberFamilyId === 'string' ? inv.memberFamilyId : null
      const parentFamilyIds = Array.isArray(inv.parentFamilyIds)
        ? inv.parentFamilyIds.map(String)
        : []

      const batch = writeBatch(db)
      batch.update(invRef, {
        status: 'claimed',
        claimedByUid: firebaseUser.uid,
        claimedAt: serverTimestamp(),
      })

      if (userSnap.exists()) {
        batch.update(userRef, {
          status: 'active',
          isLeader,
          memberId,
          memberFamilyId,
          parentFamilyIds,
          claimedInvitationId: codeHash,
          updatedAt: serverTimestamp(),
        })
      } else {
        batch.set(userRef, {
          uid: firebaseUser.uid,
          email: firebaseUser.email.toLowerCase(),
          displayName,
          status: 'active',
          isLeader,
          memberId,
          memberFamilyId,
          parentFamilyIds,
          claimedInvitationId: codeHash,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      }

      if (isLeader) {
        batch.set(doc(db, 'admins', firebaseUser.uid), {
          uid: firebaseUser.uid,
          email: firebaseUser.email.toLowerCase(),
          grantedAt: serverTimestamp(),
          grantedBy: String(inv.createdBy ?? firebaseUser.uid),
          claimedInvitationId: codeHash,
        })
      }

      await batch.commit()
    },
    [firebaseUser],
  )

  const signOut = useCallback(async () => {
    setAuthError('')
    clearGoogleLoginHint()
    await firebaseSignOut(auth)
  }, [])

  const value = useMemo<AuthContextValue>(
    () => ({
      firebaseUser,
      profile,
      loading,
      authError,
      canInitializeFirstLeader,
      clearAuthError,
      signInWithGoogle,
      signInWithGoogleRedirect,
      initializeAsFirstLeader,
      claimInvitationCode,
      signOut,
    }),
    [
      firebaseUser,
      profile,
      loading,
      authError,
      canInitializeFirstLeader,
      clearAuthError,
      signInWithGoogle,
      signInWithGoogleRedirect,
      initializeAsFirstLeader,
      claimInvitationCode,
      signOut,
    ],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}
