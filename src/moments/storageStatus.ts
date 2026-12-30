import { FIREBASE_PROJECT_ID, FIREBASE_STORAGE_BUCKET } from '../firebase/config'
import { MOMENT_LIMITS } from './types'

export interface StorageAvailability {
  available: boolean
  reason?: 'not-enabled'
}

const CACHE_TTL_MS = 5 * 60 * 1000
let cachedResult: { value: StorageAvailability; checkedAtMs: number } | null = null

export function clearStorageAvailabilityCache(): void {
  cachedResult = null
}

/**
 * Lightweight read-only preflight check against Firebase Storage's bucket endpoint.
 * - HTTP 404 means the Cloud Storage bucket is not provisioned/enabled on this project.
 * - HTTP 200/401/403 means the bucket exists (rules just gate listing).
 * - Network/timeout failures fail open so transient offline states don't falsely disable uploads.
 */
export async function checkFirebaseStorageAvailability(options?: {
  force?: boolean
  fetchImpl?: typeof fetch
}): Promise<StorageAvailability> {
  const bucket = (FIREBASE_STORAGE_BUCKET ?? '').trim()
  if (!bucket) {
    return { available: false, reason: 'not-enabled' }
  }

  const now = Date.now()
  if (!options?.force && cachedResult && now - cachedResult.checkedAtMs < CACHE_TTL_MS) {
    return cachedResult.value
  }

  const fetchFn = options?.fetchImpl ?? (typeof fetch === 'function' ? fetch : null)
  if (!fetchFn) {
    return { available: true }
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 4000)

  try {
    const res = await fetchFn(
      `https://firebasestorage.googleapis.com/v0/b/${encodeURIComponent(bucket)}/o?maxResults=1`,
      {
        method: 'GET',
        signal: controller.signal,
      },
    )
    const value: StorageAvailability =
      res.status === 404 ? { available: false, reason: 'not-enabled' } : { available: true }
    cachedResult = { value, checkedAtMs: now }
    return value
  } catch {
    return { available: true }
  } finally {
    clearTimeout(timer)
  }
}

export function storageNotEnabledMessage(kind: 'video' | 'audio' | 'photo'): string {
  const noun = kind === 'video' ? 'Direct video uploads' : kind === 'audio' ? 'Direct audio uploads' : 'Cloud photo uploads'
  const alt =
    kind === 'video'
      ? 'You can share a video right now by pasting a direct https:// video link (.mp4, .webm, or .mov), or switch to Photos + Music (100% free).'
      : kind === 'audio'
        ? 'You can paste a direct https:// audio link or save locally instead.'
        : 'Use the standard Photos option (saved free in Firestore).'
  return `${noun} are unavailable because Firebase Cloud Storage is not enabled on ${FIREBASE_PROJECT_ID} (Firebase returned 404 — enabling Storage requires a Blaze plan in Firebase Console). ${alt}`
}

/**
 * Translates Firebase Storage SDK errors — including the notorious `storage/unknown`
 * wrapper emitted on HTTP 404 missing buckets — into clear, plain-English messages.
 * Returns null if the error is not a Firebase Storage error.
 */
export function translateStorageUploadError(
  error: unknown,
  kind: 'video' | 'audio' | 'photo',
): string | null {
  const code =
    error && typeof error === 'object' && 'code' in error
      ? String((error as { code?: unknown }).code ?? '').toLowerCase()
      : ''
  const msg = error instanceof Error ? error.message.toLowerCase() : String(error ?? '').toLowerCase()
  const serverResponse =
    error && typeof error === 'object' && 'customData' in error
      ? String((error as { customData?: { serverResponse?: unknown } }).customData?.serverResponse ?? '').toLowerCase()
      : ''

  const looksLikeStorage =
    code.startsWith('storage/') ||
    msg.includes('firebase storage') ||
    msg.includes('storage/') ||
    msg.includes('error payload for server response')

  if (!looksLikeStorage) return null

  const indicatesMissingBucket =
    code.includes('storage/bucket-not-found') ||
    code.includes('storage/project-not-found') ||
    code.includes('storage/object-not-found') ||
    (code.includes('storage/unknown') &&
      (serverResponse.includes('404') ||
        serverResponse.includes('not found') ||
        serverResponse.includes('does not exist') ||
        serverResponse === '')) ||
    msg.includes('bucket-not-found') ||
    msg.includes('error payload for server response') ||
    msg.includes('not found')

  if (indicatesMissingBucket) {
    return storageNotEnabledMessage(kind)
  }

  if (
    code.includes('storage/unauthorized') ||
    code.includes('storage/unauthenticated') ||
    serverResponse.includes('403') ||
    msg.includes('unauthorized')
  ) {
    return kind === 'audio'
      ? 'Audio uploads need the updated Firebase Storage rules enabled in Firebase Console. You can also paste an https:// audio link or save locally.'
      : 'Firebase Storage rules need to be enabled in Firebase Console before cloud file uploads can complete. You can also use Photos + Music or paste an https:// video link.'
  }

  if (code.includes('storage/quota-exceeded') || msg.includes('quota-exceeded')) {
    return 'Cloud storage quota is full right now. Try a smaller file or paste an https:// link.'
  }

  if (code.includes('storage/retry-limit-exceeded') || code.includes('storage/canceled')) {
    return 'Upload was interrupted by the network. Please check your connection and retry.'
  }

  return storageNotEnabledMessage(kind)
}

/** Validate a user-supplied external HTTPS video link before storing in Firestore. */
export function validateExternalVideoUrl(
  rawUrl: string,
): { valid: true; url: string } | { valid: false; error: string } {
  const trimmed = rawUrl.trim()
  if (!trimmed) {
    return { valid: false, error: 'Paste a direct https:// video link first.' }
  }
  if (trimmed.length > MOMENT_LIMITS.urlMaxLength) {
    return {
      valid: false,
      error: `Video link must be ${MOMENT_LIMITS.urlMaxLength} characters or fewer.`,
    }
  }
  if (/\s/.test(trimmed)) {
    return { valid: false, error: 'Video link cannot contain spaces.' }
  }
  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    return { valid: false, error: 'Enter a valid https:// video URL (for example, ending in .mp4).' }
  }
  if (parsed.protocol !== 'https:') {
    return { valid: false, error: 'Video link must start with https:// for security.' }
  }
  if (parsed.username || parsed.password) {
    return { valid: false, error: 'Video link cannot include embedded usernames or passwords.' }
  }
  return { valid: true, url: trimmed }
}
