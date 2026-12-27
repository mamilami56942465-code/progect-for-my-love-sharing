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
  return ['image/jpeg', 'image/png', 'image/webp'].includes(file.type.toLowerCase())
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
    const width = Math.max(1, Math.round(img.naturalWidth * ratio))
    const height = Math.max(1, Math.round(img.naturalHeight * ratio))

    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas is unavailable for image compression.')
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
