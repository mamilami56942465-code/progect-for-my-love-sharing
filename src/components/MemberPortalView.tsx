import { useMemo, useRef, useState, type ChangeEvent } from 'react'
import { Camera, Check, Clock, LogOut, Trash2, Users } from 'lucide-react'
import type { MemberCodePortalDoc, MemberPortalData, UserProfileDoc } from '../firebase/types'
import {
  ACTIVITY_CATEGORY_LABELS,
  DEFAULT_MEMBER_STARTING_POINTS,
  PARTICIPATION_STATUS_LABELS,
  type ExtendedParticipationStatus,
} from '../data/competitionPolicy'
import { formatAddisDate } from '../data/dateUtils'
import { compressProfileImageFile } from '../data/imageCompress'
import { computeEvaluationFromRate } from '../data/memberCodeModel'
import { PWAInstallButton } from './PWAInstallButton'

type ActivityFilter = 'all' | 'done' | 'upcoming'

type CodeMemberProfileProps = {
  portal: MemberCodePortalDoc
  onUpdatePhoto: (photoDataUrl: string | null) => Promise<void>
  onSignOut: () => Promise<void> | void
  previewBanner?: string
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
}: CodeMemberProfileProps) {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [activityFilter, setActivityFilter] = useState<ActivityFilter>('all')
  const [photoBusy, setPhotoBusy] = useState(false)
  const [photoError, setPhotoError] = useState('')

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

  const filteredActivities = useMemo(() => {
    return portal.activities.filter((act) => {
      if (activityFilter === 'done') return DONE_STATUSES.has(act.status)
      if (activityFilter === 'upcoming') return act.status === 'not-recorded'
      return true
    })
  }, [portal.activities, activityFilter])

  const friends = useMemo(
    () => portal.familyMembers.filter((m) => m.memberId !== portal.memberId),
    [portal.familyMembers, portal.memberId],
  )

  return (
    <div className="ls-portal-shell">
      {previewBanner ? <div className="ls-preview-strip">{previewBanner}</div> : null}

      <header className="ls-portal-bar">
        <div className="ls-portal-brand">
          <img src="/pwa-192x192.png" alt="Love Sharing" className="ls-brand-icon-sm" />
          <span className="ls-portal-brand-name">Love Sharing</span>
        </div>
        <div className="ls-portal-actions">
          <PWAInstallButton variant="compact" />
          <button type="button" className="ls-btn ls-btn-ghost ls-btn-sm" onClick={onSignOut}>
            <LogOut size={15} aria-hidden="true" />
            <span>Sign out</span>
          </button>
        </div>
      </header>

      <main className="ls-portal-main">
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

        <div className="ls-portal-grid">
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

          <section className="ls-sheet" aria-labelledby="ls-activities-heading">
            <div className="ls-sheet-head">
              <h2 id="ls-activities-heading" className="ls-sheet-title">
                Activities
              </h2>
              <div className="ls-mini-tabs" role="tablist" aria-label="Filter activities">
                {(
                  [
                    ['all', 'All'],
                    ['done', 'Done'],
                    ['upcoming', 'Upcoming'],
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
              <p className="ls-muted-sm">No activities</p>
            ) : (
              <ul className="ls-activity-list">
                {filteredActivities.map((act) => {
                  const isDone = DONE_STATUSES.has(act.status)
                  return (
                    <li key={act.activityId} className="ls-activity-row">
                      <div className={`ls-act-icon ${isDone ? 'ls-act-icon-done' : ''}`} aria-hidden="true">
                        {isDone ? <Check size={14} /> : <Clock size={14} />}
                      </div>
                      <div className="ls-act-main">
                        <p className="ls-row-title">{act.name}</p>
                        <p className="ls-muted-sm">
                          {formatAddisDate(act.date)}
                          {act.time ? ` · ${act.time}` : ''} · {ACTIVITY_CATEGORY_LABELS[act.category]}
                        </p>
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
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
        </div>
      </main>
    </div>
  )
}

type LegacyMemberPortalProps = {
  profile: UserProfileDoc
  portal: MemberPortalData
  onSignOut: () => Promise<void>
  previewBanner?: string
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
}: LegacyMemberPortalProps) {
  const [localPhoto, setLocalPhoto] = useState<string | null>(
    portal.ownMember?.photoDataUrl ?? null,
  )

  const basePoints = portal.approvedPolicy?.startingPoints ?? DEFAULT_MEMBER_STARTING_POINTS
  const txSum = portal.ownTransactions.reduce((sum, tx) => sum + tx.amount, 0)
  const individualPoints = basePoints + txSum
  const familyMemberCount = Math.max(1, portal.familyPeers.length)
  const familyPoints = familyMemberCount * basePoints + txSum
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
      category: a.category,
      date: a.date,
      time: a.time,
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
    />
  )
}
