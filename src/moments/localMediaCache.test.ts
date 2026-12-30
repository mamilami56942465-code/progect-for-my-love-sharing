import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  clearAllDeviceMediaCaches,
  getCachedMomentMediaSlides,
  saveCachedMomentMediaSlides,
  type CachedMomentSlide,
} from './localMediaCache'

const SLIDE_OLD: CachedMomentSlide[] = [
  { dataUrl: 'data:image/webp;base64,OLDIMAGE', width: 640, height: 800, contentType: 'image/webp' },
]

const SLIDE_NEW: CachedMomentSlide[] = [
  { dataUrl: 'data:image/webp;base64,NEWHDIMAGE', width: 1600, height: 1200, contentType: 'image/webp' },
]

function createFakeCacheStorage() {
  const buckets = new Map<string, Map<string, Response>>()
  const open = async (name: string) => {
    let bucket = buckets.get(name)
    if (!bucket) {
      bucket = new Map<string, Response>()
      buckets.set(name, bucket)
    }
    return {
      match: async (req: string | URL | Request) => {
        const key = typeof req === 'string' ? req : req instanceof URL ? req.toString() : req.url
        const res = bucket!.get(key)
        return res ? res.clone() : undefined
      },
      put: async (req: string | URL | Request, res: Response) => {
        const key = typeof req === 'string' ? req : req instanceof URL ? req.toString() : req.url
        bucket!.set(key, res.clone())
      },
      delete: async (req: string | URL | Request) => {
        const key = typeof req === 'string' ? req : req instanceof URL ? req.toString() : req.url
        return bucket!.delete(key)
      },
      keys: async () => Array.from(bucket!.keys()).map((url) => new Request(url)),
    }
  }
  return {
    open,
    delete: async (name: string) => buckets.delete(name),
    _buckets: buckets,
  }
}

describe('localMediaCache mediaRev invalidation', () => {
  let fakeCaches: ReturnType<typeof createFakeCacheStorage>

  beforeEach(() => {
    fakeCaches = createFakeCacheStorage()
    vi.stubGlobal('window', { caches: fakeCaches })
  })

  afterEach(async () => {
    await clearAllDeviceMediaCaches()
    vi.unstubAllGlobals()
  })

  it('returns cached slides when stored mediaRev meets or exceeds expectedMediaRev', async () => {
    await saveCachedMomentMediaSlides('mom_1', SLIDE_NEW, 2)
    expect(await getCachedMomentMediaSlides('mom_1', 0)).toEqual(SLIDE_NEW)
    expect(await getCachedMomentMediaSlides('mom_1', 1)).toEqual(SLIDE_NEW)
    expect(await getCachedMomentMediaSlides('mom_1', 2)).toEqual(SLIDE_NEW)
  })

  it('invalidates cached slides when expectedMediaRev is newer than stored mediaRev', async () => {
    await saveCachedMomentMediaSlides('mom_2', SLIDE_OLD, 0)
    expect(await getCachedMomentMediaSlides('mom_2', 0)).toEqual(SLIDE_OLD)
    expect(await getCachedMomentMediaSlides('mom_2', 1)).toBeNull()

    await saveCachedMomentMediaSlides('mom_2', SLIDE_NEW, 1)
    expect(await getCachedMomentMediaSlides('mom_2', 1)).toEqual(SLIDE_NEW)
  })

  it('reads legacy array cache entries as mediaRev 0 and refreshes them when mediaRev bumps', async () => {
    const cache = await fakeCaches.open('ls-moments-fs-media-v1')
    const key = 'https://local-cache.lovesharing/moment-media/mom_legacy.json'
    await cache.put(
      key,
      new Response(JSON.stringify(SLIDE_OLD), {
        headers: { 'Content-Type': 'application/json' },
      }),
    )

    expect(await getCachedMomentMediaSlides('mom_legacy', 0)).toEqual(SLIDE_OLD)
    expect(await getCachedMomentMediaSlides('mom_legacy', 1)).toBeNull()
  })
})
