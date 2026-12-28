import { Disc3, Film, Music2, Pause, Play, Plus, ShieldCheck, X } from 'lucide-react'
import {
  formatTimeSec,
  LICENSE_STATUS_META,
  MUSIC_CATEGORIES,
  MUSIC_LANGUAGES,
  type ClassicalTrack,
} from '../classicalLibrary'
import type { MomentRecord, StoryRecord } from '../types'

interface AudioPageSheetProps {
  open: boolean
  track: ClassicalTrack | null
  moments: MomentRecord[]
  stories: StoryRecord[]
  isPlaying: boolean
  onTogglePlay: (track: ClassicalTrack) => void
  onUseAudio: (track: ClassicalTrack) => void
  onOpenMoment: (moment: MomentRecord) => void
  onOpenStory: (story: StoryRecord) => void
  onClose: () => void
}

export function AudioPageSheet({
  open,
  track,
  moments,
  stories,
  isPlaying,
  onTogglePlay,
  onUseAudio,
  onOpenMoment,
  onOpenStory,
  onClose,
}: AudioPageSheetProps) {
  if (!open || !track) return null

  const matchingMoments = moments.filter((m) => m.bgTrackId === track.id)
  const matchingStories = stories.filter((s) => s.bgTrackId === track.id)
  const license = LICENSE_STATUS_META[track.licenseStatus ?? (track.isBuiltIn ? 'built-in' : 'authorized-community')]
  const catLabel = MUSIC_CATEGORIES.find((c) => c.id === track.category)?.label
  const langLabel = MUSIC_LANGUAGES.find((l) => l.id === track.language)?.label

  return (
    <div
      className="ls-sheet-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Audio: ${track.title}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="ls-bottom-sheet ls-audio-page-sheet">
        <div className="ls-sheet-handle" aria-hidden="true" />
        <div className="ls-sheet-header">
          <div className="ls-sheet-title-wrap">
            <Disc3 size={18} />
            <h3>Audio</h3>
          </div>
          <button
            type="button"
            className="ls-icon-close"
            onClick={onClose}
            aria-label="Close audio page"
          >
            <X size={20} />
          </button>
        </div>

        <div className="ls-audio-hero">
          <div className={`ls-audio-disc ${isPlaying ? 'is-spinning' : ''}`}>
            <Music2 size={28} />
          </div>
          <div className="ls-audio-hero-info">
            <h4>{track.title}</h4>
            <p className="ls-audio-artist">{track.composer}</p>
            <div className="ls-audio-tags">
              <span className={`ls-license-badge tone-${license.tone}`}>
                <ShieldCheck size={12} />
                {license.label}
              </span>
              {catLabel && <span className="ls-audio-meta-tag">{catLabel}</span>}
              {langLabel && langLabel !== catLabel && (
                <span className="ls-audio-meta-tag">{langLabel}</span>
              )}
              {track.durationSec ? (
                <span className="ls-audio-meta-tag">{formatTimeSec(track.durationSec)}</span>
              ) : null}
            </div>
            {track.rightsNote && <p className="ls-audio-rights-note">{track.rightsNote}</p>}
          </div>
        </div>

        <div className="ls-audio-actions">
          <button
            type="button"
            className="ls-secondary-btn"
            onClick={() => onTogglePlay(track)}
          >
            {isPlaying ? <Pause size={16} /> : <Play size={16} />}
            <span>{isPlaying ? 'Pause Preview' : 'Preview Audio'}</span>
          </button>
          <button
            type="button"
            className="ls-primary-btn"
            onClick={() => onUseAudio(track)}
          >
            <Plus size={16} />
            <span>Use This Audio</span>
          </button>
        </div>

        <div className="ls-audio-usage-section">
          <div className="ls-audio-usage-header">
            <span>
              Used in {matchingMoments.length}{' '}
              {matchingMoments.length === 1 ? 'post' : 'posts'}
              {matchingStories.length > 0 ? ` · ${matchingStories.length} live ${matchingStories.length === 1 ? 'story' : 'stories'}` : ''}
            </span>
          </div>

          {matchingStories.length > 0 && (
            <div className="ls-audio-story-row">
              {matchingStories.map((st) => (
                <button
                  key={st.id}
                  type="button"
                  className="ls-audio-story-chip"
                  onClick={() => onOpenStory(st)}
                >
                  <img src={st.mediaUrl} alt={st.authorDisplayName} />
                  <span>{st.authorDisplayName.split(' ')[0]}</span>
                </button>
              ))}
            </div>
          )}

          {matchingMoments.length === 0 ? (
            <div className="ls-sheet-empty">
              <Film size={28} />
              <strong>Be the first to use this audio</strong>
              <span>Tap “Use This Audio” to create a Reel or photo post with this track.</span>
            </div>
          ) : (
            <div className="ls-audio-grid">
              {matchingMoments.map((m) => {
                const thumb = m.mediaItems[0]?.posterUrl || m.mediaItems[0]?.url
                return (
                  <button
                    key={m.id}
                    type="button"
                    className="ls-audio-grid-tile"
                    onClick={() => onOpenMoment(m)}
                  >
                    {thumb && <img src={thumb} alt={m.title} />}
                    <span className="ls-audio-grid-title">{m.title}</span>
                  </button>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
