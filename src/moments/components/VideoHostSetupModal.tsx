import { useEffect, useState } from 'react'
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Loader2,
  ShieldCheck,
  Trash2,
  Video,
  X,
} from 'lucide-react'
import { extractUserFacingError } from '../../firebase/errorHandler'
import { testCloudinaryPreset, validateCloudinaryConfig, type VideoHostConfig } from '../videoHost'
import { clearVideoHostConfigAsLeader, saveVideoHostConfigAsLeader } from '../videoHostRepository'

export interface VideoHostSetupModalProps {
  open: boolean
  existingConfig: VideoHostConfig | null
  onClose: () => void
  onSaved: (config: VideoHostConfig | null) => void
}

function VideoHostSetupBody({
  existingConfig,
  onClose,
  onSaved,
}: Omit<VideoHostSetupModalProps, 'open'>) {
  const [cloudName, setCloudName] = useState(existingConfig?.cloudName ?? '')
  const [uploadPreset, setUploadPreset] = useState(existingConfig?.uploadPreset ?? '')
  const [folder, setFolder] = useState(existingConfig?.folder ?? 'koinonia-videos')
  const [busy, setBusy] = useState(false)
  const [statusMsg, setStatusMsg] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [busy, onClose])

  const handleVerifyAndSave = async () => {
    if (busy) return
    setError(null)
    setStatusMsg(null)

    const checked = validateCloudinaryConfig({ cloudName, uploadPreset, folder })
    if (!checked.valid) {
      setError(checked.error)
      return
    }

    setBusy(true)
    setStatusMsg('Checking preset with Cloudinary…')
    try {
      const probe = await testCloudinaryPreset(checked.config)
      if (!probe.ok) {
        setError(probe.error)
        setStatusMsg(null)
        setBusy(false)
        return
      }
      setStatusMsg('Saving for all fellowship phones…')
      const saved = await saveVideoHostConfigAsLeader(checked.config)
      setStatusMsg(probe.message)
      onSaved(saved)
    } catch (err) {
      setError(extractUserFacingError(err))
      setStatusMsg(null)
    } finally {
      setBusy(false)
    }
  }

  const handleDisconnect = async () => {
    if (busy || !existingConfig) return
    setBusy(true)
    setError(null)
    setStatusMsg(null)
    try {
      await clearVideoHostConfigAsLeader()
      onSaved(null)
      onClose()
    } catch (err) {
      setError(extractUserFacingError(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      className="mm-sheet-backdrop mm-video-setup-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="mm-vhost-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose()
      }}
    >
      <div className="mm-sheet mm-video-setup-sheet">
        <div className="mm-sheet-handle" aria-hidden="true" />
        <header className="mm-sheet-header">
          <div>
            <h2 id="mm-vhost-title" className="mm-sheet-title">
              Enable 1-Tap Video Uploads
            </h2>
            <p className="mm-sheet-sub">
              One-time 60-second leader setup · Free Cloudinary tier (no card required)
            </p>
          </div>
          <button
            type="button"
            className="mm-icon-btn-light"
            onClick={onClose}
            disabled={busy}
            aria-label="Close video host setup"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </header>

        <div className="mm-sheet-body">
          <div className="mm-replace-callout" role="note">
            <ShieldCheck size={17} aria-hidden="true" />
            <span>
              Once connected here, <strong>every member</strong> just picks a video from their
              phone and taps Publish — no accounts, no links, no API secrets stored, and $0 Firebase
              Storage cost.
            </span>
          </div>

          <ol className="mm-vhost-steps">
            <li>
              <span>
                Open{' '}
                <a
                  href="https://cloudinary.com/users/register_free"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mm-vhost-link"
                >
                  Cloudinary Free <ExternalLink size={12} aria-hidden="true" />
                </a>{' '}
                and copy your <strong>Cloud Name</strong> from the dashboard home screen.
              </span>
            </li>
            <li>
              <span>
                Go to <strong>Settings → Upload → Upload presets → Add upload preset</strong>. Set{' '}
                <strong>Signing Mode: Unsigned</strong>, and optionally restrict Allowed Formats to{' '}
                <code>mp4, mov, webm</code>.
              </span>
            </li>
            <li>
              <span>
                Paste both public names below and tap <strong>Verify & Enable</strong>.
              </span>
            </li>
          </ol>

          <div className="mm-form-stack">
            <label className="mm-field">
              <span>Cloud Name</span>
              <input
                type="text"
                autoCapitalize="none"
                autoCorrect="off"
                placeholder="e.g. dxy12ab3c"
                value={cloudName}
                onChange={(e) => {
                  setCloudName(e.target.value)
                  if (error) setError(null)
                }}
              />
            </label>

            <label className="mm-field">
              <span>Unsigned Upload Preset Name</span>
              <input
                type="text"
                autoCapitalize="none"
                autoCorrect="off"
                placeholder="e.g. koinonia_videos"
                value={uploadPreset}
                onChange={(e) => {
                  setUploadPreset(e.target.value)
                  if (error) setError(null)
                }}
              />
            </label>

            <label className="mm-field">
              <span>Folder (optional)</span>
              <input
                type="text"
                autoCapitalize="none"
                autoCorrect="off"
                placeholder="koinonia-videos"
                value={folder}
                onChange={(e) => {
                  setFolder(e.target.value)
                  if (error) setError(null)
                }}
              />
            </label>
          </div>

          {statusMsg ? (
            <p className="mm-vhost-status" role="status">
              {busy ? (
                <Loader2 size={15} className="mm-spin" aria-hidden="true" />
              ) : (
                <CheckCircle2 size={15} aria-hidden="true" />
              )}
              <span>{statusMsg}</span>
            </p>
          ) : null}

          {error ? (
            <p className="mm-error-text mm-replace-error" role="alert">
              <AlertCircle size={15} aria-hidden="true" />
              <span>{error}</span>
            </p>
          ) : null}

          {existingConfig ? (
            <div className="mm-vhost-connected-row">
              <span>
                <Video size={14} aria-hidden="true" /> Currently active:{' '}
                <strong>{existingConfig.cloudName}</strong> / {existingConfig.uploadPreset}
              </span>
              <button
                type="button"
                className="mm-vhost-disconnect-btn"
                disabled={busy}
                onClick={() => void handleDisconnect()}
              >
                <Trash2 size={13} aria-hidden="true" />
                <span>Disconnect</span>
              </button>
            </div>
          ) : null}
        </div>

        <footer className="mm-sheet-footer">
          <button type="button" className="mm-btn-secondary" onClick={onClose} disabled={busy}>
            Close
          </button>
          <button
            type="button"
            className="mm-btn-primary"
            onClick={() => void handleVerifyAndSave()}
            disabled={busy || !cloudName.trim() || !uploadPreset.trim()}
          >
            {busy ? 'Verifying…' : 'Verify & Enable'}
          </button>
        </footer>
      </div>
    </div>
  )
}

export function VideoHostSetupModal({
  open,
  existingConfig,
  onClose,
  onSaved,
}: VideoHostSetupModalProps) {
  if (!open) return null
  return (
    <VideoHostSetupBody
      key={`${existingConfig?.cloudName ?? 'new'}-${existingConfig?.uploadPreset ?? 'none'}`}
      existingConfig={existingConfig}
      onClose={onClose}
      onSaved={onSaved}
    />
  )
}
