import { useMemo, useState, type FormEvent } from 'react'
import { CalendarPlus, CheckCheck, Globe, PlusCircle, RotateCcw, Search, SlidersHorizontal, Trash2, Users } from 'lucide-react'
import type { LeaderWorkspaceData, MemberDoc, SemesterDoc } from '../firebase/types'
import {
  ACTIVITY_CATEGORY_LABELS,
  calculateFairFamilyScores,
  DEFAULT_MEMBER_STARTING_POINTS,
  EMPTY_POINTS_BY_STATUS,
  isPolicyConfigured,
  PARTICIPATION_STATUS_LABELS,
  type ActivityCategory,
  type ActivityRecord,
  type ComparisonMethod,
  type ExtendedParticipationStatus,
  type LedgerPointTransaction,
  type ParticipationRequirement,
  type PointsByStatusMap,
  type PointTransactionSource,
} from '../data/competitionPolicy'
import { formatAddisDate, todayAddisIsoDate } from '../data/dateUtils'
import { resolveMemberCode } from '../data/memberCodeModel'
import { AccessibleDialog } from './AccessibleDialog'

type LeaderActivitiesViewProps = {
  workspace: LeaderWorkspaceData
  onStartSemester: (input: { name: string; startDate: string }) => Promise<void>
  onCloseSemester: (semester: SemesterDoc, endDate: string) => Promise<void>
  onSavePolicy: (input: {
    name: string
    startingPoints: number
    comparisonMethod: ComparisonMethod
    pointsByStatus: PointsByStatusMap
    allowManualAdjustments: boolean
    notes: string
    approveImmediately: boolean
  }) => Promise<void>
  onCreateActivity: (input: {
    name: string
    description: string
    category: ActivityCategory
    date: string
    time: string
    semesterId: string
    familyId: string | null
    participationRequirement: ParticipationRequirement
  }) => Promise<string | void>
  onDeleteActivity: (activity: ActivityRecord) => Promise<void>
  onRecordParticipation: (input: {
    activity: ActivityRecord
    member: MemberDoc
    status: ExtendedParticipationStatus
  }) => Promise<void>
  onBulkRecordParticipation?: (input: {
    activity: ActivityRecord
    members: MemberDoc[]
    status: ExtendedParticipationStatus
  }) => Promise<void>
  onRecordPointTx: (input: {
    semesterId: string
    memberId: string | null
    familyIdAtTime: string | null
    category: string
    amount: number
    source: PointTransactionSource
    reason: string
  }) => Promise<void>
  onReverseTx: (tx: LedgerPointTransaction, reason: string) => Promise<void>
  onResetAllPointsTo50?: () => Promise<void>
}

