import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import './styles/workspace.css'
import './mysteryQuest/styles/mysteryQuest.css'
import './moments/styles/moments.css'
import { ErrorBoundary } from './firebase/errorHandler'
import { LoveSharingApp } from './LoveSharingApp'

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
