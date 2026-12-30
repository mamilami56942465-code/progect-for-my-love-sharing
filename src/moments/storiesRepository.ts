import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore'
import { auth, db } from '../firebase/config'
import { handleFirestoreError, OperationType } from '../firebase/errorHandler'
import {
  compressImageForFirestore,
  isSafeMediaUrl,
  truncateToUtf8Bytes,
  validateStoryFirestorePayloads,
} from './mediaUtils'
import {
  getCachedMomentMediaSlides,
  saveCachedMomentMediaSlides,
} from './localMediaCache'
import {
  STORY_LIMITS,
  STORY_TTL_MS,
  type StoryEmoji,
  type StoryGroup,
  type StoryReactionRecord,
  type StoryRecord,
  type StoryReplyRecord,
  type StoryTextPosition,
  type StoryViewRecord,
} from './types'

const STORIES_COLLECTION = 'stories'
const STORY_MEDIA_COLLECTION = 'storyMedia'
const FS_STORY_PREFIX = 'fs-story://'

import { makeSafeId as makeStoryId, toMs, toNonNegInt } from './firestoreHelpers'

function mapDocToStory(id: string, data: Record<string, unknown>): StoryRecord {
  const rawPos = data.textPosition
  const textPosition: StoryTextPosition =
    rawPos === 'top' || rawPos === 'center' || rawPos === 'bottom' ? rawPos : 'bottom'
  return {
    id,
    authorUid: typeof data.authorUid === 'string' ? data.authorUid : '',
    authorDisplayName:
      typeof data.authorDisplayName === 'string' ? data.authorDisplayName : 'Fellowship Member',
    familyLabel: typeof data.familyLabel === 'string' ? data.familyLabel : 'All Families',
    mediaUrl: typeof data.mediaUrl === 'string' ? data.mediaUrl : '',
    mediaWidth: typeof data.mediaWidth === 'number' ? data.mediaWidth : null,
    mediaHeight: typeof data.mediaHeight === 'number' ? data.mediaHeight : null,
    caption: typeof data.caption === 'string' ? data.caption : null,
    textOverlay: typeof data.textOverlay === 'string' ? data.textOverlay : null,
    textColor: typeof data.textColor === 'string' ? data.textColor : '#ffffff',
    textPosition,
    bgTrackId: typeof data.bgTrackId === 'string' && data.bgTrackId ? data.bgTrackId : null,
    bgTrackTitle: typeof data.bgTrackTitle === 'string' && data.bgTrackTitle ? data.bgTrackTitle : null,
    bgTrackArtist: typeof data.bgTrackArtist === 'string' && data.bgTrackArtist ? data.bgTrackArtist : null,
    bgTrackStartSec:
      typeof data.bgTrackStartSec === 'number' && Number.isFinite(data.bgTrackStartSec)
        ? Math.max(0, Math.floor(data.bgTrackStartSec))
        : null,
    bgTrackDurationSec:
      typeof data.bgTrackDurationSec === 'number' && Number.isFinite(data.bgTrackDurationSec)
        ? Math.max(0, Math.floor(data.bgTrackDurationSec))
        : null,
    status: data.status === 'archived' ? 'archived' : 'active',
    viewCount: toNonNegInt(data.viewCount),
    reactionCount: toNonNegInt(data.reactionCount),
    replyCount: toNonNegInt(data.replyCount),
    createdAtMs: toMs(data.createdAt),
    expiresAtMs: toMs(data.expiresAt),
    updatedAtMs: toMs(data.updatedAt),
  }
}

