import type { DepartmentState, Family } from './familyModel.js'
import type { Member } from './memberModel.js'

export type ActivityType = 'department-program' | 'family-meeting' | 'service-teamwork'
export type ParticipationStatus = 'not-recorded' | 'present' | 'absent' | 'excused'

export type Activity = {
  id: string
  name: string
  type: ActivityType
  date: string
  familyId: string | null
  semesterId: string
}

export type ParticipationRecord = {
  id: string
  activityId: string
  memberId: string
  status: ParticipationStatus
  recordedAt: string
  recordedBy: string
  history?: ParticipationRevision[]
}

export type ParticipationRevision = {
  fromStatus: ParticipationStatus
  toStatus: ParticipationStatus
  recordedAt: string
  recordedBy: string
}

export type PointTransaction = {
  id: string
  memberId: string | null
  familyId: string | null
  activityId: string | null
  participationId: string | null
  semesterId: string | null
  amount: number
  source: 'initial-grant' | 'absence-deduction' | 'attendance-correction' | 'leader-adjustment' | 'team-adjustment'
  reason: string
  recordedAt: string
  recordedBy: string
}

export type Semester = {
  id: string
  name: string
  status: 'active' | 'closed'
  startedAt: string
  closedAt: string | null
  openingMemberPoints: Record<string, number>
  finalFamilyScores: Record<string, number | null> | null
}

export type ParticipationState = {
  activities: Activity[]
  records: ParticipationRecord[]
  pointTransactions: PointTransaction[]
  semesters: Semester[]
  activeSemesterId: string | null
}

export type ParticipationResult = {
  ok: boolean
  state: ParticipationState
  error?: string
}

export type FamilyScore = {
  score: number | null
  memberCount: number
}

export function createParticipationId(): string {
  return `participation-${globalThis.crypto.randomUUID()}`
}

export function createActivityId(): string {
  return `activity-${globalThis.crypto.randomUUID()}`
}

export function createSemesterId(): string {
  return `semester-${globalThis.crypto.randomUUID()}`
}

export function createPointTransactionId(): string {
  return `point-${globalThis.crypto.randomUUID()}`
}

export function createEmptyParticipationState(): ParticipationState {
  return {
    activities: [],
    records: [],
    pointTransactions: [],
    semesters: [],
    activeSemesterId: null,
  }
}

function unchanged(state: ParticipationState, error: string): ParticipationResult {
  return { ok: false, state, error }
}

function activeSemester(state: ParticipationState): Semester | undefined {
  return state.semesters.find(
    (semester) => semester.id === state.activeSemesterId && semester.status === 'active',
  )
}

function isValidCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  if (year < 1 || month < 1 || month > 12) return false
  const daysInMonth = [
    31,
    year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28,
    31,
    30,
    31,
    30,
    31,
    31,
    30,
    31,
    30,
    31,
  ][month - 1]
  return day >= 1 && day <= daysInMonth
}

function addTransaction(
  state: ParticipationState,
  transaction: Omit<PointTransaction, 'id'>,
): ParticipationState {
  return {
    ...state,
    pointTransactions: [
      ...state.pointTransactions,
      { ...transaction, id: createPointTransactionId() },
    ],
  }
}

export function initializeMemberPoints(
  state: ParticipationState,
  members: readonly Member[],
  recordedAt = new Date().toISOString(),
): ParticipationState {
  const grantedMemberIds = new Set(
    state.pointTransactions
      .filter((transaction) => transaction.source === 'initial-grant')
      .map((transaction) => transaction.memberId),
  )
  const newGrants = members
    .filter((member) => !grantedMemberIds.has(member.id))
    .map((member): PointTransaction => ({
      id: `initial-${member.id}`,
      memberId: member.id,
      familyId: member.familyId,
      activityId: null,
      participationId: null,
      semesterId: activeSemester(state)?.id ?? null,
      amount: 50,
      source: 'initial-grant',
      reason: 'Initial member points',
      recordedAt,
      recordedBy: 'Department leader (prototype; not authenticated)',
    }))

  return newGrants.length
    ? { ...state, pointTransactions: [...state.pointTransactions, ...newGrants] }
    : state
}

