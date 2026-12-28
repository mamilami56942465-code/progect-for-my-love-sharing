import { isSafeMediaUrl } from './mediaUtils'

export type MusicCategory =
  | 'worship'
  | 'praise'
  | 'traditional'
  | 'contemporary'
  | 'prayer'
  | 'choir'
  | 'instrumental'

export type MusicLanguage =
  | 'amharic'
  | 'oromo'
  | 'english'
  | 'tigrinya'
  | 'instrumental'
  | 'other'

export type MusicLicenseStatus =
  | 'built-in'
  | 'public-domain'
  | 'artist-direct'
  | 'authorized-community'
  | 'pending-rights'

export const MUSIC_CATEGORIES: ReadonlyArray<{ id: MusicCategory; label: string; amharic: string }> = [
  { id: 'worship', label: 'Worship', amharic: 'አምልኮ' },
  { id: 'praise', label: 'Praise', amharic: 'ምስጋና' },
  { id: 'traditional', label: 'Traditional', amharic: 'ባህላዊ መዝሙር' },
  { id: 'contemporary', label: 'Contemporary', amharic: 'ዘመናዊ መዝሙር' },
  { id: 'prayer', label: 'Prayer', amharic: 'ጸሎት' },
  { id: 'choir', label: 'Choir', amharic: 'መዘምራን' },
  { id: 'instrumental', label: 'Instrumental', amharic: 'መሳሪያ' },
]

export const MUSIC_LANGUAGES: ReadonlyArray<{ id: MusicLanguage; label: string }> = [
  { id: 'amharic', label: 'Amharic (አማርኛ)' },
  { id: 'oromo', label: 'Afaan Oromo' },
  { id: 'english', label: 'English' },
  { id: 'tigrinya', label: 'Tigrinya (ትግርኛ)' },
  { id: 'instrumental', label: 'Instrumental' },
  { id: 'other', label: 'Other' },
]

export const LICENSE_STATUS_META: Record<
  MusicLicenseStatus,
  { label: string; tone: 'verified' | 'community' | 'neutral' | 'pending' }
> = {
  'built-in': { label: 'Built-in Instrumental', tone: 'verified' },
  'public-domain': { label: 'Public Domain', tone: 'verified' },
  'artist-direct': { label: 'Artist Authorized', tone: 'verified' },
  'authorized-community': { label: 'Ministry Licensed', tone: 'community' },
  'pending-rights': { label: 'Rights Pending', tone: 'pending' },
}

export interface ClassicalTrack {
  id: string
  title: string
  composer: string
  mood: string
  category?: MusicCategory
  language?: MusicLanguage
  licenseStatus?: MusicLicenseStatus
  rightsConfirmed?: boolean
  rightsNote?: string | null
  source: 'synth' | 'audio'
  /** Safe https:// audio URL for uploaded/linked tracks. Unused for built-in synth tracks. */
  audioUrl?: string | null
  storagePath?: string | null
  durationSec?: number | null
  addedByName?: string | null
  addedByUid?: string | null
  isBuiltIn?: boolean
  /** Optional traditional Ethiopian qenet / musical style label for display */
  qenetStyle?: string | null
  /** True for original Ethiopian Qenet worship instrumentals */
  isEthiopianQenet?: boolean
  createdAtMs: number
}

export interface SongSubmissionTemplate {
  id: string
  label: string
  composer: string
  category: MusicCategory
  language: MusicLanguage
  licenseStatus: MusicLicenseStatus
  mood: string
  rightsNote: string
}

export const AMHARIC_SUBMISSION_TEMPLATES: ReadonlyArray<SongSubmissionTemplate> = [
  {
    id: 'tpl-choir',
    label: 'AMUECSF Choir Recording',
    composer: 'AMUECSF Choir',
    category: 'choir',
    language: 'amharic',
    licenseStatus: 'authorized-community',
    mood: 'Fellowship praise',
    rightsNote: 'Recorded by AMUECSF Choir and shared with fellowship leadership approval.',
  },
  {
    id: 'tpl-worship-team',
    label: 'Worship Team Live',
    composer: 'Campus Worship Team',
    category: 'worship',
    language: 'amharic',
    licenseStatus: 'authorized-community',
    mood: 'Prayerful worship',
    rightsNote: 'Live fellowship worship session shared with team permission.',
  },
  {
    id: 'tpl-artist-direct',
    label: 'Partner Gospel Artist',
    composer: '',
    category: 'contemporary',
    language: 'amharic',
    licenseStatus: 'artist-direct',
    mood: 'Uplifting gospel',
    rightsNote: 'Direct written permission received from the artist/ministry for Love Sharing.',
  },
  {
    id: 'tpl-public-domain',
    label: 'Public-Domain Hymn',
    composer: 'Traditional Hymn',
    category: 'traditional',
    language: 'amharic',
    licenseStatus: 'public-domain',
    mood: 'Reverent & timeless',
    rightsNote: 'Public-domain traditional hymn arrangement free for community use.',
  },
]

