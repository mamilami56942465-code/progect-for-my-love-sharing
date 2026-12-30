/**
 * Lightweight on-device media cache using the browser Cache API.
 * Once a viewer watches a video clip (or loads a remote Firebase Storage photo),
 * subsequent replays read directly from the viewer's device storage — saving
 * Firebase Spark free-tier download bandwidth (1 GB/day egress cap).
 *
 * Gracefully degrades to the original HTTPS URL on private tabs, older browsers,
 * or cross-origin responses that forbid CORS caching.
 */
const CACHE_NAME = 'ls-moments-media-v1'
const MAX_CACHED_ENTRIES = 36

const inMemoryBlobUrls = new Map<string, string>()

export function isCacheableRemoteVideo(url: string): boolean {
  if (!url) return false
  if (!url.startsWith('https://')) return false
  return true
}

/**
 * Returns a local object URL from device cache when already saved, or kicks off
 * a non-blocking background fetch into Cache Storage for future rewatches.
 */
export async function resolveCachedVideoUrl(url: string): Promise<string> {
  if (typeof window === 'undefined' || !isCacheableRemoteVideo(url)) {
    return url
  }

  const memUrl = inMemoryBlobUrls.get(url)
  if (memUrl) return memUrl

  if (!('caches' in window)) return url

  try {
    const cache = await window.caches.open(CACHE_NAME)
    const cached = await cache.match(url)
    if (cached && cached.ok) {
      const blob = await cached.blob()
      if (blob.size > 0) {
        const objUrl = URL.createObjectURL(blob)
        inMemoryBlobUrls.set(url, objUrl)
        return objUrl
      }
    }
  } catch {
    // Ignore Cache API denials (private browsing / quota)
  }

  return url
}

/**
 * Saves a watched video into the viewer's device cache in the background (non-blocking)
 * so watching it again and again costs 0 bytes of cloud egress.
 */
export async function warmVideoIntoDeviceCache(url: string): Promise<boolean> {
  if (typeof window === 'undefined' || !isCacheableRemoteVideo(url)) return false
  if (!('caches' in window)) return false

  try {
    const cache = await window.caches.open(CACHE_NAME)
    const existing = await cache.match(url)
    if (existing) return true

    const response = await fetch(url, { mode: 'cors', credentials: 'omit' })
    if (!response.ok || response.type === 'opaque') return false

    // Skip unexpectedly huge responses to protect phone storage
    const contentLength = Number(response.headers.get('content-length') || 0)
    if (Number.isFinite(contentLength) && contentLength > 26 * 1024 * 1024) {
      return false
    }

    await cache.put(url, response.clone())

    // Evict oldest entries beyond MAX_CACHED_ENTRIES
    const keys = await cache.keys()
    if (keys.length > MAX_CACHED_ENTRIES) {
      const removeCount = keys.length - MAX_CACHED_ENTRIES
      await Promise.allSettled(keys.slice(0, removeCount).map((req) => cache.delete(req)))
    }
    return true
  } catch {
    return false
  }
}

export async function getDeviceMediaCacheCount(): Promise<number> {
  if (typeof window === 'undefined' || !('caches' in window)) return 0
  try {
    const cache = await window.caches.open(CACHE_NAME)
    const keys = await cache.keys()
    return keys.length
  } catch {
    return 0
  }
}

export function releaseCachedObjectUrls(): void {
  inMemoryBlobUrls.forEach((objUrl) => {
    try {
      URL.revokeObjectURL(objUrl)
    } catch {
      // Ignore
    }
  })
  inMemoryBlobUrls.clear()
}

export interface CachedMomentSlide {
  dataUrl: string
  width?: number | null
  height?: number | null
  contentType?: string
}

const FS_MEDIA_CACHE_NAME = 'ls-moments-fs-media-v1'
const MAX_CACHED_FS_MOMENTS = 100

interface CachedMomentMediaEntry {
  mediaRev: number
  slides: CachedMomentSlide[]
}

