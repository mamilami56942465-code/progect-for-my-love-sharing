import { useEffect, useRef, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  Music2,
  Pause,
  Play,
  Plus,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import {
  AUDIO_LIMITS,
  BUILT_IN_CLASSICAL_TRACKS,
  isAcceptedAudioFile,
  resolveTrackById,
  type ClassicalTrack,
} from '../classicalLibrary'
import { addCustomClassicalTrackToCloud } from '../repository'

interface ClassicalPlaylistSheetProps {
  open: boolean
  onClose: () => void
  customTracks: ClassicalTrack[]
  todaysPlaylistIds: string[]
  activeTrackId: string | null
  isPlaying: boolean
  volume: number
  muted: boolean
  isVerifiedGoogle: boolean
  isLeader: boolean
  defaultAuthorName: string
  onToggleTrack: (trackId: string) => void
  onStop: () => void
  onVolumeChange: (volume: number) => void
  onToggleMute: () => void
  onUpdatePlaylist: (nextIds: string[]) => void
  onAddCustomTrack: (track: ClassicalTrack, persistedInCloud: boolean) => void
  onDeleteCustomTrack: (track: ClassicalTrack) => void
  onToast: (message: string) => void
}

type SheetTab = 'today' | 'library'

export function ClassicalPlaylistSheet({
  open,
  onClose,
  customTracks,
  todaysPlaylistIds,
  activeTrackId,
  isPlaying,
  volume,
  muted,
  isVerifiedGoogle,
  isLeader,
  defaultAuthorName,
  onToggleTrack,
  onStop,
  onVolumeChange,
  onToggleMute,
  onUpdatePlaylist,
  onAddCustomTrack,
  onDeleteCustomTrack,
  onToast,
}: ClassicalPlaylistSheetProps) {
  const [tab, setTab] = useState<SheetTab>('today')
  const [title, setTitle] = useState('')
  const [composer, setComposer] = useState('')
  const [mood, setMood] = useState('Calm & reflective')
  const [sourceMode, setSourceMode] = useState<'file' | 'url'>('file')
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [audioUrl, setAudioUrl] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [progress, setProgress] = useState<number>(0)
  const [progressLabel, setProgressLabel] = useState('')
  const [formError, setFormError] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    if (!open) return
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [open, onClose])

  if (!open) return null

  const allTracks: ClassicalTrack[] = [...BUILT_IN_CLASSICAL_TRACKS, ...customTracks]
  const todaysTracks = todaysPlaylistIds
    .map((id) => resolveTrackById(id, customTracks))
    .filter((t): t is ClassicalTrack => Boolean(t))

  const activeTrack = activeTrackId ? resolveTrackById(activeTrackId, customTracks) : null

  const handleMove = (index: number, delta: -1 | 1) => {
    const nextIdx = index + delta
    if (nextIdx < 0 || nextIdx >= todaysPlaylistIds.length) return
    const copy = [...todaysPlaylistIds]
    const [item] = copy.splice(index, 1)
    copy.splice(nextIdx, 0, item)
    onUpdatePlaylist(copy)
  }

  const handleRemoveFromToday = (trackId: string) => {
    onUpdatePlaylist(todaysPlaylistIds.filter((id) => id !== trackId))
  }

  const handleAddToToday = (trackId: string) => {
    if (todaysPlaylistIds.includes(trackId)) return
    if (todaysPlaylistIds.length >= AUDIO_LIMITS.maxPlaylistSize) {
      onToast(`Today's list holds up to ${AUDIO_LIMITS.maxPlaylistSize} songs.`)
      return
    }
    onUpdatePlaylist([...todaysPlaylistIds, trackId])
    onToast("Added to Today's Classicals.")
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormError(null)
    const file = e.target.files?.[0] ?? null
    e.target.value = ''
    if (!file) return
    if (!isAcceptedAudioFile(file)) {
      setFormError('Choose an MP3, M4A, WAV, OGG, or WebM audio file.')
      return
    }
    if (file.size <= 0 || file.size > AUDIO_LIMITS.maxAudioFileBytes) {
      setFormError('Audio file must be 8 MB or smaller.')
      return
    }
    setSelectedFile(file)
    if (!title.trim()) {
      const cleaned = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim()
      setTitle(cleaned.slice(0, AUDIO_LIMITS.titleMaxLength))
    }
  }

  const resetForm = () => {
    setTitle('')
    setComposer('')
    setMood('Calm & reflective')
    setSelectedFile(null)
    setAudioUrl('')
    setFormError(null)
    setProgress(0)
    setProgressLabel('')
  }

  const handleAddSong = async (e: React.FormEvent) => {
    e.preventDefault()
    setFormError(null)
    const cleanTitle = title.trim()
    if (!cleanTitle) {
      setFormError('Enter a song title.')
      return
    }

    if (sourceMode === 'url') {
      const trimmedUrl = audioUrl.trim()
      if (!/^https:\/\/[^\s]+$/i.test(trimmedUrl)) {
        setFormError('Paste a valid https:// audio link.')
        return
      }
      if (isVerifiedGoogle) {
        setSubmitting(true)
        try {
          const saved = await addCustomClassicalTrackToCloud({
            title: cleanTitle,
            composer,
            mood,
            addedByName: defaultAuthorName,
            audioUrl: trimmedUrl,
            onProgress: (pct, lbl) => {
              setProgress(pct)
              setProgressLabel(lbl)
            },
          })
          onAddCustomTrack(saved, true)
          resetForm()
          setTab('today')
          onToast('Classical song added for everyone.')
        } catch (err) {
          setFormError(err instanceof Error ? err.message : 'Could not save this song.')
        } finally {
          setSubmitting(false)
        }
      } else {
        const localTrack: ClassicalTrack = {
          id: `localtrk-${Date.now().toString(36)}`,
          title: cleanTitle.slice(0, AUDIO_LIMITS.titleMaxLength),
          composer: (composer.trim() || 'Classical').slice(0, AUDIO_LIMITS.composerMaxLength),
          mood: (mood.trim() || 'Peaceful').slice(0, AUDIO_LIMITS.moodMaxLength),
          source: 'audio',
          audioUrl: trimmedUrl,
          addedByName: defaultAuthorName || 'This device',
          isBuiltIn: false,
          createdAtMs: Date.now(),
        }
        onAddCustomTrack(localTrack, false)
        resetForm()
        setTab('today')
        onToast("Saved to Today's Classicals on this device.")
      }
      return
    }

    // File upload mode
    if (!selectedFile) {
      setFormError('Choose an audio file or switch to Paste Link.')
      return
    }
    if (!isVerifiedGoogle) {
      setFormError(
        'Sign in with Google in Portal to upload an audio file for everyone, or switch to Paste Link.',
      )
      return
    }
    setSubmitting(true)
    try {
      const saved = await addCustomClassicalTrackToCloud({
        title: cleanTitle,
        composer,
        mood,
        addedByName: defaultAuthorName,
        audioFile: selectedFile,
        onProgress: (pct, lbl) => {
          setProgress(pct)
          setProgressLabel(lbl)
        },
      })
      onAddCustomTrack(saved, true)
      resetForm()
      setTab('today')
      onToast('Classical song uploaded to the shared list.')
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not upload this audio file.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      className="mm-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Today's Classicals"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="mm-music-sheet">
        <div className="mm-music-head">
          <div className="mm-music-head-copy">
            <h2 className="mm-music-title">
              <Music2 size={18} strokeWidth={2} />
              <span>Today&apos;s Classicals</span>
            </h2>
            <p className="mm-music-subtitle">
              Soft background music while browsing moments and photo stories.
            </p>
          </div>
          <button
            type="button"
            className="mm-music-close"
            onClick={onClose}
            aria-label="Close music drawer"
          >
            <X size={20} strokeWidth={2} />
          </button>
        </div>

        <div className="mm-music-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'today'}
            className={`mm-music-tab ${tab === 'today' ? 'is-active' : ''}`}
            onClick={() => setTab('today')}
          >
            Today&apos;s List ({todaysTracks.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'library'}
            className={`mm-music-tab ${tab === 'library' ? 'is-active' : ''}`}
            onClick={() => setTab('library')}
          >
            Library &amp; Add Song
          </button>
        </div>

        {activeTrack && (
          <div className="mm-music-nowbar">
            <button
              type="button"
              className="mm-music-play-circle is-active"
              onClick={() => onToggleTrack(activeTrack.id)}
              aria-label={isPlaying ? `Pause ${activeTrack.title}` : `Play ${activeTrack.title}`}
            >
              {isPlaying ? <Pause size={15} strokeWidth={2.2} /> : <Play size={15} strokeWidth={2.2} />}
            </button>
            <div className="mm-music-nowcopy">
              <strong>{activeTrack.title}</strong>
              <span>{activeTrack.composer}</span>
            </div>
            <div className="mm-music-volume">
              <button
                type="button"
                className="mm-music-icon-btn"
                onClick={onToggleMute}
                aria-label={muted ? 'Unmute background music' : 'Mute background music'}
              >
                {muted || volume === 0 ? <VolumeX size={16} /> : <Volume2 size={16} />}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={muted ? 0 : volume}
                onChange={(e) => onVolumeChange(Number(e.target.value))}
                aria-label="Background music volume"
              />
            </div>
            <button type="button" className="mm-music-stop-btn" onClick={onStop}>
              Stop
            </button>
          </div>
        )}

        <div className="mm-music-body">
          {tab === 'today' ? (
            <>
              {todaysTracks.length === 0 ? (
                <div className="mm-music-empty">
                  <p>No songs in Today&apos;s Classicals yet.</p>
                  <button
                    type="button"
                    className="mm-music-primary-btn"
                    onClick={() => setTab('library')}
                  >
                    Browse classical pieces
                  </button>
                </div>
              ) : (
                <ul className="mm-music-list">
                  {todaysTracks.map((track, idx) => {
                    const active = activeTrackId === track.id
                    const playingThis = active && isPlaying
                    return (
                      <li key={track.id} className={`mm-music-row ${active ? 'is-playing' : ''}`}>
                        <button
                          type="button"
                          className={`mm-music-play-circle ${playingThis ? 'is-active' : ''}`}
                          onClick={() => onToggleTrack(track.id)}
                          aria-label={playingThis ? `Pause ${track.title}` : `Play ${track.title}`}
                        >
                          {playingThis ? (
                            <Pause size={14} strokeWidth={2.2} />
                          ) : (
                            <Play size={14} strokeWidth={2.2} />
                          )}
                        </button>
                        <div className="mm-music-row-copy">
                          <span className="mm-music-row-title">{track.title}</span>
                          <span className="mm-music-row-meta">
                            {track.composer} · {track.mood}
                          </span>
                        </div>
                        <div className="mm-music-row-actions">
                          <button
                            type="button"
                            className="mm-music-icon-btn"
                            onClick={() => handleMove(idx, -1)}
                            disabled={idx === 0}
                            aria-label={`Move ${track.title} up`}
                          >
                            <ArrowUp size={15} />
                          </button>
                          <button
                            type="button"
                            className="mm-music-icon-btn"
                            onClick={() => handleMove(idx, 1)}
                            disabled={idx === todaysTracks.length - 1}
                            aria-label={`Move ${track.title} down`}
                          >
                            <ArrowDown size={15} />
                          </button>
                          <button
                            type="button"
                            className="mm-music-icon-btn"
                            onClick={() => handleRemoveFromToday(track.id)}
                            aria-label={`Remove ${track.title} from Today's List`}
                          >
                            <X size={15} />
                          </button>
                        </div>
                      </li>
                    )
                  })}
                </ul>
              )}
              <p className="mm-music-hint">
                Built-in classical pieces play instantly with zero data usage. Tap any song on a photo post or press play above to listen.
              </p>
            </>
          ) : (
            <div className="mm-music-library-wrap">
              <div className="mm-music-section">
                <h3 className="mm-music-section-label">Built-in &amp; shared classicals</h3>
                <ul className="mm-music-list">
                  {allTracks.map((track) => {
                    const inToday = todaysPlaylistIds.includes(track.id)
                    const active = activeTrackId === track.id
                    const playingThis = active && isPlaying
                    const canDelete =
                      !track.isBuiltIn && (isLeader || track.id.startsWith('localtrk-'))
                    return (
                      <li key={track.id} className={`mm-music-row ${active ? 'is-playing' : ''}`}>
                        <button
                          type="button"
                          className={`mm-music-play-circle ${playingThis ? 'is-active' : ''}`}
                          onClick={() => onToggleTrack(track.id)}
                          aria-label={playingThis ? `Pause ${track.title}` : `Preview ${track.title}`}
                        >
                          {playingThis ? (
                            <Pause size={14} strokeWidth={2.2} />
                          ) : (
                            <Play size={14} strokeWidth={2.2} />
                          )}
                        </button>
                        <div className="mm-music-row-copy">
                          <span className="mm-music-row-title">{track.title}</span>
                          <span className="mm-music-row-meta">
                            {track.composer} · {track.isBuiltIn ? 'Built-in' : track.id.startsWith('localtrk-') ? 'Saved on device' : 'Shared audio'}
                          </span>
                        </div>
                        <div className="mm-music-row-actions">
                          {inToday ? (
                            <button
                              type="button"
                              className="mm-music-added-btn"
                              onClick={() => handleRemoveFromToday(track.id)}
                            >
                              In list
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="mm-music-add-btn"
                              onClick={() => handleAddToToday(track.id)}
                            >
                              <Plus size={14} />
                              <span>Today</span>
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              className="mm-music-icon-btn"
                              onClick={() => onDeleteCustomTrack(track)}
                              aria-label={`Delete ${track.title}`}
                            >
                              <Trash2 size={15} />
                            </button>
                          )}
                        </div>
                      </li>
                    )
                  })}
                </ul>
              </div>

              <form className="mm-music-form" onSubmit={handleAddSong}>
                <h3 className="mm-music-section-label">Add your own classical song</h3>
                <div className="mm-music-source-switch">
                  <button
                    type="button"
                    className={`mm-music-mode-btn ${sourceMode === 'file' ? 'is-active' : ''}`}
                    onClick={() => {
                      setSourceMode('file')
                      setFormError(null)
                    }}
                  >
                    Upload audio
                  </button>
                  <button
                    type="button"
                    className={`mm-music-mode-btn ${sourceMode === 'url' ? 'is-active' : ''}`}
                    onClick={() => {
                      setSourceMode('url')
                      setFormError(null)
                    }}
                  >
                    Paste HTTPS link
                  </button>
                </div>

                {sourceMode === 'file' ? (
                  <div className="mm-music-file-row">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="audio/mpeg,audio/mp3,audio/mp4,audio/x-m4a,audio/wav,audio/ogg,audio/webm"
                      onChange={handleFileChange}
                      hidden
                    />
                    <button
                      type="button"
                      className="mm-music-upload-btn"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <Upload size={15} />
                      <span>{selectedFile ? selectedFile.name : 'Choose MP3, M4A, or WAV (max 8 MB)'}</span>
                    </button>
                    {!isVerifiedGoogle && (
                      <p className="mm-music-hint">
                        Uploading audio files for everyone requires signing in with Google in Portal (and Storage rules enabled in Firebase Console).
                      </p>
                    )}
                  </div>
                ) : (
                  <label className="mm-music-field">
                    <span>Direct audio link (https://)</span>
                    <input
                      type="url"
                      placeholder="https://example.org/canon-in-d.mp3"
                      value={audioUrl}
                      onChange={(e) => setAudioUrl(e.target.value)}
                      required
                    />
                  </label>
                )}

                <div className="mm-music-field-grid">
                  <label className="mm-music-field">
                    <span>Song title</span>
                    <input
                      type="text"
                      placeholder="e.g. Ave Maria (Strings)"
                      maxLength={AUDIO_LIMITS.titleMaxLength}
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      required
                    />
                  </label>
                  <label className="mm-music-field">
                    <span>Composer / style</span>
                    <input
                      type="text"
                      placeholder="e.g. Schubert · Piano"
                      maxLength={AUDIO_LIMITS.composerMaxLength}
                      value={composer}
                      onChange={(e) => setComposer(e.target.value)}
                    />
                  </label>
                </div>

                <label className="mm-music-field">
                  <span>Mood</span>
                  <input
                    type="text"
                    placeholder="e.g. Quiet worship, Warm gathering"
                    maxLength={AUDIO_LIMITS.moodMaxLength}
                    value={mood}
                    onChange={(e) => setMood(e.target.value)}
                  />
                </label>

                {formError && <p className="mm-music-error">{formError}</p>}

                {submitting && (
                  <p className="mm-music-hint">
                    {progressLabel || 'Saving…'} ({progress}%)
                  </p>
                )}

                <button type="submit" className="mm-music-primary-btn" disabled={submitting}>
                  {submitting
                    ? 'Saving song…'
                    : isVerifiedGoogle
                      ? 'Add to shared classicals'
                      : "Save to this device's list"}
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
