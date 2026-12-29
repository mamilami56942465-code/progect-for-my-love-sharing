import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/workspace.css'
import './mysteryQuest/styles/mysteryQuest.css'
import './moments/styles/moments.css'
import { ErrorBoundary } from './firebase/errorHandler'
import { LoveSharingApp } from './LoveSharingApp'

const CHUNK_RECOVER_KEY = 'ls_chunk_recover_once'

async function clearStaleServiceWorkersAndCaches(): Promise<boolean> {
  let cleared = false
  try {
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations()
      if (regs.length > 0) {
        await Promise.all(regs.map((reg) => reg.unregister()))
        cleared = true
      }
    }
  } catch {
    // Ignore restricted SW APIs
  }
  try {
    if ('caches' in window) {
      const keys = await window.caches.keys()
      const staleKeys = keys.filter(
        (key) => key.startsWith('workbox-') || key.startsWith('google-fonts-'),
      )
      if (staleKeys.length > 0) {
        await Promise.all(staleKeys.map((key) => window.caches.delete(key)))
        cleared = true
      }
    }
  } catch {
    // Ignore restricted Cache APIs
  }
  return cleared
}

async function recoverFromStaleBundle(): Promise<void> {
  try {
    if (sessionStorage.getItem(CHUNK_RECOVER_KEY) === '1') return
    sessionStorage.setItem(CHUNK_RECOVER_KEY, '1')
  } catch {
    return
  }

  await clearStaleServiceWorkersAndCaches()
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

  // Permanently clear legacy Workbox service workers so phones never get stuck on old HTML/CSS.
  void clearStaleServiceWorkersAndCaches()
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <LoveSharingApp />
    </ErrorBoundary>
  </StrictMode>,
)
