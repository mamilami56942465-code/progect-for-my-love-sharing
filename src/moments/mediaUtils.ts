import { MOMENT_LIMITS, type MomentCategory, type MomentDraftValidationResult } from './types'

export interface MomentDraftInput {
  title: string
  caption: string
  category: MomentCategory
  eventDate: string
  familyLabel: string
  authorDisplayName: string
  mediaType: 'photos' | 'video'
  fileCount: number
  videoSizeBytes?: number
}

const VALID_CATEGORIES = new Set<MomentCategory>([
  'worship',
  'family',
  'outreach',
  'testimony',
  'campus',
  'recap',
])

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const SAFE_DATA_IMAGE_RE = /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/

export function isValidFirestoreImageDataUrl(url: string): boolean {
  if (typeof url !== 'string' || url.length < 30 || url.length > 220_000) return false
  if (
    !(
      url.startsWith('data:image/webp;base64,') ||
      url.startsWith('data:image/jpeg;base64,') ||
      url.startsWith('data:image/png;base64,')
    )
  ) {
    return false
  }
  return SAFE_DATA_IMAGE_RE.test(url)
}

const utf8Encoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null

/**
 * Computes UTF-8 byte length matching Firestore Security Rules `string.size()`.
 * Important for Amharic (Ethiopic) text where each character is 3 UTF-8 bytes.
 */
export function getUtf8ByteLength(str: string): number {
  if (!str) return 0
  if (utf8Encoder) return utf8Encoder.encode(str).length
  return unescape(encodeURIComponent(str)).length
}

/**
 * Safely truncates a string without splitting UTF-16 surrogate pairs so its UTF-8
 * byte length is guaranteed to be <= maxBytes (matching Firestore Rules `size()`).
 */
export function truncateToUtf8Bytes(str: string, maxBytes: number): string {
  if (!str || maxBytes <= 0) return ''
  if (getUtf8ByteLength(str) <= maxBytes) return str
  let out = ''
  let bytes = 0
  for (const ch of str) {
    const chBytes = getUtf8ByteLength(ch)
    if (bytes + chBytes > maxBytes) break
    out += ch
    bytes += chBytes
  }
  return out
}

/**
 * Pure helper for calculating a safe per-slide base64 byte budget so 1–8 photos
 * always stay comfortably beneath Firestore's 780 KB rule cap (and 1 MB hard limit).
 */
export function computePerSlideByteBudget(fileCount: number, totalBudgetBytes = 700_000): number {
  const safeCount = Math.max(1, Math.min(MOMENT_LIMITS.maxMediaItems, Math.floor(fileCount)))
  const perSlide = Math.floor(totalBudgetBytes / safeCount)
  return Math.max(55_000, Math.min(185_000, perSlide))
}

/**
 * Derives a concise title from a caption when a user posts Instagram-style
 * with just a caption and no separate headline.
 */
export function deriveTitleFromCaption(caption: string, fallback = 'Fellowship Moment'): string {
  const clean = caption.trim().replace(/\s+/g, ' ')
  if (!clean) return fallback
  const firstLine = clean.split(/[.!?\n]/)[0]?.trim() || clean
  if (firstLine.length <= 64) return firstLine
  return `${firstLine.slice(0, 61).trimEnd()}…`
}

/**
 * Pure reorder helper for multi-photo composer preview arrays.
 */
export function reorderItems<T>(items: ReadonlyArray<T>, fromIndex: number, toIndex: number): T[] {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= items.length ||
    toIndex >= items.length ||
    fromIndex === toIndex
  ) {
    return [...items]
  }
  const next = [...items]
  const [moved] = next.splice(fromIndex, 1)
  next.splice(toIndex, 0, moved)
  return next
}

export function isValidIsoCalendarDate(dateStr: string): boolean {
  if (!ISO_DATE_RE.test(dateStr)) return false
  const [y, m, d] = dateStr.split('-').map(Number)
  if (!y || !m || !d || m < 1 || m > 12 || d < 1 || d > 31) return false
  const parsed = new Date(Date.UTC(y, m - 1, d))
  return (
    parsed.getUTCFullYear() === y &&
    parsed.getUTCMonth() === m - 1 &&
    parsed.getUTCDate() === d
  )
}

/**
 * Only permit https:// URLs from Firestore (plus same-origin relative paths for bundled assets).
 * Blocks javascript:, vbscript:, arbitrary data:, and malformed strings.
 */