export function addMemberInitialPoints(
  state: ParticipationState,
  memberId: string,
  recordedAt = new Date().toISOString(),
  familyId: string | null = null,
): ParticipationResult {
  if (state.pointTransactions.some(
    (transaction) => transaction.source === 'initial-grant' && transaction.memberId === memberId,
  )) return unchanged(state, 'Initial points have already been granted to this member.')

  const semester = activeSemester(state)
  return {
    ok: true,
    state: {
      ...state,
      pointTransactions: [...state.pointTransactions, {
        id: `initial-${memberId}`,
        memberId,
        familyId,
        activityId: null,
        participationId: null,
        semesterId: semester?.id ?? null,
        amount: 50,
        source: 'initial-grant',
        reason: 'Initial member points',
        recordedAt,
        recordedBy: 'Department leader (prototype; not authenticated)',
      }],
    },
  }
}

export function startSemester(
  state: ParticipationState,
  members: readonly Member[],
  name: string,
  id = createSemesterId(),
  startedAt = new Date().toISOString(),
): ParticipationResult {
  if (activeSemester(state)) return unchanged(state, 'Close the active semester before starting another.')
  const trimmedName = name.trim()
  if (!trimmedName) return unchanged(state, 'Enter a semester name.')
  if (state.semesters.some((semester) => semester.id === id)) {
    return unchanged(state, 'That semester identifier already exists.')
  }

  const previousClose = state.semesters.reduce<string | null>(
    (latest, semester) => semester.closedAt && (!latest || semester.closedAt > latest)
      ? semester.closedAt
      : latest,
    null,
  )
  const isFirstSemester = state.semesters.length === 0
  const openingMemberPoints = Object.fromEntries(members.map((member) => {
    const initialGrant = state.pointTransactions.find(
      (transaction) => transaction.source === 'initial-grant' && transaction.memberId === member.id,
    )
    const grantIsNew = initialGrant && (!previousClose || initialGrant.recordedAt > previousClose)
    return [member.id, isFirstSemester || grantIsNew ? getMemberPointBalance(state, member.id) : 0]
  }))
  const semester: Semester = {
    id,
    name: trimmedName,
    status: 'active',
    startedAt,
    closedAt: null,
    openingMemberPoints,
    finalFamilyScores: null,
  }
  return {
    ok: true,
    state: {
      ...state,
      semesters: [...state.semesters, semester],
      activeSemesterId: id,
    },
  }
}

export function createActivity(
  state: ParticipationState,
  department: DepartmentState,
  draft: Omit<Activity, 'id' | 'semesterId'>,
  id = createActivityId(),
): ParticipationResult {
  const semester = activeSemester(state)
  if (!semester) return unchanged(state, 'Start a semester before creating an activity.')
  if (!draft.name.trim()) return unchanged(state, 'Enter an activity name.')
  if (!isValidCalendarDate(draft.date)) {
    return unchanged(state, 'Enter a valid activity date.')
  }
  if (!['department-program', 'family-meeting', 'service-teamwork'].includes(draft.type)) {
    return unchanged(state, 'Choose a valid activity type.')
  }
  if (draft.type === 'family-meeting' && !draft.familyId) {
    return unchanged(state, 'Choose a family for a family meeting.')
  }
  if (draft.familyId) {
    const family = department.families.find((item) => item.id === draft.familyId)
    if (!family || family.status !== 'active') {
      return unchanged(state, 'Choose an active family.')
    }
  }
  if (draft.type === 'department-program' && draft.familyId) {
    return unchanged(state, 'Department programs cannot be assigned to one family.')
  }
  if (state.activities.some((activity) => activity.id === id)) {
    return unchanged(state, 'That activity identifier already exists.')
  }
  return {
    ok: true,
    state: {
      ...state,
      activities: [...state.activities, { ...draft, name: draft.name.trim(), id, semesterId: semester.id }],
    },
  }
}