export const BUILT_IN_ETHIOPIAN_WORSHIP_TRACKS: ReadonlyArray<ClassicalTrack> = [
  {
    id: 'eth-tizita-worship',
    title: 'Tizita Worship (ትዝታ አምልኮ)',
    composer: 'Original · Krar & Warm Pad',
    mood: 'Peaceful Amharic devotion',
    category: 'worship',
    language: 'amharic',
    licenseStatus: 'built-in',
    rightsConfirmed: true,
    rightsNote:
      'Original built-in instrumental inspired by the traditional Ethiopian Tizita Major scale (ቅኝት) — free for Stories, Reels & Moments with 0 KB data.',
    source: 'synth',
    durationSec: 68,
    isBuiltIn: true,
    isEthiopianQenet: true,
    qenetStyle: 'Tizita Major · ትዝታ',
    createdAtMs: Date.UTC(2026, 0, 10),
  },
  {
    id: 'eth-ambassel-prayer',
    title: 'Ambassel Prayer (አምባሰል ጸሎት)',
    composer: 'Original · Begena & Washint',
    mood: 'Quiet dawn prayer',
    category: 'prayer',
    language: 'amharic',
    licenseStatus: 'built-in',
    rightsConfirmed: true,
    rightsNote:
      'Original built-in instrumental inspired by the sacred Ethiopian Ambassel scale (አምባሰል) — free for Stories, Reels & Moments with 0 KB data.',
    source: 'synth',
    durationSec: 74,
    isBuiltIn: true,
    isEthiopianQenet: true,
    qenetStyle: 'Ambassel · አምባሰል',
    createdAtMs: Date.UTC(2026, 0, 11),
  },
  {
    id: 'eth-bati-praise',
    title: 'Bati Praise (ባቲ ምስጋና)',
    composer: 'Original · Krar & Soft Pulse',
    mood: 'Joyful fellowship celebration',
    category: 'praise',
    language: 'amharic',
    licenseStatus: 'built-in',
    rightsConfirmed: true,
    rightsNote:
      'Original built-in instrumental inspired by the uplifting Ethiopian Bati Major scale (ባቲ) — free for Stories, Reels & Moments with 0 KB data.',
    source: 'synth',
    durationSec: 60,
    isBuiltIn: true,
    isEthiopianQenet: true,
    qenetStyle: 'Bati Major · ባቲ',
    createdAtMs: Date.UTC(2026, 0, 12),
  },
  {
    id: 'eth-anchihoye-hymn',
    title: 'Anchihoye Reflection (አንቺሆዬ ዝማሬ)',
    composer: 'Original · Begena & Strings',
    mood: 'Sacred & contemplative',
    category: 'traditional',
    language: 'amharic',
    licenseStatus: 'built-in',
    rightsConfirmed: true,
    rightsNote:
      'Original built-in instrumental inspired by the traditional Ethiopian Anchihoye scale (አንቺሆዬ) — free for Stories, Reels & Moments with 0 KB data.',
    source: 'synth',
    durationSec: 72,
    isBuiltIn: true,
    isEthiopianQenet: true,
    qenetStyle: 'Anchihoye · አንቺሆዬ',
    createdAtMs: Date.UTC(2026, 0, 13),
  },
  {
    id: 'eth-morning-grace',
    title: 'Morning Grace (የማለዳ ጸጋ)',
    composer: 'Original · Tizita Minor & Flute',
    mood: 'Tender testimony & grace',
    category: 'worship',
    language: 'amharic',
    licenseStatus: 'built-in',
    rightsConfirmed: true,
    rightsNote:
      'Original built-in instrumental inspired by the Ethiopian Tizita Minor scale (ትዝታ ማይነር) — free for Stories, Reels & Moments with 0 KB data.',
    source: 'synth',
    durationSec: 66,
    isBuiltIn: true,
    isEthiopianQenet: true,
    qenetStyle: 'Tizita Minor · ትዝታ',
    createdAtMs: Date.UTC(2026, 0, 14),
  },
  {
    id: 'eth-fellowship-pad',
    title: 'Fellowship Worship Pad (የህብረት አምልኮ)',
    composer: 'Original · Ambient Worship Keys',
    mood: 'Warm Scripture & reflection',
    category: 'contemporary',
    language: 'amharic',
    licenseStatus: 'built-in',
    rightsConfirmed: true,
    rightsNote:
      'Original built-in ambient worship pad created for Scripture overlays, testimonies, and calm fellowship Stories.',
    source: 'synth',
    durationSec: 70,
    isBuiltIn: true,
    isEthiopianQenet: true,
    qenetStyle: 'Worship Pad · አምልኮ',
    createdAtMs: Date.UTC(2026, 0, 15),
  },
]

