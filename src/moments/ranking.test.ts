import { describe, expect, it } from 'vitest'
import {
  buildStoriesTray,
  computeColdStartBoost,
  computeFreshnessDecay,
  computeWilsonScore,
  createEmptyTasteProfile,
  rankExploreGrid,
  rankFeedWithMMRAndFairness,
  rankLatestFeed,
  rerankUpcomingQueue,
  updateLocalAffinity,
} from './ranking'
import { isSafeMediaUrl, isValidIsoCalendarDate, validateMomentDraft } from './mediaUtils'
import type { MomentRecord } from './types'

const NOW = Date.UTC(2026, 11, 27, 12, 0, 0)
const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR

function makeMoment(overrides: Partial<MomentRecord> = {}): MomentRecord {
  return {
    id: overrides.id ?? 'm-1',
    title: overrides.title ?? 'Sample Moment',
    caption: overrides.caption ?? 'Fellowship recap caption.',
    category: overrides.category ?? 'worship',
    eventDate: overrides.eventDate ?? '2026-12-26',
    familyLabel: overrides.familyLabel ?? 'Family 1',
    authorDisplayName: overrides.authorDisplayName ?? 'Dawit',
    authorKind: overrides.authorKind ?? 'member',
    mediaType: overrides.mediaType ?? 'photos',
    mediaItems: overrides.mediaItems ?? [
      { url: 'https://example.com/a.jpg', alt: 'Photo', kind: 'image' },
    ],
    status: overrides.status ?? 'published',
    isShowcase: overrides.isShowcase,
    viewCount: overrides.viewCount ?? 40,
    completeCount: overrides.completeCount ?? 25,
    rewatchCount: overrides.rewatchCount ?? 5,
    skipCount: overrides.skipCount ?? 2,
    amenCount: overrides.amenCount ?? 10,
    loveCount: overrides.loveCount ?? 12,
    saveCount: overrides.saveCount ?? 6,
    reportCount: overrides.reportCount ?? 0,
    createdAtMs: overrides.createdAtMs ?? NOW - 12 * HOUR,
    updatedAtMs: overrides.updatedAtMs ?? NOW - 12 * HOUR,
  }
}

