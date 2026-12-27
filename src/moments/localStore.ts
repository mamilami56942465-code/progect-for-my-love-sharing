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

export function loadLocalSavedMoments(): MomentRecord[] {
  try {
    const raw = localStorage.getItem(LOCAL_MOMENTS_STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as MomentRecord[]).slice(0, 20) : []
  } catch {
    return []
  }
}

export function saveLocalMomentDraft(moment: MomentRecord): void {
  try {
    const existing = loadLocalSavedMoments().filter((m) => m.id !== moment.id)
    localStorage.setItem(LOCAL_MOMENTS_STORAGE_KEY, JSON.stringify([moment, ...existing].slice(0, 20)))
  } catch {
    // Ignore storage quota errors (e.g., large local media)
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