export const BUILT_IN_CLASSICAL_TRACKS: ReadonlyArray<ClassicalTrack> = [
  ...BUILT_IN_ETHIOPIAN_WORSHIP_TRACKS,
  {
    id: 'canon-in-d',
    title: 'Canon in D',
    composer: 'Pachelbel · Soft Piano',
    mood: 'Warm & joyful',
    category: 'instrumental',
    language: 'instrumental',
    licenseStatus: 'built-in',
    rightsConfirmed: true,
    rightsNote: 'Original built-in instrumental arrangement — free for fellowship Stories & Reels.',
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
    category: 'prayer',
    language: 'instrumental',
    licenseStatus: 'built-in',
    rightsConfirmed: true,
    rightsNote: 'Original built-in instrumental arrangement — free for fellowship Stories & Reels.',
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
    category: 'worship',
    language: 'instrumental',
    licenseStatus: 'built-in',
    rightsConfirmed: true,
    rightsNote: 'Original built-in instrumental arrangement — free for fellowship Stories & Reels.',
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
    category: 'prayer',
    language: 'instrumental',
    licenseStatus: 'built-in',
    rightsConfirmed: true,
    rightsNote: 'Original built-in instrumental arrangement — free for fellowship Stories & Reels.',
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
    category: 'praise',
    language: 'instrumental',
    licenseStatus: 'built-in',
    rightsConfirmed: true,
    rightsNote: 'Original built-in instrumental arrangement — free for fellowship Stories & Reels.',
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
    category: 'worship',
    language: 'instrumental',
    licenseStatus: 'built-in',
    rightsConfirmed: true,
    rightsNote: 'Original built-in instrumental arrangement — free for fellowship Stories & Reels.',
    source: 'synth',
    durationSec: 66,
    isBuiltIn: true,
    createdAtMs: Date.UTC(2026, 0, 6),
  },
]

export const DEFAULT_TODAYS_PLAYLIST_IDS: string[] = [
  'eth-tizita-worship',
  'eth-ambassel-prayer',
  'eth-bati-praise',
  'canon-in-d',
]

export const AUDIO_LIMITS = {
  maxAudioFileBytes: 8 * 1024 * 1024, // 8 MB compressed clip
  titleMaxLength: 100,
  composerMaxLength: 100,
  moodMaxLength: 60,
  rightsNoteMaxLength: 240,
  maxPlaylistSize: 20,
  defaultClipDurationSec: 15,
  minClipDurationSec: 5,
  maxClipDurationSec: 60,
} as const

const ACCEPTED_AUDIO_MIMES = new Set([
  'audio/mpeg',
  'audio/mp3',
  'audio/mp4',
  'audio/m4a',
  'audio/x-m4a',
  'audio/mp4a-latm',
  'audio/aac',
  'audio/x-aac',
  'audio/wav',
  'audio/x-wav',
  'audio/wave',
  'audio/ogg',
  'audio/webm',
  'audio/opus',
])

const ACCEPTED_AUDIO_EXTS = new Set(['mp3', 'm4a', 'mp4', 'aac', 'wav', 'ogg', 'oga', 'webm', 'opus'])

export function isAcceptedAudioFile(file: File): boolean {
  const mime = (file.type || '').toLowerCase().trim()
  if (mime && ACCEPTED_AUDIO_MIMES.has(mime)) return true
  const ext = (file.name || '').split('.').pop()?.toLowerCase().trim() ?? ''
  if (!mime || mime === 'application/octet-stream') {
    return ACCEPTED_AUDIO_EXTS.has(ext)
  }
  return ACCEPTED_AUDIO_EXTS.has(ext) && mime.startsWith('audio/')
}

export function formatTimeSec(totalSec: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(totalSec) ? totalSec : 0))
  const m = Math.floor(safe / 60)
  const s = safe % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

export function formatClipRange(startSec?: number | null, durationSec?: number | null): string | null {
  const start = typeof startSec === 'number' && Number.isFinite(startSec) ? Math.max(0, Math.floor(startSec)) : 0
  const dur = typeof durationSec === 'number' && Number.isFinite(durationSec) ? Math.max(0, Math.floor(durationSec)) : 0
  if (dur <= 0 && start <= 0) return null
  if (dur > 0) return `${formatTimeSec(start)} – ${formatTimeSec(start + dur)}`
  return `from ${formatTimeSec(start)}`
}

export interface TrackFilterCriteria {
  query?: string
  category?: MusicCategory | 'all'
  language?: MusicLanguage | 'all'
}

export function filterMusicTracks(
  tracks: ReadonlyArray<ClassicalTrack>,
  criteria: TrackFilterCriteria,
): ClassicalTrack[] {
  const q = (criteria.query ?? '').trim().toLowerCase()
  const cat = criteria.category ?? 'all'
  const lang = criteria.language ?? 'all'

  return tracks.filter((track) => {
    if (cat !== 'all' && (track.category ?? 'instrumental') !== cat) return false
    if (lang !== 'all' && (track.language ?? 'instrumental') !== lang) return false
    if (!q) return true
    const haystack = [
      track.title,
      track.composer,
      track.mood,
      track.category ?? '',
      track.language ?? '',
      track.qenetStyle ?? '',
      track.addedByName ?? '',
    ]
      .join(' ')
      .toLowerCase()
    return haystack.includes(q)
  })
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