const inMemoryFsSlides = new Map<string, CachedMomentMediaEntry>()

function makeFsCacheKey(momentId: string): string {
  return `https://local-cache.lovesharing/moment-media/${encodeURIComponent(momentId)}.json`
}

function parseCachedSlides(rawSlides: unknown): CachedMomentSlide[] | null {
  if (!Array.isArray(rawSlides) || rawSlides.length === 0) return null
  const valid = rawSlides.filter(
    (s): s is CachedMomentSlide =>
      Boolean(
        s &&
          typeof s === 'object' &&
          typeof (s as CachedMomentSlide).dataUrl === 'string' &&
          (s as CachedMomentSlide).dataUrl.startsWith('data:image/'),
      ),
  )
  return valid.length > 0 ? valid : null
}

function parseCachePayload(parsed: unknown): CachedMomentMediaEntry | null {
  if (Array.isArray(parsed)) {
    const slides = parseCachedSlides(parsed)
    return slides ? { mediaRev: 0, slides } : null
  }
  if (parsed && typeof parsed === 'object') {
    const rec = parsed as { mediaRev?: unknown; slides?: unknown }
    const slides = parseCachedSlides(rec.slides)
    if (!slides) return null
    const rev =
      typeof rec.mediaRev === 'number' && Number.isInteger(rec.mediaRev) && rec.mediaRev >= 0
        ? rec.mediaRev
        : 0
    return { mediaRev: rev, slides }
  }
  return null
}

export async function getCachedMomentMediaSlides(
  momentId: string,
  expectedMediaRev = 0,
): Promise<CachedMomentSlide[] | null> {
  const safeExpected =
    Number.isInteger(expectedMediaRev) && expectedMediaRev > 0 ? expectedMediaRev : 0
  const mem = inMemoryFsSlides.get(momentId)
  if (mem) {
    return mem.mediaRev >= safeExpected ? mem.slides : null
  }
  if (typeof window === 'undefined' || !('caches' in window)) return null
  try {
    const cache = await window.caches.open(FS_MEDIA_CACHE_NAME)
    const hit = await cache.match(makeFsCacheKey(momentId))
    if (!hit || !hit.ok) return null
    const entry = parseCachePayload(await hit.json())
    if (!entry) return null
    inMemoryFsSlides.set(momentId, entry)
    return entry.mediaRev >= safeExpected ? entry.slides : null
  } catch {
    return null
  }
}

export async function saveCachedMomentMediaSlides(
  momentId: string,
  slides: CachedMomentSlide[],
  mediaRev = 0,
): Promise<void> {
  if (slides.length === 0) return
  const safeRev = Number.isInteger(mediaRev) && mediaRev >= 0 ? mediaRev : 0
  const entry: CachedMomentMediaEntry = { mediaRev: safeRev, slides }
  inMemoryFsSlides.set(momentId, entry)
  if (typeof window === 'undefined' || !('caches' in window)) return
  try {
    const cache = await window.caches.open(FS_MEDIA_CACHE_NAME)
    const response = new Response(JSON.stringify(entry), {
      headers: { 'Content-Type': 'application/json' },
    })
    await cache.put(makeFsCacheKey(momentId), response)

    const keys = await cache.keys()
    if (keys.length > MAX_CACHED_FS_MOMENTS) {
      const removeCount = keys.length - MAX_CACHED_FS_MOMENTS
      await Promise.allSettled(keys.slice(0, removeCount).map((req) => cache.delete(req)))
    }
  } catch {
    // Gracefully fall back to in-memory cache in private browsing / quota full
  }
}

export async function clearAllDeviceMediaCaches(): Promise<void> {
  inMemoryFsSlides.clear()
  releaseCachedObjectUrls()
  if (typeof window === 'undefined' || !('caches' in window)) return
  try {
    await Promise.allSettled([
      window.caches.delete(CACHE_NAME),
      window.caches.delete(FS_MEDIA_CACHE_NAME),
    ])
  } catch {
    // Ignore Cache API denials
  }
}
