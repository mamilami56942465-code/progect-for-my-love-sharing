import {
  MOMENT_CATEGORY_MAP,
  type LocalTasteProfile,
  type MomentCategory,
  type MomentRecord,
  type RankedMomentEntry,
  type TasteSignal,
  type ViewerContext,
} from './types'

const DAY_MS = 24 * 60 * 60 * 1000
const HOUR_MS = 60 * 60 * 1000

export const TASTE_MIN = -0.35
export const TASTE_MAX = 0.45
export const COLD_START_MAX_VIEWS = 15
export const COLD_START_MAX_AGE_HOURS = 48
export const STORIES_WINDOW_HOURS = 72
export const THROWBACK_MIN_AGE_DAYS = 14
export const THROWBACK_INTERVAL = 5
export const FAMILY_CAP_WINDOW = 5
export const FAMILY_CAP_MAX = 2

const SIGNAL_DELTAS: Record<TasteSignal, number> = {
  complete: 0.08,
  rewatch: 0.14,
  amen: 0.18,
  love: 0.18,
  save: 0.28,
  skip: -0.12,
  'show-less': -0.35,
}

export function createEmptyTasteProfile(nowMs = Date.now()): LocalTasteProfile {
  return {
    categories: {},
    mediaTypes: {},
    families: {},
    authors: {},
    seenIds: [],
    seenStoryIds: [],
    hiddenIds: [],
    savedIds: [],
    reactedAmenIds: [],
    reactedLoveIds: [],
    lastUpdatedMs: nowMs,
  }
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val))
}

/**
 * Wilson score lower bound (z = 1.28 ≈ 80% one-sided confidence, responsive for
 * campus-scale sample sizes) comparing weighted positive signals against total
 * exposure plus negative fast-skip friction.
 */
export function computeWilsonScore(moment: MomentRecord, z = 1.28): number {
  const views = Math.max(0, moment.viewCount)
  const positive =
    Math.max(0, moment.saveCount) * 3.0 +
    Math.max(0, moment.rewatchCount) * 2.5 +
    Math.max(0, moment.completeCount) * 2.0 +
    Math.max(0, moment.loveCount) * 1.5 +
    Math.max(0, moment.amenCount) * 1.3

  const negative = Math.max(0, moment.skipCount) * 2.0
  // Normalize trial count so heavy multi-signal interactions stay in [0, 1].
  const effectiveTrials = Math.max(views * 3.0 + negative, positive + negative)
  if (effectiveTrials <= 0) return 0

  const p = clamp(positive / effectiveTrials, 0, 1)
  const z2 = z * z
  const denom = 1 + z2 / effectiveTrials
  const center = p + z2 / (2 * effectiveTrials)
  const margin = z * Math.sqrt((p * (1 - p) + z2 / (4 * effectiveTrials)) / effectiveTrials)
  return clamp((center - margin) / denom, 0, 1)
}

/**
 * Smooth power-law freshness decay with ~3.5-day half-life: 1 / (1 + days / 4)^1.1
 */
export function computeFreshnessDecay(createdAtMs: number, nowMs: number): number {
  const ageDays = Math.max(0, (nowMs - createdAtMs) / DAY_MS)
  return 1 / Math.pow(1 + ageDays / 4, 1.1)
}

/**
 * TikTok-style cold-start exploration pool: brand-new uploads (< 15 views and < 48h old)
 * receive a guaranteed additive boost that decays linearly to 0 at 15 views.
 */
export function computeColdStartBoost(moment: MomentRecord, nowMs: number): number {
  const ageHours = Math.max(0, (nowMs - moment.createdAtMs) / HOUR_MS)
  if (ageHours >= COLD_START_MAX_AGE_HOURS || moment.viewCount >= COLD_START_MAX_VIEWS) {
    return 0
  }
  const viewFactor = (COLD_START_MAX_VIEWS - Math.max(0, moment.viewCount)) / COLD_START_MAX_VIEWS
  const ageFactor = (COLD_START_MAX_AGE_HOURS - ageHours) / COLD_START_MAX_AGE_HOURS
  return 0.28 * viewFactor * (0.5 + 0.5 * ageFactor)
}

/**
 * Gently relaxes local taste weights toward zero between sessions so the feed
 * never freezes into a stale filter bubble.
 */
