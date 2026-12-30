import { useCallback, useEffect, useState } from 'react'
import { Check, Eye, EyeOff, Flag, Loader2, Plus, RefreshCw, RotateCcw, Trash2, X } from 'lucide-react'
import { extractUserFacingError } from '../../firebase/errorHandler'
import {
  deleteMomentByLeader,
  loadAllMomentsForLeader,
  loadMomentReportsForLeader,
  resolveMomentReportByLeader,
  setMomentStatusByLeader,
  wipeAllMomentsAndStoriesByLeader,
} from '../repository'
import { MomentComposerSheet } from './MomentComposerSheet'
import { formatRelativeMomentTime } from '../ranking'
import { MOMENT_CATEGORY_MAP, type MomentRecord, type MomentReportRecord } from '../types'

interface LeaderMomentsViewProps {
  leaderName: string
  familyNames: string[]
  onBackToFeed?: () => void
  onFeedback?: (msg: string) => void
}

export function LeaderMomentsView({
  leaderName,
  familyNames,
  onBackToFeed,
  onFeedback,
}: LeaderMomentsViewProps) {
  const [moments, setMoments] = useState<MomentRecord[]>([])
  const [reports, setReports] = useState<MomentReportRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [filter, setFilter] = useState<'all' | 'published' | 'hidden' | 'reported'>('all')
  const [composerOpen, setComposerOpen] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [resetDialogOpen, setResetDialogOpen] = useState(false)
  const [resetConfirmText, setResetConfirmText] = useState('')
  const [resetting, setResetting] = useState(false)
  const [resetProgress, setResetProgress] = useState('')

  const refresh = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const [allMoments, allReports] = await Promise.all([
        loadAllMomentsForLeader(),
        loadMomentReportsForLeader(),
      ])
      setMoments(allMoments)
      setReports(allReports)
    } catch (err) {
      setError(extractUserFacingError(err))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    void Promise.all([loadAllMomentsForLeader(), loadMomentReportsForLeader()])
      .then(([allMoments, allReports]) => {
        if (!active) return
        setError('')
        setMoments(allMoments)
        setReports(allReports)
        setLoading(false)
      })
      .catch((err) => {
        if (!active) return
        setError(extractUserFacingError(err))
        setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  const openReports = reports.filter((r) => r.status === 'open')
  const filtered = moments.filter((m) => {
    if (filter === 'published') return m.status === 'published'
    if (filter === 'hidden') return m.status === 'hidden'
    if (filter === 'reported') return m.reportCount > 0
    return true
  })

  const handleToggleVisibility = async (moment: MomentRecord) => {
    const nextStatus = moment.status === 'hidden' ? 'published' : 'hidden'
    setBusyId(moment.id)
    try {
      await setMomentStatusByLeader(moment.id, nextStatus)
      setMoments((prev) => prev.map((m) => (m.id === moment.id ? { ...m, status: nextStatus } : m)))
      onFeedback?.(nextStatus === 'hidden' ? `Hidden "${moment.title}".` : `Restored "${moment.title}".`)
    } catch (err) {
      setError(extractUserFacingError(err))
    } finally {
      setBusyId(null)
    }
  }

  const handleDelete = async (moment: MomentRecord) => {
    setBusyId(moment.id)
    try {
      await deleteMomentByLeader(moment)
      setMoments((prev) => prev.filter((m) => m.id !== moment.id))
      setConfirmDeleteId(null)
      onFeedback?.(`Deleted "${moment.title}".`)
    } catch (err) {
      setError(extractUserFacingError(err))
    } finally {
      setBusyId(null)
    }
  }

  const handleResolveReport = async (reportId: string) => {
    setBusyId(reportId)
    try {
      await resolveMomentReportByLeader(reportId)
      setReports((prev) => prev.map((r) => (r.id === reportId ? { ...r, status: 'resolved' } : r)))
      onFeedback?.('Report marked resolved.')
    } catch (err) {
      setError(extractUserFacingError(err))
    } finally {
      setBusyId(null)
    }
  }

  const handleConfirmCleanSlateReset = async () => {
    if (resetting || resetConfirmText.trim().toUpperCase() !== 'RESET') return
    setResetting(true)
    setError('')
    setResetProgress('Starting clean-slate reset…')
    try {
      const summary = await wipeAllMomentsAndStoriesByLeader((lbl) => setResetProgress(lbl))
      setMoments([])
      setReports([])
      setResetDialogOpen(false)
      setResetConfirmText('')
      setResetProgress('')
      onFeedback?.(
        `Clean-slate reset complete: removed ${summary.momentsDeleted} post${summary.momentsDeleted === 1 ? '' : 's'}, ${summary.storiesDeleted} stor${summary.storiesDeleted === 1 ? 'y' : 'ies'}, and ${summary.reportsDeleted} report${summary.reportsDeleted === 1 ? '' : 's'}.`,
      )
    } catch (err) {
      setError(extractUserFacingError(err))
    } finally {
      setResetting(false)
      setResetProgress('')
    }
  }

  return (
    <section className="ls-stack">
      <div className="ls-sheet">
        <div className="mm-leader-head">
          <div>
            <h2 className="ls-section-title">KOINONIA Moderation</h2>
            <p className="ls-muted-sm">
              {moments.length} cloud post{moments.length === 1 ? '' : 's'} · {openReports.length} open report
              {openReports.length === 1 ? '' : 's'}
            </p>
          </div>
          <div className="mm-leader-actions">
            {onBackToFeed ? (
              <button type="button" className="ls-btn ls-btn-ghost ls-btn-sm" onClick={onBackToFeed}>
                Open KOINONIA
              </button>
            ) : null}
            <button
              type="button"
              className="ls-btn ls-btn-ghost ls-btn-sm"
              onClick={() => {
                setResetConfirmText('')
                setResetDialogOpen(true)
              }}
              disabled={loading || resetting}
            >
              <RotateCcw size={14} aria-hidden="true" />
              <span>Reset Feed</span>
            </button>
            <button
              type="button"
              className="ls-btn ls-btn-ghost ls-btn-sm"
              onClick={() => void refresh()}
              disabled={loading}
              aria-label="Refresh KOINONIA posts"
            >
              <RefreshCw size={15} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="ls-btn ls-btn-primary ls-btn-sm"
              onClick={() => setComposerOpen(true)}
            >
              <Plus size={15} aria-hidden="true" />
              <span>New Post</span>
            </button>
          </div>
        </div>

        <div className="mm-leader-filters" role="tablist" aria-label="Filter moments">
          {(['all', 'published', 'hidden', 'reported'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={filter === tab}
              className={`mm-filter-tab ${filter === tab ? 'is-active' : ''}`}
              onClick={() => setFilter(tab)}
            >
              {tab === 'all'
                ? 'All'
                : tab === 'published'
                  ? 'Live'
                  : tab === 'hidden'
                    ? 'Hidden'
                    : `Reported (${moments.filter((m) => m.reportCount > 0).length})`}
            </button>
          ))}
        </div>

        {error ? (
          <p className="ls-error-line" role="alert">
            {error}
          </p>
        ) : null}

        {loading ? (
          <p className="ls-muted-sm">Loading posts…</p>
        ) : filtered.length === 0 ? (
          <p className="ls-muted-sm">
            Zero cloud posts in this view. Your feed is at a clean starting state.
          </p>
        ) : (
          <div className="mm-leader-list">
            {filtered.map((moment) => {
              const cover = moment.mediaItems[0]
              const thumbUrl = cover?.posterUrl || cover?.url
              return (
                <article key={moment.id} className="mm-leader-row">
                  <div className="mm-leader-thumb">
                    {thumbUrl ? (
                      <img src={thumbUrl} alt={moment.title} referrerPolicy="no-referrer" />
                    ) : null}
                  </div>
                  <div className="mm-leader-info">
                    <p className="mm-leader-kicker">
                      {MOMENT_CATEGORY_MAP[moment.category].label} · {moment.familyLabel} ·{' '}
                      {formatRelativeMomentTime(moment.createdAtMs)}
                      {moment.status === 'hidden' ? ' · Hidden' : ''}
                    </p>
                    <h3 className="mm-leader-title">{moment.title}</h3>
                    <p className="mm-leader-stats ls-mono">
                      {moment.viewCount} views · {moment.loveCount} likes · {moment.amenCount} amens ·{' '}
                      {moment.saveCount} saved
                      {moment.reportCount > 0 ? ` · ${moment.reportCount} report` : ''}
                    </p>
                  </div>
                  <div className="mm-leader-row-actions">
                    <button
                      type="button"
                      className="ls-btn ls-btn-ghost ls-btn-sm"
                      disabled={busyId === moment.id}
                      onClick={() => void handleToggleVisibility(moment)}
                      aria-label={moment.status === 'hidden' ? `Restore ${moment.title}` : `Hide ${moment.title}`}
                    >
                      {moment.status === 'hidden' ? (
                        <>
                          <Eye size={14} aria-hidden="true" />
                          <span>Restore</span>
                        </>
                      ) : (
                        <>
                          <EyeOff size={14} aria-hidden="true" />
                          <span>Hide</span>
                        </>
                      )}
                    </button>
                    {confirmDeleteId === moment.id ? (
                      <button
                        type="button"
                        className="ls-btn ls-btn-danger ls-btn-sm"
                        disabled={busyId === moment.id}
                        onClick={() => void handleDelete(moment)}
                      >
                        Confirm delete
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="ls-icon-btn"
                        disabled={busyId === moment.id}
                        onClick={() => setConfirmDeleteId(moment.id)}
                        aria-label={`Delete ${moment.title}`}
                      >
                        <Trash2 size={15} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </div>

      {openReports.length > 0 ? (
        <div className="ls-sheet">
          <h3 className="ls-section-title">Open Reports</h3>
          <div className="mm-leader-list">
            {openReports.map((rep) => (
              <div key={rep.id} className="mm-report-row">
                <Flag size={16} aria-hidden="true" />
                <div className="mm-leader-info">
                  <strong>{rep.momentTitle}</strong>
                  <p className="ls-muted-sm">{rep.reason}</p>
                </div>
                <button
                  type="button"
                  className="ls-btn ls-btn-ghost ls-btn-sm"
                  disabled={busyId === rep.id}
                  onClick={() => void handleResolveReport(rep.id)}
                >
                  <Check size={14} aria-hidden="true" />
                  <span>Resolve</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {resetDialogOpen ? (
        <div
          className="mm-sheet-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="mm-reset-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !resetting) setResetDialogOpen(false)
          }}
        >
          <div className="mm-sheet mm-sheet-compact">
            <div className="mm-sheet-handle" aria-hidden="true" />
            <header className="mm-sheet-header">
              <div>
                <h2 id="mm-reset-title" className="mm-sheet-title">
                  Clean-slate feed reset
                </h2>
                <p className="mm-sheet-sub">Leader-only permanent wipe</p>
              </div>
              <button
                type="button"
                className="mm-icon-btn-light"
                disabled={resetting}
                onClick={() => setResetDialogOpen(false)}
                aria-label="Close reset dialog"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </header>
            <div className="mm-sheet-body">
              <p className="mm-confirm-copy">
                This permanently deletes all previously published cloud posts, photos, comments,
                reactions, 24-hour stories, and reports, and clears local drafts cached on this device.
              </p>
              <label className="mm-field">
                <span>Type RESET to confirm</span>
                <input
                  type="text"
                  value={resetConfirmText}
                  onChange={(e) => setResetConfirmText(e.target.value)}
                  placeholder="RESET"
                  disabled={resetting}
                  autoComplete="off"
                />
              </label>
              {resetProgress ? (
                <p className="ls-muted-sm">
                  <Loader2 size={14} className="mm-spin" aria-hidden="true" /> {resetProgress}
                </p>
              ) : null}
            </div>
            <footer className="mm-sheet-footer">
              <button
                type="button"
                className="mm-btn-secondary"
                disabled={resetting}
                onClick={() => setResetDialogOpen(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="mm-btn-danger"
                disabled={resetting || resetConfirmText.trim().toUpperCase() !== 'RESET'}
                onClick={() => void handleConfirmCleanSlateReset()}
              >
                {resetting ? 'Resetting…' : 'Wipe All Posts & Stories'}
              </button>
            </footer>
          </div>
        </div>
      ) : null}

      <MomentComposerSheet
        open={composerOpen}
        onClose={() => setComposerOpen(false)}
        canPublishToCloud={true}
        defaultAuthorName={leaderName || 'Leadership Team'}
        defaultFamilyLabel="All Families"
        authorKind="leader"
        familyOptions={['All Families', ...familyNames]}
        onPublished={(created) => {
          setMoments((prev) => [created, ...prev])
          onFeedback?.(`Published "${created.title}".`)
        }}
      />
    </section>
  )
}