export function groupStoriesByAuthor(
  stories: ReadonlyArray<StoryRecord>,
  seenStoryIds: ReadonlyArray<string>,
  currentUserUid?: string | null,
): StoryGroup[] {
  const seenSet = new Set(seenStoryIds)
  const map = new Map<string, StoryGroup>()

  for (const story of stories) {
    const existing = map.get(story.authorUid)
    const isUnviewed = !seenSet.has(story.id)
    if (existing) {
      existing.stories.push(story)
      existing.latestCreatedAtMs = Math.max(existing.latestCreatedAtMs, story.createdAtMs)
      if (isUnviewed) existing.hasUnviewed = true
    } else {
      map.set(story.authorUid, {
        authorUid: story.authorUid,
        authorDisplayName: story.authorDisplayName,
        familyLabel: story.familyLabel,
        stories: [story],
        latestCreatedAtMs: story.createdAtMs,
        hasUnviewed: isUnviewed,
      })
    }
  }

  const groups = Array.from(map.values())
  for (const g of groups) {
    g.stories.sort((a, b) => a.createdAtMs - b.createdAtMs)
  }

  return groups.sort((a, b) => {
    // Current user's own story first if present
    if (currentUserUid) {
      if (a.authorUid === currentUserUid && b.authorUid !== currentUserUid) return -1
      if (b.authorUid === currentUserUid && a.authorUid !== currentUserUid) return 1
    }
    // Unviewed before viewed
    if (a.hasUnviewed !== b.hasUnviewed) return a.hasUnviewed ? -1 : 1
    return b.latestCreatedAtMs - a.latestCreatedAtMs
  })
}

async function hydrateStoriesMedia(stories: StoryRecord[]): Promise<StoryRecord[]> {
  if (stories.length === 0) return []
  const missing: StoryRecord[] = []
  const resolved = new Map<string, string>()

  await Promise.all(
    stories.map(async (s) => {
      if (!s.mediaUrl.startsWith(FS_STORY_PREFIX)) {
        if (isSafeMediaUrl(s.mediaUrl) || s.mediaUrl.startsWith('data:image/')) {
          resolved.set(s.id, s.mediaUrl)
        }
        return
      }
      const storyId = s.mediaUrl.slice(FS_STORY_PREFIX.length)
      const cached = await getCachedMomentMediaSlides(`story-${storyId}`)
      if (cached && cached[0]?.dataUrl) {
        resolved.set(s.id, cached[0].dataUrl)
      } else {
        missing.push(s)
      }
    }),
  )

  if (missing.length > 0) {
    await Promise.allSettled(
      missing.map(async (s) => {
        const storyId = s.mediaUrl.slice(FS_STORY_PREFIX.length)
        const snap = await getDoc(doc(db, STORY_MEDIA_COLLECTION, storyId))
        if (!snap.exists()) return
        const raw = snap.data() as { dataUrl?: unknown; width?: unknown; height?: unknown; contentType?: unknown }
        if (typeof raw.dataUrl === 'string' && raw.dataUrl.startsWith('data:image/')) {
          resolved.set(s.id, raw.dataUrl)
          await saveCachedMomentMediaSlides(`story-${storyId}`, [
            {
              dataUrl: raw.dataUrl,
              width: typeof raw.width === 'number' ? raw.width : null,
              height: typeof raw.height === 'number' ? raw.height : null,
              contentType: typeof raw.contentType === 'string' ? raw.contentType : undefined,
            },
          ])
        }
      }),
    )
  }

  return stories
    .map((s) => {
      const url = resolved.get(s.id)
      return url ? { ...s, mediaUrl: url } : null
    })
    .filter((s): s is StoryRecord => s !== null)
}

export async function loadActiveStories(): Promise<StoryRecord[]> {
  try {
    const q = query(
      collection(db, STORIES_COLLECTION),
      where('status', '==', 'active'),
      orderBy('createdAt', 'desc'),
      limit(60),
    )
    let snap
    try {
      snap = await getDocs(q)
    } catch {
      // Fallback if composite index is still warming up
      snap = await getDocs(
        query(collection(db, STORIES_COLLECTION), where('status', '==', 'active'), limit(60)),
      )
    }
    const now = Date.now()
    const raw: StoryRecord[] = []
    snap.forEach((d) => {
      const s = mapDocToStory(d.id, d.data() as Record<string, unknown>)
      if (s.status === 'active' && s.expiresAtMs > now) {
        raw.push(s)
      }
    })
    raw.sort((a, b) => b.createdAtMs - a.createdAtMs)
    return hydrateStoriesMedia(raw)
  } catch {
    return []
  }
}

