import { useEffect, useRef, useState } from 'react'
import { Loader2, MessageCircle, Send, Trash2, X } from 'lucide-react'
import { extractUserFacingError } from '../../firebase/errorHandler'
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
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const listEndRef = useRef<HTMLDivElement | null>(null)

  const targetMomentId = open && moment ? moment.id : null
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
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

  if (!open || !moment) return null

  const isLocal = moment.id.startsWith('local-') || moment.id.startsWith('showcase-')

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
      })
      setComments((prev) => [...prev, created])
      setDraft('')
      onCommentCountChange?.(moment.id, 1)
      window.setTimeout(() => listEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 60)
    } catch (err) {
      setError(extractUserFacingError(err))
    } finally {
      setSubmitting(false)
    }
  }

  const handleDelete = async (comment: MomentCommentRecord) => {
    try {
      const deleted = await deleteMomentComment({ momentId: moment.id, commentId: comment.id })
      setComments((prev) => prev.filter((c) => c.id !== comment.id))
      if (deleted) {
        onCommentCountChange?.(moment.id, -1)
      }
    } catch (err) {
      setError(extractUserFacingError(err))
    }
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
            <MessageCircle size={18} />
            <h3>Comments</h3>
            <span className="ls-sheet-count">{comments.length}</span>
          </div>
          <button
            type="button"
            className="ls-icon-close"
            onClick={onClose}
            aria-label="Close comments"
          >
            <X size={20} />
          </button>
        </div>

        <div className="ls-comments-list">
          {moment.caption && (
            <div className="ls-comment-row ls-comment-caption">
              <div className="ls-comment-avatar">{getInitial(moment.authorDisplayName)}</div>
              <div className="ls-comment-body">
                <p>
                  <strong>{moment.authorDisplayName}</strong> {moment.caption}
                </p>
                <span className="ls-comment-meta">{formatRelativeMomentTime(moment.createdAtMs)}</span>
              </div>
            </div>
          )}

          {loading ? (
            <div className="ls-sheet-empty">
              <Loader2 size={20} className="spin" />
              <span>Loading comments…</span>
            </div>
          ) : comments.length === 0 ? (
            <div className="ls-sheet-empty">
              <MessageCircle size={28} />
              <strong>No comments yet</strong>
              <span>Start the encouragement below.</span>
            </div>
          ) : (
            comments.map((comment) => {
              const canDelete = isLeader || (Boolean(currentUid) && comment.authorUid === currentUid)
              return (
                <div key={comment.id} className="ls-comment-row">
                  <div className="ls-comment-avatar">{getInitial(comment.authorDisplayName)}</div>
                  <div className="ls-comment-body">
                    <p>
                      <strong>{comment.authorDisplayName}</strong> {comment.text}
                    </p>
                    <div className="ls-comment-meta-row">
                      <span className="ls-comment-meta">
                        {formatRelativeMomentTime(comment.createdAtMs)}
                        {comment.familyLabel ? ` · ${comment.familyLabel}` : ''}
                      </span>
                      {canDelete && (
                        <button
                          type="button"
                          className="ls-comment-delete"
                          onClick={() => void handleDelete(comment)}
                          aria-label="Delete comment"
                        >
                          <Trash2 size={13} />
                          <span>Delete</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )
            })
          )}
          <div ref={listEndRef} />
        </div>

        {error && (
          <div className="ls-sheet-error" role="alert">
            {error}
          </div>
        )}

        <div className="ls-comments-footer">
          {isLocal ? (
            <p className="ls-sheet-note">Publish this moment first to enable team comments.</p>
          ) : !isSignedIn ? (
            <div className="ls-comments-signin-bar">
              <span>Sign in with Google to leave a comment.</span>
              {onRequestGoogleSignIn && (
                <button
                  type="button"
                  className="ls-primary-btn"
                  onClick={onRequestGoogleSignIn}
                >
                  Sign in with Google
                </button>
              )}
            </div>
          ) : (
            <form className="ls-comment-form" onSubmit={(e) => void handleSubmit(e)}>
              <input
                type="text"
                className="ls-comment-input"
                aria-label="Write a comment"
                placeholder={`Comment as ${authorDisplayName}…`}
                value={draft}
                maxLength={STORY_LIMITS.commentMaxLength}
                onChange={(e) => setDraft(e.target.value)}
              />
              <button
                type="submit"
                className="ls-comment-send"
                disabled={!draft.trim() || submitting}
                aria-label="Send comment"
              >
                {submitting ? <Loader2 size={17} className="spin" /> : <Send size={17} />}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  )
}
