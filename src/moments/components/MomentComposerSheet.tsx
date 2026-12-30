import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Image as ImageIcon,
  Link2,
  Loader2,
  Music2,
  Pause,
  Play,
  Plus,
  Search,
  Settings2,
  Sparkles,
  Upload,
  Video,
  X,
} from 'lucide-react'
import { todayAddisIsoDate } from '../../data/dateUtils'
import {
  BUILT_IN_CLASSICAL_TRACKS,
  filterMusicTracks,
  formatClipRange,
  formatTimeSec,
  MUSIC_CATEGORIES,
  type ClassicalTrack,
  type MusicCategory,
  type MusicLanguage,
} from '../classicalLibrary'
import { classicalPlayer } from '../classicalPlayer'
import {
  compressImageForMoment,
  deriveTitleFromCaption,
  formatBytesLabel,
  isAcceptedImageFile,
  isAcceptedVideoFile,
  reorderItems,
  validateMomentDraft,
} from '../mediaUtils'
import { extractUserFacingError } from '../../firebase/errorHandler'
import { publishMomentToFirebase } from '../repository'
import { saveLocalMomentDraft } from '../localStore'
import { checkFirebaseStorageAvailability } from '../storageStatus'
import {
  buildYouTubeEmbedUrl,
  extractVideoHighlightFrames,
  extractYouTubeVideoId,
  normalizeSmartVideoUrl,
  uploadVideoToCloudinary,
  type VideoHostConfig,
} from '../videoHost'
import { loadVideoHostConfig } from '../videoHostRepository'
import { VideoHostSetupModal } from './VideoHostSetupModal'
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
  initialTrackId?: string | null
  onOpenMusicLibrary?: () => void
  onRequestGoogleSignIn?: () => void
  authError?: string
  isLeader?: boolean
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
  initialTrackId = null,
  onOpenMusicLibrary,
  onRequestGoogleSignIn,
  authError = '',
  isLeader = false,
}: MomentComposerSheetProps) {
  const [step, setStep] = useState<1 | 2>(1)
  const [mediaType, setMediaType] = useState<'photos' | 'video'>('photos')
  const [videoSource, setVideoSource] = useState<'upload' | 'link'>('link')
  const [videoUrl, setVideoUrl] = useState('')
  const [storageStatus, setStorageStatus] = useState<'idle' | 'checking' | 'available' | 'unavailable'>('idle')
  const [videoHostConfig, setVideoHostConfig] = useState<VideoHostConfig | null>(null)
  const [videoHostChecked, setVideoHostChecked] = useState(false)
  const [hostSetupOpen, setHostSetupOpen] = useState(false)
  const [extractingFrames, setExtractingFrames] = useState(false)
  const [extractNote, setExtractNote] = useState<string | null>(null)
  const [files, setFiles] = useState<File[]>([])
  const [previewSlideIdx, setPreviewSlideIdx] = useState(0)
  const [title, setTitle] = useState('')
  const [caption, setCaption] = useState('')
  const [category, setCategory] = useState<MomentCategory>('family')
  const [eventDate, setEventDate] = useState(() => todayAddisIsoDate())
  const [familyLabel, setFamilyLabel] = useState(defaultFamilyLabel || 'All Families')
  const [authorName, setAuthorName] = useState(defaultAuthorName)
  const [selectedTrackId, setSelectedTrackId] = useState<string>('')
  const [clipStartSec, setClipStartSec] = useState(0)
  const [clipDurationSec, setClipDurationSec] = useState(15)
  const [musicSearch, setMusicSearch] = useState('')
  const [musicCat, setMusicCat] = useState<MusicCategory | 'all'>('all')
  const [musicLang, setMusicLang] = useState<MusicLanguage | 'all'>('all')
  const [previewingTrackId, setPreviewingTrackId] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [canCancelUpload, setCanCancelUpload] = useState(false)
  const [progress, setProgress] = useState(0)
  const [progressLabel, setProgressLabel] = useState('')
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const highlightVideoInputRef = useRef<HTMLInputElement | null>(null)
  const uploadAbortRef = useRef<AbortController | null>(null)

  const songOptions = useMemo<ReadonlyArray<ClassicalTrack>>(
    () => (classicalTracks && classicalTracks.length > 0 ? classicalTracks : BUILT_IN_CLASSICAL_TRACKS),
    [classicalTracks],
  )
  const selectedTrack = useMemo(
    () => songOptions.find((t) => t.id === selectedTrackId) ?? null,
    [songOptions, selectedTrackId],
  )
  const filteredSongOptions = useMemo(
    () =>
      filterMusicTracks(songOptions, {
        query: musicSearch,
        category: musicCat,
        language: musicLang,
      }),
    [songOptions, musicSearch, musicCat, musicLang],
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

  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      if (!authorName) setAuthorName(defaultAuthorName)
      if (!familyLabel) setFamilyLabel(defaultFamilyLabel || 'All Families')
      if (initialTrackId) setSelectedTrackId(initialTrackId)
      setError('')
    }
  }

  useEffect(() => {
    if (!open || mediaType !== 'video') return
    if (storageStatus !== 'idle' && videoHostChecked) return
    let active = true
    void Promise.all([
      checkFirebaseStorageAvailability(),
      canPublishToCloud ? loadVideoHostConfig() : Promise.resolve(null),
    ]).then(([res, hostCfg]) => {
      if (!active) return
      setVideoHostConfig(hostCfg)
      setVideoHostChecked(true)
      const directAvailable = Boolean(hostCfg) || res.available
      setStorageStatus(res.available ? 'available' : 'unavailable')
      setVideoSource(directAvailable ? 'upload' : 'link')
    })
    return () => {
      active = false
    }
  }, [open, mediaType, storageStatus, videoHostChecked, canPublishToCloud])

  const smartLinkCheck = useMemo(() => {
    if (!videoUrl.trim()) return null
    return normalizeSmartVideoUrl(videoUrl)
  }, [videoUrl])

  const canDirectUploadVideo = Boolean(videoHostConfig) || storageStatus === 'available'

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

  const handleTogglePreviewSong = (trackToPreview?: ClassicalTrack, useClip = false) => {
    const target = trackToPreview ?? selectedTrack
    if (!target) return
    if (previewingTrackId === target.id && classicalPlayer.isPlaying()) {
      classicalPlayer.pause()
      setPreviewingTrackId(null)
    } else {
      const ok = classicalPlayer.play(
        target,
        useClip ? { startSec: clipStartSec, durationSec: clipDurationSec, loop: true } : undefined,
      )
      setPreviewingTrackId(ok ? target.id : null)
    }
  }

  const resetForm = () => {
    stopPreviewIfRunning()
    setStep(1)
    setFiles([])
    setVideoUrl('')
    setPreviewSlideIdx(0)
    setTitle('')
    setCaption('')
    setCategory('family')
    setEventDate(todayAddisIsoDate())
    setSelectedTrackId('')
    setClipStartSec(0)
    setClipDurationSec(15)
    setError('')
    setExtractNote(null)
    setProgress(0)
    setProgressLabel('')
  }

  const handleExtractHighlightsChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const clip = e.target.files?.[0]
    e.target.value = ''
    if (!clip) return
    if (!isAcceptedVideoFile(clip)) {
      setError('Only MP4, WebM, or MOV video clips are supported.')
      return
    }
    if (clip.size > MOMENT_LIMITS.maxRawVideoFileBytes) {
      setError('Choose a video clip 100 MB or smaller.')
      return
    }
    setError('')
    setExtractNote(null)
    setExtractingFrames(true)
    setProgress(8)
    setProgressLabel('Reading video from your phone…')
    try {
      const frames = await extractVideoHighlightFrames(clip, 6, (pct, label) => {
        setProgress(pct)
        setProgressLabel(label)
      })
      setMediaType('photos')
      setFiles(frames)
      setPreviewSlideIdx(0)
      setExtractNote(
        `Created ${frames.length} photo slides from your video. Edit the order, then pick music if you like.`,
      )
    } catch (err) {
      setError(extractUserFacingError(err))
    } finally {
      setExtractingFrames(false)
      setProgress(0)
      setProgressLabel('')
    }
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setError('')
    const selected = Array.from(e.target.files ?? [])
    // Clear input value so re-selecting the same file triggers onChange again.
    e.target.value = ''
    if (selected.length === 0) return

    if (mediaType === 'photos') {
      const invalidType = selected.find((f) => !isAcceptedImageFile(f))
      if (invalidType) {
        setError('Only JPG, PNG, WebP, or HEIC photos are supported.')
        return
      }
      const oversize = selected.find((f) => f.size > MOMENT_LIMITS.maxPhotoFileBytes)
      if (oversize) {
        setError('Each photo must be 20 MB or smaller before processing.')
        return
      }
      setFiles((prev) => {
        const remaining = MOMENT_LIMITS.maxMediaItems - prev.length
        if (remaining <= 0) {
          setError(`You can include up to ${MOMENT_LIMITS.maxMediaItems} photos per post.`)
          return prev
        }
        const appended = [...prev, ...selected.slice(0, remaining)]
        if (selected.length > remaining) {
          setError(`Added ${remaining} photo${remaining === 1 ? '' : 's'} (limit is ${MOMENT_LIMITS.maxMediaItems}).`)
        }
        return appended
      })
    } else {
      const clip = selected[0]
      if (!isAcceptedVideoFile(clip)) {
        setError('Only MP4, WebM, or MOV video clips are supported.')
        return
      }
      if (clip.size > MOMENT_LIMITS.maxRawVideoFileBytes) {
        setError('Choose a video clip 100 MB or smaller so your phone can shrink it safely.')
        return
      }
      setFiles([clip])
      setPreviewSlideIdx(0)
    }
  }

  const handleRemoveFile = (index: number) => {
    setFiles((prev) => {
      const next = prev.filter((_, idx) => idx !== index)
      setPreviewSlideIdx((curr) => Math.max(0, Math.min(curr, next.length - 1)))
      return next
    })
  }

  const handleMoveFile = (fromIdx: number, toIdx: number) => {
    setFiles((prev) => reorderItems(prev, fromIdx, toIdx))
    setPreviewSlideIdx(toIdx)
  }

  const handleNextStep = () => {
    if (mediaType === 'photos') {
      if (files.length === 0) {
        setError('Choose at least 1 photo first.')
        return
      }
    } else if (videoSource === 'link') {
      const checked = normalizeSmartVideoUrl(videoUrl)
      if (!checked.valid || !checked.url) {
        setError(checked.error ?? 'Paste a valid https:// video link first.')
        return
      }
    } else {
      if (!canDirectUploadVideo) {
        setError('Paste a YouTube or video link, or pick a video from your phone.')
        return
      }
      if (files.length === 0) {
        setError('Choose a video clip first.')
        return
      }
    }
    setError('')
    setPreviewSlideIdx(0)
    setStep(2)
  }

  const buildLocalDeviceMoment = async (): Promise<MomentRecord> => {
    const mediaItems: MomentMediaItem[] = []
    if (mediaType === 'photos') {
      for (let i = 0; i < files.length; i++) {
        // Keep local drafts at crisp 1600px so publishing later avoids double lossy compression.
        const compressed = await compressImageForMoment(files[i], MOMENT_LIMITS.maxPhotoDimensionPx)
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
    } else if (videoSource === 'link') {
      const checked = normalizeSmartVideoUrl(videoUrl)
      if (!checked.valid || !checked.url) {
        throw new Error(checked.error ?? 'Paste a valid https:// video link first.')
      }
      mediaItems.push({
        url: checked.url,
        ...(checked.posterUrl ? { posterUrl: checked.posterUrl } : {}),
        alt: title.trim(),
        kind: 'video',
      })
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
      bgTrackArtist: selectedTrack ? selectedTrack.composer : null,
      bgTrackStartSec: selectedTrack ? clipStartSec : null,
      bgTrackDurationSec: selectedTrack ? clipDurationSec : null,
      commentCount: 0,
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
    const usingVideoLink = mediaType === 'video' && videoSource === 'link'
    const effectiveTitle = title.trim() || deriveTitleFromCaption(caption)
    const check = validateMomentDraft({
      title: effectiveTitle,
      caption,
      category,
      eventDate,
      familyLabel,
      authorDisplayName: authorName,
      mediaType,
      fileCount: usingVideoLink ? (videoUrl.trim() ? 1 : 0) : files.length,
      videoSizeBytes:
        !usingVideoLink &&
        mediaType === 'video' &&
        files[0] &&
        files[0].size <= MOMENT_LIMITS.maxRawVideoFileBytes
          ? undefined
          : !usingVideoLink && mediaType === 'video'
            ? files[0]?.size
            : undefined,
    })
    if (!check.valid) {
      setError(check.errors[0])
      return
    }
    let normalizedLink: ReturnType<typeof normalizeSmartVideoUrl> | null = null
    if (usingVideoLink) {
      normalizedLink = normalizeSmartVideoUrl(videoUrl)
      if (!normalizedLink.valid || !normalizedLink.url) {
        setError(normalizedLink.error ?? 'Paste a valid https:// video link first.')
        return
      }
    }

    setBusy(true)
    setError('')
    try {
      if (mode === 'cloud') {
        let externalUrl = normalizedLink?.url ?? null
        let externalPosterUrl: string | null = normalizedLink?.posterUrl ?? null
        let externalDurationSec: number | null = null
        let externalWidth: number | null = null
        let externalHeight: number | null = null

        if (mediaType === 'video' && videoSource === 'upload' && videoHostConfig && files[0]) {
          const controller = new AbortController()
          uploadAbortRef.current = controller
          setCanCancelUpload(true)
          try {
            const uploaded = await uploadVideoToCloudinary(files[0], videoHostConfig, {
              onProgress: (pct, label) => {
                setProgress(pct)
                setProgressLabel(label)
              },
              signal: controller.signal,
            })
            externalUrl = uploaded.videoUrl
            externalPosterUrl = uploaded.posterUrl
            externalDurationSec = uploaded.durationSec
            externalWidth = uploaded.width
            externalHeight = uploaded.height
          } finally {
            uploadAbortRef.current = null
            setCanCancelUpload(false)
          }
        }

        const created = await publishMomentToFirebase({
          title: effectiveTitle,
          caption,
          category,
          eventDate,
          familyLabel,
          authorDisplayName: authorName,
          authorKind,
          authorMemberCode,
          mediaType,
          files: externalUrl ? [] : files,
          videoUrl: externalUrl,
          videoPosterUrl: externalPosterUrl,
          videoDurationSec: externalDurationSec,
          videoWidth: externalWidth,
          videoHeight: externalHeight,
          bgTrackId: selectedTrack ? selectedTrack.id : null,
          bgTrackTitle: selectedTrack ? selectedTrack.title : null,
          bgTrackArtist: selectedTrack ? selectedTrack.composer : null,
          bgTrackStartSec: selectedTrack ? clipStartSec : null,
          bgTrackDurationSec: selectedTrack ? clipDurationSec : null,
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
        setProgressLabel('Saving private draft on this device…')
        const localMoment = await buildLocalDeviceMoment()
        if (mediaType === 'photos' || videoSource === 'link') {
          const saved = saveLocalMomentDraft(localMoment)
          if (!saved) {
            throw new Error(
              'Device storage is full, so this private draft could not be saved. Remove an older draft or sign in with Google to publish to the shared feed.',
            )
          }
        }
        resetForm()
        onPublished(localMoment, true)
        onClose()
      }
    } catch (err) {
      setError(extractUserFacingError(err))
    } finally {
      uploadAbortRef.current = null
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
                  <span>Short Video</span>
                </button>
              </div>

              {mediaType === 'photos' ? (
                <>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
                    multiple
                    onChange={handleFileChange}
                    className="ls-sr-only"
                    aria-label="Select photos"
                  />

                  <button
                    type="button"
                    className="mm-upload-drop"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Upload size={22} aria-hidden="true" />
                    <strong>
                      {files.length > 0
                        ? `${files.length}/${MOMENT_LIMITS.maxMediaItems} photo${files.length === 1 ? '' : 's'} ready${files.length < MOMENT_LIMITS.maxMediaItems ? ' — tap to add more' : ''}`
                        : 'Select 1 to 8 photos'}
                    </strong>
                    <span>
                      Preserved up to crisp 1600px high resolution on your device (accepts raw phone
                      photos up to 20 MB) — 100% free-tier.
                    </span>
                  </button>
                  {extractNote ? (
                    <div className="mm-extract-note" role="status">
                      <Sparkles size={15} aria-hidden="true" />
                      <span>{extractNote}</span>
                    </div>
                  ) : null}
                </>
              ) : (
                <div className="mm-video-simple-stack">
                  <input
                    ref={highlightVideoInputRef}
                    type="file"
                    accept="video/mp4,video/webm,video/quicktime"
                    onChange={(e) => void handleExtractHighlightsChange(e)}
                    className="ls-sr-only"
                    aria-label="Pick a video from your phone"
                  />

                  {canDirectUploadVideo ? (
                    <>
                      <div className="mm-segmented mm-segmented-compact" role="tablist" aria-label="Video source">
                        <button
                          type="button"
                          role="tab"
                          aria-selected={videoSource === 'upload'}
                          className={`mm-seg-btn ${videoSource === 'upload' ? 'mm-seg-active' : ''}`}
                          onClick={() => {
                            setVideoSource('upload')
                            setError('')
                          }}
                        >
                          <Upload size={14} aria-hidden="true" />
                          <span>From phone</span>
                        </button>
                        <button
                          type="button"
                          role="tab"
                          aria-selected={videoSource === 'link'}
                          className={`mm-seg-btn ${videoSource === 'link' ? 'mm-seg-active' : ''}`}
                          onClick={() => {
                            setVideoSource('link')
                            setFiles([])
                            setError('')
                          }}
                        >
                          <Link2 size={14} aria-hidden="true" />
                          <span>Paste link</span>
                        </button>
                      </div>

                      {videoSource === 'upload' ? (
                        <>
                          <input
                            ref={fileInputRef}
                            type="file"
                            accept="video/mp4,video/webm,video/quicktime"
                            onChange={handleFileChange}
                            className="ls-sr-only"
                            aria-label="Choose a video"
                          />
                          <button
                            type="button"
                            className="mm-upload-drop"
                            onClick={() => fileInputRef.current?.click()}
                          >
                            <Upload size={22} aria-hidden="true" />
                            <strong>
                              {files.length > 0
                                ? `${files[0].name} (${formatBytesLabel(files[0].size)})`
                                : 'Choose a video'}
                            </strong>
                            <span>MP4, MOV, or WebM · up to 100 MB</span>
                          </button>
                        </>
                      ) : (
                        <div className="mm-video-simple-card">
                          <label htmlFor="mm-video-url-input" className="mm-video-simple-label">
                            Paste a YouTube or video link
                          </label>
                          <input
                            id="mm-video-url-input"
                            type="url"
                            inputMode="url"
                            placeholder="https://youtube.com/... or .mp4"
                            value={videoUrl}
                            onChange={(e) => {
                              setVideoUrl(e.target.value)
                              if (error) setError('')
                            }}
                          />
                          {smartLinkCheck?.valid && smartLinkCheck.url ? (
                            <p className="mm-vhost-status mm-smart-link-note">
                              <Check size={14} aria-hidden="true" />
                              <span>{smartLinkCheck.note ?? 'Ready to post.'}</span>
                            </p>
                          ) : smartLinkCheck && !smartLinkCheck.valid && videoUrl.trim().length > 8 ? (
                            <p className="mm-smart-link-warn">{smartLinkCheck.error}</p>
                          ) : (
                            <p className="mm-video-simple-hint">
                              YouTube Unlisted links are free forever.
                            </p>
                          )}
                          {smartLinkCheck?.valid && smartLinkCheck.url ? (
                            <div className="mm-video-simple-preview">
                              {(() => {
                                const ytId = extractYouTubeVideoId(smartLinkCheck.url)
                                return ytId ? (
                                  <iframe
                                    src={buildYouTubeEmbedUrl(ytId)}
                                    title="YouTube video preview"
                                    className="ls-video-embed"
                                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                                    allowFullScreen
                                    referrerPolicy="strict-origin-when-cross-origin"
                                  />
                                ) : (
                                  <video
                                    src={smartLinkCheck.url}
                                    poster={smartLinkCheck.posterUrl ?? undefined}
                                    controls
                                    muted
                                    playsInline
                                    preload="metadata"
                                  />
                                )
                              })()}
                            </div>
                          ) : null}
                        </div>
                      )}

                      {isLeader && videoHostConfig ? (
                        <button
                          type="button"
                          className="mm-video-leader-link"
                          onClick={() => setHostSetupOpen(true)}
                        >
                          <Settings2 size={13} aria-hidden="true" />
                          <span>Upload settings</span>
                        </button>
                      ) : null}
                    </>
                  ) : (
                    <>
                      <div className="mm-video-simple-card">
                        <label htmlFor="mm-video-url-input" className="mm-video-simple-label">
                          Paste a YouTube or video link
                        </label>
                        <input
                          id="mm-video-url-input"
                          type="url"
                          inputMode="url"
                          placeholder="https://youtube.com/... or .mp4"
                          value={videoUrl}
                          onChange={(e) => {
                            setVideoUrl(e.target.value)
                            if (error) setError('')
                          }}
                        />
                        {smartLinkCheck?.valid && smartLinkCheck.url ? (
                          <p className="mm-vhost-status mm-smart-link-note">
                            <Check size={14} aria-hidden="true" />
                            <span>{smartLinkCheck.note ?? 'Ready to post.'}</span>
                          </p>
                        ) : smartLinkCheck && !smartLinkCheck.valid && videoUrl.trim().length > 8 ? (
                          <p className="mm-smart-link-warn">{smartLinkCheck.error}</p>
                        ) : (
                          <p className="mm-video-simple-hint">
                            YouTube Unlisted links are free forever and play right here.
                          </p>
                        )}
                        {smartLinkCheck?.valid && smartLinkCheck.url ? (
                          <div className="mm-video-simple-preview">
                            {(() => {
                              const ytId = extractYouTubeVideoId(smartLinkCheck.url)
                              return ytId ? (
                                <iframe
                                  src={buildYouTubeEmbedUrl(ytId)}
                                  title="YouTube video preview"
                                  className="ls-video-embed"
                                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                                  allowFullScreen
                                  referrerPolicy="strict-origin-when-cross-origin"
                                />
                              ) : (
                                <video
                                  src={smartLinkCheck.url}
                                  poster={smartLinkCheck.posterUrl ?? undefined}
                                  controls
                                  muted
                                  playsInline
                                  preload="metadata"
                                />
                              )
                            })()}
                          </div>
                        ) : null}
                      </div>

                      <button
                        type="button"
                        className="mm-video-alt-btn"
                        disabled={extractingFrames}
                        onClick={() => highlightVideoInputRef.current?.click()}
                      >
                        <Video size={17} aria-hidden="true" />
                        <span className="mm-video-alt-copy">
                          <strong>
                            {extractingFrames
                              ? 'Preparing slides…'
                              : 'Or use a video from your phone'}
                          </strong>
                          <span>Turns your clip into a swipeable photo post with music.</span>
                        </span>
                      </button>

                      {isLeader ? (
                        <button
                          type="button"
                          className="mm-video-leader-link"
                          onClick={() => setHostSetupOpen(true)}
                        >
                          <Settings2 size={13} aria-hidden="true" />
                          <span>Turn on direct phone uploads</span>
                        </button>
                      ) : null}
                    </>
                  )}
                </div>
              )}

              {previewUrls.length > 0 ? (
                <div className="mm-preview-section">
                  {mediaType === 'photos' && previewUrls.length > 1 ? (
                    <p className="mm-reorder-hint">
                      Slide 1 is your cover photo. Use arrows to reorder slides.
                    </p>
                  ) : null}
                  <div className="mm-preview-grid">
                    {previewUrls.map((item, idx) => (
                      <div key={`${item.name}-${idx}`} className="mm-preview-thumb">
                        {item.type.startsWith('video/') ? (
                          <video src={item.url} muted playsInline />
                        ) : (
                          <img src={item.url} alt={`Selected slide ${idx + 1}`} />
                        )}
                        <span className="mm-preview-index ls-mono">
                          {idx === 0 && mediaType === 'photos' ? 'Cover' : idx + 1}
                        </span>
                        <button
                          type="button"
                          className="mm-preview-remove"
                          onClick={() => handleRemoveFile(idx)}
                          aria-label={`Remove item ${idx + 1}`}
                        >
                          <X size={13} aria-hidden="true" />
                        </button>
                        {mediaType === 'photos' && previewUrls.length > 1 ? (
                          <div className="mm-preview-order-controls">
                            <button
                              type="button"
                              className="mm-order-arrow"
                              disabled={idx === 0}
                              onClick={() => handleMoveFile(idx, idx - 1)}
                              aria-label={`Move photo ${idx + 1} left`}
                            >
                              <ChevronLeft size={13} aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              className="mm-order-arrow"
                              disabled={idx === previewUrls.length - 1}
                              onClick={() => handleMoveFile(idx, idx + 1)}
                              aria-label={`Move photo ${idx + 1} right`}
                            >
                              <ChevronRight size={13} aria-hidden="true" />
                            </button>
                          </div>
                        ) : null}
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </>
          ) : (
            <div className="mm-form-stack">
              {/* Live Instagram-style Multi-Slide Preview with Audio Overlay */}
              {mediaType === 'video' && videoSource === 'link' && smartLinkCheck?.valid && smartLinkCheck.url ? (
                <div className="mm-composer-hero-preview">
                  {(() => {
                    const ytId = extractYouTubeVideoId(smartLinkCheck.url)
                    return ytId ? (
                      <iframe
                        src={buildYouTubeEmbedUrl(ytId)}
                        title="YouTube video preview"
                        className="ls-video-embed"
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                        allowFullScreen
                        referrerPolicy="strict-origin-when-cross-origin"
                      />
                    ) : (
                      <>
                        <video
                          src={smartLinkCheck.url}
                          poster={smartLinkCheck.posterUrl ?? undefined}
                          controls
                          muted
                          playsInline
                          loop
                          preload="metadata"
                        />
                        <div className="mm-composer-hero-scrim" aria-hidden="true" />
                        <div className="mm-composer-hero-top">
                          {smartLinkCheck.providerLabel ?? 'Video'}
                        </div>
                      </>
                    )
                  })()}
                </div>
              ) : previewUrls.length > 0 ? (
                <div className="mm-composer-hero-preview">
                  {previewUrls[Math.min(previewSlideIdx, previewUrls.length - 1)].type.startsWith('video/') ? (
                    <video
                      src={previewUrls[Math.min(previewSlideIdx, previewUrls.length - 1)].url}
                      muted
                      playsInline
                      loop
                      autoPlay
                    />
                  ) : (
                    <img
                      src={previewUrls[Math.min(previewSlideIdx, previewUrls.length - 1)].url}
                      alt={`Post slide ${previewSlideIdx + 1} preview`}
                      className={previewingTrackId ? 'is-breathing' : ''}
                    />
                  )}
                  <div className="mm-composer-hero-scrim" aria-hidden="true" />
                  <div className="mm-composer-hero-top">
                    {mediaType === 'photos' && previewUrls.length > 1
                      ? `${Math.min(previewSlideIdx, previewUrls.length - 1) + 1}/${previewUrls.length}`
                      : mediaType === 'video'
                        ? 'Video clip'
                        : 'Photo post'}
                  </div>
                  {mediaType === 'photos' && previewUrls.length > 1 ? (
                    <>
                      {previewSlideIdx > 0 ? (
                        <button
                          type="button"
                          className="ig-carousel-arrow is-prev"
                          onClick={() => setPreviewSlideIdx((i) => Math.max(0, i - 1))}
                          aria-label="Preview previous slide"
                        >
                          <ChevronLeft size={16} aria-hidden="true" />
                        </button>
                      ) : null}
                      {previewSlideIdx < previewUrls.length - 1 ? (
                        <button
                          type="button"
                          className="ig-carousel-arrow is-next"
                          onClick={() => setPreviewSlideIdx((i) => Math.min(previewUrls.length - 1, i + 1))}
                          aria-label="Preview next slide"
                        >
                          <ChevronRight size={16} aria-hidden="true" />
                        </button>
                      ) : null}
                      <div className="ig-detail-dots" aria-hidden="true">
                        {previewUrls.map((_, i) => (
                          <span
                            key={i}
                            className={`ig-dot ${i === previewSlideIdx ? 'is-active' : ''}`}
                          />
                        ))}
                      </div>
                    </>
                  ) : null}
                  {selectedTrack ? (
                    <button
                      type="button"
                      className={`ig-audio-overlay-pill is-composer ${previewingTrackId === selectedTrack.id ? 'is-playing' : ''}`}
                      onClick={() => handleTogglePreviewSong(selectedTrack)}
                      aria-label={
                        previewingTrackId === selectedTrack.id
                          ? `Pause ${selectedTrack.title}`
                          : `Preview ${selectedTrack.title}`
                      }
                    >
                      {previewingTrackId === selectedTrack.id ? (
                        <span className="ig-eq-bars" aria-hidden="true">
                          <i />
                          <i />
                          <i />
                        </span>
                      ) : (
                        <Music2 size={13} strokeWidth={2.2} aria-hidden="true" />
                      )}
                      <span>{selectedTrack.title}</span>
                    </button>
                  ) : null}
                </div>
              ) : null}

              <label className="mm-field">
                <span>Title (optional — auto-filled from caption)</span>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  maxLength={MOMENT_LIMITS.titleMaxLength}
                  placeholder="e.g. Friday Evening Worship"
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

              <div className="mm-music-picker">
                <div className="mm-music-picker-head">
                  <span className="mm-music-picker-title">
                    <Music2 size={14} aria-hidden="true" />
                    <span>Add Music</span>
                  </span>
                  <div className="mm-music-picker-head-actions">
                    {selectedTrackId ? (
                      <button
                        type="button"
                        className="ig-clear-link"
                        onClick={() => {
                          stopPreviewIfRunning()
                          setSelectedTrackId('')
                        }}
                      >
                        Remove
                      </button>
                    ) : null}
                    {onOpenMusicLibrary ? (
                      <button
                        type="button"
                        className="mm-picker-add-link"
                        onClick={() => {
                          stopPreviewIfRunning()
                          onOpenMusicLibrary()
                        }}
                      >
                        <Plus size={13} aria-hidden="true" />
                        <span>Add song</span>
                      </button>
                    ) : null}
                  </div>
                </div>

                <div className="ls-music-search">
                  <Search size={14} />
                  <input
                    type="text"
                    placeholder="Search title, artist, or language…"
                    value={musicSearch}
                    onChange={(e) => setMusicSearch(e.target.value)}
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
                    className={`ls-filter-chip ${musicCat === 'all' && musicLang === 'all' ? 'is-active' : ''}`}
                    onClick={() => {
                      setMusicCat('all')
                      setMusicLang('all')
                    }}
                  >
                    All
                  </button>
                  {MUSIC_CATEGORIES.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      className={`ls-filter-chip ${musicCat === c.id ? 'is-active' : ''}`}
                      onClick={() => setMusicCat(c.id)}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>

                {selectedTrack && (
                  <div className="ls-selected-track-card">
                    <div className="ls-selected-track-info">
                      <strong>{selectedTrack.title}</strong>
                      <span>
                        {selectedTrack.composer}
                        {formatClipRange(clipStartSec, clipDurationSec)
                          ? ` · ${formatClipRange(clipStartSec, clipDurationSec)}`
                          : ''}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="ls-icon-mini"
                      onClick={() => handleTogglePreviewSong(selectedTrack, true)}
                      aria-label="Preview selected clip"
                    >
                      {previewingTrackId === selectedTrack.id ? <Pause size={15} /> : <Play size={15} />}
                    </button>
                    <div className="ls-clip-sliders">
                      <label>
                        <span>Start: {formatTimeSec(clipStartSec)}</span>
                        <input
                          type="range"
                          min={0}
                          max={Math.max(0, (selectedTrack.durationSec ?? 60) - 5)}
                          value={clipStartSec}
                          onChange={(e) => setClipStartSec(Number(e.target.value))}
                        />
                      </label>
                      <label>
                        <span>Clip length: {clipDurationSec}s</span>
                        <input
                          type="range"
                          min={5}
                          max={60}
                          value={clipDurationSec}
                          onChange={(e) => setClipDurationSec(Number(e.target.value))}
                        />
                      </label>
                    </div>
                  </div>
                )}

                <div className="mm-music-picker-list" role="listbox" aria-label="Choose background music">
                  {filteredSongOptions.length === 0 ? (
                    <p className="ls-empty-tracks">No matching songs yet. Tap Add song above.</p>
                  ) : (
                    filteredSongOptions.map((track) => {
                      const isSelected = selectedTrackId === track.id
                      const isPreviewing = previewingTrackId === track.id
                      return (
                        <div
                          key={track.id}
                          className={`mm-picker-row ${isSelected ? 'is-selected' : ''}`}
                        >
                          <button
                            type="button"
                            className={`mm-picker-disc ${isPreviewing ? 'is-playing' : ''}`}
                            onClick={() => handleTogglePreviewSong(track, false)}
                            aria-label={
                              isPreviewing ? `Pause ${track.title}` : `Preview ${track.title}`
                            }
                          >
                            {isPreviewing ? (
                              <Pause size={14} strokeWidth={2.2} aria-hidden="true" />
                            ) : (
                              <Play size={14} strokeWidth={2.2} aria-hidden="true" />
                            )}
                          </button>
                          <button
                            type="button"
                            role="option"
                            aria-selected={isSelected}
                            className="mm-picker-copy"
                            onClick={() => {
                              if (isSelected) {
                                stopPreviewIfRunning()
                                setSelectedTrackId('')
                              } else {
                                setSelectedTrackId(track.id)
                                setClipStartSec(0)
                              }
                            }}
                          >
                            <strong>{track.title}</strong>
                            <span>
                              {track.composer} · {track.mood}
                            </span>
                          </button>
                          <button
                            type="button"
                            className={`mm-picker-select-btn ${isSelected ? 'is-selected' : ''}`}
                            onClick={() => {
                              if (isSelected) {
                                stopPreviewIfRunning()
                                setSelectedTrackId('')
                              } else {
                                setSelectedTrackId(track.id)
                                setClipStartSec(0)
                              }
                            }}
                            aria-label={
                              isSelected ? `Remove ${track.title}` : `Use ${track.title}`
                            }
                          >
                            {isSelected ? (
                              <>
                                <Check size={13} strokeWidth={2.5} aria-hidden="true" />
                                <span>Added</span>
                              </>
                            ) : (
                              <span>Use</span>
                            )}
                          </button>
                        </div>
                      )
                    })
                  )}
                </div>
              </div>

              <p className="mm-privacy-note">
                Only your display name and optional family label are shown. Phone numbers, emails,
                and 3-digit IDs are never published.
              </p>

              {!canPublishToCloud ? (
                <div className="mm-cloud-notice is-warn" role="note">
                  <p>
                    <strong>Not shared with other phones yet.</strong> Sign in once with Google to
                    publish this post to the shared KOINONIA feed. If you save as a device
                    draft, only this browser will see it.
                  </p>
                  {mediaType === 'video' ? (
                    <p className="mm-cloud-subnote">
                      Device video previews also disappear after refreshing the page.
                    </p>
                  ) : null}
                </div>
              ) : null}
            </div>
          )}

          {error || authError ? (
            <p className="mm-error-text" role="alert">
              {error || authError}
            </p>
          ) : null}

          {busy || extractingFrames ? (
            <div className="mm-progress-wrap" aria-live="polite">
              <div className="mm-progress-track">
                <div className="mm-progress-fill" style={{ width: `${Math.max(4, progress)}%` }} />
              </div>
              <div className="mm-progress-row">
                <span className="ls-mono">
                  <Loader2 size={14} className="mm-spin" aria-hidden="true" /> {progressLabel}{' '}
                  {progress}%
                </span>
                {canCancelUpload ? (
                  <button
                    type="button"
                    className="mm-progress-cancel-btn"
                    onClick={() => uploadAbortRef.current?.abort()}
                  >
                    Cancel upload
                  </button>
                ) : null}
              </div>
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
                  {busy ? 'Publishing…' : 'Publish to KOINONIA'}
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    className="mm-btn-secondary"
                    disabled={busy}
                    onClick={() => void handleSubmit('local')}
                  >
                    {busy ? 'Saving…' : 'Save Device Draft'}
                  </button>
                  {onRequestGoogleSignIn ? (
                    <button
                      type="button"
                      className="mm-btn-primary"
                      disabled={busy}
                      onClick={() => {
                        setError('')
                        onRequestGoogleSignIn()
                      }}
                    >
                      Sign In to Publish
                    </button>
                  ) : null}
                </>
              )}
            </>
          )}
        </footer>
      </div>

      <VideoHostSetupModal
        open={hostSetupOpen}
        existingConfig={videoHostConfig}
        onClose={() => setHostSetupOpen(false)}
        onSaved={(cfg) => {
          setVideoHostConfig(cfg)
          setVideoHostChecked(true)
          if (cfg) {
            setVideoSource('upload')
            setError('')
            setHostSetupOpen(false)
          } else {
            setVideoSource(storageStatus === 'available' ? 'upload' : 'link')
          }
        }}
      />
    </div>
  )
}
