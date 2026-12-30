import { useEffect, useMemo, useRef, useState } from 'react'
import { CornerDownRight, Loader2, MessageCircle, Send, Trash2, X } from 'lucide-react'
import { extractUserFacingError } from '../../firebase/errorHandler'
import {
  groupCommentsIntoThreads,
  QUICK_COMMENT_SUGGESTIONS,
  resolveReplyTarget,
  type ReplyTarget,
} from '../commentThreads'
import {
  deleteMomentComment,
  loadMomentComments,
  postMomentComment,
} from '../commentsRepository'
import { formatRelativeMomentTime } from '../ranking'
import { STORY_LIMITS, type MomentCommentRecord, type MomentRecord } from '../types'

interface CommentsSheetProps {
  moment: MomentRecord | null
  open: boolean
  onClose: () => void
  isSignedIn: boolean
  currentUid?: string | null
  isLeader: boolean
  authorDisplayName: string
  familyLabel: string
  onRequestGoogleSignIn?: () => void
  onCommentCountChange?: (momentId: string, delta: number) => void
}

const COMMENT_AVATAR_TONES = [
  { bg: '#143a2f', fg: '#f4f7f5' },
  { bg: '#9b5816', fg: '#fff9f2' },
  { bg: '#2c5347', fg: '#f4f7f5' },
  { bg: '#475550', fg: '#f4f7f5' },
  { bg: '#734b26', fg: '#fff9f2' },
]

function getAvatarTone(label: string) {
  let hash = 0
  for (let i = 0; i < label.length; i++) {
    hash = (hash * 31 + label.charCodeAt(i)) >>> 0
  }
  return COMMENT_AVATAR_TONES[hash % COMMENT_AVATAR_TONES.length]
}

function getInitial(name: string): string {
  const t = name.trim()
  return t ? t.charAt(0).toUpperCase() : 'M'
}