export function isSafeMediaUrl(url: string, allowRelative = false): boolean {
  if (typeof url !== 'string') return false
  const trimmed = url.trim()
  if (!trimmed || trimmed.length > MOMENT_LIMITS.urlMaxLength) return false
  if (allowRelative && trimmed.startsWith('/') && !trimmed.startsWith('//')) return true
  try {
    const parsed = new URL(trimmed)
    return parsed.protocol === 'https:'
  } catch {
    return false
  }
}

export function validateMomentDraft(input: MomentDraftInput): MomentDraftValidationResult {
  const errors: string[] = []
  const title = input.title.trim()
  const caption = input.caption.trim()
  const familyLabel = input.familyLabel.trim()
  const authorName = input.authorDisplayName.trim()

  if (title.length < MOMENT_LIMITS.titleMinLength) {
    errors.push('Please add a short title.')
  } else if (title.length > MOMENT_LIMITS.titleMaxLength) {
    errors.push(`Title must be ${MOMENT_LIMITS.titleMaxLength} characters or less.`)
  }

  if (caption.length > MOMENT_LIMITS.captionMaxLength) {
    errors.push(`Caption must be ${MOMENT_LIMITS.captionMaxLength} characters or less.`)
  }

  if (!VALID_CATEGORIES.has(input.category)) {
    errors.push('Select a valid category.')
  }

  if (!isValidIsoCalendarDate(input.eventDate)) {
    errors.push('Enter a valid calendar date (YYYY-MM-DD).')
  }

  if (familyLabel.length > MOMENT_LIMITS.familyLabelMaxLength) {
    errors.push(`Family label must be ${MOMENT_LIMITS.familyLabelMaxLength} characters or less.`)
  }

  if (authorName.length < MOMENT_LIMITS.authorDisplayNameMinLength) {
    errors.push('Add your display name.')
  } else if (authorName.length > MOMENT_LIMITS.authorDisplayNameMaxLength) {
    errors.push(`Name must be ${MOMENT_LIMITS.authorDisplayNameMaxLength} characters or less.`)
  }

  if (input.fileCount <= 0) {
    errors.push(
      input.mediaType === 'photos'
        ? 'Select at least 1 photo.'
        : 'Select a short video clip (MP4 or WebM).',
    )
  } else if (input.mediaType === 'photos' && input.fileCount > MOMENT_LIMITS.maxMediaItems) {
    errors.push(`You can upload up to ${MOMENT_LIMITS.maxMediaItems} photos per moment.`)
  } else if (input.mediaType === 'video' && input.fileCount > 1) {
    errors.push('Upload 1 short video clip per moment.')
  }

  if (
    input.mediaType === 'video' &&
    typeof input.videoSizeBytes === 'number' &&
    input.videoSizeBytes > MOMENT_LIMITS.maxVideoFileBytes
  ) {
    errors.push('Video clip must be 25 MB or smaller.')
  }

  return {
    valid: errors.length === 0,
    errors,
  }
}