export async function loadMyArchivedAndExpiredStories(authorUid: string): Promise<StoryRecord[]> {
  if (!authorUid) return []
  try {
    const q = query(
      collection(db, STORIES_COLLECTION),
      where('authorUid', '==', authorUid),
      limit(60),
    )
    const snap = await getDocs(q)
    const raw: StoryRecord[] = []
    snap.forEach((d) => {
      raw.push(mapDocToStory(d.id, d.data() as Record<string, unknown>))
    })
    raw.sort((a, b) => b.createdAtMs - a.createdAtMs)
    return hydrateStoriesMedia(raw)
  } catch {
    return []
  }
}

export interface PublishStoryParams {
  file: File
  authorDisplayName: string
  familyLabel: string
  caption?: string
  textOverlay?: string
  textColor?: string
  textPosition?: StoryTextPosition
  bgTrackId?: string | null
  bgTrackTitle?: string | null
  bgTrackArtist?: string | null
  bgTrackStartSec?: number | null
  bgTrackDurationSec?: number | null
  onProgress?: (percent: number, label: string) => void
}

async function fetchServerNowMs(): Promise<number> {
  const localNow = Date.now()
  if (typeof window === 'undefined' || typeof fetch === 'undefined') return localNow
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), 2000)
  try {
    const res = await fetch('/', { method: 'HEAD', cache: 'no-store', signal: controller.signal })
    const dateHeader = res.headers.get('date')
    if (!dateHeader) return localNow
    const parsed = Date.parse(dateHeader)
    return Number.isFinite(parsed) ? Math.max(localNow, parsed) : localNow
  } catch {
    return localNow
  } finally {
    window.clearTimeout(timer)
  }
}

