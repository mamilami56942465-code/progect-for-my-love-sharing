import { useEffect, useState } from 'react'
import {
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  Heart,
  HeartHandshake,
  ImagePlus,
  MessageCircle,
  Send,
  Trash2,
  X,
} from 'lucide-react'
import { resolveCachedVideoUrl } from '../localMediaCache'
import { formatRelativeMomentTime } from '../ranking'
import { MOMENT_CATEGORY_MAP, type MomentReactionKind, type MomentRecord } from '../types'
import { buildYouTubeEmbedUrl, extractYouTubeVideoId, isYouTubeEmbedUrl } from '../videoHost'

interface PostDetailModalProps {
  moment: MomentRecord | null
  loveActive: boolean
  amenActive: boolean
  savedActive: boolean
  isLeader: boolean
  onClose: () => void
  onReaction: (moment: MomentRecord, kind: MomentReactionKind, forceOn?: boolean) => void
  onToggleBookmark: (moment: MomentRecord) => void
  onCopyLink: (moment: MomentRecord) => void
  onOpenComments: (moment: MomentRecord) => void
  onOpenInReels: (momentId: string) => void
  onLeaderReplacePhotos?: (moment: MomentRecord) => void
  onLeaderDelete?: (moment: MomentRecord) => void
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return 'LS'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
}