export function isAcceptedImageFile(file: File): boolean {
  const mime = (file.type || '').toLowerCase()
  if (['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(mime)) return true
  if (!mime || mime === 'application/octet-stream') {
    const ext = file.name.split('.').pop()?.toLowerCase() || ''
    return ['jpg', 'jpeg', 'png', 'webp'].includes(ext)
  }
  return false
}

export function isAcceptedVideoFile(file: File): boolean {
  return ['video/mp4', 'video/webm', 'video/quicktime'].includes(file.type.toLowerCase())
}

export interface CompressedImageResult {
  blob: Blob
  width: number
  height: number
  contentType: string
  extension: string
}

export interface FirestoreCompressedImageResult {
  dataUrl: string
  width: number
  height: number
  contentType: 'image/webp' | 'image/jpeg' | 'image/png'
  bytes: number
}

const FS_MEDIA_REF_RE = /^fs-media:\/\/[a-zA-Z0-9_-]+\/[0-7]$/

export function isSafeFirestoreMediaRef(url: string): boolean {
  return typeof url === 'string' && url.length >= 14 && url.length <= 160 && FS_MEDIA_REF_RE.test(url)
}

export function isSafeMomentMediaUrl(url: string, allowRelative = false): boolean {
  if (isSafeFirestoreMediaRef(url)) return true
  if (isSafeMediaUrl(url, allowRelative)) return true
  return false
}

export function parseFirestoreMediaRef(ref: string): { momentId: string; slideIndex: number } | null {
  if (!isSafeFirestoreMediaRef(ref)) return null
  const body = ref.slice('fs-media://'.length)
  const slashIdx = body.lastIndexOf('/')
  if (slashIdx <= 0) return null
  const momentId = body.slice(0, slashIdx)
  const slideIndex = Number(body.slice(slashIdx + 1))
  if (!Number.isInteger(slideIndex) || slideIndex < 0 || slideIndex > 7) return null
  return { momentId, slideIndex }
}

export interface MomentMediaSlidePayloadLike {
  dataUrl: string
  width?: number | null
  height?: number | null
  contentType?: string
}

export interface MomentPayloadValidationInput {
  momentId: string
  authorUid: string
  title: string
  caption: string
  category: string
  eventDate: string
  familyLabel: string
  authorDisplayName: string
  authorKind: string
  mediaType: 'photos' | 'video'
  mediaUrls: string[]
  slides?: MomentMediaSlidePayloadLike[]
  totalBytes?: number
  bgTrackId?: string | null
  bgTrackTitle?: string | null
  bgTrackArtist?: string | null
  bgTrackStartSec?: number | null
  bgTrackDurationSec?: number | null
}

/**
 * Pure pre-write validator mirroring firestore.rules (`isValidMoment` + `isValidMomentMedia`)
 * so schema/size issues fail immediately with a crystal-clear actionable message instead of
 * an opaque server permission-denied error.
 */
export function validateMomentFirestorePayloads(
  input: MomentPayloadValidationInput,
): MomentDraftValidationResult {
  const errors: string[] = []
  const idRe = /^[a-zA-Z0-9_-]{1,128}$/

  if (!idRe.test(input.momentId)) errors.push('Invalid post ID format.')
  if (!idRe.test(input.authorUid)) errors.push('Invalid signed-in account ID. Please sign in again.')
  if (!input.title.trim() || getUtf8ByteLength(input.title) > 360) {
    errors.push(`Post title must be 1–${MOMENT_LIMITS.titleMaxLength} characters.`)
  }
  if (getUtf8ByteLength(input.caption) > 1800) {
    errors.push(`Caption must be ${MOMENT_LIMITS.captionMaxLength} characters or less.`)
  }
  if (!VALID_CATEGORIES.has(input.category as MomentCategory)) {
    errors.push('Invalid post category selected.')
  }
  if (!ISO_DATE_RE.test(input.eventDate) || !isValidIsoCalendarDate(input.eventDate)) {
    errors.push('Invalid event date (expected YYYY-MM-DD).')
  }
  if (getUtf8ByteLength(input.familyLabel) > 180) {
    errors.push(`Family label must be ${MOMENT_LIMITS.familyLabelMaxLength} characters or less.`)
  }
  if (!input.authorDisplayName.trim() || getUtf8ByteLength(input.authorDisplayName) > 300) {
    errors.push('Display name is required before publishing.')
  }
  if (!['leader', 'member', 'parent', 'portal'].includes(input.authorKind)) {
    errors.push('Invalid author type.')
  }
  if (input.mediaUrls.length < 1 || input.mediaUrls.length > MOMENT_LIMITS.maxMediaItems) {
    errors.push(`A post must contain between 1 and ${MOMENT_LIMITS.maxMediaItems} media items.`)
  } else if (!isSafeMomentMediaUrl(input.mediaUrls[0])) {
    errors.push('The first media item URL is invalid or unsafe.')
  }

  if (input.bgTrackId && !idRe.test(input.bgTrackId)) {
    errors.push('Selected music track ID is invalid.')
  }
  if (input.bgTrackTitle && getUtf8ByteLength(input.bgTrackTitle) > 300) {
    errors.push('Music title is too long (max 100 characters).')
  }
  if (input.bgTrackArtist && getUtf8ByteLength(input.bgTrackArtist) > 300) {
    errors.push('Music artist is too long (max 100 characters).')
  }
  if (input.bgTrackStartSec != null && !Number.isInteger(input.bgTrackStartSec)) {
    errors.push('Music start offset must be a whole number of seconds.')
  }
  if (input.bgTrackDurationSec != null && !Number.isInteger(input.bgTrackDurationSec)) {
    errors.push('Music clip duration must be a whole number of seconds.')
  }

  if (input.slides && input.slides.length > 0) {
    if (input.slides.length > MOMENT_LIMITS.maxMediaItems) {
      errors.push(`Too many photos (${input.slides.length}). Maximum is ${MOMENT_LIMITS.maxMediaItems}.`)
    }
    let computedTotal = 0
    input.slides.forEach((slide, idx) => {
      if (!isValidFirestoreImageDataUrl(slide.dataUrl)) {
        errors.push(`Photo ${idx + 1} could not be encoded cleanly (must be compressed WebP/JPEG/PNG under 220 KB).`)
      }
      computedTotal += slide.dataUrl.length
      if (slide.width != null && (!Number.isInteger(slide.width) || slide.width < 1 || slide.width > 1200)) {
        errors.push(`Photo ${idx + 1} has an invalid width (${String(slide.width)}).`)
      }
      if (slide.height != null && (!Number.isInteger(slide.height) || slide.height < 1 || slide.height > 1200)) {
        errors.push(`Photo ${idx + 1} has an invalid height (${String(slide.height)}).`)
      }
      if (slide.contentType && !['image/webp', 'image/jpeg', 'image/png'].includes(slide.contentType)) {
        errors.push(`Photo ${idx + 1} has an unsupported format (${slide.contentType}).`)
      }
    })
    const reportedTotal = input.totalBytes ?? computedTotal
    if (!Number.isInteger(reportedTotal) || reportedTotal <= 0 || reportedTotal > 780_000) {
      errors.push(
        `Combined photo size (${formatBytesLabel(reportedTotal)}) exceeds the 760 KB free-tier post limit. Try fewer photos.`,
      )
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  }
}

export interface StoryPayloadValidationInput {
  storyId: string
  authorUid: string
  authorDisplayName: string
  familyLabel: string
  mediaUrl: string
  dataUrl: string
  width?: number | null
  height?: number | null
  contentType?: string
  totalBytes: number
  caption?: string | null
  textOverlay?: string | null
  textColor?: string | null
  textPosition?: string | null
  bgTrackId?: string | null
  bgTrackTitle?: string | null
  bgTrackArtist?: string | null
  bgTrackStartSec?: number | null
  bgTrackDurationSec?: number | null
  expiresAtMs: number
  nowMs?: number
}

/**
 * Pure pre-write validator mirroring firestore.rules (`isValidStory` + `isValidStoryMedia`)
 * so schema, UTF-8 byte length, photo size, or phone clock-skew issues fail with an explicit message.
 */
export function validateStoryFirestorePayloads(
  input: StoryPayloadValidationInput,
): MomentDraftValidationResult {
  const errors: string[] = []
  const idRe = /^[a-zA-Z0-9_-]{1,128}$/
  const fsStoryRe = /^fs-story:\/\/[a-zA-Z0-9_-]+$/

  if (!idRe.test(input.storyId)) errors.push('Invalid Story ID format.')
  if (!idRe.test(input.authorUid)) errors.push('Invalid signed-in account ID. Please sign in again.')
  if (!input.authorDisplayName.trim() || getUtf8ByteLength(input.authorDisplayName) > 300) {
    errors.push('Display name is required before posting a Story.')
  }
  if (getUtf8ByteLength(input.familyLabel) > 180) {
    errors.push('Family label is too long for a Story.')
  }
  if (!(fsStoryRe.test(input.mediaUrl) || isSafeMediaUrl(input.mediaUrl))) {
    errors.push('Story photo reference is invalid.')
  }
  if (!isValidFirestoreImageDataUrl(input.dataUrl)) {
    errors.push('Story photo could not be compressed under 220 KB (WebP/JPEG/PNG).')
  }
  if (input.width != null && (!Number.isInteger(input.width) || input.width < 1 || input.width > 1200)) {
    errors.push(`Story photo width is invalid (${String(input.width)}).`)
  }
  if (input.height != null && (!Number.isInteger(input.height) || input.height < 1 || input.height > 1200)) {
    errors.push(`Story photo height is invalid (${String(input.height)}).`)
  }
  if (input.contentType && !['image/webp', 'image/jpeg', 'image/png'].includes(input.contentType)) {
    errors.push(`Unsupported Story photo format (${input.contentType}).`)
  }
  if (!Number.isInteger(input.totalBytes) || input.totalBytes <= 0 || input.totalBytes > 240_000) {
    errors.push(
      `Story photo size (${formatBytesLabel(input.totalBytes)}) exceeds the 240 KB free-tier limit.`,
    )
  }
  if (input.caption && getUtf8ByteLength(input.caption) > 660) {
    errors.push('Story caption is too long.')
  }
  if (input.textOverlay && getUtf8ByteLength(input.textOverlay) > 540) {
    errors.push('Story overlay text is too long.')
  }
  if (input.textColor && getUtf8ByteLength(input.textColor) > 24) {
    errors.push('Invalid Story text color.')
  }
  if (input.textPosition && !['top', 'center', 'bottom'].includes(input.textPosition)) {
    errors.push('Invalid Story text position.')
  }
  if (input.bgTrackId && !idRe.test(input.bgTrackId)) {
    errors.push('Selected music track ID is invalid.')
  }
  if (input.bgTrackTitle && getUtf8ByteLength(input.bgTrackTitle) > 300) {
    errors.push('Music title is too long.')
  }
  if (input.bgTrackArtist && getUtf8ByteLength(input.bgTrackArtist) > 300) {
    errors.push('Music artist is too long.')
  }
  if (input.bgTrackStartSec != null && !Number.isInteger(input.bgTrackStartSec)) {
    errors.push('Music start offset must be a whole number of seconds.')
  }
  if (input.bgTrackDurationSec != null && !Number.isInteger(input.bgTrackDurationSec)) {
    errors.push('Music clip duration must be a whole number of seconds.')
  }
  const refNow = input.nowMs ?? Date.now()
  if (!Number.isFinite(input.expiresAtMs) || input.expiresAtMs <= refNow) {
    errors.push('Story expiration time must be in the future. Please check your device date and time.')
  }

  return {
    valid: errors.length === 0,
    errors,
  }
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result ?? ''))
    reader.onerror = () => reject(new Error('Could not encode compressed photo.'))
    reader.readAsDataURL(blob)
  })
}

function encodeCanvasBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((result) => resolve(result), mimeType, quality)
  })
}

function normalizeDataUrlPrefix(
  dataUrl: string,
  blobType: string,
): 'image/webp' | 'image/jpeg' | 'image/png' | null {
  if (dataUrl.startsWith('data:image/webp;base64,')) return 'image/webp'
  if (dataUrl.startsWith('data:image/jpeg;base64,')) return 'image/jpeg'
  if (dataUrl.startsWith('data:image/png;base64,')) return 'image/png'
  if (blobType === 'image/webp' || blobType === 'image/jpeg' || blobType === 'image/png') {
    return blobType
  }
  return null
}

/**
 * Adaptive on-device photo compression for free zero-card Firestore photo storage.
 * Guarantees valid WebP/JPEG data URLs and integer dimensions <= 1200px, and shrinks
 * aggressively all the way to 220px/0.16 if needed so 6–8 detailed phone photos never
 * overflow Firestore's 780 KB rule cap.
 */
export async function compressImageForFirestore(
  file: File,
  maxBase64Bytes = 180_000,
): Promise<FirestoreCompressedImageResult> {
  if (!isAcceptedImageFile(file)) {
    throw new Error('Only JPG, PNG, and WebP photos are supported.')
  }
  if (file.size > MOMENT_LIMITS.maxPhotoFileBytes) {
    throw new Error('Each photo must be 10 MB or smaller before compression.')
  }

  const objectUrl = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error('Could not read the selected photo.'))
      el.src = objectUrl
    })

    const dimensions = [840, 680, 560, 440, 360, 280, 220]
    const qualities = [0.76, 0.62, 0.5, 0.38, 0.28, 0.2, 0.16]
    const strictCap = Math.min(215_000, Math.max(40_000, maxBase64Bytes))

    let bestResult: FirestoreCompressedImageResult | null = null

    for (const maxEdge of dimensions) {
      const ratio = Math.min(1, maxEdge / Math.max(img.naturalWidth, img.naturalHeight, 1))
      const width = Math.max(1, Math.min(1200, Math.round((img.naturalWidth || 1) * ratio)))
      const height = Math.max(1, Math.min(1200, Math.round((img.naturalHeight || 1) * ratio)))

      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('Canvas is unavailable for image compression.')
      // Fill white background so transparent PNGs compress cleanly to JPEG if WebP is unavailable
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, width, height)
      ctx.drawImage(img, 0, 0, width, height)

      for (const quality of qualities) {
        let blob = await encodeCanvasBlob(canvas, 'image/webp', quality)
        if (!blob || (blob.type !== 'image/webp' && blob.type !== 'image/jpeg')) {
          blob = await encodeCanvasBlob(canvas, 'image/jpeg', quality)
        }
        if (!blob || blob.size === 0) continue

        let dataUrl = await blobToDataUrl(blob)
        let contentType = normalizeDataUrlPrefix(dataUrl, blob.type)
        // Guarantee strict JPEG fallback if browser emitted non-standard header
        if (!contentType || !isValidFirestoreImageDataUrl(dataUrl)) {
          const jpegBlob = await encodeCanvasBlob(canvas, 'image/jpeg', quality)
          if (!jpegBlob || jpegBlob.size === 0) continue
          dataUrl = await blobToDataUrl(jpegBlob)
          contentType = normalizeDataUrlPrefix(dataUrl, jpegBlob.type)
          if (!contentType || !dataUrl.startsWith('data:image/jpeg;base64,')) continue
        }

        const candidate: FirestoreCompressedImageResult = {
          dataUrl,
          width,
          height,
          contentType,
          bytes: dataUrl.length,
        }

        if (!bestResult || candidate.bytes < bestResult.bytes) {
          bestResult = candidate
        }
        if (candidate.bytes <= strictCap) {
          return candidate
        }
      }
    }

    if (bestResult && bestResult.bytes <= 215_000 && isValidFirestoreImageDataUrl(bestResult.dataUrl)) {
      return bestResult
    }
    throw new Error(
      'This photo is too detailed to fit inside the free-tier post limit. Try cropping it or posting fewer photos at once.',
    )
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}