export function LeaderActivitiesView({
  workspace,
  onStartSemester,
  onCloseSemester,
  onSavePolicy,
  onCreateActivity,
  onDeleteActivity,
  onRecordParticipation,
  onBulkRecordParticipation,
  onRecordPointTx,
  onReverseTx,
  onResetAllPointsTo50,
}: LeaderActivitiesViewProps) {
  const activeSemester = workspace.semesters.find((s) => s.status === 'active') ?? null
  const displaySemester = activeSemester ?? workspace.semesters[0] ?? null
  const approvedPolicy = workspace.competitionPolicies.find((p) => isPolicyConfigured(p)) ?? null

  const semesterActivities = useMemo(
    () =>
      displaySemester
        ? workspace.activities.filter((a) => a.semesterId === displaySemester.id)
        : workspace.activities,
    [workspace.activities, displaySemester],
  )

  const [scopeFilter, setScopeFilter] = useState<'all' | 'everyone' | 'family'>('all')
  const filteredSemesterActivities = useMemo(() => {
    if (scopeFilter === 'everyone') return semesterActivities.filter((a) => !a.familyId)
    if (scopeFilter === 'family') return semesterActivities.filter((a) => Boolean(a.familyId))
    return semesterActivities
  }, [semesterActivities, scopeFilter])

  const [selectedActivityId, setSelectedActivityId] = useState<string>(
    () => semesterActivities[0]?.id ?? '',
  )
  const effectiveActivityId = filteredSemesterActivities.some((a) => a.id === selectedActivityId)
    ? selectedActivityId
    : filteredSemesterActivities[0]?.id ?? ''
  const selectedActivity =
    filteredSemesterActivities.find((a) => a.id === effectiveActivityId) ?? null

  const [semesterModalOpen, setSemesterModalOpen] = useState(false)
  const [closeSemesterOpen, setCloseSemesterOpen] = useState(false)
  const [policyModalOpen, setPolicyModalOpen] = useState(false)
  const [activityModalOpen, setActivityModalOpen] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<ActivityRecord | null>(null)
  const [txModalOpen, setTxModalOpen] = useState(false)
  const [reverseTarget, setReverseTarget] = useState<LedgerPointTransaction | null>(null)
  const [bulkConfirmOpen, setBulkConfirmOpen] = useState(false)
  const [reset50Open, setReset50Open] = useState(false)
  const [rosterSearch, setRosterSearch] = useState('')
  const [rosterFamilyFilter, setRosterFamilyFilter] = useState('all')
  const [savingMemberIds, setSavingMemberIds] = useState<Record<string, boolean>>({})
  const [rosterError, setRosterError] = useState('')

  const [semName, setSemName] = useState('')
  const [semDate, setSemDate] = useState(todayAddisIsoDate())
  const [actScope, setActScope] = useState<'all' | 'family'>('all')
  const [actName, setActName] = useState('')
  const [actDescription, setActDescription] = useState('')
  const [actCategory, setActCategory] = useState<ActivityCategory>('department-program')
  const [actDate, setActDate] = useState(todayAddisIsoDate())
  const [actTime, setActTime] = useState('16:00')
  const [actFamilyId, setActFamilyId] = useState('')
  const [actRequirement, setActRequirement] = useState<ParticipationRequirement>('expected')

  const [polName, setPolName] = useState('')
  const [polMethod, setPolMethod] = useState<ComparisonMethod>('per-eligible-member-average')
  const [polStartPts, setPolStartPts] = useState(DEFAULT_MEMBER_STARTING_POINTS)
  const [polPoints, setPolPoints] = useState<PointsByStatusMap>({ ...EMPTY_POINTS_BY_STATUS })
  const [polNotes, setPolNotes] = useState('')
  const [polApprove, setPolApprove] = useState(true)

  const [txMemberId, setTxMemberId] = useState('')
  const [txAmount, setTxAmount] = useState('5')
  const [txSource, setTxSource] = useState<PointTransactionSource>('service-contribution')
  const [txReason, setTxReason] = useState('')
  const [reverseReason, setReverseReason] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const activeFamilies = workspace.families.filter((f) => f.status === 'active')
  const activeMembers = workspace.members.filter((m) => m.status === 'active')
  const familyNameById = useMemo(
    () => new Map(workspace.families.map((f) => [f.id, f.name])),
    [workspace.families],
  )

  const scoreReport = useMemo(
    () =>
      displaySemester
        ? calculateFairFamilyScores({
            policy: approvedPolicy,
            semesterId: displaySemester.id,
            families: workspace.families,
            members: workspace.members,
            participationRecords: workspace.participationRecords,
            transactions: workspace.pointTransactions,
          })
        : {
            configured: false as const,
            reason: '',
            families: [] as [],
          },
    [
      displaySemester,
      approvedPolicy,
      workspace.families,
      workspace.members,
      workspace.participationRecords,
      workspace.pointTransactions,
    ],
  )

  const rosterMembers = useMemo(() => {
    if (!selectedActivity) return []
    if (selectedActivity.familyId) {
      return activeMembers.filter((m) => m.familyId === selectedActivity.familyId)
    }
    return activeMembers
  }, [selectedActivity, activeMembers])

  const participationByMemberId = useMemo(() => {
    const map = new Map<string, ExtendedParticipationStatus>()
    if (!selectedActivity) return map
    for (const rec of workspace.participationRecords) {
      if (rec.activityId === selectedActivity.id) {
        map.set(rec.memberId, rec.status)
      }
    }
    return map
  }, [selectedActivity, workspace.participationRecords])

  const recordedRosterCount = useMemo(
    () =>
      rosterMembers.filter((m) => {
        const status = participationByMemberId.get(m.id)
        return Boolean(status && status !== 'not-recorded')
      }).length,
    [rosterMembers, participationByMemberId],
  )

  const filteredRosterMembers = useMemo(() => {
    const q = rosterSearch.trim().toLowerCase()
    const applyFamilyFilter = !selectedActivity?.familyId && rosterFamilyFilter !== 'all'
    return rosterMembers.filter((member) => {
      if (applyFamilyFilter) {
        if (rosterFamilyFilter === 'unassigned') {
          if (member.familyId !== null) return false
        } else if (member.familyId !== rosterFamilyFilter) {
          return false
        }
      }
      if (!q) return true
      const code = resolveMemberCode(member.id, member.memberCode) ?? ''
      const famName = member.familyId ? (familyNameById.get(member.familyId) ?? '') : ''
      return (
        member.fullName.toLowerCase().includes(q) ||
        code.includes(q.replace(/^#/, '')) ||
        famName.toLowerCase().includes(q)
      )
    })
  }, [rosterMembers, rosterSearch, rosterFamilyFilter, selectedActivity, familyNameById])

  const openAssignTaskDialog = () => {
    setActScope('all')
    setActName('')
    setActDescription('')
    setActCategory('department-program')
    setActDate(todayAddisIsoDate())
    setActTime('16:00')
    setActFamilyId('')
    setActRequirement('expected')
    setError('')
    setActivityModalOpen(true)
  }

  const openPolicyDialog = () => {
    const base = approvedPolicy ?? workspace.competitionPolicies[0]
    setPolName(base?.name ?? '2026 Scoring Policy')
    setPolMethod(
      base?.comparisonMethod && base.comparisonMethod !== 'unconfigured'
        ? base.comparisonMethod
        : 'per-eligible-member-average',
    )
    setPolStartPts(base?.startingPoints ?? DEFAULT_MEMBER_STARTING_POINTS)
    setPolPoints(
      base?.pointsByStatus
        ? { ...base.pointsByStatus }
        : {
            'not-recorded': 0,
            participated: 3,
            'participated-on-time': 4,
            'participated-late': 1,
            excused: 0,
            'did-not-participate': -2,
          },
    )
    setPolNotes(base?.notes ?? '')
    setPolApprove(true)
    setError('')
    setPolicyModalOpen(true)
  }

  const handleBulkMarkParticipated = async () => {
    if (!selectedActivity) return
    setError('')
    setRosterError('')
    setBusy(true)
    try {
      const unrecorded = rosterMembers.filter((member) => {
        const status = participationByMemberId.get(member.id)
        return !status || status === 'not-recorded'
      })
      if (unrecorded.length > 0) {
        if (onBulkRecordParticipation) {
          await onBulkRecordParticipation({
            activity: selectedActivity,
            members: unrecorded,
            status: 'participated',
          })
        } else {
          for (const member of unrecorded) {
            await onRecordParticipation({
              activity: selectedActivity,
              member,
              status: 'participated',
            })
          }
        }
      }
      setBulkConfirmOpen(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to mark attendance.')
    } finally {
      setBusy(false)
    }
  }

  const handleSingleParticipationChange = async (
    member: MemberDoc,
    status: ExtendedParticipationStatus,
  ) => {
    if (!selectedActivity) return
    setRosterError('')
    setSavingMemberIds((prev) => ({ ...prev, [member.id]: true }))
    try {
      await onRecordParticipation({
        activity: selectedActivity,
        member,
        status,
      })
    } catch (err) {
      setRosterError(err instanceof Error ? err.message : 'Failed to save attendance.')
    } finally {
      setSavingMemberIds((prev) => {
        const next = { ...prev }
        delete next[member.id]
        return next
      })
    }
  }

  const handleStartSemesterSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      await onStartSemester({ name: semName, startDate: semDate })
      setSemesterModalOpen(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed.')
    } finally {
      setBusy(false)
    }
  }

  const handleCreateActivitySubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    if (actScope === 'family' && !actFamilyId) {
      setError('Select which family should receive this weekly task.')
      return
    }
    setBusy(true)
    try {
      const createdId = await onCreateActivity({
        name: actName,
        description: actDescription,
        category: actCategory,
        date: actDate,
        time: actTime,
        semesterId: activeSemester?.id ?? '',
        familyId: actScope === 'family' ? actFamilyId : null,
        participationRequirement: actRequirement,
      })
      if (typeof createdId === 'string' && createdId) {
        setScopeFilter('all')
        setSelectedActivityId(createdId)
      }
      setActivityModalOpen(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed.')
    } finally {
      setBusy(false)
    }
  }

  const handleSavePolicySubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      await onSavePolicy({
        name: polName,
        startingPoints: polStartPts,
        comparisonMethod: polMethod,
        pointsByStatus: polPoints,
        allowManualAdjustments: true,
        notes: polNotes,
        approveImmediately: polApprove,
      })
      setPolicyModalOpen(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed.')
    } finally {
      setBusy(false)
    }
  }

  const handleRecordTxSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!activeSemester) return
    setError('')
    setBusy(true)
    try {
      const member = activeMembers.find((m) => m.id === txMemberId) ?? null
      await onRecordPointTx({
        semesterId: activeSemester.id,
        memberId: member?.id ?? null,
        familyIdAtTime: member?.familyId ?? null,
        category: txSource,
        amount: Number(txAmount),
        source: txSource,
        reason: txReason,
      })
      setTxModalOpen(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed.')
    } finally {
      setBusy(false)
    }
  }

  const semesterTransactions = displaySemester
    ? workspace.pointTransactions.filter((t) => t.semesterId === displaySemester.id)
    : []

  return (
    <div className="ls-view-stack">
      <section className="ls-sheet" aria-label="Semester">
        <div className="ls-sheet-head">
          <div>
            <h2 className="ls-sheet-title">
              {displaySemester ? displaySemester.name : 'No semester'}
            </h2>
            {displaySemester ? (
              <p className="ls-muted-sm ls-mono">
                {displaySemester.status === 'active' ? 'Active' : 'Closed'} ·{' '}
                {formatAddisDate(displaySemester.startDate)}
              </p>
            ) : null}
          </div>
          <div className="ls-inline-actions">
            <button type="button" className="ls-btn ls-btn-ghost ls-btn-sm" onClick={openPolicyDialog}>
              <SlidersHorizontal size={14} aria-hidden="true" />
              <span>Scoring</span>
            </button>
            <button
              type="button"
              className="ls-btn ls-btn-primary ls-btn-sm"
              onClick={openAssignTaskDialog}
            >
              <CalendarPlus size={14} aria-hidden="true" />
              <span>Assign Task</span>
            </button>
            {activeSemester ? (
              <button
                type="button"
                className="ls-btn ls-btn-ghost ls-btn-sm"
                onClick={() => {
                  setSemDate(todayAddisIsoDate())
                  setCloseSemesterOpen(true)
                }}
              >
                Close
              </button>
            ) : (
              <button
                type="button"
                className="ls-btn ls-btn-ghost ls-btn-sm"
                onClick={() => {
                  setSemName('Love Share 2019')
                  setSemDate(todayAddisIsoDate())
                  setError('')
                  setSemesterModalOpen(true)
                }}
              >
                Start
              </button>
            )}
          </div>
        </div>

        {scoreReport.configured ? (
          <div className="ls-table-wrap ls-mt-sm">
            <table className="ls-table">
              <thead>
                <tr>
                  <th>Family</th>
                  <th>Avg Pts</th>
                  <th>Rate</th>
                  <th>Score</th>
                </tr>
              </thead>
              <tbody>
                {scoreReport.families.map((row) => (
                  <tr key={row.familyId}>
                    <td>{row.familyName}</td>
                    <td className="ls-mono">
                      {row.eligibleMemberCount > 0
                        ? Math.round(row.rawPoints / row.eligibleMemberCount)
                        : 0}
                    </td>
                    <td className="ls-mono">{row.participationRatePercent}%</td>
                    <td className="ls-mono">
                      <strong>{row.normalizedScore}</strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>

      <div className="ls-split-layout">
        <aside className="ls-sheet ls-list-col" aria-label="Activities">
          <div className="ls-mini-tabs ls-scope-filter-bar" role="tablist" aria-label="Filter by target">
            {(
              [
                ['all', 'All'],
                ['everyone', 'All members'],
                ['family', 'Single family'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={scopeFilter === key}
                className={`ls-mini-tab ${scopeFilter === key ? 'ls-mini-tab-active' : ''}`}
                onClick={() => setScopeFilter(key)}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="ls-mobile-select-wrap">
            <label htmlFor="mobile-activity-select" className="ls-sr-only">
              Select activity
            </label>
            <select
              id="mobile-activity-select"
              className="ls-mobile-select"
              value={effectiveActivityId}
              onChange={(e) => setSelectedActivityId(e.target.value)}
            >
              {filteredSemesterActivities.length === 0 ? (
                <option value="">No activities</option>
              ) : (
                filteredSemesterActivities.map((act) => (
                  <option key={act.id} value={act.id}>
                    {act.name} ·{' '}
                    {act.familyId
                      ? familyNameById.get(act.familyId) ?? 'Family'
                      : 'All members'}{' '}
                    ({formatAddisDate(act.date)})
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="ls-desktop-only-list">
            <h3 className="ls-sublabel">Activities ({filteredSemesterActivities.length})</h3>
            {filteredSemesterActivities.length === 0 ? (
              <p className="ls-muted-sm">None</p>
            ) : (
              <ul className="ls-selectable-list">
                {filteredSemesterActivities.map((act) => {
                  const targetLabel = act.familyId
                    ? familyNameById.get(act.familyId) ?? 'Family'
                    : 'All members'
                  return (
                    <li key={act.id}>
                      <button
                        type="button"
                        className={`ls-selectable-item ${act.id === selectedActivity?.id ? 'ls-selectable-active' : ''}`}
                        onClick={() => setSelectedActivityId(act.id)}
                      >
                        <span className="ls-row-title">{act.name}</span>
                        <span className="ls-muted-sm ls-mono">{formatAddisDate(act.date)}</span>
                        <span
                          className={`ls-target-tag ${act.familyId ? 'ls-target-tag-family' : ''}`}
                        >
                          {targetLabel}
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        </aside>

        <section className="ls-sheet" aria-label="Attendance roster">
          {!selectedActivity ? (
            <div className="ls-inline-between">
              <p className="ls-muted-sm">No tasks match this filter yet</p>
              <button
                type="button"
                className="ls-btn ls-btn-primary ls-btn-sm"
                onClick={openAssignTaskDialog}
              >
                <CalendarPlus size={14} aria-hidden="true" />
                <span>Assign Task</span>
              </button>
            </div>
          ) : (
            <div className="ls-view-stack">
              <div className="ls-sheet-head">
                <div>
                  <div className="ls-inline-actions">
                    <h3 className="ls-sheet-title">{selectedActivity.name}</h3>
                    <span
                      className={`ls-target-tag ${selectedActivity.familyId ? 'ls-target-tag-family' : ''}`}
                      data-testid="selected-activity-target-badge"
                    >
                      {selectedActivity.familyId
                        ? familyNameById.get(selectedActivity.familyId) ?? 'Family'
                        : 'All members'}
                    </span>
                  </div>
                  <p className="ls-muted-sm ls-mono">
                    {formatAddisDate(selectedActivity.date)}
                    {selectedActivity.time ? ` · ${selectedActivity.time}` : ''} ·{' '}
                    {ACTIVITY_CATEGORY_LABELS[selectedActivity.category]} · {recordedRosterCount}/
                    {rosterMembers.length} recorded
                  </p>
                </div>

                <div className="ls-inline-actions">
                  {activeSemester && rosterMembers.length > 0 ? (
                    <button
                      type="button"
                      className="ls-btn ls-btn-ghost ls-btn-sm"
                      onClick={() => {
                        setError('')
                        setBulkConfirmOpen(true)
                      }}
                    >
                      <CheckCheck size={14} aria-hidden="true" />
                      <span>Mark all</span>
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="ls-btn ls-btn-ghost ls-btn-sm ls-text-danger"
                    onClick={() => {
                      setError('')
                      setDeleteTarget(selectedActivity)
                    }}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                    <span>Remove</span>
                  </button>
                </div>
              </div>

              {selectedActivity.description ? (
                <p className="ls-task-note-box">{selectedActivity.description}</p>
              ) : null}

              <div className="ls-toolbar">
                <div className="ls-search-wrap">
                  <Search size={15} className="ls-search-icon" aria-hidden="true" />
                  <input
                    type="search"
                    className="ls-search-input"
                    aria-label="Filter attendance roster"
                    placeholder={`Search ${rosterMembers.length} members by name or #ID…`}
                    value={rosterSearch}
                    onChange={(e) => setRosterSearch(e.target.value)}
                    data-testid="attendance-roster-search"
                  />
                </div>
                {!selectedActivity.familyId ? (
                  <select
                    aria-label="Filter roster by family"
                    className="ls-inline-select"
                    value={rosterFamilyFilter}
                    onChange={(e) => setRosterFamilyFilter(e.target.value)}
                    data-testid="attendance-roster-family-filter"
                  >
                    <option value="all">All families ({rosterMembers.length})</option>
                    {activeFamilies.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                    <option value="unassigned">Unassigned</option>
                  </select>
                ) : null}
              </div>

              {rosterError ? (
                <p className="ls-error-line" role="alert">
                  {rosterError}
                </p>
              ) : null}

              {filteredRosterMembers.length === 0 ? (
                <p className="ls-muted-sm">No matching members found.</p>
              ) : (
                <ul className="ls-roster-list" data-testid="attendance-roster-list">
                  {filteredRosterMembers.map((member) => {
                    const currentStatus: ExtendedParticipationStatus =
                      participationByMemberId.get(member.id) ?? 'not-recorded'
                    const code = resolveMemberCode(member.id, member.memberCode) ?? '---'
                    const isRowSaving = Boolean(savingMemberIds[member.id])

                    return (
                      <li key={member.id} className="ls-roster-row">
                        <div className="ls-roster-member">
                          <p className="ls-row-title">
                            <span className="ls-mono ls-id-inline">#{code}</span> {member.fullName}
                          </p>
                          <p className="ls-muted-sm">
                            {member.familyId
                              ? familyNameById.get(member.familyId) ?? member.familyId
                              : 'Unassigned'}
                          </p>
                        </div>
                        <select
                          aria-label={`Status for ${member.fullName}`}
                          className="ls-inline-select"
                          value={currentStatus}
                          disabled={!activeSemester || isRowSaving || busy}
                          onChange={(e) =>
                            void handleSingleParticipationChange(
                              member,
                              e.target.value as ExtendedParticipationStatus,
                            )
                          }
                        >
                          {(
                            Object.keys(PARTICIPATION_STATUS_LABELS) as ExtendedParticipationStatus[]
                          ).map((statusKey) => (
                            <option key={statusKey} value={statusKey}>
                              {PARTICIPATION_STATUS_LABELS[statusKey]}
                            </option>
                          ))}
                        </select>
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
          )}
        </section>
      </div>

      <section className="ls-sheet" aria-label="Points">
        <div className="ls-sheet-head">
          <h3 className="ls-sheet-title">Points Ledger</h3>
          {activeSemester ? (
            <div className="ls-inline-actions">
              {onResetAllPointsTo50 ? (
                <button
                  type="button"
                  className="ls-btn ls-btn-ghost ls-btn-sm"
                  onClick={() => {
                    setError('')
                    setReset50Open(true)
                  }}
                >
                  <RotateCcw size={14} aria-hidden="true" />
                  <span>Set all 50 pts</span>
                </button>
              ) : null}
              <button
                type="button"
                className="ls-btn ls-btn-primary ls-btn-sm"
                onClick={() => {
                  setTxMemberId(activeMembers[0]?.id ?? '')
                  setTxAmount('5')
                  setTxSource('service-contribution')
                  setTxReason('')
                  setError('')
                  setTxModalOpen(true)
                }}
              >
                <PlusCircle size={14} aria-hidden="true" />
                <span>Add points</span>
              </button>
            </div>
          ) : null}
        </div>

        {semesterTransactions.length === 0 ? (
          <p className="ls-muted-sm">No entries</p>
        ) : (
          <ul className="ls-clean-list">
            {semesterTransactions.slice(0, 20).map((tx) => (
              <li key={tx.id} className="ls-list-row">
                <div>
                  <p className="ls-row-title">{tx.reason}</p>
                  <p className="ls-muted-sm">
                    {tx.familyIdAtTime
                      ? familyNameById.get(tx.familyIdAtTime) ?? tx.familyIdAtTime
                      : 'Unassigned'}
                  </p>
                </div>
                <div className="ls-inline-actions">
                  <span className="ls-mono ls-score-accent">
                    <strong>{tx.amount > 0 ? `+${tx.amount}` : tx.amount} pts</strong>
                  </span>
                  {tx.source !== 'reversal' && activeSemester ? (
                    <button
                      type="button"
                      className="ls-text-btn"
                      onClick={() => {
                        setReverseReason('')
                        setError('')
                        setReverseTarget(tx)
                      }}
                    >
                      <RotateCcw size={13} aria-hidden="true" />
                    </button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <AccessibleDialog
        open={semesterModalOpen}
        title="Start semester"
        onClose={() => setSemesterModalOpen(false)}
      >
        <form className="ls-form" onSubmit={handleStartSemesterSubmit}>
          <div className="ls-field">
            <label htmlFor="sem-name">Name</label>
            <input
              id="sem-name"
              type="text"
              value={semName}
              onChange={(e) => setSemName(e.target.value)}
              required
            />
          </div>
          <div className="ls-field">
            <label htmlFor="sem-start">Start date</label>
            <input
              id="sem-start"
              type="date"
              value={semDate}
              onChange={(e) => setSemDate(e.target.value)}
              required
            />
          </div>
          {error ? <p className="ls-error-line">{error}</p> : null}
          <div className="ls-actions-end">
            <button type="button" className="ls-btn ls-btn-ghost" onClick={() => setSemesterModalOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="ls-btn ls-btn-primary" disabled={busy}>
              Start
            </button>
          </div>
        </form>
      </AccessibleDialog>

      <AccessibleDialog
        open={closeSemesterOpen}
        title="Close semester"
        onClose={() => setCloseSemesterOpen(false)}
      >
        <div className="ls-form">
          <div className="ls-field">
            <label htmlFor="sem-end">End date</label>
            <input
              id="sem-end"
              type="date"
              value={semDate}
              onChange={(e) => setSemDate(e.target.value)}
              required
            />
          </div>
          <div className="ls-actions-end">
            <button type="button" className="ls-btn ls-btn-ghost" onClick={() => setCloseSemesterOpen(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="ls-btn ls-btn-danger"
              disabled={busy}
              onClick={async () => {
                if (!activeSemester) return
                setBusy(true)
                try {
                  await onCloseSemester(activeSemester, semDate)
                  setCloseSemesterOpen(false)
                } finally {
                  setBusy(false)
                }
              }}
            >
              Close
            </button>
          </div>
        </div>
      </AccessibleDialog>

      <AccessibleDialog
        open={policyModalOpen}
        title="Scoring rules"
        size="wide"
        onClose={() => setPolicyModalOpen(false)}
      >
        <form className="ls-form" onSubmit={handleSavePolicySubmit}>
          <div className="ls-field">
            <label htmlFor="pol-name">Name</label>
            <input
              id="pol-name"
              type="text"
              value={polName}
              onChange={(e) => setPolName(e.target.value)}
              required
            />
          </div>

          <div className="ls-two-col-tight">
            <div className="ls-field">
              <label htmlFor="pol-method">Method</label>
              <select
                id="pol-method"
                value={polMethod}
                onChange={(e) => setPolMethod(e.target.value as ComparisonMethod)}
              >
                <option value="per-eligible-member-average">Per member average</option>
                <option value="participation-rate-weighted">Rate weighted</option>
                <option value="unconfigured">Off</option>
              </select>
            </div>
            <div className="ls-field">
              <label htmlFor="pol-start">Base points</label>
              <input
                id="pol-start"
                type="number"
                min={0}
                max={1000}
                value={polStartPts}
                onChange={(e) => setPolStartPts(Number(e.target.value))}
              />
            </div>
          </div>

          <div className="ls-policy-grid">
            {(Object.keys(PARTICIPATION_STATUS_LABELS) as ExtendedParticipationStatus[]).map(
              (statusKey) => (
                <div key={statusKey} className="ls-field">
                  <label htmlFor={`pts-${statusKey}`}>
                    {PARTICIPATION_STATUS_LABELS[statusKey]}
                  </label>
                  <input
                    id={`pts-${statusKey}`}
                    type="number"
                    min={-100}
                    max={100}
                    value={polPoints[statusKey]}
                    onChange={(e) =>
                      setPolPoints((prev) => ({
                        ...prev,
                        [statusKey]: Number(e.target.value),
                      }))
                    }
                  />
                </div>
              ),
            )}
          </div>

          <label className="ls-checkbox-row">
            <input
              type="checkbox"
              checked={polApprove}
              onChange={(e) => setPolApprove(e.target.checked)}
            />
            <span>Activate now</span>
          </label>

          {error ? <p className="ls-error-line">{error}</p> : null}
          <div className="ls-actions-end">
            <button type="button" className="ls-btn ls-btn-ghost" onClick={() => setPolicyModalOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="ls-btn ls-btn-primary" disabled={busy}>
              Save
            </button>
          </div>
        </form>
      </AccessibleDialog>

      <AccessibleDialog
        open={activityModalOpen}
        title="Assign task"
        onClose={() => setActivityModalOpen(false)}
      >
        <form className="ls-form" onSubmit={handleCreateActivitySubmit}>
          <div className="ls-field">
            <label>Who is this task for?</label>
            <div className="ls-scope-toggle" role="radiogroup" aria-label="Task target">
              <button
                type="button"
                role="radio"
                aria-checked={actScope === 'all'}
                data-testid="task-scope-all"
                className={`ls-scope-choice ${actScope === 'all' ? 'ls-scope-choice-active' : ''}`}
                onClick={() => {
                  setActScope('all')
                  setActFamilyId('')
                  if (actCategory === 'family-meeting') {
                    setActCategory('department-program')
                  }
                  setError('')
                }}
              >
                <span className="ls-scope-choice-title">
                  <Globe size={15} aria-hidden="true" />
                  <span>All members</span>
                </span>
                <span className="ls-scope-choice-sub">
                  Everyone across all {activeFamilies.length} families
                </span>
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={actScope === 'family'}
                data-testid="task-scope-family"
                className={`ls-scope-choice ${actScope === 'family' ? 'ls-scope-choice-active' : ''}`}
                onClick={() => {
                  setActScope('family')
                  if (!actFamilyId) {
                    setActFamilyId(activeFamilies[0]?.id ?? '')
                  }
                  setError('')
                }}
              >
                <span className="ls-scope-choice-title">
                  <Users size={15} aria-hidden="true" />
                  <span>Single family</span>
                </span>
                <span className="ls-scope-choice-sub">
                  Assign one family a task for this week
                </span>
              </button>
            </div>
          </div>

          {actScope === 'family' ? (
            <div className="ls-field">
              <label htmlFor="act-family">Select family for this week</label>
              <select
                id="act-family"
                data-testid="task-family-select"
                value={actFamilyId}
                onChange={(e) => setActFamilyId(e.target.value)}
                required
              >
                <option value="">Choose a family…</option>
                {activeFamilies.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          <div className="ls-field">
            <label htmlFor="act-name">Task title</label>
            <input
              id="act-name"
              type="text"
              placeholder={
                actScope === 'family'
                  ? 'e.g. Weekly Family Outreach & Coffee Check-in'
                  : 'e.g. Friday Prayer & Weekly Plan'
              }
              value={actName}
              onChange={(e) => setActName(e.target.value)}
              required
            />
          </div>
          <div className="ls-two-col-tight">
            <div className="ls-field">
              <label htmlFor="act-cat">Type</label>
              <select
                id="act-cat"
                value={actCategory}
                onChange={(e) => {
                  const nextCat = e.target.value as ActivityCategory
                  setActCategory(nextCat)
                  if (nextCat === 'family-meeting') {
                    setActScope('family')
                    if (!actFamilyId) {
                      setActFamilyId(activeFamilies[0]?.id ?? '')
                    }
                  }
                }}
              >
                {(Object.keys(ACTIVITY_CATEGORY_LABELS) as ActivityCategory[]).map((cat) => (
                  <option key={cat} value={cat}>
                    {ACTIVITY_CATEGORY_LABELS[cat]}
                  </option>
                ))}
              </select>
            </div>
            <div className="ls-field">
              <label htmlFor="act-req">Attendance</label>
              <select
                id="act-req"
                value={actRequirement}
                onChange={(e) => setActRequirement(e.target.value as ParticipationRequirement)}
              >
                <option value="expected">Expected</option>
                <option value="optional">Optional</option>
              </select>
            </div>
          </div>

          <div className="ls-two-col-tight">
            <div className="ls-field">
              <label htmlFor="act-date">Date</label>
              <input
                id="act-date"
                type="date"
                value={actDate}
                onChange={(e) => setActDate(e.target.value)}
                required
              />
            </div>
            <div className="ls-field">
              <label htmlFor="act-time">Time</label>
              <input
                id="act-time"
                type="time"
                value={actTime}
                onChange={(e) => setActTime(e.target.value)}
              />
            </div>
          </div>

          <div className="ls-field">
            <label htmlFor="act-desc">Details &amp; weekly plan</label>
            <textarea
              id="act-desc"
              rows={3}
              maxLength={1000}
              placeholder="What's happening, venue, or what members should prepare..."
              value={actDescription}
              onChange={(e) => setActDescription(e.target.value)}
            />
          </div>

          {error ? <p className="ls-error-line">{error}</p> : null}
          <div className="ls-actions-end">
            <button type="button" className="ls-btn ls-btn-ghost" onClick={() => setActivityModalOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="ls-btn ls-btn-primary" disabled={busy}>
              {busy ? 'Assigning…' : 'Assign Task'}
            </button>
          </div>
        </form>
      </AccessibleDialog>

      <AccessibleDialog
        open={deleteTarget !== null}
        title="Remove task"
        onClose={() => setDeleteTarget(null)}
      >
        <p className="ls-row-title">{deleteTarget?.name}</p>
        {deleteTarget ? (
          <p className="ls-muted-sm ls-mono ls-mt-sm">
            {formatAddisDate(deleteTarget.date)}
            {deleteTarget.time ? ` · ${deleteTarget.time}` : ''}
          </p>
        ) : null}
        {error ? <p className="ls-error-line ls-mt-sm">{error}</p> : null}
        <div className="ls-actions-end ls-mt-md">
          <button
            type="button"
            className="ls-btn ls-btn-ghost"
            onClick={() => setDeleteTarget(null)}
          >
            Cancel
          </button>
          <button
            type="button"
            className="ls-btn ls-btn-danger"
            disabled={busy}
            onClick={async () => {
              if (!deleteTarget) return
              setError('')
              setBusy(true)
              try {
                await onDeleteActivity(deleteTarget)
                setDeleteTarget(null)
              } catch (err) {
                setError(err instanceof Error ? err.message : 'Failed.')
              } finally {
                setBusy(false)
              }
            }}
          >
            {busy ? 'Removing…' : 'Remove'}
          </button>
        </div>
      </AccessibleDialog>

      <AccessibleDialog
        open={bulkConfirmOpen}
        title="Mark all participated"
        onClose={() => setBulkConfirmOpen(false)}
      >
        <p className="ls-row-title">{selectedActivity?.name}</p>
        <p className="ls-muted-sm ls-mt-sm">
          Updates all unrecorded members in this {rosterMembers.length}-member roster in one batch.
        </p>
        {error ? <p className="ls-error-line ls-mt-sm">{error}</p> : null}
        <div className="ls-actions-end ls-mt-md">
          <button type="button" className="ls-btn ls-btn-ghost" onClick={() => setBulkConfirmOpen(false)}>
            Cancel
          </button>
          <button
            type="button"
            className="ls-btn ls-btn-primary"
            disabled={busy}
            onClick={handleBulkMarkParticipated}
          >
            {busy ? 'Saving…' : 'Confirm'}
          </button>
        </div>
      </AccessibleDialog>

      <AccessibleDialog
        open={txModalOpen}
        title="Add points"
        onClose={() => setTxModalOpen(false)}
      >
        <form className="ls-form" onSubmit={handleRecordTxSubmit}>
          <div className="ls-field">
            <label htmlFor="tx-member">Member</label>
            <select
              id="tx-member"
              value={txMemberId}
              onChange={(e) => setTxMemberId(e.target.value)}
            >
              {activeMembers.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.fullName}
                </option>
              ))}
            </select>
          </div>
          <div className="ls-two-col-tight">
            <div className="ls-field">
              <label htmlFor="tx-source">Type</label>
              <select
                id="tx-source"
                value={txSource}
                onChange={(e) => setTxSource(e.target.value as PointTransactionSource)}
              >
                <option value="service-contribution">Service</option>
                <option value="team-contribution">Teamwork</option>
                <option value="leader-adjustment">Adjustment</option>
              </select>
            </div>
            <div className="ls-field">
              <label htmlFor="tx-amount">Points</label>
              <input
                id="tx-amount"
                type="number"
                value={txAmount}
                onChange={(e) => setTxAmount(e.target.value)}
                required
              />
            </div>
          </div>
          <div className="ls-field">
            <label htmlFor="tx-reason">Note</label>
            <input
              id="tx-reason"
              type="text"
              value={txReason}
              onChange={(e) => setTxReason(e.target.value)}
              required
            />
          </div>
          {error ? <p className="ls-error-line">{error}</p> : null}
          <div className="ls-actions-end">
            <button type="button" className="ls-btn ls-btn-ghost" onClick={() => setTxModalOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="ls-btn ls-btn-primary" disabled={busy}>
              Save
            </button>
          </div>
        </form>
      </AccessibleDialog>

      <AccessibleDialog
        open={reverseTarget !== null}
        title="Reverse points"
        onClose={() => setReverseTarget(null)}
      >
        <form
          className="ls-form"
          onSubmit={async (e) => {
            e.preventDefault()
            if (!reverseTarget) return
            setError('')
            setBusy(true)
            try {
              await onReverseTx(reverseTarget, reverseReason)
              setReverseTarget(null)
            } catch (err) {
              setError(err instanceof Error ? err.message : 'Failed.')
            } finally {
              setBusy(false)
            }
          }}
        >
          <p className="ls-row-title ls-mono">
            {reverseTarget ? -reverseTarget.amount : 0} pts
          </p>
          <div className="ls-field">
            <label htmlFor="rev-reason">Note</label>
            <input
              id="rev-reason"
              type="text"
              value={reverseReason}
              onChange={(e) => setReverseReason(e.target.value)}
              required
            />
          </div>
          {error ? <p className="ls-error-line">{error}</p> : null}
          <div className="ls-actions-end">
            <button type="button" className="ls-btn ls-btn-ghost" onClick={() => setReverseTarget(null)}>
              Cancel
            </button>
            <button type="submit" className="ls-btn ls-btn-danger" disabled={busy}>
              Reverse
            </button>
          </div>
        </form>
      </AccessibleDialog>
      <AccessibleDialog
        open={reset50Open}
        title="Set all members to 50 pts"
        onClose={() => setReset50Open(false)}
      >
        <p className="ls-row-title">{activeMembers.length} members → 50 pts each</p>
        {error ? <p className="ls-error-line ls-mt-sm">{error}</p> : null}
        <div className="ls-actions-end ls-mt-md">
          <button
            type="button"
            className="ls-btn ls-btn-ghost"
            onClick={() => setReset50Open(false)}
          >
            Cancel
          </button>
          <button
            type="button"
            className="ls-btn ls-btn-primary"
            disabled={busy}
            onClick={async () => {
              if (!onResetAllPointsTo50) return
              setError('')
              setBusy(true)
              try {
                await onResetAllPointsTo50()
                setReset50Open(false)
              } catch (err) {
                setError(err instanceof Error ? err.message : 'Failed.')
              } finally {
                setBusy(false)
              }
            }}
          >
            {busy ? 'Updating…' : 'Confirm'}
          </button>
        </div>
      </AccessibleDialog>
    </div>
  )
}
