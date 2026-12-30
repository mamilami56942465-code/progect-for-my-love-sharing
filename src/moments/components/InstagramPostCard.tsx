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
  ImagePlus,
  Link2,
  MessageCircle,
  MoreHorizontal,
  Music2,
  Play,
  Send,
  ThumbsDown,
  Trash2,
  UploadCloud,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { resolveCachedVideoUrl, warmVideoIntoDeviceCache } from '../localMediaCache'
import { formatDurationLabel } from '../mediaUtils'
import { formatRelativeMomentTime } from '../ranking'
import { MOMENT_CATEGORY_MAP, type MomentReactionKind, type MomentRecord } from '../types'
import { buildYouTubeEmbedUrl, extractYouTubeVideoId, isYouTubeEmbedUrl } from '../videoHost'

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
  onLeaderReplacePhotos?: (moment: MomentRecord) => void
  onLeaderDelete?: (moment: MomentRecord) => void
  activeTrackId?: string | null
  isMusicPlaying?: boolean
  onToggleTrack?: (trackId: string, startSec?: number | null, durationSec?: number | null) => void
  onOpenComments?: (moment: MomentRecord) => void
  onOpenAudioPage?: (trackId: string) => void
  onOpenAuthorProfile?: (authorName: string, familyLabel: string) => void
  onPublishLocalDraft?: (moment: MomentRecord) => void
  onDeleteLocalDraft?: (momentId: string) => void
  uploadingDraft?: boolean
}

