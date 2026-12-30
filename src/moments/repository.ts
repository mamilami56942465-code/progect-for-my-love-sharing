import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore'
import {
  deleteObject,
  getDownloadURL,
  ref as storageRef,
  uploadBytesResumable,
} from 'firebase/storage'
import { auth, db, storage } from '../firebase/config'
import { handleFirestoreError, OperationType } from '../firebase/errorHandler'
import {
  compressImageForFirestore,
  compressVideoForMoment,
  computePerSlideByteBudget,
  extractVideoPoster,
  formatBytesLabel,
  isSafeFirestoreMediaRef,
  isSafeMediaUrl,
  isSafeMomentMediaUrl,
  isValidIsoCalendarDate,
  parseFirestoreMediaRef,
  truncateToUtf8Bytes,
  validateMomentDraft,
  validateMomentFirestorePayloads,
} from './mediaUtils'
import {
  clearAllDeviceMediaCaches,
  getCachedMomentMediaSlides,
  saveCachedMomentMediaSlides,
  type CachedMomentSlide,
} from './localMediaCache'
import { clearAllLocalMoments } from './localStore'
import {
  AUDIO_LIMITS,
  isAcceptedAudioFile,
  type ClassicalTrack,
} from './classicalLibrary'
import {
  MOMENT_LIMITS,
  type MomentAuthorKind,
  type MomentCategory,
  type MomentMediaItem,
  type MomentReactionKind,
  type MomentRecord,
  type MomentReportRecord,
  type MomentStatus,
} from './types'

import { makeSafeId, toMs, toNonNegInt } from './firestoreHelpers'
import {
  checkFirebaseStorageAvailability,
  storageNotEnabledMessage,
  translateStorageUploadError,
  validateExternalVideoUrl,
} from './storageStatus'

const MOMENTS_COLLECTION = 'moments'
const MOMENT_MEDIA_COLLECTION = 'momentMedia'
const REPORTS_COLLECTION = 'momentReports'
const CLASSICAL_TRACKS_COLLECTION = 'classicalTracks'

function mapDocToMoment(id: string, data: Record<string, unknown>): MomentRecord {
  const rawMedia = Array.isArray(data.mediaItems) ? data.mediaItems : []
  const mediaItems: MomentMediaItem[] = rawMedia
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .slice(0, MOMENT_LIMITS.maxMediaItems)
    .map((item) => {
      const rawUrl = typeof item.url === 'string' ? item.url : ''
      const rawPoster = typeof item.posterUrl === 'string' ? item.posterUrl : null
      return {
        url: isSafeMomentMediaUrl(rawUrl) ? rawUrl : '',
        storagePath: typeof item.storagePath === 'string' ? item.storagePath : null,
        posterUrl: rawPoster && isSafeMediaUrl(rawPoster) ? rawPoster : null,
        posterStoragePath:
          typeof item.posterStoragePath === 'string' ? item.posterStoragePath : null,
        alt: typeof item.alt === 'string' ? item.alt : 'Fellowship moment',
        kind: item.kind === 'video' ? ('video' as const) : ('image' as const),
        durationSec:
          typeof item.durationSec === 'number' && Number.isFinite(item.durationSec) && item.durationSec > 0
            ? item.durationSec
            : null,
        width: typeof item.width === 'number' && Number.isFinite(item.width) ? item.width : null,
        height: typeof item.height === 'number' && Number.isFinite(item.height) ? item.height : null,
        focalPosition: typeof item.focalPosition === 'string' ? item.focalPosition : null,
      }
    })
    .filter((item) => item.url.length > 0)

  const category: MomentCategory =
    data.category === 'worship' ||
    data.category === 'family' ||
    data.category === 'outreach' ||
    data.category === 'testimony' ||
    data.category === 'campus' ||
    data.category === 'recap'
      ? data.category
      : 'recap'

  const status: MomentStatus =
    data.status === 'published' || data.status === 'pending' || data.status === 'hidden'
      ? data.status
      : 'published'

  const authorKind: MomentAuthorKind =
    data.authorKind === 'leader' ||
    data.authorKind === 'member' ||
    data.authorKind === 'parent' ||
    data.authorKind === 'portal'
      ? data.authorKind
      : 'member'

  return {
    id,
    title: typeof data.title === 'string' ? data.title : 'Fellowship Moment',
    caption: typeof data.caption === 'string' ? data.caption : '',
    category,
    eventDate: typeof data.eventDate === 'string' ? data.eventDate : new Date().toISOString().slice(0, 10),
    familyLabel: typeof data.familyLabel === 'string' ? data.familyLabel : 'All Families',
    authorDisplayName:
      typeof data.authorDisplayName === 'string' ? data.authorDisplayName : 'Fellowship Member',
    authorKind,
    authorUid: typeof data.authorUid === 'string' ? data.authorUid : null,
    authorMemberCode: typeof data.authorMemberCode === 'string' ? data.authorMemberCode : null,
    mediaType: data.mediaType === 'video' ? 'video' : 'photos',
    mediaItems,
    status,
    viewCount: toNonNegInt(data.viewCount),
    completeCount: toNonNegInt(data.completeCount),
    rewatchCount: toNonNegInt(data.rewatchCount),
    skipCount: toNonNegInt(data.skipCount),
    amenCount: toNonNegInt(data.amenCount),
    loveCount: toNonNegInt(data.loveCount),
    saveCount: toNonNegInt(data.saveCount),
    reportCount: toNonNegInt(data.reportCount),
    bgTrackId: typeof data.bgTrackId === 'string' && data.bgTrackId.length > 0 ? data.bgTrackId : null,
    bgTrackTitle:
      typeof data.bgTrackTitle === 'string' && data.bgTrackTitle.length > 0 ? data.bgTrackTitle : null,
    bgTrackArtist:
      typeof data.bgTrackArtist === 'string' && data.bgTrackArtist.length > 0 ? data.bgTrackArtist : null,
    bgTrackStartSec:
      typeof data.bgTrackStartSec === 'number' && Number.isFinite(data.bgTrackStartSec) && data.bgTrackStartSec >= 0
        ? Math.floor(data.bgTrackStartSec)
        : null,
    bgTrackDurationSec:
      typeof data.bgTrackDurationSec === 'number' && Number.isFinite(data.bgTrackDurationSec) && data.bgTrackDurationSec > 0
        ? Math.floor(data.bgTrackDurationSec)
        : null,
    commentCount: toNonNegInt(data.commentCount),
    mediaRev: toNonNegInt(data.mediaRev),
    createdAtMs: toMs(data.createdAt),
    updatedAtMs: toMs(data.updatedAt),
  }
}

/**
 * Hydrates `fs-media://<momentId>/<index>` photo references from the viewer's
 * local Cache API / memory cache first, fetching `momentMedia/{momentId}` from
 * Firestore ONCE per device on cache miss (saving reads and Ethiopian mobile data).
 */
