import { createEmptyTasteProfile, decayTasteProfile } from './ranking'
import type { LocalTasteProfile, MomentRecord } from './types'

const TASTE_STORAGE_KEY = 'ls_moments_taste_v1'
const LOCAL_MOMENTS_STORAGE_KEY = 'ls_moments_local_posts_v1'
const SESSION_FLUSHED_KEY = 'ls_moments_flushed_views_v1'

export function loadLocalTasteProfile(nowMs = Date.now()): LocalTasteProfile {
  try {
    const raw = localStorage.getItem(TASTE_STORAGE_KEY)
    if (!raw) return createEmptyTasteProfile(nowMs)
    const parsed = JSON.parse(raw) as Partial<LocalTasteProfile>
    const hydrated: LocalTasteProfile = {
      categories: parsed.categories ?? {},
      mediaTypes: parsed.mediaTypes ?? {},
      families: parsed.families ?? {},
      authors: parsed.authors ?? {},
      seenIds: Array.isArray(parsed.seenIds) ? parsed.seenIds.slice(-300) : [],
      seenStoryIds: Array.isArray(parsed.seenStoryIds) ? parsed.seenStoryIds.slice(-200) : [],
      hiddenIds: Array.isArray(parsed.hiddenIds) ? parsed.hiddenIds.slice(-200) : [],
      savedIds: Array.isArray(parsed.savedIds) ? parsed.savedIds.slice(-300) : [],
      reactedAmenIds: Array.isArray(parsed.reactedAmenIds)
        ? parsed.reactedAmenIds.slice(-400)
        : [],
      reactedLoveIds: Array.isArray(parsed.reactedLoveIds)
        ? parsed.reactedLoveIds.slice(-400)
        : [],
      lastUpdatedMs: typeof parsed.lastUpdatedMs === 'number' ? parsed.lastUpdatedMs : nowMs,
    }
    return decayTasteProfile(hydrated, nowMs)
  } catch {
    return createEmptyTasteProfile(nowMs)
  }
}

export function saveLocalTasteProfile(profile: LocalTasteProfile): void {
  try {
    localStorage.setItem(TASTE_STORAGE_KEY, JSON.stringify(profile))
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

export function resetLocalTastePreferences(existing: LocalTasteProfile): LocalTasteProfile {
  const next: LocalTasteProfile = {
    ...createEmptyTasteProfile(Date.now()),
    savedIds: existing.savedIds,
    reactedAmenIds: existing.reactedAmenIds,
    reactedLoveIds: existing.reactedLoveIds,
  }
  saveLocalTasteProfile(next)
  return next
}

function isPersistableLocalMoment(val: unknown): val is MomentRecord {
  if (!val || typeof val !== 'object') return false
  const m = val as Partial<MomentRecord>
  if (typeof m.id !== 'string' || !m.id.startsWith('local-')) return false
  if (typeof m.title !== 'string' || !Array.isArray(m.mediaItems)) return false
  // Filter out ephemeral blob: URLs that expire across browser reloads
  const usableMedia = m.mediaItems.filter(
    (item) =>
      item &&
      typeof item === 'object' &&
      typeof item.url === 'string' &&
      (item.url.startsWith('https://') || item.url.startsWith('data:image/')),
  )
  return usableMedia.length > 0
}

export function loadLocalSavedMoments(): MomentRecord[] {
  try {
    const raw = localStorage.getItem(LOCAL_MOMENTS_STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter(isPersistableLocalMoment)
      .map((m) => ({
        ...m,
        mediaItems: m.mediaItems.filter(
          (item) =>
            item &&
            typeof item.url === 'string' &&
            (item.url.startsWith('https://') || item.url.startsWith('data:image/')),
        ),
      }))
      .slice(0, 20)
  } catch {
    return []
  }
}

export function saveLocalMomentDraft(moment: MomentRecord): boolean {
  try {
    const existing = loadLocalSavedMoments().filter((m) => m.id !== moment.id)
    localStorage.setItem(LOCAL_MOMENTS_STORAGE_KEY, JSON.stringify([moment, ...existing].slice(0, 20)))
    return true
  } catch {
    // Storage quota full (e.g., too many local data-URL images) or private mode
    return false
  }
}

export function removeLocalMoment(momentId: string): void {
  try {
    const next = loadLocalSavedMoments().filter((m) => m.id !== momentId)
    localStorage.setItem(LOCAL_MOMENTS_STORAGE_KEY, JSON.stringify(next))
  } catch {
    // Ignore storage errors
  }
}

export function clearAllLocalMoments(): void {
  try {
    localStorage.removeItem(LOCAL_MOMENTS_STORAGE_KEY)
    sessionStorage.removeItem(SESSION_FLUSHED_KEY)
  } catch {
    // Ignore storage errors
  }
}

export function hasFlushedMomentMetric(momentId: string): boolean {
  try {
    const raw = sessionStorage.getItem(SESSION_FLUSHED_KEY)
    if (!raw) return false
    const list = JSON.parse(raw) as string[]
    return Array.isArray(list) && list.includes(momentId)
  } catch {
    return false
  }
}

export function markMomentMetricFlushed(momentId: string): void {
  try {
    const raw = sessionStorage.getItem(SESSION_FLUSHED_KEY)
    const list = raw ? (JSON.parse(raw) as string[]) : []
    if (Array.isArray(list) && !list.includes(momentId)) {
      sessionStorage.setItem(SESSION_FLUSHED_KEY, JSON.stringify([...list.slice(-200), momentId]))
    }
  } catch {
    // Ignore storage restrictions
  }
}
