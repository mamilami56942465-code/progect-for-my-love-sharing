import { describe, expect, it } from 'vitest'
import {
  detectInAppBrowser,
  dismissInstallBanner,
  INSTALL_DISMISS_COOLDOWN_MS,
  INSTALL_DISMISS_STORAGE_KEY,
  isInstallBannerDismissed,
  resolveInstallMode,
  shouldShowInstallBanner,
  type StorageLike,
} from './pwaInstallLogic'

function makeMemoryStorage(): StorageLike & { data: Record<string, string> } {
  const data: Record<string, string> = {}
  return {
    data,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => {
      data[k] = v
    },
  }
}

describe('pwaInstallLogic', () => {
  it('detects common social in-app browsers accurately', () => {
    expect(detectInAppBrowser('Mozilla/5.0 Telegram/10.0')).toEqual({
      isInApp: true,
      appName: 'Telegram',
    })
    expect(detectInAppBrowser('Mozilla/5.0 Instagram 301.0')).toEqual({
      isInApp: true,
      appName: 'Instagram',
    })
    expect(detectInAppBrowser('Mozilla/5.0 WhatsApp/2.24')).toEqual({
      isInApp: true,
      appName: 'WhatsApp',
    })
    expect(detectInAppBrowser('Mozilla/5.0 [FBAN/FBIOS;FBAV/440.0]')).toEqual({
      isInApp: true,
      appName: 'Facebook',
    })
    expect(detectInAppBrowser('Mozilla/5.0 (Android 14; Mobile; rv:120.0) Gecko/120.0 Firefox/120.0')).toEqual({
      isInApp: false,
      appName: null,
    })
  })

  it('prioritizes installed -> native -> in-app -> ios-safari -> manual', () => {
    expect(
      resolveInstallMode({ isInstalled: true, hasNativePrompt: true, userAgent: 'Chrome' }),
    ).toBe('installed')
    expect(
      resolveInstallMode({ isInstalled: false, hasNativePrompt: true, userAgent: 'Telegram' }),
    ).toBe('native')
    expect(
      resolveInstallMode({ isInstalled: false, hasNativePrompt: false, userAgent: 'iPhone Instagram' }),
    ).toBe('in-app')
    expect(
      resolveInstallMode({
        isInstalled: false,
        hasNativePrompt: false,
        userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) Safari/604.1',
      }),
    ).toBe('ios-safari')
    expect(
      resolveInstallMode({
        isInstalled: false,
        hasNativePrompt: false,
        userAgent: 'Mozilla/5.0 (Linux; Android 14) Chrome/125.0',
      }),
    ).toBe('manual')
  })

  it('persists dismissal cooldown for 7 days and expires cleanly', () => {
    const storage = makeMemoryStorage()
    const now = 1_700_000_000_000

    expect(isInstallBannerDismissed(storage, now)).toBe(false)
    dismissInstallBanner(storage, now)
    expect(storage.data[INSTALL_DISMISS_STORAGE_KEY]).toBe(
      String(now + INSTALL_DISMISS_COOLDOWN_MS),
    )
    expect(isInstallBannerDismissed(storage, now + 1000)).toBe(true)
    expect(isInstallBannerDismissed(storage, now + INSTALL_DISMISS_COOLDOWN_MS + 1)).toBe(false)
  })

  it('suppresses banner when installed or dismissed', () => {
    expect(shouldShowInstallBanner({ mode: 'installed', dismissed: false })).toBe(false)
    expect(shouldShowInstallBanner({ mode: 'native', dismissed: true })).toBe(false)
    expect(shouldShowInstallBanner({ mode: 'native', dismissed: false })).toBe(true)
    expect(shouldShowInstallBanner({ mode: 'ios-safari', dismissed: false })).toBe(true)
    expect(shouldShowInstallBanner({ mode: 'in-app', dismissed: false })).toBe(true)
    expect(shouldShowInstallBanner({ mode: 'manual', dismissed: false })).toBe(true)
  })
})
