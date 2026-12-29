import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import './styles/workspace.css'
import './mysteryQuest/styles/mysteryQuest.css'
import './moments/styles/moments.css'
import { ErrorBoundary } from './firebase/errorHandler'
import { LoveSharingApp } from './LoveSharingApp'

const SW_RELOAD_KEY = 'ls_sw_reload_once'
const CHUNK_RECOVER_KEY = 'ls_chunk_recover_once'

async function recoverFromStaleBundle(): Promise<void> {
  try {
    if (sessionStorage.getItem(CHUNK_RECOVER_KEY) === '1') return
    sessionStorage.setItem(CHUNK_RECOVER_KEY, '1')
  } catch {
    return
  }

  try {
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations()
      await Promise.all(regs.map((reg) => reg.unregister()))
    }
    if ('caches' in window) {
      const keys = await window.caches.keys()
      await Promise.all(keys.map((key) => window.caches.delete(key)))
    }
  } catch {
    // Proceed with reload even if cache cleanup is restricted
  }
  window.location.reload()
}

if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', (event) => {
    event.preventDefault()
    void recoverFromStaleBundle()
  })

  window.addEventListener(
    'error',
    (event) => {
      const target = event.target as HTMLScriptElement | HTMLLinkElement | null
      const url = target && ('src' in target ? target.src : 'href' in target ? target.href : '')
      if (typeof url === 'string' && url.includes('/assets/')) {
        void recoverFromStaleBundle()
      }
    },
    true,
  )
}

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  if (import.meta.env.DEV) {
    void navigator.serviceWorker
      .getRegistrations()
      .then((registrations) => Promise.all(registrations.map((reg) => reg.unregister())))
      .catch(() => {})
  } else {
    const hadController = Boolean(navigator.serviceWorker.controller)
    let refreshing = false

    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || refreshing) return
      try {
        if (sessionStorage.getItem(SW_RELOAD_KEY) === '1') return
        sessionStorage.setItem(SW_RELOAD_KEY, '1')
      } catch {
        return
      }
      refreshing = true
      window.location.reload()
    })

    registerSW({
      immediate: true,
      onRegisteredSW(_swUrl, registration) {
        if (!registration) return
        const checkForUpdate = () => {
          if (navigator.onLine) {
            void registration.update().catch(() => {})
          }
        }
        checkForUpdate()
        window.setInterval(checkForUpdate, 15 * 60 * 1000)
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') checkForUpdate()
        })
      },
    })
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <LoveSharingApp />
    </ErrorBoundary>
  </StrictMode>,
)
