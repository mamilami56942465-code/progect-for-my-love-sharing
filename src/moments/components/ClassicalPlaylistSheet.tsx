import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  Disc3,
  Info,
  Music2,
  Pause,
  Play,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import {
  AMHARIC_SUBMISSION_TEMPLATES,
  AUDIO_LIMITS,
  BUILT_IN_CLASSICAL_TRACKS,
  filterMusicTracks,
  isAcceptedAudioFile,
  LICENSE_STATUS_META,
  MUSIC_CATEGORIES,
  MUSIC_LANGUAGES,
  resolveTrackById,
  type ClassicalTrack,
  type MusicCategory,
  type MusicLanguage,
  type MusicLicenseStatus,
} from '../classicalLibrary'
import { extractUserFacingError } from '../../firebase/errorHandler'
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
  onOpenAudioPage?: (trackId: string) => void
  onToast: (message: string) => void
}

type SheetTab = 'today' | 'library' | 'submit'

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
  onOpenAudioPage,
  onToast,
}: ClassicalPlaylistSheetProps) {
  const [tab, setTab] = useState<SheetTab>('library')
  const [searchQuery, setSearchQuery] = useState('')
  const [categoryFilter, setCategoryFilter] = useState<MusicCategory | 'all'>('all')
  const [languageFilter, setLanguageFilter] = useState<MusicLanguage | 'all'>('all')
  const [showLicenseGuide, setShowLicenseGuide] = useState(false)

  const [title, setTitle] = useState('')
  const [composer, setComposer] = useState('')
  const [mood, setMood] = useState('Worshipful & uplifting')
  const [category, setCategory] = useState<MusicCategory>('worship')
  const [language, setLanguage] = useState<MusicLanguage>('amharic')
  const [licenseStatus, setLicenseStatus] = useState<MusicLicenseStatus>('artist-direct')
  const [rightsConfirmed, setRightsConfirmed] = useState(false)
  const [rightsNote, setRightsNote] = useState('')
  const [sourceMode, setSourceMode] = useState<'url' | 'file'>('url')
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

  const allTracks: ClassicalTrack[] = useMemo(
    () => [...customTracks, ...BUILT_IN_CLASSICAL_TRACKS],
    [customTracks],
  )

  const filteredTracks = useMemo(
    () =>
      filterMusicTracks(allTracks, {
        query: searchQuery,
        category: categoryFilter,
        language: languageFilter,
      }),
    [allTracks, searchQuery, categoryFilter, languageFilter],
  )

  if (!open) return null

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
    onToast("Added to Today's List.")
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormError(null)
    const file = e.target.files?.[0] ?? null
    e.target.value = ''
    if (!file) return
    if (!isAcceptedAudioFile(file)) {
      setFormError('Choose an MP3, M4A, AAC, WAV, OGG, or WebM audio file.')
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
    setMood('Worshipful & uplifting')
    setRightsConfirmed(false)
    setRightsNote('')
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
    if (!rightsConfirmed) {
      setFormError('Please confirm that you have permission to share this recording.')
      return
    }

    if (sourceMode === 'url') {
      const trimmedUrl = audioUrl.trim()
      if (!/^https:\/\/[^\s]+$/i.test(trimmedUrl)) {
        setFormError('Paste a valid direct https:// audio link (MP3, M4A, OGG, or WAV).')
        return
      }
      if (isVerifiedGoogle) {
        setSubmitting(true)
        try {
          const saved = await addCustomClassicalTrackToCloud({
            title: cleanTitle,
            composer,
            mood,
            category,
            language,
            licenseStatus,
            rightsConfirmed,
            rightsNote,
            addedByName: defaultAuthorName,
            audioUrl: trimmedUrl,
            onProgress: (pct, lbl) => {
              setProgress(pct)
              setProgressLabel(lbl)
            },
          })
          onAddCustomTrack(saved, true)
          resetForm()
          setTab('library')
          onToast('Authorized song added for everyone.')
        } catch (err) {
          setFormError(extractUserFacingError(err))
        } finally {
          setSubmitting(false)
        }
      } else {
        const localTrack: ClassicalTrack = {
          id: `localtrk-${Date.now().toString(36)}`,
          title: cleanTitle.slice(0, AUDIO_LIMITS.titleMaxLength),
          composer: (composer.trim() || 'Ministry Artist').slice(0, AUDIO_LIMITS.composerMaxLength),
          mood: (mood.trim() || 'Worshipful').slice(0, AUDIO_LIMITS.moodMaxLength),
          category,
          language,
          licenseStatus,
          rightsConfirmed,
          rightsNote: rightsNote.trim() || null,
          source: 'audio',
          audioUrl: trimmedUrl,
          addedByName: defaultAuthorName || 'This device',
          isBuiltIn: false,
          createdAtMs: Date.now(),
        }
        onAddCustomTrack(localTrack, false)
        resetForm()
        setTab('library')
        onToast('Saved to this device. Sign in to share with everyone.')
      }
      return
    }

    // File upload mode
    if (!selectedFile) {
      setFormError('Choose an audio file or switch to Authorized HTTPS Link.')
      return
    }
    if (!isVerifiedGoogle) {
      setFormError(
        'Sign in with your email account first, or use an authorized HTTPS link (recommended while free-tier Storage is off).',
      )
      return
    }
    setSubmitting(true)
    try {
      const saved = await addCustomClassicalTrackToCloud({
        title: cleanTitle,
        composer,
        mood,
        category,
        language,
        licenseStatus,
        rightsConfirmed,
        rightsNote,
        addedByName: defaultAuthorName,
        audioFile: selectedFile,
        onProgress: (pct, lbl) => {
          setProgress(pct)
          setProgressLabel(lbl)
        },
      })
      onAddCustomTrack(saved, true)
      resetForm()
      setTab('library')
      onToast('Authorized song uploaded to the shared library.')
    } catch (err) {
      setFormError(extractUserFacingError(err))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      className="mm-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Music Library"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="mm-music-sheet">
        <div className="mm-music-head">
          <div className="mm-music-head-copy">
            <h2 className="mm-music-title">
              <Music2 size={18} strokeWidth={2} />
              <span>Music Library</span>
            </h2>
            <p className="mm-music-subtitle">
              Authorized worship, Amharic mezmur submissions &amp; built-in instrumentals.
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
            aria-selected={tab === 'library'}
            className={`mm-music-tab ${tab === 'library' ? 'is-active' : ''}`}
            onClick={() => setTab('library')}
          >
            Browse ({allTracks.length})
          </button>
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
            aria-selected={tab === 'submit'}
            className={`mm-music-tab ${tab === 'submit' ? 'is-active' : ''}`}
            onClick={() => setTab('submit')}
          >
            Submit Song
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
                  <p>No songs in Today&apos;s List yet.</p>
                  <button
                    type="button"
                    className="mm-music-primary-btn"
                    onClick={() => setTab('library')}
                  >
                    Browse Music Library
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
                Includes 6 original Ethiopian Qenet (ትዝታ, አምባሰል, ባቲ, አንቺሆዬ) worship instrumentals plus classical piano — 0 KB data. Rights-verified Amharic gospel songs stream cleanly over HTTPS.
              </p>
            </>
          ) : tab === 'library' ? (
            <div className="mm-music-library-wrap">
              <div className="ls-music-search">
                <Search size={15} />
                <input
                  type="text"
                  placeholder="Search title, artist, Amharic, worship…"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
                {searchQuery && (
                  <button
                    type="button"
                    className="ls-icon-mini"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear search"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>

              <div className="ls-filter-chips" role="group" aria-label="Music category filter">
                <button
                  type="button"
                  className={`ls-filter-chip ${categoryFilter === 'all' ? 'is-active' : ''}`}
                  onClick={() => setCategoryFilter('all')}
                >
                  All
                </button>
                {MUSIC_CATEGORIES.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className={`ls-filter-chip ${categoryFilter === c.id ? 'is-active' : ''}`}
                    onClick={() => setCategoryFilter(c.id)}
                  >
                    {c.label}
                  </button>
                ))}
              </div>

              <div className="ls-lang-filter-row">
                <select
                  className="ls-compact-select"
                  value={languageFilter}
                  aria-label="Filter by language"
                  onChange={(e) => setLanguageFilter(e.target.value as MusicLanguage | 'all')}
                >
                  <option value="all">All languages</option>
                  {MUSIC_LANGUAGES.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="ls-link-btn"
                  onClick={() => setShowLicenseGuide((v) => !v)}
                >
                  <Info size={13} />
                  <span>{showLicenseGuide ? 'Hide licensing info' : 'About Amharic gospel rights'}</span>
                </button>
              </div>

              {showLicenseGuide && (
                <div className="ls-license-guide">
                  <strong>Honest Music Licensing Status</strong>
                  <p>
                    <strong>Ready right now:</strong> 6 original Ethiopian Qenet worship instrumentals
                    (Tizita, Ambassel, Bati, Anchihoye, Morning Grace, Fellowship Pad) + 6 classical
                    piano pieces + any recordings directly authorized by Ethiopian Christian artists,
                    choirs, or worship ministries.
                  </p>
                  <p>
                    <strong>Why commercial Amharic hits are not pre-loaded:</strong> Spotify, Apple
                    Music, and YouTube terms strictly forbid ripping or extracting copyrighted songs
                    for Stories &amp; Reels. Ethiopian gospel platforms (such as Zemare or Hasset)
                    require direct artist or label licensing agreements.
                  </p>
                  <p>
                    Use the <strong>Submit Song</strong> tab (with 1-tap choir, worship team, and
                    artist templates) to add rights-verified Amharic, Afaan Oromo, Tigrinya, or
                    English gospel recordings.
                  </p>
                </div>
              )}

              <div className="mm-music-section">
                {filteredTracks.length === 0 ? (
                  <div className="mm-music-empty">
                    <p>No songs match your filters yet.</p>
                    <button
                      type="button"
                      className="mm-music-primary-btn"
                      onClick={() => {
                        setTab('submit')
                      }}
                    >
                      Submit an authorized song
                    </button>
                  </div>
                ) : (
                  <ul className="mm-music-list">
                    {filteredTracks.map((track) => {
                      const inToday = todaysPlaylistIds.includes(track.id)
                      const active = activeTrackId === track.id
                      const playingThis = active && isPlaying
                      const canDelete =
                        !track.isBuiltIn && (isLeader || track.id.startsWith('localtrk-'))
                      const license =
                        LICENSE_STATUS_META[
                          track.licenseStatus ?? (track.isBuiltIn ? 'built-in' : 'authorized-community')
                        ]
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
                            <span className="mm-music-row-meta">{track.composer}</span>
                            <div className="ls-track-meta-badges">
                              <span className={`ls-license-badge tone-${license.tone}`}>
                                <ShieldCheck size={11} />
                                {track.isEthiopianQenet ? 'Original Qenet Instrumental' : license.label}
                              </span>
                              {track.qenetStyle && (
                                <span className="ls-qenet-tag">{track.qenetStyle}</span>
                              )}
                            </div>
                          </div>
                          <div className="mm-music-row-actions">
                            {onOpenAudioPage && (
                              <button
                                type="button"
                                className="mm-music-icon-btn"
                                onClick={() => onOpenAudioPage(track.id)}
                                title="Open Audio Page"
                                aria-label={`Open audio page for ${track.title}`}
                              >
                                <Disc3 size={15} />
                              </button>
                            )}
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
                                <span>List</span>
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
                )}
              </div>
            </div>
          ) : (
            <form className="mm-music-form" onSubmit={handleAddSong}>
              <h3 className="mm-music-section-label">Submit Rights-Verified Music</h3>
              <p className="mm-music-hint">
                Artists, choirs, and worship ministries can share Amharic, Afaan Oromo, Tigrinya, or
                English gospel songs here by hosting the MP3/M4A file on GitHub Releases,
                Archive.org, or your own HTTPS server and confirming permission below.
              </p>

              <div className="ls-template-row" role="group" aria-label="Quick submission templates">
                <span className="ls-template-label">Quick fill:</span>
                {AMHARIC_SUBMISSION_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    className="ls-filter-chip"
                    onClick={() => {
                      if (tpl.composer) setComposer(tpl.composer)
                      setCategory(tpl.category)
                      setLanguage(tpl.language)
                      setLicenseStatus(tpl.licenseStatus)
                      setMood(tpl.mood)
                      setRightsNote(tpl.rightsNote)
                      setFormError(null)
                    }}
                  >
                    {tpl.label}
                  </button>
                ))}
              </div>

              <div className="mm-music-source-switch">
                <button
                  type="button"
                  className={`mm-music-mode-btn ${sourceMode === 'url' ? 'is-active' : ''}`}
                  onClick={() => {
                    setSourceMode('url')
                    setFormError(null)
                  }}
                >
                  HTTPS audio link (Free)
                </button>
                <button
                  type="button"
                  className={`mm-music-mode-btn ${sourceMode === 'file' ? 'is-active' : ''}`}
                  onClick={() => {
                    setSourceMode('file')
                    setFormError(null)
                  }}
                >
                  Upload file
                </button>
              </div>

              {sourceMode === 'file' ? (
                <div className="mm-music-file-row">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="audio/mpeg,audio/mp3,audio/mp4,audio/x-m4a,audio/aac,audio/wav,audio/ogg,audio/webm"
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
                  <p className="mm-music-hint">
                    Note: Direct file uploads require Firebase Storage (currently inactive on the
                    free zero-card plan). Use <strong>HTTPS audio link</strong> for free sharing
                    today.
                  </p>
                </div>
              ) : (
                <label className="mm-music-field">
                  <span>Direct audio link (https://)</span>
                  <input
                    type="url"
                    placeholder="https://github.com/your-team/songs/releases/download/v1/song.mp3"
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
                    placeholder="e.g. Choir Worship (Live)"
                    maxLength={AUDIO_LIMITS.titleMaxLength}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    required
                  />
                </label>
                <label className="mm-music-field">
                  <span>Artist / choir / ministry</span>
                  <input
                    type="text"
                    placeholder="e.g. Campus Worship Team"
                    maxLength={AUDIO_LIMITS.composerMaxLength}
                    value={composer}
                    onChange={(e) => setComposer(e.target.value)}
                    required
                  />
                </label>
              </div>

              <div className="mm-music-field-grid">
                <label className="mm-music-field">
                  <span>Category</span>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as MusicCategory)}
                  >
                    {MUSIC_CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label} ({c.amharic})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="mm-music-field">
                  <span>Language</span>
                  <select
                    value={language}
                    onChange={(e) => setLanguage(e.target.value as MusicLanguage)}
                  >
                    {MUSIC_LANGUAGES.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="mm-music-field-grid">
                <label className="mm-music-field">
                  <span>Permission / license type</span>
                  <select
                    value={licenseStatus}
                    onChange={(e) => setLicenseStatus(e.target.value as MusicLicenseStatus)}
                  >
                    <option value="artist-direct">Direct Artist Permission</option>
                    <option value="authorized-community">Fellowship / Choir Recording</option>
                    <option value="public-domain">Public Domain Hymn</option>
                  </select>
                </label>
                <label className="mm-music-field">
                  <span>Mood</span>
                  <input
                    type="text"
                    placeholder="e.g. Quiet worship, Joyful praise"
                    maxLength={AUDIO_LIMITS.moodMaxLength}
                    value={mood}
                    onChange={(e) => setMood(e.target.value)}
                  />
                </label>
              </div>

              <label className="mm-music-field">
                <span>Attribution / permission note (optional)</span>
                <input
                  type="text"
                  placeholder="e.g. Recorded by AMUECSF Choir, shared with leader approval"
                  maxLength={AUDIO_LIMITS.rightsNoteMaxLength}
                  value={rightsNote}
                  onChange={(e) => setRightsNote(e.target.value)}
                />
              </label>

              <label className="ls-rights-checkbox">
                <input
                  type="checkbox"
                  checked={rightsConfirmed}
                  onChange={(e) => setRightsConfirmed(e.target.checked)}
                />
                <span>
                  I confirm that I own this recording or have written permission from the
                  artist/ministry to share it on Love Sharing (no pirated or scraped tracks).
                </span>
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
                    ? 'Submit to Shared Library'
                    : "Save to this device's list"}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  )
}