export async function publishStoryToFirebase(params: PublishStoryParams): Promise<StoryRecord> {
  const user = auth.currentUser
  if (!user || !user.emailVerified) {
    throw new Error('Sign in with Google to post a Story.')
  }
  const storyId = makeStoryId('sty')
  params.onProgress?.(20, 'Optimizing story photo…')
  const compressed = await compressImageForFirestore(params.file, STORY_LIMITS.maxPhotoBytes)
  let nowMs = await fetchServerNowMs()
  let expiresAtMs = nowMs + STORY_TTL_MS
  let emailVerifiedClaim: boolean | null = null

  const safeAuthorName = truncateToUtf8Bytes(
    params.authorDisplayName.trim() ||
      user.displayName?.trim() ||
      user.email?.split('@')[0]?.trim() ||
      'Fellowship Member',
    300,
  )
  const buildStoryDoc = (expMs: number) => ({
    id: storyId,
    authorUid: user.uid,
    authorDisplayName: safeAuthorName,
    familyLabel: truncateToUtf8Bytes(params.familyLabel.trim() || 'All Families', 180),
    mediaUrl: `${FS_STORY_PREFIX}${storyId}`,
    mediaWidth: compressed.width,
    mediaHeight: compressed.height,
    ...(params.caption?.trim() ? { caption: truncateToUtf8Bytes(params.caption.trim(), 660) } : {}),
    ...(params.textOverlay?.trim()
      ? { textOverlay: truncateToUtf8Bytes(params.textOverlay.trim(), 540) }
      : {}),
    ...(params.textColor ? { textColor: truncateToUtf8Bytes(params.textColor, 24) } : {}),
    ...(params.textPosition ? { textPosition: params.textPosition } : {}),
    ...(params.bgTrackId && /^[a-zA-Z0-9_-]{1,128}$/.test(params.bgTrackId)
      ? { bgTrackId: params.bgTrackId }
      : {}),
    ...(params.bgTrackId && params.bgTrackTitle
      ? { bgTrackTitle: truncateToUtf8Bytes(params.bgTrackTitle.trim(), 300) }
      : {}),
    ...(params.bgTrackId && params.bgTrackArtist
      ? { bgTrackArtist: truncateToUtf8Bytes(params.bgTrackArtist.trim(), 300) }
      : {}),
    ...(params.bgTrackId &&
    typeof params.bgTrackStartSec === 'number' &&
    Number.isFinite(params.bgTrackStartSec) &&
    params.bgTrackStartSec > 0
      ? { bgTrackStartSec: Math.floor(params.bgTrackStartSec) }
      : {}),
    ...(params.bgTrackId &&
    typeof params.bgTrackDurationSec === 'number' &&
    Number.isFinite(params.bgTrackDurationSec) &&
    params.bgTrackDurationSec > 0
      ? { bgTrackDurationSec: Math.floor(params.bgTrackDurationSec) }
      : {}),
    status: 'active' as const,
    viewCount: 0,
    reactionCount: 0,
    replyCount: 0,
    createdAt: serverTimestamp(),
    expiresAt: Timestamp.fromMillis(expMs),
    updatedAt: serverTimestamp(),
  })

  let storyDoc = buildStoryDoc(expiresAtMs)

  const preCheck = validateStoryFirestorePayloads({
    storyId,
    authorUid: user.uid,
    authorDisplayName: storyDoc.authorDisplayName,
    familyLabel: storyDoc.familyLabel,
    mediaUrl: storyDoc.mediaUrl,
    dataUrl: compressed.dataUrl,
    width: compressed.width,
    height: compressed.height,
    contentType: compressed.contentType,
    totalBytes: compressed.bytes,
    caption: 'caption' in storyDoc ? String(storyDoc.caption) : null,
    textOverlay: 'textOverlay' in storyDoc ? String(storyDoc.textOverlay) : null,
    textColor: 'textColor' in storyDoc ? String(storyDoc.textColor) : null,
    textPosition: 'textPosition' in storyDoc ? String(storyDoc.textPosition) : null,
    bgTrackId: 'bgTrackId' in storyDoc ? String(storyDoc.bgTrackId) : null,
    bgTrackTitle: 'bgTrackTitle' in storyDoc ? String(storyDoc.bgTrackTitle) : null,
    bgTrackArtist: 'bgTrackArtist' in storyDoc ? String(storyDoc.bgTrackArtist) : null,
    bgTrackStartSec:
      'bgTrackStartSec' in storyDoc && typeof storyDoc.bgTrackStartSec === 'number'
        ? storyDoc.bgTrackStartSec
        : null,
    bgTrackDurationSec:
      'bgTrackDurationSec' in storyDoc && typeof storyDoc.bgTrackDurationSec === 'number'
        ? storyDoc.bgTrackDurationSec
        : null,
    expiresAtMs,
    nowMs,
  })
  if (!preCheck.valid) {
    throw new Error(preCheck.errors[0])
  }

  try {
    params.onProgress?.(65, 'Publishing to 24-hour Stories…')
    const commitStoryWrite = async (docData: ReturnType<typeof buildStoryDoc>) => {
      const batch = writeBatch(db)
      batch.set(doc(db, STORY_MEDIA_COLLECTION, storyId), {
        id: storyId,
        storyId,
        authorUid: user.uid,
        dataUrl: compressed.dataUrl,
        width: compressed.width,
        height: compressed.height,
        contentType: compressed.contentType,
        totalBytes: compressed.bytes,
        createdAt: serverTimestamp(),
      })
      batch.set(doc(db, STORIES_COLLECTION, storyId), docData)
      await batch.commit()
    }
    try {
      await commitStoryWrite(storyDoc)
    } catch (writeErr) {
      const writeCode =
        writeErr && typeof writeErr === 'object' && 'code' in writeErr
          ? String((writeErr as { code?: unknown }).code).toLowerCase()
          : ''
      if (writeCode.includes('permission-denied')) {
        await user.getIdToken(true)
        try {
          const tokenRes = await user.getIdTokenResult(false)
          emailVerifiedClaim = tokenRes.claims?.email_verified === true
        } catch {
          emailVerifiedClaim = null
        }
        nowMs = await fetchServerNowMs()
        expiresAtMs = nowMs + STORY_TTL_MS
        storyDoc = buildStoryDoc(expiresAtMs)
        await commitStoryWrite(storyDoc)
      } else {
        throw writeErr
      }
    }
    await saveCachedMomentMediaSlides(`story-${storyId}`, [
      {
        dataUrl: compressed.dataUrl,
        width: compressed.width,
        height: compressed.height,
        contentType: compressed.contentType,
      },
    ])
    params.onProgress?.(100, 'Story live!')

    return {
      ...storyDoc,
      mediaUrl: compressed.dataUrl,
      createdAtMs: nowMs,
      expiresAtMs,
      updatedAtMs: nowMs,
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${STORIES_COLLECTION}/${storyId}`, {
      emailVerifiedClaim,
    })
  }
}

export async function recordStoryView(storyId: string, viewerName: string): Promise<boolean> {
  const user = auth.currentUser
  if (!user || !user.emailVerified || !storyId) return false
  try {
    const viewRef = doc(db, STORIES_COLLECTION, storyId, 'views', user.uid)
    const existing = await getDoc(viewRef)
    if (existing.exists()) return false
    const batch = writeBatch(db)
    batch.set(viewRef, {
      viewerUid: user.uid,
      viewerName: (viewerName.trim() || user.displayName || 'Member').slice(0, 100),
      viewedAt: serverTimestamp(),
    })
    batch.update(doc(db, STORIES_COLLECTION, storyId), {
      viewCount: increment(1),
      updatedAt: serverTimestamp(),
    })
    await batch.commit()
    return true
  } catch {
    return false
  }
}

export async function reactToStory(
  storyId: string,
  emoji: StoryEmoji,
  viewerName: string,
  _hadPreviousReaction?: boolean,
): Promise<boolean> {
  const user = auth.currentUser
  if (!user || !user.emailVerified || !storyId) return false
  try {
    const reactionRef = doc(db, STORIES_COLLECTION, storyId, 'reactions', user.uid)
    const storyRef = doc(db, STORIES_COLLECTION, storyId)
    await runTransaction(db, async (tx) => {
      const [reactionSnap, storySnap] = await Promise.all([
        tx.get(reactionRef),
        tx.get(storyRef),
      ])
      if (!storySnap.exists()) return
      tx.set(reactionRef, {
        viewerUid: user.uid,
        viewerName: (viewerName.trim() || user.displayName || 'Member').slice(0, 100),
        emoji,
        updatedAt: serverTimestamp(),
      })
      if (!reactionSnap.exists()) {
        const currentCount = Number(storySnap.data()?.reactionCount ?? 0)
        tx.update(storyRef, {
          reactionCount: (Number.isFinite(currentCount) && currentCount >= 0 ? currentCount : 0) + 1,
          updatedAt: serverTimestamp(),
        })
      }
    })
    return true
  } catch {
    return false
  }
}

export async function sendStoryReply(
  storyId: string,
  text: string,
  authorName: string,
): Promise<StoryReplyRecord> {
  const user = auth.currentUser
  if (!user || !user.emailVerified) {
    throw new Error('Sign in with Google to reply to this Story.')
  }
  const clean = text.trim().slice(0, STORY_LIMITS.replyMaxLength)
  if (!clean) throw new Error('Write a short message first.')
  const replyId = makeStoryId('rep')
  const safeName = (authorName.trim() || user.displayName || 'Member').slice(0, 100)

  try {
    const batch = writeBatch(db)
    batch.set(doc(db, STORIES_COLLECTION, storyId, 'replies', replyId), {
      id: replyId,
      storyId,
      authorUid: user.uid,
      authorName: safeName,
      text: clean,
      createdAt: serverTimestamp(),
    })
    batch.update(doc(db, STORIES_COLLECTION, storyId), {
      replyCount: increment(1),
      updatedAt: serverTimestamp(),
    })
    await batch.commit()
    return {
      id: replyId,
      storyId,
      authorUid: user.uid,
      authorName: safeName,
      text: clean,
      createdAtMs: Date.now(),
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${STORIES_COLLECTION}/${storyId}/replies/${replyId}`)
  }
}

