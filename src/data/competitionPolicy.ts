import { isValidCalendarDate, isValidTimeOfDay } from './dateUtils'

export type ExtendedParticipationStatus =
  | 'not-recorded'
  | 'participated'
  | 'participated-on-time'
  | 'participated-late'
  | 'excused'
  | 'did-not-participate'

export type ActivityCategory =
  | 'department-program'
  | 'family-meeting'
  | 'service-teamwork'
  | 'good-deeds'

export type ParticipationRequirement = 'optional' | 'expected'

export type CompetitionPolicyStatus = 'draft' | 'approved' | 'retired'

export type ComparisonMethod =
  | 'unconfigured'
  | 'per-eligible-member-average'
  | 'participation-rate-weighted'

export type PointTransactionSource =
  | 'policy-opening'
  | 'participation'
  | 'service-contribution'
  | 'team-contribution'
  | 'leader-adjustment'
  | 'reversal'

export type PointsByStatusMap = Record<ExtendedParticipationStatus, number>

export type CompetitionPolicy = {
  id: string
  version: number
  name: string
  status: CompetitionPolicyStatus
  startingPoints: number
  comparisonMethod: ComparisonMethod
  pointsByStatus: PointsByStatusMap
  allowManualAdjustments: boolean
  notes: string
  approvedBy: string | null
  approvedAt: string | null
  createdAt: string
  updatedAt: string
}

export type ActivityRecord = {
  id: string
  name: string
  description?: string
  category: ActivityCategory
  date: string
  time: string
  semesterId: string
  familyId: string | null
  participationRequirement: ParticipationRequirement
  createdAt: string
  createdBy: string
}

export type ParticipationRevision = {
  previousStatus: ExtendedParticipationStatus
  newStatus: ExtendedParticipationStatus
  changedAt: string
  changedBy: string
  changedByName: string
  note?: string
}

export type ParticipationEntry = {
  id: string
  activityId: string
  semesterId: string
  memberId: string
  memberName: string
  familyIdAtTime: string | null
  status: ExtendedParticipationStatus
  recordedAt: string
  recordedBy: string
  recordedByName: string
  revisions: ParticipationRevision[]
}

export type LedgerPointTransaction = {
  id: string
  semesterId: string
  policyVersion: number | null
  activityId: string | null
  participationId: string | null
  category: string
  memberId: string | null
  familyIdAtTime: string | null
  amount: number
  source: PointTransactionSource
  reversesTransactionId: string | null
  reason: string
  recordedAt: string
  recordedBy: string
  recordedByName: string
}

export type FamilyScoreSummary = {
  familyId: string
  familyName: string
  eligibleMemberCount: number
  rawPoints: number
  normalizedScore: number
  participationCount: number
  recordedOpportunityCount: number
  participationRatePercent: number
}

export type FairFamilyScoreReport =
  | {
      configured: false
      reason: string
      families: []
    }
  | {
      configured: true
      policyId: string
      policyName: string
      policyVersion: number
      comparisonMethod: Exclude<ComparisonMethod, 'unconfigured'>
      families: FamilyScoreSummary[]
    }

export const PARTICIPATION_STATUS_LABELS: Record<ExtendedParticipationStatus, string> = {
  'not-recorded': 'Not recorded',
  participated: 'Participated',
  'participated-on-time': 'Participated on time',
  'participated-late': 'Participated late',
  excused: 'Excused',
  'did-not-participate': 'Did not participate',
}

export const ACTIVITY_CATEGORY_LABELS: Record<ActivityCategory, string> = {
  'department-program': 'Department program',
  'family-meeting': 'Family meeting',
  'service-teamwork': 'Service & teamwork',
  'good-deeds': 'Good deeds & care',
}

export const COMPARISON_METHOD_LABELS: Record<ComparisonMethod, string> = {
  unconfigured: 'Not configured',
  'per-eligible-member-average': 'Per eligible member average',
  'participation-rate-weighted': 'Participation-rate weighted score',
}

