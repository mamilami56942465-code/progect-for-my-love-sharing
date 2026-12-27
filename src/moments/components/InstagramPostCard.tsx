import { useEffect, useRef, useState } from 'react'
import {
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  EyeOff,
  Flag,
  Heart,
  HeartHandshake,
  Link2,
  MoreHorizontal,
  Music2,
  Pause,
  Play,
  Send,
  ThumbsDown,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { formatDurationLabel } from '../mediaUtils'
import { formatRelativeMomentTime } from '../ranking'
import { MOMENT_CATEGORY_MAP, type MomentReactionKind, type MomentRecord } from '../types'

interface InstagramPostCardProps {
  moment: MomentRecord
  reason: string
  amenActive: boolean
  loveActive: boolean
  savedActive: boolean
  isLeader: boolean
  highlighted?: boolean
  onReaction: (moment: MomentRecord, kind: MomentReactionKind, forceOn?: boolean) => void
  onToggleBookmark: (moment: MomentRecord) => void
  onCopyLink: (moment: MomentRecord) => void
  onOpenInReels: (momentId: string) => void
  onSelectFamily: (familyLabel: string) => void
  onShowLess: (moment: MomentRecord) => void
  onReport: (moment: MomentRecord) => void
  onLeaderHide: (moment: MomentRecord) => void
  activeTrackId?: string | null
  isMusicPlaying?: boolean
  onToggleTrack?: (trackId: string) => void
}

const AVATAR_TONES = [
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
  return AVATAR_TONES[hash % AVATAR_TONES.length]
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return 'LS'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
}

function compactCount(num: number): string {
  if (num >= 1000) return `${(num / 1000).toFixed(1).replace(/\.0$/, '')}k`
  return String(Math.max(0, num))
}

export function InstagramPostCard({
  moment,
  reason,
  amenActive,
  loveActive,
  savedActive,
  isLeader,
  highlighted = false,
  onReaction,
  onToggleBookmark,
  onCopyLink,
  onOpenInReels,
  onSelectFamily,
  onShowLess,
  onReport,
  onLeaderHide,
  activeTrackId = null,
  isMusicPlaying = false,
  onToggleTrack,
}: InstagramPostCardProps) {
  const scrollerRef = useRef<HTMLDivElement | null>(null)
  const menuRef = useRef<HTMLDivElement | null>(null)
  const lastTapRef = useRef<number>(0)
  const [slideIdx, setSlideIdx] = useState(0)
  const [burstVisible, setBurstVisible] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [captionExpanded, setCaptionExpanded] = useState(false)
  const [copiedJustNow, setCopiedJustNow] = useState(false)
  const [videoMuted, setVideoMuted] = useState(true)
  const [videoPaused, setVideoPaused] = useState(false)
  const [failedSlides, setFailedSlides] = useState<Record<number, boolean>>({})

  useEffect(() => {
    if (!menuOpen) return
    const handlePointer = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false)
      }
    }
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false)
    }
    document.addEventListener('mousedown', handlePointer)
    document.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('mousedown', handlePointer)
      document.removeEventListener('keydown', handleKey)
    }
  }, [menuOpen])

  const slides = moment.mediaItems
  const totalSlides = slides.length
  const tone = getAvatarTone(moment.familyLabel)
  const initials = getInitials(moment.authorDisplayName)
  const relativeTime = formatRelativeMomentTime(moment.createdAtMs)
  const isLongCaption = moment.caption.length > 135
  const displayCaption =
    !isLongCaption || captionExpanded ? moment.caption : `${moment.caption.slice(0, 132).trimEnd()}…`

  const goToSlide = (nextIdx: number) => {
    const bounded = Math.max(0, Math.min(totalSlides - 1, nextIdx))
    setSlideIdx(bounded)
    const el = scrollerRef.current
    if (el) {
      el.scrollTo({ left: bounded * el.clientWidth, behavior: 'smooth' })
    }
  }

  const handleScroll = () => {
    const el = scrollerRef.current
    if (!el || el.clientWidth <= 0) return
    const next = Math.max(0, Math.min(totalSlides - 1, Math.round(el.scrollLeft / el.clientWidth)))
    if (next !== slideIdx) setSlideIdx(next)
  }

  const triggerDoubleTapLove = () => {
    setBurstVisible(true)
    onReaction(moment, 'love', true)
    window.setTimeout(() => setBurstVisible(false), 520)
  }

  const handleMediaClick = (isVideo: boolean, videoEl?: HTMLVideoElement | null) => {
    const now = Date.now()
    if (now - lastTapRef.current < 280) {
      triggerDoubleTapLove()
      lastTapRef.current = 0
      return
    }
    lastTapRef.current = now
    if (isVideo && videoEl) {
      if (videoEl.paused) {
        videoEl.play().catch(() => {})
        setVideoPaused(false)
      } else {
        videoEl.pause()
        setVideoPaused(true)
      }
    }
  }

  const handleShareClick = () => {
    onCopyLink(moment)
    setCopiedJustNow(true)
    window.setTimeout(() => setCopiedJustNow(false), 1800)
  }

  return (
    <article
      id={`ig-post-${moment.id}`}
      className={`ig-card ${highlighted ? 'is-highlighted' : ''}`}
      aria-label={`${moment.title} by ${moment.authorDisplayName}`}
    >
      {/* Post Header */}
      <header className="ig-card-head">
        <button
          type="button"
          className="ig-avatar"
          style={{ background: tone.bg, color: tone.fg }}
          onClick={() => onSelectFamily(moment.familyLabel)}
          aria-label={`Filter feed to ${moment.familyLabel}`}
        >
          {initials}
        </button>

        <div className="ig-card-meta">
          <div className="ig-card-author-row">
            <span className="ig-author-name">{moment.authorDisplayName}</span>
            <span className="ig-dot-sep" aria-hidden="true">·</span>
            <span className="ig-time">{relativeTime}</span>
          </div>
          <button
            type="button"
            className="ig-family-link"
            onClick={() => onSelectFamily(moment.familyLabel)}
          >
            {moment.familyLabel} · {MOMENT_CATEGORY_MAP[moment.category].label}
          </button>
          {moment.bgTrackId && moment.bgTrackTitle && onToggleTrack ? (
            <button
              type="button"
              className={`ig-music-chip ${activeTrackId === moment.bgTrackId && isMusicPlaying ? 'is-playing' : ''}`}
              onClick={() => onToggleTrack(moment.bgTrackId!)}
              aria-label={
                activeTrackId === moment.bgTrackId && isMusicPlaying
                  ? `Pause ${moment.bgTrackTitle}`
                  : `Play ${moment.bgTrackTitle}`
              }
            >
              {activeTrackId === moment.bgTrackId && isMusicPlaying ? (
                <Pause size={12} strokeWidth={2.2} aria-hidden="true" />
              ) : (
                <Music2 size={12} strokeWidth={2.1} aria-hidden="true" />
              )}
              <span>{moment.bgTrackTitle}</span>
            </button>
          ) : null}
        </div>

        <div className="ig-menu-anchor" ref={menuRef}>
          <button
            type="button"
            className="ig-icon-btn"
            aria-label={`More options for ${moment.title}`}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((o) => !o)}
          >
            <MoreHorizontal size={20} aria-hidden="true" />
          </button>

          {menuOpen ? (
            <div className="ig-dropdown" role="menu">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false)
                  onOpenInReels(moment.id)
                }}
              >
                <Clapperboard size={15} aria-hidden="true" />
                <span>Watch in Reels</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false)
                  handleShareClick()
                }}
              >
                <Link2 size={15} aria-hidden="true" />
                <span>Copy team link</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false)
                  onShowLess(moment)
                }}
              >
                <ThumbsDown size={15} aria-hidden="true" />
                <span>Show less like this</span>
              </button>
              {!moment.isShowcase && !moment.id.startsWith('local-') ? (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false)
                    onReport(moment)
                  }}
                >
                  <Flag size={15} aria-hidden="true" />
                  <span>Report to leaders</span>
                </button>
              ) : null}
              {isLeader ? (
                <button
                  type="button"
                  role="menuitem"
                  className="is-danger"
                  onClick={() => {
                    setMenuOpen(false)
                    onLeaderHide(moment)
                  }}
                >
                  <EyeOff size={15} aria-hidden="true" />
                  <span>Hide moment</span>
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      </header>

      {/* Media Carousel */}
      <div className="ig-media-wrap">
        <div
          ref={scrollerRef}
          className="ig-carousel"
          onScroll={handleScroll}
          aria-label={totalSlides > 1 ? `Photo carousel with ${totalSlides} slides` : moment.title}
        >
          {slides.map((slide, idx) => (
            <div
              key={`${moment.id}-slide-${idx}`}
              className="ig-carousel-slide"
              onClick={(e) => {
                const videoEl =
                  slide.kind === 'video' ? e.currentTarget.querySelector('video') : null
                handleMediaClick(slide.kind === 'video', videoEl)
              }}
            >
              {slide.kind === 'video' ? (
                <>
                  <video
                    src={slide.url}
                    poster={slide.posterUrl ?? undefined}
                    playsInline
                    loop
                    muted={videoMuted}
                    autoPlay
                    className="ig-media-el"
                  />
                  {videoPaused ? (
                    <span className="ig-play-indicator" aria-hidden="true">
                      <Play size={26} fill="currentColor" />
                    </span>
                  ) : null}
                  <button
                    type="button"
                    className="ig-mute-btn"
                    onClick={(e) => {
                      e.stopPropagation()
                      setVideoMuted((m) => !m)
                    }}
                    aria-label={videoMuted ? 'Unmute video' : 'Mute video'}
                  >
                    {videoMuted ? <VolumeX size={15} /> : <Volume2 size={15} />}
                  </button>
                  {slide.durationSec ? (
                    <span className="ig-duration-label ls-mono">
                      {formatDurationLabel(slide.durationSec)}
                    </span>
                  ) : null}
                </>
              ) : failedSlides[idx] ? (
                <div className="ig-media-fallback">
                  <strong>{moment.title}</strong>
                  <span>{moment.familyLabel}</span>
                </div>
              ) : (
                <img
                  src={slide.url}
                  alt={slide.alt}
                  referrerPolicy="no-referrer"
                  loading={idx === 0 ? 'eager' : 'lazy'}
                  className="ig-media-el"
                  style={{ objectPosition: slide.focalPosition ?? 'center center' }}
                  onError={() => setFailedSlides((prev) => ({ ...prev, [idx]: true }))}
                />
              )}
            </div>
          ))}
        </div>

        {totalSlides > 1 ? (
          <>
            <span className="ig-slide-counter ls-mono" aria-live="polite">
              {slideIdx + 1}/{totalSlides}
            </span>
            {slideIdx > 0 ? (
              <button
                type="button"
                className="ig-carousel-arrow is-prev"
                aria-label="Previous photo"
                onClick={(e) => {
                  e.stopPropagation()
                  goToSlide(slideIdx - 1)
                }}
              >
                <ChevronLeft size={18} aria-hidden="true" />
              </button>
            ) : null}
            {slideIdx < totalSlides - 1 ? (
              <button
                type="button"
                className="ig-carousel-arrow is-next"
                aria-label="Next photo"
                onClick={(e) => {
                  e.stopPropagation()
                  goToSlide(slideIdx + 1)
                }}
              >
                <ChevronRight size={18} aria-hidden="true" />
              </button>
            ) : null}
          </>
        ) : null}

        {burstVisible ? (
          <div className="ig-heart-burst" aria-hidden="true">
            <Heart size={84} fill="currentColor" strokeWidth={0} />
          </div>
        ) : null}
      </div>

      {/* Action Bar */}
      <div className="ig-actions-row">
        <div className="ig-actions-left">
          <button
            type="button"
            className={`ig-action-btn ${loveActive ? 'is-love' : ''}`}
            onClick={() => onReaction(moment, 'love')}
            aria-label={loveActive ? `Remove Love on ${moment.title}` : `Love ${moment.title}`}
            aria-pressed={loveActive}
          >
            <Heart
              size={24}
              strokeWidth={1.9}
              fill={loveActive ? 'currentColor' : 'none'}
              aria-hidden="true"
            />
          </button>
          <button
            type="button"
            className={`ig-action-btn ${amenActive ? 'is-amen' : ''}`}
            onClick={() => onReaction(moment, 'amen')}
            aria-label={amenActive ? `Remove Amen on ${moment.title}` : `Say Amen to ${moment.title}`}
            aria-pressed={amenActive}
          >
            <HeartHandshake size={24} strokeWidth={1.9} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="ig-action-btn"
            onClick={handleShareClick}
            aria-label={`Copy link to ${moment.title}`}
          >
            {copiedJustNow ? (
              <Check size={22} strokeWidth={2.2} aria-hidden="true" />
            ) : (
              <Send size={21} strokeWidth={1.9} aria-hidden="true" />
            )}
          </button>
        </div>

        {totalSlides > 1 ? (
          <div className="ig-dots" aria-hidden="true">
            {slides.map((_, idx) => (
              <span key={idx} className={`ig-dot ${idx === slideIdx ? 'is-active' : ''}`} />
            ))}
          </div>
        ) : null}

        <button
          type="button"
          className={`ig-action-btn ${savedActive ? 'is-saved' : ''}`}
          onClick={() => onToggleBookmark(moment)}
          aria-label={savedActive ? `Remove bookmark for ${moment.title}` : `Bookmark ${moment.title}`}
          aria-pressed={savedActive}
        >
          <Bookmark
            size={23}
            strokeWidth={1.9}
            fill={savedActive ? 'currentColor' : 'none'}
            aria-hidden="true"
          />
        </button>
      </div>

      {/* Counts, Title & Caption */}
      <div className="ig-card-body">
        <p className="ig-counts-line">
          <span className="ls-mono">
            {compactCount(moment.loveCount)} loves · {compactCount(moment.amenCount)} amens
          </span>
          {moment.saveCount > 0 ? (
            <span className="ig-muted-stat ls-mono"> · {compactCount(moment.saveCount)} saved</span>
          ) : null}
        </p>

        <h2 className="ig-post-title">{moment.title}</h2>

        <p className="ig-caption">
          <strong className="ig-caption-author">{moment.authorDisplayName}</strong>{' '}
          {displayCaption}
          {isLongCaption && !captionExpanded ? (
            <>
              {' '}
              <button
                type="button"
                className="ig-more-inline"
                onClick={() => setCaptionExpanded(true)}
              >
                more
              </button>
            </>
          ) : null}
        </p>

        <p className="ig-footer-meta">
          <span>{reason}</span>
          <span aria-hidden="true">·</span>
          <span>{moment.eventDate}</span>
        </p>
      </div>
    </article>
  )
}
