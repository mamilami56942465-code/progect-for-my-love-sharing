import { beforeEach, describe, expect, it } from 'vitest'
import {
  loadLocalSavedMoments,
  loadLocalTasteProfile,
  removeLocalMoment,
  resetLocalTastePreferences,
  saveLocalMomentDraft,
  saveLocalTasteProfile,
} from './localStore'
import {
  isSafeFirestoreMediaRef,
  isSafeMomentMediaUrl,
  parseFirestoreMediaRef,
} from './mediaUtils'
import { createEmptyTasteProfile } from './ranking'
import type { MomentRecord } from './types'

function makeLocalDraft(overrides: Partial<MomentRecord> = {}): MomentRecord {
  const now = Date.now()
  return {
    id: `local-${now.toString(36)}`,
    title: 'Fellowship Choir Photo',
    caption: 'Sunday morning gathering',
    category: 'worship',
    eventDate: '2026-12-28',
    familyLabel: 'Family 1',
    authorDisplayName: 'Eden',
    authorKind: 'member',
    mediaType: 'photos',
    mediaItems: [
      {
        url: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
        alt: 'Choir photo',
        kind: 'image',
        width: 800,
        height: 600,
      },
    ],
    status: 'published',
    viewCount: 1,
    completeCount: 0,
    rewatchCount: 0,
    skipCount: 0,
    amenCount: 0,
    loveCount: 0,
    saveCount: 0,
    reportCount: 0,
    createdAtMs: now,
    updatedAtMs: now,
    ...overrides,
  }
}

describe('localStore persistence & data-loss guards', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  it('persists valid data-image local drafts and returns true', () => {
    const draft = makeLocalDraft({ id: 'local-abc1' })
    expect(saveLocalMomentDraft(draft)).toBe(true)

    const loaded = loadLocalSavedMoments()
    expect(loaded).toHaveLength(1)
    expect(loaded[0].id).toBe('local-abc1')
    expect(loaded[0].mediaItems).toHaveLength(1)
  })

  it('filters out expired blob URL video drafts without deleting valid photo drafts', () => {
    const photoDraft = makeLocalDraft({ id: 'local-photo-ok' })
    const expiredBlobDraft = makeLocalDraft({
      id: 'local-video-expired',
      mediaType: 'video',
      mediaItems: [{ url: 'blob:http://localhost:3000/dead-uuid', alt: 'Old video', kind: 'video' }],
    })
    window.localStorage.setItem(
      'ls_moments_local_posts_v1',
      JSON.stringify([expiredBlobDraft, photoDraft, { broken: true }]),
    )

    const loaded = loadLocalSavedMoments()
    expect(loaded).toHaveLength(1)
    expect(loaded[0].id).toBe('local-photo-ok')
  })

  it('removes only the targeted local draft when deleting or migrating to cloud', () => {
    const a = makeLocalDraft({ id: 'local-a' })
    const b = makeLocalDraft({ id: 'local-b' })
    saveLocalMomentDraft(a)
    saveLocalMomentDraft(b)

    removeLocalMoment('local-a')
    const loaded = loadLocalSavedMoments()
    expect(loaded.map((m) => m.id)).toEqual(['local-b'])
  })

  it('preserves savedIds and reactions when resetting recommendation taste preferences', () => {
    const existing = createEmptyTasteProfile(1000)
    existing.savedIds = ['mom-1', 'mom-2']
    existing.reactedAmenIds = ['mom-1']
    existing.reactedLoveIds = ['mom-2']
    existing.categories = { worship: 5 }
    saveLocalTasteProfile(existing)

    const reset = resetLocalTastePreferences(loadLocalTasteProfile(1000))
    expect(reset.categories).toEqual({})
    expect(reset.savedIds).toEqual(['mom-1', 'mom-2'])
    expect(reset.reactedAmenIds).toEqual(['mom-1'])
    expect(reset.reactedLoveIds).toEqual(['mom-2'])
  })
})

describe('Firestore inline media reference guards', () => {
  it('accepts valid fs-media:// references and https:// URLs while rejecting unsafe schemes', () => {
    expect(isSafeFirestoreMediaRef('fs-media://mom-abc123-xy/0')).toBe(true)
    expect(isSafeFirestoreMediaRef('fs-media://mom-abc123-xy/7')).toBe(true)
    expect(isSafeFirestoreMediaRef('fs-media://mom-abc123-xy/8')).toBe(false)
    expect(isSafeFirestoreMediaRef('fs-media://bad/path/0')).toBe(false)
    expect(isSafeMomentMediaUrl('fs-media://mom-abc123-xy/0')).toBe(true)
    expect(isSafeMomentMediaUrl('https://example.com/photo.jpg')).toBe(true)
    expect(isSafeMomentMediaUrl('javascript:alert(1)')).toBe(false)
    expect(isSafeMomentMediaUrl('data:text/html;base64,PHNjcmlwdD4=')).toBe(false)
  })

  it('parses valid fs-media:// references cleanly', () => {
    expect(parseFirestoreMediaRef('fs-media://mom-abc123-xy/2')).toEqual({
      momentId: 'mom-abc123-xy',
      slideIndex: 2,
    })
    expect(parseFirestoreMediaRef('https://example.com/photo.jpg')).toBeNull()
  })
})

