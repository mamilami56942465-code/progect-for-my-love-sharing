import { useState } from 'react'
import { ChevronRight, Upload } from 'lucide-react'
import type { LeaderWorkspaceData } from '../firebase/types'
import { formatAddisDateTime } from '../data/dateUtils'
import { LOVE_SHARE_2019_GROUPS } from '../data/loveShare2019Directory'
import { hasSyntheticSeedRecords } from '../firebase/repository'
import { AccessibleDialog } from './AccessibleDialog'

type LeaderOverviewViewProps = {
  workspace: LeaderWorkspaceData
  onNavigate: (tab: 'members' | 'families' | 'activities' | 'continuity') => void
  onImportLoveShare2019?: () => Promise<void>
  busy?: boolean
}

export function LeaderOverviewView({
  workspace,
  onNavigate,
  onImportLoveShare2019,
  busy = false,
}: LeaderOverviewViewProps) {
  const [importConfirmOpen, setImportConfirmOpen] = useState(false)
  const activeMembers = workspace.members.filter((m) => m.status === 'active')
  const unassignedActive = activeMembers.filter((m) => !m.familyId)
  const activeFamilies = workspace.families.filter((f) => f.status === 'active')
  const pendingAccounts = workspace.users.filter((u) => u.status === 'pending')
  const activeSemester = workspace.semesters.find((s) => s.status === 'active') ?? null

  const hasFullLoveShare2019 = LOVE_SHARE_2019_GROUPS.every(
    (group) =>
      workspace.families.some((family) => family.id === group.id) &&
      group.members.every((m) => workspace.members.some((wm) => wm.id === m.id)),
  )
  const hasSyntheticRecords = hasSyntheticSeedRecords(workspace)

  return (
    <div className="ls-view-stack">
      {(hasSyntheticRecords || !hasFullLoveShare2019) && onImportLoveShare2019 ? (
        <section className="ls-sheet ls-inline-between" aria-label="Directory sync">
          <h2 className="ls-sheet-title">Love Share 2019</h2>
          <button
            type="button"
            className="ls-btn ls-btn-primary ls-btn-sm"
            onClick={() => setImportConfirmOpen(true)}
            disabled={busy}
          >
            <Upload size={15} aria-hidden="true" />
            <span>{busy ? 'Syncing…' : 'Sync directory'}</span>
          </button>
        </section>
      ) : null}

      <section className="ls-sheet ls-kpi-strip" aria-label="Summary">
        <button type="button" className="ls-kpi-cell" onClick={() => onNavigate('members')}>
          <span className="ls-score-label">Members</span>
          <span className="ls-kpi-num ls-mono">{activeMembers.length}</span>
        </button>

        <button type="button" className="ls-kpi-cell" onClick={() => onNavigate('families')}>
          <span className="ls-score-label">Families</span>
          <span className="ls-kpi-num ls-mono">{activeFamilies.length}</span>
        </button>

        <button type="button" className="ls-kpi-cell" onClick={() => onNavigate('activities')}>
          <span className="ls-score-label">Activities</span>
          <span className="ls-kpi-num ls-mono">{workspace.activities.length}</span>
        </button>

        <button type="button" className="ls-kpi-cell" onClick={() => onNavigate('continuity')}>
          <span className="ls-score-label">Pending</span>
          <span className="ls-kpi-num ls-mono">{pendingAccounts.length}</span>
        </button>
      </section>

      <div className="ls-two-col">
        <section className="ls-sheet" aria-label="Quick actions">
          <div className="ls-sheet-head">
            <h2 className="ls-sheet-title">Status</h2>
          </div>
          <ul className="ls-tap-list">
            <li>
              <button type="button" className="ls-tap-row" onClick={() => onNavigate('members')}>
                <div>
                  <p className="ls-row-title">Unassigned members</p>
                  <p className="ls-muted-sm ls-mono">{unassignedActive.length}</p>
                </div>
                <ChevronRight size={16} aria-hidden="true" className="ls-muted-icon" />
              </button>
            </li>
            <li>
              <button type="button" className="ls-tap-row" onClick={() => onNavigate('activities')}>
                <div>
                  <p className="ls-row-title">Semester</p>
                  <p className="ls-muted-sm">{activeSemester ? activeSemester.name : 'None'}</p>
                </div>
                <ChevronRight size={16} aria-hidden="true" className="ls-muted-icon" />
              </button>
            </li>
            <li>
              <button type="button" className="ls-tap-row" onClick={() => onNavigate('continuity')}>
                <div>
                  <p className="ls-row-title">Pending approvals</p>
                  <p className="ls-muted-sm ls-mono">{pendingAccounts.length}</p>
                </div>
                <ChevronRight size={16} aria-hidden="true" className="ls-muted-icon" />
              </button>
            </li>
          </ul>
        </section>

        <section className="ls-sheet" aria-label="Recent log">
          <div className="ls-sheet-head">
            <h2 className="ls-sheet-title">Recent</h2>
            <button
              type="button"
              className="ls-text-btn"
              onClick={() => onNavigate('continuity')}
            >
              All
            </button>
          </div>
          {workspace.auditLogs.length === 0 ? (
            <p className="ls-muted-sm">No entries</p>
          ) : (
            <ul className="ls-clean-list">
              {workspace.auditLogs.slice(0, 5).map((log) => (
                <li key={log.id} className="ls-audit-row">
                  <p className="ls-row-title">{log.summary}</p>
                  <p className="ls-muted-sm ls-mono">{formatAddisDateTime(log.createdAt)}</p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <AccessibleDialog
        open={importConfirmOpen}
        title="Sync Love Share 2019"
        onClose={() => setImportConfirmOpen(false)}
      >
        <div className="ls-form">
          <ul className="ls-import-preview-list">
            {LOVE_SHARE_2019_GROUPS.map((group) => (
              <li key={group.id} className="ls-import-preview-item">
                <span className="ls-row-title">{group.name}</span>
                <span className="ls-muted-sm ls-mono">{group.members.length}</span>
              </li>
            ))}
          </ul>
          <div className="ls-actions-end">
            <button
              type="button"
              className="ls-btn ls-btn-ghost"
              onClick={() => setImportConfirmOpen(false)}
              disabled={busy}
            >
              Cancel
            </button>
            <button
              type="button"
              className="ls-btn ls-btn-primary"
              disabled={busy}
              onClick={async () => {
                if (!onImportLoveShare2019) return
                await onImportLoveShare2019()
                setImportConfirmOpen(false)
              }}
            >
              {busy ? 'Syncing…' : 'Sync'}
            </button>
          </div>
        </div>
      </AccessibleDialog>
    </div>
  )
}
