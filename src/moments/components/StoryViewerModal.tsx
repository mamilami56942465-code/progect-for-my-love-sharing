import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, Music2, Pause, Play, X } from 'lucide-react'
import { formatRelativeMomentTime } from '../ranking'
import { MOMENT_CATEGORY_MAP, type MomentRecord } from '../types'
import { buildYouTubeEmbedUrl, extractYouTubeVideoId } from '../videoHost'

interface StoryViewerModalProps {
  stories: MomentRecord[]
  initialIndex: number
  onClose: () => void
  onMarkSeen: (momentId: string) => void
  onOpenInReel: (momentId: string) => void
  activeTrackId?: string | null
  isMusicPlaying?: boolean
  onToggleTrack?: (trackId: string) => void
}

const SLIDE_DURATION_MS = 4500

export function StoryViewerModal({
  stories,
  initialIndex,
  onClose,
  onMarkSeen,
  onOpenInReel,
  activeTrackId = null,
  isMusicPlaying = false,
  onToggleTrack,
}: StoryViewerModalProps) {
  const [storyIdx, setStoryIdx] = useState(initialIndex)
  const [slideIdx, setSlideIdx] = useState(0)
  const [paused, setPaused] = useState(false)

  const currentStory = stories[storyIdx] ?? stories[0]
  const slides = currentStory?.mediaItems ?? []
  const currentSlide = slides[slideIdx] ?? slides[0]

  const goNext = () => {
    if (slideIdx < slides.length - 1) {
      setSlideIdx((s) => s + 1)
    } else if (storyIdx < stories.length - 1) {
      setStoryIdx((i) => i + 1)
      setSlideIdx(0)
    } else {
      onClose()
    }
  }

  const goPrev = () => {
    if (slideIdx > 0) {
      setSlideIdx((s) => s - 1)
    } else if (storyIdx > 0) {
      const prevStory = stories[storyIdx - 1]
      setStoryIdx((i) => i - 1)
      setSlideIdx(Math.max(0, prevStory.mediaItems.length - 1))
    }
  }

  useEffect(() => {
    if (currentStory) {
      onMarkSeen(currentStory.id)
    }
  }, [currentStory?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      if (e.key === ' ') {
        e.preventDefault()
        setPaused((p) => !p)
      }
      if (e.key === 'ArrowRight') goNext()
      if (e.key === 'ArrowLeft') goPrev()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  useEffect(() => {
    if (paused || !currentStory || currentSlide?.kind === 'video') return
    const timer = window.setTimeout(() => {
      if (slideIdx < slides.length - 1) {
        setSlideIdx((s) => s + 1)
      } else if (storyIdx < stories.length - 1) {
        setStoryIdx((i) => i + 1)
        setSlideIdx(0)
      } else {
        onClose()
      }
    }, SLIDE_DURATION_MS)
    return () => window.clearTimeout(timer)
  }, [paused, storyIdx, slideIdx, slides.length, stories.length, currentStory, currentSlide?.kind, onClose])

  if (!currentStory || !currentSlide) return null

  return (
    <div className="mm-story-overlay" role="dialog" aria-modal="true" aria-label={`Story: ${currentStory.title}`}>
      <div className="mm-story-stage">
        {currentSlide.kind === 'video' ? (
          (() => {
            const ytId = extractYouTubeVideoId(currentSlide.url)
            return ytId ? (
              <iframe
                key={ytId}
                src={buildYouTubeEmbedUrl(ytId)}
                title={currentSlide.alt || currentStory.title}
                className="ls-video-embed"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                allowFullScreen
                referrerPolicy="strict-origin-when-cross-origin"
              />
            ) : (
              <video
                key={currentSlide.url}
                src={currentSlide.url}
                poster={currentSlide.posterUrl ?? undefined}
                autoPlay
                playsInline
                controls={false}
                onEnded={goNext}
                className="mm-story-media"
              />
            )
          })()
        ) : (
          <img
            key={`${currentStory.id}-${slideIdx}`}
            src={currentSlide.url}
            alt={currentSlide.alt}
            referrerPolicy="no-referrer"
            className="mm-story-media"
            style={{ objectPosition: currentSlide.focalPosition ?? 'center center' }}
          />
        )}

        <div className="mm-scrim-top" aria-hidden="true" />
        <div className="mm-scrim-bottom" aria-hidden="true" />

        <div className="mm-story-bars" aria-hidden="true">
          {slides.map((_, idx) => (
            <div key={idx} className="mm-story-bar-track">
              <div
                className={`mm-story-bar-fill ${
                  idx < slideIdx ? 'is-done' : idx === slideIdx && !paused ? 'is-running' : ''
                }`}
              />
            </div>
          ))}
        </div>

        <header className="mm-story-header">
          <div className="mm-story-meta">
            <strong>{currentStory.authorDisplayName}</strong>
            <span>
              {currentStory.familyLabel} · {formatRelativeMomentTime(currentStory.createdAtMs)}
            </span>
          </div>
          <div className="mm-story-actions">
            {currentStory.bgTrackId && currentStory.bgTrackTitle && onToggleTrack ? (
              <button
                type="button"
                className={`mm-story-music-btn ${activeTrackId === currentStory.bgTrackId && isMusicPlaying ? 'is-playing' : ''}`}
                onClick={() => onToggleTrack(currentStory.bgTrackId!)}
                aria-label={
                  activeTrackId === currentStory.bgTrackId && isMusicPlaying
                    ? `Pause ${currentStory.bgTrackTitle}`
                    : `Play ${currentStory.bgTrackTitle}`
                }
              >
                {activeTrackId === currentStory.bgTrackId && isMusicPlaying ? (
                  <Pause size={13} strokeWidth={2.2} aria-hidden="true" />
                ) : (
                  <Music2 size={13} strokeWidth={2.1} aria-hidden="true" />
                )}
                <span>{currentStory.bgTrackTitle}</span>
              </button>
            ) : null}
            <button
              type="button"
              className="mm-icon-btn-glass"
              onClick={() => setPaused((p) => !p)}
              aria-label={paused ? 'Play story' : 'Pause story'}
            >
              {paused ? <Play size={17} aria-hidden="true" /> : <Pause size={17} aria-hidden="true" />}
            </button>
            <button
              type="button"
              className="mm-icon-btn-glass"
              onClick={onClose}
              aria-label="Close story"
            >
              <X size={19} aria-hidden="true" />
            </button>
          </div>
        </header>

        <button
          type="button"
          className="mm-story-tap-zone mm-story-tap-left"
          onClick={goPrev}
          aria-label="Previous slide"
        >
          <ChevronLeft size={24} className="mm-story-arrow" aria-hidden="true" />
        </button>
        <button
          type="button"
          className="mm-story-tap-zone mm-story-tap-right"
          onClick={goNext}
          aria-label="Next slide"
        >
          <ChevronRight size={24} className="mm-story-arrow" aria-hidden="true" />
        </button>

        <footer className="mm-story-footer">
          <p className="mm-kicker-text">
            {MOMENT_CATEGORY_MAP[currentStory.category].label} · {currentStory.eventDate}
          </p>
          <h3 className="mm-story-title">{currentStory.title}</h3>
          {currentStory.caption ? <p className="mm-story-caption">{currentStory.caption}</p> : null}
          <button
            type="button"
            className="mm-story-open-btn"
            onClick={() => {
              onClose()
              onOpenInReel(currentStory.id)
            }}
          >
            View in Moments
          </button>
        </footer>
      </div>
    </div>
  )
}