/**
 * Compresses uploaded photos on-device to <= 1080px max edge (~180–300 KB WebP/JPEG)
 * so campus phones load Moments rapidly and stay well within Firebase Storage quotas.
 */
export async function compressImageForMoment(
  file: File,
  maxDimension: number = MOMENT_LIMITS.maxPhotoDimensionPx,
): Promise<CompressedImageResult> {
  if (!isAcceptedImageFile(file)) {
    throw new Error('Only JPG, PNG, and WebP photos are supported.')
  }
  if (file.size > MOMENT_LIMITS.maxPhotoFileBytes) {
    throw new Error('Each photo must be 10 MB or smaller before compression.')
  }

  const objectUrl = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error('Could not read the selected photo.'))
      el.src = objectUrl
    })

    const ratio = Math.min(1, maxDimension / Math.max(img.naturalWidth, img.naturalHeight, 1))
    const width = Math.max(1, Math.round((img.naturalWidth || 1) * ratio))
    const height = Math.max(1, Math.round((img.naturalHeight || 1) * ratio))

    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas is unavailable for image compression.')
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, width, height)
    ctx.drawImage(img, 0, 0, width, height)

    const preferredType = 'image/webp'
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (result) => {
          if (result) resolve(result)
          else reject(new Error('Failed to compress photo.'))
        },
        preferredType,
        0.82,
      )
    })

    const isWebp = blob.type === 'image/webp'
    return {
      blob,
      width,
      height,
      contentType: isWebp ? 'image/webp' : 'image/jpeg',
      extension: isWebp ? 'webp' : 'jpg',
    }
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}

