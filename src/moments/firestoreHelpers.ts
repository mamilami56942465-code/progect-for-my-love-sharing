import { Timestamp } from 'firebase/firestore'

/** Build a URL- and Firestore-safe unique document ID with the given prefix. */
export function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10)
  return `${prefix}-${Date.now().toString(36)}-${rand}`.replace(/[^a-zA-Z0-9_-]/g, '')
}

/** Convert a Firestore Timestamp, epoch ms number, or timestamp-like object to milliseconds. */
export function toMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis()
  if (typeof val === 'number' && Number.isFinite(val)) return val
  if (val && typeof val === 'object' && 'seconds' in val) {
    const sec = Number((val as { seconds?: unknown }).seconds)
    if (Number.isFinite(sec)) return sec * 1000
  }
  return Date.now()
}

/** Coerce an unknown numeric value to a non-negative integer, defaulting to 0. */
export function toNonNegInt(val: unknown): number {
  if (typeof val !== 'number' || !Number.isFinite(val) || val < 0) return 0
  return Math.floor(val)
}
