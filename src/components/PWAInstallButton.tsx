import { useState } from 'react'
import { Download, PlusSquare, Share, WifiOff } from 'lucide-react'
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall'
import { AccessibleDialog } from './AccessibleDialog'

type PWAInstallButtonProps = {
  variant?: 'ghost' | 'compact'
  fullWidth?: boolean
}

export function PWAInstallButton({
  variant = 'ghost',
  fullWidth = false,
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, hasNativePrompt, isIOS, install } = usePWAInstall()
  const [showIOSGuide, setShowIOSGuide] = useState(false)

  if (isInstalled || !isInstallable) return null

  const handleClick = async () => {
    if (hasNativePrompt) {
      await install()
      return
    }
    if (isIOS) {
      setShowIOSGuide(true)
    }
  }

  return (
    <>
      <button
        type="button"
        className={`ls-btn ls-btn-ghost ${variant === 'compact' ? 'ls-btn-sm' : ''} ${fullWidth ? 'ls-btn-full' : ''}`}
        onClick={handleClick}
        aria-label="Install Love Sharing app"
      >
        <Download size={15} aria-hidden="true" />
        <span>{variant === 'compact' ? 'Install' : 'Install App'}</span>
      </button>

      <AccessibleDialog
        open={showIOSGuide}
        title="Install Love Sharing"
        onClose={() => setShowIOSGuide(false)}
      >
        <ol className="ls-install-steps">
          <li className="ls-install-step">
            <span className="ls-install-step-icon" aria-hidden="true">
              <Share size={17} />
            </span>
            <span>1. Tap Share</span>
          </li>
          <li className="ls-install-step">
            <span className="ls-install-step-icon" aria-hidden="true">
              <PlusSquare size={17} />
            </span>
            <span>2. Tap Add to Home Screen</span>
          </li>
        </ol>
        <div className="ls-actions-end ls-mt-sm">
          <button
            type="button"
            className="ls-btn ls-btn-primary ls-btn-sm"
            onClick={() => setShowIOSGuide(false)}
          >
            Done
          </button>
        </div>
      </AccessibleDialog>
    </>
  )
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus()
  if (isOnline) return null

  return (
    <div className="ls-offline-bar" role="status" aria-live="polite">
      <WifiOff size={14} aria-hidden="true" />
      <span>Offline</span>
    </div>
  )
}