export function recordParticipation(
  state: ParticipationState,
  department: DepartmentState,
  activityId: string,
  memberId: string,
  status: ParticipationStatus,
  recordedBy: string,
  recordedAt = new Date().toISOString(),
): ParticipationResult {
  const activity = state.activities.find((item) => item.id === activityId)
  const semester = activeSemester(state)
  const member = department.members.find((item) => item.id === memberId)
  if (!activity) return unchanged(state, 'Activity not found.')
  if (!semester || activity.semesterId !== semester.id) {
    return unchanged(state, 'Participation can only be changed in the active semester.')
  }
  if (!member || member.status !== 'active') return unchanged(state, 'Choose an active member.')
  if (activity.familyId) {
    if (member.familyId !== activity.familyId) {
      return unchanged(state, 'This member is not assigned to the activity family.')
    }
  }
  if (!['not-recorded', 'present', 'absent', 'excused'].includes(status)) {
    return unchanged(state, 'Choose a valid participation status.')
  }

  const prior = state.records.find(
    (record) => record.activityId === activityId && record.memberId === memberId,
  )
  if (prior?.status === status) return { ok: true, state }

  const record: ParticipationRecord = prior
    ? {
        ...prior,
        status,
        recordedAt,
        recordedBy,
        history: [
          ...(prior.history ?? []),
          {
            fromStatus: prior.status,
            toStatus: status,
            recordedAt,
            recordedBy,
          },
        ],
      }
    : {
        id: createParticipationId(),
        activityId,
        memberId,
        status,
        recordedAt,
        recordedBy,
        history: [],
      }
  let nextState: ParticipationState = {
    ...state,
    records: prior
      ? state.records.map((item) => item.id === prior.id ? record : item)
      : [...state.records, record],
  }

  if (prior?.status === 'absent') {
    const absenceTransaction = [...state.pointTransactions].reverse().find(
      (transaction) =>
        transaction.participationId === record.id &&
        transaction.source === 'absence-deduction',
    )
    nextState = addTransaction(nextState, {
      memberId,
      familyId: absenceTransaction ? absenceTransaction.familyId : member.familyId,
      activityId,
      participationId: record.id,
      semesterId: semester.id,
      amount: 1,
      source: 'attendance-correction',
      reason: `Corrected absence status to ${status}.`,
      recordedAt,
      recordedBy,
    })
  }
  if (status === 'absent') {
    nextState = addTransaction(nextState, {
      memberId,
      familyId: member.familyId,
      activityId,
      participationId: record.id,
      semesterId: semester.id,
      amount: -1,
      source: 'absence-deduction',
      reason: 'Explicitly recorded unexcused absence.',
      recordedAt,
      recordedBy,
    })
  }
  return { ok: true, state: nextState }
}

export function adjustMemberPoints(
  state: ParticipationState,
  department: DepartmentState,
  memberId: string,
  amount: number,
  reason: string,
  recordedBy: string,
  id = createPointTransactionId(),
  recordedAt = new Date().toISOString(),
): ParticipationResult {
  if (!activeSemester(state)) return unchanged(state, 'Start a semester before adjusting points.')
  const member = department.members.find((item) => item.id === memberId)
  if (!member) return unchanged(state, 'Member not found.')
  const trimmedReason = reason.trim()
  if (!Number.isInteger(amount) || amount === 0) {
    return unchanged(state, 'Enter a non-zero whole number of points.')
  }
  if (!trimmedReason) return unchanged(state, 'Enter a reason for this adjustment.')
  if (state.pointTransactions.some((transaction) => transaction.id === id)) {
    return unchanged(state, 'That point transaction identifier already exists.')
  }
  return {
    ok: true,
    state: {
      ...state,
      pointTransactions: [...state.pointTransactions, {
        id,
        memberId,
        familyId: member.familyId,
        activityId: null,
        participationId: null,
        semesterId: activeSemester(state)?.id ?? null,
        amount,
        source: 'leader-adjustment',
        reason: trimmedReason,
        recordedAt,
        recordedBy,
      }],
    },
  }
}