export interface VideoPosterResult {
  posterBlob: Blob | null
  durationSec: number | null
  width: number | null
  height: number | null
}

/**
 * Validates clip size/type and captures a lightweight JPEG poster thumbnail
 * directly in the browser before upload.
 */
export async function extractVideoPoster(file: File): Promise<VideoPosterResult> {
  if (!isAcceptedVideoFile(file)) {
    throw new Error('Only MP4, WebM, or MOV video clips are supported.')
  }
  if (file.size > MOMENT_LIMITS.maxVideoFileBytes) {
    throw new Error('Video clip must be 25 MB or smaller.')
  }

  const objectUrl = URL.createObjectURL(file)
  try {
    const result = await new Promise<VideoPosterResult>((resolve) => {
      const video = document.createElement('video')
      video.muted = true
      video.playsInline = true
      video.preload = 'metadata'

      const timer = window.setTimeout(() => {
        resolve({ posterBlob: null, durationSec: null, width: null, height: null })
      }, 4500)

      video.onerror = () => {
        window.clearTimeout(timer)
        resolve({ posterBlob: null, durationSec: null, width: null, height: null })
      }

      video.onloadedmetadata = () => {
        const targetTime = Math.min(0.6, Math.max(0, (video.duration || 0) * 0.1))
        video.currentTime = targetTime
      }

      video.onseeked = () => {
        window.clearTimeout(timer)
        const durationSec = Number.isFinite(video.duration) ? Math.round(video.duration) : null
        const vw = video.videoWidth || 720
        const vh = video.videoHeight || 1280
        const scale = Math.min(1, 720 / Math.max(vw, vh, 1))
        const w = Math.max(1, Math.round(vw * scale))
        const h = Math.max(1, Math.round(vh * scale))
        const canvas = document.createElement('canvas')
        canvas.width = w
        canvas.height = h
        const ctx = canvas.getContext('2d')
        if (!ctx) {
          resolve({ posterBlob: null, durationSec, width: vw, height: vh })
          return
        }
        ctx.drawImage(video, 0, 0, w, h)
        canvas.toBlob(
          (blob) => {
            resolve({
              posterBlob: blob,
              durationSec,
              width: vw,
              height: vh,
            })
          },
          'image/jpeg',
          0.78,
        )
      }

      video.src = objectUrl
    })
    return result
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}

export function formatDurationLabel(durationSec: number | null | undefined): string {
  if (!durationSec || !Number.isFinite(durationSec) || durationSec <= 0) return ''
  const mins = Math.floor(durationSec / 60)
  const secs = Math.floor(durationSec % 60)
  return `${mins}:${String(secs).padStart(2, '0')}`
}

export function formatBytesLabel(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB'
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function canCompressVideoInBrowser(): boolean {
  if (typeof window === 'undefined' || typeof MediaRecorder === 'undefined') return false
  const canvas = document.createElement('canvas')
  return typeof canvas.captureStream === 'function'
}

function pickSupportedVideoMime(): string | null {
  if (typeof MediaRecorder === 'undefined') return null
  const candidates = [
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ]
  for (const mime of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) return mime
    } catch {
      // Continue checking
    }
  }
  return null
}

