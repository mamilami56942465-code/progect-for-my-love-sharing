import { useState } from 'react'
import { Download, ExternalLink, MoreVertical, PlusSquare, Share, X } from 'lucide-react'
import { usePWAInstall } from '../hooks/usePWAInstall'
import { AccessibleDialog } from './AccessibleDialog'

/**
 * Clean, non-intrusive install notification shown shortly after visitors open a link.
 * Automatically suppresses itself when already installed or dismissed for 7 days.
 */
export function PWAInstallBanner() {
  const { showBanner, mode, inAppAppName, install, dismiss } = usePWAInstall()
  const [guideOpen, setGuideOpen] = useState(false)
  const [installing, setInstalling] = useState(false)

  if (!showBanner && !guideOpen) return null

  const handlePrimaryAction = async () => {
    if (mode === 'native') {
      setInstalling(true)
      try {
        const outcome = await install()
        if (outcome === 'dismissed') {
          dismiss()
        }
      } finally {
        setInstalling(false)
      }
      return
    }
    setGuideOpen(true)
  }

  const ctaLabel =
    mode === 'native' && installing
      ? 'Opening…'
      : 'Install'

  const subtitle =
    mode === 'in-app'
      ? `Open in ${inAppAppName ? 'browser' : 'Chrome/Safari'} to add`
      : 'Add to home screen for fast access'

  const guideTitle =
    mode === 'in-app'
      ? 'Open in your browser to install'
      : 'Install Love Sharing'

  return (
    <>
      {showBanner ? (
        <aside
          className="ls-pwa-banner"
          role="region"
          aria-label="Install Love Sharing app"
        >
          <img
            src="/pwa-192x192.png"
            alt=""
            className="ls-pwa-banner-icon"
            width={40}
            height={40}
          />
          <div className="ls-pwa-banner-copy">
            <strong className="ls-pwa-banner-title">Love Sharing</strong>
            <span className="ls-pwa-banner-sub">{subtitle}</span>
          </div>
          <div className="ls-pwa-banner-actions">
            <button
              type="button"
              className="ls-pwa-banner-install"
              onClick={() => void handlePrimaryAction()}
              disabled={installing}
            >
              <Download size={14} aria-hidden="true" />
              <span>{ctaLabel}</span>
            </button>
            <button
              type="button"
              className="ls-pwa-banner-close"
              onClick={dismiss}
              aria-label="Dismiss install notification"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        </aside>
      ) : null}

      <AccessibleDialog
        open={guideOpen}
        title={guideTitle}
        onClose={() => setGuideOpen(false)}
      >
        {mode === 'ios-safari' ? (
          <ol className="ls-install-steps">
            <li className="ls-install-step">
              <span className="ls-install-step-icon" aria-hidden="true">
                <Share size={17} />
              </span>
              <span>1. Tap the Share button in Safari</span>
            </li>
            <li className="ls-install-step">
              <span className="ls-install-step-icon" aria-hidden="true">
                <PlusSquare size={17} />
              </span>
              <span>2. Scroll down and tap Add to Home Screen</span>
            </li>
          </ol>
        ) : mode === 'in-app' ? (
          <ol className="ls-install-steps">
            <li className="ls-install-step">
              <span className="ls-install-step-icon" aria-hidden="true">
                <MoreVertical size={17} />
              </span>
              <span>
                1. Tap the menu icon in {inAppAppName ?? 'this app'}
              </span>
            </li>
            <li className="ls-install-step">
              <span className="ls-install-step-icon" aria-hidden="true">
                <ExternalLink size={17} />
              </span>
              <span>2. Choose Open in Chrome or Safari</span>
            </li>
            <li className="ls-install-step">
              <span className="ls-install-step-icon" aria-hidden="true">
                <PlusSquare size={17} />
              </span>
              <span>3. Tap Install app or Add to Home Screen</span>
            </li>
          </ol>
        ) : (
          <ol className="ls-install-steps">
            <li className="ls-install-step">
              <span className="ls-install-step-icon" aria-hidden="true">
                <MoreVertical size={17} />
              </span>
              <span>1. Open your browser menu (⋮ or Share)</span>
            </li>
            <li className="ls-install-step">
              <span className="ls-install-step-icon" aria-hidden="true">
                <Download size={17} />
              </span>
              <span>2. Select Install app or Add to Home Screen</span>
            </li>
          </ol>
        )}
        <div className="ls-actions-end ls-mt-sm">
          <button
            type="button"
            className="ls-btn ls-btn-ghost ls-btn-sm"
            onClick={() => {
              setGuideOpen(false)
              dismiss()
            }}
          >
            Not now
          </button>
          <button
            type="button"
            className="ls-btn ls-btn-primary ls-btn-sm"
            onClick={() => setGuideOpen(false)}
          >
            Got it
          </button>
        </div>
      </AccessibleDialog>
    </>
  )
}
