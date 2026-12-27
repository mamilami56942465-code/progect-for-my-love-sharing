import { isSafeMediaUrl } from './mediaUtils'

export interface ClassicalTrack {
  id: string
  title: string
  composer: string
  mood: string
  source: 'synth' | 'audio'
  /** Safe https:// audio URL for uploaded/linked tracks. Unused for built-in synth tracks. */
  audioUrl?: string | null
  storagePath?: string | null
  durationSec?: number | null
  addedByName?: string | null
  addedByUid?: string | null
  isBuiltIn?: boolean
  createdAtMs: number
}

export const BUILT_IN_CLASSICAL_TRACKS: ReadonlyArray<ClassicalTrack> = [
  {
    id: 'canon-in-d',
    title: 'Canon in D',
    composer: 'Pachelbel · Soft Piano',
    mood: 'Warm & joyful',
    source: 'synth',
    durationSec: 64,
    isBuiltIn: true,
    createdAtMs: Date.UTC(2026, 0, 1),
  },
  {
    id: 'clair-de-lune',
    title: 'Clair de Lune',
    composer: 'Debussy-style · Gentle Keys',
    mood: 'Calm & reflective',
    source: 'synth',
    durationSec: 72,
    isBuiltIn: true,
    createdAtMs: Date.UTC(2026, 0, 2),
  },
  {
    id: 'prelude-in-c',
    title: 'Morning Prelude in C',
    composer: 'Bach-style · Harp & Piano',
    mood: 'Peaceful & bright',
    source: 'synth',
    durationSec: 60,
    isBuiltIn: true,
    createdAtMs: Date.UTC(2026, 0, 3),
  },
  {
    id: 'gymnopedie',
    title: 'Quiet Reflection',
    composer: 'Satie-style · Slow Waltz',
    mood: 'Still & prayerful',
    source: 'synth',
    durationSec: 68,
    isBuiltIn: true,
    createdAtMs: Date.UTC(2026, 0, 4),
  },
  {
    id: 'ode-to-joy',
    title: 'Evening Hymn of Joy',
    composer: 'Beethoven · Warm Strings',
    mood: 'Uplifting fellowship',
    source: 'synth',
    durationSec: 56,
    isBuiltIn: true,
    createdAtMs: Date.UTC(2026, 0, 5),
  },
  {
    id: 'adagio-grace',
    title: 'Still Waters Adagio',
    composer: 'Strings & Celesta',
    mood: 'Gentle evening',
    source: 'synth',
    durationSec: 66,
    isBuiltIn: true,
    createdAtMs: Date.UTC(2026, 0, 6),
  },
]

export const DEFAULT_TODAYS_PLAYLIST_IDS: string[] = [
  'canon-in-d',
  'prelude-in-c',
  'clair-de-lune',
  'gymnopedie',
]

export const AUDIO_LIMITS = {
  maxAudioFileBytes: 8 * 1024 * 1024, // 8 MB compressed classical clip
  titleMaxLength: 100,
  composerMaxLength: 100,
  moodMaxLength: 60,
  maxPlaylistSize: 20,
} as const

export function isAcceptedAudioFile(file: File): boolean {
  const mime = file.type.toLowerCase()
  return [
    'audio/mpeg',
    'audio/mp3',
    'audio/mp4',
    'audio/x-m4a',
    'audio/wav',
    'audio/x-wav',
    'audio/ogg',
    'audio/webm',
  ].includes(mime)
}

export function resolveTrackById(
  trackId: string | null | undefined,
  customTracks: ClassicalTrack[] = [],
): ClassicalTrack | null {
  if (!trackId) return null
  const custom = customTracks.find((t) => t.id === trackId)
  if (custom) {
    if (custom.source === 'audio' && (!custom.audioUrl || !isSafeMediaUrl(custom.audioUrl))) {
      return null
    }
    return custom
  }
  return BUILT_IN_CLASSICAL_TRACKS.find((t) => t.id === trackId) ?? null
}

const PLAYLIST_STORAGE_KEY = 'ls_classical_todays_list_v1'
const CUSTOM_TRACKS_STORAGE_KEY = 'ls_classical_custom_tracks_v1'

export function loadLocalTodaysPlaylistIds(): string[] {
  try {
    const raw = localStorage.getItem(PLAYLIST_STORAGE_KEY)
    if (!raw) return [...DEFAULT_TODAYS_PLAYLIST_IDS]
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return [...DEFAULT_TODAYS_PLAYLIST_IDS]
    return parsed
      .filter((id): id is string => typeof id === 'string' && id.length > 0)
      .slice(0, AUDIO_LIMITS.maxPlaylistSize)
  } catch {
    return [...DEFAULT_TODAYS_PLAYLIST_IDS]
  }
}

export function saveLocalTodaysPlaylistIds(ids: string[]): void {
  try {
    localStorage.setItem(
      PLAYLIST_STORAGE_KEY,
      JSON.stringify(ids.slice(0, AUDIO_LIMITS.maxPlaylistSize)),
    )
  } catch {
    // Ignore private-mode / quota errors
  }
}

export function loadLocalCustomTracks(): ClassicalTrack[] {
  try {
    const raw = localStorage.getItem(CUSTOM_TRACKS_STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter(
        (t): t is ClassicalTrack =>
          Boolean(t && typeof t === 'object' && typeof t.id === 'string' && typeof t.title === 'string'),
      )
      .filter((t) => t.source === 'synth' || (Boolean(t.audioUrl) && isSafeMediaUrl(t.audioUrl ?? '')))
      .slice(0, 30)
  } catch {
    return []
  }
}

export function saveLocalCustomTracks(tracks: ClassicalTrack[]): void {
  try {
    localStorage.setItem(CUSTOM_TRACKS_STORAGE_KEY, JSON.stringify(tracks.slice(0, 30)))
  } catch {
    // Ignore private-mode / quota errors
  }
}
