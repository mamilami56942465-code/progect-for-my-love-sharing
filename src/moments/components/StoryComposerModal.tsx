import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ImagePlus,
  Loader2,
  Music2,
  Pause,
  Play,
  Search,
  Send,
  Type,
  X,
} from 'lucide-react'
import {
  filterMusicTracks,
  formatClipRange,
  formatTimeSec,
  MUSIC_CATEGORIES,
  type ClassicalTrack,
  type MusicCategory,
  type MusicLanguage,
} from '../classicalLibrary'
import { classicalPlayer } from '../classicalPlayer'
import { extractUserFacingError } from '../../firebase/errorHandler'
import { publishStoryToFirebase } from '../storiesRepository'
import { isAcceptedImageFile } from '../mediaUtils'
import {
  STORY_LIMITS,
  STORY_TEXT_COLORS,
  type StoryRecord,
  type StoryTextPosition,
} from '../types'

interface StoryComposerModalProps {
  open: boolean
  onClose: () => void
  availableTracks: ClassicalTrack[]
  authorDisplayName: string
  familyLabel: string
  isSignedIn: boolean
  onRequestGoogleSignIn?: () => void
  onPublished: (story: StoryRecord) => void
  initialTrackId?: string | null
}

export function StoryComposerModal({
  open,
  onClose,
  availableTracks,
  authorDisplayName,
  familyLabel,
  isSignedIn,
  onRequestGoogleSignIn,
  onPublished,
  initialTrackId,
}: StoryComposerModalProps) {
  const [file, setFile] = useState<File | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [textOverlay, setTextOverlay] = useState('')
  const [textColor, setTextColor] = useState<string>(STORY_TEXT_COLORS[0].value)
  const [textPosition, setTextPosition] = useState<StoryTextPosition>('center')
  const [caption, setCaption] = useState('')

  const [showMusicPicker, setShowMusicPicker] = useState(false)
  const [musicQuery, setMusicQuery] = useState('')
  const [musicCategory, setMusicCategory] = useState<MusicCategory | 'all'>('all')
  const [musicLang, setMusicLang] = useState<MusicLanguage | 'all'>('all')
  const [selectedTrackId, setSelectedTrackId] = useState<string | null>(initialTrackId ?? null)
  const [clipStartSec, setClipStartSec] = useState(0)
  const [clipDurationSec, setClipDurationSec] = useState(15)
  const [previewingId, setPreviewingId] = useState<string | null>(null)

  const [publishing, setPublishing] = useState(false)
  const [progress, setProgress] = useState(0)
  const [progressLabel, setProgressLabel] = useState('')
  const [error, setError] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const [lastOpenTrackKey, setLastOpenTrackKey] = useState<string>('')

  const openTrackKey = open && initialTrackId ? `open:${initialTrackId}` : ''
  if (openTrackKey && openTrackKey !== lastOpenTrackKey) {
    setLastOpenTrackKey(openTrackKey)
    setSelectedTrackId(initialTrackId ?? '')
  } else if (!open && previewingId) {
    setPreviewingId(null)
  }

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl)
    }
  }, [previewUrl])

  useEffect(() => {
    if (!open) {
      classicalPlayer.pause()
    }
  }, [open])

  const selectedTrack = useMemo(
    () => availableTracks.find((t) => t.id === selectedTrackId) ?? null,
    [availableTracks, selectedTrackId],
  )

  const filteredTracks = useMemo(
    () =>
      filterMusicTracks(availableTracks, {
        query: musicQuery,
        category: musicCategory,
        language: musicLang,
      }),
    [availableTracks, musicQuery, musicCategory, musicLang],
  )

  if (!open) return null

  const maxTrackDuration = Math.max(15, selectedTrack?.durationSec ?? 60)

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0]
    if (!picked) return
    if (!isAcceptedImageFile(picked)) {
      setError('Please pick a JPG, PNG, WebP, or HEIC photo.')
      return
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl)
    setError(null)
    setFile(picked)
    setPreviewUrl(URL.createObjectURL(picked))
  }

  const handlePreviewTrack = (track: ClassicalTrack, useClip = false) => {
    if (previewingId === track.id) {
      classicalPlayer.pause()
      setPreviewingId(null)
      return
    }
    classicalPlayer.play(
      track,
      useClip ? { startSec: clipStartSec, durationSec: clipDurationSec, loop: true } : undefined,
    )
    setPreviewingId(track.id)
  }

  const handlePublish = async () => {
    if (!file) {
      setError('Add a photo first to share your Story.')
      return
    }
    if (!isSignedIn) {
      setError('Sign in with Google to post to Stories.')
      onRequestGoogleSignIn?.()
      return
    }
    setPublishing(true)
    setError(null)
    setProgress(10)
    setProgressLabel('Preparing story…')
    try {
      const created = await publishStoryToFirebase({
        file,
        authorDisplayName,
        familyLabel,
        caption,
        textOverlay,
        textColor,
        textPosition,
        bgTrackId: selectedTrack?.id ?? null,
        bgTrackTitle: selectedTrack?.title ?? null,
        bgTrackArtist: selectedTrack?.composer ?? null,
        bgTrackStartSec: selectedTrack ? clipStartSec : null,
        bgTrackDurationSec: selectedTrack ? clipDurationSec : null,
        onProgress: (pct, lbl) => {
          setProgress(pct)
          setProgressLabel(lbl)
        },
      })
      classicalPlayer.pause()
      setPreviewingId(null)
      if (previewUrl) URL.revokeObjectURL(previewUrl)
      setFile(null)
      setPreviewUrl(null)
      setTextOverlay('')
      setCaption('')
      setSelectedTrackId(null)
      onPublished(created)
      onClose()
    } catch (err) {
      setError(extractUserFacingError(err))
    } finally {
      setPublishing(false)
    }
  }

  const clipLabel = selectedTrack ? formatClipRange(clipStartSec, clipDurationSec) : null

  return (
    <div
      className="ls-sheet-backdrop ls-story-composer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Create Story"
      onClick={(e) => {
        if (e.target === e.currentTarget && !publishing) onClose()
      }}
    >
      <div className="ls-story-composer">
        <div className="ls-story-composer-header">
          <h3>Create Story</h3>
          <span className="ls-story-ttl-note">Visible for 24h</span>
          <button
            type="button"
            className="ls-icon-close"
            onClick={() => {
              classicalPlayer.pause()
              setPreviewingId(null)
              onClose()
            }}
            disabled={publishing}
            aria-label="Close story creator"
          >
            <X size={20} />
          </button>
        </div>

        <div className="ls-story-composer-body">
          <div className="ls-story-canvas">
            {previewUrl ? (
              <>
                <img src={previewUrl} alt="Story preview" className="ls-story-canvas-img" />
                {textOverlay.trim() && (
                  <div
                    className={`ls-story-overlay-text pos-${textPosition}`}
                    style={{ color: textColor }}
                  >
                    {textOverlay}
                  </div>
                )}
                {selectedTrack && (
                  <div className="ls-story-canvas-music-pill">
                    <Music2 size={13} />
                    <span>
                      {selectedTrack.title} · {selectedTrack.composer}
                    </span>
                  </div>
                )}
              </>
            ) : (
              <button
                type="button"
                className="ls-story-pick-btn"
                onClick={() => fileInputRef.current?.click()}
              >
                <ImagePlus size={36} />
                <strong>Choose a Story photo</strong>
                <span>Crisp 1600px quality · stays 100% free-tier</span>
              </button>
            )}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
              hidden
              onChange={handleFileChange}
            />
          </div>

          <div className="ls-story-tools">
            {previewUrl && (
              <button
                type="button"
                className="ls-secondary-btn ls-full-btn"
                onClick={() => fileInputRef.current?.click()}
              >
                <ImagePlus size={15} />
                <span>Change Photo</span>
              </button>
            )}

            <div className="ls-tool-section">
              <label className="ls-tool-label">
                <Type size={14} />
                <span>Text Overlay</span>
              </label>
              <input
                type="text"
                className="ls-text-input"
                placeholder="Write a verse, greeting, or caption on the photo…"
                value={textOverlay}
                maxLength={STORY_LIMITS.textOverlayMaxLength}
                onChange={(e) => setTextOverlay(e.target.value)}
              />
              <div className="ls-overlay-options">
                <div className="ls-color-dots" role="group" aria-label="Text color">
                  {STORY_TEXT_COLORS.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      className={`ls-color-dot ${textColor === c.value ? 'is-active' : ''}`}
                      style={{ backgroundColor: c.value }}
                      onClick={() => setTextColor(c.value)}
                      aria-label={c.label}
                    />
                  ))}
                </div>
                <div className="ls-pos-pills" role="group" aria-label="Text position">
                  {(['top', 'center', 'bottom'] as const).map((pos) => (
                    <button
                      key={pos}
                      type="button"
                      className={`ls-pos-pill ${textPosition === pos ? 'is-active' : ''}`}
                      onClick={() => setTextPosition(pos)}
                    >
                      {pos}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="ls-tool-section">
              <div className="ls-tool-label-row">
                <label className="ls-tool-label">
                  <Music2 size={14} />
                  <span>Background Music</span>
                </label>
                <button
                  type="button"
                  className="ls-link-btn"
                  onClick={() => setShowMusicPicker((v) => !v)}
                >
                  {showMusicPicker ? 'Hide library' : selectedTrack ? 'Change song' : 'Add music'}
                </button>
              </div>

              {selectedTrack && (
                <div className="ls-selected-track-card">
                  <div className="ls-selected-track-info">
                    <strong>{selectedTrack.title}</strong>
                    <span>
                      {selectedTrack.composer}
                      {clipLabel ? ` · ${clipLabel}` : ''}
                    </span>
                  </div>
                  <div className="ls-selected-track-btns">
                    <button
                      type="button"
                      className="ls-icon-mini"
                      onClick={() => handlePreviewTrack(selectedTrack, true)}
                      aria-label="Preview selected clip"
                    >
                      {previewingId === selectedTrack.id ? <Pause size={15} /> : <Play size={15} />}
                    </button>
                    <button
                      type="button"
                      className="ls-icon-mini"
                      onClick={() => {
                        classicalPlayer.pause()
                        setPreviewingId(null)
                        setSelectedTrackId(null)
                      }}
                      aria-label="Remove music"
                    >
                      <X size={15} />
                    </button>
                  </div>
                  <div className="ls-clip-sliders">
                    <label>
                      <span>Start: {formatTimeSec(clipStartSec)}</span>
                      <input
                        type="range"
                        min={0}
                        max={Math.max(0, maxTrackDuration - 5)}
                        value={clipStartSec}
                        onChange={(e) => setClipStartSec(Number(e.target.value))}
                      />
                    </label>
                    <label>
                      <span>Length: {clipDurationSec}s</span>
                      <input
                        type="range"
                        min={5}
                        max={30}
                        value={clipDurationSec}
                        onChange={(e) => setClipDurationSec(Number(e.target.value))}
                      />
                    </label>
                  </div>
                </div>
              )}

              {showMusicPicker && (
                <div className="ls-inline-music-picker">
                  <div className="ls-music-search">
                    <Search size={14} />
                    <input
                      type="text"
                      placeholder="Search songs, artists, or language…"
                      value={musicQuery}
                      onChange={(e) => setMusicQuery(e.target.value)}
                    />
                  </div>
                  <div className="ls-filter-chips">
                    <button
                      type="button"
                      className={`ls-filter-chip ${musicLang === 'amharic' ? 'is-active' : ''}`}
                      onClick={() => setMusicLang((l) => (l === 'amharic' ? 'all' : 'amharic'))}
                    >
                      Amharic (አማርኛ)
                    </button>
                    <button
                      type="button"
                      className={`ls-filter-chip ${musicCategory === 'all' && musicLang === 'all' ? 'is-active' : ''}`}
                      onClick={() => {
                        setMusicCategory('all')
                        setMusicLang('all')
                      }}
                    >
                      All
                    </button>
                    {MUSIC_CATEGORIES.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        className={`ls-filter-chip ${musicCategory === c.id ? 'is-active' : ''}`}
                        onClick={() => setMusicCategory(c.id)}
                      >
                        {c.label}
                      </button>
                    ))}
                  </div>
                  <div className="ls-inline-track-list">
                    {filteredTracks.length === 0 ? (
                      <p className="ls-empty-tracks">
                        No matching tracks yet. Add authorized songs from the Music Library.
                      </p>
                    ) : (
                      filteredTracks.map((tr) => (
                        <div
                          key={tr.id}
                          className={`ls-inline-track-row ${selectedTrackId === tr.id ? 'is-selected' : ''}`}
                        >
                          <button
                            type="button"
                            className="ls-icon-mini"
                            onClick={() => handlePreviewTrack(tr, false)}
                            aria-label={`Preview ${tr.title}`}
                          >
                            {previewingId === tr.id ? <Pause size={14} /> : <Play size={14} />}
                          </button>
                          <button
                            type="button"
                            className="ls-inline-track-pick"
                            onClick={() => {
                              setSelectedTrackId(tr.id)
                              setClipStartSec(0)
                              setShowMusicPicker(false)
                            }}
                          >
                            <strong>{tr.title}</strong>
                            <span>{tr.composer}</span>
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="ls-tool-section">
              <label className="ls-tool-label">
                <span>Short Note (optional)</span>
              </label>
              <input
                type="text"
                className="ls-text-input"
                placeholder="Share a quick thought or location…"
                value={caption}
                maxLength={STORY_LIMITS.captionMaxLength}
                onChange={(e) => setCaption(e.target.value)}
              />
            </div>

            {error && (
              <div className="ls-sheet-error" role="alert">
                {error}
              </div>
            )}

            {publishing && (
              <div className="ls-progress-box">
                <div className="ls-progress-bar">
                  <div className="ls-progress-fill" style={{ width: `${progress}%` }} />
                </div>
                <span>{progressLabel}</span>
              </div>
            )}
          </div>
        </div>

        <div className="ls-story-composer-footer">
          <button
            type="button"
            className="ls-primary-btn ls-full-btn"
            disabled={isSignedIn ? publishing || !file : false}
            onClick={() => {
              if (!isSignedIn) {
                onRequestGoogleSignIn?.()
                return
              }
              void handlePublish()
            }}
          >
            {publishing ? (
              <>
                <Loader2 size={16} className="spin" />
                <span>Posting…</span>
              </>
            ) : !isSignedIn ? (
              <span>Sign In to Post Story</span>
            ) : (
              <>
                <Send size={16} />
                <span>Share to Your Story</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  )
}