async function hydrateMomentsWithFirestoreMedia(moments: MomentRecord[]): Promise<MomentRecord[]> {
  const neededRevById = new Map<string, number>()
  for (const m of moments) {
    const rev = m.mediaRev ?? 0
    for (const item of m.mediaItems) {
      const parsed = parseFirestoreMediaRef(item.url)
      if (parsed) {
        const prev = neededRevById.get(parsed.momentId) ?? 0
        neededRevById.set(parsed.momentId, Math.max(prev, rev))
      }
    }
  }
  if (neededRevById.size === 0) return moments

  const slidesByMomentId = new Map<string, Array<CachedMomentSlide | null>>()
  const missingFromCache: string[] = []

  await Promise.all(
    Array.from(neededRevById.entries()).map(async ([momentId, rev]) => {
      const cached = await getCachedMomentMediaSlides(momentId, rev)
      if (cached) {
        slidesByMomentId.set(momentId, cached)
      } else {
        missingFromCache.push(momentId)
      }
    }),
  )

  if (missingFromCache.length > 0) {
    await Promise.allSettled(
      missingFromCache.map(async (momentId) => {
        const rev = neededRevById.get(momentId) ?? 0
        const snap = await getDoc(doc(db, MOMENT_MEDIA_COLLECTION, momentId))
        if (!snap.exists()) return
        const raw = snap.data() as { slides?: unknown; slideCount?: unknown }
        if (Array.isArray(raw.slides) && raw.slides.length > 0) {
          // Legacy inline format (1–8 compressed slides stored inside momentMedia/{momentId})
          const validSlides: CachedMomentSlide[] = raw.slides
            .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
            .map((s) => ({
              dataUrl: typeof s.dataUrl === 'string' ? s.dataUrl : '',
              width: typeof s.width === 'number' && Number.isFinite(s.width) ? s.width : null,
              height: typeof s.height === 'number' && Number.isFinite(s.height) ? s.height : null,
              contentType: typeof s.contentType === 'string' ? s.contentType : undefined,
            }))
            .filter((s) => s.dataUrl.startsWith('data:image/'))
          if (validSlides.length > 0) {
            slidesByMomentId.set(momentId, validSlides)
            await saveCachedMomentMediaSlides(momentId, validSlides, rev)
          }
          return
        }

        if (
          typeof raw.slideCount === 'number' &&
          Number.isInteger(raw.slideCount) &&
          raw.slideCount >= 1 &&
          raw.slideCount <= MOMENT_LIMITS.maxMediaItems
        ) {
          // High-resolution subcollection format: momentMedia/{momentId}/slides/{0..slideCount-1}
          const slideSnaps = await Promise.allSettled(
            Array.from({ length: raw.slideCount }, (_, idx) =>
              getDoc(doc(db, MOMENT_MEDIA_COLLECTION, momentId, 'slides', String(idx))),
            ),
          )
          const indexedSlides: Array<CachedMomentSlide | null> = new Array(raw.slideCount).fill(null)
          let loadedCount = 0
          slideSnaps.forEach((res, idx) => {
            if (res.status !== 'fulfilled' || !res.value.exists()) return
            const s = res.value.data() as Record<string, unknown>
            const dataUrl = typeof s.dataUrl === 'string' ? s.dataUrl : ''
            if (!dataUrl.startsWith('data:image/')) return
            indexedSlides[idx] = {
              dataUrl,
              width: typeof s.width === 'number' && Number.isFinite(s.width) ? s.width : null,
              height: typeof s.height === 'number' && Number.isFinite(s.height) ? s.height : null,
              contentType: typeof s.contentType === 'string' ? s.contentType : undefined,
            }
            loadedCount += 1
          })
          if (loadedCount > 0) {
            slidesByMomentId.set(momentId, indexedSlides)
            if (loadedCount === raw.slideCount) {
              const completeSlides = indexedSlides.filter(
                (s): s is CachedMomentSlide => s !== null,
              )
              await saveCachedMomentMediaSlides(momentId, completeSlides, rev)
            }
          }
        }
      }),
    )
  }

  return moments
    .map((m) => {
      const hasFsRef = m.mediaItems.some((item) => isSafeFirestoreMediaRef(item.url))
      if (!hasFsRef) return m
      const nextItems = m.mediaItems
        .map((item) => {
          const parsed = parseFirestoreMediaRef(item.url)
          if (!parsed) return item
          const slide = slidesByMomentId.get(parsed.momentId)?.[parsed.slideIndex]
          if (!slide) return null
          return {
            ...item,
            url: slide.dataUrl,
            width: item.width ?? slide.width ?? null,
            height: item.height ?? slide.height ?? null,
          }
        })
        .filter((item): item is MomentMediaItem => item !== null)
      return { ...m, mediaItems: nextItems }
    })
    .filter((m) => m.mediaItems.length > 0)
}

/**
 * Quota-safe bounded candidate retrieval:
 * - Recent pool (limit 25 published ordered by createdAt desc)
 * - Evergreen pool (limit 15 published ordered by saveCount desc)
 * Merged and deduplicated locally so the hybrid ranker operates on a rich window
 * without full-collection listeners or unbounded scans.
 */
export async function loadMomentCandidatePool(): Promise<MomentRecord[]> {
  try {
    const colRef = collection(db, MOMENTS_COLLECTION)
    const recentQuery = query(
      colRef,
      where('status', '==', 'published'),
      orderBy('createdAt', 'desc'),
      limit(MOMENT_LIMITS.recentCandidatePoolLimit),
    )
    const evergreenQuery = query(
      colRef,
      where('status', '==', 'published'),
      orderBy('saveCount', 'desc'),
      limit(MOMENT_LIMITS.evergreenCandidatePoolLimit),
    )

    const [recentSnap, evergreenSnap] = await Promise.allSettled([
      getDocs(recentQuery),
      getDocs(evergreenQuery),
    ])

    const byId = new Map<string, MomentRecord>()
    if (recentSnap.status === 'fulfilled') {
      recentSnap.value.forEach((docSnap) => {
        byId.set(docSnap.id, mapDocToMoment(docSnap.id, docSnap.data() as Record<string, unknown>))
      })
    }
    if (evergreenSnap.status === 'fulfilled') {
      evergreenSnap.value.forEach((docSnap) => {
        if (!byId.has(docSnap.id)) {
          byId.set(docSnap.id, mapDocToMoment(docSnap.id, docSnap.data() as Record<string, unknown>))
        }
      })
    }

    // If composite index is still building, run a bounded fallback query and sort client-side.
    if (byId.size === 0 && recentSnap.status === 'rejected' && evergreenSnap.status === 'rejected') {
      const simpleSnap = await getDocs(
        query(colRef, where('status', '==', 'published'), limit(60)),
      )
      simpleSnap.forEach((docSnap) => {
        byId.set(docSnap.id, mapDocToMoment(docSnap.id, docSnap.data() as Record<string, unknown>))
      })
    }

    const sorted = Array.from(byId.values())
      .filter((m) => m.mediaItems.length > 0)
      .sort((a, b) => b.createdAtMs - a.createdAtMs)
    return hydrateMomentsWithFirestoreMedia(sorted)
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, MOMENTS_COLLECTION)
  }
}

/**
 * Quota-safe live listener for published moments so posts published on one device
 * appear immediately on every other open device without full-page refreshes.
 */
export function subscribeToPublishedMoments(
  onData: (moments: MomentRecord[]) => void,
  onError: (err: unknown) => void,
): () => void {
  const colRef = collection(db, MOMENTS_COLLECTION)
  const liveQuery = query(
    colRef,
    where('status', '==', 'published'),
    orderBy('createdAt', 'desc'),
    limit(MOMENT_LIMITS.recentCandidatePoolLimit),
  )
  let active = true
  let fallbackUnsub: (() => void) | null = null

  const handleSnapshot = (snapshot: { docs: Array<{ id: string; data: () => unknown }> }) => {
    const items = snapshot.docs
      .map((docSnap) => mapDocToMoment(docSnap.id, docSnap.data() as Record<string, unknown>))
      .filter((m) => m.mediaItems.length > 0)
      .sort((a, b) => b.createdAtMs - a.createdAtMs)
    if (items.length === 0) {
      if (active) onData([])
      return
    }
    void hydrateMomentsWithFirestoreMedia(items).then((hydrated) => {
      if (active) onData(hydrated)
    })
  }

  const unsub = onSnapshot(
    liveQuery,
    handleSnapshot,
    (err) => {
      if (!active) return
      const errCode =
        err && typeof err === 'object' && 'code' in err
          ? String((err as { code?: unknown }).code).toLowerCase()
          : ''
      if (errCode.includes('failed-precondition') && !fallbackUnsub) {
        // Fallback non-composite listener guarantees instant cross-device sync
        // even while the composite index is still building.
        const simpleQuery = query(colRef, where('status', '==', 'published'), limit(60))
        fallbackUnsub = onSnapshot(
          simpleQuery,
          handleSnapshot,
          (fallbackErr) => {
            if (active) onError(fallbackErr)
          },
        )
        return
      }
      onError(err)
    },
  )
  return () => {
    active = false
    unsub()
    if (fallbackUnsub) fallbackUnsub()
  }
}

