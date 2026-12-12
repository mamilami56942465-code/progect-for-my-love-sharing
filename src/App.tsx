import { useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import {
  addMemberToDepartment,
  archiveFamily,
  assignFamilyParent,
  assignMemberToFamily,
  createFamily,
  endFamilyParentAssignment,
  getFamilyAssignmentLabel,
  getFamilyMemberCounts,
  renameFamily,
  unassignMemberFromFamily,
  updateMemberRecordByLeader,
} from './data/familyModel'
import type { DepartmentState, Family, FamilyParentRole } from './data/familyModel'
import {
  demoMembers,
  findPotentialDuplicates,
  filterMembers,
  getPhoneNumberWarning,
  getMemberCounts,
  validateMemberName,
} from './data/memberModel'
import type {
  Member,
  MemberFilter,
  MemberStatus,
  NewMemberDraft,
} from './data/memberModel'
import { loadDemoAppState, saveDemoAppState } from './data/demoStorage'
import type { DemoAppState } from './data/demoStorage'
import {
  addMemberInitialPoints,
  adjustFamilyPoints,
  adjustMemberPoints,
  closeSemester,
  createActivity,
  recordParticipation,
  startSemester,
} from './data/participationModel'
import type {
  Activity,
  ParticipationState,
  ParticipationStatus,
} from './data/participationModel'
import { ActivitiesView } from './ActivitiesView'
import { FamiliesView } from './FamiliesView'
import { MemberPreviewView } from './MemberPreviewView'
import './App.css'

type View = 'overview' | 'activities' | 'members' | 'families' | 'member-preview'
type DialogState =
  | { kind: 'details'; memberId: string }
  | { kind: 'add' }
  | { kind: 'edit'; memberId: string }
  | { kind: 'family-add' }
  | { kind: 'family-rename'; familyId: string }
  | { kind: 'assign-member'; familyId: string; memberId?: string }
  | { kind: 'confirm-reassign'; memberId: string; familyId: string }
  | { kind: 'confirm-unassign'; memberId: string }
  | { kind: 'confirm-inactivate'; memberId: string; draft: MemberFormValues }
  | { kind: 'confirm-archive'; familyId: string }
  | { kind: 'confirm-end-parent'; assignmentId: string }
  | { kind: 'confirm-mark-all-present'; activityId: string }
  | { kind: 'activity-add' }
  | { kind: 'point-adjust-member'; memberId: string }
  | { kind: 'point-adjust-family'; familyId: string }
  | { kind: 'confirm-semester-close' }
  | null

type MemberFormValues = NewMemberDraft & { status: MemberStatus }

const navigation: { id: View; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'activities', label: 'Activities' },
  { id: 'members', label: 'Members' },
  { id: 'families', label: 'Families' },
  { id: 'member-preview', label: 'My view' },
]

const emptyForm: MemberFormValues = {
  fullName: '',
  phoneNumber: '',
  status: 'active',
}

