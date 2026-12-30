import { describe, expect, it } from 'vitest'
import {
  formatCommentCountLabel,
  groupCommentsIntoThreads,
  resolveReplyTarget,
} from './commentThreads'
import type { MomentCommentRecord } from './types'

function makeComment(overrides: Partial<MomentCommentRecord> & { id: string }): MomentCommentRecord {
  return {
    momentId: 'mom_1',
    authorUid: 'u1',
    authorDisplayName: 'Aman',
    familyLabel: 'Family 1',
    text: 'Amen!',
    createdAtMs: 1000,
    ...overrides,
  }
}

describe('commentThreads', () => {
  it('groups replies under their root comment in chronological order', () => {
    const comments: MomentCommentRecord[] = [
      makeComment({ id: 'c2', authorDisplayName: 'Bini', createdAtMs: 3000, text: 'Second' }),
      makeComment({
        id: 'r2',
        parentCommentId: 'c1',
        replyToAuthorName: 'Sara',
        authorDisplayName: 'Aman',
        createdAtMs: 2500,
        text: 'Thank you!',
      }),
      makeComment({ id: 'c1', authorDisplayName: 'Aman', createdAtMs: 1000, text: 'First' }),
      makeComment({
        id: 'r1',
        parentCommentId: 'c1',
        replyToAuthorName: 'Aman',
        authorDisplayName: 'Sara',
        createdAtMs: 1500,
        text: 'So blessed',
      }),
    ]

    const threads = groupCommentsIntoThreads(comments)
    expect(threads).toHaveLength(2)
    expect(threads[0].root.id).toBe('c1')
    expect(threads[0].replies.map((r) => r.id)).toEqual(['r1', 'r2'])
    expect(threads[1].root.id).toBe('c2')
    expect(threads[1].replies).toHaveLength(0)
  })

  it('flattens replying to a reply back to the same root comment with reply author name', () => {
    const root = makeComment({ id: 'c1', authorDisplayName: 'Aman' })
    const reply = makeComment({
      id: 'r1',
      parentCommentId: 'c1',
      replyToAuthorName: 'Aman',
      authorDisplayName: 'Sara',
    })

    expect(resolveReplyTarget(root)).toEqual({
      rootCommentId: 'c1',
      replyToAuthorName: 'Aman',
    })
    expect(resolveReplyTarget(reply)).toEqual({
      rootCommentId: 'c1',
      replyToAuthorName: 'Sara',
    })
  })

  it('keeps orphaned replies visible when their parent comment was deleted', () => {
    const orphaned = makeComment({
      id: 'r1',
      parentCommentId: 'deleted_parent',
      replyToAuthorName: 'Old Author',
      authorDisplayName: 'Sara',
      createdAtMs: 2000,
    })

    const threads = groupCommentsIntoThreads([orphaned])
    expect(threads).toHaveLength(1)
    expect(threads[0].root.id).toBe('r1')
    expect(threads[0].replies).toHaveLength(0)
  })

  it('formats singular and plural comment count labels cleanly', () => {
    expect(formatCommentCountLabel(0)).toBe('0 comments')
    expect(formatCommentCountLabel(1)).toBe('1 comment')
    expect(formatCommentCountLabel(5)).toBe('5 comments')
    expect(formatCommentCountLabel(-2)).toBe('0 comments')
  })
})