export async function loadSinglePublishedMoment(momentId: string): Promise<MomentRecord | null> {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(momentId)) return null
  if (momentId.startsWith('showcase-') || momentId.startsWith('local-')) return null
  try {
    const snap = await getDoc(doc(db, MOMENTS_COLLECTION, momentId))
    if (!snap.exists()) return null
    const mapped = mapDocToMoment(snap.id, snap.data() as Record<string, unknown>)
    if (mapped.status !== 'published' || mapped.mediaItems.length === 0) return null
    const [hydrated] = await hydrateMomentsWithFirestoreMedia([mapped])
    return hydrated ?? null
  } catch {
    return null
  }
}

export async function loadAllMomentsForLeader(): Promise<MomentRecord[]> {
  try {
    const q = query(collection(db, MOMENTS_COLLECTION), orderBy('createdAt', 'desc'), limit(60))
    const snap = await getDocs(q)
    const raw = snap.docs.map((d) => mapDocToMoment(d.id, d.data() as Record<string, unknown>))
    return hydrateMomentsWithFirestoreMedia(raw)
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, MOMENTS_COLLECTION)
  }
}

export async function loadMomentReportsForLeader(): Promise<MomentReportRecord[]> {
  try {
    const q = query(collection(db, REPORTS_COLLECTION), orderBy('createdAt', 'desc'), limit(50))
    const snap = await getDocs(q)
    return snap.docs.map((d) => {
      const raw = d.data() as Record<string, unknown>
      return {
        id: d.id,
        momentId: typeof raw.momentId === 'string' ? raw.momentId : '',
        momentTitle: typeof raw.momentTitle === 'string' ? raw.momentTitle : 'Moment',
        reason: typeof raw.reason === 'string' ? raw.reason : '',
        reporterUid: typeof raw.reporterUid === 'string' ? raw.reporterUid : null,
        reporterMemberCode:
          typeof raw.reporterMemberCode === 'string' ? raw.reporterMemberCode : null,
        reporterMemberId: typeof raw.reporterMemberId === 'string' ? raw.reporterMemberId : null,
        status: raw.status === 'resolved' ? 'resolved' : 'open',
        createdAtMs: toMs(raw.createdAt),
      }
    })
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, REPORTS_COLLECTION)
  }
}

function uploadBlobWithProgress(
  path: string,
  blob: Blob,
  contentType: string,
  ownerUid: string,
  onProgress: (ratio: number) => void,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const ref = storageRef(storage, path)
    const task = uploadBytesResumable(ref, blob, {
      contentType,
      customMetadata: { ownerUid },
      cacheControl: 'public, max-age=31536000, immutable',
    })
    task.on(
      'state_changed',
      (snap) => {
        if (snap.totalBytes > 0) {
          onProgress(snap.bytesTransferred / snap.totalBytes)
        }
      },
      (err) => reject(err),
      async () => {
        try {
          const url = await getDownloadURL(task.snapshot.ref)
          resolve(url)
        } catch (err) {
          reject(err)
        }
      },
    )
  })
}

export interface PublishMomentParams {
  title: string
  caption: string
  category: MomentCategory
  eventDate: string
  familyLabel: string
  authorDisplayName: string
  authorKind: MomentAuthorKind
  authorMemberCode?: string | null
  mediaType: 'photos' | 'video'
  files: File[]
  videoUrl?: string | null
  videoPosterUrl?: string | null
  videoDurationSec?: number | null
  videoWidth?: number | null
  videoHeight?: number | null
  bgTrackId?: string | null
  bgTrackTitle?: string | null
  bgTrackArtist?: string | null
  bgTrackStartSec?: number | null
  bgTrackDurationSec?: number | null
  onProgress?: (percent: number, label: string) => void
}