function App({
  initialMembers = demoMembers,
  initialFamilies = [],
  initialParentAssignments = [],
  initialAppState,
  onPersist,
}: {
  initialMembers?: Member[]
  initialFamilies?: Family[]
  initialParentAssignments?: DepartmentState['parentAssignments']
  initialAppState?: DemoAppState
  onPersist?: (state: DemoAppState) => Promise<string | null> | string | null
}) {
  const [loadedAppState] = useState(() => initialAppState
    ? { state: initialAppState }
    : loadDemoAppState({
        members: initialMembers,
        families: initialFamilies,
        parentAssignments: initialParentAssignments,
      }))
  const [departmentState, setDepartmentState] = useState<DepartmentState>(loadedAppState.state.department)
  const [participationState, setParticipationState] = useState<ParticipationState>(loadedAppState.state.participation)
  const { members, families } = departmentState
  const navigationItems = onPersist
    ? navigation.filter((item) => item.id !== 'member-preview')
    : navigation
  const [view, setView] = useState<View>('members')
  const [previewMemberId, setPreviewMemberId] = useState(
    () => loadedAppState.state.department.members.find((member) => member.status === 'active')?.id ?? '',
  )
  const [selectedActivityId, setSelectedActivityId] = useState<string | null>(null)
  const [selectedFamilyId, setSelectedFamilyId] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [assignmentSearch, setAssignmentSearch] = useState('')
  const [assignmentMemberId, setAssignmentMemberId] = useState('')
  const [filter, setFilter] = useState<MemberFilter>('all')
  const [dialog, setDialog] = useState<DialogState>(null)
  const [formValues, setFormValues] = useState<MemberFormValues>(emptyForm)
  const [familyName, setFamilyName] = useState('')
  const [activityValues, setActivityValues] = useState<Omit<Activity, 'id' | 'semesterId'>>({
    name: '',
    type: 'department-program',
    date: '',
    familyId: null,
  })
  const [pointAmount, setPointAmount] = useState('')
  const [pointReason, setPointReason] = useState('')
  const [nameError, setNameError] = useState('')
  const [familyNameError, setFamilyNameError] = useState('')
  const [feedback, setFeedback] = useState('')
  const [storageNotice, setStorageNotice] = useState(loadedAppState.notice ?? '')
  const dialogRef = useRef<HTMLElement>(null)
  const dialogOpenerRef = useRef<HTMLElement | null>(null)
  const nameInputRef = useRef<HTMLInputElement>(null)
  const scoreSemester = participationState.semesters.find(
    (semester) => semester.id === participationState.activeSemesterId,
  ) ?? participationState.semesters
    .filter((semester) => semester.status === 'closed')
    .sort((left, right) => (left.closedAt ?? '').localeCompare(right.closedAt ?? ''))
    .at(-1)

  const counts = useMemo(() => getMemberCounts(members), [members])
  const familyRelationshipCounts = useMemo(
    () => getFamilyMemberCounts(departmentState),
    [departmentState],
  )
  const familiesNeedingParentReview = families.filter((family) =>
    family.status === 'active' && familyRelationshipCounts.get(family.id)?.needsParentReview,
  )
  const visibleMembers = useMemo(
    () => filterMembers(members, search, filter),
    [filter, members, search],
  )
  const effectivePreviewMemberId = members.some(
    (member) => member.id === previewMemberId && member.status === 'active',
  )
    ? previewMemberId
    : members.find((member) => member.status === 'active')?.id ?? ''
  const selectedMember = dialog && 'memberId' in dialog
    ? members.find((member) => member.id === dialog.memberId)
    : undefined
  const isDialogOpen = dialog !== null
  const isMemberFormDialog = dialog?.kind === 'add' || dialog?.kind === 'edit'
  const isFamilyFormDialog = dialog?.kind === 'family-add' || dialog?.kind === 'family-rename'
  const isFormDialog = isMemberFormDialog || isFamilyFormDialog
  const duplicates = isFormDialog
    && isMemberFormDialog
    ? findPotentialDuplicates(
        members,
        formValues,
        dialog.kind === 'edit' ? dialog.memberId : undefined,
      )
    : []
  const phoneWarning = isMemberFormDialog ? getPhoneNumberWarning(formValues.phoneNumber) : null
  const duplicateFamilyName = isFamilyFormDialog && families.some((family) =>
    family.id !== (dialog?.kind === 'family-rename' ? dialog.familyId : undefined) &&
    family.name.trim().toLocaleLowerCase() === familyName.trim().toLocaleLowerCase() &&
    familyName.trim().length > 0,
  )

  const persistDemoState = (
    nextDepartmentState: DepartmentState = departmentState,
    nextParticipationState: ParticipationState = participationState,
  ) => {
    const nextState = { department: nextDepartmentState, participation: nextParticipationState }
    if (onPersist) {
      void Promise.resolve(onPersist(nextState))
        .then((notice) => setStorageNotice(notice ?? ''))
        .catch(() => setStorageNotice('The shared save failed. Reload the app before making more changes.'))
      return
    }
    setStorageNotice(saveDemoAppState({
      ...nextState,
    }) ?? '')
  }

  useEffect(() => {
    if (!isDialogOpen) return

    if (!dialogOpenerRef.current?.isConnected) {
      dialogOpenerRef.current = document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null
    }

    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        setDialog(null)
        return
      }

      if (event.key !== 'Tab') return
      const focusableElements = dialogRef.current?.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex="0"]',
      )
      const focusable = focusableElements ? [...focusableElements] : []
      if (focusable.length === 0) {
        event.preventDefault()
        return
      }

      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      if (dialogOpenerRef.current?.isConnected) dialogOpenerRef.current.focus()
      dialogOpenerRef.current = null
    }
  }, [isDialogOpen])

  useEffect(() => {
    if (!isDialogOpen) return
    if (isFormDialog) {
      nameInputRef.current?.focus()
    } else {
      dialogRef.current?.querySelector<HTMLElement>('[data-dialog-focus]')?.focus()
    }
  }, [isDialogOpen, isFormDialog])

  const openAddDialog = (opener?: HTMLElement) => {
    dialogOpenerRef.current = opener ?? (
      document.activeElement instanceof HTMLElement ? document.activeElement : null
    )
    setFormValues(emptyForm)
    setNameError('')
    setDialog({ kind: 'add' })
  }

  const openDetails = (member: Member, opener: HTMLElement) => {
    dialogOpenerRef.current = opener
    setDialog({ kind: 'details', memberId: member.id })
  }

  const openEditDialog = (member: Member) => {
    setFormValues({
      fullName: member.fullName,
      phoneNumber: member.phoneNumber ?? '',
      status: member.status,
    })
    setNameError('')
    setDialog({ kind: 'edit', memberId: member.id })
  }

  const openMembersWithFilter = (nextFilter: MemberFilter) => {
    setSearch('')
    setFilter(nextFilter)
    setView('members')
  }

  const openFamilyParentReview = () => {
    setSelectedFamilyId(familiesNeedingParentReview[0]?.id ?? null)
    setView('families')
  }

  const closeDialog = () => setDialog(null)

  const applyTransition = (
    result: { ok: boolean; state: DepartmentState; error?: string; warning?: string },
    successMessage: string,
  ) => {
    if (!result.ok) {
      setFeedback(result.error ?? 'This change could not be completed.')
      return false
    }
    setDepartmentState(result.state)
    persistDemoState(result.state)
    setFeedback(result.warning ? `${successMessage} ${result.warning}` : successMessage)
    return true
  }

  const applyParticipationTransition = (result: { ok: boolean; state: ParticipationState; error?: string }, success: string) => {
    if (!result.ok) {
      setFeedback(result.error ?? 'This change could not be completed.')
      return false
    }
    setParticipationState(result.state)
    persistDemoState(departmentState, result.state)
    setFeedback(success)
    return true
  }

  const saveActivity = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const result = createActivity(participationState, departmentState, activityValues)
    if (!applyParticipationTransition(result, 'Activity created.')) return
    const activity = result.state.activities[result.state.activities.length - 1]
    setSelectedActivityId(activity.id)
    setDialog(null)
    setActivityValues({ name: '', type: 'department-program', date: '', familyId: null })
  }

  const recordActivityParticipation = (
    activityId: string,
    memberId: string,
    status: ParticipationStatus,
  ) => {
    applyParticipationTransition(
      recordParticipation(
        participationState,
        departmentState,
        activityId,
        memberId,
        status,
        'Leader (local prototype; not authenticated)',
      ),
      'Participation record updated.',
    )
  }

  const requestMarkActivityPresent = (activity: Activity) => {
    setDialog({ kind: 'confirm-mark-all-present', activityId: activity.id })
  }

  const markActivityPresent = (activity: Activity): boolean => {
    const roster = activity.familyId
      ? members.filter((member) => member.status === 'active' && member.familyId === activity.familyId)
      : members.filter((member) => member.status === 'active')
    let nextState = participationState
    for (const member of roster) {
      const result = recordParticipation(
        nextState,
        departmentState,
        activity.id,
        member.id,
        'present',
        'Leader (local prototype; not authenticated)',
      )
      if (!result.ok) {
        setFeedback(result.error ?? 'Participation could not be recorded.')
        return false
      }
      nextState = result.state
    }
    setParticipationState(nextState)
    persistDemoState(departmentState, nextState)
    setFeedback(`${roster.length} members marked present. Remaining members are unchanged.`)
    return true
  }

  const confirmMarkAllPresent = () => {
    if (dialog?.kind !== 'confirm-mark-all-present') return
    const activity = participationState.activities.find((item) => item.id === dialog.activityId)
    if (!activity) {
      setFeedback('The activity could not be found. No participation was changed.')
      setDialog(null)
      return
    }
    if (markActivityPresent(activity)) setDialog(null)
  }

  const startNewSemester = (name: string) => {
    applyParticipationTransition(
      startSemester(participationState, members, name),
      `Semester “${name.trim()}” started.`,
    )
  }

  const finishSemester = () => {
    if (applyParticipationTransition(
      closeSemester(participationState, departmentState),
      'Semester closed. Final family averages are saved.',
    )) setDialog(null)
  }

  const openPointAdjustment = (target: { memberId: string } | { familyId: string }) => {
    setPointAmount('')
    setPointReason('')
    setDialog('memberId' in target
      ? { kind: 'point-adjust-member', memberId: target.memberId }
      : { kind: 'point-adjust-family', familyId: target.familyId })
  }

  const savePointAdjustment = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const amount = Number(pointAmount)
    const result = dialog?.kind === 'point-adjust-member'
      ? adjustMemberPoints(
          participationState,
          departmentState,
          dialog.memberId,
          amount,
          pointReason,
          'Leader (local prototype; not authenticated)',
        )
      : dialog?.kind === 'point-adjust-family'
        ? adjustFamilyPoints(
            participationState,
            departmentState,
            dialog.familyId,
            amount,
            pointReason,
            'Leader (local prototype; not authenticated)',
          )
        : null
    if (!result) return
    if (applyParticipationTransition(result, 'Points adjusted with a recorded reason.')) {
      setDialog(null)
    }
  }

  const saveMember = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const validationError = validateMemberName(formValues.fullName)
    if (validationError) {
      setNameError(validationError)
      nameInputRef.current?.focus()
      return
    }

    if (dialog?.kind === 'add') {
      const result = addMemberToDepartment(departmentState, formValues)
      if (!applyTransition(result, 'Member added to this demo roster.')) return
      const member = result.state.members[0]
      const pointResult = addMemberInitialPoints(participationState, member.id)
      if (pointResult.ok) {
        setParticipationState(pointResult.state)
        persistDemoState(result.state, pointResult.state)
      }
      setView('members')
      setFilter('all')
      setSearch('')
      setFeedback(`${member.fullName} was added to this demo roster.`)
      setDialog(null)
      return
    }

    if (dialog?.kind === 'edit') {
      const memberId = dialog.memberId
      const member = members.find((item) => item.id === memberId)
      if (member?.status === 'active' && formValues.status === 'inactive') {
        setDialog({ kind: 'confirm-inactivate', memberId, draft: formValues })
        return
      }
      const result = updateMemberRecordByLeader(departmentState, memberId, formValues)
      if (!applyTransition(result, 'Member details updated in this demo.')) return
      setDialog({ kind: 'details', memberId })
    }
  }

  const openFamilyForm = (family?: Family) => {
    setFamilyName(family?.name ?? '')
    setFamilyNameError('')
    setDialog(family
      ? { kind: 'family-rename', familyId: family.id }
      : { kind: 'family-add' })
  }

  const saveFamily = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!familyName.trim()) {
      setFamilyNameError('Enter a family name.')
      return
    }
    const result = dialog?.kind === 'family-rename'
      ? renameFamily(departmentState, dialog.familyId, familyName)
      : createFamily(departmentState, familyName)
    if (!applyTransition(result, dialog?.kind === 'family-rename'
      ? 'Family name updated.'
      : 'Family created.')) return
    const family = result.state.families[result.state.families.length - 1]
    if (dialog?.kind === 'family-add') setSelectedFamilyId(family.id)
    setDialog(null)
  }

  const openAssignment = (familyId: string, memberId?: string) => {
    setAssignmentSearch('')
    setAssignmentMemberId(memberId ?? '')
    setDialog({ kind: 'assign-member', familyId, ...(memberId ? { memberId } : {}) })
  }

  const submitAssignment = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!dialog || dialog.kind !== 'assign-member') return
    const member = members.find((item) => item.id === assignmentMemberId)
    if (!member) {
      setFeedback('Choose an active member.')
      return
    }
    if (member.familyId === dialog.familyId) {
      setFeedback('This member is already assigned to this family.')
      return
    }
    if (member.familyId !== null) {
      setDialog({ kind: 'confirm-reassign', memberId: member.id, familyId: dialog.familyId })
      return
    }
    const result = assignMemberToFamily(departmentState, member.id, dialog.familyId)
    if (!applyTransition(result, `${member.fullName} was assigned to the family.`)) return
    setSelectedFamilyId(dialog.familyId)
    setDialog(null)
  }

  const confirmReassignment = () => {
    if (dialog?.kind !== 'confirm-reassign') return
    const member = members.find((item) => item.id === dialog.memberId)
    const result = assignMemberToFamily(departmentState, dialog.memberId, dialog.familyId)
    if (!applyTransition(result, `${member?.fullName ?? 'Member'}'s family assignment was changed.`)) return
    setSelectedFamilyId(dialog.familyId)
    setDialog(null)
  }

  const confirmUnassignment = () => {
    if (dialog?.kind !== 'confirm-unassign') return
    const member = members.find((item) => item.id === dialog.memberId)
    const result = unassignMemberFromFamily(departmentState, dialog.memberId)
    if (!applyTransition(result, `${member?.fullName ?? 'Member'} is now unassigned.`)) return
    setDialog(null)
  }

  const confirmInactivation = () => {
    if (dialog?.kind !== 'confirm-inactivate') return
    const memberId = dialog.memberId
    if (!applyTransition(
      updateMemberRecordByLeader(departmentState, memberId, dialog.draft),
      'Member inactivated. Affected families may need parent review.',
    )) return
    setDialog({ kind: 'details', memberId })
  }

  const confirmArchive = () => {
    if (dialog?.kind !== 'confirm-archive') return
    const familyId = dialog.familyId
    if (!applyTransition(archiveFamily(departmentState, familyId), 'Family archived.')) return
    setSelectedFamilyId(null)
    setDialog(null)
  }

  const confirmEndParent = () => {
    if (dialog?.kind !== 'confirm-end-parent') return
    if (!applyTransition(
      endFamilyParentAssignment(departmentState, dialog.assignmentId),
      'Parent responsibility ended. Review the family if this was its last parent.',
    )) return
    setDialog(null)
  }

  const addParent = (familyId: string, memberId: string, role: FamilyParentRole) => {
    if (!applyTransition(
      assignFamilyParent(departmentState, familyId, memberId, role),
      'Parent responsibility added.',
    )) return
  }

  const markAllPresentActivity = dialog?.kind === 'confirm-mark-all-present'
    ? participationState.activities.find((item) => item.id === dialog.activityId)
    : undefined
  const markAllPresentRosterCount = markAllPresentActivity
    ? (markAllPresentActivity.familyId
      ? members.filter((member) =>
          member.status === 'active' && member.familyId === markAllPresentActivity.familyId,
        )
      : members.filter((member) => member.status === 'active')).length
    : 0

  return (
    <div className="app-layout">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">+</span>
          <span>
            <strong>Love Sharing</strong>
            <small>AMUECSF · Arba Minch</small>
          </span>
        </div>

        <p className="nav-label">FELLOWSHIP &amp; DEPARTMENT</p>
        <nav aria-label="Main navigation" className="main-nav">
          {navigationItems.map((item) => (
            <button
              aria-current={view === item.id ? 'page' : undefined}
              className={`nav-item ${view === item.id ? 'active' : ''}`}
              key={item.id}
              onClick={() => setView(item.id)}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="sidebar-footer">
          <span className="status-dot" aria-hidden="true" />
          <span>{onPersist ? 'Shared department data' : 'Synthetic demonstration data'}</span>
          <small>{onPersist ? 'Changes are shared with signed-in department leaders.' : 'Saved only in this browser. Do not enter real personal information.'}</small>
        </div>
      </aside>

      <div className="main-column">
        <header className="topbar">
          <p>Love Sharing <span aria-hidden="true">/</span> {navigationItems.find((item) => item.id === view)?.label ?? 'Members'}</p>
          <span className="demo-label">{onPersist ? 'Shared · signed in' : 'Prototype · no sign-in'}</span>
        </header>

        {feedback && (
          <div className="feedback" role="status">
            <span>{feedback}</span>
            <button aria-label="Dismiss message" onClick={() => setFeedback('')}>×</button>
          </div>
        )}
        {storageNotice && (
          <div className="feedback" role="status">
            <span>{storageNotice}</span>
            <button aria-label="Dismiss storage notice" onClick={() => setStorageNotice('')}>×</button>
          </div>
        )}

        <main className="content">
          {view === 'activities' ? (
            <ActivitiesView
              state={participationState}
              members={members}
              families={families}
              selectedActivityId={selectedActivityId}
              onSelectActivity={setSelectedActivityId}
              onCreateActivity={() => {
                setActivityValues({ name: '', type: 'department-program', date: '', familyId: null })
                setDialog({ kind: 'activity-add' })
              }}
              onRecord={recordActivityParticipation}
              onMarkAllPresent={requestMarkActivityPresent}
              onStartSemester={startNewSemester}
              onCloseSemester={() => setDialog({ kind: 'confirm-semester-close' })}
            />
          ) : view === 'overview' ? (
            <OverviewView
              counts={counts}
              familiesNeedingParentReview={familiesNeedingParentReview.length}
              isShared={Boolean(onPersist)}
              onOpenFamilies={openFamilyParentReview}
              onOpenMembers={openMembersWithFilter}
            />
          ) : view === 'members' ? (
            <MembersView
              filter={filter}
              members={visibleMembers}
              departmentState={departmentState}
              onAdd={openAddDialog}
              onClear={() => {
                setSearch('')
                setFilter('all')
              }}
              onFilterChange={setFilter}
              onOpenMember={openDetails}
              onSearch={setSearch}
              search={search}
              totalMembers={members.length}
            />
          ) : view === 'families' ? (
            <FamiliesView
              state={departmentState}
              participationState={participationState}
              scoreSemesterId={scoreSemester?.id ?? null}
              scoreIsActive={scoreSemester?.status === 'active'}
              selectedFamilyId={selectedFamilyId}
              onSelectFamily={setSelectedFamilyId}
              onCreate={() => openFamilyForm()}
              onRename={openFamilyForm}
              onArchive={(family) => setDialog({ kind: 'confirm-archive', familyId: family.id })}
              onAssign={openAssignment}
              onAddParent={addParent}
              onUnassign={(member) => setDialog({ kind: 'confirm-unassign', memberId: member.id })}
              onEndParent={(assignmentId) => setDialog({ kind: 'confirm-end-parent', assignmentId })}
              onOpenMember={openDetails}
              onAdjustFamilyPoints={(familyId) => openPointAdjustment({ familyId })}
              onAdjustMemberPoints={(memberId) => openPointAdjustment({ memberId })}
            />
          ) : (
            <MemberPreviewView
              department={departmentState}
              participation={participationState}
              scoreSemester={scoreSemester}
              selectedMemberId={effectivePreviewMemberId}
              onSelectMember={setPreviewMemberId}
            />
          )}
        </main>

        <footer className="page-footer">
          Synthetic member records · Not for real department information
        </footer>
      </div>

      {dialog && (
        <div
          className="modal-backdrop"
          onClick={(event) => {
            if (event.target === event.currentTarget) closeDialog()
          }}
        >
          <section
            aria-labelledby="dialog-title"
            aria-modal="true"
            className="member-dialog"
            ref={dialogRef}
            role="dialog"
            tabIndex={-1}
          >
            {dialog.kind === 'details' && selectedMember ? (
              <div className="member-detail">
                <button
                  aria-label="Close member details"
                  className="dialog-close"
                  data-dialog-focus
                  onClick={closeDialog}
                >
                  ×
                </button>
                <p className="eyebrow">Member record</p>
                <h2 id="dialog-title">Member details</h2>
                <h3 className="detail-name">{selectedMember.fullName}</h3>
                <dl className="detail-list">
                  <div>
                    <dt>Status</dt>
                    <dd><StatusLabel status={selectedMember.status} /></dd>
                  </div>
                  <div>
                    <dt>Phone number</dt>
                    <dd>{selectedMember.phoneNumber || 'Not provided'}</dd>
                  </div>
                  <div>
                    <dt>Family assignment</dt>
                    <dd>{getFamilyAssignmentLabel(departmentState, selectedMember)}</dd>
                  </div>
                </dl>
                <MemberHistory
                  memberId={selectedMember.id}
                  departmentState={departmentState}
                  participationState={participationState}
                />
                <div className="dialog-actions">
                  <button className="button button-secondary" onClick={closeDialog}>Close</button>
                  {selectedMember.familyId && (
                    <button
                      className="button button-secondary"
                      onClick={() => setDialog({ kind: 'confirm-unassign', memberId: selectedMember.id })}
                    >
                      Unassign
                    </button>
                  )}
                  <button className="button button-primary" onClick={() => openEditDialog(selectedMember)}>
                    Edit member
                  </button>
                </div>
              </div>
            ) : dialog.kind === 'add' || dialog.kind === 'edit' ? (
              <form className="member-form" noValidate onSubmit={saveMember}>
                <button
                  aria-label="Close member form"
                  className="dialog-close"
                  data-dialog-focus
                  onClick={closeDialog}
                  type="button"
                >
                  ×
                </button>
                <p className="eyebrow">Member record</p>
                <h2 id="dialog-title">{dialog.kind === 'add' ? 'Add member' : 'Edit member'}</h2>

                <label htmlFor="member-full-name">Full name <span aria-hidden="true">*</span></label>
                <input
                  aria-describedby={nameError ? 'member-name-error' : undefined}
                  aria-invalid={nameError ? 'true' : undefined}
                  autoComplete="name"
                  id="member-full-name"
                  onChange={(event) => {
                    setFormValues((current) => ({ ...current, fullName: event.target.value }))
                    if (nameError) setNameError('')
                  }}
                  ref={nameInputRef}
                  required
                  value={formValues.fullName}
                />
                {nameError && <p className="field-error" id="member-name-error" role="alert">{nameError}</p>}

                <label htmlFor="member-phone">Phone number <span className="optional-label">Optional</span></label>
                <input
                  autoComplete="tel"
                  id="member-phone"
                  aria-describedby={`phone-help${phoneWarning ? ' phone-warning' : ''}`}
                  onChange={(event) =>
                    setFormValues((current) => ({ ...current, phoneNumber: event.target.value }))
                  }
                  type="tel"
                  value={formValues.phoneNumber}
                />
                <p className="field-help" id="phone-help">Enter as provided; this demo does not verify or share numbers.</p>
                {phoneWarning && (
                  <p className="field-warning" id="phone-warning" role="status">{phoneWarning}</p>
                )}

                {dialog.kind === 'edit' && (
                  <>
                    <label htmlFor="member-status">Status</label>
                    <select
                      id="member-status"
                      onChange={(event) => {
                        const status = event.currentTarget.value
                        if (status === 'active' || status === 'inactive') {
                          setFormValues((current) => ({ ...current, status }))
                        }
                      }}
                      value={formValues.status}
                    >
                      <option value="active">Active</option>
                      <option value="inactive">Inactive</option>
                    </select>
                  </>
                )}

                {duplicates.length > 0 && (
                  <div className="duplicate-notice" role="status">
                    <strong>Possible duplicate</strong>
                    <p>Review these similar records before continuing:</p>
                    <ul>
                      {duplicates.map((member) => <li key={member.id}>{member.fullName}</li>)}
                    </ul>
                    <p>You can still save if these are different people.</p>
                  </div>
                )}

                <div className="dialog-actions">
                  <button className="button button-secondary" onClick={closeDialog} type="button">Cancel</button>
                  <button className="button button-primary" type="submit">
                    {dialog.kind === 'add'
                      ? duplicates.length > 0 ? 'Add anyway' : 'Add member'
                      : 'Save changes'}
                  </button>
                </div>
              </form>
            ) : dialog.kind === 'family-add' || dialog.kind === 'family-rename' ? (
              <form className="member-form" noValidate onSubmit={saveFamily}>
                <button
                  aria-label="Close family form"
                  className="dialog-close"
                  data-dialog-focus
                  onClick={closeDialog}
                  type="button"
                >
                  ×
                </button>
                <p className="eyebrow">Family record</p>
                <h2 id="dialog-title">{dialog.kind === 'family-add' ? 'Create family' : 'Rename family'}</h2>
                <label htmlFor="family-name">Family name <span aria-hidden="true">*</span></label>
                <input
                  aria-describedby={familyNameError ? 'family-name-error' : duplicateFamilyName ? 'family-name-warning' : undefined}
                  aria-invalid={familyNameError ? 'true' : undefined}
                  id="family-name"
                  onChange={(event) => {
                    setFamilyName(event.target.value)
                    if (familyNameError) setFamilyNameError('')
                  }}
                  ref={nameInputRef}
                  required
                  value={familyName}
                />
                {familyNameError && <p className="field-error" id="family-name-error" role="alert">{familyNameError}</p>}
                {duplicateFamilyName && (
                  <p className="duplicate-notice" id="family-name-warning" role="status">
                    Another family has a similar name. You may still save this family.
                  </p>
                )}
                <div className="dialog-actions">
                  <button className="button button-secondary" onClick={closeDialog} type="button">Cancel</button>
                  <button className="button button-primary" type="submit">
                    {dialog.kind === 'family-add' ? 'Create family' : 'Save name'}
                  </button>
                </div>
              </form>
            ) : dialog.kind === 'assign-member' ? (
              <form className="member-form" onSubmit={submitAssignment}>
                <button
                  aria-label="Close assignment form"
                  className="dialog-close"
                  data-dialog-focus
                  onClick={closeDialog}
                  type="button"
                >
                  ×
                </button>
                <p className="eyebrow">Ordinary membership</p>
                <h2 id="dialog-title">Assign a member</h2>
                <p className="section-intro">
                  Destination: <strong>{families.find((family) => family.id === dialog.familyId)?.name ?? 'Unavailable family'}</strong>
                </p>
                <label htmlFor="assignment-search">Search active members</label>
                <input
                  id="assignment-search"
                  onChange={(event) => setAssignmentSearch(event.target.value)}
                  placeholder="Name or surname"
                  type="search"
                  value={assignmentSearch}
                />
                <label htmlFor="assignment-member">Member</label>
                <select
                  id="assignment-member"
                  onChange={(event) => setAssignmentMemberId(event.target.value)}
                  value={assignmentMemberId}
                >
                  <option value="">Choose an active member</option>
                  {members
                    .filter((member) =>
                      member.status === 'active' &&
                      member.fullName.toLocaleLowerCase().includes(assignmentSearch.trim().toLocaleLowerCase()),
                    )
                    .map((member) => (
                      <option
                        disabled={member.familyId === dialog.familyId}
                        key={member.id}
                        value={member.id}
                      >
                        {member.fullName} · {getFamilyAssignmentLabel(departmentState, member)}
                      </option>
                    ))}
                </select>
                <p className="field-help">Only active members can be assigned. Reassignment requires confirmation and does not change parent responsibilities.</p>
                <div className="dialog-actions">
                  <button className="button button-secondary" onClick={closeDialog} type="button">Cancel</button>
                  <button className="button button-primary" disabled={!assignmentMemberId} type="submit">
                    Continue
                  </button>
                </div>
              </form>
            ) : dialog.kind === 'confirm-reassign' ? (
              <ConfirmationDialog
                title="Confirm family reassignment"
                message={`${members.find((member) => member.id === dialog.memberId)?.fullName ?? 'This member'}'s ordinary family assignment will change from ${families.find((family) => family.id === members.find((member) => member.id === dialog.memberId)?.familyId)?.name ?? 'the current family'} to ${families.find((family) => family.id === dialog.familyId)?.name ?? 'the destination family'}. Parent responsibilities will not change.`}
                confirmLabel="Move member"
                onCancel={closeDialog}
                onConfirm={confirmReassignment}
              />
            ) : dialog.kind === 'confirm-unassign' ? (
              <ConfirmationDialog
                title="Unassign this member?"
                message={`${members.find((member) => member.id === dialog.memberId)?.fullName ?? 'This member'} will remain in the department directory but will have no current family assignment.`}
                confirmLabel="Unassign member"
                onCancel={closeDialog}
                onConfirm={confirmUnassignment}
              />
            ) : dialog.kind === 'confirm-inactivate' ? (
              <ConfirmationDialog
                title="Inactivate this member?"
                message="This leader action will retain the member record, mark them inactive, clear their family assignment, and end all current parent responsibilities. Any family that loses its last parent will need leadership review. Reactivation will not restore previous relationships."
                confirmLabel="Inactivate member"
                onCancel={() => setDialog({ kind: 'edit', memberId: dialog.memberId })}
                onConfirm={confirmInactivation}
              />
            ) : dialog.kind === 'confirm-archive' ? (
              <ConfirmationDialog
                title="Archive this family?"
                message={`${families.find((family) => family.id === dialog.familyId)?.name ?? 'This family'} will be marked archived. Its record and identifier will remain; it cannot be archived while member or parent relationships remain.`}
                confirmLabel="Archive family"
                onCancel={closeDialog}
                onConfirm={confirmArchive}
              />
            ) : dialog.kind === 'confirm-end-parent' ? (
              <ConfirmationDialog
                title="End this parent responsibility?"
                message="This ends only the selected family relationship. The person's member record, ordinary family assignment, and other parent responsibilities will remain unchanged."
                confirmLabel="End responsibility"
                onCancel={closeDialog}
                onConfirm={confirmEndParent}
              />
            ) : dialog.kind === 'confirm-mark-all-present' ? (
              <ConfirmationDialog
                title="Mark everyone present?"
                message={`This will mark all ${markAllPresentRosterCount} current roster members as present for this activity. It may correct existing absence records and restore points. Confirm only if the entire roster was present.`}
                confirmLabel="Mark all present"
                onCancel={closeDialog}
                onConfirm={confirmMarkAllPresent}
              />
            ) : dialog.kind === 'activity-add' ? (
              <form className="member-form" noValidate onSubmit={saveActivity}>
                <button
                  aria-label="Close activity form"
                  className="dialog-close"
                  data-dialog-focus
                  onClick={closeDialog}
                  type="button"
                >
                  ×
                </button>
                <p className="eyebrow">Activity record</p>
                <h2 id="dialog-title">Create activity</h2>
                <label htmlFor="activity-name">Activity name</label>
                <input
                  id="activity-name"
                  onChange={(event) => setActivityValues((current) => ({ ...current, name: event.target.value }))}
                  ref={nameInputRef}
                  required
                  value={activityValues.name}
                />
                <label htmlFor="activity-type">Activity type</label>
                <select
                  id="activity-type"
                  onChange={(event) => {
                    const type = event.target.value
                    if (type === 'department-program' || type === 'family-meeting' || type === 'service-teamwork') {
                      setActivityValues((current) => ({
                        ...current,
                        type,
                        familyId: type === 'family-meeting' ? current.familyId : null,
                      }))
                    }
                  }}
                  value={activityValues.type}
                >
                  <option value="department-program">Department program</option>
                  <option value="family-meeting">Family meeting</option>
                  <option value="service-teamwork">Service or teamwork</option>
                </select>
                {activityValues.type === 'family-meeting' && (
                  <>
                    <label htmlFor="activity-family">Family</label>
                    <select
                      id="activity-family"
                      onChange={(event) => setActivityValues((current) => ({ ...current, familyId: event.target.value || null }))}
                      required
                      value={activityValues.familyId ?? ''}
                    >
                      <option value="">Choose a family</option>
                      {families.filter((family) => family.status === 'active').map((family) => (
                        <option key={family.id} value={family.id}>{family.name}</option>
                      ))}
                    </select>
                  </>
                )}
                <label htmlFor="activity-date">Date</label>
                <input
                  id="activity-date"
                  onChange={(event) => setActivityValues((current) => ({ ...current, date: event.target.value }))}
                  required
                  type="date"
                  value={activityValues.date}
                />
                <p className="field-help">Use real activity records only. Participation entries remain editable in this local prototype.</p>
                <div className="dialog-actions">
                  <button className="button button-secondary" onClick={closeDialog} type="button">Cancel</button>
                  <button className="button button-primary" type="submit">Create activity</button>
                </div>
              </form>
            ) : dialog.kind === 'point-adjust-member' || dialog.kind === 'point-adjust-family' ? (
              <form className="member-form" noValidate onSubmit={savePointAdjustment}>
                <button
                  aria-label="Close points form"
                  className="dialog-close"
                  data-dialog-focus
                  onClick={closeDialog}
                  type="button"
                >
                  ×
                </button>
                <p className="eyebrow">Leader-recorded points</p>
                <h2 id="dialog-title">
                  {dialog.kind === 'point-adjust-member' ? 'Adjust member points' : 'Record team points'}
                </h2>
                <p className="section-intro">
                  {dialog.kind === 'point-adjust-member'
                    ? members.find((member) => member.id === dialog.memberId)?.fullName ?? 'Member'
                    : families.find((family) => family.id === dialog.familyId)?.name ?? 'Family'}
                </p>
                <label htmlFor="point-amount">Points</label>
                <input
                  id="point-amount"
                  onChange={(event) => setPointAmount(event.target.value)}
                  required
                  step="1"
                  type="number"
                  value={pointAmount}
                />
                <p className="field-help">Enter a positive or negative whole number. Participation attendance has no automatic bonus.</p>
                <label htmlFor="point-reason">Reason</label>
                <textarea
                  id="point-reason"
                  onChange={(event) => setPointReason(event.target.value)}
                  required
                  rows={3}
                  value={pointReason}
                />
                <div className="dialog-actions">
                  <button className="button button-secondary" onClick={closeDialog} type="button">Cancel</button>
                  <button className="button button-primary" type="submit">Save adjustment</button>
                </div>
              </form>
            ) : dialog.kind === 'confirm-semester-close' ? (
              <ConfirmationDialog
                title="Close this semester?"
                message="The active score period will end and family averages will be saved as a final snapshot. A new semester must be started manually."
                confirmLabel="Close semester"
                onCancel={closeDialog}
                onConfirm={finishSemester}
              />
            ) : null}
          </section>
        </div>
      )}
    </div>
  )
}

function OverviewView({
  counts,
  familiesNeedingParentReview,
  isShared,
  onOpenFamilies,
  onOpenMembers,
}: {
  counts: ReturnType<typeof getMemberCounts>
  familiesNeedingParentReview: number
  isShared: boolean
  onOpenFamilies: () => void
  onOpenMembers: (filter: MemberFilter) => void
}) {
  const summaryItems: {
    label: string
    count: number
    filter: MemberFilter
    description: string
  }[] = [
    { label: 'Active members', count: counts.active, filter: 'active', description: 'Current member records' },
    { label: 'Inactive members', count: counts.inactive, filter: 'inactive', description: 'Retained records' },
    { label: 'Unassigned active', count: counts.unassignedActive, filter: 'unassigned', description: 'No current family assignment' },
  ]

  return (
    <section aria-labelledby="overview-title" className="page-section">
      <PageHeading
        description="A simple view of the synthetic member roster."
        eyebrow="Department"
        title="Overview"
      />
      <section aria-label="Member summary" className="summary-grid">
        {summaryItems.map((item) => (
          <button
            aria-label={`${item.count} ${item.label.toLowerCase()}`}
            className="summary-card"
            key={item.label}
            onClick={() => onOpenMembers(item.filter)}
          >
            <span>{item.label}</span>
            <strong>{item.count}</strong>
            <small>{item.description}</small>
          </button>
        ))}
      </section>
      {familiesNeedingParentReview > 0 && (
        <section aria-label="Family parent review" className="family-review-summary">
          <div>
            <strong>
              {familiesNeedingParentReview} active famil{familiesNeedingParentReview === 1 ? 'y needs' : 'ies need'} parent review
            </strong>
            <p>No parent is currently assigned to these families.</p>
          </div>
          <button className="button button-secondary" onClick={onOpenFamilies}>
            Review families
          </button>
        </section>
      )}
      <section className="overview-note" aria-labelledby="overview-note-title">
        <div>
          <p className="eyebrow">Next step</p>
          <h2 id="overview-note-title">Keep member records clear</h2>
          <p>Find a person, review their details, or add a new synthetic record.</p>
        </div>
        <button className="button button-primary" onClick={() => onOpenMembers('all')}>
          Open members
        </button>
      </section>
      <p className="prototype-notice">
        {isShared
          ? 'Department records are shared through the secured service. Members see only the information allowed for their linked account.'
          : "This is a frontend demonstration. Saved records remain in this browser's local storage, but they are not shared with other people or devices and are not backed up."}
      </p>
    </section>
  )
}

function MembersView({
  filter,
  members,
  departmentState,
  onAdd,
  onClear,
  onFilterChange,
  onOpenMember,
  onSearch,
  search,
  totalMembers,
}: {
  filter: MemberFilter
  members: Member[]
  departmentState: DepartmentState
  onAdd: (opener: HTMLElement) => void
  onClear: () => void
  onFilterChange: (filter: MemberFilter) => void
  onOpenMember: (member: Member, opener: HTMLElement) => void
  onSearch: (search: string) => void
  search: string
  totalMembers: number
}) {
  const hasActiveCriteria = search.trim().length > 0 || filter !== 'all'

  return (
    <section aria-labelledby="members-title" className="page-section">
      <header className="page-heading">
        <div>
          <p className="eyebrow">Department directory</p>
          <h1 id="members-title">Members</h1>
          <p className="section-intro">Search and maintain the synthetic member roster.</p>
        </div>
        <button className="button button-primary"         onClick={(event) => onAdd(event.currentTarget)}>Add member</button>
      </header>

      <div className="directory-controls">
        <label className="search-field">
          <span>Search members</span>
          <input
            onChange={(event) => onSearch(event.target.value)}
            placeholder="Name or surname"
            type="search"
            value={search}
          />
        </label>
        <label className="filter-field">
          <span>Show</span>
          <select
            aria-label="Filter members"
            onChange={(event) => {
              const value = event.currentTarget.value
              if (value === 'all' || value === 'active' || value === 'inactive' || value === 'unassigned') {
                onFilterChange(value)
              }
            }}
            value={filter}
          >
            <option value="all">All members</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
            <option value="unassigned">Unassigned active</option>
          </select>
        </label>
        {hasActiveCriteria && (
          <button className="text-button clear-filters" onClick={onClear}>Clear search and filters</button>
        )}
      </div>

      <p aria-live="polite" className="result-count">
        Showing {members.length} of {totalMembers} members
      </p>

      {members.length > 0 ? (
        <div aria-label="Member directory results" className="member-list" role="region">
          {members.map((member) => (
            <button
              aria-label={`View details for ${member.fullName}; ${member.status}; ${member.familyId ? 'assigned' : 'unassigned'}`}
              className="member-row"
              key={member.id}
              onClick={(event) => onOpenMember(member, event.currentTarget)}
            >
              <span className="member-row-name">{member.fullName}</span>
              <span className="assignment-label">{getFamilyAssignmentLabel(departmentState, member)}</span>
              <StatusLabel status={member.status} />
            </button>
          ))}
        </div>
      ) : totalMembers === 0 ? (
        <div className="empty-state">
          <h2>No members yet</h2>
          <p>Add a member to begin the synthetic directory.</p>
          <button className="button button-primary" onClick={(event) => onAdd(event.currentTarget)}>
            Add first member
          </button>
        </div>
      ) : (
        <div className="empty-state">
          <h2>{search.trim() ? 'No members match your search' : 'No members in this filter'}</h2>
          <p>
            {search.trim() && filter !== 'all'
              ? 'Try a different name or clear the current filter.'
              : search.trim()
                ? 'Check the spelling or clear the search.'
                : filter === 'unassigned'
                  ? 'There are no active unassigned members in this view.'
                  : `There are no ${filter} members in this view.`}
          </p>
          <button className="text-button" onClick={onClear}>Reset directory view</button>
        </div>
      )}
    </section>
  )
}

function PageHeading({
  description,
  eyebrow,
  title,
}: {
  description: string
  eyebrow: string
  title: string
}) {
  return (
    <header className="page-heading">
      <div>
        <p className="eyebrow">{eyebrow}</p>
        <h1 id={title === 'Overview' ? 'overview-title' : undefined}>{title}</h1>
        <p className="section-intro">{description}</p>
      </div>
    </header>
  )
}

function StatusLabel({ status }: { status: MemberStatus }) {
  return <span className={`status-label status-${status}`}>{status === 'active' ? 'Active' : 'Inactive'}</span>
}

type MemberHistoryItem = {
  id: string
  description: string
  recordedAt?: string
  recordedBy?: string | null
}

function MemberHistory({
  memberId,
  departmentState,
  participationState,
}: {
  memberId: string
  departmentState: DepartmentState
  participationState: ParticipationState
}) {
  const familyName = (familyId: string | null) => familyId
    ? departmentState.families.find((family) => family.id === familyId)?.name ?? 'Family unavailable'
    : 'Unassigned'
  const statusLabel = (status: ParticipationStatus) => ({
    'not-recorded': 'Not recorded',
    present: 'Present',
    absent: 'Absent',
    excused: 'Absent · excused',
  })[status]
  const items: MemberHistoryItem[] = [
    ...(departmentState.familyAssignmentHistory ?? [])
      .filter((entry) => entry.memberId === memberId)
      .map((entry): MemberHistoryItem => ({
        id: entry.id,
        description: entry.previousFamilyId
          ? entry.newFamilyId
            ? `Family changed from ${familyName(entry.previousFamilyId)} to ${familyName(entry.newFamilyId)}`
            : `Unassigned from ${familyName(entry.previousFamilyId)}`
          : `Assigned to ${familyName(entry.newFamilyId)}`,
        recordedAt: entry.changedAt,
        recordedBy: entry.changedBy,
      })),
    ...departmentState.parentAssignments
      .filter((assignment) => assignment.memberId === memberId)
      .flatMap((assignment): MemberHistoryItem[] => {
        const family = familyName(assignment.familyId)
        const role = assignment.role === 'mother'
          ? 'Mother'
          : assignment.role === 'father'
            ? 'Father'
            : 'responsibility not recorded'
        return [
          {
            id: `${assignment.id}-assigned`,
            description: `${role} responsibility assigned for ${family}`,
            recordedAt: assignment.assignedAt,
            recordedBy: assignment.assignedBy,
          },
          ...(assignment.status === 'ended'
            ? [{
                id: `${assignment.id}-ended`,
                description: `Parent responsibility ended for ${family}`,
                recordedAt: assignment.endedAt ?? undefined,
                recordedBy: assignment.endedBy,
              }]
            : []),
        ]
      }),
    ...participationState.records
      .filter((record) => record.memberId === memberId)
      .flatMap((record): MemberHistoryItem[] => {
        const activity = participationState.activities.find((item) => item.id === record.activityId)
        const activityName = activity?.name ?? 'Activity unavailable'
        return record.history?.length
          ? record.history.map((revision, index) => ({
              id: `${record.id}-revision-${index}`,
              description: `Participation for ${activityName} changed from ${statusLabel(revision.fromStatus)} to ${statusLabel(revision.toStatus)}`,
              recordedAt: revision.recordedAt,
              recordedBy: revision.recordedBy,
            }))
          : [{
              id: `${record.id}-recorded`,
              description: `Participation for ${activityName} recorded as ${statusLabel(record.status)}`,
              recordedAt: record.recordedAt,
              recordedBy: record.recordedBy,
            }]
      }),
    ...participationState.pointTransactions
      .filter((transaction) => transaction.memberId === memberId)
      .map((transaction): MemberHistoryItem => ({
        id: transaction.id,
        description: `Points ${transaction.amount > 0 ? '+' : ''}${transaction.amount}: ${transaction.reason}`,
        recordedAt: transaction.recordedAt,
        recordedBy: transaction.recordedBy,
      })),
  ].sort((left, right) => {
    const leftTime = left.recordedAt ? Date.parse(left.recordedAt) : Number.NaN
    const rightTime = right.recordedAt ? Date.parse(right.recordedAt) : Number.NaN
    if (!Number.isFinite(leftTime)) return Number.isFinite(rightTime) ? 1 : 0
    if (!Number.isFinite(rightTime)) return -1
    return rightTime - leftTime
  })

  return (
    <section aria-labelledby="member-history-title" className="member-history">
      <h3 id="member-history-title">Local history</h3>
      <p className="field-help">Saved in this browser only. Recorded-by labels are not verified identities.</p>
      {items.length ? (
        <ol className="member-history-list">
          {items.map((item) => {
            const timestamp = item.recordedAt ? Date.parse(item.recordedAt) : Number.NaN
            return (
              <li key={item.id}>
                <strong>{item.description}</strong>
                <time dateTime={Number.isFinite(timestamp) ? item.recordedAt : undefined}>
                  {Number.isFinite(timestamp)
                    ? new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' })
                        .format(new Date(timestamp))
                    : 'Date not recorded'}
                </time>
                <span>Recorded by: {item.recordedBy?.trim() || 'Not recorded'}</span>
              </li>
            )
          })}
        </ol>
      ) : (
        <p className="member-history-empty">No local history is recorded for this member yet.</p>
      )}
    </section>
  )
}

function ConfirmationDialog({
  title,
  message,
  confirmLabel,
  onCancel,
  onConfirm,
}: {
  title: string
  message: string
  confirmLabel: string
  onCancel: () => void
  onConfirm: () => void
}) {
  return (
    <div className="confirmation-content">
      <button
        aria-label="Close confirmation"
        className="dialog-close"
        data-dialog-focus
        onClick={onCancel}
      >
        ×
      </button>
      <p className="eyebrow">Please review</p>
      <h2 id="dialog-title">{title}</h2>
      <p className="confirmation-message">{message}</p>
      <div className="dialog-actions">
        <button className="button button-secondary" onClick={onCancel}>Cancel</button>
        <button className="button button-primary" onClick={onConfirm}>{confirmLabel}</button>
      </div>
    </div>
  )
}

export default App
