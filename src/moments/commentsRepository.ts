import {
  collection,
  doc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  writeBatch,
} from 'firebase/firestore'
import { auth, db } from '../firebase/config'
import { handleFirestoreError, OperationType } from '../firebase/errorHandler'
import { STORY_LIMITS, type MomentCommentRecord } from './types'

const MOMENTS_COLLECTION = 'moments'
const COMMENTS_SUBCOLLECTION = 'comments'

function makeCommentId(): string {
  const rand = Math.random().toString(36).slice(2, 10)
  return `cmt-${Date.now().toString(36)}-${rand}`.replace(/[^a-zA-Z0-9_-]/g, '')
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

export async function loadMomentComments(momentId: string): Promise<MomentCommentRecord[]> {
  if (!momentId || momentId.startsWith('local-') || momentId.startsWith('showcase-')) {
    return []
  }
  try {
    const colRef = collection(db, MOMENTS_COLLECTION, momentId, COMMENTS_SUBCOLLECTION)
    let snap
    try {
      snap = await getDocs(query(colRef, orderBy('createdAt', 'asc'), limit(120)))
    } catch {
      snap = await getDocs(query(colRef, limit(120)))
    }
    const items: MomentCommentRecord[] = snap.docs.map((d) => {
      const r = d.data() as Record<string, unknown>
      return {
        id: d.id,
        momentId,
        authorUid: typeof r.authorUid === 'string' ? r.authorUid : '',
        authorDisplayName:
          typeof r.authorDisplayName === 'string' ? r.authorDisplayName : 'Fellowship Member',
        familyLabel: typeof r.familyLabel === 'string' ? r.familyLabel : null,
        text: typeof r.text === 'string' ? r.text : '',
        createdAtMs: toMs(r.createdAt),
      }
    })
    return items.sort((a, b) => a.createdAtMs - b.createdAtMs)
  } catch {
    return []
  }
}

export async function postMomentComment(params: {
  momentId: string
  text: string
  authorDisplayName: string
  familyLabel?: string | null
}): Promise<MomentCommentRecord> {
  const user = auth.currentUser
  if (!user || !user.emailVerified) {
    throw new Error('Sign in with your email account to post a comment.')
  }
  if (params.momentId.startsWith('local-') || params.momentId.startsWith('showcase-')) {
    throw new Error('Publish this post first before adding comments.')
  }
  const clean = params.text.trim().slice(0, STORY_LIMITS.commentMaxLength)
  if (!clean) {
    throw new Error('Write a comment first.')
  }
  const commentId = makeCommentId()
  const safeAuthor = (params.authorDisplayName.trim() || user.displayName || 'Member').slice(0, 100)
  const safeFamily = params.familyLabel?.trim().slice(0, 60) || null

  try {
    const batch = writeBatch(db)
    batch.set(doc(db, MOMENTS_COLLECTION, params.momentId, COMMENTS_SUBCOLLECTION, commentId), {
      id: commentId,
      momentId: params.momentId,
      authorUid: user.uid,
      authorDisplayName: safeAuthor,
      ...(safeFamily ? { familyLabel: safeFamily } : {}),
      text: clean,
      createdAt: serverTimestamp(),
    })
    batch.update(doc(db, MOMENTS_COLLECTION, params.momentId), {
      commentCount: increment(1),
      updatedAt: serverTimestamp(),
    })
    await batch.commit()

    return {
      id: commentId,
      momentId: params.momentId,
      authorUid: user.uid,
      authorDisplayName: safeAuthor,
      familyLabel: safeFamily,
      text: clean,
      createdAtMs: Date.now(),
    }
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.CREATE,
      `${MOMENTS_COLLECTION}/${params.momentId}/${COMMENTS_SUBCOLLECTION}/${commentId}`,
    )
  }
}

export async function deleteMomentComment(params: {
  momentId: string
  commentId: string
}): Promise<void> {
  try {
    const batch = writeBatch(db)
    batch.delete(
      doc(db, MOMENTS_COLLECTION, params.momentId, COMMENTS_SUBCOLLECTION, params.commentId),
    )
    batch.update(doc(db, MOMENTS_COLLECTION, params.momentId), {
      commentCount: increment(-1),
      updatedAt: serverTimestamp(),
    })
    await batch.commit()
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.DELETE,
      `${MOMENTS_COLLECTION}/${params.momentId}/${COMMENTS_SUBCOLLECTION}/${params.commentId}`,
    )
  }
}