export async function publishMomentToFirebase(params: PublishMomentParams): Promise<MomentRecord> {
  const user = auth.currentUser
  if (!user || !user.emailVerified) {
    throw new Error('Sign in with Google to publish moments to the shared fellowship feed.')
  }

  const externalVideoUrl =
    params.mediaType === 'video' && params.videoUrl?.trim() ? params.videoUrl.trim() : null

  const validation = validateMomentDraft({
    title: params.title,
    caption: params.caption,
    category: params.category,
    eventDate: params.eventDate,
    familyLabel: params.familyLabel,
    authorDisplayName: params.authorDisplayName,
    mediaType: params.mediaType,
    fileCount: externalVideoUrl ? 1 : params.files.length,
    videoSizeBytes:
      !externalVideoUrl &&
      params.mediaType === 'video' &&
      params.files[0] &&
      params.files[0].size <= MOMENT_LIMITS.maxRawVideoFileBytes
        ? undefined
        : !externalVideoUrl && params.mediaType === 'video'
          ? params.files[0]?.size
          : undefined,
  })
  if (!validation.valid) {
    throw new Error(validation.errors[0])
  }

  const momentId = makeSafeId('mom')
  const uploadedPaths: string[] = []
  const mediaItems: MomentMediaItem[] = []
  const firestoreSlides: CachedMomentSlide[] = []
  let firestoreTotalBytes = 0
  let emailVerifiedClaim: boolean | null = null

  try {
    if (params.mediaType === 'photos') {
      // Zero-card free-tier path: each photo gets its own crisp 1080px Firestore doc
      // (`momentMedia/{momentId}/slides/{index}`, up to 760 KB each) while `moments/{momentId}`
      // stays compact (~1.5 KB) for cheap counter updates.
      const files = params.files.slice(0, MOMENT_LIMITS.maxMediaItems)
      const perSlideBudget = computePerSlideByteBudget(files.length)
      for (let i = 0; i < files.length; i++) {
        params.onProgress?.(
          Math.round(((i + 0.3) / files.length) * 85),
          `Preparing photo ${i + 1}/${files.length} in crisp quality…`,
        )
        const compressed = await compressImageForFirestore(files[i], perSlideBudget)
        firestoreTotalBytes += compressed.dataUrl.length
        firestoreSlides.push({
          dataUrl: compressed.dataUrl,
          width: compressed.width,
          height: compressed.height,
          contentType: compressed.contentType,
        })
        mediaItems.push({
          url: `fs-media://${momentId}/${i}`,
          alt: `${params.title.trim()} (${i + 1})`.slice(0, MOMENT_LIMITS.altMaxLength),
          kind: 'image',
          width: compressed.width,
          height: compressed.height,
        })
      }

      firestoreTotalBytes = firestoreSlides.reduce((sum, s) => sum + s.dataUrl.length, 0)
      const maxCombinedBytes = files.length * 780_000
      if (firestoreTotalBytes > maxCombinedBytes) {
        throw new Error(
          `These ${files.length} photos together are ${formatBytesLabel(firestoreTotalBytes)}, above the ${formatBytesLabel(maxCombinedBytes)} free-tier limit.`,
        )
      }
    } else if (externalVideoUrl) {
      const checked = validateExternalVideoUrl(externalVideoUrl)
      if (!checked.valid) {
        throw new Error(checked.error)
      }
      const safePosterUrl =
        params.videoPosterUrl &&
        params.videoPosterUrl.trim().startsWith('https://') &&
        !/\s/.test(params.videoPosterUrl.trim())
          ? params.videoPosterUrl.trim()
          : null
      params.onProgress?.(60, 'Linking video…')
      mediaItems.push({
        url: checked.url,
        ...(safePosterUrl ? { posterUrl: safePosterUrl } : {}),
        alt: params.title.trim().slice(0, MOMENT_LIMITS.altMaxLength),
        kind: 'video',
        ...(typeof params.videoDurationSec === 'number' && params.videoDurationSec > 0
          ? { durationSec: Math.round(params.videoDurationSec) }
          : {}),
        ...(typeof params.videoWidth === 'number' && params.videoWidth > 0
          ? { width: Math.round(params.videoWidth) }
          : {}),
        ...(typeof params.videoHeight === 'number' && params.videoHeight > 0
          ? { height: Math.round(params.videoHeight) }
          : {}),
      })
    } else {
      const rawFile = params.files[0]
      if (rawFile.size > MOMENT_LIMITS.maxRawVideoFileBytes) {
        throw new Error('Choose a video clip 100 MB or smaller so your phone can shrink it safely.')
      }

      params.onProgress?.(5, 'Checking cloud video storage…')
      const availability = await checkFirebaseStorageAvailability()
      if (!availability.available) {
        throw new Error(storageNotEnabledMessage('video'))
      }

      const compressedVideo = await compressVideoForMoment(rawFile, (pct, lbl) => {
        params.onProgress?.(Math.round(pct * 0.4), lbl)
      })
      const file = compressedVideo.file
      if (file.size > MOMENT_LIMITS.maxVideoFileBytes) {
        throw new Error(
          `Clip is still ${formatBytesLabel(file.size)} after shrinking (limit 25 MB). Trim it slightly or post a Photo Reel with music.`,
        )
      }

      params.onProgress?.(44, compressedVideo.compressed ? `Saved ${formatBytesLabel(compressedVideo.originalBytes - compressedVideo.finalBytes)} — creating cover…` : 'Capturing cover preview…')
      const meta = await extractVideoPoster(file)
      let posterUrl: string | null = null
      let posterStoragePath: string | null = null

      if (meta.posterBlob) {
        const posterPath = `moments/${momentId}/poster.jpg`
        posterUrl = await uploadBlobWithProgress(
          posterPath,
          meta.posterBlob,
          'image/jpeg',
          user.uid,
          () => {},
        )
        uploadedPaths.push(posterPath)
        posterStoragePath = posterPath
      }

      const ext = file.type === 'video/webm' ? 'webm' : file.type === 'video/quicktime' ? 'mov' : 'mp4'
      const videoPath = `moments/${momentId}/clip.${ext}`
      const videoUrl = await uploadBlobWithProgress(
        videoPath,
        file,
        file.type || 'video/mp4',
        user.uid,
        (ratio) => {
          params.onProgress?.(48 + Math.round(ratio * 44), 'Uploading video clip…')
        },
      )
      uploadedPaths.push(videoPath)
      mediaItems.push({
        url: videoUrl,
        storagePath: videoPath,
        posterUrl,
        posterStoragePath,
        alt: params.title.trim().slice(0, MOMENT_LIMITS.altMaxLength),
        kind: 'video',
        durationSec: meta.durationSec,
        width: meta.width,
        height: meta.height,
      })
    }

    params.onProgress?.(94, 'Publishing moment…')
    const safeAuthorKind: MomentAuthorKind =
      params.authorKind === 'leader' ||
      params.authorKind === 'member' ||
      params.authorKind === 'parent' ||
      params.authorKind === 'portal'
        ? params.authorKind
        : 'member'
    const normalizedTrackStartSec =
      params.bgTrackId &&
      typeof params.bgTrackStartSec === 'number' &&
      Number.isFinite(params.bgTrackStartSec) &&
      params.bgTrackStartSec > 0
        ? Math.floor(params.bgTrackStartSec)
        : null
    const normalizedTrackDurationSec =
      params.bgTrackId &&
      typeof params.bgTrackDurationSec === 'number' &&
      Number.isFinite(params.bgTrackDurationSec) &&
      params.bgTrackDurationSec > 0
        ? Math.floor(params.bgTrackDurationSec)
        : null
    const safeAuthorName = truncateToUtf8Bytes(
      params.authorDisplayName.trim() ||
        user.displayName?.trim() ||
        user.email?.split('@')[0]?.trim() ||
        'Fellowship Member',
      300,
    )
    const payload = {
      id: momentId,
      title: truncateToUtf8Bytes(params.title.trim(), 360),
      caption: truncateToUtf8Bytes(params.caption.trim(), 1800),
      category: params.category,
      eventDate: params.eventDate,
      familyLabel: truncateToUtf8Bytes(params.familyLabel.trim() || 'All Families', 180),
      authorDisplayName: safeAuthorName,
      authorKind: safeAuthorKind,
      authorUid: user.uid,
      ...(params.authorMemberCode && /^\d{3}$/.test(params.authorMemberCode)
        ? { authorMemberCode: params.authorMemberCode }
        : {}),
      ...(params.bgTrackId && /^[a-zA-Z0-9_-]{1,128}$/.test(params.bgTrackId)
        ? { bgTrackId: params.bgTrackId }
        : {}),
      ...(params.bgTrackId && params.bgTrackTitle
        ? { bgTrackTitle: truncateToUtf8Bytes(params.bgTrackTitle.trim(), 300) }
        : {}),
      ...(params.bgTrackId && params.bgTrackArtist
        ? { bgTrackArtist: truncateToUtf8Bytes(params.bgTrackArtist.trim(), 300) }
        : {}),
      ...(normalizedTrackStartSec !== null ? { bgTrackStartSec: normalizedTrackStartSec } : {}),
      ...(normalizedTrackDurationSec !== null ? { bgTrackDurationSec: normalizedTrackDurationSec } : {}),
      mediaType: params.mediaType,
      mediaItems,
      status: 'published' as const,
      viewCount: 0,
      completeCount: 0,
      rewatchCount: 0,
      skipCount: 0,
      amenCount: 0,
      loveCount: 0,
      saveCount: 0,
      reportCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }

    // Mirror firestore.rules verbatim before writing so schema/size errors are explicit
    const preCheck = validateMomentFirestorePayloads({
      momentId,
      authorUid: user.uid,
      title: payload.title,
      caption: payload.caption,
      category: payload.category,
      eventDate: payload.eventDate,
      familyLabel: payload.familyLabel,
      authorDisplayName: payload.authorDisplayName,
      authorKind: payload.authorKind,
      mediaType: payload.mediaType,
      mediaUrls: mediaItems.map((m) => m.url),
      slides: firestoreSlides.length > 0 ? firestoreSlides : undefined,
      totalBytes: firestoreSlides.length > 0 ? firestoreTotalBytes : undefined,
      bgTrackId: 'bgTrackId' in payload ? String(payload.bgTrackId) : null,
      bgTrackTitle: 'bgTrackTitle' in payload ? String(payload.bgTrackTitle) : null,
      bgTrackArtist: 'bgTrackArtist' in payload ? String(payload.bgTrackArtist) : null,
      bgTrackStartSec:
        'bgTrackStartSec' in payload && typeof payload.bgTrackStartSec === 'number'
          ? payload.bgTrackStartSec
          : null,
      bgTrackDurationSec:
        'bgTrackDurationSec' in payload && typeof payload.bgTrackDurationSec === 'number'
          ? payload.bgTrackDurationSec
          : null,
    })
    if (!preCheck.valid) {
      throw new Error(preCheck.errors[0])
    }

    const commitMomentWrite = async () => {
      if (firestoreSlides.length > 0) {
        const batch = writeBatch(db)
        // High-resolution manifest doc (slides live in /slides/{0..N-1} so each photo stays crisp)
        batch.set(doc(db, MOMENT_MEDIA_COLLECTION, momentId), {
          id: momentId,
          momentId,
          authorUid: user.uid,
          slides: [],
          slideCount: firestoreSlides.length,
          totalBytes: firestoreTotalBytes,
          createdAt: serverTimestamp(),
        })
        firestoreSlides.forEach((slide, idx) => {
          batch.set(doc(db, MOMENT_MEDIA_COLLECTION, momentId, 'slides', String(idx)), {
            id: `${momentId}_${idx}`,
            momentId,
            slideIndex: idx,
            authorUid: user.uid,
            dataUrl: slide.dataUrl,
            ...(slide.width != null ? { width: slide.width } : {}),
            ...(slide.height != null ? { height: slide.height } : {}),
            ...(slide.contentType ? { contentType: slide.contentType } : {}),
            totalBytes: slide.dataUrl.length,
            createdAt: serverTimestamp(),
          })
        })
        batch.set(doc(db, MOMENTS_COLLECTION, momentId), payload)
        await batch.commit()
      } else {
        await setDoc(doc(db, MOMENTS_COLLECTION, momentId), payload)
      }
    }

    try {
      await commitMomentWrite()
    } catch (writeErr) {
      const writeCode =
        writeErr && typeof writeErr === 'object' && 'code' in writeErr
          ? String((writeErr as { code?: unknown }).code).toLowerCase()
          : ''
      if (writeCode.includes('permission-denied')) {
        // Refresh ID token once in case mobile email_verified claim was stale
        await user.getIdToken(true)
        try {
          const tokenRes = await user.getIdTokenResult(false)
          emailVerifiedClaim = tokenRes.claims?.email_verified === true
        } catch {
          emailVerifiedClaim = null
        }
        await commitMomentWrite()
      } else {
        throw writeErr
      }
    }

    if (firestoreSlides.length > 0) {
      await saveCachedMomentMediaSlides(momentId, firestoreSlides)
    }
    params.onProgress?.(100, 'Published!')

    const nowMs = Date.now()
    const hydratedMediaItems =
      firestoreSlides.length > 0
        ? mediaItems.map((item, idx) => ({
            ...item,
            url: firestoreSlides[idx]?.dataUrl ?? item.url,
          }))
        : mediaItems

    return {
      ...payload,
      commentCount: 0,
      mediaItems: hydratedMediaItems,
      createdAtMs: nowMs,
      updatedAtMs: nowMs,
    }
  } catch (error) {
    // Clean up any partial Storage uploads if publishing fails
    if (uploadedPaths.length > 0) {
      await Promise.allSettled(uploadedPaths.map((p) => deleteObject(storageRef(storage, p))))
    }
    const translated = translateStorageUploadError(error, params.mediaType === 'video' ? 'video' : 'photo')
    if (translated) {
      throw new Error(translated)
    }
    handleFirestoreError(error, OperationType.CREATE, `${MOMENTS_COLLECTION}/${momentId}`, {
      emailVerifiedClaim,
    })
  }
}