export function decayTasteProfile(profile: LocalTasteProfile, nowMs = Date.now()): LocalTasteProfile {
  const elapsedDays = Math.max(0, (nowMs - profile.lastUpdatedMs) / DAY_MS)
  if (elapsedDays < 0.25) return profile
  const factor = Math.pow(0.88, Math.min(elapsedDays, 30))

  const scalePartial = <K extends string>(src: Partial<Record<K, number>>): Partial<Record<K, number>> => {
    const out: Partial<Record<K, number>> = {}
    for (const key of Object.keys(src) as K[]) {
      const next = (src[key] ?? 0) * factor
      if (Math.abs(next) >= 0.005) out[key] = Number(next.toFixed(4))
    }
    return out
  }

  const scaleRecord = (src: Record<string, number>): Record<string, number> => {
    const out: Record<string, number> = {}
    for (const key of Object.keys(src)) {
      const next = (src[key] ?? 0) * factor
      if (Math.abs(next) >= 0.005) out[key] = Number(next.toFixed(4))
    }
    return out
  }

  return {
    ...profile,
    categories: scalePartial(profile.categories),
    mediaTypes: scalePartial(profile.mediaTypes),
    families: scaleRecord(profile.families),
    authors: scaleRecord(profile.authors),
    lastUpdatedMs: nowMs,
  }
}

/**
 * Monolith-style real-time local affinity update. Applies immediately to the
 * upcoming queue without touching the currently visible card.
 */
export function updateLocalAffinity(
  profile: LocalTasteProfile,
  moment: MomentRecord,
  signal: TasteSignal,
  nowMs = Date.now(),
): LocalTasteProfile {
  const delta = SIGNAL_DELTAS[signal]
  const nextCat = clamp((profile.categories[moment.category] ?? 0) + delta, TASTE_MIN, TASTE_MAX)
  const nextType = clamp(
    (profile.mediaTypes[moment.mediaType] ?? 0) + delta * 0.5,
    TASTE_MIN,
    TASTE_MAX,
  )

  const familyKey = moment.familyLabel.trim().toLowerCase()
  const authorKey = moment.authorDisplayName.trim().toLowerCase()

  const nextFamilies = { ...profile.families }
  if (familyKey && signal !== 'skip') {
    nextFamilies[familyKey] = clamp((nextFamilies[familyKey] ?? 0) + delta * 0.65, TASTE_MIN, TASTE_MAX)
  }

  const nextAuthors = { ...profile.authors }
  if (authorKey && (signal === 'love' || signal === 'amen' || signal === 'save' || signal === 'show-less')) {
    nextAuthors[authorKey] = clamp((nextAuthors[authorKey] ?? 0) + delta * 0.55, TASTE_MIN, TASTE_MAX)
  }

  const nextHidden =
    signal === 'show-less' && !profile.hiddenIds.includes(moment.id)
      ? [...profile.hiddenIds.slice(-199), moment.id]
      : profile.hiddenIds

  return {
    ...profile,
    categories: {
      ...profile.categories,
      [moment.category]: Number(nextCat.toFixed(4)),
    },
    mediaTypes: {
      ...profile.mediaTypes,
      [moment.mediaType]: Number(nextType.toFixed(4)),
    },
    families: nextFamilies,
    authors: nextAuthors,
    hiddenIds: nextHidden,
    lastUpdatedMs: nowMs,
  }
}

export function computeFamilyCloseness(
  moment: MomentRecord,
  profile: LocalTasteProfile,
  viewerFamilyLabel?: string | null,
): number {
  let boost = 0
  const mFam = moment.familyLabel.trim().toLowerCase()
  const vFam = viewerFamilyLabel?.trim().toLowerCase() ?? ''
  if (vFam && mFam && mFam === vFam) {
    boost += 0.16
  }
  const famAffinity = profile.families[mFam] ?? 0
  const authorAffinity = profile.authors[moment.authorDisplayName.trim().toLowerCase()] ?? 0
  boost += clamp(famAffinity * 0.45 + authorAffinity * 0.35, -0.1, 0.2)
  return boost
}

export function computeLocalAffinityScore(
  moment: MomentRecord,
  profile: LocalTasteProfile,
): { affinity: number; skipPenalty: number } {
  const catWeight = profile.categories[moment.category] ?? 0
  const typeWeight = profile.mediaTypes[moment.mediaType] ?? 0
  const raw = catWeight * 0.8 + typeWeight * 0.2
  if (raw < 0) {
    return { affinity: 0, skipPenalty: Math.min(0.45, Math.abs(raw)) }
  }
  return { affinity: Math.min(0.45, raw), skipPenalty: 0 }
}

