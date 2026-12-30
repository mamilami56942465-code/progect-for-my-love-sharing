import { deleteDoc, doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore'
import { auth, db } from '../firebase/config'
import { handleFirestoreError, OperationType } from '../firebase/errorHandler'
import { validateCloudinaryConfig, type VideoHostConfig } from './videoHost'

const MEDIA_CONFIG_PATH = 'system/mediaConfig'
const CACHE_TTL_MS = 5 * 60 * 1000

let cached: { config: VideoHostConfig | null; fetchedAtMs: number; uid: string } | null = null

export function clearVideoHostConfigCache(): void {
  cached = null
}

/**
 * Loads the leader-configured public Cloudinary unsigned video hosting preset.
 * Cached briefly per signed-in user to keep Firestore reads near zero.
 * Returns null cleanly if unauthenticated or not yet configured.
 */
export async function loadVideoHostConfig(options?: { force?: boolean }): Promise<VideoHostConfig | null> {
  const user = auth.currentUser
  if (!user || !user.emailVerified) {
    return null
  }
  const now = Date.now()
  if (
    !options?.force &&
    cached &&
    cached.uid === user.uid &&
    now - cached.fetchedAtMs < CACHE_TTL_MS
  ) {
    return cached.config
  }

  try {
    const snap = await getDoc(doc(db, 'system', 'mediaConfig'))
    if (!snap.exists()) {
      cached = { config: null, fetchedAtMs: now, uid: user.uid }
      return null
    }
    const data = snap.data() as Record<string, unknown>
    if (data.provider !== 'cloudinary') {
      cached = { config: null, fetchedAtMs: now, uid: user.uid }
      return null
    }
    const checked = validateCloudinaryConfig({
      cloudName: String(data.cloudName ?? ''),
      uploadPreset: String(data.uploadPreset ?? ''),
      folder: typeof data.folder === 'string' ? data.folder : undefined,
    })
    const value = checked.valid ? checked.config : null
    cached = { config: value, fetchedAtMs: now, uid: user.uid }
    return value
  } catch {
    return cached?.uid === user.uid ? cached.config : null
  }
}

export async function saveVideoHostConfigAsLeader(input: {
  cloudName: string
  uploadPreset: string
  folder?: string | null
}): Promise<VideoHostConfig> {
  const user = auth.currentUser
  if (!user || !user.emailVerified) {
    throw new Error('Sign in with your verified Google leader account to connect video hosting.')
  }
  const checked = validateCloudinaryConfig(input)
  if (!checked.valid) {
    throw new Error(checked.error)
  }

  try {
    await setDoc(doc(db, 'system', 'mediaConfig'), {
      provider: 'cloudinary',
      cloudName: checked.config.cloudName,
      uploadPreset: checked.config.uploadPreset,
      ...(checked.config.folder ? { folder: checked.config.folder } : {}),
      updatedAt: serverTimestamp(),
      updatedBy: user.uid,
    })
    cached = { config: checked.config, fetchedAtMs: Date.now(), uid: user.uid }
    return checked.config
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, MEDIA_CONFIG_PATH)
  }
}

export async function clearVideoHostConfigAsLeader(): Promise<void> {
  const user = auth.currentUser
  if (!user || !user.emailVerified) {
    throw new Error('Sign in with your verified Google leader account to disconnect video hosting.')
  }
  try {
    await deleteDoc(doc(db, 'system', 'mediaConfig'))
    cached = { config: null, fetchedAtMs: Date.now(), uid: user.uid }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, MEDIA_CONFIG_PATH)
  }
}
