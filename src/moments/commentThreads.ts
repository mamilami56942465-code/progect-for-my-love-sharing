import type { MomentCommentRecord } from './types'

export interface MomentCommentThread {
  root: MomentCommentRecord
  replies: MomentCommentRecord[]
}

export interface ReplyTarget {
  /** Always points to the root (top-level) comment so threads stay 1 level deep like Instagram. */
  rootCommentId: string
  /** Display name of the person being replied to (may be root author or a nested reply author). */
  replyToAuthorName: string
}

/**
 * Resolves the reply target for any comment or reply.
 * Replying to a reply attaches to the same root comment so mobile threads never over-indent.
 */
export function resolveReplyTarget(comment: MomentCommentRecord): ReplyTarget {
  const rootCommentId = comment.parentCommentId?.trim() || comment.id
  return {
    rootCommentId,
    replyToAuthorName: comment.authorDisplayName.trim() || 'Member',
  }
}

/**
 * Groups flat moment comments into Instagram-style 1-level threads sorted chronologically.
 * If a parent comment was deleted, its remaining replies stay visible as top-level items
 * so fellowship encouragement is never silently hidden.
 */
export function groupCommentsIntoThreads(
  comments: readonly MomentCommentRecord[],
): MomentCommentThread[] {
  const sorted = [...comments].sort((a, b) => a.createdAtMs - b.createdAtMs)
  const rootById = new Map<string, MomentCommentThread>()
  const ordered: MomentCommentThread[] = []
  const pendingReplies: MomentCommentRecord[] = []

  for (const comment of sorted) {
    const parentId = comment.parentCommentId?.trim()
    if (!parentId) {
      const thread: MomentCommentThread = { root: comment, replies: [] }
      rootById.set(comment.id, thread)
      ordered.push(thread)
    } else {
      pendingReplies.push(comment)
    }
  }

  for (const reply of pendingReplies) {
    const parentId = reply.parentCommentId!.trim()
    const targetThread = rootById.get(parentId)
    if (targetThread) {
      targetThread.replies.push(reply)
    } else {
      // Parent was deleted: promote reply cleanly so it stays visible in chronological order.
      const promoted: MomentCommentThread = { root: reply, replies: [] }
      rootById.set(reply.id, promoted)
      ordered.push(promoted)
    }
  }

  return ordered.sort((a, b) => a.root.createdAtMs - b.root.createdAtMs)
}

/**
 * Counts how many total comments (top-level + replies) exist in a list.
 */
export function formatCommentCountLabel(count: number): string {
  const safe = Math.max(0, Math.floor(count))
  if (safe === 1) return '1 comment'
  return `${safe} comments`
}

export const QUICK_COMMENT_SUGGESTIONS: readonly string[] = [
  'Amen 🙏',
  'So blessed',
  'Love this ❤️',
  'Praying with you',
]
