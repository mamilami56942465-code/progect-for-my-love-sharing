import { describe, expect, it } from 'vitest'
import {
  buildAndroidChromeIntentUrl,
  detectEmbeddedInAppBrowser,
  isPopupBlockedOrCancelled,
  normalizeLoginHint,
  shouldFallbackToRedirect,
  shouldSuggestExternalChrome,
} from './mobileAuthHelper'

describe('detectEmbeddedInAppBrowser', () => {
  it('detects Telegram and WhatsApp in-app browsers on Android and iOS', () => {
    const androidTelegramUa =
      'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36 Telegram-Android/10.5.0'
    expect(detectEmbeddedInAppBrowser(androidTelegramUa)).toEqual({
      isEmbedded: true,
      appName: 'Telegram',
      isAndroid: true,
      isIOS: false,
    })

    const iosWhatsAppUa =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/21C62 [WhatsApp/24.1.78]'
    expect(detectEmbeddedInAppBrowser(iosWhatsAppUa)).toEqual({
      isEmbedded: true,
      appName: 'WhatsApp',
      isAndroid: false,
      isIOS: true,
    })
  })

  it('detects generic Android WebView (; wv) and iOS WKWebView without Safari token', () => {
    const androidWv =
      'Mozilla/5.0 (Linux; Android 13; SM-A536B Build/TP1A.220624.014; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/121.0.6167.143 Mobile Safari/537.36'
    expect(detectEmbeddedInAppBrowser(androidWv).isEmbedded).toBe(true)

    const iosWk =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148'
    expect(detectEmbeddedInAppBrowser(iosWk).isEmbedded).toBe(true)
  })

  it('does not flag standard Android Chrome, desktop Chrome, or iOS Safari', () => {
    const androidChrome =
      'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Mobile Safari/537.36'
    expect(detectEmbeddedInAppBrowser(androidChrome).isEmbedded).toBe(false)

    const iosSafari =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Mobile/15E148 Safari/604.1'
    expect(detectEmbeddedInAppBrowser(iosSafari).isEmbedded).toBe(false)

    const iosChrome =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/122.0.6261.89 Mobile/15E148 Safari/604.1'
    expect(detectEmbeddedInAppBrowser(iosChrome).isEmbedded).toBe(false)
  })
})

describe('buildAndroidChromeIntentUrl', () => {
  it('builds a Chrome intent URL for https links and preserves path and query', () => {
    const result = buildAndroidChromeIntentUrl(
      'https://ais-pre-cfklcwsw5qng6k7cozmdrz-841376965366.europe-west2.run.app/?tab=admin',
    )
    expect(result).toContain(
      'intent://ais-pre-cfklcwsw5qng6k7cozmdrz-841376965366.europe-west2.run.app/?tab=admin#Intent;scheme=https;package=com.android.chrome;',
    )
  })

  it('returns null for invalid URLs', () => {
    expect(buildAndroidChromeIntentUrl('not a url')).toBeNull()
  })
})

describe('shouldFallbackToRedirect', () => {
  it('allows redirect fallback outside iframes for popup-blocked and unsupported environments', () => {
    expect(shouldFallbackToRedirect('auth/popup-blocked', false)).toBe(true)
    expect(shouldFallbackToRedirect('auth/operation-not-supported-in-this-environment', false)).toBe(
      true,
    )
    expect(shouldFallbackToRedirect('auth/web-storage-unsupported', false)).toBe(true)
    expect(shouldFallbackToRedirect('auth/popup-closed-by-user', false)).toBe(false)
  })

  it('never redirects when running inside an iframe', () => {
    expect(shouldFallbackToRedirect('auth/popup-blocked', true)).toBe(false)
    expect(
      shouldFallbackToRedirect('auth/operation-not-supported-in-this-environment', true),
    ).toBe(false)
  })
})

describe('isPopupBlockedOrCancelled', () => {
  it('identifies popup cancellation and blocking codes cleanly', () => {
    expect(isPopupBlockedOrCancelled('auth/popup-blocked')).toBe(true)
    expect(isPopupBlockedOrCancelled('auth/popup-closed-by-user')).toBe(true)
    expect(isPopupBlockedOrCancelled('auth/cancelled-popup-request')).toBe(true)
    expect(isPopupBlockedOrCancelled('auth/network-request-failed')).toBe(false)
  })
})

describe('normalizeLoginHint', () => {
  it('normalizes valid email hints and rejects invalid or empty strings', () => {
    expect(normalizeLoginHint('  Leader@Example.com  ')).toBe('leader@example.com')
    expect(normalizeLoginHint('')).toBeUndefined()
    expect(normalizeLoginHint('not-an-email')).toBeUndefined()
    expect(normalizeLoginHint(null)).toBeUndefined()
  })
})

describe('shouldSuggestExternalChrome', () => {
  const androidChrome =
    'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Mobile Safari/537.36'
  const androidTelegram =
    'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36 Telegram-Android/10.5.0'
  const iosSafari =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Mobile/15E148 Safari/604.1'

  it('suggests opening Chrome on Android for standalone PWA or embedded WebViews', () => {
    expect(shouldSuggestExternalChrome(androidChrome, true)).toBe(true)
    expect(shouldSuggestExternalChrome(androidTelegram, false)).toBe(true)
    expect(shouldSuggestExternalChrome(androidChrome, false)).toBe(false)
    expect(shouldSuggestExternalChrome(iosSafari, true)).toBe(false)
  })
})
