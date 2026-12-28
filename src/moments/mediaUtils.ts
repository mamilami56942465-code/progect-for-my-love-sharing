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

/**
 * Adaptive on-device photo compression for free zero-card Firestore photo storage.
 * Keeps every photo crisp on mobile screens (~50–120 KB) while strictly respecting
 * per-slide base64 budgets so multi-photo posts stay safely under Firestore's 1 MB doc limit
 * and load rapidly on metered Ethiopian mobile data.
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

    const dimensions = [840, 680, 560, 440, 360]
    const qualities = [0.76, 0.64, 0.52, 0.4, 0.3, 0.24]

    let bestResult: FirestoreCompressedImageResult | null = null

    for (const maxEdge of dimensions) {
      const ratio = Math.min(1, maxEdge / Math.max(img.naturalWidth, img.naturalHeight, 1))
      const width = Math.max(1, Math.min(1200, Math.round(img.naturalWidth * ratio)))
      const height = Math.max(1, Math.min(1200, Math.round(img.naturalHeight * ratio)))

      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('Canvas is unavailable for image compression.')
      ctx.drawImage(img, 0, 0, width, height)

      for (const quality of qualities) {
        let blob = await encodeCanvasBlob(canvas, 'image/webp', quality)
        if (!blob || (blob.type !== 'image/webp' && blob.type !== 'image/jpeg')) {
          blob = await encodeCanvasBlob(canvas, 'image/jpeg', quality)
        }
        if (!blob || blob.size === 0) continue
        const dataUrl = await blobToDataUrl(blob)
        const contentType: 'image/webp' | 'image/jpeg' | 'image/png' =
          blob.type === 'image/webp'
            ? 'image/webp'
            : blob.type === 'image/png'
              ? 'image/png'
              : 'image/jpeg'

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
        if (candidate.bytes <= maxBase64Bytes) {
          return candidate
        }
      }
    }

    if (bestResult && bestResult.bytes <= 215_000) {
      return bestResult
    }
    throw new Error('This photo is too detailed to fit in free cloud storage. Try cropping it or picking fewer photos.')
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
    // Preserve original video audio track when supported by browser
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

    // Keep whichever file is smaller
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