export async function loadStoryAudience(storyId: string): Promise<{
  views: StoryViewRecord[]
  reactions: StoryReactionRecord[]
  replies: StoryReplyRecord[]
}> {
  try {
    const [viewsSnap, reactionsSnap, repliesSnap] = await Promise.all([
      getDocs(query(collection(db, STORIES_COLLECTION, storyId, 'views'), limit(100))),
      getDocs(query(collection(db, STORIES_COLLECTION, storyId, 'reactions'), limit(100))),
      getDocs(query(collection(db, STORIES_COLLECTION, storyId, 'replies'), limit(100))),
    ])

    const views: StoryViewRecord[] = viewsSnap.docs
      .map((d) => {
        const r = d.data() as Record<string, unknown>
        return {
          viewerUid: typeof r.viewerUid === 'string' ? r.viewerUid : d.id,
          viewerName: typeof r.viewerName === 'string' ? r.viewerName : 'Member',
          viewedAtMs: toMs(r.viewedAt),
        }
      })
      .sort((a, b) => b.viewedAtMs - a.viewedAtMs)

    const reactions: StoryReactionRecord[] = reactionsSnap.docs
      .map((d) => {
        const r = d.data() as Record<string, unknown>
        return {
          viewerUid: typeof r.viewerUid === 'string' ? r.viewerUid : d.id,
          viewerName: typeof r.viewerName === 'string' ? r.viewerName : 'Member',
          emoji: (typeof r.emoji === 'string' ? r.emoji : '❤️') as StoryEmoji,
          updatedAtMs: toMs(r.updatedAt),
        }
      })
      .sort((a, b) => b.updatedAtMs - a.updatedAtMs)

    const replies: StoryReplyRecord[] = repliesSnap.docs
      .map((d) => {
        const r = d.data() as Record<string, unknown>
        return {
          id: d.id,
          storyId,
          authorUid: typeof r.authorUid === 'string' ? r.authorUid : '',
          authorName: typeof r.authorName === 'string' ? r.authorName : 'Member',
          text: typeof r.text === 'string' ? r.text : '',
          createdAtMs: toMs(r.createdAt),
        }
      })
      .sort((a, b) => b.createdAtMs - a.createdAtMs)

    return { views, reactions, replies }
  } catch {
    return { views: [], reactions: [], replies: [] }
  }
}

