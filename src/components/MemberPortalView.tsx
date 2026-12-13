import { useMemo, useRef, useState, type ChangeEvent, type ReactNode } from 'react'
import {
  Bell,
  BellRing,
  Calendar,
  Camera,
  Check,
  ChevronRight,
  Clock,
  LogOut,
  Trash2,
  Users,
  X,
} from 'lucide-react'
import type { MemberCodePortalDoc, MemberPortalData, UserProfileDoc } from '../firebase/types'
import {
  ACTIVITY_CATEGORY_LABELS,
  DEFAULT_MEMBER_STARTING_POINTS,
  PARTICIPATION_STATUS_LABELS,
  type ExtendedParticipationStatus,
} from '../data/competitionPolicy'
import { formatAddisDate, todayAddisIsoDate } from '../data/dateUtils'
import { compressProfileImageFile } from '../data/imageCompress'
import {
  computeEvaluationFromRate,
  type PortalActivitySummary,
} from '../data/memberCodeModel'
import {
  getActivityTimingLabel,
  partitionMemberFeedActivities,
} from '../data/taskFeed'
import { useTaskNotifications } from '../hooks/useTaskNotifications'
import { AccessibleDialog } from './AccessibleDialog'
import { PWAInstallButton } from './PWAInstallButton'

type ActivityFilter = 'all' | 'upcoming' | 'done'

type CodeMemberProfileProps = {
  portal: MemberCodePortalDoc
  onUpdatePhoto: (photoDataUrl: string | null) => Promise<void>
  onSignOut: () => Promise<void> | void
  previewBanner?: string
  mysteryEntrySlot?: ReactNode
  mysteryFullView?: ReactNode
}

const DONE_STATUSES = new Set<ExtendedParticipationStatus>([
  'participated',
  'participated-on-time',
  'participated-late',
])

function getInitials(fullName: string): string {
  const cleaned = fullName
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^a-zA-Z\s]/g, ' ')
    .trim()
  const parts = cleaned.split(/\s+/).filter(Boolean)
  if (parts.length === 0) return 'LS'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
}