export interface ReplaceMomentPhotosParams {
  moment: MomentRecord
  files: File[]
  onProgress?: (percent: number, label: string) => void
}

/**
 * Leader-only in-place photo replacement for previously compressed/blurred posts.
 * Atomically replaces `momentMedia/{momentId}` and its per-slide docs with fresh
 * high-resolution (up to 1600px) photos while preserving the exact caption, title,
 * original `createdAt` timestamp, music, likes, amens, saves, and comments.
 */
export async function replaceMomentPhotosAsLeader(
  params: ReplaceMomentPhotosParams,
): Promise<MomentRecord> {
  const user = auth.currentUser
  if (!user || !user.emailVerified) {
    throw new Error('Sign in with your verified Google leader account to replace photos.')
  }
  const { moment } = params
  if (moment.id.startsWith('local-') || moment.isShowcase) {
    throw new Error('Only published cloud posts can have their photos replaced.')
  }
  if (moment.mediaType !== 'photos') {
    throw new Error('Photo replacement is only available for photo posts.')
  }
  const files = params.files.slice(0, MOMENT_LIMITS.maxMediaItems)
  if (files.length === 0) {
    throw new Error('Choose 1 to 8 high-resolution photos first.')
  }

  const perSlideBudget = computePerSlideByteBudget(files.length)
  const firestoreSlides: CachedMomentSlide[] = []
  const mediaItems: MomentMediaItem[] = []
  let firestoreTotalBytes = 0

  for (let i = 0; i < files.length; i++) {
    params.onProgress?.(
      Math.round(((i + 0.3) / files.length) * 80),
      `Preparing photo ${i + 1}/${files.length} in high resolution…`,
    )
    const compressed = await compressImageForFirestore(files[i], perSlideBudget)
    firestoreTotalBytes += compressed.dataUrl.length
    firestoreSlides.push({
      dataUrl: compressed.dataUrl,
      width: compressed.width,
      height: compressed.height,
      contentType: compressed.contentType,
    })
    mediaItems.push({
      url: `fs-media://${moment.id}/${i}`,
      alt: `${moment.title.trim()} (${i + 1})`.slice(0, MOMENT_LIMITS.altMaxLength),
      kind: 'image',
      width: compressed.width,
      height: compressed.height,
    })
  }

  const maxCombinedBytes = files.length * 780_000
  if (firestoreTotalBytes > maxCombinedBytes) {
    throw new Error(
      `These ${files.length} photos together are ${formatBytesLabel(firestoreTotalBytes)}, above the ${formatBytesLabel(maxCombinedBytes)} free-tier limit.`,
    )
  }

  const nextMediaRev = Math.min(1_000_000, Math.max(0, moment.mediaRev ?? 0) + 1)

  params.onProgress?.(88, 'Replacing photos without changing post details…')
  try {
    const batch = writeBatch(db)
    batch.set(doc(db, MOMENT_MEDIA_COLLECTION, moment.id), {
      id: moment.id,
      momentId: moment.id,
      authorUid: user.uid,
      slides: [],
      slideCount: firestoreSlides.length,
      totalBytes: firestoreTotalBytes,
      createdAt: serverTimestamp(),
    })

    for (let i = 0; i < firestoreSlides.length; i++) {
      const s = firestoreSlides[i]
      batch.set(doc(db, MOMENT_MEDIA_COLLECTION, moment.id, 'slides', String(i)), {
        id: `${moment.id}_${i}`,
        momentId: moment.id,
        slideIndex: i,
        authorUid: user.uid,
        dataUrl: s.dataUrl,
        ...(s.width != null ? { width: Math.round(s.width) } : {}),
        ...(s.height != null ? { height: Math.round(s.height) } : {}),
        ...(s.contentType ? { contentType: s.contentType } : {}),
        totalBytes: s.dataUrl.length,
        createdAt: serverTimestamp(),
      })
    }

    // Remove any leftover slide docs if the replacement has fewer photos than before.
    for (let i = firestoreSlides.length; i < MOMENT_LIMITS.maxMediaItems; i++) {
      batch.delete(doc(db, MOMENT_MEDIA_COLLECTION, moment.id, 'slides', String(i)))
    }

    // Update ONLY mediaItems, mediaRev, and updatedAt — preserving createdAt, caption,
    // title, category, eventDate, familyLabel, author, music, and all counters/comments!
    batch.update(doc(db, MOMENTS_COLLECTION, moment.id), {
      mediaItems,
      mediaRev: nextMediaRev,
      updatedAt: serverTimestamp(),
    })

    await batch.commit()
    await saveCachedMomentMediaSlides(moment.id, firestoreSlides, nextMediaRev)
    params.onProgress?.(100, 'Photos replaced!')

    return {
      ...moment,
      mediaRev: nextMediaRev,
      mediaItems: mediaItems.map((item, idx) => ({
        ...item,
        url: firestoreSlides[idx]?.dataUrl ?? item.url,
      })),
      updatedAtMs: Date.now(),
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${MOMENTS_COLLECTION}/${moment.id}`)
  }
}

const VALID_DRAFT_CATEGORIES = new Set<MomentCategory>([
  'worship',
  'family',
  'outreach',
  'testimony',
  'campus',
  'recap',
])

function dataUrlToFile(dataUrl: string, filename: string): File {
  const parts = dataUrl.split(',')
  if (parts.length < 2) {
    throw new Error('This local draft photo cannot be read for upload.')
  }
  const mimeMatch = parts[0].match(/data:([^;]+);/i)
  const rawMime = mimeMatch ? mimeMatch[1].trim().toLowerCase() : 'image/jpeg'
  const mimeType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime
  const cleanBase64 = parts[1].replace(/\s+/g, '')
  if (!cleanBase64) {
    throw new Error('This local draft photo is empty or corrupted.')
  }
  const binary = atob(cleanBase64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return new File([bytes], filename, { type: mimeType })
}

/**
 * Migrates a device-only photo draft (`local-*`) into Firestore (`momentMedia` + `moments`)
 * so every team member on every device can see it.
 */
export async function publishLocalDraftToFirebase(
  draft: MomentRecord,
  onProgress?: (percent: number, label: string) => void,
): Promise<MomentRecord> {
  if (!draft.id.startsWith('local-')) {
    throw new Error('Only device-only drafts can be uploaded this way.')
  }
  if (draft.mediaType === 'video') {
    throw new Error(
      'Local video drafts must be selected again from your device to upload to the shared feed.',
    )
  }
  const imageItems = draft.mediaItems
    .filter((item) => item && typeof item.url === 'string' && item.url.startsWith('data:image/'))
    .slice(0, MOMENT_LIMITS.maxMediaItems)
  if (imageItems.length === 0) {
    throw new Error('No uploadable photos were found in this local draft.')
  }
  const files = imageItems.map((item, idx) => {
    const ext = item.url.startsWith('data:image/png')
      ? 'png'
      : item.url.startsWith('data:image/webp')
        ? 'webp'
        : 'jpg'
    return dataUrlToFile(item.url, `draft_${idx + 1}.${ext}`)
  })
  const safeTitle = (draft.title?.trim() || 'Fellowship Moment').slice(0, MOMENT_LIMITS.titleMaxLength)
  const safeCaption = (draft.caption ?? '').trim().slice(0, MOMENT_LIMITS.captionMaxLength)
  const safeCategory: MomentCategory = VALID_DRAFT_CATEGORIES.has(draft.category)
    ? draft.category
    : 'family'
  const fallbackIso = new Date(
    typeof draft.createdAtMs === 'number' && Number.isFinite(draft.createdAtMs)
      ? draft.createdAtMs
      : Date.now(),
  )
    .toISOString()
    .slice(0, 10)
  const safeEventDate =
    typeof draft.eventDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(draft.eventDate)
      ? isValidIsoCalendarDate(draft.eventDate)
        ? draft.eventDate
        : fallbackIso
      : fallbackIso
  const safeFamilyLabel = (draft.familyLabel?.trim() || 'All Families').slice(
    0,
    MOMENT_LIMITS.familyLabelMaxLength,
  )
  const safeAuthor = (
    draft.authorDisplayName?.trim() ||
    auth.currentUser?.displayName?.trim() ||
    auth.currentUser?.email?.split('@')[0]?.trim() ||
    'Fellowship Member'
  ).slice(0, MOMENT_LIMITS.authorDisplayNameMaxLength)
  const safeAuthorKind: MomentAuthorKind =
    draft.authorKind === 'leader' ||
    draft.authorKind === 'member' ||
    draft.authorKind === 'parent' ||
    draft.authorKind === 'portal'
      ? draft.authorKind
      : 'member'

  return publishMomentToFirebase({
    title: safeTitle,
    caption: safeCaption,
    category: safeCategory,
    eventDate: safeEventDate,
    familyLabel: safeFamilyLabel,
    authorDisplayName: safeAuthor,
    authorKind: safeAuthorKind,
    authorMemberCode: draft.authorMemberCode,
    mediaType: 'photos',
    files,
    bgTrackId: draft.bgTrackId,
    bgTrackTitle: draft.bgTrackTitle,
    bgTrackArtist: draft.bgTrackArtist,
    bgTrackStartSec: draft.bgTrackStartSec,
    bgTrackDurationSec: draft.bgTrackDurationSec,
    onProgress,
  })
}

export interface WatchMetricsDelta {
  viewed?: boolean
  completed?: boolean
  rewatched?: boolean
  skipped?: boolean
}

export async function flushMomentWatchMetrics(
  momentId: string,
  delta: WatchMetricsDelta,
): Promise<void> {
  if (momentId.startsWith('showcase-') || momentId.startsWith('local-')) return
  const user = auth.currentUser
  // Match hardened rules: only verified accounts write watch counters to protect free-tier quota.
  if (!user || !user.emailVerified) return
  const patch: Record<string, unknown> = { updatedAt: serverTimestamp() }
  if (delta.viewed) patch.viewCount = increment(1)
  if (delta.completed) patch.completeCount = increment(1)
  if (delta.rewatched) patch.rewatchCount = increment(1)
  if (delta.skipped) patch.skipCount = increment(1)
  if (Object.keys(patch).length <= 1) return

  try {
    await updateDoc(doc(db, MOMENTS_COLLECTION, momentId), patch)
  } catch {
    // Non-blocking telemetry flush
  }
}

export async function toggleMomentReactionInCloud(params: {
  momentId: string
  kind: MomentReactionKind
  nextActive: boolean
  otherActive: boolean
}): Promise<boolean> {
  if (params.momentId.startsWith('showcase-') || params.momentId.startsWith('local-')) return false
  const user = auth.currentUser
  if (!user || !user.emailVerified) return false
  const field = params.kind === 'amen' ? 'amenCount' : 'loveCount'
  const momentRef = doc(db, MOMENTS_COLLECTION, params.momentId)

  try {
    const batch = writeBatch(db)
    const reactionRef = doc(db, MOMENTS_COLLECTION, params.momentId, 'reactions', user.uid)
    batch.set(
      reactionRef,
      {
        actorKey: user.uid,
        momentId: params.momentId,
        amen: params.kind === 'amen' ? params.nextActive : params.otherActive,
        love: params.kind === 'love' ? params.nextActive : params.otherActive,
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    )
    batch.update(momentRef, {
      [field]: increment(params.nextActive ? 1 : -1),
      updatedAt: serverTimestamp(),
    })
    await batch.commit()
    return true
  } catch {
    return false
  }
}

export async function toggleMomentBookmarkInCloud(params: {
  momentId: string
  nextSaved: boolean
}): Promise<boolean> {
  if (params.momentId.startsWith('showcase-') || params.momentId.startsWith('local-')) return false
  const user = auth.currentUser
  if (!user || !user.emailVerified) return false
  const momentRef = doc(db, MOMENTS_COLLECTION, params.momentId)

  try {
    const batch = writeBatch(db)
    const savedRef = doc(db, 'users', user.uid, 'savedMoments', params.momentId)
    if (params.nextSaved) {
      batch.set(savedRef, { momentId: params.momentId, savedAt: serverTimestamp() })
    } else {
      batch.delete(savedRef)
    }
    batch.update(momentRef, {
      saveCount: increment(params.nextSaved ? 1 : -1),
      updatedAt: serverTimestamp(),
    })
    await batch.commit()
    return true
  } catch {
    return false
  }
}

export async function loadUserSavedMomentIdsFromCloud(): Promise<string[]> {
  const user = auth.currentUser
  if (!user || !user.emailVerified) return []
  try {
    const snap = await getDocs(
      query(collection(db, 'users', user.uid, 'savedMoments'), limit(150)),
    )
    return snap.docs.map((d) => d.id)
  } catch {
    return []
  }
}

export async function submitMomentReport(params: {
  momentId: string
  momentTitle: string
  reason: string
  reporterMemberCode?: string | null
  reporterMemberId?: string | null
}): Promise<void> {
  if (params.momentId.startsWith('showcase-') || params.momentId.startsWith('local-')) {
    throw new Error('Sample preview items cannot be reported.')
  }
  const user = auth.currentUser
  const hasVerifiedGoogle = Boolean(user && user.emailVerified)
  const hasPortalMember = Boolean(
    params.reporterMemberCode &&
      /^\d{3}$/.test(params.reporterMemberCode) &&
      params.reporterMemberId,
  )
  if (!hasVerifiedGoogle && !hasPortalMember) {
    throw new Error('Sign in with Google or enter your 3-digit ID in Portal to send a report.')
  }

  const reportId = makeSafeId('rep')
  const trimmedReason = params.reason.trim().slice(0, MOMENT_LIMITS.reportReasonMaxLength)
  if (!trimmedReason) throw new Error('Please share a brief reason.')

  try {
    const reportData = {
      id: reportId,
      momentId: params.momentId,
      momentTitle: params.momentTitle.trim().slice(0, MOMENT_LIMITS.titleMaxLength),
      reason: trimmedReason,
      ...(hasVerifiedGoogle && user ? { reporterUid: user.uid } : {}),
      ...(params.reporterMemberCode ? { reporterMemberCode: params.reporterMemberCode } : {}),
      ...(params.reporterMemberId ? { reporterMemberId: params.reporterMemberId } : {}),
      status: 'open' as const,
      createdAt: serverTimestamp(),
    }

    if (hasVerifiedGoogle) {
      const batch = writeBatch(db)
      batch.set(doc(db, REPORTS_COLLECTION, reportId), reportData)
      batch.update(doc(db, MOMENTS_COLLECTION, params.momentId), {
        reportCount: increment(1),
        updatedAt: serverTimestamp(),
      })
      await batch.commit()
    } else {
      await setDoc(doc(db, REPORTS_COLLECTION, reportId), reportData)
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${REPORTS_COLLECTION}/${reportId}`)
  }
}