function buildReasonLine(args: {
  moment: MomentRecord
  isColdStart: boolean
  isThrowback: boolean
  matchesFamily: boolean
  hasAffinity: boolean
  wilson: number
}): string {
  const fam = args.moment.familyLabel.trim() || 'Fellowship'
  if (args.isThrowback) return `Past recap · ${fam}`
  if (args.isColdStart) return `New · ${fam}`
  if (args.matchesFamily) return `From your family · ${fam}`
  if (args.hasAffinity) return `Because you enjoy ${MOMENT_CATEGORY_MAP[args.moment.category].label}`
  if (args.wilson >= 0.35) return `Most cherished · ${fam}`
  return `Recent highlight · ${fam}`
}

function pairSimilarity(a: MomentRecord, b: MomentRecord): number {
  let sim = 0
  if (a.category === b.category) sim += 0.55
  if (a.familyLabel.trim().toLowerCase() === b.familyLabel.trim().toLowerCase()) sim += 0.3
  if (a.authorDisplayName.trim().toLowerCase() === b.authorDisplayName.trim().toLowerCase()) {
    sim += 0.25
  }
  if (a.mediaType === b.mediaType) sim += 0.1
  return Math.min(1, sim)
}

export function isEligibleMoment(moment: MomentRecord, profile: LocalTasteProfile): boolean {
  if (moment.status !== 'published') return false
  if (moment.mediaItems.length === 0) return false
  if (profile.hiddenIds.includes(moment.id)) return false
  return true
}

export function scoreMomentForViewer(
  moment: MomentRecord,
  profile: LocalTasteProfile,
  context: ViewerContext = {},
): RankedMomentEntry {
  const nowMs = context.nowMs ?? Date.now()
  const wilson = computeWilsonScore(moment)
  const freshness = computeFreshnessDecay(moment.createdAtMs, nowMs)
  const coldStart = computeColdStartBoost(moment, nowMs)
  const closeness = computeFamilyCloseness(moment, profile, context.viewerFamilyLabel)
  const { affinity, skipPenalty } = computeLocalAffinityScore(moment, profile)

  const seenPenalty = profile.seenIds.includes(moment.id) ? 0.32 : 0
  const score = 1.15 * wilson * freshness + affinity + closeness + coldStart - skipPenalty - seenPenalty

  const ageDays = Math.max(0, (nowMs - moment.createdAtMs) / DAY_MS)
  const isThrowback = ageDays >= THROWBACK_MIN_AGE_DAYS && wilson >= 0.2
  const matchesFamily = Boolean(
    context.viewerFamilyLabel &&
      moment.familyLabel.trim().toLowerCase() === context.viewerFamilyLabel.trim().toLowerCase(),
  )

  return {
    moment,
    score: Number(score.toFixed(5)),
    reason: moment.isShowcase
      ? 'Sample preview'
      : buildReasonLine({
          moment,
          isColdStart: coldStart > 0,
          isThrowback: false,
          matchesFamily,
          hasAffinity: affinity >= 0.12,
          wilson,
        }),
    isThrowback,
    isColdStart: !moment.isShowcase && coldStart > 0,
  }
}

/**
 * Full Stage 2 + Stage 3 hybrid ranker:
 * - Hybrid Wilson × Freshness + Affinity + Family Closeness + Cold-Start − SkipPenalty
 * - MMR anti-repetition sweep (0.78 × Score − 0.22 × MaxSimToLast3)
 * - Family Fairness cap: at most 2 posts from the same family inside any 5-card window
 * - Avoids 3 back-to-back posts of the exact same category whenever alternatives exist
 * - Injects 1 evergreen Throwback recap (> 14 days old, top Wilson) roughly every 5th slot
 */
