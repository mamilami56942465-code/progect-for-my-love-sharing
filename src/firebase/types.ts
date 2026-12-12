import type {
  ActivityRecord,
  CompetitionPolicy,
  LedgerPointTransaction,
  ParticipationEntry,
} from '../data/competitionPolicy'

export type UserAccountStatus = 'pending' | 'active' | 'suspended' | 'revoked'

export type UserProfileDoc = {
  uid: string
  email: string
  displayName: string
  status: UserAccountStatus
  isLeader: boolean
  memberId: string | null
  memberFamilyId: string | null
  parentFamilyIds: string[]
  claimedInvitationId: string | null
  createdAt: string
  updatedAt: string
}

export type MemberDoc = {
  id: string
  fullName: string
  status: 'active' | 'inactive'
  familyId: string | null
  memberCode?: string | null
  photoDataUrl?: string | null
  version: number
  createdAt: string
  updatedAt: string
  updatedBy: string
}

export type MemberCodePortalDoc = import('../data/memberCodeModel').MemberCodePortalSnapshot

export type MemberPrivateDoc = {
  memberId: string
  phoneNumber: string
  updatedAt: string
  updatedBy: string
}

export type FamilyDoc = {
  id: string
  name: string
  status: 'active' | 'archived'
  version: number
  createdAt: string
  updatedAt: string
  updatedBy: string
}

export type ParentAssignmentDoc = {
  id: string
  familyId: string
  memberId: string | null
  parentUserId: string | null
  parentName: string
  role: 'mother' | 'father'
  status: 'current' | 'ended'
  assignedAt: string
  assignedBy: string
  endedAt: string | null
  endedBy: string | null
}

export type MemberAssignmentHistoryDoc = {
  id: string
  memberId: string
  previousFamilyId: string | null
  newFamilyId: string | null
  previousFamilyName: string | null
  newFamilyName: string | null
  changedAt: string
  changedBy: string
  changedByName: string
}

export type ParentAssignmentHistoryDoc = {
  id: string
  assignmentId: string
  familyId: string
  familyName: string
  memberId: string | null
  parentName: string
  action: 'assigned' | 'ended'
  role: 'mother' | 'father'
  changedAt: string
  changedBy: string
  changedByName: string
}

export type SemesterDoc = {
  id: string
  name: string
  startDate: string
  endDate: string | null
  status: 'active' | 'closed'
  policyId: string | null
  policyVersion: number | null
  policySnapshot: Record<string, unknown> | null
  startedAt: string
  closedAt: string | null
  finalFamilySnapshots: Record<string, unknown> | null
  recognitionRecords: Array<{ familyId: string; familyName: string; note: string }>
  createdBy: string
}

export type AccountInvitationDoc = {
  id: string
  targetEmail: string
  role: 'leader' | 'member'
  memberId: string | null
  memberFamilyId: string | null
  parentFamilyIds: string[]
  status: 'pending' | 'claimed' | 'revoked'
  expiresAt: string
  createdAt: string
  createdBy: string
  claimedByUid: string | null
  claimedAt: string | null
}

export type AuditLogDoc = {
  id: string
  actorUid: string
  actorEmail: string
  action: string
  targetCollection: string
  targetId: string
  summary: string
  createdAt: string
}

export type LeaderWorkspaceData = {
  members: MemberDoc[]
  memberPrivateMap: Record<string, string>
  families: FamilyDoc[]
  parentAssignments: ParentAssignmentDoc[]
  memberAssignmentHistory: MemberAssignmentHistoryDoc[]
  parentAssignmentHistory: ParentAssignmentHistoryDoc[]
  competitionPolicies: CompetitionPolicy[]
  semesters: SemesterDoc[]
  activities: ActivityRecord[]
  participationRecords: ParticipationEntry[]
  pointTransactions: LedgerPointTransaction[]
  users: UserProfileDoc[]
  invitations: AccountInvitationDoc[]
  auditLogs: AuditLogDoc[]
}

export type ScopedGuidedFamily = {
  family: FamilyDoc
  activeMembers: MemberDoc[]
  currentParents: ParentAssignmentDoc[]
  activities: ActivityRecord[]
}

export type MemberPortalData = {
  ownMember: MemberDoc | null
  ownFamily: FamilyDoc | null
  familyPeers: MemberDoc[]
  familyParents: ParentAssignmentDoc[]
  guidedFamilies: ScopedGuidedFamily[]
  activities: ActivityRecord[]
  ownParticipations: ParticipationEntry[]
  ownTransactions: LedgerPointTransaction[]
  ownAssignmentHistory: MemberAssignmentHistoryDoc[]
  activeSemester: SemesterDoc | null
  approvedPolicy: CompetitionPolicy | null
}