export function CommentsSheet({
  moment,
  open,
  onClose,
  isSignedIn,
  currentUid,
  isLeader,
  authorDisplayName,
  familyLabel,
  onRequestGoogleSignIn,
  onCommentCountChange,
}: CommentsSheetProps) {
  const [comments, setComments] = useState<MomentCommentRecord[]>([])
  const [loadedMomentId, setLoadedMomentId] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const [replyTarget, setReplyTarget] = useState<ReplyTarget | null>(null)
  const [expandedThreads, setExpandedThreads] = useState<Record<string, boolean>>({})
  const [submitting, setSubmitting] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const listEndRef = useRef<HTMLDivElement | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const commentElsRef = useRef<Record<string, HTMLDivElement | null>>({})

  const targetMomentId = open && moment ? moment.id : null
  const [prevTargetMomentId, setPrevTargetMomentId] = useState<string | null>(targetMomentId)
  if (targetMomentId !== prevTargetMomentId) {
    setPrevTargetMomentId(targetMomentId)
    setReplyTarget(null)
    setError(null)
    setExpandedThreads({})
  }
  const loading = Boolean(targetMomentId && loadedMomentId !== targetMomentId)

  useEffect(() => {
    if (!targetMomentId) return
    let active = true
    void loadMomentComments(targetMomentId)
      .then((items) => {
        if (!active) return
        setError(null)
        setComments(items)
        setLoadedMomentId(targetMomentId)
      })
      .catch((err) => {
        if (!active) return
        setComments([])
        setError(extractUserFacingError(err))
        setLoadedMomentId(targetMomentId)
      })
    return () => {
      active = false
    }
  }, [targetMomentId])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (replyTarget) {
          setReplyTarget(null)
        } else {
          onClose()
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, onClose, replyTarget])

  const threads = useMemo(() => groupCommentsIntoThreads(comments), [comments])

  if (!open || !moment) return null

  const isLocal = moment.id.startsWith('local-') || moment.id.startsWith('showcase-')

  const handleStartReply = (comment: MomentCommentRecord) => {
    if (!isSignedIn) {
      onRequestGoogleSignIn?.()
      return
    }
    const target = resolveReplyTarget(comment)
    setReplyTarget(target)
    setExpandedThreads((prev) => ({ ...prev, [target.rootCommentId]: true }))
    setError(null)
    window.setTimeout(() => {
      inputRef.current?.focus()
    }, 30)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!draft.trim() || submitting) return
    setError(null)
    setSubmitting(true)
    try {
      const created = await postMomentComment({
        momentId: moment.id,
        text: draft,
        authorDisplayName,
        familyLabel,
        parentCommentId: replyTarget?.rootCommentId ?? null,
        replyToAuthorName: replyTarget?.replyToAuthorName ?? null,
      })
      setComments((prev) => [...prev, created])
      setDraft('')
      const parentId = created.parentCommentId
      if (parentId) {
        setExpandedThreads((prev) => ({ ...prev, [parentId]: true }))
      }
      setReplyTarget(null)
      onCommentCountChange?.(moment.id, 1)
      window.setTimeout(() => {
        const el = commentElsRef.current[created.id]
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
        } else {
          listEndRef.current?.scrollIntoView({ behavior: 'smooth' })
        }
      }, 60)
    } catch (err) {
      setError(extractUserFacingError(err))
    } finally {
      setSubmitting(false)
    }
  }

  const handleDelete = async (comment: MomentCommentRecord) => {
    if (deletingId) return
    setDeletingId(comment.id)
    setError(null)
    try {
      const deleted = await deleteMomentComment({ momentId: moment.id, commentId: comment.id })
      setComments((prev) => prev.filter((c) => c.id !== comment.id))
      if (replyTarget?.rootCommentId === comment.id) {
        setReplyTarget(null)
      }
      if (deleted) {
        onCommentCountChange?.(moment.id, -1)
      }
    } catch (err) {
      setError(extractUserFacingError(err))
    } finally {
      setDeletingId(null)
    }
  }

  const renderCommentRow = (comment: MomentCommentRecord, isReply: boolean) => {
    const canDelete = isLeader || (Boolean(currentUid) && comment.authorUid === currentUid)
    const tone = getAvatarTone(comment.authorDisplayName)
    const isDeleting = deletingId === comment.id

    return (
      <div
        key={comment.id}
        ref={(el) => {
          commentElsRef.current[comment.id] = el
        }}
        className={`ls-comment-row ${isReply ? 'is-reply' : ''}`}
      >
        <div
          className={`ls-comment-avatar ${isReply ? 'is-sm' : ''}`}
          style={{ background: tone.bg, color: tone.fg }}
          aria-hidden="true"
        >
          {getInitial(comment.authorDisplayName)}
        </div>
        <div className="ls-comment-body">
          <p>
            <strong>{comment.authorDisplayName}</strong>{' '}
            {isReply && comment.replyToAuthorName ? (
              <span className="ls-comment-mention">@{comment.replyToAuthorName} </span>
            ) : null}
            {comment.text}
          </p>
          <div className="ls-comment-meta-row">
            <span className="ls-comment-meta">
              {formatRelativeMomentTime(comment.createdAtMs)}
              {comment.familyLabel ? ` · ${comment.familyLabel}` : ''}
            </span>
            {!isLocal ? (
              <button
                type="button"
                className="ls-comment-reply-btn"
                onClick={() => handleStartReply(comment)}
                aria-label={`Reply to ${comment.authorDisplayName}`}
              >
                Reply
              </button>
            ) : null}
            {canDelete ? (
              <button
                type="button"
                className="ls-comment-delete"
                onClick={() => void handleDelete(comment)}
                disabled={isDeleting}
                aria-label="Delete comment"
              >
                <Trash2 size={12} aria-hidden="true" />
                <span>{isDeleting ? 'Deleting…' : 'Delete'}</span>
              </button>
            ) : null}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div
      className="ls-sheet-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Comments"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="ls-bottom-sheet ls-comments-sheet">
        <div className="ls-sheet-handle" aria-hidden="true" />
        <div className="ls-sheet-header">
          <div className="ls-sheet-title-wrap">
            <MessageCircle size={18} aria-hidden="true" />
            <h3>Comments</h3>
            <span className="ls-sheet-count">{comments.length}</span>
          </div>
          <button
            type="button"
            className="ls-icon-close"
            onClick={onClose}
            aria-label="Close comments"
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <div className="ls-comments-list">
          {moment.caption ? (
            <div className="ls-comment-row ls-comment-caption">
              <div className="ls-comment-avatar" aria-hidden="true">
                {getInitial(moment.authorDisplayName)}
              </div>
              <div className="ls-comment-body">
                <p>
                  <strong>{moment.authorDisplayName}</strong> {moment.caption}
                </p>
                <span className="ls-comment-meta">{formatRelativeMomentTime(moment.createdAtMs)}</span>
              </div>
            </div>
          ) : null}

          {loading ? (
            <div className="ls-sheet-empty">
              <Loader2 size={20} className="spin" aria-hidden="true" />
              <span>Loading comments…</span>
            </div>
          ) : threads.length === 0 ? (
            <div className="ls-sheet-empty">
              <MessageCircle size={28} aria-hidden="true" />
              <strong>No comments yet</strong>
              <span>Start the encouragement below.</span>
            </div>
          ) : (
            threads.map((thread) => {
              const replyCount = thread.replies.length
              const isExpanded = Boolean(expandedThreads[thread.root.id]) || replyCount === 1
              return (
                <div key={thread.root.id} className="ls-comment-thread">
                  {renderCommentRow(thread.root, false)}

                  {replyCount > 0 ? (
                    <div className="ls-comment-replies">
                      {isExpanded ? (
                        thread.replies.map((reply) => renderCommentRow(reply, true))
                      ) : null}

                      {replyCount > 1 ? (
                        <button
                          type="button"
                          className="ls-comment-toggle-replies"
                          onClick={() =>
                            setExpandedThreads((prev) => ({
                              ...prev,
                              [thread.root.id]: !prev[thread.root.id],
                            }))
                          }
                          aria-expanded={isExpanded}
                        >
                          <span className="ls-comment-toggle-line" aria-hidden="true" />
                          <span>
                            {isExpanded
                              ? 'Hide replies'
                              : `View ${replyCount} ${replyCount === 1 ? 'reply' : 'replies'}`}
                          </span>
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              )
            })
          )}
          <div ref={listEndRef} />
        </div>

        {error ? (
          <div className="ls-sheet-error" role="alert">
            {error}
          </div>
        ) : null}

        <div className="ls-comments-footer">
          {isLocal ? (
            <p className="ls-sheet-note">Publish this moment first to enable team comments.</p>
          ) : !isSignedIn ? (
            <div className="ls-comments-signin-bar">
              <span>Sign in with Google to comment and reply.</span>
              {onRequestGoogleSignIn ? (
                <button
                  type="button"
                  className="ls-primary-btn"
                  onClick={onRequestGoogleSignIn}
                >
                  Sign in with Google
                </button>
              ) : null}
            </div>
          ) : (
            <>
              {replyTarget ? (
                <div className="ls-comment-replying-bar" role="status">
                  <CornerDownRight size={13} aria-hidden="true" />
                  <span>
                    Replying to <strong>{replyTarget.replyToAuthorName}</strong>
                  </span>
                  <button
                    type="button"
                    className="ls-comment-replying-cancel"
                    onClick={() => setReplyTarget(null)}
                    aria-label="Cancel reply"
                  >
                    <X size={14} aria-hidden="true" />
                  </button>
                </div>
              ) : !draft.trim() ? (
                <div className="ls-comment-suggestions" aria-label="Quick comments">
                  {QUICK_COMMENT_SUGGESTIONS.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      className="ls-comment-suggestion-btn"
                      onClick={() => {
                        setDraft(chip)
                        inputRef.current?.focus()
                      }}
                    >
                      {chip}
                    </button>
                  ))}
                </div>
              ) : null}
              <form className="ls-comment-form" onSubmit={(e) => void handleSubmit(e)}>
                <input
                  ref={inputRef}
                  type="text"
                  className="ls-comment-input"
                  aria-label={
                    replyTarget ? `Reply to ${replyTarget.replyToAuthorName}` : 'Write a comment'
                  }
                  placeholder={
                    replyTarget
                      ? `Reply to ${replyTarget.replyToAuthorName}…`
                      : `Comment as ${authorDisplayName}…`
                  }
                  value={draft}
                  maxLength={STORY_LIMITS.commentMaxLength}
                  onChange={(e) => setDraft(e.target.value)}
                />
                <button
                  type="submit"
                  className="ls-comment-send"
                  disabled={!draft.trim() || submitting}
                  aria-label={replyTarget ? 'Send reply' : 'Send comment'}
                >
                  {submitting ? (
                    <Loader2 size={17} className="spin" aria-hidden="true" />
                  ) : (
                    <Send size={17} aria-hidden="true" />
                  )}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
