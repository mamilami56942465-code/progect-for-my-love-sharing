import { initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, GoogleAuthProvider } from 'firebase/auth'
import {
  connectFirestoreEmulator,
  doc,
  getDocFromServer,
  getFirestore,
} from 'firebase/firestore'
import firebaseConfig from '../../firebase-applet-config.json'

export const FIREBASE_PROJECT_ID = firebaseConfig.projectId
export const FIREBASE_DATABASE_ID = firebaseConfig.firestoreDatabaseId
export const BOOTSTRAPPED_LEADER_EMAIL = 'mamilami56942465@gmail.com'

export const app = initializeApp(firebaseConfig)
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId)
export const auth = getAuth(app)

export const GOOGLE_PROVIDER = new GoogleAuthProvider()
GOOGLE_PROVIDER.setCustomParameters({ prompt: 'select_account' })

if (import.meta.env.VITE_USE_FIREBASE_EMULATORS === 'true') {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
  connectFirestoreEmulator(db, '127.0.0.1', 8080)
}

export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'))
    return true
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration or network connection.')
      return false
    }
    // Permission errors for unauthenticated users confirm the Firestore backend is reachable.
    return true
  }
}

void testConnection()