export function PostDetailModal({
  moment,
  loveActive,
  amenActive,
  savedActive,
  isLeader,
  onClose,
  onReaction,
  onToggleBookmark,
  onCopyLink,
  onOpenComments,
  onOpenInReels,
  onLeaderReplacePhotos,
  onLeaderDelete,
}: PostDetailModalProps) {
  const [prevMomentId, setPrevMomentId] = useState<string | null>(moment?.id ?? null)
  const [slideIdx, setSlideIdx] = useState(0)
  const [burst, setBurst] = useState(false)
  const [mediaFailed, setMediaFailed] = useState<Record<number, boolean>>({})
  const [cachedVideoSrc, setCachedVideoSrc] = useState<string | null>(null)

  const currentMomentId = moment?.id ?? null
  if (currentMomentId !== prevMomentId) {
    setPrevMomentId(currentMomentId)
    setSlideIdx(0)
    setMediaFailed({})
    setCachedVideoSrc(null)
  }

  const activeSlideUrl = moment?.mediaItems[Math.min(slideIdx, Math.max(0, (moment?.mediaItems.length ?? 1) - 1))]?.url ?? ''
  const activeSlideKind = moment?.mediaItems[Math.min(slideIdx, Math.max(0, (moment?.mediaItems.length ?? 1) - 1))]?.kind

  useEffect(() => {
    if (
      !moment ||
      activeSlideKind !== 'video' ||
      !activeSlideUrl.startsWith('https://') ||
      isYouTubeEmbedUrl(activeSlideUrl)
    ) {
      return
    }
    let cancelled = false
    void resolveCachedVideoUrl(activeSlideUrl).then((resolved) => {
      if (!cancelled && resolved !== activeSlideUrl) {
        setCachedVideoSrc(resolved)
      }
    })
    return () => {
      cancelled = true
    }
  }, [moment, activeSlideKind, activeSlideUrl])

  useEffect(() => {
    if (!moment) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      if (e.key === 'ArrowRight') {
        setSlideIdx((curr) => Math.min(moment.mediaItems.length - 1, curr + 1))
      }
      if (e.key === 'ArrowLeft') {
        setSlideIdx((curr) => Math.max(0, curr - 1))
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [moment, onClose])

  if (!moment) return null

  const slides = moment.mediaItems
  const total = slides.length
  const safeIdx = Math.min(slideIdx, Math.max(0, total - 1))
  const current = slides[safeIdx]

  const handleDoubleClick = () => {
    setBurst(true)
    onReaction(moment, 'love', true)
    window.setTimeout(() => setBurst(false), 480)
  }

  return (
    <div
      className="ig-detail-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`${moment.title} by ${moment.authorDisplayName}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <button
        type="button"
        className="ig-detail-close"
        onClick={onClose}
        aria-label="Close post detail"
      >
        <X size={22} aria-hidden="true" />
      </button>

      <div className="ig-detail-card">
        <div className="ig-detail-media" onDoubleClick={handleDoubleClick}>
          {mediaFailed[safeIdx] ? (
            <div className="ig-media-fallback">
              <strong>Media unavailable</strong>
              <span>Check your connection or try opening this post again.</span>
            </div>
          ) : current?.kind === 'video' ? (
            (() => {
              const ytId = extractYouTubeVideoId(current.url)
              return ytId ? (
                <iframe
                  src={buildYouTubeEmbedUrl(ytId)}
                  title={current.alt || moment.title}
                  className="ls-video-embed"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                  allowFullScreen
                  referrerPolicy="strict-origin-when-cross-origin"
                />
              ) : (
                <video
                  src={cachedVideoSrc ?? current.url}
                  controls
                  playsInline
                  autoPlay
                  className="ig-detail-img"
                  onError={() => setMediaFailed((prev) => ({ ...prev, [safeIdx]: true }))}
                />
              )
            })()
          ) : (
            <img
              src={current?.url}
              alt={current?.alt ?? moment.title}
              className="ig-detail-img"
              referrerPolicy="no-referrer"
              onError={() => setMediaFailed((prev) => ({ ...prev, [safeIdx]: true }))}
            />
          )}

          {total > 1 ? (
            <>
              <span className="ig-slide-counter ls-mono">
                {safeIdx + 1}/{total}
              </span>
              {safeIdx > 0 ? (
                <button
                  type="button"
                  className="ig-carousel-arrow is-prev"
                  onClick={() => setSlideIdx(safeIdx - 1)}
                  aria-label="Previous photo"
                >
                  <ChevronLeft size={18} aria-hidden="true" />
                </button>
              ) : null}
              {safeIdx < total - 1 ? (
                <button
                  type="button"
                  className="ig-carousel-arrow is-next"
                  onClick={() => setSlideIdx(safeIdx + 1)}
                  aria-label="Next photo"
                >
                  <ChevronRight size={18} aria-hidden="true" />
                </button>
              ) : null}
              <div className="ig-detail-dots" aria-hidden="true">
                {slides.map((_, i) => (
                  <span key={i} className={`ig-dot ${i === safeIdx ? 'is-active' : ''}`} />
                ))}
              </div>
            </>
          ) : null}

          {burst ? (
            <div className="ig-heart-burst" aria-hidden="true">
              <Heart size={82} fill="currentColor" strokeWidth={0} />
            </div>
          ) : null}
        </div>

        <div className="ig-detail-side">
          <header className="ig-detail-head">
            <div className="ig-avatar" style={{ background: '#143a2f', color: '#f4f7f5' }}>
              {getInitials(moment.authorDisplayName)}
            </div>
            <div className="ig-card-meta">
              <strong className="ig-author-name">{moment.authorDisplayName}</strong>
              <span className="ig-time">
                {moment.familyLabel} · {MOMENT_CATEGORY_MAP[moment.category].label}
              </span>
            </div>
            <button
              type="button"
              className="ig-icon-btn"
              onClick={() => {
                onClose()
                onOpenInReels(moment.id)
              }}
              aria-label="Watch in Reels"
              title="Watch in Reels"
            >
              <Clapperboard size={18} aria-hidden="true" />
            </button>
          </header>

          <div className="ig-detail-scroll">
            <h2 className="ig-post-title">{moment.title}</h2>
            <p className="ig-caption">
              <strong className="ig-caption-author">{moment.authorDisplayName}</strong>{' '}
              {moment.caption}
            </p>
            <p className="ig-footer-meta">
              {formatRelativeMomentTime(moment.createdAtMs)} · {moment.eventDate}
            </p>
          </div>

          <div className="ig-detail-bottom">
            <div className="ig-actions-row">
              <div className="ig-actions-left">
                <button
                  type="button"
                  className={`ig-action-btn ${loveActive ? 'is-love' : ''}`}
                  onClick={() => onReaction(moment, 'love')}
                  aria-label={loveActive ? 'Unlike post' : 'Like post'}
                  aria-pressed={loveActive}
                >
                  <Heart size={23} fill={loveActive ? 'currentColor' : 'none'} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="ig-action-btn"
                  onClick={() => onOpenComments(moment)}
                  aria-label="Open comments"
                >
                  <MessageCircle size={22} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className={`ig-action-btn ${amenActive ? 'is-amen' : ''}`}
                  onClick={() => onReaction(moment, 'amen')}
                  aria-label={amenActive ? 'Remove Amen' : 'Say Amen'}
                  aria-pressed={amenActive}
                >
                  <HeartHandshake size={22} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="ig-action-btn"
                  onClick={() => onCopyLink(moment)}
                  aria-label="Copy link"
                >
                  <Send size={20} aria-hidden="true" />
                </button>
              </div>
              <button
                type="button"
                className={`ig-action-btn ${savedActive ? 'is-saved' : ''}`}
                onClick={() => onToggleBookmark(moment)}
                aria-label={savedActive ? 'Remove saved post' : 'Save post'}
                aria-pressed={savedActive}
              >
                <Bookmark size={22} fill={savedActive ? 'currentColor' : 'none'} aria-hidden="true" />
              </button>
            </div>
            <p className="ig-counts-line ls-mono">
              {moment.loveCount} {moment.loveCount === 1 ? 'like' : 'likes'} · {moment.amenCount} amens
              {moment.commentCount
                ? ` · ${moment.commentCount} ${moment.commentCount === 1 ? 'comment' : 'comments'}`
                : ''}
            </p>
            {!moment.id.startsWith('local-') && !moment.id.startsWith('showcase-') ? (
              <button
                type="button"
                className="ls-detail-comment-cta"
                onClick={() => onOpenComments(moment)}
              >
                <MessageCircle size={15} aria-hidden="true" />
                <span>
                  {moment.commentCount
                    ? `View ${moment.commentCount === 1 ? '1 comment' : `all ${moment.commentCount} comments`} & reply`
                    : 'Add a comment or reply…'}
                </span>
              </button>
            ) : null}
            {isLeader && !moment.id.startsWith('local-') && !moment.isShowcase && (onLeaderReplacePhotos || onLeaderDelete) ? (
              <div className="ig-detail-leader-actions">
                {onLeaderReplacePhotos && moment.mediaType === 'photos' ? (
                  <button
                    type="button"
                    className="ig-detail-replace-btn"
                    onClick={() => {
                      onClose()
                      onLeaderReplacePhotos(moment)
                    }}
                  >
                    <ImagePlus size={14} aria-hidden="true" />
                    <span>Replace photos (Leader)</span>
                  </button>
                ) : null}
                {onLeaderDelete ? (
                  <button
                    type="button"
                    className="ig-detail-delete-btn"
                    onClick={() => {
                      onClose()
                      onLeaderDelete(moment)
                    }}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                    <span>Delete post (Leader)</span>
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  )
}