export interface VideoCompressionResult {
  file: File
  compressed: boolean
  originalBytes: number
  finalBytes: number
}

/**
 * Compresses large smartphone video clips directly on the uploader's device
 * (<= 720p, ~950 kbps video bitrate, 24–30 fps) using Canvas + MediaRecorder
 * so clips fit well inside the free Firebase Spark tier (25 MB storage rule /
 * 1 GB total / 1 GB/day download egress) with zero server expense.
 *
 * If the clip is already compact (<= 10 MB) or the browser cannot transcode,
 * safely returns the original file (validated against the 25 MB upload limit).
 */
export async function compressVideoForMoment(
  file: File,
  onProgress?: (percent: number, label: string) => void,
): Promise<VideoCompressionResult> {
  const originalBytes = file.size
  if (!isAcceptedVideoFile(file)) {
    throw new Error('Only MP4, WebM, or MOV video clips are supported.')
  }

  // Already lightweight enough for campus phones & free tier
  if (originalBytes <= 10 * 1024 * 1024) {
    return { file, compressed: false, originalBytes, finalBytes: originalBytes }
  }

  const mimeType = pickSupportedVideoMime()
  if (!canCompressVideoInBrowser() || !mimeType) {
    if (originalBytes > MOMENT_LIMITS.maxVideoFileBytes) {
      throw new Error(
        'This browser cannot shrink videos over 25 MB automatically. Trim the clip to under 25 MB or share a Photo Reel with music (only ~1 MB!).',
      )
    }
    return { file, compressed: false, originalBytes, finalBytes: originalBytes }
  }

  const objectUrl = URL.createObjectURL(file)
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.preload = 'auto'
  video.src = objectUrl

  try {
    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(() => reject(new Error('Video took too long to load.')), 10000)
      video.onloadedmetadata = () => {
        window.clearTimeout(timeout)
        resolve()
      }
      video.onerror = () => {
        window.clearTimeout(timeout)
        reject(new Error('Could not read the selected video clip.'))
      }
    })

    const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0
    // Cap max duration safely at 75 seconds so compression finishes reasonably fast
    const effectiveDuration = Math.min(duration || 60, 75)
    const maxEdge = originalBytes > 35 * 1024 * 1024 ? 640 : 720
    const vw = video.videoWidth || 720
    const vh = video.videoHeight || 1280
    const scale = Math.min(1, maxEdge / Math.max(vw, vh, 1))
    // Keep even dimensions for encoder compatibility
    const width = Math.max(2, Math.floor((vw * scale) / 2) * 2)
    const height = Math.max(2, Math.floor((vh * scale) / 2) * 2)

    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      return { file, compressed: false, originalBytes, finalBytes: originalBytes }
    }

    const canvasStream = canvas.captureStream(24)
    const maybeCapture = video as HTMLVideoElement & { captureStream?: () => MediaStream }
    if (typeof maybeCapture.captureStream === 'function') {
      try {
        const audioTracks = maybeCapture.captureStream().getAudioTracks()
        audioTracks.forEach((t) => canvasStream.addTrack(t))
      } catch {
        // Proceed silent if audio capture is restricted
      }
    }

    const targetBps = originalBytes > 35 * 1024 * 1024 ? 750_000 : 1_000_000
    const recorder = new MediaRecorder(canvasStream, {
      mimeType,
      videoBitsPerSecond: targetBps,
      audioBitsPerSecond: 64_000,
    })

    const chunks: BlobPart[] = []
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data)
    }

    const finishedPromise = new Promise<Blob>((resolve, reject) => {
      recorder.onstop = () => {
        const baseMime = mimeType.split(';')[0] || 'video/webm'
        resolve(new Blob(chunks, { type: baseMime }))
      }
      recorder.onerror = () => reject(new Error('Could not compress video in this browser.'))
    })

    onProgress?.(5, `Shrinking video on your device (${formatBytesLabel(originalBytes)})…`)
    recorder.start(250)
    await video.play()

    let rafId = 0
    const drawFrame = () => {
      if (video.paused || video.ended || video.currentTime >= effectiveDuration) {
        if (recorder.state !== 'inactive') recorder.stop()
        return
      }
      ctx.drawImage(video, 0, 0, width, height)
      const pct = Math.min(96, Math.round((video.currentTime / Math.max(effectiveDuration, 1)) * 96))
      onProgress?.(pct, `Optimizing clip on your phone… ${pct}%`)
      rafId = window.requestAnimationFrame(drawFrame)
    }
    rafId = window.requestAnimationFrame(drawFrame)

    const compressedBlob = await new Promise<Blob>((resolve, reject) => {
      const safetyTimer = window.setTimeout(() => {
        if (recorder.state !== 'inactive') recorder.stop()
      }, (effectiveDuration + 6) * 1000)

      video.onended = () => {
        window.clearTimeout(safetyTimer)
        window.cancelAnimationFrame(rafId)
        if (recorder.state !== 'inactive') recorder.stop()
      }

      finishedPromise
        .then((blob) => {
          window.clearTimeout(safetyTimer)
          window.cancelAnimationFrame(rafId)
          resolve(blob)
        })
        .catch((err) => {
          window.clearTimeout(safetyTimer)
          window.cancelAnimationFrame(rafId)
          reject(err)
        })
    })

    canvasStream.getTracks().forEach((t) => t.stop())

    const isMp4 = compressedBlob.type.includes('mp4')
    const ext = isMp4 ? 'mp4' : 'webm'
    const baseName = file.name.replace(/\.[^.]+$/, '') || 'moment-clip'
    const resultFile = new File([compressedBlob], `${baseName}-compact.${ext}`, {
      type: isMp4 ? 'video/mp4' : 'video/webm',
    })

    if (resultFile.size > 0 && resultFile.size < originalBytes) {
      return {
        file: resultFile,
        compressed: true,
        originalBytes,
        finalBytes: resultFile.size,
      }
    }
    return { file, compressed: false, originalBytes, finalBytes: originalBytes }
  } catch (err) {
    if (originalBytes > MOMENT_LIMITS.maxVideoFileBytes) {
      throw new Error(
        err instanceof Error
          ? `${err.message} Try trimming under 25 MB or share a Photo Reel with music.`
          : 'Could not shrink video under 25 MB. Try trimming or sharing a Photo Reel with music.',
      )
    }
    return { file, compressed: false, originalBytes, finalBytes: originalBytes }
  } finally {
    video.pause()
    video.src = ''
    URL.revokeObjectURL(objectUrl)
  }
}