function rankRealPartition(
  candidates: MomentRecord[],
  profile: LocalTasteProfile,
  context: ViewerContext = {},
): RankedMomentEntry[] {
  const nowMs = context.nowMs ?? Date.now()
  const eligible = candidates.filter((m) => isEligibleMoment(m, profile))
  if (eligible.length === 0) return []

  const scored = eligible.map((m) => scoreMomentForViewer(m, profile, context))
  const seenSet = new Set(profile.seenIds)

  const throwbackPool = scored
    .filter((entry) => {
      const ageDays = (nowMs - entry.moment.createdAtMs) / DAY_MS
      return ageDays >= THROWBACK_MIN_AGE_DAYS
    })
    .sort((a, b) => {
      const aSeen = seenSet.has(a.moment.id) ? 1 : 0
      const bSeen = seenSet.has(b.moment.id) ? 1 : 0
      if (aSeen !== bSeen) return aSeen - bSeen
      return computeWilsonScore(b.moment) - computeWilsonScore(a.moment)
    })

  const remaining = [...scored]
  const usedIds = new Set<string>()
  const output: RankedMomentEntry[] = []

  const violatesFamilyCap = (candidate: MomentRecord): boolean => {
    const fam = candidate.familyLabel.trim().toLowerCase()
    if (!fam) return false
    const windowItems = output.slice(-(FAMILY_CAP_WINDOW - 1))
    const count = windowItems.filter(
      (item) => item.moment.familyLabel.trim().toLowerCase() === fam,
    ).length
    return count >= FAMILY_CAP_MAX
  }

  const violatesCategoryStreak = (candidate: MomentRecord): boolean => {
    if (output.length < 2) return false
    const lastTwo = output.slice(-2)
    return lastTwo.every((item) => item.moment.category === candidate.category)
  }

  while (output.length < eligible.length) {
    const nextSlotNumber = output.length + 1
    // Inject 1 evergreen throwback recap every 5th slot if an unused one exists.
    if (nextSlotNumber % THROWBACK_INTERVAL === 0) {
      const nextThrowback = throwbackPool.find((tb) => !usedIds.has(tb.moment.id))
      if (nextThrowback) {
        usedIds.add(nextThrowback.moment.id)
        const fam = nextThrowback.moment.familyLabel.trim() || 'Fellowship'
        output.push({
          ...nextThrowback,
          isThrowback: true,
          reason: `Past recap · ${fam}`,
        })
        continue
      }
    }

    const pool = remaining.filter((e) => !usedIds.has(e.moment.id))
    if (pool.length === 0) break

    const preferredPool = pool.filter(
      (e) => !violatesFamilyCap(e.moment) && !violatesCategoryStreak(e.moment),
    )
    const fallbackPool = preferredPool.length > 0
      ? preferredPool
      : pool.filter((e) => !violatesFamilyCap(e.moment))
    const finalPool = fallbackPool.length > 0 ? fallbackPool : pool

    const last3 = output.slice(-3)
    let best = finalPool[0]
    let bestMmr = -Infinity

    for (const entry of finalPool) {
      const maxSim =
        last3.length === 0
          ? 0
          : Math.max(...last3.map((prev) => pairSimilarity(entry.moment, prev.moment)))
      const mmr = 0.78 * entry.score - 0.22 * maxSim
      if (mmr > bestMmr) {
        bestMmr = mmr
        best = entry
      }
    }

    usedIds.add(best.moment.id)
    output.push(best)
  }

  return output
}

export function rankFeedWithMMRAndFairness(
  candidates: MomentRecord[],
  profile: LocalTasteProfile,
  context: ViewerContext = {},
): RankedMomentEntry[] {
  const real = candidates.filter((m) => !m.isShowcase)
  const previews = candidates.filter((m) => m.isShowcase)
  // Real uploaded moments unconditionally take precedence before any starter preview.
  if (real.length === 0) {
    return rankRealPartition(previews, profile, context)
  }
  const rankedReal = rankRealPartition(real, profile, context)
  const rankedPreviews = previews.length > 0 ? rankRealPartition(previews, profile, context) : []
  return [...rankedReal, ...rankedPreviews]
}

/**
 * Keeps already-shown prefix cards locked in place (so the active card under the
 * viewer's thumb never jumps) and re-ranks only the upcoming unshown tail using
 * the updated Monolith-style local taste vector.
 */
export function rerankUpcomingQueue(
  currentQueue: RankedMomentEntry[],
  activeIndex: number,
  profile: LocalTasteProfile,
  context: ViewerContext = {},
): RankedMomentEntry[] {
  if (activeIndex < 0 || activeIndex >= currentQueue.length - 1) return currentQueue
  const lockedPrefix = currentQueue.slice(0, activeIndex + 1)
  const upcomingMoments = currentQueue.slice(activeIndex + 1).map((e) => e.moment)
  const rerankedTail = rankFeedWithMMRAndFairness(upcomingMoments, profile, context)
  return [...lockedPrefix, ...rerankedTail]
}

/**
 * Instagram-style Stories Tray: 72-hour highlights ordered by
 * real uploads before starter previews → unseen first → family closeness → newest.
 */