export const DEFAULT_MEMBER_STARTING_POINTS = 50

export const EMPTY_POINTS_BY_STATUS: PointsByStatusMap = {
  'not-recorded': 0,
  participated: 0,
  'participated-on-time': 0,
  'participated-late': 0,
  excused: 0,
  'did-not-participate': 0,
}

export function computeMemberPointsBalance(params: {
  memberId: string
  transactions: LedgerPointTransaction[]
  activeSemesterId?: string | null
  startingPoints?: number
}): number {
  const base = params.startingPoints ?? DEFAULT_MEMBER_STARTING_POINTS
  const delta = params.transactions
    .filter(
      (tx) =>
        tx.memberId === params.memberId &&
        (!params.activeSemesterId || tx.semesterId === params.activeSemesterId),
    )
    .reduce((sum, tx) => sum + tx.amount, 0)
  return Math.round(base + delta)
}

export function computeFamilyAveragePoints(params: {
  familyId: string
  members: Array<{ id: string; status: 'active' | 'inactive'; familyId: string | null }>
  transactions: LedgerPointTransaction[]
  activeSemesterId?: string | null
  startingPoints?: number
}): number {
  const activeCount = params.members.filter(
    (m) => m.status === 'active' && m.familyId === params.familyId,
  ).length
  if (activeCount === 0) return 0
  const base = params.startingPoints ?? DEFAULT_MEMBER_STARTING_POINTS
  const totalBase = activeCount * base
  const txDelta = params.transactions
    .filter(
      (tx) =>
        tx.familyIdAtTime === params.familyId &&
        (!params.activeSemesterId || tx.semesterId === params.activeSemesterId),
    )
    .reduce((sum, tx) => sum + tx.amount, 0)
  return Math.round((totalBase + txDelta) / activeCount)
}

export function isPolicyConfigured(policy: CompetitionPolicy | null | undefined): policy is CompetitionPolicy & {
  status: 'approved'
  comparisonMethod: Exclude<ComparisonMethod, 'unconfigured'>
} {
  if (!policy) return false
  return policy.status === 'approved' && policy.comparisonMethod !== 'unconfigured'
}

export function isPositiveParticipation(status: ExtendedParticipationStatus): boolean {
  return (
    status === 'participated' ||
    status === 'participated-on-time' ||
    status === 'participated-late'
  )
}

export function getPointsForParticipationStatus(
  policy: CompetitionPolicy | null | undefined,
  status: ExtendedParticipationStatus,
): number {
  if (!isPolicyConfigured(policy)) return 0
  return policy.pointsByStatus[status] ?? 0
}

