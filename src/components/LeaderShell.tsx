import type { ReactNode } from 'react'
import {
  CalendarCheck,
  Compass,
  Film,
  Home,
  LayoutGrid,
  LogOut,
  Shield,
  Users,
  X,
} from 'lucide-react'
import { PWAInstallButton } from './PWAInstallButton'

export type LeaderTab =
  | 'overview'
  | 'members'
  | 'families'
  | 'activities'
  | 'mystery'
  | 'moments'
  | 'continuity'

const NAV_ITEMS: Array<{
  id: LeaderTab
  label: string
  shortLabel: string
  icon: typeof LayoutGrid
}> = [
  { id: 'overview', label: 'Overview', shortLabel: 'Home', icon: LayoutGrid },
  { id: 'members', label: 'Members', shortLabel: 'Members', icon: Users },
  { id: 'families', label: 'Families', shortLabel: 'Families', icon: Home },
  { id: 'activities', label: 'Activities', shortLabel: 'Events', icon: CalendarCheck },
  { id: 'mystery', label: 'Mystery Quest', shortLabel: 'Quest', icon: Compass },
  { id: 'moments', label: 'KOINONIA', shortLabel: 'KOINONIA', icon: Film },
  { id: 'continuity', label: 'Access', shortLabel: 'Access', icon: Shield },
]

type LeaderShellProps = {
  activeTab: LeaderTab
  onSelectTab: (tab: LeaderTab) => void
  leaderName: string
  leaderEmail: string
  feedback?: string
  onDismissFeedback?: () => void
  onSignOut: () => Promise<void>
  onBackToMoments?: () => void
  previewBanner?: string
  children: ReactNode
}

export function LeaderShell({
  activeTab,
  onSelectTab,
  leaderName,
  leaderEmail,
  feedback,
  onDismissFeedback,
  onSignOut,
  onBackToMoments,
  previewBanner,
  children,
}: LeaderShellProps) {
  const activeMeta = NAV_ITEMS.find((item) => item.id === activeTab) ?? NAV_ITEMS[0]

  return (
    <div className="ls-admin-shell">
      <aside className="ls-sidebar" aria-label="Admin navigation">
        <div className="ls-sidebar-head">
          <img src="/pwa-192x192.png" alt="Love Sharing" className="ls-brand-icon-sm" />
          <div>
            <p className="ls-sidebar-title">Love Sharing</p>
            <p className="ls-sidebar-sub">AMUECSF</p>
          </div>
        </div>

        <nav className="ls-sidebar-nav">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon
            const active = item.id === activeTab
            return (
              <button
                key={item.id}
                type="button"
                className={`ls-nav-btn ${active ? 'ls-nav-active' : ''}`}
                aria-current={active ? 'page' : undefined}
                onClick={() => onSelectTab(item.id)}
              >
                <Icon size={18} aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            )
          })}
        </nav>

        <div className="ls-sidebar-foot">
          <div className="ls-user-meta">
            <p className="ls-user-name">{leaderName}</p>
            <p className="ls-user-email">{leaderEmail}</p>
          </div>
          <PWAInstallButton variant="compact" fullWidth />
          {onBackToMoments ? (
            <button
              type="button"
              className="ls-btn ls-btn-ghost ls-btn-sm ls-btn-full"
              onClick={onBackToMoments}
            >
              <Film size={15} aria-hidden="true" />
              <span>Open KOINONIA</span>
            </button>
          ) : null}
          <button
            type="button"
            className="ls-btn ls-btn-ghost ls-btn-sm ls-btn-full"
            onClick={onSignOut}
          >
            <LogOut size={15} aria-hidden="true" />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      <div className="ls-main-col">
        {previewBanner ? <div className="ls-preview-strip">{previewBanner}</div> : null}

        <header className="ls-topbar">
          <div className="ls-topbar-left">
            <img
              src="/pwa-192x192.png"
              alt="Love Sharing"
              className="ls-brand-icon-sm ls-mobile-only"
            />
            <h1 className="ls-page-title">{activeMeta.label}</h1>
          </div>
          <div className="ls-topbar-actions ls-mobile-only">
            <button
              type="button"
              className="ls-icon-btn"
              onClick={() => onSelectTab('moments')}
              aria-label="Moderate KOINONIA"
            >
              <Film size={18} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="ls-icon-btn"
              onClick={() => onSelectTab('continuity')}
              aria-label="Manage access and backups"
              aria-current={activeTab === 'continuity' ? 'page' : undefined}
            >
              <Shield size={18} aria-hidden="true" />
            </button>
            <PWAInstallButton variant="compact" />
            <button
              type="button"
              className="ls-icon-btn"
              onClick={onSignOut}
              aria-label="Sign out"
            >
              <LogOut size={18} aria-hidden="true" />
            </button>
          </div>
        </header>

        {feedback ? (
          <div className="ls-toast" role="status" aria-live="polite">
            <span>{feedback}</span>
            {onDismissFeedback ? (
              <button
                type="button"
                className="ls-icon-btn-sm"
                onClick={onDismissFeedback}
                aria-label="Dismiss"
              >
                <X size={15} aria-hidden="true" />
              </button>
            ) : null}
          </div>
        ) : null}

        <main className="ls-content">{children}</main>
      </div>

      <nav className="ls-bottom-nav" aria-label="Mobile navigation">
        {NAV_ITEMS.filter((item) => item.id !== 'moments' && item.id !== 'continuity').map((item) => {
          const Icon = item.icon
          const active = item.id === activeTab
          return (
            <button
              key={item.id}
              type="button"
              className={`ls-bottom-btn ${active ? 'ls-bottom-active' : ''}`}
              aria-current={active ? 'page' : undefined}
              onClick={() => onSelectTab(item.id)}
            >
              <Icon size={20} strokeWidth={active ? 2.25 : 1.75} aria-hidden="true" />
              <span>{item.shortLabel}</span>
            </button>
          )
        })}
      </nav>
    </div>
  )
}