export async function setMomentStatusByLeader(
  momentId: string,
  status: MomentStatus,
): Promise<void> {
  try {
    await updateDoc(doc(db, MOMENTS_COLLECTION, momentId), {
      status,
      updatedAt: serverTimestamp(),
    })
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${MOMENTS_COLLECTION}/${momentId}`)
  }
}

export async function resolveMomentReportByLeader(reportId: string): Promise<void> {
  try {
    await updateDoc(doc(db, REPORTS_COLLECTION, reportId), {
      status: 'resolved',
    })
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${REPORTS_COLLECTION}/${reportId}`)
  }
}

async function deleteSubcollectionDocs(parentPath: string, subName: string): Promise<number> {
  let deleted = 0
  try {
    const snap = await getDocs(query(collection(db, parentPath, subName), limit(200)))
    if (snap.empty) return 0
    await Promise.allSettled(snap.docs.map((d) => deleteDoc(d.ref)))
    deleted = snap.size
  } catch {
    // Non-blocking cleanup
  }
  return deleted
}

async function deleteMomentMediaDocs(momentId: string): Promise<void> {
  try {
    const manifestRef = doc(db, MOMENT_MEDIA_COLLECTION, momentId)
    const snap = await getDoc(manifestRef).catch(() => null)
    const slideCount =
      snap && snap.exists() && typeof (snap.data() as { slideCount?: unknown }).slideCount === 'number'
        ? Math.min(8, Math.max(0, Math.floor((snap.data() as { slideCount: number }).slideCount)))
        : 0
    if (slideCount > 0) {
      await Promise.allSettled(
        Array.from({ length: slideCount }, (_, i) =>
          deleteDoc(doc(db, MOMENT_MEDIA_COLLECTION, momentId, 'slides', String(i))).catch(() => {}),
        ),
      )
    }
    await deleteDoc(manifestRef).catch(() => {})
  } catch {
    // Non-blocking cleanup
  }
}