export function calculateFairFamilyScores(params: {
  policy: CompetitionPolicy | null | undefined
  semesterId: string
  families: Array<{ id: string; name: string; status: 'active' | 'archived' }>
  members: Array<{ id: string; status: 'active' | 'inactive'; familyId: string | null }>
  participationRecords: ParticipationEntry[]
  transactions: LedgerPointTransaction[]
}): FairFamilyScoreReport {
  const { policy, semesterId, families, members, participationRecords, transactions } = params

  if (!isPolicyConfigured(policy)) {
    return {
      configured: false,
      reason:
        'Competition scoring is not configured yet. Department leaders must draft and approve a scoring policy before family standings are calculated.',
      families: [],
    }
  }

  const activeFamilies = families.filter((family) => family.status === 'active')
  const semesterTransactions = transactions.filter((tx) => tx.semesterId === semesterId)
  const semesterParticipations = participationRecords.filter((rec) => rec.semesterId === semesterId)

  const summaries: FamilyScoreSummary[] = activeFamilies.map((family) => {
    const eligibleMemberCount = members.filter(
      (member) => member.status === 'active' && member.familyId === family.id,
    ).length

    // Strictly attribute historical transactions via explicit familyIdAtTime
    // and include the per-member starting constant (e.g. 50 pts per active member)
    const basePoints = eligibleMemberCount * policy.startingPoints
    const transactionPoints = semesterTransactions
      .filter((tx) => tx.familyIdAtTime === family.id)
      .reduce((sum, tx) => sum + tx.amount, 0)
    const rawPoints = basePoints + transactionPoints

    const familyParticipations = semesterParticipations.filter(
      (rec) => rec.familyIdAtTime === family.id && rec.status !== 'not-recorded',
    )
    const participationCount = familyParticipations.filter((rec) =>
      isPositiveParticipation(rec.status),
    ).length
    const recordedOpportunityCount = familyParticipations.filter(
      (rec) => rec.status !== 'excused',
    ).length

    const participationRate =
      recordedOpportunityCount > 0 ? participationCount / recordedOpportunityCount : 0
    const participationRatePercent = Math.round(participationRate * 1000) / 10

    let normalizedScore = 0
    if (policy.comparisonMethod === 'per-eligible-member-average') {
      normalizedScore =
        eligibleMemberCount > 0
          ? Math.round((rawPoints / eligibleMemberCount) * 100) / 100
          : 0
    } else if (policy.comparisonMethod === 'participation-rate-weighted') {
      const perMember = eligibleMemberCount > 0 ? rawPoints / eligibleMemberCount : 0
      normalizedScore = Math.round((perMember * 0.7 + participationRate * 100 * 0.3) * 100) / 100
    }

    return {
      familyId: family.id,
      familyName: family.name,
      eligibleMemberCount,
      rawPoints,
      normalizedScore,
      participationCount,
      recordedOpportunityCount,
      participationRatePercent,
    }
  })

  summaries.sort((left, right) => {
    if (right.normalizedScore !== left.normalizedScore) {
      return right.normalizedScore - left.normalizedScore
    }
    if (right.participationRatePercent !== left.participationRatePercent) {
      return right.participationRatePercent - left.participationRatePercent
    }
    return left.familyName.localeCompare(right.familyName)
  })

  return {
    configured: true,
    policyId: policy.id,
    policyName: policy.name,
    policyVersion: policy.version,
    comparisonMethod: policy.comparisonMethod,
    families: summaries,
  }
}

export function createReversalTransaction(params: {
  id: string
  original: LedgerPointTransaction
  reason: string
  recordedAt: string
  recordedBy: string
  recordedByName: string
}): LedgerPointTransaction {
  const trimmedReason = params.reason.trim()
  if (!trimmedReason) {
    throw new Error('A clear reason is required to record a reversal transaction.')
  }
  if (params.original.source === 'reversal') {
    throw new Error('A reversal entry cannot itself be reversed directly; record a new adjustment instead.')
  }

  return {
    id: params.id,
    semesterId: params.original.semesterId,
    policyVersion: params.original.policyVersion,
    activityId: params.original.activityId,
    participationId: params.original.participationId,
    category: params.original.category,
    memberId: params.original.memberId,
    familyIdAtTime: params.original.familyIdAtTime,
    amount: -params.original.amount,
    source: 'reversal',
    reversesTransactionId: params.original.id,
    reason: trimmedReason,
    recordedAt: params.recordedAt,
    recordedBy: params.recordedBy,
    recordedByName: params.recordedByName,
  }
}

