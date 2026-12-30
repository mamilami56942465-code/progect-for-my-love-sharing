import { useEffect, useRef, useState } from 'react'
import {
  Archive,
  ChevronLeft,
  ChevronRight,
  Eye,
  Heart,
  Loader2,
  MessageCircle,
  Music2,
  Pause,
  Play,
  Send,
  Trash2,
  X,
} from 'lucide-react'
import {
  archiveStoryByOwner,
  deleteStoryByOwnerOrLeader,
  loadStoryAudience,
  reactToStory,
  recordStoryView,
  sendStoryReply,
} from '../storiesRepository'
import { formatRelativeMomentTime } from '../ranking'
import {
  STORY_EMOJIS,
  STORY_LIMITS,
  type StoryEmoji,
  type StoryGroup,
  type StoryReactionRecord,
  type StoryRecord,
  type StoryReplyRecord,
  type StoryViewRecord,
} from '../types'

interface LiveStoryViewerModalProps {
  groups: StoryGroup[]
  initialGroupIndex: number
  currentUid?: string | null
  currentDisplayName: string
  isLeader: boolean
  isSignedIn: boolean
  onClose: () => void
  onMarkSeen: (storyId: string) => void
  onOpenAudioPage: (trackId: string) => void
  onStoryChanged: () => void
  onToggleTrack?: (trackId: string, startSec?: number | null, durationSec?: number | null) => void
  activeTrackId?: string | null
  isMusicPlaying?: boolean
  onRequestGoogleSignIn?: () => void
}

const SLIDE_MS = STORY_LIMITS.defaultDurationMs

