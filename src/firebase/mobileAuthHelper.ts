export type EmbeddedBrowserInfo = {
  isEmbedded: boolean
  appName: string | null
  isAndroid: boolean
  isIOS: boolean
}

const IN_APP_PATTERNS: Array<{ pattern: RegExp; appName: string }> = [
  { pattern: /Telegram/i, appName: 'Telegram' },
  { pattern: /WhatsApp/i, appName: 'WhatsApp' },
  { pattern: /Instagram/i, appName: 'Instagram' },
  { pattern: /FBAN|FBAV|FB_IAB|FBIOS/i, appName: 'Facebook' },
  { pattern: /Messenger/i, appName: 'Messenger' },
  { pattern: /BytedanceWebview|TikTok/i, appName: 'TikTok' },
  { pattern: /Line\//i, appName: 'LINE' },
  { pattern: /MicroMessenger/i, appName: 'WeChat' },
  { pattern: /\bSnapchat\b/i, appName: 'Snapchat' },
]

export function detectEmbeddedInAppBrowser(userAgent: string): EmbeddedBrowserInfo {
  const ua = userAgent.trim()
  const isAndroid = /Android/i.test(ua)
  const isIOS = /iPhone|iPad|iPod/i.test(ua)

  if (!ua) {
    return { isEmbedded: false, appName: null, isAndroid: false, isIOS: false }
  }

  for (const entry of IN_APP_PATTERNS) {
    if (entry.pattern.test(ua)) {
      return {
        isEmbedded: true,
        appName: entry.appName,
        isAndroid,
        isIOS,
      }
    }
  }

  // Android WebView marker (e.g. Chrome/120.0 Mobile Safari/537.36 with "; wv)")
  if (isAndroid && /; wv\)/i.test(ua)) {
    return {
      isEmbedded: true,
      appName: 'this app browser',
      isAndroid: true,
      isIOS: false,
    }
  }

  // iOS WKWebView typically includes Mobile/... without Safari/ token
  if (isIOS && /AppleWebKit/i.test(ua) && !/Safari\//i.test(ua) && !/CriOS|FxiOS|EdgiOS/i.test(ua)) {
    return {
      isEmbedded: true,
      appName: 'this app browser',
      isAndroid: false,
      isIOS: true,
    }
  }

  return {
    isEmbedded: false,
    appName: null,
    isAndroid,
    isIOS,
  }
}

export function buildAndroidChromeIntentUrl(currentHref: string): string | null {
  try {
    const url = new URL(currentHref)
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
    const scheme = url.protocol.replace(':', '')
    const hostAndPath = `${url.host}${url.pathname}${url.search}${url.hash}`
    const fallback = encodeURIComponent(currentHref)
    return `intent://${hostAndPath}#Intent;scheme=${scheme};package=com.android.chrome;S.browser_fallback_url=${fallback};end`
  } catch {
    return null
  }
}

export function shouldFallbackToRedirect(errorCode: string, isInsideIframe: boolean): boolean {
  if (isInsideIframe) return false
  return (
    errorCode === 'auth/popup-blocked' ||
    errorCode === 'auth/operation-not-supported-in-this-environment' ||
    errorCode === 'auth/web-storage-unsupported'
  )
}

export function isPopupBlockedOrCancelled(errorCode: string): boolean {
  return (
    errorCode === 'auth/popup-blocked' ||
    errorCode === 'auth/popup-closed-by-user' ||
    errorCode === 'auth/cancelled-popup-request'
  )
}

export function normalizeLoginHint(email?: string | null): string | undefined {
  if (typeof email !== 'string') return undefined
  const trimmed = email.trim().toLowerCase()
  if (!trimmed || trimmed.length > 320) return undefined
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return undefined
  return trimmed
}

export function shouldSuggestExternalChrome(userAgent: string, isStandalone: boolean): boolean {
  const info = detectEmbeddedInAppBrowser(userAgent)
  if (!info.isAndroid) return false
  return info.isEmbedded || isStandalone
}
