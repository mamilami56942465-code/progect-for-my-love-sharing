import { initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, GoogleAuthProvider } from 'firebase/auth'
import {
  connectFirestoreEmulator,
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore'
import firebaseConfig from '../../firebase-applet-config.json'

export const FIREBASE_PROJECT_ID = firebaseConfig.projectId
export const FIREBASE_DATABASE_ID = firebaseConfig.firestoreDatabaseId
export const BOOTSTRAPPED_LEADER_EMAIL = 'mamilami56942465@gmail.com'

export const app = initializeApp(firebaseConfig)

function createResilientFirestore(): Firestore {
  const databaseId = firebaseConfig.firestoreDatabaseId
  try {
    return initializeFirestore(
      app,
      {
        experimentalAutoDetectLongPolling: true,
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      },
      databaseId,
    )
  } catch {
    try {
      return initializeFirestore(
        app,
        {
          experimentalAutoDetectLongPolling: true,
          localCache: memoryLocalCache(),
        },
        databaseId,
      )
    } catch {
      return getFirestore(app, databaseId)
    }
  }
}

export const db = createResilientFirestore()
export const auth = getAuth(app)

export const GOOGLE_PROVIDER = new GoogleAuthProvider()
GOOGLE_PROVIDER.setCustomParameters({ prompt: 'select_account' })

if (import.meta.env.VITE_USE_FIREBASE_EMULATORS === 'true') {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
  connectFirestoreEmulator(db, '127.0.0.1', 8080)
}

function isOfflineOrUnavailableError(error: unknown): boolean {
  if (!(error instanceof Error)) return false
  const code = 'code' in error ? String((error as { code?: unknown }).code ?? '') : ''
  const msg = error.message.toLowerCase()
  return (
    code === 'unavailable' ||
    msg.includes('the client is offline') ||
    msg.includes('could not reach cloud firestore backend')
  )
}

function isDevPreviewMode(): boolean {
  return (
    import.meta.env.DEV &&
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).has('preview')
  )
}

export async function testConnection(): Promise<boolean> {
  if (isDevPreviewMode()) return true
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return false
  }

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      await getDocFromServer(doc(db, 'test', 'connection'))
      return true
    } catch (error) {
      if (!isOfflineOrUnavailableError(error)) {
        // Permission errors for unauthenticated users confirm the Firestore backend is reachable.
        return true
      }
      if (attempt === 0) {
        await new Promise((resolve) => setTimeout(resolve, 1500))
        continue
      }
      if (typeof navigator === 'undefined' || navigator.onLine !== false) {
        console.error('Please check your Firebase configuration or network connection.')
      }
      return false
    }
  }

  return false
}

void testConnection()
