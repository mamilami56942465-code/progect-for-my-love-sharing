import { useEffect, useRef, useState } from 'react'
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  ImagePlus,
  Loader2,
  ShieldCheck,
  X,
} from 'lucide-react'
import { extractUserFacingError } from '../../firebase/errorHandler'
import { formatBytesLabel, isAcceptedImageFile, reorderItems } from '../mediaUtils'
import { formatRelativeMomentTime } from '../ranking'
import { replaceMomentPhotosAsLeader } from '../repository'
import { MOMENT_LIMITS, type MomentRecord } from '../types'

export interface ReplaceMomentPhotosDialogProps {
  moment: MomentRecord | null
  open: boolean
  onClose: () => void
  onReplaced: (updated: MomentRecord) => void
}

interface SelectedPhotoItem {
  id: string
  file: File
  previewUrl: string
}

function makeItemId(file: File, index: number): string {
  return `${file.name}-${file.size}-${file.lastModified}-${index}-${Math.random().toString(36).slice(2, 7)}`
}

function ReplaceMomentPhotosBody({
  moment,
  onClose,
  onReplaced,
}: {
  moment: MomentRecord
  onClose: () => void
  onReplaced: (updated: MomentRecord) => void
}) {
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const itemsRef = useRef<SelectedPhotoItem[]>([])
  const [items, setItems] = useState<SelectedPhotoItem[]>([])
  const [uploading, setUploading] = useState(false)
  const [progressPct, setProgressPct] = useState(0)
  const [progressLabel, setProgressLabel] = useState('')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    itemsRef.current = items
  }, [items])

  useEffect(() => {
    return () => {
      itemsRef.current.forEach((item) => {
        try {
          URL.revokeObjectURL(item.previewUrl)
        } catch {
          // Ignore revoke errors
        }
      })
    }
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !uploading) {
        onClose()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, uploading])

  const handleFilesSelected = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return
    setError(null)

    const remainingSlots = MOMENT_LIMITS.maxMediaItems - items.length
    if (remainingSlots <= 0) {
      setError(`You can select up to ${MOMENT_LIMITS.maxMediaItems} photos per post.`)
      return
    }

    const picked = Array.from(fileList)
    const next: SelectedPhotoItem[] = []
    const rejected: string[] = []

    for (let i = 0; i < picked.length; i++) {
      const file = picked[i]
      if (next.length >= remainingSlots) {
        rejected.push(`Only the first ${MOMENT_LIMITS.maxMediaItems} photos were kept.`)
        break
      }
      if (!isAcceptedImageFile(file)) {
        rejected.push(`"${file.name}" is not a supported JPG, PNG, WebP, or HEIC photo.`)
        continue
      }
      if (file.size > MOMENT_LIMITS.maxPhotoFileBytes) {
        rejected.push(
          `"${file.name}" is ${formatBytesLabel(file.size)} (max ${formatBytesLabel(MOMENT_LIMITS.maxPhotoFileBytes)}).`,
        )
        continue
      }
      next.push({
        id: makeItemId(file, i),
        file,
        previewUrl: URL.createObjectURL(file),
      })
    }

    if (next.length > 0) {
      setItems((prev) => [...prev, ...next])
    }
    if (rejected.length > 0) {
      setError(rejected[0])
    }
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  const handleRemove = (id: string) => {
    if (uploading) return
    setItems((prev) => {
      const target = prev.find((it) => it.id === id)
      if (target) {
        try {
          URL.revokeObjectURL(target.previewUrl)
        } catch {
          // Ignore
        }
      }
      return prev.filter((it) => it.id !== id)
    })
  }

  const handleMove = (fromIdx: number, toIdx: number) => {
    if (uploading) return
    setItems((prev) => reorderItems(prev, fromIdx, toIdx))
  }

  const handleSubmit = async () => {
    if (uploading) return
    if (items.length === 0) {
      setError('Select 1 to 8 high-resolution photos to replace the current images.')
      return
    }
    setError(null)
    setUploading(true)
    setProgressPct(6)
    setProgressLabel('Starting high-resolution photo replacement…')
    try {
      const updated = await replaceMomentPhotosAsLeader({
        moment,
        files: items.map((it) => it.file),
        onProgress: (pct, label) => {
          setProgressPct(pct)
          setProgressLabel(label)
        },
      })
      onReplaced(updated)
    } catch (err) {
      setError(extractUserFacingError(err))
      setUploading(false)
      setProgressPct(0)
      setProgressLabel('')
    }
  }

  const currentSlides = moment.mediaItems.filter((s) => s.kind === 'image')
  const postedAtText = formatRelativeMomentTime(moment.createdAtMs)

  return (
    <div
      className="mm-sheet-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="mm-replace-photos-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !uploading) onClose()
      }}
    >
      <div className="mm-sheet mm-replace-sheet">
        <div className="mm-sheet-handle" aria-hidden="true" />
        <header className="mm-sheet-header">
          <div>
            <h2 id="mm-replace-photos-title" className="mm-sheet-title">
              Replace photos
            </h2>
            <p className="mm-sheet-sub">
              {moment.title} · {moment.authorDisplayName} · {postedAtText}
            </p>
          </div>
          <button
            type="button"
            className="mm-icon-btn-light"
            onClick={onClose}
            aria-label="Close replace photos dialog"
            disabled={uploading}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </header>

        <div className="mm-sheet-body">
          <div className="mm-replace-callout" role="note">
            <ShieldCheck size={17} aria-hidden="true" />
            <span>
              Keeps your exact caption, original post time, likes, amens, saves, comments, and
              music — only the photos are replaced.
            </span>
          </div>

          {currentSlides.length > 0 ? (
            <div className="mm-replace-section">
              <div className="mm-replace-label-row">
                <span className="mm-replace-label">Current photos ({currentSlides.length})</span>
                <span className="mm-replace-meta">{moment.eventDate}</span>
              </div>
              <div className="mm-replace-current-strip" aria-label="Current post photos">
                {currentSlides.map((slide, idx) => (
                  <div key={`${moment.id}-cur-${idx}`} className="mm-replace-current-thumb">
                    <img src={slide.url} alt={slide.alt} referrerPolicy="no-referrer" />
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          <div className="mm-replace-section">
            <div className="mm-replace-label-row">
              <span className="mm-replace-label">
                New high-resolution photos ({items.length}/{MOMENT_LIMITS.maxMediaItems})
              </span>
              {items.length > 0 && !uploading ? (
                <button
                  type="button"
                  className="mm-replace-add-more"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={items.length >= MOMENT_LIMITS.maxMediaItems}
                >
                  + Add more
                </button>
              ) : null}
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
              multiple
              hidden
              onChange={(e) => handleFilesSelected(e.target.files)}
            />

            {items.length === 0 ? (
              <button
                type="button"
                className="mm-upload-drop"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading}
              >
                <ImagePlus size={24} aria-hidden="true" />
                <strong>Choose 1–8 original photos from your phone</strong>
                <span>Saved crisp up to 1600px · up to 20 MB per photo before processing</span>
              </button>
            ) : (
              <div className="mm-preview-grid" aria-label="Selected replacement photos">
                {items.map((item, idx) => (
                  <div key={item.id} className="mm-preview-thumb mm-replace-preview-item">
                    <img src={item.previewUrl} alt={`Replacement photo ${idx + 1}`} />
                    <span className="mm-replace-order-badge ls-mono">{idx + 1}</span>
                    <button
                      type="button"
                      className="mm-preview-remove"
                      onClick={() => handleRemove(item.id)}
                      aria-label={`Remove photo ${idx + 1}`}
                      disabled={uploading}
                    >
                      <X size={13} aria-hidden="true" />
                    </button>
                    {items.length > 1 ? (
                      <div className="mm-replace-move-bar">
                        <button
                          type="button"
                          className="mm-replace-move-btn"
                          onClick={() => handleMove(idx, idx - 1)}
                          disabled={uploading || idx === 0}
                          aria-label={`Move photo ${idx + 1} earlier`}
                        >
                          <ChevronLeft size={14} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="mm-replace-move-btn"
                          onClick={() => handleMove(idx, idx + 1)}
                          disabled={uploading || idx === items.length - 1}
                          aria-label={`Move photo ${idx + 1} later`}
                        >
                          <ChevronRight size={14} aria-hidden="true" />
                        </button>
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </div>

          {uploading ? (
            <div className="mm-progress-wrap" role="status" aria-live="polite">
              <span>
                <Loader2 size={14} className="mm-spin" aria-hidden="true" /> {progressLabel}
              </span>
              <div className="mm-progress-track">
                <div
                  className="mm-progress-fill"
                  style={{ width: `${Math.max(4, Math.min(100, progressPct))}%` }}
                />
              </div>
            </div>
          ) : null}

          {error ? (
            <p className="mm-error-text mm-replace-error" role="alert">
              <AlertCircle size={15} aria-hidden="true" />
              <span>{error}</span>
            </p>
          ) : null}
        </div>

        <footer className="mm-sheet-footer">
          <button
            type="button"
            className="mm-btn-secondary"
            onClick={onClose}
            disabled={uploading}
          >
            Cancel
          </button>
          <button
            type="button"
            className="mm-btn-primary"
            onClick={() => void handleSubmit()}
            disabled={uploading || items.length === 0}
          >
            {uploading
              ? 'Replacing…'
              : items.length > 0
                ? `Replace ${items.length === 1 ? 'photo' : `${items.length} photos`}`
                : 'Replace photos'}
          </button>
        </footer>
      </div>
    </div>
  )
}

export function ReplaceMomentPhotosDialog({
  moment,
  open,
  onClose,
  onReplaced,
}: ReplaceMomentPhotosDialogProps) {
  if (!open || !moment) return null
  return (
    <ReplaceMomentPhotosBody
      key={`${moment.id}-${moment.mediaRev ?? 0}`}
      moment={moment}
      onClose={onClose}
      onReplaced={onReplaced}
    />
  )
}
