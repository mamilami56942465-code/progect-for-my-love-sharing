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
  serverTimestamp,
  setDoc,
  Timestamp,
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
  compressImageForMoment,
  extractVideoPoster,
  isSafeMediaUrl,
  validateMomentDraft,
} from './mediaUtils'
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

const MOMENTS_COLLECTION = 'moments'
const REPORTS_COLLECTION = 'momentReports'

function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10)
  return `${prefix}-${Date.now().toString(36)}-${rand}`.replace(/[^a-zA-Z0-9_-]/g, '')
}

function toMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis()
  if (typeof val === 'number' && Number.isFinite(val)) return val
  if (val && typeof val === 'object' && 'seconds' in val) {
    const sec = Number((val as { seconds?: unknown }).seconds)
    if (Number.isFinite(sec)) return sec * 1000
  }
  return Date.now()
}

function toNonNegInt(val: unknown): number {
  if (typeof val !== 'number' || !Number.isFinite(val) || val < 0) return 0
  return Math.floor(val)
}

function mapDocToMoment(id: string, data: Record<string, unknown>): MomentRecord {
  const rawMedia = Array.isArray(data.mediaItems) ? data.mediaItems : []
  const mediaItems: MomentMediaItem[] = rawMedia
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .slice(0, MOMENT_LIMITS.maxMediaItems)
    .map((item) => {
      const rawUrl = typeof item.url === 'string' ? item.url : ''
      const rawPoster = typeof item.posterUrl === 'string' ? item.posterUrl : null
      return {
        url: isSafeMediaUrl(rawUrl) ? rawUrl : '',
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
    createdAtMs: toMs(data.createdAt),
    updatedAtMs: toMs(data.updatedAt),
  }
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

    return Array.from(byId.values())
      .filter((m) => m.mediaItems.length > 0)
      .sort((a, b) => b.createdAtMs - a.createdAtMs)
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, MOMENTS_COLLECTION)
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
    return mapped
  } catch {
    return null
  }
}

export async function loadAllMomentsForLeader(): Promise<MomentRecord[]> {
  try {
    const q = query(collection(db, MOMENTS_COLLECTION), orderBy('createdAt', 'desc'), limit(60))
    const snap = await getDocs(q)
    return snap.docs.map((d) => mapDocToMoment(d.id, d.data() as Record<string, unknown>))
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
  onProgress?: (percent: number, label: string) => void
}

export async function publishMomentToFirebase(params: PublishMomentParams): Promise<MomentRecord> {
  const user = auth.currentUser
  if (!user || !user.emailVerified) {
    throw new Error('Sign in with Google to publish moments to the shared fellowship feed.')
  }

  const validation = validateMomentDraft({
    title: params.title,
    caption: params.caption,
    category: params.category,
    eventDate: params.eventDate,
    familyLabel: params.familyLabel,
    authorDisplayName: params.authorDisplayName,
    mediaType: params.mediaType,
    fileCount: params.files.length,
    videoSizeBytes: params.mediaType === 'video' ? params.files[0]?.size : undefined,
  })
  if (!validation.valid) {
    throw new Error(validation.errors[0])
  }

  const momentId = makeSafeId('mom')
  const uploadedPaths: string[] = []
  const mediaItems: MomentMediaItem[] = []

  try {
    if (params.mediaType === 'photos') {
      const files = params.files.slice(0, MOMENT_LIMITS.maxMediaItems)
      for (let i = 0; i < files.length; i++) {
        params.onProgress?.(Math.round((i / files.length) * 80), `Preparing photo ${i + 1}/${files.length}…`)
        const compressed = await compressImageForMoment(files[i])
        const path = `moments/${momentId}/slide_${i + 1}.${compressed.extension}`
        const url = await uploadBlobWithProgress(
          path,
          compressed.blob,
          compressed.contentType,
          user.uid,
          (ratio) => {
            const overall = Math.round(((i + ratio) / files.length) * 85)
            params.onProgress?.(overall, `Uploading photo ${i + 1}/${files.length}…`)
          },
        )
        uploadedPaths.push(path)
        mediaItems.push({
          url,
          storagePath: path,
          alt: `${params.title.trim()} (${i + 1})`.slice(0, MOMENT_LIMITS.altMaxLength),
          kind: 'image',
          width: compressed.width,
          height: compressed.height,
        })
      }
    } else {
      const file = params.files[0]
      params.onProgress?.(8, 'Capturing cover preview…')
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
          params.onProgress?.(12 + Math.round(ratio * 78), 'Uploading video clip…')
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
    const payload = {
      id: momentId,
      title: params.title.trim().slice(0, MOMENT_LIMITS.titleMaxLength),
      caption: params.caption.trim().slice(0, MOMENT_LIMITS.captionMaxLength),
      category: params.category,
      eventDate: params.eventDate,
      familyLabel: (params.familyLabel.trim() || 'All Families').slice(
        0,
        MOMENT_LIMITS.familyLabelMaxLength,
      ),
      authorDisplayName: params.authorDisplayName.trim().slice(0, MOMENT_LIMITS.authorDisplayNameMaxLength),
      authorKind: params.authorKind,
      authorUid: user.uid,
      ...(params.authorMemberCode && /^\d{3}$/.test(params.authorMemberCode)
        ? { authorMemberCode: params.authorMemberCode }
        : {}),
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

    await setDoc(doc(db, MOMENTS_COLLECTION, momentId), payload)
    params.onProgress?.(100, 'Published!')

    const nowMs = Date.now()
    return {
      ...payload,
      createdAtMs: nowMs,
      updatedAtMs: nowMs,
    }
  } catch (error) {
    // Clean up any partial Storage uploads if publishing fails
    await Promise.allSettled(uploadedPaths.map((p) => deleteObject(storageRef(storage, p))))
    const code =
      error && typeof error === 'object' && 'code' in error
        ? String((error as { code?: unknown }).code).toLowerCase()
        : ''
    const msg = error instanceof Error ? error.message.toLowerCase() : ''
    if (
      code.includes('storage/unauthorized') ||
      code.includes('storage/unauthenticated') ||
      code.includes('storage/bucket-not-found') ||
      msg.includes('storage/unauthorized') ||
      msg.includes('storage/bucket-not-found')
    ) {
      throw new Error(
        'Firebase Storage rules need to be enabled once in the Firebase Console before cloud uploads can complete.',
      )
    }
    if (code.includes('storage/quota-exceeded') || msg.includes('quota-exceeded')) {
      throw new Error(
        'Cloud storage quota is full right now. Try smaller compressed photos or ask a leader to clear older clips.',
      )
    }
    if (code.includes('storage/retry-limit-exceeded') || code.includes('storage/canceled')) {
      throw new Error('Upload was interrupted by the network. Please check your connection and retry.')
    }
    handleFirestoreError(error, OperationType.CREATE, `${MOMENTS_COLLECTION}/${momentId}`)
  }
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

export async function deleteMomentByLeader(moment: MomentRecord): Promise<void> {
  try {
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
