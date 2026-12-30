export type PWAInstallMode = 'installed' | 'native' | 'ios-safari' | 'in-app' | 'manual'

export const INSTALL_DISMISS_STORAGE_KEY = 'ls_pwa_install_dismissed_until_ms'
export const INSTALL_DISMISS_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000 // 7 days

export interface InAppBrowserInfo {
  isInApp: boolean
  appName: string | null
}

/**
 * Detects embedded link-preview webviews (Telegram, WhatsApp, Instagram, etc.)
 * where native PWA install prompts are blocked by the host app.
 */
export function detectInAppBrowser(userAgent: string): InAppBrowserInfo {
  const ua = userAgent || ''
  if (/Telegram/i.test(ua)) return { isInApp: true, appName: 'Telegram' }
  if (/Instagram/i.test(ua)) return { isInApp: true, appName: 'Instagram' }
  if (/FBAN|FBAV|FB_IAB/i.test(ua)) return { isInApp: true, appName: 'Facebook' }
  if (/WhatsApp/i.test(ua)) return { isInApp: true, appName: 'WhatsApp' }
  if (/musical_ly|BytedanceWebview|TikTok/i.test(ua)) return { isInApp: true, appName: 'TikTok' }
  if (/Snapchat/i.test(ua)) return { isInApp: true, appName: 'Snapchat' }
  if (/Line\//i.test(ua)) return { isInApp: true, appName: 'Line' }
  if (/LinkedInApp/i.test(ua)) return { isInApp: true, appName: 'LinkedIn' }
  if (/Twitter/i.test(ua)) return { isInApp: true, appName: 'X' }
  if (/;\s*wv\)/i.test(ua)) return { isInApp: true, appName: null }
  return { isInApp: false, appName: null }
}

export function detectIOSUserAgent(userAgent: string, hasMSStream = false): boolean {
  return /iphone|ipad|ipod/i.test(userAgent || '') && !hasMSStream
}

export function resolveInstallMode(params: {
  isInstalled: boolean
  hasNativePrompt: boolean
  userAgent: string
  hasMSStream?: boolean
}): PWAInstallMode {
  if (params.isInstalled) return 'installed'
  if (params.hasNativePrompt) return 'native'
  const inApp = detectInAppBrowser(params.userAgent)
  if (inApp.isInApp) return 'in-app'
  if (detectIOSUserAgent(params.userAgent, Boolean(params.hasMSStream))) return 'ios-safari'
  return 'manual'
}

export interface StorageLike {
  getItem: (key: string) => string | null
  setItem: (key: string, value: string) => void
}

export function isInstallBannerDismissed(
  storage: StorageLike | null,
  nowMs = Date.now(),
): boolean {
  if (!storage) return false
  try {
    const raw = storage.getItem(INSTALL_DISMISS_STORAGE_KEY)
    if (!raw) return false
    const untilMs = Number(raw)
    return Number.isFinite(untilMs) && untilMs > nowMs
  } catch {
    return false
  }
}

export function dismissInstallBanner(
  storage: StorageLike | null,
  nowMs = Date.now(),
  cooldownMs = INSTALL_DISMISS_COOLDOWN_MS,
): void {
  if (!storage) return
  try {
    storage.setItem(INSTALL_DISMISS_STORAGE_KEY, String(nowMs + cooldownMs))
  } catch {
    // Ignore storage quota or private-mode restrictions.
  }
}

export function shouldShowInstallBanner(params: {
  mode: PWAInstallMode
  dismissed: boolean
}): boolean {
  if (params.mode === 'installed' || params.dismissed) return false
  return true
}