export function buildStoriesTray(
  candidates: MomentRecord[],
  profile: LocalTasteProfile,
  context: ViewerContext = {},
): Array<{ moment: MomentRecord; seen: boolean; fromViewerFamily: boolean }> {
  const nowMs = context.nowMs ?? Date.now()
  const vFam = context.viewerFamilyLabel?.trim().toLowerCase() ?? ''
  const seenStorySet = new Set(profile.seenStoryIds)

  const eligible = candidates
    .filter((m) => isEligibleMoment(m, profile))
    .map((moment) => {
      const ageHours = (nowMs - moment.createdAtMs) / HOUR_MS
      const seen = seenStorySet.has(moment.id)
      const fromViewerFamily = Boolean(vFam && moment.familyLabel.trim().toLowerCase() === vFam)
      return { moment, seen, fromViewerFamily, ageHours }
    })

  // Prefer recent 72h highlights, but if fewer than 3 exist, backfill with newest
  // memories so the Stories tray stays purposeful and inviting.
  const recent72h = eligible.filter((item) => item.ageHours <= STORIES_WINDOW_HOURS)
  const pool = recent72h.length >= 3 ? recent72h : eligible

  return pool
    .sort((a, b) => {
      const aPreview = a.moment.isShowcase ? 1 : 0
      const bPreview = b.moment.isShowcase ? 1 : 0
      if (aPreview !== bPreview) return aPreview - bPreview
      if (a.seen !== b.seen) return a.seen ? 1 : -1
      if (a.fromViewerFamily !== b.fromViewerFamily) return a.fromViewerFamily ? -1 : 1
      return b.moment.createdAtMs - a.moment.createdAtMs
    })
    .slice(0, 12)
    .map(({ moment, seen, fromViewerFamily }) => ({ moment, seen, fromViewerFamily }))
}

/**
 * Explore visual recap grid ordered by real uploads first, then evergreen Wilson quality.
 */
export function rankExploreGrid(
  candidates: MomentRecord[],
  profile: LocalTasteProfile,
  categoryFilter: MomentCategory | 'all' = 'all',
): RankedMomentEntry[] {
  return candidates
    .filter((m) => isEligibleMoment(m, profile))
    .filter((m) => (categoryFilter === 'all' ? true : m.category === categoryFilter))
    .map((moment) => {
      const wilson = computeWilsonScore(moment)
      return {
        moment,
        score: wilson,
        reason: moment.isShowcase
          ? 'Sample preview'
          : `${MOMENT_CATEGORY_MAP[moment.category].label} · ${moment.familyLabel || 'Fellowship'}`,
        isThrowback: false,
        isColdStart: moment.viewCount < COLD_START_MAX_VIEWS,
      }
    })
    .sort((a, b) => {
      const aPreview = a.moment.isShowcase ? 1 : 0
      const bPreview = b.moment.isShowcase ? 1 : 0
      if (aPreview !== bPreview) return aPreview - bPreview
      if (b.score !== a.score) return b.score - a.score
      return b.moment.createdAtMs - a.moment.createdAtMs
    })
}

export function rankLatestFeed(
  candidates: MomentRecord[],
  profile: LocalTasteProfile,
): RankedMomentEntry[] {
  return candidates
    .filter((m) => isEligibleMoment(m, profile))
    .sort((a, b) => {
      const aPreview = a.isShowcase ? 1 : 0
      const bPreview = b.isShowcase ? 1 : 0
      if (aPreview !== bPreview) return aPreview - bPreview
      return b.createdAtMs - a.createdAtMs
    })
    .map((moment) => ({
      moment,
      score: moment.createdAtMs,
      reason: moment.isShowcase
        ? 'Sample preview'
        : `Latest · ${moment.familyLabel || 'Fellowship'}`,
      isThrowback: false,
      isColdStart: moment.viewCount < COLD_START_MAX_VIEWS,
    }))
}

export function getSavedMoments(
  candidates: MomentRecord[],
  savedIds: string[],
): MomentRecord[] {
  const savedSet = new Set(savedIds)
  const order = new Map<string, number>()
  savedIds.forEach((id, idx) => order.set(id, idx))
  return candidates
    .filter((m) => m.status === 'published' && savedSet.has(m.id))
    .sort((a, b) => (order.get(b.id) ?? 0) - (order.get(a.id) ?? 0))
}

export function formatRelativeMomentTime(createdAtMs: number, nowMs = Date.now()): string {
  const diffMs = Math.max(0, nowMs - createdAtMs)
  const mins = Math.floor(diffMs / 60000)
  if (mins < 1) return 'Just now'
  if (mins < 60) return `${mins}m ago`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.floor(hours / 24)
  if (days < 14) return `${days}d ago`
  const weeks = Math.floor(days / 7)
  if (weeks < 8) return `${weeks}w ago`
  return new Date(createdAtMs).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}
