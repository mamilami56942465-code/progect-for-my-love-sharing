export type MomentCategory =
  | 'worship'
  | 'family'
  | 'outreach'
  | 'testimony'
  | 'campus'
  | 'recap'

export type MomentMediaType = 'photos' | 'video'

export type MomentStatus = 'published' | 'pending' | 'hidden'

export type MomentAuthorKind = 'leader' | 'member' | 'parent' | 'portal'

export type FeedSurface = 'home' | 'reels' | 'for-you' | 'explore' | 'latest' | 'saved'

export type MomentReactionKind = 'amen' | 'love'

export const MOMENT_CATEGORIES: ReadonlyArray<{
  id: MomentCategory
  label: string
  amharic: string
}> = [
  { id: 'worship', label: 'Worship', amharic: 'አምልኮ' },
  { id: 'family', label: 'Family Meetup', amharic: 'ቤተሰብ' },
  { id: 'outreach', label: 'Outreach', amharic: 'አገልግሎት' },
  { id: 'testimony', label: 'Testimony', amharic: 'ምስክርነት' },
  { id: 'campus', label: 'Campus', amharic: 'ግቢ' },
  { id: 'recap', label: 'Recaps', amharic: 'ማጠቃለያ' },
]

export const MOMENT_CATEGORY_MAP: Record<MomentCategory, { label: string; amharic: string }> = {
  worship: { label: 'Worship', amharic: 'አምልኮ' },
  family: { label: 'Family Meetup', amharic: 'ቤተሰብ' },
  outreach: { label: 'Outreach', amharic: 'አገልግሎት' },
  testimony: { label: 'Testimony', amharic: 'ምስክርነት' },
  campus: { label: 'Campus', amharic: 'ግቢ' },
  recap: { label: 'Recaps', amharic: 'ማጠቃለያ' },
}

// Synchronized verbatim with firebase-blueprint.json & firestore.rules
export const MOMENT_LIMITS = {
  idMaxLength: 128,
  titleMinLength: 1,
  titleMaxLength: 120,
  captionMaxLength: 600,
  familyLabelMaxLength: 60,
  authorDisplayNameMinLength: 1,
  authorDisplayNameMaxLength: 100,
  maxMediaItems: 8,
  maxPhotoDimensionPx: 1080,
  maxPhotoFileBytes: 10 * 1024 * 1024, // raw input limit before compression
  maxRawVideoFileBytes: 100 * 1024 * 1024, // raw phone clip accepted before on-device compression
  maxVideoFileBytes: 25 * 1024 * 1024, // 25 MB compressed clip uploaded to Firebase Storage
  storagePathMaxLength: 400,
  urlMaxLength: 1200,
  altMaxLength: 180,
  reportReasonMaxLength: 280,
  recentCandidatePoolLimit: 25,
  evergreenCandidatePoolLimit: 15,
} as const

export interface MomentMediaItem {
  url: string
  storagePath?: string | null
  posterUrl?: string | null
  posterStoragePath?: string | null
  alt: string
  kind: 'image' | 'video'
  durationSec?: number | null
  width?: number | null
  height?: number | null
  focalPosition?: string | null
}

export interface MomentCounters {
  viewCount: number
  completeCount: number
  rewatchCount: number
  skipCount: number
  amenCount: number
  loveCount: number
  saveCount: number
  reportCount: number
}

export interface MomentRecord extends MomentCounters {
  id: string
  title: string
  caption: string
  category: MomentCategory
  eventDate: string // YYYY-MM-DD
  familyLabel: string // e.g. 'Family 1', 'All Families'
  authorDisplayName: string
  authorKind: MomentAuthorKind
  authorUid?: string | null
  authorMemberCode?: string | null
  mediaType: MomentMediaType
  mediaItems: MomentMediaItem[]
  status: MomentStatus
  isShowcase?: boolean
  bgTrackId?: string | null
  bgTrackTitle?: string | null
  createdAtMs: number
  updatedAtMs: number
}

export type TasteSignal =
  | 'complete'
  | 'rewatch'
  | 'amen'
  | 'love'
  | 'save'
  | 'skip'
  | 'show-less'

export interface LocalTasteProfile {
  categories: Partial<Record<MomentCategory, number>>
  mediaTypes: Partial<Record<MomentMediaType, number>>
  families: Record<string, number>
  authors: Record<string, number>
  seenIds: string[]
  seenStoryIds: string[]
  hiddenIds: string[]
  savedIds: string[]
  reactedAmenIds: string[]
  reactedLoveIds: string[]
  lastUpdatedMs: number
}

export interface RankedMomentEntry {
  moment: MomentRecord
  score: number
  reason: string
  isThrowback: boolean
  isColdStart: boolean
}

export interface ViewerContext {
  viewerFamilyLabel?: string | null
  nowMs?: number
}

export interface MomentDraftValidationResult {
  valid: boolean
  errors: string[]
}

export interface MomentReportRecord {
  id: string
  momentId: string
  momentTitle: string
  reason: string
  reporterUid?: string | null
  reporterMemberCode?: string | null
  reporterMemberId?: string | null
  status: 'open' | 'resolved'
  createdAtMs: number
}