export function CodeMemberProfileView({
  portal,
  onUpdatePhoto,
  onSignOut,
  previewBanner,
  mysteryEntrySlot,
  mysteryFullView,
}: CodeMemberProfileProps) {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [activityFilter, setActivityFilter] = useState<ActivityFilter>('all')
  const [selectedTask, setSelectedTask] = useState<PortalActivitySummary | null>(null)
  const [photoBusy, setPhotoBusy] = useState(false)
  const [photoError, setPhotoError] = useState('')

  const todayIso = todayAddisIsoDate()
  const memberKey = portal.code !== '---' ? portal.code : portal.memberId

  const {
    permission,
    requestPermission,
    unseenIds,
    activeBannerTask,
    markSeen,
    dismissBanner,
  } = useTaskNotifications(memberKey, portal.activities)

  const handlePhotoChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setPhotoError('')
    setPhotoBusy(true)
    try {
      const compressed = await compressProfileImageFile(file)
      await onUpdatePhoto(compressed)
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : 'Upload failed.')
    } finally {
      setPhotoBusy(false)
    }
  }

  const handleRemovePhoto = async () => {
    setPhotoError('')
    setPhotoBusy(true)
    try {
      await onUpdatePhoto(null)
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : 'Remove failed.')
    } finally {
      setPhotoBusy(false)
    }
  }

  const { weeklyAndUpcoming, past } = useMemo(
    () => partitionMemberFeedActivities(portal.activities, todayIso),
    [portal.activities, todayIso],
  )

  const orderedAllActivities = useMemo(
    () => [...weeklyAndUpcoming, ...past],
    [weeklyAndUpcoming, past],
  )

  const filteredActivities = useMemo(() => {
    if (activityFilter === 'upcoming') return weeklyAndUpcoming
    if (activityFilter === 'done') {
      return orderedAllActivities.filter((act) => DONE_STATUSES.has(act.status))
    }
    return orderedAllActivities
  }, [orderedAllActivities, weeklyAndUpcoming, activityFilter])

  const friends = useMemo(
    () => portal.familyMembers.filter((m) => m.memberId !== portal.memberId),
    [portal.familyMembers, portal.memberId],
  )

  const openTaskDetails = (task: PortalActivitySummary) => {
    markSeen(task.activityId)
    setSelectedTask(task)
  }

  return (
    <div className="ls-portal-shell">
      {previewBanner ? <div className="ls-preview-strip">{previewBanner}</div> : null}

      <header className="ls-portal-bar">
        <div className="ls-portal-brand">
          <img src="/pwa-192x192.png" alt="Love Sharing" className="ls-brand-icon-sm" />
          <span className="ls-portal-brand-name">Love Sharing</span>
        </div>
        <div className="ls-portal-actions">
          {permission === 'default' ? (
            <button
              type="button"
              className="ls-btn ls-btn-ghost ls-btn-sm"
              onClick={() => void requestPermission()}
            >
              <Bell size={15} aria-hidden="true" />
              <span>Alerts</span>
            </button>
          ) : permission === 'granted' ? (
            <span className="ls-alert-on-tag" aria-label="Phone alerts enabled">
              <BellRing size={14} aria-hidden="true" />
              <span>Alerts on</span>
            </span>
          ) : null}
          <PWAInstallButton variant="compact" />
          <button type="button" className="ls-btn ls-btn-ghost ls-btn-sm" onClick={onSignOut}>
            <LogOut size={15} aria-hidden="true" />
            <span>Sign out</span>
          </button>
        </div>
      </header>

      <main className="ls-portal-main">
        {mysteryFullView ? (
          mysteryFullView
        ) : (
        <>
        {activeBannerTask ? (
          <section className="ls-task-alert-banner" role="status" aria-live="polite">
            <div className="ls-task-alert-lead">
              <span className="ls-task-alert-icon" aria-hidden="true">
                <BellRing size={17} />
              </span>
              <div className="ls-task-alert-body">
                <p className="ls-task-alert-eyebrow">New task assigned</p>
                <p className="ls-task-alert-title">{activeBannerTask.name}</p>
                <p className="ls-task-alert-meta ls-mono">
                  {formatAddisDate(activeBannerTask.date)}
                  {activeBannerTask.time ? ` · ${activeBannerTask.time}` : ''}
                </p>
              </div>
            </div>
            <div className="ls-task-alert-actions">
              <button
                type="button"
                className="ls-btn ls-btn-primary ls-btn-sm"
                onClick={() => openTaskDetails(activeBannerTask)}
              >
                View details
              </button>
              <button
                type="button"
                className="ls-icon-btn-sm"
                onClick={dismissBanner}
                aria-label="Dismiss notification"
              >
                <X size={16} />
              </button>
            </div>
          </section>
        ) : null}

        <section className="ls-sheet ls-profile-hero" aria-label="Member profile">
          <div className="ls-avatar-block">
            <button
              type="button"
              className="ls-avatar-trigger"
              onClick={() => fileInputRef.current?.click()}
              disabled={photoBusy}
              aria-label="Change profile photo"
            >
              {portal.photoDataUrl ? (
                <img
                  src={portal.photoDataUrl}
                  alt={portal.fullName}
                  className="ls-avatar-img"
                />
              ) : (
                <span className="ls-avatar-initials">{getInitials(portal.fullName)}</span>
              )}
              <span className="ls-avatar-cam" aria-hidden="true">
                <Camera size={14} />
              </span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="ls-sr-only"
              onChange={handlePhotoChange}
            />
          </div>

          <div className="ls-profile-identity">
            <div className="ls-identity-top">
              <h1 className="ls-profile-name">{portal.fullName}</h1>
              <span className="ls-code-tag ls-mono">#{portal.code}</span>
            </div>
            <p className="ls-profile-family">
              {portal.familyName ?? 'Unassigned'}
            </p>
            <div className="ls-photo-actions">
              <button
                type="button"
                className="ls-text-btn"
                onClick={() => fileInputRef.current?.click()}
                disabled={photoBusy}
              >
                {photoBusy ? 'Saving…' : portal.photoDataUrl ? 'Change photo' : 'Add photo'}
              </button>
              {portal.photoDataUrl ? (
                <button
                  type="button"
                  className="ls-text-btn ls-text-danger"
                  onClick={handleRemovePhoto}
                  disabled={photoBusy}
                >
                  <Trash2 size={13} aria-hidden="true" />
                  <span>Remove</span>
                </button>
              ) : null}
            </div>
            {photoError ? (
              <p className="ls-error-line" role="alert">
                {photoError}
              </p>
            ) : null}
          </div>
        </section>

        <section className="ls-sheet ls-score-strip" aria-label="Points and evaluation">
          <div className="ls-score-cell">
            <span className="ls-score-label">My Points</span>
            <p className="ls-score-num ls-mono ls-score-accent">
              {portal.individualPoints}
              <span className="ls-score-unit">pts</span>
            </p>
          </div>
          <div className="ls-score-cell">
            <span className="ls-score-label">Family Points</span>
            <p className="ls-score-num ls-mono">
              {portal.familyPoints}
              <span className="ls-score-unit">pts</span>
            </p>
          </div>
          <div className="ls-score-cell">
            <span className="ls-score-label">Evaluation</span>
            <p className="ls-score-num ls-mono">
              {portal.attendanceRate}%
            </p>
            <span className="ls-score-sub">{portal.evaluationLabel}</span>
          </div>
        </section>

        {mysteryEntrySlot ?? null}

        <div className="ls-portal-grid">
          <section className="ls-sheet" aria-labelledby="ls-whatsup-heading">
            <div className="ls-sheet-head">
              <div>
                <h2 id="ls-whatsup-heading" className="ls-sheet-title">
                  What&apos;s Up
                </h2>
                {weeklyAndUpcoming.length > 0 ? (
                  <p className="ls-muted-sm">
                    {weeklyAndUpcoming.length} upcoming
                  </p>
                ) : null}
              </div>
              <div className="ls-mini-tabs" role="tablist" aria-label="Filter tasks">
                {(
                  [
                    ['all', 'All'],
                    ['upcoming', 'This week'],
                    ['done', 'Done'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={activityFilter === key}
                    className={`ls-mini-tab ${activityFilter === key ? 'ls-mini-tab-active' : ''}`}
                    onClick={() => setActivityFilter(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {filteredActivities.length === 0 ? (
              <p className="ls-muted-sm">No tasks yet</p>
            ) : (
              <ul className="ls-activity-list">
                {filteredActivities.map((act) => {
                  const isDone = DONE_STATUSES.has(act.status)
                  const isNew = unseenIds.has(act.activityId)
                  const timingLabel = getActivityTimingLabel(act.date, todayIso)
                  return (
                    <li key={act.activityId} className="ls-activity-item">
                      <button
                        type="button"
                        className={`ls-activity-btn ${isNew ? 'ls-activity-btn-new' : ''}`}
                        onClick={() => openTaskDetails(act)}
                      >
                        <div
                          className={`ls-act-icon ${isDone ? 'ls-act-icon-done' : ''}`}
                          aria-hidden="true"
                        >
                          {isDone ? <Check size={14} /> : <Clock size={14} />}
                        </div>
                        <div className="ls-act-main">
                          <div className="ls-act-title-row">
                            <p className="ls-row-title">{act.name}</p>
                            {isNew ? (
                              <span className="ls-new-marker">New</span>
                            ) : timingLabel ? (
                              <span className="ls-timing-marker">{timingLabel}</span>
                            ) : null}
                          </div>
                          <p className="ls-muted-sm">
                            {formatAddisDate(act.date)}
                            {act.time ? ` · ${act.time}` : ''} ·{' '}
                            {ACTIVITY_CATEGORY_LABELS[act.category]}
                          </p>
                          {act.description ? (
                            <p className="ls-act-preview">{act.description}</p>
                          ) : null}
                        </div>
                        <div className="ls-act-right">
                          <span className={`ls-act-status ${isDone ? 'ls-act-status-done' : ''}`}>
                            {PARTICIPATION_STATUS_LABELS[act.status]}
                          </span>
                          {act.points !== 0 ? (
                            <span className="ls-mono ls-act-pts">
                              {act.points > 0 ? `+${act.points}` : act.points} pts
                            </span>
                          ) : null}
                          <ChevronRight size={15} className="ls-muted-icon" aria-hidden="true" />
                        </div>
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>

          <section className="ls-sheet" aria-labelledby="ls-family-heading">
            <div className="ls-sheet-head">
              <h2 id="ls-family-heading" className="ls-sheet-title">
                {portal.familyName ?? 'Family'}
              </h2>
              <span className="ls-meta-mono ls-mono">
                <Users size={13} aria-hidden="true" /> {portal.familyMembers.length}
              </span>
            </div>

            {portal.parents.length > 0 ? (
              <div className="ls-subblock">
                <h3 className="ls-sublabel">Parents</h3>
                <ul className="ls-pair-list">
                  {portal.parents.map((parent) => (
                    <li key={`${parent.role}-${parent.name}`} className="ls-pair-row">
                      <span className="ls-row-title">{parent.name}</span>
                      <span className="ls-muted-sm">
                        {parent.role === 'mother' ? 'Mother' : 'Father'}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            <div className="ls-subblock">
              <h3 className="ls-sublabel">Family Members</h3>
              {friends.length === 0 ? (
                <p className="ls-muted-sm">None assigned</p>
              ) : (
                <ul className="ls-member-names-grid">
                  {friends.map((friend) => (
                    <li key={friend.memberId} className="ls-member-name-row">
                      {friend.fullName}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </div>
        </>
        )}
      </main>

      <AccessibleDialog
        open={selectedTask !== null}
        title={selectedTask?.name ?? 'Task details'}
        onClose={() => setSelectedTask(null)}
      >
        {selectedTask ? (
          <div className="ls-view-stack">
            <dl className="ls-task-detail-grid">
              <div className="ls-task-detail-item">
                <dt>When</dt>
                <dd className="ls-mono">
                  <Calendar size={13} className="ls-inline-icon" aria-hidden="true" />{' '}
                  {formatAddisDate(selectedTask.date)}
                  {selectedTask.time ? ` · ${selectedTask.time}` : ''}
                </dd>
              </div>
              <div className="ls-task-detail-item">
                <dt>Type</dt>
                <dd>{ACTIVITY_CATEGORY_LABELS[selectedTask.category]}</dd>
              </div>
              <div className="ls-task-detail-item">
                <dt>For</dt>
                <dd>{selectedTask.scopeLabel ?? 'All members'}</dd>
              </div>
              <div className="ls-task-detail-item">
                <dt>Attendance</dt>
                <dd>
                  {selectedTask.participationRequirement === 'optional' ? 'Optional' : 'Expected'}
                </dd>
              </div>
              <div className="ls-task-detail-item">
                <dt>Status</dt>
                <dd>{PARTICIPATION_STATUS_LABELS[selectedTask.status]}</dd>
              </div>
              {selectedTask.points !== 0 ? (
                <div className="ls-task-detail-item">
                  <dt>Points</dt>
                  <dd className="ls-mono ls-score-accent">
                    {selectedTask.points > 0 ? `+${selectedTask.points}` : selectedTask.points} pts
                  </dd>
                </div>
              ) : null}
            </dl>

            <div className="ls-subblock">
              <h3 className="ls-sublabel">Plan &amp; Details</h3>
              <p className="ls-task-detail-notes">
                {selectedTask.description && selectedTask.description.trim()
                  ? selectedTask.description
                  : 'No extra details provided.'}
              </p>
            </div>

            <div className="ls-actions-end">
              <button
                type="button"
                className="ls-btn ls-btn-primary"
                onClick={() => setSelectedTask(null)}
              >
                Done
              </button>
            </div>
          </div>
        ) : null}
      </AccessibleDialog>
    </div>
  )
}

type LegacyMemberPortalProps = {
  profile: UserProfileDoc
  portal: MemberPortalData
  onSignOut: () => Promise<void>
  previewBanner?: string
  mysteryEntrySlot?: ReactNode
  mysteryFullView?: ReactNode
}

/**
 * Adapter for Google-signed-in Members / Family Parents so they share the exact same
 * clean, jargon-free profile layout.
 */
export function MemberPortalView({
  profile,
  portal,
  onSignOut,
  previewBanner,
  mysteryEntrySlot,
  mysteryFullView,
}: LegacyMemberPortalProps) {
  const [localPhoto, setLocalPhoto] = useState<string | null>(
    portal.ownMember?.photoDataUrl ?? null,
  )

  const basePoints = portal.approvedPolicy?.startingPoints ?? DEFAULT_MEMBER_STARTING_POINTS
  const txSum = portal.ownTransactions.reduce((sum, tx) => sum + tx.amount, 0)
  const individualPoints = basePoints + txSum
  const familyMemberCount = Math.max(1, portal.familyPeers.length)
  const familyPoints = Math.round((familyMemberCount * basePoints + txSum) / familyMemberCount)
  const recorded = portal.ownParticipations.filter(
    (p) => p.status !== 'not-recorded' && p.status !== 'excused',
  )
  const attended = recorded.filter((p) => DONE_STATUSES.has(p.status)).length
  const attendanceRate = recorded.length > 0 ? Math.round((attended / recorded.length) * 100) : 0

  const partMap = new Map(portal.ownParticipations.map((p) => [p.activityId, p.status]))
  const snapshot: MemberCodePortalDoc = {
    code: portal.ownMember?.memberCode ?? '---',
    memberId: portal.ownMember?.id ?? profile.uid,
    fullName: portal.ownMember?.fullName ?? profile.displayName,
    status: portal.ownMember?.status ?? 'active',
    photoDataUrl: localPhoto,
    familyId: portal.ownFamily?.id ?? null,
    familyName: portal.ownFamily?.name ?? null,
    parents: portal.familyParents.map((p) => ({ name: p.parentName, role: p.role })),
    familyMembers: portal.familyPeers.map((m) => ({ memberId: m.id, fullName: m.fullName })),
    individualPoints,
    familyPoints,
    evaluationLabel: computeEvaluationFromRate(recorded.length, attendanceRate),
    attendanceRate,
    activities: portal.activities.map((a) => ({
      activityId: a.id,
      name: a.name,
      description: a.description ?? '',
      category: a.category,
      date: a.date,
      time: a.time,
      participationRequirement: a.participationRequirement,
      scopeLabel: a.familyId ? (portal.ownFamily?.name ?? 'Family') : 'All members',
      status: partMap.get(a.id) ?? 'not-recorded',
      points: 0,
    })),
    updatedAt: portal.ownMember?.updatedAt ?? '',
  }

  return (
    <CodeMemberProfileView
      portal={snapshot}
      onUpdatePhoto={async (url) => setLocalPhoto(url)}
      onSignOut={onSignOut}
      previewBanner={previewBanner}
      mysteryEntrySlot={mysteryEntrySlot}
      mysteryFullView={mysteryFullView}
    />
  )
}
