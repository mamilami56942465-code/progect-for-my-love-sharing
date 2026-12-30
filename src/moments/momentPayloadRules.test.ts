import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { extractUserFacingError } from '../firebase/errorHandler'
import { BUILT_IN_ETHIOPIAN_WORSHIP_TRACKS } from './classicalLibrary'
import {
  computePerSlideByteBudget,
  deriveTitleFromCaption,
  getUtf8ByteLength,
  isValidFirestoreImageDataUrl,
  reorderItems,
  truncateToUtf8Bytes,
  validateMomentFirestorePayloads,
  validateStoryFirestorePayloads,
} from './mediaUtils'
import { publishLocalDraftToFirebase } from './repository'
import type { MomentRecord } from './types'

const rulesText = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf8')

function extractRuleKeyList(fnSignature: string, op: 'hasAll' | 'hasOnly'): string[] {
  const start = rulesText.indexOf(fnSignature)
  expect(start, `Missing rule helper ${fnSignature}`).toBeGreaterThan(-1)
  const slice = rulesText.slice(start, start + 2400)
  const re = new RegExp(`d\\.keys\\(\\)\\.${op}\\(\\[([^\\]]+)\\]\\)`)
  const match = slice.match(re)
  expect(match, `Missing ${op} list inside ${fnSignature}`).not.toBeNull()
  return (match?.[1] ?? '')
    .split(',')
    .map((s) => s.trim().replace(/^'|'$/g, ''))
    .filter(Boolean)
}

function assertMatchesKeyLists(fnSignature: string, payload: Record<string, unknown>) {
  const required = extractRuleKeyList(fnSignature, 'hasAll')
  const allowed = new Set(extractRuleKeyList(fnSignature, 'hasOnly'))
  for (const key of required) {
    expect(key in payload, `${fnSignature} requires "${key}"`).toBe(true)
  }
  for (const key of Object.keys(payload)) {
    expect(allowed.has(key), `${fnSignature} forbids unexpected key "${key}"`).toBe(true)
  }
}

