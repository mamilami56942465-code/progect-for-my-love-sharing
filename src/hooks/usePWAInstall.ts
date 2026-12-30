import { useCallback, useEffect, useState } from 'react'
import {
  detectInAppBrowser,
  detectIOSUserAgent,
  dismissInstallBanner,
  isInstallBannerDismissed,
  resolveInstallMode,
  shouldShowInstallBanner,
  type PWAInstallMode,
} from './pwaInstallLogic'

interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[]
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
  prompt(): Promise<void>
}

declare global {
  interface WindowEventMap {
    beforeinstallprompt: BeforeInstallPromptEvent
  }
  interface Navigator {
    standalone?: boolean
  }
}

function detectStandalone(): boolean {
  if (typeof window === 'undefined') return false
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.navigator.standalone === true
  )
}

function getSafeStorage(): Storage | null {
  if (typeof window === 'undefined') return null
  try {
    return window.localStorage
  } catch {
    return null
  }
}

function getUserAgent(): string {
  return typeof window === 'undefined' ? '' : window.navigator.userAgent
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null)
  const [isInstalled, setIsInstalled] = useState<boolean>(detectStandalone)
  const [isIOS] = useState<boolean>(() =>
    detectIOSUserAgent(getUserAgent(), typeof window !== 'undefined' && 'MSStream' in window),
  )
  const [inAppInfo] = useState(() => detectInAppBrowser(getUserAgent()))
  const [dismissed, setDismissed] = useState<boolean>(() =>
    isInstallBannerDismissed(getSafeStorage()),
  )
  const [readyToShow, setReadyToShow] = useState<boolean>(false)

  useEffect(() => {
    const onBeforeInstallPrompt = (event: BeforeInstallPromptEvent) => {
      event.preventDefault()
      setDeferredPrompt(event)
      // Surface banner promptly when the browser signals native install readiness.
      setReadyToShow(true)
    }

    const onAppInstalled = () => {
      setIsInstalled(true)
      setDeferredPrompt(null)
    }

    const mediaQuery = window.matchMedia('(display-mode: standalone)')
    const onDisplayModeChange = (event: MediaQueryListEvent) => {
      if (event.matches) {
        setIsInstalled(true)
        setDeferredPrompt(null)
      }
    }

    const revealTimer = window.setTimeout(() => {
      setReadyToShow(true)
    }, 1500)

    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt)
    window.addEventListener('appinstalled', onAppInstalled)
    mediaQuery.addEventListener('change', onDisplayModeChange)

    return () => {
      window.clearTimeout(revealTimer)
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt)
      window.removeEventListener('appinstalled', onAppInstalled)
      mediaQuery.removeEventListener('change', onDisplayModeChange)
    }
  }, [])

  const install = useCallback(async (): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
    if (!deferredPrompt) return 'unavailable'
    await deferredPrompt.prompt()
    const { outcome } = await deferredPrompt.userChoice
    if (outcome === 'accepted') {
      setIsInstalled(true)
      setDeferredPrompt(null)
    }
    return outcome
  }, [deferredPrompt])

  const dismiss = useCallback(() => {
    dismissInstallBanner(getSafeStorage())
    setDismissed(true)
  }, [])

  const mode: PWAInstallMode = resolveInstallMode({
    isInstalled,
    hasNativePrompt: Boolean(deferredPrompt),
    userAgent: getUserAgent(),
    hasMSStream: typeof window !== 'undefined' && 'MSStream' in window,
  })

  return {
    isInstallable: !isInstalled && (Boolean(deferredPrompt) || isIOS),
    hasNativePrompt: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    inAppAppName: inAppInfo.appName,
    isInAppBrowser: inAppInfo.isInApp,
    mode,
    showBanner: readyToShow && shouldShowInstallBanner({ mode, dismissed }),
    install,
    dismiss,
  }
}

export function useOnlineStatus(): boolean {
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine,
  )

  useEffect(() => {
    const onOnline = () => setIsOnline(true)
    const onOffline = () => setIsOnline(false)
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    return () => {
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  }, [])

  return isOnline
}
