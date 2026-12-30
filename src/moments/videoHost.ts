import { MOMENT_LIMITS } from './types'
import { formatBytesLabel, isAcceptedVideoFile } from './mediaUtils'
import { validateExternalVideoUrl } from './storageStatus'

export interface VideoHostConfig {
  provider: 'cloudinary'
  cloudName: string
  uploadPreset: string
  folder?: string | null
}

export interface UploadedHostedVideo {
  videoUrl: string
  rawSecureUrl: string
  posterUrl: string | null
  durationSec: number | null
  width: number | null
  height: number | null
  bytes: number
}

export interface SmartVideoLinkResult {
  valid: boolean
  url?: string
  posterUrl?: string | null
  providerLabel?: string
  note?: string
  error?: string
}

const CLOUD_NAME_RE = /^[a-z0-9_-]{2,64}$/
const PRESET_RE = /^[a-zA-Z0-9_-]{2,80}$/
const FOLDER_RE = /^[a-zA-Z0-9_\-/]{0,80}$/

export function validateCloudinaryConfig(input: {
  cloudName: string
  uploadPreset: string
  folder?: string | null
}): { valid: true; config: VideoHostConfig } | { valid: false; error: string } {
  const cloudName = input.cloudName.trim().toLowerCase()
  const uploadPreset = input.uploadPreset.trim()
  const rawFolder = (input.folder ?? '').trim().replace(/^\/+|\/+$/g, '')

  if (!CLOUD_NAME_RE.test(cloudName)) {
    return {
      valid: false,
      error:
        'Cloud Name should be 2–64 lowercase letters, numbers, dashes, or underscores (found at the top of your Cloudinary dashboard).',
    }
  }
  if (!PRESET_RE.test(uploadPreset)) {
    return {
      valid: false,
      error:
        'Upload Preset name should be 2–80 letters, numbers, dashes, or underscores (from Settings → Upload → Upload presets).',
    }
  }
  if (rawFolder && !FOLDER_RE.test(rawFolder)) {
    return {
      valid: false,
      error: 'Optional folder may only contain letters, numbers, dashes, underscores, and slashes.',
    }
  }
  return {
    valid: true,
    config: {
      provider: 'cloudinary',
      cloudName,
      uploadPreset,
      ...(rawFolder ? { folder: rawFolder } : {}),
    },
  }
}

export function buildCloudinaryUploadUrl(cloudName: string): string {
  return `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName.trim().toLowerCase())}/video/upload`
}

/**
 * Adds lightweight playback optimization (`f_mp4,vc_auto,q_auto:good`) to a standard
 * Cloudinary video delivery URL so clips stream crisply and quickly on campus phones
 * without consuming extra free-tier bandwidth or breaking Safari/Chrome codecs.
 */
export function buildCloudinaryOptimizedVideoUrl(secureUrl: string): string {
  const trimmed = secureUrl.trim()
  const marker = '/video/upload/'
  const idx = trimmed.indexOf(marker)
  if (idx === -1 || !trimmed.startsWith('https://res.cloudinary.com/')) {
    return trimmed
  }
  const prefix = trimmed.slice(0, idx + marker.length)
  const rest = trimmed.slice(idx + marker.length)
  // Avoid duplicating transforms if already transformed
  if (/^(f_|q_|vc_|c_|w_|h_|so_|sp_)/.test(rest)) {
    return trimmed
  }
  const transformed = `${prefix}f_mp4,vc_auto,q_auto:good/${rest}`
  const optimized = transformed.replace(/\.(mov|webm|mkv|avi)(\?.*)?$/i, '.mp4$2')
  return optimized.length <= MOMENT_LIMITS.urlMaxLength ? optimized : trimmed
}

/**
 * Derives an automatic JPG cover thumbnail frame (`so_1`) from a Cloudinary video URL.
 */