export function validateActivityInput(input: {
  name: string
  description?: string
  category: ActivityCategory
  date: string
  time?: string
  familyId: string | null
  activeFamilyIds?: Set<string>
}): string | null {
  if (!input.name.trim()) {
    return 'Enter a task or activity name.'
  }
  if (input.name.trim().length > 160) {
    return 'Task name must be 160 characters or fewer.'
  }
  if (input.description && input.description.trim().length > 1000) {
    return 'Task details must be 1000 characters or fewer.'
  }
  if (!isValidCalendarDate(input.date)) {
    return 'Enter a valid calendar date (YYYY-MM-DD).'
  }
  if (input.time && !isValidTimeOfDay(input.time)) {
    return 'Enter a valid 24-hour time (HH:MM).'
  }
  if (input.category === 'family-meeting' && !input.familyId) {
    return 'Select the family for this family meeting.'
  }
  if (input.familyId && input.activeFamilyIds && !input.activeFamilyIds.has(input.familyId)) {
    return 'Tasks can only be assigned to active families.'
  }
  return null
}

export function canArchiveFamily(params: {
  familyId: string
  members: Array<{ status: 'active' | 'inactive'; familyId: string | null }>
  parentAssignments: Array<{ familyId: string; status: 'current' | 'ended' }>
}): { allowed: true } | { allowed: false; reason: string } {
  const activeMembersCount = params.members.filter(
    (member) => member.status === 'active' && member.familyId === params.familyId,
  ).length
  const currentParentsCount = params.parentAssignments.filter(
    (assignment) => assignment.familyId === params.familyId && assignment.status === 'current',
  ).length

  if (activeMembersCount > 0 && currentParentsCount > 0) {
    return {
      allowed: false,
      reason: `Cannot archive this family while ${activeMembersCount} active member(s) and ${currentParentsCount} current parent assignment(s) remain.`,
    }
  }
  if (activeMembersCount > 0) {
    return {
      allowed: false,
      reason: `Cannot archive this family while ${activeMembersCount} active member(s) remain assigned.`,
    }
  }
  if (currentParentsCount > 0) {
    return {
      allowed: false,
      reason: `Cannot archive this family while ${currentParentsCount} current parent responsibility assignment(s) remain active.`,
    }
  }
  return { allowed: true }
}

export type RoleContext = {
  authenticated: boolean
  emailVerified: boolean
  status: 'none' | 'pending' | 'active' | 'suspended' | 'revoked'
  isLeader: boolean
  memberId: string | null
  memberFamilyId: string | null
  parentFamilyIds: string[]
}

export type PermissionAction =
  | { type: 'read-member-private'; memberId: string }
  | { type: 'read-member'; memberId: string; targetStatus: 'active' | 'inactive'; targetFamilyId: string | null }
  | { type: 'read-family'; familyId: string }
  | { type: 'write-member' }
  | { type: 'write-family' }
  | { type: 'read-participation'; memberId: string }
  | { type: 'read-point-transaction'; memberId: string | null }
  | { type: 'modify-audit-log' }
  | { type: 'delete-point-transaction' }

/**
 * Pure mirror of Firestore security rules for deterministic offline unit verification.
 */
export function evaluatePermissionMatrix(actor: RoleContext, action: PermissionAction): boolean {
  if (!actor.authenticated || !actor.emailVerified || actor.status !== 'active') {
    return false
  }

  switch (action.type) {
    case 'modify-audit-log':
    case 'delete-point-transaction':
      return false
    case 'read-member-private':
    case 'write-member':
    case 'write-family':
      return actor.isLeader
    case 'read-family': {
      if (actor.isLeader) return true
      return (
        actor.memberFamilyId === action.familyId ||
        actor.parentFamilyIds.includes(action.familyId)
      )
    }
    case 'read-member': {
      if (actor.isLeader) return true
      if (actor.memberId && actor.memberId === action.memberId) return true
      if (action.targetStatus !== 'active' || !action.targetFamilyId) return false
      return (
        actor.memberFamilyId === action.targetFamilyId ||
        actor.parentFamilyIds.includes(action.targetFamilyId)
      )
    }
    case 'read-participation':
      if (actor.isLeader) return true
      return Boolean(actor.memberId && actor.memberId === action.memberId)
    case 'read-point-transaction':
      if (actor.isLeader) return true
      return Boolean(actor.memberId && action.memberId === actor.memberId)
  }
}
