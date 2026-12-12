import type {
  DepartmentState,
  Family,
  FamilyAssignmentHistoryEntry,
  FamilyParentAssignment,
} from './familyModel'
import type { Member } from './memberModel'
import {
  createEmptyParticipationState,
  initializeMemberPoints,
} from './participationModel'
import type {
  Activity,
  ParticipationRecord,
  ParticipationRevision,
  ParticipationState,
  PointTransaction,
  Semester,
} from './participationModel'

const STORAGE_KEY = 'amuecsf-love-sharing-department-demo-v1'
const LEGACY_INTEREST_KEY = 'amuecsf-love-sharing-interest-v1'

export type DemoAppState = {
  department: DepartmentState
  participation: ParticipationState
}

export type DemoLoadResult = {
  state: DemoAppState
  notice?: string
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isMember(value: unknown): value is Member {
  return isObject(value) &&
    typeof value.id === 'string' &&
    typeof value.fullName === 'string' &&
    (value.phoneNumber === undefined || typeof value.phoneNumber === 'string') &&
    (value.status === 'active' || value.status === 'inactive') &&
    (value.familyId === null || typeof value.familyId === 'string')
}

function isFamily(value: unknown): value is Family {
  return isObject(value) &&
    typeof value.id === 'string' &&
    typeof value.name === 'string' &&
    (value.status === 'active' || value.status === 'archived')
}

function isParentAssignment(value: unknown): value is FamilyParentAssignment {
  return isObject(value) &&
    typeof value.id === 'string' &&
    typeof value.familyId === 'string' &&
    typeof value.memberId === 'string' &&
    (value.status === 'current' || value.status === 'ended') &&
    (value.role === undefined || value.role === 'mother' || value.role === 'father') &&
    (value.assignedAt === undefined || typeof value.assignedAt === 'string') &&
    (value.endedAt === undefined || value.endedAt === null || typeof value.endedAt === 'string') &&
    (value.assignedBy === undefined || value.assignedBy === null || typeof value.assignedBy === 'string') &&
    (value.endedBy === undefined || value.endedBy === null || typeof value.endedBy === 'string')
}

function isFamilyAssignmentHistoryEntry(
  value: unknown,
): value is FamilyAssignmentHistoryEntry {
  return isObject(value) &&
    typeof value.id === 'string' &&
    typeof value.memberId === 'string' &&
    (value.previousFamilyId === null || typeof value.previousFamilyId === 'string') &&
    (value.newFamilyId === null || typeof value.newFamilyId === 'string') &&
    typeof value.changedAt === 'string' &&
    (value.changedBy === null || typeof value.changedBy === 'string')
}

function isActivity(value: unknown): value is Activity {
  return isObject(value) &&
    typeof value.id === 'string' &&
    typeof value.name === 'string' &&
    (value.type === 'department-program' ||
      value.type === 'family-meeting' ||
      value.type === 'service-teamwork') &&
    typeof value.date === 'string' &&
    (value.familyId === null || typeof value.familyId === 'string') &&
    typeof value.semesterId === 'string'
}

function isParticipationStatus(value: unknown): value is ParticipationRecord['status'] {
  return value === 'not-recorded' || value === 'present' ||
    value === 'absent' || value === 'excused'
}

function isParticipationRevision(value: unknown): value is ParticipationRevision {
  return isObject(value) &&
    isParticipationStatus(value.fromStatus) &&
    isParticipationStatus(value.toStatus) &&
    typeof value.recordedAt === 'string' &&
    typeof value.recordedBy === 'string'
}

function isParticipationRecord(value: unknown): value is ParticipationRecord {
  return isObject(value) &&
    typeof value.id === 'string' &&
    typeof value.activityId === 'string' &&
    typeof value.memberId === 'string' &&
    isParticipationStatus(value.status) &&
    typeof value.recordedAt === 'string' &&
    typeof value.recordedBy === 'string' &&
    (value.history === undefined ||
      (Array.isArray(value.history) && value.history.every(isParticipationRevision)))
}

const pointSources: PointTransaction['source'][] = [
  'initial-grant',
  'absence-deduction',
  'attendance-correction',
  'leader-adjustment',
  'team-adjustment',
]

function isPointTransaction(value: unknown): value is PointTransaction {
  return isObject(value) &&
    typeof value.id === 'string' &&
    (value.memberId === null || typeof value.memberId === 'string') &&
    (value.familyId === null || typeof value.familyId === 'string') &&
    (value.activityId === null || typeof value.activityId === 'string') &&
    (value.participationId === null || typeof value.participationId === 'string') &&
    (value.semesterId === null || typeof value.semesterId === 'string') &&
    Number.isInteger(value.amount) &&
    typeof value.source === 'string' &&
    pointSources.includes(value.source as PointTransaction['source']) &&
    typeof value.reason === 'string' &&
    typeof value.recordedAt === 'string' &&
    typeof value.recordedBy === 'string'
}

function isSemester(value: unknown): value is Semester {
  if (!isObject(value) ||
      typeof value.id !== 'string' ||
      typeof value.name !== 'string' ||
      (value.status !== 'active' && value.status !== 'closed') ||
      typeof value.startedAt !== 'string' ||
      (value.closedAt !== null && typeof value.closedAt !== 'string') ||
      !isObject(value.openingMemberPoints) ||
      !(value.finalFamilyScores === null || isObject(value.finalFamilyScores))) return false
  return Object.values(value.openingMemberPoints).every((points) => Number.isFinite(points)) &&
    (value.finalFamilyScores === null ||
      Object.values(value.finalFamilyScores).every((score) => score === null || Number.isFinite(score)))
}

function isParticipationState(value: unknown): value is ParticipationState {
  return isObject(value) &&
    Array.isArray(value.activities) && value.activities.every(isActivity) &&
    Array.isArray(value.records) && value.records.every(isParticipationRecord) &&
    Array.isArray(value.pointTransactions) && value.pointTransactions.every(isPointTransaction) &&
    Array.isArray(value.semesters) && value.semesters.every(isSemester) &&
    (value.activeSemesterId === null || typeof value.activeSemesterId === 'string')
}

function isDemoAppState(value: unknown): value is DemoAppState {
  if (!isObject(value) || !isObject(value.department) || !isParticipationState(value.participation)) {
    return false
  }
  const department = value.department
  return Array.isArray(department.members) && department.members.every(isMember) &&
    Array.isArray(department.families) && department.families.every(isFamily) &&
    Array.isArray(department.parentAssignments) && department.parentAssignments.every(isParentAssignment) &&
    (department.familyAssignmentHistory === undefined ||
      (Array.isArray(department.familyAssignmentHistory) &&
        department.familyAssignmentHistory.every(isFamilyAssignmentHistoryEntry)))
}

export function loadDemoAppState(
  initialDepartment: DepartmentState,
): DemoLoadResult {
  const fallback: DemoAppState = {
    department: {
      members: [...initialDepartment.members],
      families: [...initialDepartment.families],
      parentAssignments: [...initialDepartment.parentAssignments],
    },
    participation: initializeMemberPoints(
      createEmptyParticipationState(),
      initialDepartment.members,
    ),
  }
  try {
    window.localStorage.removeItem(LEGACY_INTEREST_KEY)
    const saved = window.localStorage.getItem(STORAGE_KEY)
    if (saved === null) return { state: fallback }
    const parsed: unknown = JSON.parse(saved)
    if (!isDemoAppState(parsed)) {
      window.localStorage.removeItem(STORAGE_KEY)
      return {
        state: fallback,
        notice: 'Saved demo records were malformed and have been cleared.',
      }
    }
    return { state: parsed }
  } catch {
    return {
      state: fallback,
      notice: 'Saved demo records could not be read. Changes may not persist in this browser.',
    }
  }
}

export function saveDemoAppState(state: DemoAppState): string | null {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
    return null
  } catch {
    return 'This browser could not save the demo records. Changes may be lost when you leave or refresh.'
  }
}