describe('Moments Hybrid Ranking Engine (TikTok + Instagram)', () => {
  it('Wilson score prevents a lucky 1-view post from crushing a proven recap', () => {
    const lucky = makeMoment({
      id: 'lucky',
      viewCount: 1,
      completeCount: 1,
      rewatchCount: 0,
      skipCount: 0,
      amenCount: 0,
      loveCount: 1,
      saveCount: 0,
    })
    const proven = makeMoment({
      id: 'proven',
      viewCount: 100,
      completeCount: 78,
      rewatchCount: 22,
      skipCount: 4,
      amenCount: 45,
      loveCount: 55,
      saveCount: 28,
    })
    expect(computeWilsonScore(proven)).toBeGreaterThan(computeWilsonScore(lucky))
  })

  it('freshness decay has ~3.5 day half-life and never returns NaN or negative', () => {
    const fresh = computeFreshnessDecay(NOW, NOW)
    const mid = computeFreshnessDecay(NOW - 3.5 * DAY, NOW)
    const old = computeFreshnessDecay(NOW - 30 * DAY, NOW)
    expect(fresh).toBeCloseTo(1, 5)
    expect(mid).toBeGreaterThan(0.45)
    expect(mid).toBeLessThan(0.55)
    expect(old).toBeGreaterThan(0)
    expect(old).toBeLessThan(mid)
  })

  it('grants cold-start exploration boost strictly to new low-view posts', () => {
    const brandNew = makeMoment({ id: 'new', viewCount: 2, createdAtMs: NOW - 4 * HOUR })
    const matured = makeMoment({ id: 'old-views', viewCount: 20, createdAtMs: NOW - 4 * HOUR })
    const staleLowViews = makeMoment({ id: 'stale', viewCount: 2, createdAtMs: NOW - 72 * HOUR })
    expect(computeColdStartBoost(brandNew, NOW)).toBeGreaterThan(0.2)
    expect(computeColdStartBoost(matured, NOW)).toBe(0)
    expect(computeColdStartBoost(staleLowViews, NOW)).toBe(0)
  })

  it('updates local taste affinity immediately and keeps bounds clamped', () => {
    let profile = createEmptyTasteProfile(NOW)
    const worship = makeMoment({ id: 'w1', category: 'worship', mediaType: 'video' })
    const outreach = makeMoment({ id: 'o1', category: 'outreach', mediaType: 'photos' })

    profile = updateLocalAffinity(profile, worship, 'save', NOW)
    profile = updateLocalAffinity(profile, worship, 'save', NOW)
    profile = updateLocalAffinity(profile, outreach, 'show-less', NOW)

    expect(profile.categories.worship).toBeLessThanOrEqual(0.45)
    expect(profile.categories.outreach).toBe(-0.35)
    expect(profile.hiddenIds).toContain('o1')
  })

  it('enforces family fairness cap (max 2 from same family in any 5-card window)', () => {
    const candidates = [
      makeMoment({ id: 'f1-a', familyLabel: 'Family 1', category: 'worship', loveCount: 80 }),
      makeMoment({ id: 'f1-b', familyLabel: 'Family 1', category: 'family', loveCount: 79 }),
      makeMoment({ id: 'f1-c', familyLabel: 'Family 1', category: 'campus', loveCount: 78 }),
      makeMoment({ id: 'f1-d', familyLabel: 'Family 1', category: 'recap', loveCount: 77 }),
      makeMoment({ id: 'f2-a', familyLabel: 'Family 2', category: 'outreach', loveCount: 30 }),
      makeMoment({ id: 'f3-a', familyLabel: 'Family 3', category: 'testimony', loveCount: 28 }),
      makeMoment({ id: 'f4-a', familyLabel: 'Family 4', category: 'campus', loveCount: 25 }),
      makeMoment({ id: 'f5-a', familyLabel: 'Family 5', category: 'worship', loveCount: 22 }),
      makeMoment({ id: 'f6-a', familyLabel: 'Family 6', category: 'family', loveCount: 20 }),
      makeMoment({ id: 'f7-a', familyLabel: 'Family 7', category: 'outreach', loveCount: 18 }),
    ]
    const ranked = rankFeedWithMMRAndFairness(candidates, createEmptyTasteProfile(NOW), {
      nowMs: NOW,
    })
    for (let i = 0; i <= ranked.length - 5; i++) {
      const windowSlice = ranked.slice(i, i + 5)
      const f1Count = windowSlice.filter((x) => x.moment.familyLabel === 'Family 1').length
      expect(f1Count).toBeLessThanOrEqual(2)
    }
  })

  it('injects an evergreen throwback recap every 5th slot', () => {
    const fresh = Array.from({ length: 5 }, (_, i) =>
      makeMoment({
        id: `fresh-${i}`,
        familyLabel: `Group ${i + 1}`,
        category: i % 2 === 0 ? 'worship' : 'campus',
        createdAtMs: NOW - (i + 1) * HOUR,
      }),
    )
    const throwback = makeMoment({
      id: 'tb-1',
      familyLabel: 'Family 6',
      category: 'recap',
      saveCount: 35,
      loveCount: 60,
      createdAtMs: NOW - 24 * DAY,
    })
    const ranked = rankFeedWithMMRAndFairness([...fresh, throwback], createEmptyTasteProfile(NOW), {
      nowMs: NOW,
    })
    expect(ranked[4]?.moment.id).toBe('tb-1')
    expect(ranked[4]?.isThrowback).toBe(true)
  })

  it('re-ranks only upcoming cards without shifting the currently active card', () => {
    const m0 = makeMoment({ id: 'active', category: 'campus', loveCount: 40 })
    const m1 = makeMoment({ id: 'outreach-next', category: 'outreach', loveCount: 20, familyLabel: 'Family 2' })
    const m2 = makeMoment({ id: 'worship-next', category: 'worship', loveCount: 18, familyLabel: 'Family 3' })
    const initial = rankFeedWithMMRAndFairness([m0, m1, m2], createEmptyTasteProfile(NOW), {
      nowMs: NOW,
    })
    const activeId = initial[0].moment.id
    let taste = createEmptyTasteProfile(NOW)
    taste = updateLocalAffinity(taste, m2, 'save', NOW)
    const updated = rerankUpcomingQueue(initial, 0, taste, { nowMs: NOW })

    expect(updated[0].moment.id).toBe(activeId)
    expect(updated[1].moment.id).toBe('worship-next')
  })

  it('orders Stories tray unseen first, then viewer family closeness, then newest', () => {
    const seenFamily = makeMoment({
      id: 'seen-fam',
      familyLabel: 'Family 1',
      createdAtMs: NOW - 1 * HOUR,
    })
    const unseenOther = makeMoment({
      id: 'unseen-other',
      familyLabel: 'Family 4',
      createdAtMs: NOW - 6 * HOUR,
    })
    const unseenFamily = makeMoment({
      id: 'unseen-fam',
      familyLabel: 'Family 1',
      createdAtMs: NOW - 12 * HOUR,
    })
    const profile = { ...createEmptyTasteProfile(NOW), seenStoryIds: ['seen-fam'] }
    const tray = buildStoriesTray([seenFamily, unseenOther, unseenFamily], profile, {
      viewerFamilyLabel: 'Family 1',
      nowMs: NOW,
    })
    expect(tray.map((item) => item.moment.id)).toEqual([
      'unseen-fam',
      'unseen-other',
      'seen-fam',
    ])
  })

  it('filters Explore grid by category and excludes hidden/unpublished moments', () => {
    const items = [
      makeMoment({ id: 'w1', category: 'worship', saveCount: 15 }),
      makeMoment({ id: 'w2', category: 'worship', status: 'hidden', saveCount: 50 }),
      makeMoment({ id: 'o1', category: 'outreach', saveCount: 20 }),
    ]
    const worshipOnly = rankExploreGrid(items, createEmptyTasteProfile(NOW), 'worship')
    expect(worshipOnly.map((e) => e.moment.id)).toEqual(['w1'])
  })

  it('validates moment draft bounds matching blueprint and rules', () => {
    expect(
      validateMomentDraft({
        title: 'Friday Worship Night',
        caption: 'Grateful evening together.',
        category: 'worship',
        eventDate: '2026-12-26',
        familyLabel: 'All Families',
        authorDisplayName: 'Samuel',
        mediaType: 'photos',
        fileCount: 3,
      }).valid,
    ).toBe(true)

    const invalid = validateMomentDraft({
      title: '',
      caption: 'x'.repeat(650),
      category: 'worship',
      eventDate: 'bad-date',
      familyLabel: 'Family 1',
      authorDisplayName: '',
      mediaType: 'video',
      fileCount: 2,
      videoSizeBytes: 30 * 1024 * 1024,
    })
    expect(invalid.valid).toBe(false)
    expect(invalid.errors.length).toBeGreaterThanOrEqual(4)
  })

  it('always ranks real uploaded moments ahead of starter previews on every surface', () => {
    const preview = makeMoment({
      id: 'showcase-hot',
      isShowcase: true,
      title: 'Starter Preview',
      createdAtMs: NOW - 1 * HOUR,
      viewCount: 100,
      loveCount: 99,
      amenCount: 99,
      saveCount: 99,
    })
    const realUpload = makeMoment({
      id: 'mom-real-first',
      isShowcase: false,
      title: 'First Real Team Upload',
      createdAtMs: NOW - 5 * DAY,
      viewCount: 0,
      loveCount: 0,
      amenCount: 0,
      saveCount: 0,
    })
    const profile = createEmptyTasteProfile(NOW)
    expect(rankFeedWithMMRAndFairness([preview, realUpload], profile, { nowMs: NOW })[0]?.moment.id).toBe(
      'mom-real-first',
    )
    expect(rankLatestFeed([preview, realUpload], profile)[0]?.moment.id).toBe('mom-real-first')
    expect(rankExploreGrid([preview, realUpload], profile)[0]?.moment.id).toBe('mom-real-first')
    expect(buildStoriesTray([preview, realUpload], profile, { nowMs: NOW })[0]?.moment.id).toBe(
      'mom-real-first',
    )
  })

  it('blocks unsafe media URLs and rejects impossible calendar dates', () => {
    expect(isSafeMediaUrl('https://firebasestorage.googleapis.com/v0/b/x/o/photo.webp')).toBe(true)
    expect(isSafeMediaUrl('javascript:alert(1)')).toBe(false)
    expect(isSafeMediaUrl('data:text/html,<script>alert(1)</script>')).toBe(false)
    expect(isSafeMediaUrl('http://insecure.example.com/a.jpg')).toBe(false)
    expect(isSafeMediaUrl('//evil.example.com/a.jpg', true)).toBe(false)

    expect(isValidIsoCalendarDate('2026-12-27')).toBe(true)
    expect(isValidIsoCalendarDate('2026-02-31')).toBe(false)
    expect(isValidIsoCalendarDate('2026-99-99')).toBe(false)
    expect(isValidIsoCalendarDate('not-a-date')).toBe(false)
  })
})