export function InstagramPostSkeleton() {
  return (
    <article className="ig-card ig-skeleton-card" aria-hidden="true">
      <div className="ig-card-head">
        <span className="ig-skel ig-skel-avatar" />
        <div className="ig-skel-meta">
          <span className="ig-skel ig-skel-line is-short" />
          <span className="ig-skel ig-skel-line is-tiny" />
        </div>
      </div>
      <div className="ig-skel ig-skel-media" />
      <div className="ig-card-body">
        <div className="ig-skel-actions">
          <span className="ig-skel ig-skel-dot" />
          <span className="ig-skel ig-skel-dot" />
          <span className="ig-skel ig-skel-dot" />
        </div>
        <span className="ig-skel ig-skel-line is-med" />
        <span className="ig-skel ig-skel-line is-full" />
      </div>
    </article>
  )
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
  onLeaderReplacePhotos,
  onLeaderDelete,
  activeTrackId = null,
  isMusicPlaying = false,
  onToggleTrack,
  onOpenComments,
  onOpenAudioPage,
  onOpenAuthorProfile,
  onPublishLocalDraft,
  onDeleteLocalDraft,
  uploadingDraft = false,
}: InstagramPostCardProps) {
  const isLocalOnly = moment.id.startsWith('local-')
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
  const [failedVideos, setFailedVideos] = useState<Record<number, boolean>>({})
  const [cachedVideoSrcs, setCachedVideoSrcs] = useState<Record<string, string>>({})

  const isThisTrackPlaying = Boolean(
    moment.bgTrackId && activeTrackId === moment.bgTrackId && isMusicPlaying,
  )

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

  // Check device Cache API for video clips so repeat watches use 0 bytes of Firebase bandwidth
  useEffect(() => {
    const videoUrls = moment.mediaItems
      .filter((s) => s.kind === 'video' && s.url.startsWith('https://') && !isYouTubeEmbedUrl(s.url))
      .map((s) => s.url)
    if (videoUrls.length === 0) return
    let cancelled = false
    videoUrls.forEach((rawUrl) => {
      void resolveCachedVideoUrl(rawUrl).then((resolved) => {
        if (!cancelled && resolved !== rawUrl) {
          setCachedVideoSrcs((prev) => ({ ...prev, [rawUrl]: resolved }))
        }
      })
    })
    return () => {
      cancelled = true
    }
  }, [moment.mediaItems])

  const slides = moment.mediaItems
  const totalSlides = slides.length

  // Gentle auto-advance on multi-photo posts while their classical song is actively playing
  useEffect(() => {
    if (!isThisTrackPlaying || totalSlides <= 1) return
    const activeSlide = slides[slideIdx]
    if (!activeSlide || activeSlide.kind === 'video') return
    const timer = window.setTimeout(() => {
      const next = (slideIdx + 1) % totalSlides
      setSlideIdx(next)
      const el = scrollerRef.current
      if (el) {
        el.scrollTo({ left: next * el.clientWidth, behavior: 'smooth' })
      }
    }, 4500)
    return () => window.clearTimeout(timer)
  }, [isThisTrackPlaying, slideIdx, totalSlides, slides])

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
          onClick={() =>
            onOpenAuthorProfile
              ? onOpenAuthorProfile(moment.authorDisplayName, moment.familyLabel)
              : onSelectFamily(moment.familyLabel)
          }
          aria-label={`View ${moment.authorDisplayName}'s profile`}
        >
          {initials}
        </button>

        <div className="ig-card-meta">
          <div className="ig-card-author-row">
            <button
              type="button"
              className="ig-author-name ig-author-btn"
              onClick={() =>
                onOpenAuthorProfile
                  ? onOpenAuthorProfile(moment.authorDisplayName, moment.familyLabel)
                  : onSelectFamily(moment.familyLabel)
              }
            >
              {moment.authorDisplayName}
            </button>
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
              {isLeader && !isLocalOnly && !moment.isShowcase ? (
                <>
                  {onLeaderReplacePhotos && moment.mediaType === 'photos' ? (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false)
                        onLeaderReplacePhotos(moment)
                      }}
                    >
                      <ImagePlus size={15} aria-hidden="true" />
                      <span>Replace photos</span>
                    </button>
                  ) : null}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false)
                      onLeaderHide(moment)
                    }}
                  >
                    <EyeOff size={15} aria-hidden="true" />
                    <span>Hide moment</span>
                  </button>
                  {onLeaderDelete ? (
                    <button
                      type="button"
                      role="menuitem"
                      className="is-danger"
                      onClick={() => {
                        setMenuOpen(false)
                        onLeaderDelete(moment)
                      }}
                    >
                      <Trash2 size={15} aria-hidden="true" />
                      <span>Delete post</span>
                    </button>
                  ) : null}
                </>
              ) : null}
              {isLocalOnly && onDeleteLocalDraft ? (
                <button
                  type="button"
                  role="menuitem"
                  className="is-danger"
                  onClick={() => {
                    setMenuOpen(false)
                    onDeleteLocalDraft(moment.id)
                  }}
                >
                  <Trash2 size={15} aria-hidden="true" />
                  <span>Remove device draft</span>
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      </header>

      {isLocalOnly ? (
        <div className="ig-local-banner" role="status">
          <div className="ig-local-banner-copy">
            <strong>Only on this device</strong>
            <span>Not visible to other members yet</span>
          </div>
          {onPublishLocalDraft && moment.mediaType === 'photos' ? (
            <button
              type="button"
              className="ig-local-upload-btn"
              disabled={uploadingDraft}
              onClick={() => onPublishLocalDraft(moment)}
            >
              <UploadCloud size={14} aria-hidden="true" />
              <span>{uploadingDraft ? 'Uploading…' : 'Publish to Team'}</span>
            </button>
          ) : null}
        </div>
      ) : null}

      {/* Media Carousel */}
      <div className="ig-media-wrap">
        <div
          ref={scrollerRef}
          className="ig-carousel"
          onScroll={handleScroll}
          aria-label={totalSlides > 1 ? `Photo carousel with ${totalSlides} slides` : moment.title}
        >
          {slides.map((slide, idx) => {
            const ytId = slide.kind === 'video' ? extractYouTubeVideoId(slide.url) : null
            return (
            <div
              key={`${moment.id}-slide-${idx}`}
              className="ig-carousel-slide"
              onClick={(e) => {
                if (ytId) return
                const videoEl =
                  slide.kind === 'video' ? e.currentTarget.querySelector('video') : null
                handleMediaClick(slide.kind === 'video', videoEl)
              }}
            >
              {slide.kind === 'video' ? (
                ytId ? (
                  <iframe
                    src={buildYouTubeEmbedUrl(ytId)}
                    title={slide.alt || moment.title}
                    className="ls-video-embed"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                    allowFullScreen
                    referrerPolicy="strict-origin-when-cross-origin"
                  />
                ) : failedVideos[idx] ? (
                  <div className="ig-media-fallback">
                    <strong>Video unavailable</strong>
                    <span>Check your connection or try again later.</span>
                  </div>
                ) : (
                  <>
                    <video
                      src={cachedVideoSrcs[slide.url] ?? slide.url}
                      poster={slide.posterUrl ?? undefined}
                      playsInline
                      loop
                      muted={videoMuted}
                      autoPlay
                      className="ig-media-el"
                      onError={() => setFailedVideos((prev) => ({ ...prev, [idx]: true }))}
                      onPlay={() => {
                        if (slide.url.startsWith('https://')) {
                          void warmVideoIntoDeviceCache(slide.url)
                        }
                      }}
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
                )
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
                  className={`ig-media-el ${isThisTrackPlaying && idx === slideIdx ? 'is-breathing' : ''}`}
                  style={{ objectPosition: slide.focalPosition ?? 'center center' }}
                  onError={() => setFailedSlides((prev) => ({ ...prev, [idx]: true }))}
                />
              )}
            </div>
            )
          })}
        </div>

        {/* Auto-advancing Story-style progress bars while background music is playing */}
        {isThisTrackPlaying && totalSlides > 1 ? (
          <div className="ig-photo-reel-bars" aria-hidden="true">
            {slides.map((_, idx) => (
              <span key={idx} className="ig-photo-reel-bar-track">
                <span
                  className={`ig-photo-reel-bar-fill ${
                    idx < slideIdx ? 'is-done' : idx === slideIdx ? 'is-running' : ''
                  }`}
                />
              </span>
            ))}
          </div>
        ) : null}

        {/* Subtle bottom contrast scrim when music overlay is shown */}
        {moment.bgTrackId && moment.bgTrackTitle && onToggleTrack ? (
          <div className="ig-media-scrim-bottom" aria-hidden="true" />
        ) : null}

        {/* Instagram-style Floating Audio Overlay Pill (bottom-left) */}
        {moment.bgTrackId && moment.bgTrackTitle && onToggleTrack ? (
          <div
            className={`ig-audio-overlay-pill ${isThisTrackPlaying ? 'is-playing' : ''}`}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              className="ls-pill-play-trigger"
              onClick={() =>
                onToggleTrack(
                  moment.bgTrackId!,
                  moment.bgTrackStartSec,
                  moment.bgTrackDurationSec,
                )
              }
              aria-label={
                isThisTrackPlaying
                  ? `Pause ${moment.bgTrackTitle}`
                  : `Play ${moment.bgTrackTitle}`
              }
            >
              {isThisTrackPlaying ? (
                <span className="ig-eq-bars" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </span>
              ) : (
                <Music2 size={13} strokeWidth={2.2} aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              className="ls-pill-title-trigger"
              onClick={() =>
                onOpenAudioPage
                  ? onOpenAudioPage(moment.bgTrackId!)
                  : onToggleTrack(
                      moment.bgTrackId!,
                      moment.bgTrackStartSec,
                      moment.bgTrackDurationSec,
                    )
              }
            >
              <span>
                {moment.bgTrackTitle}
                {moment.bgTrackArtist ? ` · ${moment.bgTrackArtist}` : ''}
              </span>
            </button>
          </div>
        ) : null}

        {/* Instagram-style circular Sound Toggle (bottom-right) for photo posts with music */}
        {moment.bgTrackId && moment.bgTrackTitle && onToggleTrack && slides[slideIdx]?.kind !== 'video' ? (
          <button
            type="button"
            className={`ig-mute-btn ${isThisTrackPlaying ? 'is-playing' : ''}`}
            onClick={(e) => {
              e.stopPropagation()
              onToggleTrack(
                moment.bgTrackId!,
                moment.bgTrackStartSec,
                moment.bgTrackDurationSec,
              )
            }}
            aria-label={
              isThisTrackPlaying
                ? `Mute ${moment.bgTrackTitle}`
                : `Play sound: ${moment.bgTrackTitle}`
            }
          >
            {isThisTrackPlaying ? (
              <Volume2 size={15} aria-hidden="true" />
            ) : (
              <VolumeX size={15} aria-hidden="true" />
            )}
          </button>
        ) : null}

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
            className="ig-action-btn"
            onClick={() => onOpenComments?.(moment)}
            aria-label={
              (moment.commentCount ?? 0) > 0
                ? `Comments on ${moment.title} (${moment.commentCount})`
                : `Comments on ${moment.title}`
            }
          >
            <MessageCircle size={23} strokeWidth={1.9} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={`ig-action-btn ${amenActive ? 'is-amen' : ''}`}
            onClick={() => onReaction(moment, 'amen')}
            aria-label={amenActive ? `Remove Amen on ${moment.title}` : `Say Amen to ${moment.title}`}
            aria-pressed={amenActive}
          >
            <HeartHandshake size={23} strokeWidth={1.9} aria-hidden="true" />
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
            {compactCount(moment.loveCount)} {moment.loveCount === 1 ? 'like' : 'likes'} ·{' '}
            {compactCount(moment.amenCount)} {moment.amenCount === 1 ? 'amen' : 'amens'}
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

        {onOpenComments && !moment.id.startsWith('local-') && !moment.id.startsWith('showcase-') ? (
          <div className="ls-card-comments-row">
            {(moment.commentCount ?? 0) > 0 ? (
              <button
                type="button"
                className="ls-view-comments-btn"
                onClick={() => onOpenComments(moment)}
              >
                View {moment.commentCount === 1 ? '1 comment' : `all ${moment.commentCount} comments`}
              </button>
            ) : null}
            <button
              type="button"
              className="ls-add-comment-inline-btn"
              onClick={() => onOpenComments(moment)}
              aria-label={`Add a comment on ${moment.title}`}
            >
              Add a comment…
            </button>
          </div>
        ) : null}

        <p className="ig-footer-meta">
          <span>{reason}</span>
          <span aria-hidden="true">·</span>
          <span>{moment.eventDate}</span>
        </p>
      </div>
    </article>
  )
}
