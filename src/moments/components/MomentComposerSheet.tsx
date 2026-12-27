import { useEffect, useMemo, useRef, useState } from 'react'
import { Image as ImageIcon, Loader2, Music2, Pause, Play, Upload, Video, X } from 'lucide-react'
import { todayAddisIsoDate } from '../../data/dateUtils'
import { BUILT_IN_CLASSICAL_TRACKS, type ClassicalTrack } from '../classicalLibrary'
import { classicalPlayer } from '../classicalPlayer'
import {
  compressImageForMoment,
  isAcceptedImageFile,
  isAcceptedVideoFile,
  validateMomentDraft,
} from '../mediaUtils'
import { publishMomentToFirebase } from '../repository'
import { saveLocalMomentDraft } from '../localStore'
import {
  MOMENT_CATEGORIES,
  MOMENT_LIMITS,
  type MomentAuthorKind,
  type MomentCategory,
  type MomentMediaItem,
  type MomentRecord,
} from '../types'

interface MomentComposerSheetProps {
  open: boolean
  onClose: () => void
  onPublished: (moment: MomentRecord, savedLocallyOnly: boolean) => void
  canPublishToCloud: boolean
  defaultAuthorName?: string
  defaultFamilyLabel?: string
  authorKind: MomentAuthorKind
  authorMemberCode?: string | null
  familyOptions?: string[]
  classicalTracks?: ClassicalTrack[]
  onRequestGoogleSignIn?: () => void
}

const DEFAULT_FAMILY_OPTIONS = [
  'All Families',
  'Family 1',
  'Family 2',
  'Family 3',
  'Family 4',
  'Family 5',
  'Family 6',
  'Family 7',
  'Family 8',
  'Family 9',
]