export async function deleteMomentByLeader(moment: MomentRecord): Promise<void> {
  try {
    await Promise.allSettled([
      deleteSubcollectionDocs(`${MOMENTS_COLLECTION}/${moment.id}`, 'reactions'),
      deleteSubcollectionDocs(`${MOMENTS_COLLECTION}/${moment.id}`, 'comments'),
      deleteMomentMediaDocs(moment.id),
    ])
    await deleteDoc(doc(db, MOMENTS_COLLECTION, moment.id))
    const expectedPrefix = `moments/${moment.id}/`
    const paths = moment.mediaItems
      .flatMap((item) => [item.storagePath, item.posterStoragePath])
      .filter((p): p is string => Boolean(p && p.startsWith(expectedPrefix)))
    await Promise.allSettled(paths.map((p) => deleteObject(storageRef(storage, p))))
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${MOMENTS_COLLECTION}/${moment.id}`)
  }
}

export interface CleanSlateResetSummary {
  momentsDeleted: number
  storiesDeleted: number
  reportsDeleted: number
}

/**
 * Leader-only one-time clean-slate reset that wipes all previously published test posts,
 * moment media, reactions, comments, stories, story media, and reports from Firestore,
 * then clears device caches and local drafts.
 */
export async function wipeAllMomentsAndStoriesByLeader(
  onProgress?: (label: string) => void,
): Promise<CleanSlateResetSummary> {
  const user = auth.currentUser
  if (!user || !user.emailVerified) {
    throw new Error('Sign in with the leader Google account to reset the feed.')
  }
  let momentsDeleted = 0
  let storiesDeleted = 0
  let reportsDeleted = 0

  try {
    // 1. Delete all moments + subcollections + momentMedia
    onProgress?.('Clearing cloud posts…')
    for (let pass = 0; pass < 10; pass++) {
      const snap = await getDocs(query(collection(db, MOMENTS_COLLECTION), limit(50)))
      if (snap.empty) break
      for (const mDoc of snap.docs) {
        await Promise.allSettled([
          deleteSubcollectionDocs(`${MOMENTS_COLLECTION}/${mDoc.id}`, 'reactions'),
          deleteSubcollectionDocs(`${MOMENTS_COLLECTION}/${mDoc.id}`, 'comments'),
          deleteMomentMediaDocs(mDoc.id),
        ])
        await deleteDoc(mDoc.ref)
        momentsDeleted += 1
      }
      if (snap.size < 50) break
    }

    // 2. Delete all stories + subcollections + storyMedia
    onProgress?.('Clearing 24-hour stories…')
    for (let pass = 0; pass < 10; pass++) {
      const snap = await getDocs(query(collection(db, 'stories'), limit(50)))
      if (snap.empty) break
      for (const sDoc of snap.docs) {
        await Promise.allSettled([
          deleteSubcollectionDocs(`stories/${sDoc.id}`, 'views'),
          deleteSubcollectionDocs(`stories/${sDoc.id}`, 'reactions'),
          deleteSubcollectionDocs(`stories/${sDoc.id}`, 'replies'),
        ])
        await deleteDoc(doc(db, 'storyMedia', sDoc.id)).catch(() => {})
        await deleteDoc(sDoc.ref)
        storiesDeleted += 1
      }
      if (snap.size < 50) break
    }

    // 3. Delete all moment reports
    onProgress?.('Clearing reports…')
    for (let pass = 0; pass < 10; pass++) {
      const snap = await getDocs(query(collection(db, REPORTS_COLLECTION), limit(50)))
      if (snap.empty) break
      for (const rDoc of snap.docs) {
        await deleteDoc(rDoc.ref)
        reportsDeleted += 1
      }
      if (snap.size < 50) break
    }

    // 4. Clear local drafts and browser media caches
    onProgress?.('Clearing device cache…')
    clearAllLocalMoments()
    await clearAllDeviceMediaCaches()

    return { momentsDeleted, storiesDeleted, reportsDeleted }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, MOMENTS_COLLECTION)
  }
}

export async function loadClassicalTracksFromCloud(): Promise<ClassicalTrack[]> {
  try {
    const q = query(
      collection(db, CLASSICAL_TRACKS_COLLECTION),
      orderBy('createdAt', 'desc'),
      limit(30),
    )
    const snap = await getDocs(q)
    const out: ClassicalTrack[] = []
    snap.forEach((docSnap) => {
      const raw = docSnap.data() as Record<string, unknown>
      const audioUrl = typeof raw.audioUrl === 'string' ? raw.audioUrl : ''
      if (!isSafeMediaUrl(audioUrl)) return
      const validCategories = ['worship', 'praise', 'traditional', 'contemporary', 'prayer', 'choir', 'instrumental']
      const validLanguages = ['amharic', 'oromo', 'english', 'tigrinya', 'instrumental', 'other']
      const validLicenses = ['built-in', 'public-domain', 'artist-direct', 'authorized-community', 'pending-rights']
      out.push({
        id: docSnap.id,
        title: typeof raw.title === 'string' ? raw.title : 'Fellowship Track',
        composer: typeof raw.composer === 'string' ? raw.composer : 'Artist',
        mood: typeof raw.mood === 'string' ? raw.mood : 'Peaceful',
        category:
          typeof raw.category === 'string' && validCategories.includes(raw.category)
            ? (raw.category as ClassicalTrack['category'])
            : 'instrumental',
        language:
          typeof raw.language === 'string' && validLanguages.includes(raw.language)
            ? (raw.language as ClassicalTrack['language'])
            : 'instrumental',
        licenseStatus:
          typeof raw.licenseStatus === 'string' && validLicenses.includes(raw.licenseStatus)
            ? (raw.licenseStatus as ClassicalTrack['licenseStatus'])
            : 'authorized-community',
        rightsConfirmed: Boolean(raw.rightsConfirmed),
        rightsNote: typeof raw.rightsNote === 'string' ? raw.rightsNote : null,
        source: 'audio',
        audioUrl,
        storagePath: typeof raw.storagePath === 'string' ? raw.storagePath : null,
        durationSec:
          typeof raw.durationSec === 'number' && Number.isFinite(raw.durationSec) && raw.durationSec > 0
            ? Math.floor(raw.durationSec)
            : null,
        addedByName: typeof raw.addedByName === 'string' ? raw.addedByName : null,
        addedByUid: typeof raw.addedByUid === 'string' ? raw.addedByUid : null,
        isBuiltIn: false,
        createdAtMs: toMs(raw.createdAt),
      })
    })
    return out
  } catch {
    return []
  }
}

export interface AddClassicalTrackParams {
  title: string
  composer: string
  mood: string
  category?: ClassicalTrack['category']
  language?: ClassicalTrack['language']
  licenseStatus?: ClassicalTrack['licenseStatus']
  rightsConfirmed?: boolean
  rightsNote?: string | null
  addedByName: string
  audioFile?: File | null
  audioUrl?: string | null
  onProgress?: (percent: number, label: string) => void
}

export async function addCustomClassicalTrackToCloud(
  params: AddClassicalTrackParams,
): Promise<ClassicalTrack> {
  const user = auth.currentUser
  if (!user || !user.emailVerified) {
    throw new Error('Sign in with Google to share a song with the fellowship.')
  }
  const title = params.title.trim().slice(0, AUDIO_LIMITS.titleMaxLength)
  if (!title) {
    throw new Error('Please enter a song title.')
  }
  const composer = (params.composer.trim() || 'Ministry Artist').slice(0, AUDIO_LIMITS.composerMaxLength)
  const mood = (params.mood.trim() || 'Worshipful').slice(0, AUDIO_LIMITS.moodMaxLength)
  const category = params.category ?? 'worship'
  const language = params.language ?? 'amharic'
  const licenseStatus = params.licenseStatus ?? 'artist-direct'
  const rightsConfirmed = Boolean(params.rightsConfirmed)
  const rightsNote = (params.rightsNote ?? '').trim().slice(0, AUDIO_LIMITS.rightsNoteMaxLength)
  const addedByName = (params.addedByName.trim() || 'Fellowship Member').slice(
    0,
    MOMENT_LIMITS.authorDisplayNameMaxLength,
  )

  if (!rightsConfirmed) {
    throw new Error(
      'Please confirm that you own or have permission to share this recording with Love Sharing.',
    )
  }

  const trackId = makeSafeId('trk')
  let finalUrl = ''
  let storagePath: string | null = null

  try {
    if (params.audioFile) {
      const file = params.audioFile
      if (!isAcceptedAudioFile(file)) {
        throw new Error('Please choose an MP3, M4A, AAC, WAV, OGG, or WebM audio file.')
      }
      if (file.size <= 0 || file.size > AUDIO_LIMITS.maxAudioFileBytes) {
        throw new Error('Audio file must be 8 MB or smaller.')
      }
      const availability = await checkFirebaseStorageAvailability()
      if (!availability.available) {
        throw new Error(storageNotEnabledMessage('audio'))
      }
      const ext = file.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'mp3'
      const safeExt = ['mp3', 'm4a', 'mp4', 'aac', 'wav', 'ogg', 'webm'].includes(ext) ? ext : 'mp3'
      storagePath = `moments/audio/${trackId}/track.${safeExt}`
      params.onProgress?.(10, 'Uploading authorized audio…')
      finalUrl = await uploadBlobWithProgress(
        storagePath,
        file,
        file.type || 'audio/mpeg',
        user.uid,
        (ratio) => {
          params.onProgress?.(10 + Math.round(ratio * 80), 'Uploading authorized audio…')
        },
      )
    } else {
      const rawUrl = (params.audioUrl ?? '').trim()
      if (!isSafeMediaUrl(rawUrl)) {
        throw new Error('Please enter a safe https:// audio file link (MP3, M4A, OGG, or WAV).')
      }
      finalUrl = rawUrl
    }

    params.onProgress?.(94, 'Saving song…')
    const payload = {
      id: trackId,
      title,
      composer,
      mood,
      category,
      language,
      licenseStatus,
      rightsConfirmed,
      ...(rightsNote ? { rightsNote } : {}),
      source: 'audio' as const,
      audioUrl: finalUrl,
      ...(storagePath ? { storagePath } : {}),
      addedByName,
      addedByUid: user.uid,
      createdAt: serverTimestamp(),
    }
    await setDoc(doc(db, CLASSICAL_TRACKS_COLLECTION, trackId), payload)
    params.onProgress?.(100, 'Added!')

    return {
      id: trackId,
      title,
      composer,
      mood,
      category,
      language,
      licenseStatus,
      rightsConfirmed,
      rightsNote: rightsNote || null,
      source: 'audio',
      audioUrl: finalUrl,
      storagePath,
      addedByName,
      addedByUid: user.uid,
      isBuiltIn: false,
      createdAtMs: Date.now(),
    }
  } catch (error) {
    if (storagePath) {
      await Promise.allSettled([deleteObject(storageRef(storage, storagePath))])
    }
    const translated = translateStorageUploadError(error, 'audio')
    if (translated) {
      throw new Error(translated)
    }
    const code =
      error && typeof error === 'object' && 'code' in error
        ? String((error as { code?: unknown }).code).toLowerCase()
        : ''
    if (error instanceof Error && !code.startsWith('permission-denied')) {
      throw error
    }
    handleFirestoreError(error, OperationType.CREATE, `${CLASSICAL_TRACKS_COLLECTION}/${trackId}`)
  }
}

export async function deleteClassicalTrackByLeader(track: ClassicalTrack): Promise<void> {
  if (track.isBuiltIn) return
  try {
    await deleteDoc(doc(db, CLASSICAL_TRACKS_COLLECTION, track.id))
    const expectedPrefix = `moments/audio/${track.id}/`
    if (track.storagePath && track.storagePath.startsWith(expectedPrefix)) {
      await Promise.allSettled([deleteObject(storageRef(storage, track.storagePath))])
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${CLASSICAL_TRACKS_COLLECTION}/${track.id}`)
  }
}