export async function archiveStoryByOwner(
  storyId: string,
  nextStatus: 'archived' | 'active',
): Promise<void> {
  try {
    await updateDoc(doc(db, STORIES_COLLECTION, storyId), {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    })
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${STORIES_COLLECTION}/${storyId}`)
  }
}

async function deleteStorySubcollection(storyId: string, subName: 'views' | 'reactions' | 'replies'): Promise<void> {
  try {
    const snap = await getDocs(query(collection(db, STORIES_COLLECTION, storyId, subName), limit(150)))
    if (snap.empty) return
    const batch = writeBatch(db)
    snap.docs.forEach((d) => batch.delete(d.ref))
    await batch.commit()
  } catch {
    // Non-blocking cleanup for accounts without full subcollection delete rights
  }
}

export async function deleteStoryByOwnerOrLeader(storyId: string): Promise<void> {
  try {
    await Promise.allSettled([
      deleteStorySubcollection(storyId, 'views'),
      deleteStorySubcollection(storyId, 'reactions'),
      deleteStorySubcollection(storyId, 'replies'),
    ])
    await deleteDoc(doc(db, STORIES_COLLECTION, storyId))
    await deleteDoc(doc(db, STORY_MEDIA_COLLECTION, storyId)).catch(() => {})
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${STORIES_COLLECTION}/${storyId}`)
  }
}