export function adjustFamilyPoints(
  state: ParticipationState,
  department: DepartmentState,
  familyId: string,
  amount: number,
  reason: string,
  recordedBy: string,
  id = createPointTransactionId(),
  recordedAt = new Date().toISOString(),
): ParticipationResult {
  if (!activeSemester(state)) return unchanged(state, 'Start a semester before adjusting points.')
  const family = department.families.find((item) => item.id === familyId)
  if (!family || family.status !== 'active') return unchanged(state, 'Choose an active family.')
  if (!Number.isInteger(amount) || amount === 0) {
    return unchanged(state, 'Enter a non-zero whole number of points.')
  }
  const trimmedReason = reason.trim()
  if (!trimmedReason) return unchanged(state, 'Enter a reason for this adjustment.')
  if (state.pointTransactions.some((transaction) => transaction.id === id)) {
    return unchanged(state, 'That point transaction identifier already exists.')
  }
  return {
    ok: true,
    state: {
      ...state,
      pointTransactions: [...state.pointTransactions, {
        id,
        memberId: null,
        familyId,
        activityId: null,
        participationId: null,
        semesterId: activeSemester(state)?.id ?? null,
        amount,
        source: 'team-adjustment',
        reason: trimmedReason,
        recordedAt,
        recordedBy,
      }],
    },
  }
}

export function getMemberPointBalance(
  state: ParticipationState,
  memberId: string,
  semesterId?: string,
): number {
  const opening = semesterId
    ? state.semesters.find((semester) => semester.id === semesterId)?.openingMemberPoints[memberId] ?? 0
    : 0
  return opening + state.pointTransactions.reduce((total, transaction) => (
    transaction.memberId === memberId &&
    (semesterId === undefined || transaction.semesterId === semesterId)
      ? total + transaction.amount
      : total
  ), 0)
}

export function getFamilyScore(
  state: ParticipationState,
  family: Family,
  members: readonly Member[],
  semesterId = state.activeSemesterId,
): FamilyScore {
  const assignedMembers = members.filter(
    (member) => member.status === 'active' && member.familyId === family.id,
  )
  if (assignedMembers.length === 0 || !semesterId) return { score: null, memberCount: assignedMembers.length }
  const semester = state.semesters.find((item) => item.id === semesterId)
  if (semester?.status === 'closed') {
    return {
      score: semester.finalFamilyScores?.[family.id] ?? null,
      memberCount: assignedMembers.length,
    }
  }
  const memberPoints = assignedMembers.reduce(
    (total, member) => total + getMemberPointBalance(state, member.id, semesterId),
    0,
  )
  const familyAdjustments = state.pointTransactions.reduce((total, transaction) => (
    transaction.familyId === family.id &&
    transaction.semesterId === semesterId &&
    transaction.source === 'team-adjustment'
      ? total + transaction.amount
      : total
  ), 0)
  return {
    score: (memberPoints + familyAdjustments) / assignedMembers.length,
    memberCount: assignedMembers.length,
  }
}

export function getFamilyPointHistory(
  state: ParticipationState,
  family: Family,
  _members: readonly Member[],
  semesterId?: string,
): PointTransaction[] {
  return state.pointTransactions.filter((transaction) =>
    transaction.familyId === family.id &&
    (semesterId === undefined || transaction.semesterId === semesterId),
  ).sort((left, right) => right.recordedAt.localeCompare(left.recordedAt))
}

export function closeSemester(
  state: ParticipationState,
  department: DepartmentState,
  closedAt = new Date().toISOString(),
): ParticipationResult {
  const semester = activeSemester(state)
  if (!semester) return unchanged(state, 'There is no active semester to close.')
  const finalFamilyScores = Object.fromEntries(
    department.families
      .filter((family) => family.status === 'active')
      .map((family) => [
        family.id,
        getFamilyScore(state, family, department.members, semester.id).score,
      ]),
  )
  return {
    ok: true,
    state: {
      ...state,
      activeSemesterId: null,
      semesters: state.semesters.map((item) =>
        item.id === semester.id
          ? { ...item, status: 'closed', closedAt, finalFamilyScores }
          : item,
      ),
    },
  }
}

export function getRecordedParticipation(
  state: ParticipationState,
  activityId: string,
  memberId: string,
): ParticipationRecord | undefined {
  return state.records.find(
    (record) => record.activityId === activityId && record.memberId === memberId,
  )
}
