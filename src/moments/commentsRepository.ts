import {
  collection,
  doc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore'
import { auth, db } from '../firebase/config'
import { handleFirestoreError, OperationType } from '../firebase/errorHandler'
import { STORY_LIMITS, type MomentCommentRecord } from './types'

const MOMENTS_COLLECTION = 'moments'
const COMMENTS_SUBCOLLECTION = 'comments'

import { makeSafeId, toMs } from './firestoreHelpers'

function makeCommentId(): string {
  return makeSafeId('cmt')
}

export async function loadMomentComments(momentId: string): Promise<MomentCommentRecord[]> {
  if (!momentId || momentId.startsWith('local-') || momentId.startsWith('showcase-')) {
    return []
  }
  try {
    const colRef = collection(db, MOMENTS_COLLECTION, momentId, COMMENTS_SUBCOLLECTION)
    let snap
    try {
      snap = await getDocs(query(colRef, orderBy('createdAt', 'desc'), limit(120)))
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
        parentCommentId:
          typeof r.parentCommentId === 'string' && r.parentCommentId.trim()
            ? r.parentCommentId.trim()
            : null,
        replyToAuthorName:
          typeof r.replyToAuthorName === 'string' && r.replyToAuthorName.trim()
            ? r.replyToAuthorName.trim()
            : null,
        text: typeof r.text === 'string' ? r.text : '',
        createdAtMs: toMs(r.createdAt),
      }
    })
    return items.sort((a, b) => a.createdAtMs - b.createdAtMs)
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `${MOMENTS_COLLECTION}/${momentId}/${COMMENTS_SUBCOLLECTION}`)
  }
}

export async function postMomentComment(params: {
  momentId: string
  text: string
  authorDisplayName: string
  familyLabel?: string | null
  parentCommentId?: string | null
  replyToAuthorName?: string | null
}): Promise<MomentCommentRecord> {
  const user = auth.currentUser
  if (!user || !user.emailVerified) {
    throw new Error('Sign in with Google to post a comment.')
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
  const safeParentId = params.parentCommentId?.trim() || null
  const safeReplyTo = safeParentId
    ? params.replyToAuthorName?.trim().slice(0, 100) || null
    : null

  try {
    const batch = writeBatch(db)
    batch.set(doc(db, MOMENTS_COLLECTION, params.momentId, COMMENTS_SUBCOLLECTION, commentId), {
      id: commentId,
      momentId: params.momentId,
      authorUid: user.uid,
      authorDisplayName: safeAuthor,
      ...(safeFamily ? { familyLabel: safeFamily } : {}),
      ...(safeParentId ? { parentCommentId: safeParentId } : {}),
      ...(safeReplyTo ? { replyToAuthorName: safeReplyTo } : {}),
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
      parentCommentId: safeParentId,
      replyToAuthorName: safeReplyTo,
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
}): Promise<boolean> {
  try {
    const commentRef = doc(
      db,
      MOMENTS_COLLECTION,
      params.momentId,
      COMMENTS_SUBCOLLECTION,
      params.commentId,
    )
    const momentRef = doc(db, MOMENTS_COLLECTION, params.momentId)
    return await runTransaction(db, async (tx) => {
      const commentSnap = await tx.get(commentRef)
      if (!commentSnap.exists()) {
        return false
      }
      const momentSnap = await tx.get(momentRef)
      tx.delete(commentRef)
      if (momentSnap.exists()) {
        const currentCount = Number(momentSnap.data()?.commentCount ?? 0)
        if (Number.isFinite(currentCount) && currentCount > 0) {
          tx.update(momentRef, {
            commentCount: currentCount - 1,
            updatedAt: serverTimestamp(),
          })
        }
      }
      return true
    })
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.DELETE,
      `${MOMENTS_COLLECTION}/${params.momentId}/${COMMENTS_SUBCOLLECTION}/${params.commentId}`,
    )
  }
}