describe('Moment, Story & Music payload alignment with firestore.rules', () => {
  it('validates Moment create payload without music (omitting optional commentCount)', () => {
    const momentId = 'mom-abc123-def45678'
    const payload = {
      id: momentId,
      title: 'Sunday Worship',
      caption: 'Blessed time together.',
      category: 'worship',
      eventDate: '2026-12-28',
      familyLabel: 'All Families',
      authorDisplayName: 'Samuel',
      authorKind: 'leader',
      authorUid: 'uid123456',
      mediaType: 'photos',
      mediaItems: [{ url: `fs-media://${momentId}/0`, alt: 'Sunday Worship (1)', kind: 'image' }],
      status: 'published',
      viewCount: 0,
      completeCount: 0,
      rewatchCount: 0,
      skipCount: 0,
      amenCount: 0,
      loveCount: 0,
      saveCount: 0,
      reportCount: 0,
      createdAt: 'SERVER_TS',
      updatedAt: 'SERVER_TS',
    }
    assertMatchesKeyLists('function isValidMoment(', payload)
    expect('commentCount' in payload).toBe(false)
    expect(payload.mediaItems[0].url).toMatch(/^fs-media:\/\/[a-zA-Z0-9_-]+\/[0-7]$/)
  })

  it('validates Moment create payload with Ethiopian Qenet worship music metadata', () => {
    for (const track of BUILT_IN_ETHIOPIAN_WORSHIP_TRACKS) {
      const momentId = 'mom-abc123-tracktest'
      const payload = {
        id: momentId,
        title: 'Prayer Night',
        caption: '',
        category: 'worship',
        eventDate: '2026-12-28',
        familyLabel: 'All Families',
        authorDisplayName: 'Eden',
        authorKind: 'member',
        authorUid: 'uidMember1',
        bgTrackId: track.id,
        bgTrackTitle: track.title.slice(0, 100),
        bgTrackArtist: track.composer.slice(0, 100),
        bgTrackStartSec: 12,
        bgTrackDurationSec: 15,
        mediaType: 'photos',
        mediaItems: [{ url: `fs-media://${momentId}/0`, alt: 'Prayer Night (1)', kind: 'image' }],
        status: 'published',
        viewCount: 0,
        completeCount: 0,
        rewatchCount: 0,
        skipCount: 0,
        amenCount: 0,
        loveCount: 0,
        saveCount: 0,
        reportCount: 0,
        createdAt: 'SERVER_TS',
        updatedAt: 'SERVER_TS',
      }
      assertMatchesKeyLists('function isValidMoment(', payload)
      expect(track.id).toMatch(/^[a-zA-Z0-9_-]{1,128}$/)
      expect(track.title.length).toBeLessThanOrEqual(100)
      expect(track.composer.length).toBeLessThanOrEqual(100)
    }
  })

  it('validates momentMedia and storyMedia slide prefix slicing rules', () => {
    const momentId = 'mom-abc123-media'
    const slideDataUrl = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA='
    const momentMedia = {
      id: momentId,
      momentId,
      authorUid: 'uid123456',
      slides: [
        {
          dataUrl: slideDataUrl,
          width: 680,
          height: 850,
          contentType: 'image/webp',
        },
      ],
      totalBytes: slideDataUrl.length,
      createdAt: 'SERVER_TS',
    }
    assertMatchesKeyLists('function isValidMomentMedia(', momentMedia)
    expect(slideDataUrl.slice(0, 23)).toBe('data:image/webp;base64,')
    expect('data:image/jpeg;base64,'.length).toBe(23)
    expect('data:image/png;base64,'.length).toBe(22)

    const manifestPayload = {
      id: momentId,
      momentId,
      authorUid: 'uid123456',
      slides: [],
      slideCount: 2,
      totalBytes: slideDataUrl.length * 2,
      createdAt: 'SERVER_TS',
    }
    assertMatchesKeyLists('function isValidMomentMedia(', manifestPayload)

    const slideDocPayload = {
      id: `${momentId}_0`,
      momentId,
      slideIndex: 0,
      authorUid: 'uid123456',
      dataUrl: slideDataUrl,
      width: 1080,
      height: 1350,
      contentType: 'image/webp',
      totalBytes: slideDataUrl.length,
      createdAt: 'SERVER_TS',
    }
    assertMatchesKeyLists('function isValidMomentSlideDoc(', slideDocPayload)

    const storyId = 'sty-abc123-media'
    const storyMedia = {
      id: storyId,
      storyId,
      authorUid: 'uid123456',
      dataUrl: slideDataUrl,
      width: 1080,
      height: 1350,
      contentType: 'image/webp',
      totalBytes: slideDataUrl.length,
      createdAt: 'SERVER_TS',
    }
    assertMatchesKeyLists('function isValidStoryMedia(', storyMedia)
  })

  it('formats permission-denied errors cleanly without misleading role instructions or raw JSON', () => {
    const unverifiedErr = new Error(
      JSON.stringify({
        error: 'Missing or insufficient permissions.',
        operationType: 'create',
        path: 'moments/mom-123',
        authInfo: { emailVerified: false },
      }),
    )
    expect(extractUserFacingError(unverifiedErr)).toBe(
      'Please sign in with a verified Google account to continue.',
    )

    const momentErr = new Error(
      JSON.stringify({
        error: 'Missing or insufficient permissions.',
        operationType: 'create',
        path: 'moments/mom-123',
        authInfo: { emailVerified: true },
      }),
    )
    const msg = extractUserFacingError(momentErr)
    expect(msg).toContain('Could not publish this post')
    expect(msg).toContain('(create moments)')
    expect(msg).not.toContain('Confirm your account role')
    expect(msg).not.toContain('{')

    const mediaErr = new Error(
      JSON.stringify({
        error: 'Missing or insufficient permissions.',
        operationType: 'create',
        path: 'momentMedia/mom-123',
        authInfo: { emailVerified: true },
      }),
    )
    const mediaMsg = extractUserFacingError(mediaErr)
    expect(mediaMsg).toContain('Could not publish this post')
    expect(mediaMsg).toContain('(create momentMedia)')
    expect(mediaMsg).not.toContain('Confirm your account role')
    expect(mediaMsg).not.toContain('{')

    const storyErr = new Error(
      JSON.stringify({
        error: 'Missing or insufficient permissions.',
        operationType: 'create',
        path: 'stories/sty-123',
        authInfo: { emailVerified: true },
      }),
    )
    expect(extractUserFacingError(storyErr)).toContain('Could not publish this Story')
    expect(extractUserFacingError(storyErr)).toContain('(create stories)')

    const storyMediaErr = new Error(
      JSON.stringify({
        error: 'Missing or insufficient permissions.',
        operationType: 'create',
        path: 'storyMedia/sty-123',
        authInfo: { emailVerified: true },
      }),
    )
    expect(extractUserFacingError(storyMediaErr)).toContain('(create storyMedia)')

    const claimMissingErr = new Error(
      JSON.stringify({
        error: 'Missing or insufficient permissions.',
        operationType: 'create',
        path: 'moments/mom-123',
        authInfo: { emailVerified: true, emailVerifiedClaim: false },
      }),
    )
    expect(extractUserFacingError(claimMissingErr)).toBe(
      'Please sign in with a verified Google account to continue.',
    )
  })

  it('rejects invalid saved drafts cleanly in publishLocalDraftToFirebase', async () => {
    const baseDraft: MomentRecord = {
      id: 'mom-cloud-123',
      title: 'Old Poster',
      caption: '',
      category: 'family',
      eventDate: '2026-12-28',
      familyLabel: 'All Families',
      authorDisplayName: 'Leader',
      authorKind: 'leader',
      authorUid: null,
      authorMemberCode: null,
      mediaType: 'photos',
      mediaItems: [{ url: 'data:image/jpeg;base64,/9j/4AAQ', alt: 'Poster', kind: 'image' }],
      status: 'published',
      viewCount: 0,
      completeCount: 0,
      rewatchCount: 0,
      skipCount: 0,
      amenCount: 0,
      loveCount: 0,
      saveCount: 0,
      reportCount: 0,
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
    }

    await expect(publishLocalDraftToFirebase(baseDraft)).rejects.toThrow(
      'Only device-only drafts can be uploaded this way.',
    )

    await expect(
      publishLocalDraftToFirebase({
        ...baseDraft,
        id: 'local-video-1',
        mediaType: 'video',
      }),
    ).rejects.toThrow('Local video drafts must be selected again')

    await expect(
      publishLocalDraftToFirebase({
        ...baseDraft,
        id: 'local-empty-1',
        mediaItems: [],
      }),
    ).rejects.toThrow('No uploadable photos were found')
  })

  it('computes safe free-tier per-slide budgets and reorders multi-photo arrays cleanly', () => {
    expect(computePerSlideByteBudget(1)).toBe(680_000)
    expect(computePerSlideByteBudget(8)).toBe(680_000)
    expect(computePerSlideByteBudget(20)).toBe(680_000)
    expect(computePerSlideByteBudget(4, 700_000)).toBe(175_000)
    expect(computePerSlideByteBudget(8, 300_000)).toBe(55_000)

    expect(deriveTitleFromCaption('')).toBe('Fellowship Moment')
    expect(deriveTitleFromCaption('Blessed Sunday fellowship! See you all next week.')).toBe(
      'Blessed Sunday fellowship',
    )
    expect(deriveTitleFromCaption('A'.repeat(80)).endsWith('…')).toBe(true)

    expect(reorderItems(['a', 'b', 'c'], 2, 0)).toEqual(['c', 'a', 'b'])
    expect(reorderItems(['a', 'b', 'c'], 0, 1)).toEqual(['b', 'a', 'c'])
    expect(reorderItems(['a', 'b', 'c'], 0, 0)).toEqual(['a', 'b', 'c'])
    expect(reorderItems(['a', 'b', 'c'], -1, 2)).toEqual(['a', 'b', 'c'])
  })

  it('validates Firestore image data URLs and pre-write moment payloads against rule limits', () => {
    const validWebp = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA='
    expect(isValidFirestoreImageDataUrl(validWebp)).toBe(true)
    expect(isValidFirestoreImageDataUrl('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=')).toBe(false)
    expect(isValidFirestoreImageDataUrl('https://example.com/pic.jpg')).toBe(false)
    expect(isValidFirestoreImageDataUrl('data:image/jpeg;base64,' + 'A'.repeat(770_000))).toBe(false)
    expect(isValidFirestoreImageDataUrl('data:image/jpeg;base64,' + 'A'.repeat(230_000), 220_000)).toBe(
      false,
    )

    const ok = validateMomentFirestorePayloads({
      momentId: 'mom-test-123',
      authorUid: 'uid-abc-123',
      title: 'Fellowship Sunday',
      caption: 'Blessed morning.',
      category: 'worship',
      eventDate: '2026-12-29',
      familyLabel: 'Family 1',
      authorDisplayName: 'Eden',
      authorKind: 'leader',
      mediaType: 'photos',
      mediaUrls: ['fs-media://mom-test-123/0'],
      slides: [{ dataUrl: validWebp, width: 680, height: 850, contentType: 'image/webp' }],
      totalBytes: validWebp.length,
    })
    expect(ok.valid).toBe(true)
    expect(ok.errors).toEqual([])

    const bad = validateMomentFirestorePayloads({
      momentId: 'bad id!',
      authorUid: 'uid-abc-123',
      title: '',
      caption: 'ok',
      category: 'worship',
      eventDate: '2026-02-31',
      familyLabel: 'Family 1',
      authorDisplayName: 'Eden',
      authorKind: 'leader',
      mediaType: 'photos',
      mediaUrls: ['fs-media://bad/0'],
      slides: [{ dataUrl: validWebp, width: 1700, height: 800, contentType: 'image/webp' }],
      totalBytes: 790_000,
    })
    expect(bad.valid).toBe(false)
    expect(bad.errors.length).toBeGreaterThanOrEqual(4)
  })

  it('explains invalid-argument, failed-precondition, and unauthenticated errors cleanly', () => {
    expect(
      extractUserFacingError(
        Object.assign(new Error('Document exceeds the maximum allowed size'), {
          code: 'invalid-argument',
        }),
      ),
    ).toContain('too large or malformed')

    expect(
      extractUserFacingError(
        Object.assign(new Error('The query requires an index.'), {
          code: 'failed-precondition',
        }),
      ),
    ).toContain('feed index')

    expect(
      extractUserFacingError(
        Object.assign(new Error('Missing auth token'), {
          code: 'unauthenticated',
        }),
      ),
    ).toContain('sign-in session expired')
  })

  it('supports Amharic UTF-8 byte lengths cleanly and rejects skewed Story timestamps', () => {
    const amharicSample = 'እግዚአብሔር ፍቅር ነው'
    expect(getUtf8ByteLength(amharicSample)).toBeGreaterThan(amharicSample.length)
    const longAmharic = 'ሀ'.repeat(150) // 450 UTF-8 bytes
    const truncated = truncateToUtf8Bytes(longAmharic, 360)
    expect(getUtf8ByteLength(truncated)).toBeLessThanOrEqual(360)
    expect(truncated.length).toBe(120)

    const validWebp = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA='
    const nowMs = Date.now()
    const validStory = validateStoryFirestorePayloads({
      storyId: 'sty-test-123',
      authorUid: 'uid-abc-123',
      authorDisplayName: 'ሰላም',
      familyLabel: 'All Families',
      mediaUrl: 'fs-story://sty-test-123',
      dataUrl: validWebp,
      width: 680,
      height: 850,
      contentType: 'image/webp',
      totalBytes: validWebp.length,
      caption: amharicSample,
      textOverlay: 'የእሁድ አምልኮ',
      textColor: '#ffffff',
      textPosition: 'center',
      expiresAtMs: nowMs + 24 * 60 * 60 * 1000,
      nowMs,
    })
    expect(validStory.valid).toBe(true)

    const oversizedStory = validateStoryFirestorePayloads({
      storyId: 'sty-test-789',
      authorUid: 'uid-abc-123',
      authorDisplayName: 'Eden',
      familyLabel: 'All Families',
      mediaUrl: 'fs-story://sty-test-789',
      dataUrl: validWebp,
      width: 720,
      height: 1700,
      contentType: 'image/webp',
      totalBytes: validWebp.length,
      expiresAtMs: nowMs + 24 * 60 * 60 * 1000,
      nowMs,
    })
    expect(oversizedStory.valid).toBe(false)
    expect(oversizedStory.errors[0]).toContain('height')

    const skewedStory = validateStoryFirestorePayloads({
      storyId: 'sty-test-456',
      authorUid: 'uid-abc-123',
      authorDisplayName: 'Eden',
      familyLabel: 'All Families',
      mediaUrl: 'fs-story://sty-test-456',
      dataUrl: validWebp,
      width: 680,
      height: 850,
      contentType: 'image/webp',
      totalBytes: validWebp.length,
      expiresAtMs: nowMs - 1000,
      nowMs,
    })
    expect(skewedStory.valid).toBe(false)
    expect(skewedStory.errors[0]).toContain('date and time')
  })
})