export function buildCloudinaryPosterUrl(secureUrl: string): string | null {
  const trimmed = secureUrl.trim()
  const marker = '/video/upload/'
  const idx = trimmed.indexOf(marker)
  if (idx === -1 || !trimmed.startsWith('https://res.cloudinary.com/')) {
    return null
  }
  const prefix = trimmed.slice(0, idx + marker.length)
  let rest = trimmed.slice(idx + marker.length)
  rest = rest.replace(/^[^/]*,[^/]*\//, '')
  const jpgRest = rest.replace(/\.(mp4|mov|webm|m3u8|mkv|avi)(\?.*)?$/i, '.jpg')
  if (jpgRest === rest) return null
  const poster = `${prefix}so_1,f_jpg,q_auto,w_720/${jpgRest}`
  return poster.length <= MOMENT_LIMITS.urlMaxLength ? poster : null
}

const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{11}$/

/**
 * Extracts a validated 11-character YouTube video ID from standard watch, Shorts,
 * live, share (`youtu.be`), and embed links. Returns null for non-YouTube URLs.
 */
export function extractYouTubeVideoId(rawUrl: string): string | null {
  let parsed: URL
  try {
    parsed = new URL(rawUrl.trim())
  } catch {
    return null
  }
  const host = parsed.hostname.toLowerCase()
  const parts = parsed.pathname.split('/').filter(Boolean)

  let candidate: string | null = null
  if (host === 'youtu.be') {
    candidate = parts[0] ?? null
  } else if (
    host === 'youtube.com' ||
    host === 'www.youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'youtube-nocookie.com' ||
    host === 'www.youtube-nocookie.com'
  ) {
    if (parts[0] === 'watch') {
      candidate = parsed.searchParams.get('v')
    } else if (parts[0] === 'shorts' || parts[0] === 'embed' || parts[0] === 'live') {
      candidate = parts[1] ?? null
    }
  }
  return candidate && YOUTUBE_ID_RE.test(candidate) ? candidate : null
}

export function isYouTubeEmbedUrl(url: string): boolean {
  return extractYouTubeVideoId(url) !== null
}

export function buildYouTubeEmbedUrl(videoId: string): string {
  return `https://www.youtube-nocookie.com/embed/${videoId}`
}

export function buildYouTubePosterUrl(videoId: string): string {
  return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`
}

/**
 * Smart HTTPS video link normalizer:
 * - Converts YouTube / Shorts / Unlisted links into privacy-enhanced in-app embeds (+ cover thumbnail)
 * - Auto-optimizes Cloudinary video links (+ automatic poster frame)
 * - Auto-converts Dropbox share links (`?dl=0` / `?dl=1` -> `?raw=1`)
 * - Clearly flags pages that cannot play inside the app player (TikTok, Instagram, Drive, etc.)
 */
export function normalizeSmartVideoUrl(rawUrl: string): SmartVideoLinkResult {
  const baseCheck = validateExternalVideoUrl(rawUrl)
  if (!baseCheck.valid) {
    return { valid: false, error: baseCheck.error }
  }

  let parsed: URL
  try {
    parsed = new URL(baseCheck.url)
  } catch {
    return { valid: false, error: 'Enter a valid video link starting with https://.' }
  }

  const host = parsed.hostname.toLowerCase()
  const path = parsed.pathname.toLowerCase()

  // YouTube (Unlisted, Shorts, Live, or public) -> play directly in-app!
  const ytId = extractYouTubeVideoId(baseCheck.url)
  if (ytId) {
    return {
      valid: true,
      url: buildYouTubeEmbedUrl(ytId),
      posterUrl: buildYouTubePosterUrl(ytId),
      providerLabel: 'YouTube',
      note: 'Ready to play right inside the feed.',
    }
  }
  if (
    host === 'youtube.com' ||
    host === 'www.youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'youtu.be'
  ) {
    return {
      valid: false,
      error: 'Copy the full link to a single YouTube video (not a channel or playlist).',
    }
  }
  if (host.includes('tiktok.com') || host.includes('instagram.com') || host.includes('facebook.com')) {
    return {
      valid: false,
      error: 'That link cannot play inside the app. Try a YouTube link or pick a video from your phone.',
    }
  }
  if (host === 'drive.google.com' || host === 'docs.google.com') {
    return {
      valid: false,
      error: 'Google Drive links cannot play here. Post it on YouTube as Unlisted and paste that link instead.',
    }
  }

  // Archive.org details page hint -> suggest direct mp4
  if ((host === 'archive.org' || host === 'www.archive.org') && path.startsWith('/details/')) {
    return {
      valid: false,
      error: 'Copy the direct .mp4 download link from Archive.org, or use a YouTube link instead.',
    }
  }

  // Cloudinary direct video delivery -> auto optimize + auto poster
  if (host === 'res.cloudinary.com' && path.includes('/video/upload/')) {
    const optimizedUrl = buildCloudinaryOptimizedVideoUrl(baseCheck.url)
    const posterUrl = buildCloudinaryPosterUrl(baseCheck.url)
    return {
      valid: true,
      url: optimizedUrl,
      posterUrl,
      providerLabel: 'Cloudinary',
      note: 'Auto-optimized for fast mobile playback with automatic cover thumbnail.',
    }
  }

  // Dropbox share link -> force raw direct stream
  if (host === 'www.dropbox.com' || host === 'dropbox.com') {
    parsed.searchParams.delete('dl')
    parsed.searchParams.set('raw', '1')
    const rawUrl = parsed.toString()
    if (rawUrl.length > MOMENT_LIMITS.urlMaxLength) {
      return { valid: false, error: 'Dropbox video link is too long.' }
    }
    return {
      valid: true,
      url: rawUrl,
      providerLabel: 'Dropbox',
      note: 'Converted Dropbox share link to direct video playback automatically.',
    }
  }

  // Archive.org direct download
  if (host === 'archive.org' || host === 'www.archive.org' || host.endsWith('.archive.org')) {
    return {
      valid: true,
      url: baseCheck.url,
      providerLabel: 'Archive.org',
    }
  }

  // Cloudflare R2 / generic direct HTTPS CDN
  if (host.endsWith('.r2.dev') || host.endsWith('.r2.cloudflarestorage.com')) {
    return {
      valid: true,
      url: baseCheck.url,
      providerLabel: 'Cloudflare R2',
    }
  }

  return {
    valid: true,
    url: baseCheck.url,
    providerLabel: 'Direct HTTPS',
  }
}

/**
 * Non-destructive preflight probe for a leader's Cloudinary Unsigned Upload Preset.
 * Sends a tiny 1-byte dummy payload so zero videos are stored:
 * - "upload preset not found" -> wrong preset name or cloud name
 * - "must be unsigned" / "api_key" -> preset exists but is Signed instead of Unsigned
 * - "invalid video" / "unsupported" / "empty" -> preset EXISTS and IS unsigned!
 */
export async function testCloudinaryPreset(
  config: VideoHostConfig,
  fetchImpl?: typeof fetch,
): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  const checked = validateCloudinaryConfig(config)
  if (!checked.valid) {
    return { ok: false, error: checked.error }
  }
  const fetchFn = fetchImpl ?? (typeof fetch === 'function' ? fetch : null)
  if (!fetchFn) {
    return { ok: true, message: 'Settings format looks valid.' }
  }

  const form = new FormData()
  form.append('file', new Blob(['probe'], { type: 'video/mp4' }), 'probe.mp4')
  form.append('upload_preset', checked.config.uploadPreset)
  if (checked.config.folder) {
    form.append('folder', checked.config.folder)
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 8000)

  try {
    const res = await fetchFn(buildCloudinaryUploadUrl(checked.config.cloudName), {
      method: 'POST',
      body: form,
      signal: controller.signal,
    })

    let errMsg = ''
    try {
      const json = (await res.json()) as { error?: { message?: string } }
      errMsg = String(json?.error?.message ?? '')
    } catch {
      errMsg = ''
    }
    const lower = errMsg.toLowerCase()

    if (res.ok) {
      return { ok: true, message: 'Connected! Your Cloudinary video upload preset is ready.' }
    }
    if (lower.includes('upload preset not found') || (res.status === 404 && !lower)) {
      return {
        ok: false,
        error: `Could not find preset "${checked.config.uploadPreset}" in cloud "${checked.config.cloudName}". Double-check both names in Cloudinary Settings → Upload → Upload presets.`,
      }
    }
    if (lower.includes('unknown api key') || lower.includes('invalid cloud name') || res.status === 401) {
      return {
        ok: false,
        error: `Cloud name "${checked.config.cloudName}" was not accepted by Cloudinary. Copy the exact Cloud Name from your Cloudinary dashboard home page.`,
      }
    }
    if (
      lower.includes('must be unsigned') ||
      lower.includes('unsigned') ||
      lower.includes('api_key') ||
      lower.includes('signature')
    ) {
      return {
        ok: false,
        error: `Preset "${checked.config.uploadPreset}" must have Signing Mode set to "Unsigned" in Cloudinary Settings → Upload → Upload presets.`,
      }
    }
    if (
      lower.includes('invalid video') ||
      lower.includes('unsupported') ||
      lower.includes('empty') ||
      lower.includes('resource') ||
      lower.includes('file format') ||
      lower.includes('format not allowed') ||
      res.status === 400
    ) {
      return {
        ok: true,
        message: 'Verified! Your Cloudinary unsigned preset is live and ready for phone video uploads.',
      }
    }
    return {
      ok: false,
      error: errMsg || `Cloudinary returned status ${res.status}. Double-check your Cloud Name and preset.`,
    }
  } catch {
    return {
      ok: false,
      error: 'Could not reach Cloudinary to verify right now. Check your internet connection and try again.',
    }
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Direct browser -> Cloudinary unsigned video upload with real-time progress (0–100%)
 * and cancellation support. Zero server secrets, zero Firebase Storage egress.
 */
export function uploadVideoToCloudinary(
  file: File,
  config: VideoHostConfig,
  options?: {
    onProgress?: (percent: number, label: string) => void
    signal?: AbortSignal
  },
): Promise<UploadedHostedVideo> {
  if (!isAcceptedVideoFile(file)) {
    return Promise.reject(new Error('Only MP4, WebM, or MOV video clips are supported.'))
  }
  if (file.size > MOMENT_LIMITS.maxRawVideoFileBytes) {
    return Promise.reject(
      new Error(`Choose a video clip ${formatBytesLabel(MOMENT_LIMITS.maxRawVideoFileBytes)} or smaller (Cloudinary Free limit).`),
    )
  }
  const checked = validateCloudinaryConfig(config)
  if (!checked.valid) {
    return Promise.reject(new Error(checked.error))
  }

  return new Promise<UploadedHostedVideo>((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    const url = buildCloudinaryUploadUrl(checked.config.cloudName)
    const form = new FormData()
    form.append('file', file)
    form.append('upload_preset', checked.config.uploadPreset)
    if (checked.config.folder) {
      form.append('folder', checked.config.folder)
    }

    const onAbort = () => {
      xhr.abort()
    }
    if (options?.signal) {
      if (options.signal.aborted) {
        reject(new Error('Video upload canceled.'))
        return
      }
      options.signal.addEventListener('abort', onAbort, { once: true })
    }

    const cleanup = () => {
      if (options?.signal) {
        options.signal.removeEventListener('abort', onAbort)
      }
    }

    xhr.open('POST', url, true)

    xhr.upload.onprogress = (ev) => {
      if (!ev.lengthComputable || ev.total <= 0) return
      const ratio = Math.min(1, ev.loaded / ev.total)
      const pct = Math.min(92, Math.round(8 + ratio * 84))
      options?.onProgress?.(
        pct,
        `Uploading video (${formatBytesLabel(ev.loaded)} / ${formatBytesLabel(ev.total)})…`,
      )
    }

    xhr.onerror = () => {
      cleanup()
      reject(new Error('Network error while uploading video. Check your connection and try again.'))
    }

    xhr.onabort = () => {
      cleanup()
      reject(new Error('Video upload canceled.'))
    }

    xhr.onload = () => {
      cleanup()
      let payload: Record<string, unknown> | null = null
      try {
        payload = JSON.parse(xhr.responseText || '{}') as Record<string, unknown>
      } catch {
        payload = null
      }

      if (xhr.status < 200 || xhr.status >= 300) {
        const apiMsg =
          payload?.error && typeof payload.error === 'object' && 'message' in payload.error
            ? String((payload.error as { message?: unknown }).message ?? '')
            : ''
        if (apiMsg.toLowerCase().includes('file size too large')) {
          reject(
            new Error(
              'This video exceeds your Cloudinary preset file size limit. Trim it slightly or raise the limit in Cloudinary.',
            ),
          )
          return
        }
        if (apiMsg.toLowerCase().includes('unsigned') || apiMsg.toLowerCase().includes('preset')) {
          reject(
            new Error(
              'Video host preset error — ask the leader to verify the Cloudinary Unsigned Upload Preset settings.',
            ),
          )
          return
        }
        reject(new Error(apiMsg || `Video upload failed (status ${xhr.status}). Please try again.`))
        return
      }

      const rawSecureUrl = typeof payload?.secure_url === 'string' ? payload.secure_url.trim() : ''
      if (!rawSecureUrl.startsWith('https://') || rawSecureUrl.length > MOMENT_LIMITS.urlMaxLength) {
        reject(new Error('Video host did not return a valid HTTPS video link.'))
        return
      }

      const durationSec =
        typeof payload?.duration === 'number' && Number.isFinite(payload.duration) && payload.duration > 0
          ? Math.round(payload.duration)
          : null
      const width =
        typeof payload?.width === 'number' && Number.isFinite(payload.width) && payload.width > 0
          ? Math.round(payload.width)
          : null
      const height =
        typeof payload?.height === 'number' && Number.isFinite(payload.height) && payload.height > 0
          ? Math.round(payload.height)
          : null
      const bytes =
        typeof payload?.bytes === 'number' && Number.isFinite(payload.bytes) && payload.bytes > 0
          ? Math.round(payload.bytes)
          : file.size

      options?.onProgress?.(94, 'Optimizing video stream & cover thumbnail…')
      resolve({
        videoUrl: buildCloudinaryOptimizedVideoUrl(rawSecureUrl),
        rawSecureUrl,
        posterUrl: buildCloudinaryPosterUrl(rawSecureUrl),
        durationSec,
        width,
        height,
        bytes,
      })
    }

    options?.onProgress?.(5, `Preparing ${file.name} (${formatBytesLabel(file.size)})…`)
    xhr.send(form)
  })
}

/**
 * Zero-setup browser fallback: picks 4–6 crisp key moments directly out of a phone video
 * so members can STILL select any video from their gallery and publish a gorgeous
 * multi-slide Highlight Reel with worship music in 5 seconds (100% free in Firestore).
 */
export async function extractVideoHighlightFrames(
  file: File,
  maxFrames = 6,
  onProgress?: (percent: number, label: string) => void,
): Promise<File[]> {
  if (!isAcceptedVideoFile(file)) {
    throw new Error('Only MP4, WebM, or MOV video clips are supported.')
  }
  const safeCount = Math.max(2, Math.min(MOMENT_LIMITS.maxMediaItems, Math.floor(maxFrames)))
  const objectUrl = URL.createObjectURL(file)
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.preload = 'auto'

  try {
    onProgress?.(10, 'Reading video from your phone…')
    await new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error('Video took too long to load.')), 10000)
      video.onloadedmetadata = () => {
        window.clearTimeout(timer)
        resolve()
      }
      video.onerror = () => {
        window.clearTimeout(timer)
        reject(new Error('Could not read this video format on your browser.'))
      }
      video.src = objectUrl
    })

    const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 1
    const frameCount = duration < 3 ? Math.min(3, safeCount) : duration < 7 ? Math.min(4, safeCount) : safeCount
    const timestamps: number[] = []
    for (let i = 0; i < frameCount; i++) {
      const frac = frameCount === 1 ? 0.5 : 0.08 + (i / (frameCount - 1)) * 0.84
      timestamps.push(Math.max(0.05, Math.min(Math.max(0.05, duration - 0.1), duration * frac)))
    }

    const vw = video.videoWidth || 1080
    const vh = video.videoHeight || 1920
    const scale = Math.min(1, 1280 / Math.max(vw, vh, 1))
    const w = Math.max(2, Math.round(vw * scale))
    const h = Math.max(2, Math.round(vh * scale))
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Could not prepare image canvas on this browser.')

    const frames: File[] = []
    const baseName = file.name.replace(/\.[^.]+$/, '') || 'highlight'

    for (let i = 0; i < timestamps.length; i++) {
      const targetTime = timestamps[i]
      onProgress?.(
        Math.round(18 + ((i + 0.5) / timestamps.length) * 76),
        `Capturing highlight ${i + 1} of ${timestamps.length}…`,
      )
      await new Promise<void>((resolve) => {
        const timer = window.setTimeout(() => resolve(), 3500)
        video.onseeked = () => {
          window.clearTimeout(timer)
          resolve()
        }
        video.currentTime = targetTime
      })

      ctx.imageSmoothingEnabled = true
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(video, 0, 0, w, h)

      const blob = await new Promise<Blob | null>((resolve) => {
        canvas.toBlob((res) => resolve(res), 'image/jpeg', 0.88)
      })
      if (blob && blob.size > 0) {
        frames.push(new File([blob], `${baseName}-frame-${i + 1}.jpg`, { type: 'image/jpeg' }))
      }
    }

    if (frames.length === 0) {
      throw new Error('Could not capture highlight frames from this clip. Try a different video or photos.')
    }
    onProgress?.(100, `Created ${frames.length} crisp highlight slides!`)
    return frames
  } finally {
    video.pause()
    video.removeAttribute('src')
    video.load()
    URL.revokeObjectURL(objectUrl)
  }
}