export function LiveStoryViewerModal({
  groups,
  initialGroupIndex,
  currentUid,
  currentDisplayName,
  isLeader,
  isSignedIn,
  onClose,
  onMarkSeen,
  onOpenAudioPage,
  onStoryChanged,
  onToggleTrack,
  activeTrackId = null,
  isMusicPlaying = false,
  onRequestGoogleSignIn,
}: LiveStoryViewerModalProps) {
  const [groupIdx, setGroupIdx] = useState(() =>
    Math.max(0, Math.min(initialGroupIndex, Math.max(0, groups.length - 1))),
  )
  const [storyIdx, setStoryIdx] = useState(0)
  const [paused, setPaused] = useState(false)
  const [holdPaused, setHoldPaused] = useState(false)
  const [progress, setProgress] = useState(0)

  const [replyText, setReplyText] = useState('')
  const [sendingReply, setSendingReply] = useState(false)
  const [replySentNote, setReplySentNote] = useState<string | null>(null)
  const [selectedEmoji, setSelectedEmoji] = useState<StoryEmoji | null>(null)
  const [showAudience, setShowAudience] = useState(false)
  const [audienceLoadedKey, setAudienceLoadedKey] = useState<string | null>(null)
  const [views, setViews] = useState<StoryViewRecord[]>([])
  const [reactions, setReactions] = useState<StoryReactionRecord[]>([])
  const [replies, setReplies] = useState<StoryReplyRecord[]>([])
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [busyAction, setBusyAction] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)

  const elapsedRef = useRef(0)
  const lastTickRef = useRef<number | null>(null)
  const touchStartXRef = useRef<number | null>(null)
  const holdTimerRef = useRef<number | null>(null)
  const viewedSetRef = useRef<Set<string>>(new Set())

  const currentGroup = groups[groupIdx] ?? groups[0]
  const currentStory: StoryRecord | undefined =
    currentGroup?.stories[storyIdx] ?? currentGroup?.stories[0]
  const currentStoryId = currentStory?.id ?? null

  const [prevStoryId, setPrevStoryId] = useState<string | null>(currentStoryId)
  if (currentStoryId !== prevStoryId) {
    setPrevStoryId(currentStoryId)
    setProgress(0)
    setReplySentNote(null)
    setSelectedEmoji(null)
    setActionError(null)
    setConfirmDelete(false)
  }

  const isOwner = Boolean(currentUid && currentStory && currentStory.authorUid === currentUid)
  const canManage = isOwner || isLeader
  const isEffectivelyPaused = paused || holdPaused || showAudience || confirmDelete

  const audienceTargetKey = showAudience && currentStoryId && canManage ? currentStoryId : null
  const audienceLoading = Boolean(audienceTargetKey && audienceLoadedKey !== audienceTargetKey)

  const goNextStory = () => {
    if (!currentGroup) return onClose()
    if (storyIdx < currentGroup.stories.length - 1) {
      setStoryIdx((i) => i + 1)
    } else if (groupIdx < groups.length - 1) {
      setGroupIdx((g) => g + 1)
      setStoryIdx(0)
    } else {
      onClose()
    }
  }

  const goPrevStory = () => {
    if (storyIdx > 0) {
      setStoryIdx((i) => i - 1)
    } else if (groupIdx > 0) {
      const prevGroup = groups[groupIdx - 1]
      setGroupIdx((g) => g - 1)
      setStoryIdx(Math.max(0, prevGroup.stories.length - 1))
    }
  }

  // Reset timers & mark seen on story change
  useEffect(() => {
    if (!currentStoryId) return
    elapsedRef.current = 0
    lastTickRef.current = null
    onMarkSeen(currentStoryId)

    if (isSignedIn && currentUid && !isOwner && !viewedSetRef.current.has(currentStoryId)) {
      viewedSetRef.current.add(currentStoryId)
      void recordStoryView(currentStoryId, currentDisplayName)
    }
  }, [currentStoryId]) // eslint-disable-line react-hooks/exhaustive-deps

  const goNextStoryRef = useRef(goNextStory)
  const goPrevStoryRef = useRef(goPrevStory)
  const onCloseRef = useRef(onClose)
  useEffect(() => {
    goNextStoryRef.current = goNextStory
    goPrevStoryRef.current = goPrevStory
    onCloseRef.current = onClose
  })

  // Smooth RAF progress timer that pauses accurately on hold, pause button, or open drawer
  useEffect(() => {
    if (!currentStory?.id || isEffectivelyPaused) {
      lastTickRef.current = null
      return
    }
    let rafId = 0
    const tick = (now: number) => {
      if (lastTickRef.current === null) {
        lastTickRef.current = now
      }
      const delta = now - lastTickRef.current
      lastTickRef.current = now
      elapsedRef.current += delta
      const next = Math.min(1, elapsedRef.current / SLIDE_MS)
      setProgress(next)
      if (next >= 1) {
        goNextStoryRef.current()
        return
      }
      rafId = window.requestAnimationFrame(tick)
    }
    rafId = window.requestAnimationFrame(tick)
    return () => window.cancelAnimationFrame(rafId)
  }, [currentStory?.id, isEffectivelyPaused])

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA') return
      if (e.key === 'Escape') onCloseRef.current()
      if (e.key === ' ') {
        e.preventDefault()
        setPaused((p) => !p)
      }
      if (e.key === 'ArrowRight') goNextStoryRef.current()
      if (e.key === 'ArrowLeft') goPrevStoryRef.current()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // Load audience list when drawer opens
  useEffect(() => {
    if (!audienceTargetKey) return
    let active = true
    void loadStoryAudience(audienceTargetKey)
      .then((res) => {
        if (!active) return
        setViews(res.views)
        setReactions(res.reactions)
        setReplies(res.replies)
        setAudienceLoadedKey(audienceTargetKey)
      })
      .catch(() => {
        if (active) setAudienceLoadedKey(audienceTargetKey)
      })
    return () => {
      active = false
    }
  }, [audienceTargetKey])

  if (!currentGroup || !currentStory) return null

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartXRef.current = e.touches[0]?.clientX ?? null
    holdTimerRef.current = window.setTimeout(() => {
      setHoldPaused(true)
    }, 200)
  }

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current)
      holdTimerRef.current = null
    }
    setHoldPaused(false)
    const startX = touchStartXRef.current
    touchStartXRef.current = null
    const endX = e.changedTouches[0]?.clientX
    if (startX === null || endX === undefined) return
    const dx = endX - startX
    if (Math.abs(dx) > 60) {
      if (dx < 0 && groupIdx < groups.length - 1) {
        setGroupIdx((g) => g + 1)
        setStoryIdx(0)
      } else if (dx > 0 && groupIdx > 0) {
        setGroupIdx((g) => g - 1)
        setStoryIdx(0)
      }
    }
  }

  const handleReact = async (emoji: StoryEmoji) => {
    if (!isSignedIn) {
      onRequestGoogleSignIn?.()
      return
    }
    const hadPrev = selectedEmoji !== null
    setSelectedEmoji(emoji)
    setReplySentNote(`Sent ${emoji}`)
    await reactToStory(currentStory.id, emoji, currentDisplayName, hadPrev)
    window.setTimeout(() => setReplySentNote(null), 1600)
  }

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!replyText.trim() || sendingReply) return
    if (!isSignedIn) {
      onRequestGoogleSignIn?.()
      return
    }
    setSendingReply(true)
    setActionError(null)
    try {
      await sendStoryReply(currentStory.id, replyText, currentDisplayName)
      setReplyText('')
      setReplySentNote('Reply sent!')
      window.setTimeout(() => setReplySentNote(null), 1800)
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not send reply.')
    } finally {
      setSendingReply(false)
    }
  }

  const handleArchive = async () => {
    setBusyAction(true)
    try {
      await archiveStoryByOwner(currentStory.id, 'archived')
      onStoryChanged()
      onClose()
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not archive story.')
    } finally {
      setBusyAction(false)
    }
  }

  const handleDelete = async () => {
    setBusyAction(true)
    try {
      await deleteStoryByOwnerOrLeader(currentStory.id)
      onStoryChanged()
      onClose()
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not delete story.')
    } finally {
      setBusyAction(false)
    }
  }

  return (
    <div
      className="mm-story-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={`Story by ${currentGroup.authorDisplayName}`}
    >
      <div
        className="mm-story-stage ls-live-story-stage"
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        onMouseDown={() => setHoldPaused(true)}
        onMouseUp={() => setHoldPaused(false)}
        onMouseLeave={() => setHoldPaused(false)}
      >
        <img
          src={currentStory.mediaUrl}
          alt={currentStory.textOverlay || currentStory.caption || 'Story'}
          className="mm-story-media"
        />
        <div className="mm-scrim-top" aria-hidden="true" />
        <div className="mm-scrim-bottom" aria-hidden="true" />

        {/* Segmented Progress Bars */}
        <div className="mm-story-bars" aria-hidden="true">
          {currentGroup.stories.map((st, idx) => (
            <div key={st.id} className="mm-story-bar-track">
              <div
                className="ls-story-bar-live-fill"
                style={{
                  width:
                    idx < storyIdx ? '100%' : idx === storyIdx ? `${Math.round(progress * 100)}%` : '0%',
                }}
              />
            </div>
          ))}
        </div>

        {/* Header */}
        <header className="mm-story-header" onMouseDown={(e) => e.stopPropagation()}>
          <div className="mm-story-meta">
            <strong>{currentStory.authorDisplayName}</strong>
            <span>
              {currentStory.familyLabel} · {formatRelativeMomentTime(currentStory.createdAtMs)}
            </span>
          </div>
          <div className="mm-story-actions">
            <button
              type="button"
              className="mm-icon-btn-glass"
              onClick={() => setPaused((p) => !p)}
              aria-label={paused ? 'Play story' : 'Pause story'}
            >
              {paused ? <Play size={16} /> : <Pause size={16} />}
            </button>
            {canManage && (
              <>
                <button
                  type="button"
                  className="mm-icon-btn-glass"
                  disabled={busyAction}
                  onClick={() => void handleArchive()}
                  title="Archive story"
                  aria-label="Archive story"
                >
                  <Archive size={16} />
                </button>
                <button
                  type="button"
                  className="mm-icon-btn-glass"
                  disabled={busyAction}
                  onClick={() => setConfirmDelete(true)}
                  title="Delete story"
                  aria-label="Delete story"
                >
                  <Trash2 size={16} />
                </button>
              </>
            )}
            <button
              type="button"
              className="mm-icon-btn-glass"
              onClick={onClose}
              aria-label="Close story"
            >
              <X size={18} />
            </button>
          </div>
        </header>

        {/* Audio Pill */}
        {currentStory.bgTrackId && currentStory.bgTrackTitle && (
          <div
            className="ls-live-story-audio-row"
            onMouseDown={(e) => e.stopPropagation()}
          >
            {onToggleTrack && (
              <button
                type="button"
                className="ls-live-audio-play"
                onClick={() =>
                  onToggleTrack(
                    currentStory.bgTrackId!,
                    currentStory.bgTrackStartSec,
                    currentStory.bgTrackDurationSec,
                  )
                }
                aria-label="Toggle story music"
              >
                {activeTrackId === currentStory.bgTrackId && isMusicPlaying ? (
                  <Pause size={13} />
                ) : (
                  <Music2 size={13} />
                )}
              </button>
            )}
            <button
              type="button"
              className="ls-live-audio-link"
              onClick={() => {
                onClose()
                onOpenAudioPage(currentStory.bgTrackId!)
              }}
            >
              <strong>{currentStory.bgTrackTitle}</strong>
              {currentStory.bgTrackArtist ? <span> · {currentStory.bgTrackArtist}</span> : null}
            </button>
          </div>
        )}

        {/* Text Overlay */}
        {currentStory.textOverlay && (
          <div
            className={`ls-story-overlay-text pos-${currentStory.textPosition ?? 'center'}`}
            style={{ color: currentStory.textColor || '#ffffff' }}
          >
            {currentStory.textOverlay}
          </div>
        )}

        {/* Tap zones */}
        <button
          type="button"
          className="mm-story-tap-zone mm-story-tap-left"
          onClick={goPrevStory}
          aria-label="Previous story"
        >
          <ChevronLeft size={24} className="mm-story-arrow" />
        </button>
        <button
          type="button"
          className="mm-story-tap-zone mm-story-tap-right"
          onClick={goNextStory}
          aria-label="Next story"
        >
          <ChevronRight size={24} className="mm-story-arrow" />
        </button>

        {/* Confirm Delete Overlay */}
        {confirmDelete && (
          <div className="ls-story-confirm-box" onMouseDown={(e) => e.stopPropagation()}>
            <p>Delete this Story permanently?</p>
            <div className="ls-story-confirm-btns">
              <button
                type="button"
                className="ls-secondary-btn"
                onClick={() => setConfirmDelete(false)}
                disabled={busyAction}
              >
                Cancel
              </button>
              <button
                type="button"
                className="mm-btn-danger"
                onClick={() => void handleDelete()}
                disabled={busyAction}
              >
                {busyAction ? 'Deleting…' : 'Delete'}
              </button>
            </div>
          </div>
        )}

        {/* Footer */}
        <footer className="ls-live-story-footer" onMouseDown={(e) => e.stopPropagation()}>
          {currentStory.caption && (
            <p className="ls-live-story-caption">{currentStory.caption}</p>
          )}
          {replySentNote && <div className="ls-story-toast" role="status" aria-live="polite">{replySentNote}</div>}
          {actionError && <div className="ls-story-error-pill" role="alert">{actionError}</div>}

          {canManage ? (
            <button
              type="button"
              className="ls-audience-trigger"
              onClick={() => setShowAudience((v) => !v)}
            >
              <Eye size={16} />
              <span>{currentStory.viewCount} views</span>
              <span>·</span>
              <Heart size={14} />
              <span>{currentStory.reactionCount}</span>
              <span>·</span>
              <MessageCircle size={14} />
              <span>{currentStory.replyCount}</span>
            </button>
          ) : (
            <div className="ls-story-interact-area">
              <div className="ls-emoji-bar" role="group" aria-label="Quick reactions">
                {STORY_EMOJIS.map((em) => (
                  <button
                    key={em}
                    type="button"
                    className={`ls-emoji-btn ${selectedEmoji === em ? 'is-active' : ''}`}
                    onClick={() => void handleReact(em)}
                  >
                    {em}
                  </button>
                ))}
              </div>
              <form className="ls-story-reply-form" onSubmit={(e) => void handleSendReply(e)}>
                <input
                  type="text"
                  className="ls-story-reply-input"
                  placeholder="Send a reply…"
                  value={replyText}
                  maxLength={STORY_LIMITS.replyMaxLength}
                  onFocus={() => setPaused(true)}
                  onBlur={() => setPaused(false)}
                  onChange={(e) => setReplyText(e.target.value)}
                />
                <button
                  type="submit"
                  className="ls-story-reply-send"
                  disabled={!replyText.trim() || sendingReply}
                  aria-label="Send reply"
                >
                  {sendingReply ? <Loader2 size={16} className="spin" /> : <Send size={16} />}
                </button>
              </form>
            </div>
          )}
        </footer>

        {/* Audience & Replies Drawer (Creator / Leader Only) */}
        {showAudience && canManage && (
          <div className="ls-audience-drawer" onMouseDown={(e) => e.stopPropagation()}>
            <div className="ls-audience-drawer-head">
              <strong>Story Activity</strong>
              <button
                type="button"
                className="ls-icon-close"
                onClick={() => setShowAudience(false)}
                aria-label="Close activity"
              >
                <X size={18} />
              </button>
            </div>
            {audienceLoading ? (
              <div className="ls-sheet-empty">
                <Loader2 size={18} className="spin" />
                <span>Loading viewers & replies…</span>
              </div>
            ) : (
              <div className="ls-audience-sections">
                <div>
                  <h4>Replies ({replies.length})</h4>
                  {replies.length === 0 ? (
                    <p className="ls-muted-sm">No replies yet.</p>
                  ) : (
                    replies.map((r) => (
                      <div key={r.id} className="ls-audience-item">
                        <strong>{r.authorName}</strong>
                        <span>{r.text}</span>
                      </div>
                    ))
                  )}
                </div>
                <div>
                  <h4>Reactions ({reactions.length})</h4>
                  {reactions.length === 0 ? (
                    <p className="ls-muted-sm">No reactions yet.</p>
                  ) : (
                    reactions.map((rx) => (
                      <div key={rx.viewerUid} className="ls-audience-row">
                        <span>{rx.viewerName}</span>
                        <span>{rx.emoji}</span>
                      </div>
                    ))
                  )}
                </div>
                <div>
                  <h4>Viewers ({views.length})</h4>
                  {views.length === 0 ? (
                    <p className="ls-muted-sm">No views recorded yet.</p>
                  ) : (
                    views.map((v) => (
                      <div key={v.viewerUid} className="ls-audience-row">
                        <span>{v.viewerName}</span>
                        <span className="ls-muted-sm">{formatRelativeMomentTime(v.viewedAtMs)}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