export function MomentComposerSheet({
  open,
  onClose,
  onPublished,
  canPublishToCloud,
  defaultAuthorName = '',
  defaultFamilyLabel = 'All Families',
  authorKind,
  authorMemberCode = null,
  familyOptions,
  classicalTracks,
  onRequestGoogleSignIn,
}: MomentComposerSheetProps) {
  const [step, setStep] = useState<1 | 2>(1)
  const [mediaType, setMediaType] = useState<'photos' | 'video'>('photos')
  const [files, setFiles] = useState<File[]>([])
  const [title, setTitle] = useState('')
  const [caption, setCaption] = useState('')
  const [category, setCategory] = useState<MomentCategory>('family')
  const [eventDate, setEventDate] = useState(() => todayAddisIsoDate())
  const [familyLabel, setFamilyLabel] = useState(defaultFamilyLabel || 'All Families')
  const [authorName, setAuthorName] = useState(defaultAuthorName)
  const [selectedTrackId, setSelectedTrackId] = useState<string>('')
  const [previewingTrackId, setPreviewingTrackId] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState(0)
  const [progressLabel, setProgressLabel] = useState('')
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const songOptions = useMemo<ReadonlyArray<ClassicalTrack>>(
    () => (classicalTracks && classicalTracks.length > 0 ? classicalTracks : BUILT_IN_CLASSICAL_TRACKS),
    [classicalTracks],
  )
  const selectedTrack = useMemo(
    () => songOptions.find((t) => t.id === selectedTrackId) ?? null,
    [songOptions, selectedTrackId],
  )

  const mergedFamilies = useMemo(() => {
    const unique = new Set<string>([...(familyOptions ?? DEFAULT_FAMILY_OPTIONS)])
    if (defaultFamilyLabel) unique.add(defaultFamilyLabel)
    return Array.from(unique)
  }, [familyOptions, defaultFamilyLabel])

  const previewUrls = useMemo(
    () => files.map((file) => ({ name: file.name, url: URL.createObjectURL(file), type: file.type })),
    [files],
  )

  useEffect(() => {
    return () => {
      previewUrls.forEach((p) => URL.revokeObjectURL(p.url))
    }
  }, [previewUrls])

  useEffect(() => {
    if (open) {
      setAuthorName((prev) => prev || defaultAuthorName)
      setFamilyLabel((prev) => prev || defaultFamilyLabel || 'All Families')
      setError('')
    }
  }, [open, defaultAuthorName, defaultFamilyLabel])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, busy, onClose])

  useEffect(() => {
    return () => {
      if (previewingTrackId) {
        classicalPlayer.pause()
      }
    }
  }, [previewingTrackId])

  if (!open) return null

  const stopPreviewIfRunning = () => {
    if (previewingTrackId) {
      classicalPlayer.pause()
      setPreviewingTrackId(null)
    }
  }

  const handleCloseSheet = () => {
    stopPreviewIfRunning()
    onClose()
  }

  const handleTogglePreviewSong = () => {
    if (!selectedTrack) return
    if (previewingTrackId === selectedTrack.id && classicalPlayer.isPlaying()) {
      classicalPlayer.pause()
      setPreviewingTrackId(null)
    } else {
      const ok = classicalPlayer.play(selectedTrack)
      setPreviewingTrackId(ok ? selectedTrack.id : null)
    }
  }

  const resetForm = () => {
    stopPreviewIfRunning()
    setStep(1)
    setFiles([])
    setTitle('')
    setCaption('')
    setCategory('family')
    setEventDate(todayAddisIsoDate())
    setSelectedTrackId('')
    setError('')
    setProgress(0)
    setProgressLabel('')
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setError('')
    const selected = Array.from(e.target.files ?? [])
    // Clear input value so re-selecting the same file triggers onChange again.
    e.target.value = ''
    if (selected.length === 0) return

    if (mediaType === 'photos') {
      const capped = selected.slice(0, MOMENT_LIMITS.maxMediaItems)
      const invalidType = capped.find((f) => !isAcceptedImageFile(f))
      if (invalidType) {
        setError('Only JPG, PNG, and WebP photos are supported.')
        return
      }
      const oversize = capped.find((f) => f.size > MOMENT_LIMITS.maxPhotoFileBytes)
      if (oversize) {
        setError('Each photo must be 10 MB or smaller before compression.')
        return
      }
      setFiles(capped)
    } else {
      const clip = selected[0]
      if (!isAcceptedVideoFile(clip)) {
        setError('Only MP4, WebM, or MOV video clips are supported.')
        return
      }
      if (clip.size > MOMENT_LIMITS.maxVideoFileBytes) {
        setError('Video clip must be 25 MB or smaller.')
        return
      }
      setFiles([clip])
    }
  }

  const handleRemoveFile = (index: number) => {
    setFiles((prev) => prev.filter((_, idx) => idx !== index))
  }

  const handleNextStep = () => {
    if (files.length === 0) {
      setError(mediaType === 'photos' ? 'Choose at least 1 photo first.' : 'Choose a video clip first.')
      return
    }
    setError('')
    setStep(2)
  }

  const buildLocalDeviceMoment = async (): Promise<MomentRecord> => {
    const mediaItems: MomentMediaItem[] = []
    if (mediaType === 'photos') {
      for (let i = 0; i < files.length; i++) {
        // Compress on-device before data URL encoding so localStorage previews do not overflow.
        const compressed = await compressImageForMoment(files[i], 720)
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader()
          reader.onload = () => resolve(String(reader.result ?? ''))
          reader.onerror = () => reject(new Error('Could not read photo file.'))
          reader.readAsDataURL(compressed.blob)
        })
        mediaItems.push({
          url: dataUrl,
          alt: `${title.trim()} (${i + 1})`,
          kind: 'image',
          width: compressed.width,
          height: compressed.height,
        })
      }
    } else {
      const url = URL.createObjectURL(files[0])
      mediaItems.push({
        url,
        alt: title.trim(),
        kind: 'video',
      })
    }
    const nowMs = Date.now()
    return {
      id: `local-${nowMs.toString(36)}`,
      title: title.trim(),
      caption: caption.trim(),
      category,
      eventDate,
      familyLabel: familyLabel.trim() || 'All Families',
      authorDisplayName: authorName.trim(),
      authorKind,
      authorMemberCode: authorMemberCode ?? null,
      mediaType,
      mediaItems,
      status: 'published',
      bgTrackId: selectedTrack ? selectedTrack.id : null,
      bgTrackTitle: selectedTrack ? selectedTrack.title : null,
      viewCount: 1,
      completeCount: 0,
      rewatchCount: 0,
      skipCount: 0,
      amenCount: 0,
      loveCount: 0,
      saveCount: 0,
      reportCount: 0,
      createdAtMs: nowMs,
      updatedAtMs: nowMs,
    }
  }

  const handleSubmit = async (mode: 'cloud' | 'local') => {
    const check = validateMomentDraft({
      title,
      caption,
      category,
      eventDate,
      familyLabel,
      authorDisplayName: authorName,
      mediaType,
      fileCount: files.length,
      videoSizeBytes: mediaType === 'video' ? files[0]?.size : undefined,
    })
    if (!check.valid) {
      setError(check.errors[0])
      return
    }

    setBusy(true)
    setError('')
    try {
      if (mode === 'cloud') {
        const created = await publishMomentToFirebase({
          title,
          caption,
          category,
          eventDate,
          familyLabel,
          authorDisplayName: authorName,
          authorKind,
          authorMemberCode,
          mediaType,
          files,
          bgTrackId: selectedTrack ? selectedTrack.id : null,
          bgTrackTitle: selectedTrack ? selectedTrack.title : null,
          onProgress: (pct, label) => {
            setProgress(pct)
            setProgressLabel(label)
          },
        })
        resetForm()
        onPublished(created, false)
        onClose()
      } else {
        setProgress(50)
        setProgressLabel('Saving preview to this device…')
        const localMoment = await buildLocalDeviceMoment()
        if (mediaType === 'photos') {
          saveLocalMomentDraft(localMoment)
        }
        resetForm()
        onPublished(localMoment, true)
        onClose()
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not publish this moment. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      className="mm-sheet-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="mm-composer-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) handleCloseSheet()
      }}
    >
      <div className="mm-sheet">
        <div className="mm-sheet-handle" aria-hidden="true" />
        <header className="mm-sheet-header">
          <div>
            <h2 id="mm-composer-title" className="mm-sheet-title">
              Post a Moment
            </h2>
            <p className="mm-sheet-sub">
              Step {step} of 2 · {step === 1 ? 'Choose photos or a short clip' : 'Add title and details'}
            </p>
          </div>
          <button
            type="button"
            className="mm-icon-btn-light"
            onClick={handleCloseSheet}
            disabled={busy}
            aria-label="Close composer"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </header>

        <div className="mm-sheet-body">
          {step === 1 ? (
            <>
              <div className="mm-segmented" role="tablist" aria-label="Media format">
                <button
                  type="button"
                  role="tab"
                  aria-selected={mediaType === 'photos'}
                  className={`mm-seg-btn ${mediaType === 'photos' ? 'mm-seg-active' : ''}`}
                  onClick={() => {
                    setMediaType('photos')
                    setFiles([])
                    setError('')
                  }}
                >
                  <ImageIcon size={16} aria-hidden="true" />
                  <span>Photos (1–8)</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mediaType === 'video'}
                  className={`mm-seg-btn ${mediaType === 'video' ? 'mm-seg-active' : ''}`}
                  onClick={() => {
                    setMediaType('video')
                    setFiles([])
                    setError('')
                  }}
                >
                  <Video size={16} aria-hidden="true" />
                  <span>Short Video (≤ 25 MB)</span>
                </button>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept={mediaType === 'photos' ? 'image/jpeg,image/png,image/webp' : 'video/mp4,video/webm,video/quicktime'}
                multiple={mediaType === 'photos'}
                onChange={handleFileChange}
                className="ls-sr-only"
                aria-label={mediaType === 'photos' ? 'Select photos' : 'Select short video'}
              />

              <button
                type="button"
                className="mm-upload-drop"
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload size={22} aria-hidden="true" />
                <strong>
                  {files.length > 0
                    ? mediaType === 'photos'
                      ? `${files.length} photo${files.length === 1 ? '' : 's'} selected — tap to change`
                      : `${files[0].name} — tap to change`
                    : mediaType === 'photos'
                      ? 'Choose up to 8 fellowship photos'
                      : 'Choose 1 short vertical video clip'}
                </strong>
                <span>
                  {mediaType === 'photos'
                    ? 'Auto-compressed on your phone for fast campus loading.'
                    : 'MP4, WebM, or MOV · 25 MB maximum.'}
                </span>
              </button>

              {previewUrls.length > 0 ? (
                <div className="mm-preview-grid">
                  {previewUrls.map((item, idx) => (
                    <div key={`${item.name}-${idx}`} className="mm-preview-thumb">
                      {item.type.startsWith('video/') ? (
                        <video src={item.url} muted playsInline />
                      ) : (
                        <img src={item.url} alt={`Selected slide ${idx + 1}`} />
                      )}
                      <button
                        type="button"
                        className="mm-preview-remove"
                        onClick={() => handleRemoveFile(idx)}
                        aria-label={`Remove item ${idx + 1}`}
                      >
                        <X size={13} aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>
              ) : null}
            </>
          ) : (
            <div className="mm-form-stack">
              <label className="mm-field">
                <span>Title</span>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  maxLength={MOMENT_LIMITS.titleMaxLength}
                  placeholder="e.g. Friday Evening Worship"
                  required
                />
              </label>

              <label className="mm-field">
                <span>Caption</span>
                <textarea
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  maxLength={MOMENT_LIMITS.captionMaxLength}
                  rows={3}
                  placeholder="Share a short reflection or thank-you note…"
                />
              </label>

              <div className="mm-field-row">
                <label className="mm-field">
                  <span>Category</span>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as MomentCategory)}
                  >
                    {MOMENT_CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="mm-field">
                  <span>Event date</span>
                  <input
                    type="date"
                    value={eventDate}
                    onChange={(e) => setEventDate(e.target.value)}
                  />
                </label>
              </div>

              <div className="mm-field-row">
                <label className="mm-field">
                  <span>Your display name</span>
                  <input
                    type="text"
                    value={authorName}
                    onChange={(e) => setAuthorName(e.target.value)}
                    maxLength={MOMENT_LIMITS.authorDisplayNameMaxLength}
                    placeholder="First name or team"
                    required
                  />
                </label>

                <label className="mm-field">
                  <span>Family group</span>
                  <select value={familyLabel} onChange={(e) => setFamilyLabel(e.target.value)}>
                    {mergedFamilies.map((fam) => (
                      <option key={fam} value={fam}>
                        {fam}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="mm-field">
                <span>
                  <Music2 size={13} aria-hidden="true" style={{ verticalAlign: '-2px', marginRight: 5 }} />
                  Background song (optional)
                </span>
                <div className="mm-song-row">
                  <select
                    value={selectedTrackId}
                    onChange={(e) => {
                      stopPreviewIfRunning()
                      setSelectedTrackId(e.target.value)
                    }}
                  >
                    <option value="">No background music</option>
                    {songOptions.map((track) => (
                      <option key={track.id} value={track.id}>
                        {track.title} — {track.composer}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="mm-song-preview-btn"
                    onClick={handleTogglePreviewSong}
                    disabled={!selectedTrack}
                    aria-label={
                      previewingTrackId === selectedTrackId && selectedTrackId
                        ? 'Stop song preview'
                        : 'Preview selected song'
                    }
                  >
                    {previewingTrackId === selectedTrackId && selectedTrackId ? (
                      <>
                        <Pause size={14} aria-hidden="true" />
                        <span>Stop</span>
                      </>
                    ) : (
                      <>
                        <Play size={14} aria-hidden="true" />
                        <span>Preview</span>
                      </>
                    )}
                  </button>
                </div>
              </label>

              <p className="mm-privacy-note">
                Only your display name and optional family label are shown. Phone numbers, emails,
                and 3-digit IDs are never published.
              </p>

              {!canPublishToCloud ? (
                <div className="mm-cloud-notice">
                  <p>
                    Sign in once with Google to share this moment with the entire fellowship, or
                    preview it on this device right now.
                  </p>
                  {onRequestGoogleSignIn ? (
                    <button
                      type="button"
                      className="mm-btn-text"
                      onClick={() => {
                        onClose()
                        onRequestGoogleSignIn()
                      }}
                    >
                      Open Portal to sign in with Google
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>
          )}

          {error ? (
            <p className="mm-error-text" role="alert">
              {error}
            </p>
          ) : null}

          {busy ? (
            <div className="mm-progress-wrap" aria-live="polite">
              <div className="mm-progress-track">
                <div className="mm-progress-fill" style={{ width: `${Math.max(4, progress)}%` }} />
              </div>
              <span className="ls-mono">
                <Loader2 size={14} className="mm-spin" aria-hidden="true" /> {progressLabel} {progress}%
              </span>
            </div>
          ) : null}
        </div>

        <footer className="mm-sheet-footer">
          {step === 1 ? (
            <>
              <button type="button" className="mm-btn-secondary" onClick={handleCloseSheet}>
                Cancel
              </button>
              <button type="button" className="mm-btn-primary" onClick={handleNextStep}>
                Continue
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="mm-btn-secondary"
                disabled={busy}
                onClick={() => setStep(1)}
              >
                Back
              </button>
              {canPublishToCloud ? (
                <button
                  type="button"
                  className="mm-btn-primary"
                  disabled={busy}
                  onClick={() => void handleSubmit('cloud')}
                >
                  {busy ? 'Publishing…' : 'Publish Moment'}
                </button>
              ) : (
                <button
                  type="button"
                  className="mm-btn-primary"
                  disabled={busy}
                  onClick={() => void handleSubmit('local')}
                >
                  {busy ? 'Saving…' : 'Preview on Device'}
                </button>
              )}
            </>
          )}
        </footer>
      </div>
    </div>
  )
}
