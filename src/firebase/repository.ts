import {
  collection,
  doc,
  getDoc,
  getDocs,
  getDocsFromServer,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  Timestamp,
  waitForPendingWrites,
  where,
  writeBatch,
  type DocumentData,
} from 'firebase/firestore'
import { db, FIREBASE_DATABASE_ID, FIREBASE_PROJECT_ID } from './config'
import { handleFirestoreError, OperationType } from './errorHandler'
import {
  commitBatchResilient,
  isNavigatorOffline,
  isOfflineOrUnavailableError,
} from './offlineUtils'
import type {
  AccountInvitationDoc,
  AuditLogDoc,
  FamilyDoc,
  LeaderWorkspaceData,
  MemberAssignmentHistoryDoc,
  MemberCodePortalDoc,
  MemberDoc,
  MemberPortalData,
  ParentAssignmentDoc,
  ParentAssignmentHistoryDoc,
  ScopedGuidedFamily,
  SemesterDoc,
  UserProfileDoc,
} from './types'
import {
  calculateFairFamilyScores,
  canArchiveFamily,
  createReversalTransaction,
  DEFAULT_MEMBER_STARTING_POINTS,
  getPointsForParticipationStatus,
  isPolicyConfigured,
  validateActivityInput,
  type ActivityCategory,
  type ActivityRecord,
  type ComparisonMethod,
  type CompetitionPolicy,
  type ExtendedParticipationStatus,
  type LedgerPointTransaction,
  type ParticipationEntry,
  type ParticipationRequirement,
  type PointsByStatusMap,
  type PointTransactionSource,
} from '../data/competitionPolicy'
import { sha256StringHex, type DepartmentBackupPayload } from '../data/backupCrypto'
import { isValidCalendarDate, todayAddisIsoDate } from '../data/dateUtils'
import {
  BEKI_TARGET_FAMILY_ID,
  extractNormalizedPhoneKeys,
  FENU_CANONICAL_MEMBER_ID,
  isFenuMemberName,
  planBalancedRandomAssignments,
  planBekiTransferAndUnassigned,
  planFenuLeastFamilyAssignment,
  type PlannedFamilyAssignment,
} from '../data/familyAssignmentHelper'
import {
  isLegacyFamilyName,
  isLegacyMemberName,
  isLegacyParentName,
  LOVE_SHARE_2019_GROUPS,
  LOVE_SHARE_2019_RETIRED_DUPLICATE_MAP,
} from '../data/loveShare2019Directory'
import {
  CLEV_CANONICAL_MEMBER_ID,
  isClevMemberName,
  planLiveRosterDeduplication,
  planRemoveUnassignedThree,
} from '../data/rosterDeduplication'
import {
  allocateNextMemberCode,
  computeMemberPortalSnapshot,
  hasPortalSnapshotChanged,
  isValidMemberCode,
  LOVE_SHARE_2019_CODE_MAP,
  normalizeMemberCode,
  resolveMemberCode,
} from '../data/memberCodeModel'

export type ActorInfo = {
  uid: string
  email: string
  displayName: string
}

function makeId(prefix: string): string {
  const rand =
    typeof globalThis.crypto?.randomUUID === 'function'
      ? globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 14)
      : Math.random().toString(36).slice(2, 14)
  return `${prefix}-${Date.now().toString(36)}-${rand}`.replace(/[^a-zA-Z0-9_-]/g, '')
}

function toIso(value: unknown): string {
  if (value instanceof Timestamp) return value.toDate().toISOString()
  if (typeof value === 'string') return value
  return new Date().toISOString()
}

function toNullableIso(value: unknown): string | null {
  if (value == null) return null
  if (value instanceof Timestamp) return value.toDate().toISOString()
  if (typeof value === 'string') return value
  return null
}

function normalizeUser(data: DocumentData): UserProfileDoc {
  return {
    uid: String(data.uid ?? ''),
    email: String(data.email ?? ''),
    displayName: String(data.displayName ?? ''),
    status: (data.status as UserProfileDoc['status']) ?? 'pending',
    isLeader: Boolean(data.isLeader),
    memberId: typeof data.memberId === 'string' ? data.memberId : null,
    memberFamilyId: typeof data.memberFamilyId === 'string' ? data.memberFamilyId : null,
    parentFamilyIds: Array.isArray(data.parentFamilyIds) ? data.parentFamilyIds.map(String) : [],
    claimedInvitationId: typeof data.claimedInvitationId === 'string' ? data.claimedInvitationId : null,
    createdAt: toIso(data.createdAt),
    updatedAt: toIso(data.updatedAt),
  }
}

function normalizeMember(data: DocumentData): MemberDoc {
  const id = String(data.id ?? '')
  const storedCode = typeof data.memberCode === 'string' ? data.memberCode : null
  return {
    id,
    fullName: String(data.fullName ?? ''),
    status: data.status === 'inactive' ? 'inactive' : 'active',
    familyId: typeof data.familyId === 'string' ? data.familyId : null,
    memberCode: resolveMemberCode(id, storedCode),
    photoDataUrl: typeof data.photoDataUrl === 'string' ? data.photoDataUrl : null,
    version: typeof data.version === 'number' ? data.version : 1,
    createdAt: toIso(data.createdAt),
    updatedAt: toIso(data.updatedAt),
    updatedBy: String(data.updatedBy ?? ''),
  }
}

function normalizeMemberPortal(data: DocumentData): MemberCodePortalDoc {
  return {
    code: String(data.code ?? ''),
    memberId: String(data.memberId ?? ''),
    fullName: String(data.fullName ?? ''),
    status: data.status === 'inactive' ? 'inactive' : 'active',
    photoDataUrl: typeof data.photoDataUrl === 'string' ? data.photoDataUrl : null,
    familyId: typeof data.familyId === 'string' ? data.familyId : null,
    familyName: typeof data.familyName === 'string' ? data.familyName : null,
    isFamilyParent: data.isFamilyParent === true,
    parentRole:
      data.parentRole === 'mother' || data.parentRole === 'father' ? data.parentRole : null,
    parents: Array.isArray(data.parents) ? data.parents : [],
    familyMembers: Array.isArray(data.familyMembers) ? data.familyMembers : [],
    childrenContacts:
      data.isFamilyParent === true && Array.isArray(data.childrenContacts)
        ? data.childrenContacts.map((item) => {
            const rec = (item ?? {}) as Record<string, unknown>
            return {
              memberId: String(rec.memberId ?? ''),
              fullName: String(rec.fullName ?? ''),
              memberCode: typeof rec.memberCode === 'string' ? rec.memberCode : null,
              phoneNumber: typeof rec.phoneNumber === 'string' ? rec.phoneNumber : '',
              isCoParent: rec.isCoParent === true,
              parentRole:
                rec.parentRole === 'mother' || rec.parentRole === 'father'
                  ? rec.parentRole
                  : null,
            }
          })
        : [],
    individualPoints:
      typeof data.individualPoints === 'number'
        ? data.individualPoints
        : DEFAULT_MEMBER_STARTING_POINTS,
    familyPoints: typeof data.familyPoints === 'number' ? data.familyPoints : 0,
    evaluationLabel: typeof data.evaluationLabel === 'string' ? data.evaluationLabel : 'Pending',
    attendanceRate: typeof data.attendanceRate === 'number' ? data.attendanceRate : 0,
    activities: Array.isArray(data.activities)
      ? data.activities.map((item) => {
          const rec = (item ?? {}) as Record<string, unknown>
          return {
            activityId: String(rec.activityId ?? ''),
            name: String(rec.name ?? ''),
            description: typeof rec.description === 'string' ? rec.description : '',
            category: (rec.category as ActivityCategory) ?? 'department-program',
            date: String(rec.date ?? ''),
            time: typeof rec.time === 'string' ? rec.time : '',
            participationRequirement:
              rec.participationRequirement === 'optional' ? 'optional' : 'expected',
            scopeLabel: typeof rec.scopeLabel === 'string' ? rec.scopeLabel : 'All members',
            status: (rec.status as ExtendedParticipationStatus) ?? 'not-recorded',
            points: typeof rec.points === 'number' ? rec.points : 0,
          }
        })
      : [],
    updatedAt: toIso(data.updatedAt),
  }
}

function normalizeFamily(data: DocumentData): FamilyDoc {
  return {
    id: String(data.id ?? ''),
    name: String(data.name ?? ''),
    status: data.status === 'archived' ? 'archived' : 'active',
    version: typeof data.version === 'number' ? data.version : 1,
    createdAt: toIso(data.createdAt),
    updatedAt: toIso(data.updatedAt),
    updatedBy: String(data.updatedBy ?? ''),
  }
}

function normalizeParentAssignment(data: DocumentData): ParentAssignmentDoc {
  return {
    id: String(data.id ?? ''),
    familyId: String(data.familyId ?? ''),
    memberId: typeof data.memberId === 'string' ? data.memberId : null,
    parentUserId: typeof data.parentUserId === 'string' ? data.parentUserId : null,
    parentName: String(data.parentName ?? ''),
    role: data.role === 'mother' ? 'mother' : 'father',
    status: data.status === 'ended' ? 'ended' : 'current',
    assignedAt: toIso(data.assignedAt),
    assignedBy: String(data.assignedBy ?? ''),
    endedAt: toNullableIso(data.endedAt),
    endedBy: typeof data.endedBy === 'string' ? data.endedBy : null,
  }
}

function normalizePolicy(data: DocumentData): CompetitionPolicy {
  return {
    id: String(data.id ?? ''),
    version: typeof data.version === 'number' ? data.version : 1,
    name: String(data.name ?? ''),
    status: (data.status as CompetitionPolicy['status']) ?? 'draft',
    startingPoints:
      typeof data.startingPoints === 'number'
        ? data.startingPoints
        : DEFAULT_MEMBER_STARTING_POINTS,
    comparisonMethod: (data.comparisonMethod as ComparisonMethod) ?? 'unconfigured',
    pointsByStatus: (data.pointsByStatus as PointsByStatusMap) ?? {
      'not-recorded': 0,
      participated: 0,
      'participated-on-time': 0,
      'participated-late': 0,
      excused: 0,
      'did-not-participate': 0,
    },
    allowManualAdjustments: Boolean(data.allowManualAdjustments),
    notes: String(data.notes ?? ''),
    approvedBy: typeof data.approvedBy === 'string' ? data.approvedBy : null,
    approvedAt: toNullableIso(data.approvedAt),
    createdAt: toIso(data.createdAt),
    updatedAt: toIso(data.updatedAt),
  }
}

function normalizeSemester(data: DocumentData): SemesterDoc {
  return {
    id: String(data.id ?? ''),
    name: String(data.name ?? ''),
    startDate: String(data.startDate ?? ''),
    endDate: typeof data.endDate === 'string' ? data.endDate : null,
    status: data.status === 'closed' ? 'closed' : 'active',
    policyId: typeof data.policyId === 'string' ? data.policyId : null,
    policyVersion: typeof data.policyVersion === 'number' ? data.policyVersion : null,
    policySnapshot: (data.policySnapshot as Record<string, unknown> | null) ?? null,
    startedAt: toIso(data.startedAt),
    closedAt: toNullableIso(data.closedAt),
    finalFamilySnapshots: (data.finalFamilySnapshots as Record<string, unknown> | null) ?? null,
    recognitionRecords: Array.isArray(data.recognitionRecords) ? data.recognitionRecords : [],
    createdBy: String(data.createdBy ?? ''),
  }
}

function normalizeActivity(data: DocumentData): ActivityRecord {
  return {
    id: String(data.id ?? ''),
    name: String(data.name ?? ''),
    description: typeof data.description === 'string' ? data.description : '',
    category: (data.category as ActivityCategory) ?? 'department-program',
    date: String(data.date ?? ''),
    time: typeof data.time === 'string' ? data.time : '',
    semesterId: String(data.semesterId ?? ''),
    familyId: typeof data.familyId === 'string' ? data.familyId : null,
    participationRequirement:
      data.participationRequirement === 'optional' ? 'optional' : 'expected',
    createdAt: toIso(data.createdAt),
    createdBy: String(data.createdBy ?? ''),
  }
}

function normalizeParticipation(data: DocumentData): ParticipationEntry {
  return {
    id: String(data.id ?? ''),
    activityId: String(data.activityId ?? ''),
    semesterId: String(data.semesterId ?? ''),
    memberId: String(data.memberId ?? ''),
    memberName: String(data.memberName ?? ''),
    familyIdAtTime: typeof data.familyIdAtTime === 'string' ? data.familyIdAtTime : null,
    status: (data.status as ExtendedParticipationStatus) ?? 'not-recorded',
    recordedAt: toIso(data.recordedAt),
    recordedBy: String(data.recordedBy ?? ''),
    recordedByName: String(data.recordedByName ?? ''),
    revisions: Array.isArray(data.revisions) ? data.revisions : [],
  }
}

function normalizePointTx(data: DocumentData): LedgerPointTransaction {
  return {
    id: String(data.id ?? ''),
    semesterId: String(data.semesterId ?? ''),
    policyVersion: typeof data.policyVersion === 'number' ? data.policyVersion : null,
    activityId: typeof data.activityId === 'string' ? data.activityId : null,
    participationId: typeof data.participationId === 'string' ? data.participationId : null,
    category: String(data.category ?? 'general'),
    memberId: typeof data.memberId === 'string' ? data.memberId : null,
    familyIdAtTime: typeof data.familyIdAtTime === 'string' ? data.familyIdAtTime : null,
    amount: typeof data.amount === 'number' ? data.amount : 0,
    source: (data.source as PointTransactionSource) ?? 'leader-adjustment',
    reversesTransactionId:
      typeof data.reversesTransactionId === 'string' ? data.reversesTransactionId : null,
    reason: String(data.reason ?? ''),
    recordedAt: toIso(data.recordedAt),
    recordedBy: String(data.recordedBy ?? ''),
    recordedByName: String(data.recordedByName ?? ''),
  }
}

function normalizeInvitation(data: DocumentData): AccountInvitationDoc {
  return {
    id: String(data.id ?? ''),
    targetEmail: String(data.targetEmail ?? ''),
    role: data.role === 'leader' ? 'leader' : 'member',
    memberId: typeof data.memberId === 'string' ? data.memberId : null,
    memberFamilyId: typeof data.memberFamilyId === 'string' ? data.memberFamilyId : null,
    parentFamilyIds: Array.isArray(data.parentFamilyIds) ? data.parentFamilyIds.map(String) : [],
    status: (data.status as AccountInvitationDoc['status']) ?? 'pending',
    expiresAt: toIso(data.expiresAt),
    createdAt: toIso(data.createdAt),
    createdBy: String(data.createdBy ?? ''),
    claimedByUid: typeof data.claimedByUid === 'string' ? data.claimedByUid : null,
    claimedAt: toNullableIso(data.claimedAt),
  }
}

function normalizeAuditLog(data: DocumentData): AuditLogDoc {
  return {
    id: String(data.id ?? ''),
    actorUid: String(data.actorUid ?? ''),
    actorEmail: String(data.actorEmail ?? ''),
    action: String(data.action ?? ''),
    targetCollection: String(data.targetCollection ?? ''),
    targetId: String(data.targetId ?? ''),
    summary: String(data.summary ?? ''),
    createdAt: toIso(data.createdAt),
  }
}

function auditLogPayload(
  actor: ActorInfo,
  action: string,
  targetCollection: string,
  targetId: string,
  summary: string,
) {
  const id = makeId('log')
  return {
    id,
    data: {
      id,
      actorUid: actor.uid,
      actorEmail: actor.email,
      action: action.slice(0, 100),
      targetCollection: targetCollection.slice(0, 80),
      targetId: targetId.slice(0, 128),
      summary: summary.slice(0, 400),
      createdAt: serverTimestamp(),
    },
  }
}

export function subscribeLeaderWorkspace(
  onData: (data: LeaderWorkspaceData) => void,
  onError: (err: unknown) => void,
): () => void {
  const state: LeaderWorkspaceData = {
    members: [],
    memberPrivateMap: {},
    families: [],
    parentAssignments: [],
    memberAssignmentHistory: [],
    parentAssignmentHistory: [],
    competitionPolicies: [],
    semesters: [],
    activities: [],
    participationRecords: [],
    pointTransactions: [],
    users: [],
    invitations: [],
    auditLogs: [],
  }

  const emit = () => onData({ ...state })

  const unsubs = [
    onSnapshot(
      collection(db, 'members'),
      (snap) => {
        state.members = snap.docs
          .map((d) => normalizeMember(d.data()))
          .sort((a, b) => a.fullName.localeCompare(b.fullName))
        emit()
      },
      (err) => onError(err),
    ),
    onSnapshot(
      collection(db, 'memberPrivate'),
      (snap) => {
        const next: Record<string, string> = {}
        for (const d of snap.docs) {
          const phone = d.data().phoneNumber
          if (typeof phone === 'string' && phone.trim()) {
            next[d.id] = phone.trim()
          }
        }
        state.memberPrivateMap = next
        emit()
      },
      (err) => onError(err),
    ),
    onSnapshot(
      collection(db, 'families'),
      (snap) => {
        state.families = snap.docs
          .map((d) => normalizeFamily(d.data()))
          .sort((a, b) => a.name.localeCompare(b.name))
        emit()
      },
      (err) => onError(err),
    ),
    onSnapshot(
      collection(db, 'familyParentAssignments'),
      (snap) => {
        state.parentAssignments = snap.docs.map((d) => normalizeParentAssignment(d.data()))
        emit()
      },
      (err) => onError(err),
    ),
    onSnapshot(
      query(collection(db, 'memberAssignmentHistory'), orderBy('changedAt', 'desc'), limit(250)),
      (snap) => {
        state.memberAssignmentHistory = snap.docs
          .map((d) => {
            const raw = d.data()
            return {
              id: String(raw.id ?? d.id),
              memberId: String(raw.memberId ?? ''),
              previousFamilyId: typeof raw.previousFamilyId === 'string' ? raw.previousFamilyId : null,
              newFamilyId: typeof raw.newFamilyId === 'string' ? raw.newFamilyId : null,
              previousFamilyName: typeof raw.previousFamilyName === 'string' ? raw.previousFamilyName : null,
              newFamilyName: typeof raw.newFamilyName === 'string' ? raw.newFamilyName : null,
              changedAt: toIso(raw.changedAt),
              changedBy: String(raw.changedBy ?? ''),
              changedByName: String(raw.changedByName ?? ''),
            } satisfies MemberAssignmentHistoryDoc
          })
          .sort((a, b) => b.changedAt.localeCompare(a.changedAt))
        emit()
      },
      (err) => onError(err),
    ),
    onSnapshot(
      query(collection(db, 'parentAssignmentHistory'), orderBy('changedAt', 'desc'), limit(200)),
      (snap) => {
        state.parentAssignmentHistory = snap.docs
          .map((d) => {
            const raw = d.data()
            return {
              id: String(raw.id ?? d.id),
              assignmentId: String(raw.assignmentId ?? ''),
              familyId: String(raw.familyId ?? ''),
              familyName: String(raw.familyName ?? ''),
              memberId: typeof raw.memberId === 'string' ? raw.memberId : null,
              parentName: String(raw.parentName ?? ''),
              action: raw.action === 'ended' ? 'ended' : 'assigned',
              role: raw.role === 'mother' ? 'mother' : 'father',
              changedAt: toIso(raw.changedAt),
              changedBy: String(raw.changedBy ?? ''),
              changedByName: String(raw.changedByName ?? ''),
            } satisfies ParentAssignmentHistoryDoc
          })
          .sort((a, b) => b.changedAt.localeCompare(a.changedAt))
        emit()
      },
      (err) => onError(err),
    ),
    onSnapshot(
      collection(db, 'competitionPolicies'),
      (snap) => {
        state.competitionPolicies = snap.docs
          .map((d) => normalizePolicy(d.data()))
          .sort((a, b) => b.version - a.version)
        emit()
      },
      (err) => onError(err),
    ),
    onSnapshot(
      collection(db, 'semesters'),
      (snap) => {
        state.semesters = snap.docs
          .map((d) => normalizeSemester(d.data()))
          .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
        emit()
      },
      (err) => onError(err),
    ),
    onSnapshot(
      collection(db, 'activities'),
      (snap) => {
        state.activities = snap.docs
          .map((d) => normalizeActivity(d.data()))
          .sort((a, b) => b.date.localeCompare(a.date))
        emit()
      },
      (err) => onError(err),
    ),
    onSnapshot(
      collection(db, 'participationRecords'),
      (snap) => {
        state.participationRecords = snap.docs.map((d) => normalizeParticipation(d.data()))
        emit()
      },
      (err) => onError(err),
    ),
    onSnapshot(
      collection(db, 'pointTransactions'),
      (snap) => {
        state.pointTransactions = snap.docs
          .map((d) => normalizePointTx(d.data()))
          .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt))
        emit()
      },
      (err) => onError(err),
    ),
    onSnapshot(
      collection(db, 'users'),
      (snap) => {
        state.users = snap.docs
          .map((d) => normalizeUser(d.data()))
          .sort((a, b) => a.email.localeCompare(b.email))
        emit()
      },
      (err) => onError(err),
    ),
    onSnapshot(
      collection(db, 'invitations'),
      (snap) => {
        state.invitations = snap.docs
          .map((d) => normalizeInvitation(d.data()))
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        emit()
      },
      (err) => onError(err),
    ),
    onSnapshot(
      query(collection(db, 'auditLogs'), orderBy('createdAt', 'desc'), limit(200)),
      (snap) => {
        state.auditLogs = snap.docs
          .map((d) => normalizeAuditLog(d.data()))
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        emit()
      },
      (err) => onError(err),
    ),
  ]

  return () => {
    for (const unsub of unsubs) unsub()
  }
}

/**
 * Strictly role-scoped loader for Ordinary Members and Family Parents.
 * NEVER queries memberPrivate or the full directory.
 */
export async function loadScopedMemberOrParentPortal(
  profile: UserProfileDoc,
): Promise<MemberPortalData> {
  try {
    let ownMember: MemberDoc | null = null
    let ownFamily: FamilyDoc | null = null
    let familyPeers: MemberDoc[] = []
    let familyParents: ParentAssignmentDoc[] = []
    let ownParticipations: ParticipationEntry[] = []
    let ownTransactions: LedgerPointTransaction[] = []
    let ownAssignmentHistory: MemberAssignmentHistoryDoc[] = []

    if (profile.memberId) {
      const memberSnap = await getDoc(doc(db, 'members', profile.memberId))
      if (memberSnap.exists()) {
        ownMember = normalizeMember(memberSnap.data())
      }

      const [partSnap, txSnap, histSnap] = await Promise.all([
        getDocs(query(collection(db, 'participationRecords'), where('memberId', '==', profile.memberId))),
        getDocs(query(collection(db, 'pointTransactions'), where('memberId', '==', profile.memberId))),
        getDocs(query(collection(db, 'memberAssignmentHistory'), where('memberId', '==', profile.memberId))),
      ])

      ownParticipations = partSnap.docs
        .map((d) => normalizeParticipation(d.data()))
        .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt))
      ownTransactions = txSnap.docs
        .map((d) => normalizePointTx(d.data()))
        .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt))
      ownAssignmentHistory = histSnap.docs
        .map((d) => {
          const raw = d.data()
          return {
            id: String(raw.id ?? d.id),
            memberId: String(raw.memberId ?? ''),
            previousFamilyId: typeof raw.previousFamilyId === 'string' ? raw.previousFamilyId : null,
            newFamilyId: typeof raw.newFamilyId === 'string' ? raw.newFamilyId : null,
            previousFamilyName: typeof raw.previousFamilyName === 'string' ? raw.previousFamilyName : null,
            newFamilyName: typeof raw.newFamilyName === 'string' ? raw.newFamilyName : null,
            changedAt: toIso(raw.changedAt),
            changedBy: String(raw.changedBy ?? ''),
            changedByName: String(raw.changedByName ?? ''),
          } satisfies MemberAssignmentHistoryDoc
        })
        .sort((a, b) => b.changedAt.localeCompare(a.changedAt))
    }

    if (profile.memberFamilyId) {
      const famSnap = await getDoc(doc(db, 'families', profile.memberFamilyId))
      if (famSnap.exists()) {
        ownFamily = normalizeFamily(famSnap.data())
      }
      const [peersSnap, parentsSnap] = await Promise.all([
        getDocs(
          query(
            collection(db, 'members'),
            where('status', '==', 'active'),
            where('familyId', '==', profile.memberFamilyId),
          ),
        ),
        getDocs(
          query(
            collection(db, 'familyParentAssignments'),
            where('familyId', '==', profile.memberFamilyId),
            where('status', '==', 'current'),
          ),
        ),
      ])
      familyPeers = peersSnap.docs
        .map((d) => normalizeMember(d.data()))
        .sort((a, b) => a.fullName.localeCompare(b.fullName))
      familyParents = parentsSnap.docs.map((d) => normalizeParentAssignment(d.data()))
    }

    // Load guided families for Family Parents (independent of own memberFamilyId!)
    const guidedFamilies: ScopedGuidedFamily[] = []
    for (const guidedFamilyId of profile.parentFamilyIds) {
      const famSnap = await getDoc(doc(db, 'families', guidedFamilyId))
      if (!famSnap.exists()) continue
      const family = normalizeFamily(famSnap.data())
      const [membersSnap, parentsSnap, famActivitiesSnap] = await Promise.all([
        getDocs(
          query(
            collection(db, 'members'),
            where('status', '==', 'active'),
            where('familyId', '==', guidedFamilyId),
          ),
        ),
        getDocs(
          query(
            collection(db, 'familyParentAssignments'),
            where('familyId', '==', guidedFamilyId),
            where('status', '==', 'current'),
          ),
        ),
        getDocs(query(collection(db, 'activities'), where('familyId', '==', guidedFamilyId))),
      ])

      guidedFamilies.push({
        family,
        activeMembers: membersSnap.docs
          .map((d) => normalizeMember(d.data()))
          .sort((a, b) => a.fullName.localeCompare(b.fullName)),
        currentParents: parentsSnap.docs.map((d) => normalizeParentAssignment(d.data())),
        activities: famActivitiesSnap.docs
          .map((d) => normalizeActivity(d.data()))
          .sort((a, b) => b.date.localeCompare(a.date)),
      })
    }

    // Department-wide activities + own family activities
    const deptActSnap = await getDocs(
      query(collection(db, 'activities'), where('familyId', '==', null)),
    )
    const activityMap = new Map<string, ActivityRecord>()
    for (const d of deptActSnap.docs) {
      const act = normalizeActivity(d.data())
      activityMap.set(act.id, act)
    }
    if (profile.memberFamilyId) {
      const ownFamActSnap = await getDocs(
        query(collection(db, 'activities'), where('familyId', '==', profile.memberFamilyId)),
      )
      for (const d of ownFamActSnap.docs) {
        const act = normalizeActivity(d.data())
        activityMap.set(act.id, act)
      }
    }

    const [semestersSnap, policiesSnap] = await Promise.all([
      getDocs(collection(db, 'semesters')),
      getDocs(query(collection(db, 'competitionPolicies'), where('status', '==', 'approved'))),
    ])

    const semesters = semestersSnap.docs
      .map((d) => normalizeSemester(d.data()))
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
    const activeSemester = semesters.find((s) => s.status === 'active') ?? semesters[0] ?? null
    const approvedPolicy =
      policiesSnap.docs
        .map((d) => normalizePolicy(d.data()))
        .sort((a, b) => b.version - a.version)[0] ?? null

    return {
      ownMember,
      ownFamily,
      familyPeers,
      familyParents,
      guidedFamilies,
      activities: Array.from(activityMap.values()).sort((a, b) => b.date.localeCompare(a.date)),
      ownParticipations,
      ownTransactions,
      ownAssignmentHistory,
      activeSemester,
      approvedPolicy,
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, 'scoped-portal')
  }
}

/**
 * Live listener for Google-signed-in Members / Family Parents.
 * Re-loads their strictly role-scoped portal whenever leader-assigned activities,
 * participation records, or point transactions change.
 */
export function subscribeScopedMemberOrParentPortal(
  profile: UserProfileDoc,
  onData: (data: MemberPortalData) => void,
  onError: (err: unknown) => void,
): () => void {
  let cancelled = false
  let timer: ReturnType<typeof setTimeout> | null = null

  const triggerRefresh = () => {
    if (cancelled) return
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => {
      void loadScopedMemberOrParentPortal(profile)
        .then((data) => {
          if (!cancelled) onData(data)
        })
        .catch((err) => {
          if (!cancelled) onError(err)
        })
    }, 120)
  }

  triggerRefresh()

  const unsubs: Array<() => void> = [
    onSnapshot(
      query(collection(db, 'activities'), where('familyId', '==', null)),
      () => triggerRefresh(),
      (err) => onError(err),
    ),
  ]

  if (profile.memberFamilyId) {
    unsubs.push(
      onSnapshot(
        query(collection(db, 'activities'), where('familyId', '==', profile.memberFamilyId)),
        () => triggerRefresh(),
        (err) => onError(err),
      ),
    )
  }

  if (profile.memberId) {
    unsubs.push(
      onSnapshot(
        query(collection(db, 'participationRecords'), where('memberId', '==', profile.memberId)),
        () => triggerRefresh(),
        (err) => onError(err),
      ),
      onSnapshot(
        query(collection(db, 'pointTransactions'), where('memberId', '==', profile.memberId)),
        () => triggerRefresh(),
        (err) => onError(err),
      ),
    )
  }

  return () => {
    cancelled = true
    if (timer) clearTimeout(timer)
    for (const unsub of unsubs) unsub()
  }
}

// =============================================================================
// LEADER WRITE MUTATIONS (ATOMIC + AUDIT-LOGGED)
// =============================================================================

async function syncLinkedUsersForMember(
  batch: ReturnType<typeof writeBatch>,
  allUsers: UserProfileDoc[],
  memberId: string,
  nextMemberFamilyId: string | null,
  nextParentFamilyIds?: string[],
) {
  for (const user of allUsers) {
    if (user.memberId !== memberId) continue
    batch.update(doc(db, 'users', user.uid), {
      memberFamilyId: nextMemberFamilyId,
      parentFamilyIds: nextParentFamilyIds ?? user.parentFamilyIds,
      updatedAt: serverTimestamp(),
    })
  }
}

export async function loadMemberPortalByCode(
  rawCode: string,
): Promise<MemberCodePortalDoc | null> {
  const code = normalizeMemberCode(rawCode)
  if (!isValidMemberCode(code)) {
    throw new Error('Enter a 3-digit ID number.')
  }
  try {
    const snap = await getDoc(doc(db, 'memberPortals', code))
    if (!snap.exists()) return null
    return normalizeMemberPortal(snap.data())
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `memberPortals/${code}`)
  }
}

/**
 * Real-time listener on memberPortals/{code}.
 * Whenever the leader assigns a new task/activity, records participation,
 * or updates points, the member's screen updates automatically without reload.
 */
export function subscribeMemberPortalByCode(
  rawCode: string,
  onData: (portal: MemberCodePortalDoc | null) => void,
  onError: (err: unknown) => void,
): () => void {
  const code = normalizeMemberCode(rawCode)
  if (!isValidMemberCode(code)) {
    onError(new Error('Enter a 3-digit ID number.'))
    return () => {}
  }

  return onSnapshot(
    doc(db, 'memberPortals', code),
    (snap) => {
      if (!snap.exists()) {
        onData(null)
        return
      }
      onData(normalizeMemberPortal(snap.data()))
    },
    (err) => onError(err),
  )
}

export async function updateMemberPortalPhoto(
  rawCode: string,
  photoDataUrl: string | null,
): Promise<void> {
  const code = normalizeMemberCode(rawCode)
  if (!isValidMemberCode(code)) {
    throw new Error('Invalid member ID.')
  }
  try {
    const batch = writeBatch(db)
    batch.update(doc(db, 'memberPortals', code), {
      photoDataUrl,
      updatedAt: serverTimestamp(),
    })
    await batch.commit()
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `memberPortals/${code}`)
  }
}

export async function syncMemberPortalsFromFirestore(
  actor: ActorInfo,
  options?: {
    onlyFamilyIds?: Iterable<string | null | undefined>
    onlyMemberIds?: Iterable<string | null | undefined>
  },
): Promise<{
  codesBackfilled: number
  portalsSynced: number
}> {
  try {
    const [
      membersSnap,
      memberPrivateSnap,
      familiesSnap,
      parentsSnap,
      activitiesSnap,
      participationSnap,
      pointTxSnap,
      semestersSnap,
      policiesSnap,
      existingPortalsSnap,
    ] = await Promise.all([
      getDocs(collection(db, 'members')),
      getDocs(collection(db, 'memberPrivate')),
      getDocs(collection(db, 'families')),
      getDocs(collection(db, 'familyParentAssignments')),
      getDocs(collection(db, 'activities')),
      getDocs(collection(db, 'participationRecords')),
      getDocs(collection(db, 'pointTransactions')),
      getDocs(collection(db, 'semesters')),
      getDocs(collection(db, 'competitionPolicies')),
      getDocs(collection(db, 'memberPortals')),
    ])

    const memberPrivateMap: Record<string, string> = {}
    for (const privDoc of memberPrivateSnap.docs) {
      const phone = privDoc.data().phoneNumber
      if (typeof phone === 'string' && phone.trim()) {
        memberPrivateMap[privDoc.id] = phone.trim()
      }
    }

    const existingPortalsByCode = new Map<string, Record<string, unknown>>()
    const existingPhotosByCode = new Map<string, string | null>()
    for (const portalDoc of existingPortalsSnap.docs) {
      const rawData = portalDoc.data()
      existingPortalsByCode.set(portalDoc.id, rawData)
      const photo = rawData.photoDataUrl
      existingPhotosByCode.set(portalDoc.id, typeof photo === 'string' ? photo : null)
    }

    const rawMembers = membersSnap.docs.map((d) => ({
      id: d.id,
      raw: d.data(),
      normalized: normalizeMember(d.data()),
    }))
    const families = familiesSnap.docs.map((d) => normalizeFamily(d.data()))
    const parents = parentsSnap.docs.map((d) => normalizeParentAssignment(d.data()))
    const activities = activitiesSnap.docs.map((d) => normalizeActivity(d.data()))
    const participationRecords = participationSnap.docs.map((d) => normalizeParticipation(d.data()))
    const pointTransactions = pointTxSnap.docs.map((d) => normalizePointTx(d.data()))
    const semesters = semestersSnap.docs
      .map((d) => normalizeSemester(d.data()))
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
    const policies = policiesSnap.docs
      .map((d) => normalizePolicy(d.data()))
      .sort((a, b) => b.version - a.version)

    const activeSemester = semesters.find((s) => s.status === 'active') ?? semesters[0] ?? null
    const approvedPolicy = policies.find((p) => isPolicyConfigured(p)) ?? null

    const usedCodes = new Set<string>()
    for (const item of rawMembers) {
      const code = item.normalized.memberCode
      if (isValidMemberCode(code)) usedCodes.add(code)
    }

    const familyScope = options?.onlyFamilyIds
      ? new Set(
          Array.from(options.onlyFamilyIds).filter((id): id is string => typeof id === 'string' && id.length > 0),
        )
      : null
    const memberScope = options?.onlyMemberIds
      ? new Set(
          Array.from(options.onlyMemberIds).filter((id): id is string => typeof id === 'string' && id.length > 0),
        )
      : null
    const hasScope = Boolean((familyScope && familyScope.size > 0) || (memberScope && memberScope.size > 0))

    const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = []
    let codesBackfilled = 0
    let portalsSynced = 0
    const allNormalizedMembers = rawMembers.map((r) => r.normalized)

    for (const item of rawMembers) {
      const member = item.normalized
      let code = member.memberCode ?? null
      const storedOnDoc = typeof item.raw.memberCode === 'string' ? item.raw.memberCode : null

      if (!isValidMemberCode(code)) {
        code = allocateNextMemberCode(usedCodes)
        usedCodes.add(code)
      }

      if (storedOnDoc !== code) {
        codesBackfilled += 1
        const nextVersion = (typeof item.raw.version === 'number' ? item.raw.version : 1) + 1
        const assignedCode = code
        ops.push((b) =>
          b.update(doc(db, 'members', member.id), {
            memberCode: assignedCode,
            version: nextVersion,
            updatedAt: serverTimestamp(),
            updatedBy: actor.uid,
          }),
        )
      }

      if (hasScope) {
        const inMemberScope = memberScope?.has(member.id) ?? false
        const inFamilyScope = Boolean(member.familyId && familyScope?.has(member.familyId))
        const portalMissing = !existingPortalsByCode.has(code)
        if (!inMemberScope && !inFamilyScope && !portalMissing && storedOnDoc === code) {
          continue
        }
      }

      const snapshot = computeMemberPortalSnapshot({
        member,
        code,
        existingPhotoDataUrl: existingPhotosByCode.get(code) ?? member.photoDataUrl ?? null,
        families,
        members: allNormalizedMembers,
        parentAssignments: parents,
        memberPrivateMap,
        activities,
        participationRecords,
        pointTransactions,
        activeSemesterId: activeSemester?.id ?? null,
        approvedPolicy,
      })

      if (!hasPortalSnapshotChanged(existingPortalsByCode.get(code), snapshot)) {
        continue
      }

      portalsSynced += 1
      const targetCode = code
      ops.push((b) =>
        b.set(doc(db, 'memberPortals', targetCode), {
          code: snapshot.code,
          memberId: snapshot.memberId,
          fullName: snapshot.fullName,
          status: snapshot.status,
          photoDataUrl: snapshot.photoDataUrl,
          familyId: snapshot.familyId,
          familyName: snapshot.familyName,
          isFamilyParent: snapshot.isFamilyParent === true,
          parentRole: snapshot.parentRole ?? null,
          parents: snapshot.parents,
          familyMembers: snapshot.familyMembers,
          childrenContacts: snapshot.isFamilyParent === true ? (snapshot.childrenContacts ?? []) : [],
          individualPoints: snapshot.individualPoints,
          familyPoints: snapshot.familyPoints,
          evaluationLabel: snapshot.evaluationLabel,
          attendanceRate: snapshot.attendanceRate,
          activities: snapshot.activities,
          updatedAt: serverTimestamp(),
        }),
      )
    }

    if (ops.length > 0) {
      await commitOperationsInChunks(ops)
    }
    return { codesBackfilled, portalsSynced }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'memberPortals')
  }
}

export async function addMemberRecord(
  actor: ActorInfo,
  input: {
    fullName: string
    phoneNumber: string
    familyId?: string | null
    familyName?: string | null
  },
  existingCodes: string[] = [],
): Promise<{ memberId: string; memberCode: string; familyId: string | null; queuedOffline?: boolean }> {
  const fullName = input.fullName.trim().slice(0, 160)
  if (!fullName) throw new Error('Enter the member full name.')

  const memberId = makeId('mem')
  const phoneNumber = input.phoneNumber.trim().slice(0, 40)
  const targetFamilyId =
    typeof input.familyId === 'string' && input.familyId.trim().length > 0
      ? input.familyId.trim()
      : null
  const targetFamilyName =
    targetFamilyId && typeof input.familyName === 'string' && input.familyName.trim().length > 0
      ? input.familyName.trim().slice(0, 160)
      : null

  try {
    // Verify the candidate 3-digit ID is not already claimed in Firestore (prevents 2-leader race collisions).
    // If the client is temporarily offline/reconnecting, fall back safely to local code allocation so writes
    // queue cleanly in persistentLocalCache instead of crashing on an uncached getDoc().
    const triedCodes = new Set<string>([
      ...Object.values(LOVE_SHARE_2019_CODE_MAP),
      ...Object.values(LOVE_SHARE_2019_RETIRED_DUPLICATE_MAP).map((r) => r.retiredCode),
      ...existingCodes.filter((c) => isValidMemberCode(c)),
    ])
    let memberCode = allocateNextMemberCode(triedCodes)
    let clientOfflineDuringProbe = isNavigatorOffline()

    if (!clientOfflineDuringProbe) {
      for (let attempt = 0; attempt < 25; attempt += 1) {
        try {
          const existingPortalSnap = await getDoc(doc(db, 'memberPortals', memberCode))
          if (!existingPortalSnap.exists()) break
          triedCodes.add(memberCode)
          memberCode = allocateNextMemberCode(triedCodes)
        } catch (probeErr) {
          if (isOfflineOrUnavailableError(probeErr)) {
            clientOfflineDuringProbe = true
            break
          }
          throw probeErr
        }
      }
    }

    const batch = writeBatch(db)
    batch.set(doc(db, 'members', memberId), {
      id: memberId,
      fullName,
      status: 'active',
      familyId: targetFamilyId,
      memberCode,
      photoDataUrl: null,
      version: 1,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      updatedBy: actor.uid,
    })

    batch.set(doc(db, 'memberPortals', memberCode), {
      code: memberCode,
      memberId,
      fullName,
      status: 'active',
      photoDataUrl: null,
      familyId: targetFamilyId,
      familyName: targetFamilyName,
      isFamilyParent: false,
      parentRole: null,
      parents: [],
      familyMembers: [],
      childrenContacts: [],
      individualPoints: DEFAULT_MEMBER_STARTING_POINTS,
      familyPoints: 0,
      evaluationLabel: 'Pending',
      attendanceRate: 0,
      activities: [],
      updatedAt: serverTimestamp(),
    })

    if (targetFamilyId) {
      const histId = makeId('mah')
      batch.set(doc(db, 'memberAssignmentHistory', histId), {
        id: histId,
        memberId,
        previousFamilyId: null,
        newFamilyId: targetFamilyId,
        previousFamilyName: null,
        newFamilyName: targetFamilyName,
        changedAt: serverTimestamp(),
        changedBy: actor.uid,
        changedByName: actor.displayName,
      })
    }

    if (phoneNumber) {
      batch.set(doc(db, 'memberPrivate', memberId), {
        memberId,
        phoneNumber,
        updatedAt: serverTimestamp(),
        updatedBy: actor.uid,
      })
    }

    const log = auditLogPayload(
      actor,
      'member.created',
      'members',
      memberId,
      targetFamilyName
        ? `Added active member ${fullName} (#${memberCode}) in ${targetFamilyName}.`
        : `Added active member ${fullName} (#${memberCode}).`,
    )
    batch.set(doc(db, 'auditLogs', log.id), log.data)
    const { queuedOffline } = await commitBatchResilient(() => batch.commit(), {
      isOfflineHint: clientOfflineDuringProbe,
      onBackgroundError: (bgErr) => {
        try {
          handleFirestoreError(bgErr, OperationType.CREATE, `members/${memberId}`)
        } catch {
          // Already logged via handleFirestoreError for deferred offline sync failure
        }
      },
    })
    return { memberId, memberCode, familyId: targetFamilyId, queuedOffline }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `members/${memberId}`)
  }
}

export async function updateMemberRecord(
  actor: ActorInfo,
  workspace: LeaderWorkspaceData,
  input: {
    memberId: string
    fullName: string
    phoneNumber: string
    status: 'active' | 'inactive'
    familyId?: string | null
  },
): Promise<void> {
  const existing = workspace.members.find((m) => m.id === input.memberId)
  if (!existing) throw new Error('Member record not found.')

  const fullName = input.fullName.trim().slice(0, 160)
  if (!fullName) throw new Error('Enter the member full name.')
  const phoneNumber = input.phoneNumber.trim().slice(0, 40)

  const isInactivating = existing.status === 'active' && input.status === 'inactive'
  let nextFamilyId: string | null = existing.familyId
  if (input.status === 'inactive') {
    nextFamilyId = null
  } else if (input.familyId !== undefined) {
    const requestedFamilyId =
      typeof input.familyId === 'string' && input.familyId.trim().length > 0
        ? input.familyId.trim()
        : null
    if (requestedFamilyId) {
      const targetFamily = workspace.families.find(
        (f) => f.id === requestedFamilyId && f.status === 'active',
      )
      if (!targetFamily) throw new Error('Target family must be active.')
    }
    nextFamilyId = requestedFamilyId
  }

  const familyChanged = !isInactivating && nextFamilyId !== existing.familyId

  try {
    const batch = writeBatch(db)
    batch.update(doc(db, 'members', existing.id), {
      fullName,
      status: input.status,
      familyId: nextFamilyId,
      version: existing.version + 1,
      updatedAt: serverTimestamp(),
      updatedBy: actor.uid,
    })

    if (phoneNumber) {
      batch.set(doc(db, 'memberPrivate', existing.id), {
        memberId: existing.id,
        phoneNumber,
        updatedAt: serverTimestamp(),
        updatedBy: actor.uid,
      })
    } else if (workspace.memberPrivateMap[existing.id]) {
      batch.delete(doc(db, 'memberPrivate', existing.id))
    }

    if (isInactivating) {
      if (existing.familyId) {
        const prevFam = workspace.families.find((f) => f.id === existing.familyId)
        const histId = makeId('mah')
        batch.set(doc(db, 'memberAssignmentHistory', histId), {
          id: histId,
          memberId: existing.id,
          previousFamilyId: existing.familyId,
          newFamilyId: null,
          previousFamilyName: prevFam?.name ?? null,
          newFamilyName: null,
          changedAt: serverTimestamp(),
          changedBy: actor.uid,
          changedByName: actor.displayName,
        })
      }

      // End all current parent assignments for this inactivated member
      const currentParentRoles = workspace.parentAssignments.filter(
        (p) => p.memberId === existing.id && p.status === 'current',
      )
      for (const assignment of currentParentRoles) {
        const fam = workspace.families.find((f) => f.id === assignment.familyId)
        batch.update(doc(db, 'familyParentAssignments', assignment.id), {
          status: 'ended',
          endedAt: serverTimestamp(),
          endedBy: actor.uid,
        })
        const phId = makeId('pah')
        batch.set(doc(db, 'parentAssignmentHistory', phId), {
          id: phId,
          assignmentId: assignment.id,
          familyId: assignment.familyId,
          familyName: fam?.name ?? assignment.familyId,
          memberId: existing.id,
          parentName: fullName,
          action: 'ended',
          role: assignment.role,
          changedAt: serverTimestamp(),
          changedBy: actor.uid,
          changedByName: actor.displayName,
        })
      }

      await syncLinkedUsersForMember(batch, workspace.users, existing.id, null, [])
    } else {
      if (familyChanged) {
        const prevFam = existing.familyId
          ? workspace.families.find((f) => f.id === existing.familyId)
          : null
        const nextFam = nextFamilyId
          ? workspace.families.find((f) => f.id === nextFamilyId)
          : null
        const histId = makeId('mah')
        batch.set(doc(db, 'memberAssignmentHistory', histId), {
          id: histId,
          memberId: existing.id,
          previousFamilyId: existing.familyId,
          newFamilyId: nextFamilyId,
          previousFamilyName: prevFam?.name ?? null,
          newFamilyName: nextFam?.name ?? null,
          changedAt: serverTimestamp(),
          changedBy: actor.uid,
          changedByName: actor.displayName,
        })
        await syncLinkedUsersForMember(batch, workspace.users, existing.id, nextFamilyId)
      }

      if (fullName !== existing.fullName) {
        // Keep active parent assignments synced with the renamed member name
        const currentParentRoles = workspace.parentAssignments.filter(
          (p) => p.memberId === existing.id && p.status === 'current',
        )
        for (const assignment of currentParentRoles) {
          batch.update(doc(db, 'familyParentAssignments', assignment.id), {
            parentName: fullName,
          })
        }
      }
    }

    const log = auditLogPayload(
      actor,
      isInactivating ? 'member.inactivated' : 'member.updated',
      'members',
      existing.id,
      isInactivating
        ? `Marked ${fullName} inactive and cleared active family/parent roles while preserving history.`
        : `Updated member record for ${fullName} (status: ${input.status}).`,
    )
    batch.set(doc(db, 'auditLogs', log.id), log.data)
    await batch.commit()
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `members/${existing.id}`)
  }
}

export async function assignUnassignedMembersRandomly(
  actor: ActorInfo,
  workspace: LeaderWorkspaceData,
): Promise<PlannedFamilyAssignment[]> {
  const plan = planBalancedRandomAssignments({
    families: workspace.families,
    members: workspace.members,
  })
  if (plan.length === 0) return []

  const memberById = new Map(workspace.members.map((m) => [m.id, m]))
  const familyNameById = new Map(workspace.families.map((f) => [f.id, f.name]))

  try {
    const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = []
    for (const item of plan) {
      const existing = memberById.get(item.memberId)
      if (!existing) continue

      const prevFamName = item.previousFamilyId
        ? familyNameById.get(item.previousFamilyId) ?? null
        : null

      ops.push((b) =>
        b.update(doc(db, 'members', existing.id), {
          familyId: item.familyId,
          version: existing.version + 1,
          updatedAt: serverTimestamp(),
          updatedBy: actor.uid,
        }),
      )

      const histId = makeId('mah')
      ops.push((b) =>
        b.set(doc(db, 'memberAssignmentHistory', histId), {
          id: histId,
          memberId: existing.id,
          previousFamilyId: item.previousFamilyId,
          newFamilyId: item.familyId,
          previousFamilyName: prevFamName,
          newFamilyName: item.familyName,
          changedAt: serverTimestamp(),
          changedBy: actor.uid,
          changedByName: actor.displayName,
        }),
      )

      for (const user of workspace.users) {
        if (user.memberId !== existing.id) continue
        ops.push((b) =>
          b.update(doc(db, 'users', user.uid), {
            memberFamilyId: item.familyId,
            parentFamilyIds: user.parentFamilyIds,
            updatedAt: serverTimestamp(),
          }),
        )
      }
    }

    const summaryText = `Randomly assigned ${plan.length} unassigned member(s): ${plan
      .map((p) => `${p.memberName} → ${p.familyName}`)
      .join(', ')}.`.slice(0, 390)
    const log = auditLogPayload(
      actor,
      'member.family_auto_assigned',
      'members',
      'unassigned-batch',
      summaryText,
    )
    ops.push((b) => b.set(doc(db, 'auditLogs', log.id), log.data))

    await commitOperationsInChunks(ops)
    return plan
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'members/unassigned-batch')
  }
}

export async function createFamilyRecord(actor: ActorInfo, name: string): Promise<string> {
  const trimmed = name.trim().slice(0, 160)
  if (!trimmed) throw new Error('Enter a family name.')
  const id = makeId('fam')

  try {
    const batch = writeBatch(db)
    batch.set(doc(db, 'families', id), {
      id,
      name: trimmed,
      status: 'active',
      version: 1,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      updatedBy: actor.uid,
    })
    const log = auditLogPayload(actor, 'family.created', 'families', id, `Created family ${trimmed}.`)
    batch.set(doc(db, 'auditLogs', log.id), log.data)
    await batch.commit()
    return id
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `families/${id}`)
  }
}

export async function renameFamilyRecord(
  actor: ActorInfo,
  family: FamilyDoc,
  nextName: string,
): Promise<void> {
  const trimmed = nextName.trim().slice(0, 160)
  if (!trimmed) throw new Error('Enter a family name.')

  try {
    let hasCampusCard = false
    let clientOfflineDuringProbe = isNavigatorOffline()
    if (!clientOfflineDuringProbe) {
      try {
        const campusCardSnap = await getDoc(doc(db, 'mysteryCampusBoard', family.id))
        hasCampusCard = campusCardSnap.exists()
      } catch (probeErr) {
        if (isOfflineOrUnavailableError(probeErr)) {
          clientOfflineDuringProbe = true
        } else {
          throw probeErr
        }
      }
    }
    const batch = writeBatch(db)
    batch.update(doc(db, 'families', family.id), {
      name: trimmed,
      version: family.version + 1,
      updatedAt: serverTimestamp(),
      updatedBy: actor.uid,
    })
    if (hasCampusCard) {
      batch.update(doc(db, 'mysteryCampusBoard', family.id), {
        familyName: trimmed,
        updatedAt: serverTimestamp(),
      })
    }
    const log = auditLogPayload(
      actor,
      'family.renamed',
      'families',
      family.id,
      `Renamed family from "${family.name}" to "${trimmed}".`,
    )
    batch.set(doc(db, 'auditLogs', log.id), log.data)
    await commitBatchResilient(() => batch.commit(), {
      isOfflineHint: clientOfflineDuringProbe,
      onBackgroundError: (bgErr) => {
        try {
          handleFirestoreError(bgErr, OperationType.UPDATE, `families/${family.id}`)
        } catch {
          // Already logged via handleFirestoreError
        }
      },
    })
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `families/${family.id}`)
  }
}

export async function archiveFamilyRecord(
  actor: ActorInfo,
  workspace: LeaderWorkspaceData,
  familyId: string,
): Promise<void> {
  const family = workspace.families.find((f) => f.id === familyId)
  if (!family) throw new Error('Family not found.')

  const guard = canArchiveFamily({
    familyId,
    members: workspace.members,
    parentAssignments: workspace.parentAssignments,
  })
  if (!guard.allowed) {
    throw new Error(guard.reason)
  }

  try {
    await runTransaction(db, async (tx) => {
      const famRef = doc(db, 'families', familyId)
      const famSnap = await tx.get(famRef)
      if (!famSnap.exists()) throw new Error('Family not found.')
      const currentVersion = Number(famSnap.data().version ?? 1)
      tx.update(famRef, {
        status: 'archived',
        version: currentVersion + 1,
        updatedAt: serverTimestamp(),
        updatedBy: actor.uid,
      })
      const log = auditLogPayload(
        actor,
        'family.archived',
        'families',
        familyId,
        `Archived empty family "${family.name}".`,
      )
      tx.set(doc(db, 'auditLogs', log.id), log.data)
    })
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `families/${familyId}`)
  }
}

export async function assignMemberFamilyRecord(
  actor: ActorInfo,
  workspace: LeaderWorkspaceData,
  memberId: string,
  targetFamilyId: string | null,
): Promise<void> {
  const member = workspace.members.find((m) => m.id === memberId)
  if (!member) throw new Error('Member not found.')
  if (targetFamilyId && member.status !== 'active') {
    throw new Error('Inactive members cannot be assigned to a family.')
  }
  const targetFamily = targetFamilyId
    ? workspace.families.find((f) => f.id === targetFamilyId && f.status === 'active')
    : null
  if (targetFamilyId && !targetFamily) {
    throw new Error('Target family must be active.')
  }
  if (member.familyId === targetFamilyId) return

  const previousFamily = member.familyId
    ? workspace.families.find((f) => f.id === member.familyId)
    : null

  try {
    const batch = writeBatch(db)
    batch.update(doc(db, 'members', member.id), {
      familyId: targetFamilyId,
      version: member.version + 1,
      updatedAt: serverTimestamp(),
      updatedBy: actor.uid,
    })

    const histId = makeId('mah')
    batch.set(doc(db, 'memberAssignmentHistory', histId), {
      id: histId,
      memberId: member.id,
      previousFamilyId: member.familyId,
      newFamilyId: targetFamilyId,
      previousFamilyName: previousFamily?.name ?? null,
      newFamilyName: targetFamily?.name ?? null,
      changedAt: serverTimestamp(),
      changedBy: actor.uid,
      changedByName: actor.displayName,
    })

    await syncLinkedUsersForMember(batch, workspace.users, member.id, targetFamilyId)

    const log = auditLogPayload(
      actor,
      targetFamilyId ? 'member.family_assigned' : 'member.family_unassigned',
      'members',
      member.id,
      targetFamilyId
        ? `Assigned ${member.fullName} to ${targetFamily?.name ?? targetFamilyId}.`
        : `Unassigned ${member.fullName} from ${previousFamily?.name ?? 'previous family'}.`,
    )
    batch.set(doc(db, 'auditLogs', log.id), log.data)
    await batch.commit()
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `members/${member.id}`)
  }
}

export async function assignFamilyParentRecord(
  actor: ActorInfo,
  workspace: LeaderWorkspaceData,
  input: {
    familyId: string
    memberId: string
    role: 'mother' | 'father'
  },
): Promise<void> {
  const family = workspace.families.find((f) => f.id === input.familyId && f.status === 'active')
  if (!family) throw new Error('Select an active family.')

  const member = workspace.members.find((m) => m.id === input.memberId && m.status === 'active')
  if (!member) throw new Error('Select an active member to serve as family parent.')

  const duplicate = workspace.parentAssignments.some(
    (p) => p.familyId === family.id && p.memberId === member.id && p.status === 'current',
  )
  if (duplicate) {
    throw new Error(`${member.fullName} is already assigned as a current parent for ${family.name}.`)
  }

  const linkedUser = workspace.users.find((u) => u.memberId === member.id)
  const assignmentId = makeId('par')

  try {
    const batch = writeBatch(db)
    batch.set(doc(db, 'familyParentAssignments', assignmentId), {
      id: assignmentId,
      familyId: family.id,
      memberId: member.id,
      parentUserId: linkedUser?.uid ?? null,
      parentName: member.fullName,
      role: input.role,
      status: 'current',
      assignedAt: serverTimestamp(),
      assignedBy: actor.uid,
      endedAt: null,
      endedBy: null,
    })

    const phId = makeId('pah')
    batch.set(doc(db, 'parentAssignmentHistory', phId), {
      id: phId,
      assignmentId,
      familyId: family.id,
      familyName: family.name,
      memberId: member.id,
      parentName: member.fullName,
      action: 'assigned',
      role: input.role,
      changedAt: serverTimestamp(),
      changedBy: actor.uid,
      changedByName: actor.displayName,
    })

    if (linkedUser) {
      const nextParentIds = Array.from(new Set([...linkedUser.parentFamilyIds, family.id])).slice(0, 10)
      batch.update(doc(db, 'users', linkedUser.uid), {
        parentFamilyIds: nextParentIds,
        updatedAt: serverTimestamp(),
      })
    }

    const log = auditLogPayload(
      actor,
      'parent.assigned',
      'familyParentAssignments',
      assignmentId,
      `Assigned ${member.fullName} as ${input.role === 'mother' ? 'Mother' : 'Father'} for ${family.name}.`,
    )
    batch.set(doc(db, 'auditLogs', log.id), log.data)
    await batch.commit()
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `familyParentAssignments/${assignmentId}`)
  }
}

export async function endFamilyParentRecord(
  actor: ActorInfo,
  workspace: LeaderWorkspaceData,
  assignmentId: string,
): Promise<void> {
  const assignment = workspace.parentAssignments.find(
    (p) => p.id === assignmentId && p.status === 'current',
  )
  if (!assignment) throw new Error('Current parent assignment not found.')
  const family = workspace.families.find((f) => f.id === assignment.familyId)

  try {
    const batch = writeBatch(db)
    batch.update(doc(db, 'familyParentAssignments', assignment.id), {
      status: 'ended',
      endedAt: serverTimestamp(),
      endedBy: actor.uid,
    })

    const phId = makeId('pah')
    batch.set(doc(db, 'parentAssignmentHistory', phId), {
      id: phId,
      assignmentId: assignment.id,
      familyId: assignment.familyId,
      familyName: family?.name ?? assignment.familyId,
      memberId: assignment.memberId,
      parentName: assignment.parentName,
      action: 'ended',
      role: assignment.role,
      changedAt: serverTimestamp(),
      changedBy: actor.uid,
      changedByName: actor.displayName,
    })

    if (assignment.memberId) {
      const remainingParentFamilies = workspace.parentAssignments
        .filter(
          (p) =>
            p.memberId === assignment.memberId &&
            p.status === 'current' &&
            p.id !== assignment.id,
        )
        .map((p) => p.familyId)
      const linkedUsers = workspace.users.filter((u) => u.memberId === assignment.memberId)
      for (const user of linkedUsers) {
        batch.update(doc(db, 'users', user.uid), {
          parentFamilyIds: Array.from(new Set(remainingParentFamilies)).slice(0, 10),
          updatedAt: serverTimestamp(),
        })
      }
    }

    const log = auditLogPayload(
      actor,
      'parent.ended',
      'familyParentAssignments',
      assignment.id,
      `Ended ${assignment.role === 'mother' ? 'Mother' : 'Father'} responsibility for ${assignment.parentName} in ${family?.name ?? assignment.familyId}.`,
    )
    batch.set(doc(db, 'auditLogs', log.id), log.data)
    await batch.commit()
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `familyParentAssignments/${assignment.id}`)
  }
}

export async function saveCompetitionPolicyRecord(
  actor: ActorInfo,
  workspace: LeaderWorkspaceData,
  input: {
    name: string
    startingPoints: number
    comparisonMethod: ComparisonMethod
    pointsByStatus: PointsByStatusMap
    allowManualAdjustments: boolean
    notes: string
    approveImmediately: boolean
  },
): Promise<string> {
  const trimmedName = input.name.trim().slice(0, 160)
  if (!trimmedName) throw new Error('Enter a policy name.')
  if (input.approveImmediately && input.comparisonMethod === 'unconfigured') {
    throw new Error('Select a fair comparison method before approving this policy.')
  }

  const nextVersion =
    workspace.competitionPolicies.reduce((max, p) => Math.max(max, p.version), 0) + 1
  const id = makeId('pol')

  try {
    const batch = writeBatch(db)
    if (input.approveImmediately) {
      for (const existing of workspace.competitionPolicies) {
        if (existing.status === 'approved') {
          batch.update(doc(db, 'competitionPolicies', existing.id), {
            status: 'retired',
            updatedAt: serverTimestamp(),
          })
        }
      }
    }

    batch.set(doc(db, 'competitionPolicies', id), {
      id,
      version: nextVersion,
      name: trimmedName,
      status: input.approveImmediately ? 'approved' : 'draft',
      startingPoints: Math.max(0, Math.min(1000, Math.round(input.startingPoints))),
      comparisonMethod: input.comparisonMethod,
      pointsByStatus: input.pointsByStatus,
      allowManualAdjustments: input.allowManualAdjustments,
      notes: input.notes.trim().slice(0, 1000),
      approvedBy: input.approveImmediately ? actor.uid : null,
      approvedAt: input.approveImmediately ? serverTimestamp() : null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })

    const log = auditLogPayload(
      actor,
      input.approveImmediately ? 'policy.approved' : 'policy.draft_saved',
      'competitionPolicies',
      id,
      `${input.approveImmediately ? 'Approved' : 'Saved draft'} competition policy "${trimmedName}" (v${nextVersion}).`,
    )
    batch.set(doc(db, 'auditLogs', log.id), log.data)
    await batch.commit()
    return id
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `competitionPolicies/${id}`)
  }
}

export async function startSemesterRecord(
  actor: ActorInfo,
  workspace: LeaderWorkspaceData,
  input: { name: string; startDate: string },
): Promise<string> {
  const trimmed = input.name.trim().slice(0, 160)
  if (!trimmed) throw new Error('Enter a semester name.')
  if (!isValidCalendarDate(input.startDate)) {
    throw new Error('Enter a valid calendar start date (YYYY-MM-DD).')
  }
  if (workspace.semesters.some((s) => s.status === 'active')) {
    throw new Error('Close the current active semester before starting a new one.')
  }

  const approvedPolicy =
    workspace.competitionPolicies.find((p) => isPolicyConfigured(p)) ?? null
  const id = makeId('sem')

  try {
    const batch = writeBatch(db)
    batch.set(doc(db, 'semesters', id), {
      id,
      name: trimmed,
      startDate: input.startDate,
      endDate: null,
      status: 'active',
      policyId: approvedPolicy?.id ?? null,
      policyVersion: approvedPolicy?.version ?? null,
      policySnapshot: approvedPolicy
        ? {
            name: approvedPolicy.name,
            version: approvedPolicy.version,
            comparisonMethod: approvedPolicy.comparisonMethod,
            startingPoints: approvedPolicy.startingPoints,
            pointsByStatus: approvedPolicy.pointsByStatus,
          }
        : null,
      startedAt: serverTimestamp(),
      closedAt: null,
      finalFamilySnapshots: null,
      recognitionRecords: [],
      createdBy: actor.uid,
    })

    const log = auditLogPayload(
      actor,
      'semester.started',
      'semesters',
      id,
      `Started semester "${trimmed}" (${approvedPolicy ? `policy v${approvedPolicy.version}` : 'no competition policy configured yet'}).`,
    )
    batch.set(doc(db, 'auditLogs', log.id), log.data)
    await batch.commit()
    return id
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `semesters/${id}`)
  }
}

export async function closeSemesterRecord(
  actor: ActorInfo,
  workspace: LeaderWorkspaceData,
  semester: SemesterDoc,
  endDate: string,
): Promise<void> {
  if (!isValidCalendarDate(endDate)) {
    throw new Error('Enter a valid closing calendar date (YYYY-MM-DD).')
  }
  const policy =
    workspace.competitionPolicies.find((p) => p.id === semester.policyId) ??
    workspace.competitionPolicies.find((p) => isPolicyConfigured(p)) ??
    null

  const report = calculateFairFamilyScores({
    policy,
    semesterId: semester.id,
    families: workspace.families,
    members: workspace.members,
    participationRecords: workspace.participationRecords,
    transactions: workspace.pointTransactions,
  })

  const snapshots = report.configured
    ? Object.fromEntries(
        report.families.map((f) => [
          f.familyId,
          {
            familyName: f.familyName,
            normalizedScore: f.normalizedScore,
            rawPoints: f.rawPoints,
            eligibleMemberCount: f.eligibleMemberCount,
            participationRatePercent: f.participationRatePercent,
          },
        ]),
      )
    : null

  try {
    const batch = writeBatch(db)
    batch.update(doc(db, 'semesters', semester.id), {
      status: 'closed',
      endDate,
      closedAt: serverTimestamp(),
      finalFamilySnapshots: snapshots,
    })
    const log = auditLogPayload(
      actor,
      'semester.closed',
      'semesters',
      semester.id,
      `Closed semester "${semester.name}" and froze final records.`,
    )
    batch.set(doc(db, 'auditLogs', log.id), log.data)
    await batch.commit()
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `semesters/${semester.id}`)
  }
}

export async function createActivityRecord(
  actor: ActorInfo,
  workspace: LeaderWorkspaceData,
  input: {
    name: string
    description?: string
    category: ActivityCategory
    date: string
    time: string
    semesterId: string
    familyId: string | null
    participationRequirement: ParticipationRequirement
  },
): Promise<string> {
  const activeFamilyIds = new Set(
    workspace.families.filter((f) => f.status === 'active').map((f) => f.id),
  )
  const effectiveFamilyId =
    input.familyId && input.familyId.trim() ? input.familyId.trim() : null

  const validationError = validateActivityInput({
    name: input.name,
    description: input.description,
    category: input.category,
    date: input.date,
    time: input.time,
    familyId: effectiveFamilyId,
    activeFamilyIds,
  })
  if (validationError) throw new Error(validationError)

  const id = makeId('act')
  let semesterId = input.semesterId.trim()
  let shouldCreateSemester = false
  if (!semesterId) {
    const existingActive = workspace.semesters.find((s) => s.status === 'active')
    if (existingActive) {
      semesterId = existingActive.id
    } else {
      const hasDefaultId = workspace.semesters.some((s) => s.id === 'sem-love-share-2019')
      semesterId = hasDefaultId ? makeId('sem') : 'sem-love-share-2019'
      shouldCreateSemester = true
    }
  }

  try {
    const batch = writeBatch(db)
    if (shouldCreateSemester) {
      batch.set(doc(db, 'semesters', semesterId), {
        id: semesterId,
        name: 'Love Share 2019',
        startDate: todayAddisIsoDate(),
        endDate: null,
        status: 'active',
        policyId: null,
        policyVersion: null,
        policySnapshot: null,
        startedAt: serverTimestamp(),
        closedAt: null,
        finalFamilySnapshots: null,
        recognitionRecords: [],
        createdBy: actor.uid,
      })
    }

    batch.set(doc(db, 'activities', id), {
      id,
      name: input.name.trim().slice(0, 160),
      description: (input.description ?? '').trim().slice(0, 1000),
      category: input.category,
      date: input.date,
      time: input.time.trim().slice(0, 20),
      semesterId,
      familyId: effectiveFamilyId,
      participationRequirement: input.participationRequirement,
      createdAt: serverTimestamp(),
      createdBy: actor.uid,
    })

    const log = auditLogPayload(
      actor,
      'activity.created',
      'activities',
      id,
      `Assigned task "${input.name.trim()}" on ${input.date}.`,
    )
    batch.set(doc(db, 'auditLogs', log.id), log.data)
    await batch.commit()
    return id
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `activities/${id}`)
  }
}

export async function deleteActivityRecord(
  actor: ActorInfo,
  activity: ActivityRecord,
): Promise<void> {
  try {
    const [partSnap, txSnap] = await Promise.all([
      getDocs(query(collection(db, 'participationRecords'), where('activityId', '==', activity.id))),
      getDocs(query(collection(db, 'pointTransactions'), where('activityId', '==', activity.id))),
    ])

    const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [
      (b) => b.delete(doc(db, 'activities', activity.id)),
    ]

    for (const partDoc of partSnap.docs) {
      ops.push((b) => b.delete(doc(db, 'participationRecords', partDoc.id)))
    }

    // Preserve immutable point ledger while reversing any non-reversed points tied to this deleted activity
    const activityTxs = txSnap.docs.map((d) => normalizePointTx(d.data()))
    const alreadyReversedIds = new Set(
      activityTxs
        .map((tx) => tx.reversesTransactionId)
        .filter((id): id is string => typeof id === 'string' && id.length > 0),
    )
    for (const tx of activityTxs) {
      if (tx.source === 'reversal' || alreadyReversedIds.has(tx.id) || tx.amount === 0) continue
      const revId = makeId('txrev')
      const reversal = createReversalTransaction({
        id: revId,
        original: tx,
        reason: `Task deleted: ${activity.name} (${activity.date})`,
        recordedAt: new Date().toISOString(),
        recordedBy: actor.uid,
        recordedByName: actor.displayName,
      })
      ops.push((b) =>
        b.set(doc(db, 'pointTransactions', revId), {
          ...reversal,
          recordedAt: serverTimestamp(),
        }),
      )
    }

    const log = auditLogPayload(
      actor,
      'activity.deleted',
      'activities',
      activity.id,
      `Removed task "${activity.name}" (${activity.date}).`,
    )
    ops.push((b) => b.set(doc(db, 'auditLogs', log.id), log.data))

    await commitOperationsInChunks(ops)
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `activities/${activity.id}`)
  }
}

export async function recordMemberParticipation(
  actor: ActorInfo,
  workspace: LeaderWorkspaceData,
  input: {
    activity: ActivityRecord
    member: MemberDoc
    status: ExtendedParticipationStatus
    note?: string
  },
): Promise<void> {
  const existingFromState = workspace.participationRecords.find(
    (r) => r.activityId === input.activity.id && r.memberId === input.member.id,
  )
  const recordId =
    existingFromState?.id ??
    `part_${input.activity.id}_${input.member.id}`.replace(/[^a-zA-Z0-9_-]/g, '')

  const semester = workspace.semesters.find((s) => s.id === input.activity.semesterId)
  const approvedPolicy =
    workspace.competitionPolicies.find((p) => p.id === semester?.policyId && isPolicyConfigured(p)) ??
    workspace.competitionPolicies.find((p) => isPolicyConfigured(p)) ??
    null

  try {
    await runTransaction(db, async (tx) => {
      const partRef = doc(db, 'participationRecords', recordId)
      const liveSnap = await tx.get(partRef)
      const liveExisting = liveSnap.exists() ? normalizeParticipation(liveSnap.data()) : null
      if (liveExisting && liveExisting.status === input.status) return

      const nextRevisions = liveExisting
        ? [
            ...liveExisting.revisions.slice(-49),
            {
              previousStatus: liveExisting.status,
              newStatus: input.status,
              changedAt: new Date().toISOString(),
              changedBy: actor.uid,
              changedByName: actor.displayName,
              ...(input.note?.trim() ? { note: input.note.trim().slice(0, 200) } : {}),
            },
          ]
        : []

      const familyIdAtTime = liveExisting ? liveExisting.familyIdAtTime : input.member.familyId

      tx.set(partRef, {
        id: recordId,
        activityId: input.activity.id,
        semesterId: input.activity.semesterId,
        memberId: input.member.id,
        memberName: input.member.fullName,
        familyIdAtTime,
        status: input.status,
        recordedAt: serverTimestamp(),
        recordedBy: actor.uid,
        recordedByName: actor.displayName,
        revisions: nextRevisions,
      })

      // Only emit point transactions when an approved competition policy is configured!
      if (approvedPolicy) {
        const previousPoints = liveExisting
          ? getPointsForParticipationStatus(approvedPolicy, liveExisting.status)
          : 0
        const nextPoints = getPointsForParticipationStatus(approvedPolicy, input.status)
        const delta = nextPoints - previousPoints

        if (delta !== 0) {
          const txId = makeId('tx')
          tx.set(doc(db, 'pointTransactions', txId), {
            id: txId,
            semesterId: input.activity.semesterId,
            policyVersion: approvedPolicy.version,
            activityId: input.activity.id,
            participationId: recordId,
            category: input.activity.category,
            memberId: input.member.id,
            familyIdAtTime,
            amount: delta,
            source: 'participation',
            reversesTransactionId: null,
            reason: `${input.activity.name}: ${input.status} (policy v${approvedPolicy.version})`,
            recordedAt: serverTimestamp(),
            recordedBy: actor.uid,
            recordedByName: actor.displayName,
          })
        }
      }
    })
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `participationRecords/${recordId}`)
  }
}

/**
 * Atomically marks attendance for many members in chunked Firestore batches
 * and performs a single portal sync afterward instead of N*97 portal writes.
 */
export async function recordBulkMemberParticipation(
  actor: ActorInfo,
  workspace: LeaderWorkspaceData,
  input: {
    activity: ActivityRecord
    members: MemberDoc[]
    status: ExtendedParticipationStatus
  },
): Promise<{ updatedCount: number }> {
  if (input.members.length === 0) return { updatedCount: 0 }

  const semester = workspace.semesters.find((s) => s.id === input.activity.semesterId)
  const approvedPolicy =
    workspace.competitionPolicies.find((p) => p.id === semester?.policyId && isPolicyConfigured(p)) ??
    workspace.competitionPolicies.find((p) => isPolicyConfigured(p)) ??
    null

  try {
    const existingSnap = await getDocs(
      query(collection(db, 'participationRecords'), where('activityId', '==', input.activity.id)),
    )
    const existingByMember = new Map<string, ParticipationEntry>()
    for (const d of existingSnap.docs) {
      const normalized = normalizeParticipation(d.data())
      existingByMember.set(normalized.memberId, normalized)
    }

    const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = []
    const touchedFamilyIds = new Set<string>()
    const touchedMemberIds = new Set<string>()
    let updatedCount = 0

    for (const member of input.members) {
      const existing = existingByMember.get(member.id) ?? null
      if (existing && existing.status === input.status) continue

      updatedCount += 1
      touchedMemberIds.add(member.id)
      const familyIdAtTime = existing ? existing.familyIdAtTime : member.familyId
      if (familyIdAtTime) touchedFamilyIds.add(familyIdAtTime)
      if (member.familyId) touchedFamilyIds.add(member.familyId)

      const recordId =
        existing?.id ?? `part_${input.activity.id}_${member.id}`.replace(/[^a-zA-Z0-9_-]/g, '')
      const nextRevisions = existing
        ? [
            ...existing.revisions.slice(-49),
            {
              previousStatus: existing.status,
              newStatus: input.status,
              changedAt: new Date().toISOString(),
              changedBy: actor.uid,
              changedByName: actor.displayName,
            },
          ]
        : []

      ops.push((b) =>
        b.set(doc(db, 'participationRecords', recordId), {
          id: recordId,
          activityId: input.activity.id,
          semesterId: input.activity.semesterId,
          memberId: member.id,
          memberName: member.fullName,
          familyIdAtTime,
          status: input.status,
          recordedAt: serverTimestamp(),
          recordedBy: actor.uid,
          recordedByName: actor.displayName,
          revisions: nextRevisions,
        }),
      )

      if (approvedPolicy) {
        const previousPoints = existing
          ? getPointsForParticipationStatus(approvedPolicy, existing.status)
          : 0
        const nextPoints = getPointsForParticipationStatus(approvedPolicy, input.status)
        const delta = nextPoints - previousPoints

        if (delta !== 0) {
          const txId = makeId('tx')
          ops.push((b) =>
            b.set(doc(db, 'pointTransactions', txId), {
              id: txId,
              semesterId: input.activity.semesterId,
              policyVersion: approvedPolicy.version,
              activityId: input.activity.id,
              participationId: recordId,
              category: input.activity.category,
              memberId: member.id,
              familyIdAtTime,
              amount: delta,
              source: 'participation',
              reversesTransactionId: null,
              reason: `${input.activity.name}: ${input.status} (policy v${approvedPolicy.version})`,
              recordedAt: serverTimestamp(),
              recordedBy: actor.uid,
              recordedByName: actor.displayName,
            }),
          )
        }
      }
    }

    if (ops.length > 0) {
      await commitOperationsInChunks(ops)
      await syncMemberPortalsFromFirestore(actor, {
        onlyFamilyIds: touchedFamilyIds,
        onlyMemberIds: touchedMemberIds,
      })
    }

    return { updatedCount }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `participationRecords/${input.activity.id}`)
  }
}

export async function recordManualPointTransaction(
  actor: ActorInfo,
  input: {
    semesterId: string
    memberId: string | null
    familyIdAtTime: string | null
    category: string
    amount: number
    source: PointTransactionSource
    reason: string
  },
): Promise<string> {
  const trimmedReason = input.reason.trim().slice(0, 400)
  if (!trimmedReason) throw new Error('Enter a clear reason for this contribution entry.')
  const rounded = Math.round(input.amount)
  if (!Number.isFinite(rounded) || rounded === 0 || rounded < -1000 || rounded > 1000) {
    throw new Error('Amount must be a non-zero integer between -1000 and 1000.')
  }

  const txId = makeId('tx')
  try {
    const batch = writeBatch(db)
    batch.set(doc(db, 'pointTransactions', txId), {
      id: txId,
      semesterId: input.semesterId,
      policyVersion: null,
      activityId: null,
      participationId: null,
      category: input.category.slice(0, 80),
      memberId: input.memberId,
      familyIdAtTime: input.familyIdAtTime,
      amount: rounded,
      source: input.source,
      reversesTransactionId: null,
      reason: trimmedReason,
      recordedAt: serverTimestamp(),
      recordedBy: actor.uid,
      recordedByName: actor.displayName,
    })

    const log = auditLogPayload(
      actor,
      'points.recorded',
      'pointTransactions',
      txId,
      `Recorded ${rounded > 0 ? `+${rounded}` : rounded} contribution entry (${trimmedReason}).`,
    )
    batch.set(doc(db, 'auditLogs', log.id), log.data)
    await batch.commit()
    return txId
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `pointTransactions/${txId}`)
  }
}

export async function reversePointTransactionRecord(
  actor: ActorInfo,
  original: LedgerPointTransaction,
  reason: string,
): Promise<string> {
  const txId = makeId('txrev')
  const reversal = createReversalTransaction({
    id: txId,
    original,
    reason,
    recordedAt: new Date().toISOString(),
    recordedBy: actor.uid,
    recordedByName: actor.displayName,
  })

  try {
    const batch = writeBatch(db)
    batch.set(doc(db, 'pointTransactions', txId), {
      ...reversal,
      recordedAt: serverTimestamp(),
    })

    const log = auditLogPayload(
      actor,
      'points.reversed',
      'pointTransactions',
      txId,
      `Reversed transaction ${original.id} (${reversal.amount}): ${reversal.reason}`,
    )
    batch.set(doc(db, 'auditLogs', log.id), log.data)
    await batch.commit()
    return txId
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `pointTransactions/${txId}`)
  }
}

export const BASELINE_50_SENTINEL_LOG_ID = 'log_baseline_50_v1'

/**
 * Ensures every single member has an exact starting balance of targetPoints (50 pts)
 * by setting policy startingPoints = 50, neutralizing any prior non-zero point ledger
 * deltas via append-only adjustment entries, and syncing all memberPortals/{code} docs.
 */
export async function resetAllMembersToStartingPoints(
  actor: ActorInfo,
  targetPoints: number = DEFAULT_MEMBER_STARTING_POINTS,
  sentinelLogId?: string,
): Promise<{ adjustedMembers: number; portalsSynced: number }> {
  try {
    const [membersSnap, policiesSnap, semestersSnap, pointTxSnap] = await Promise.all([
      getDocs(collection(db, 'members')),
      getDocs(collection(db, 'competitionPolicies')),
      getDocs(collection(db, 'semesters')),
      getDocs(collection(db, 'pointTransactions')),
    ])

    const semesters = semestersSnap.docs
      .map((d) => normalizeSemester(d.data()))
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
    const activeSemester = semesters.find((s) => s.status === 'active') ?? semesters[0] ?? null
    const activeSemesterId = activeSemester?.id ?? null

    const members = membersSnap.docs.map((d) => normalizeMember(d.data()))
    const transactions = pointTxSnap.docs.map((d) => normalizePointTx(d.data()))

    const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = []

    // 1. Ensure any existing competition policy uses targetPoints (50) as startingPoints
    for (const polDoc of policiesSnap.docs) {
      const data = polDoc.data()
      if (data.startingPoints !== targetPoints) {
        ops.push((b) =>
          b.update(doc(db, 'competitionPolicies', polDoc.id), {
            startingPoints: targetPoints,
            updatedAt: serverTimestamp(),
          }),
        )
      }
    }

    // 2. Neutralize any existing net pointTransactions per member so balance === targetPoints (50)
    let adjustedMembers = 0
    if (activeSemesterId) {
      for (const member of members) {
        const netTx = transactions
          .filter((tx) => tx.memberId === member.id && tx.semesterId === activeSemesterId)
          .reduce((sum, tx) => sum + tx.amount, 0)
        if (netTx === 0) continue

        adjustedMembers += 1
        let remaining = -netTx
        while (remaining !== 0) {
          const chunk = Math.max(-1000, Math.min(1000, remaining))
          remaining -= chunk
          const txId = makeId('tx')
          ops.push((b) =>
            b.set(doc(db, 'pointTransactions', txId), {
              id: txId,
              semesterId: activeSemesterId,
              policyVersion: null,
              activityId: null,
              participationId: null,
              category: 'baseline-reset',
              memberId: member.id,
              familyIdAtTime: member.familyId,
              amount: chunk,
              source: 'leader-adjustment',
              reversesTransactionId: null,
              reason: `Set starting balance to ${targetPoints} pts`,
              recordedAt: serverTimestamp(),
              recordedBy: actor.uid,
              recordedByName: actor.displayName,
            }),
          )
        }
      }

      // 3. Also neutralize any family-only (memberId === null) transactions in the active semester
      const familyOnlySums = new Map<string, number>()
      for (const tx of transactions) {
        if (tx.memberId === null && tx.familyIdAtTime && tx.semesterId === activeSemesterId) {
          familyOnlySums.set(
            tx.familyIdAtTime,
            (familyOnlySums.get(tx.familyIdAtTime) ?? 0) + tx.amount,
          )
        }
      }
      for (const [familyId, netFamTx] of familyOnlySums.entries()) {
        if (netFamTx === 0) continue
        let remaining = -netFamTx
        while (remaining !== 0) {
          const chunk = Math.max(-1000, Math.min(1000, remaining))
          remaining -= chunk
          const txId = makeId('tx')
          ops.push((b) =>
            b.set(doc(db, 'pointTransactions', txId), {
              id: txId,
              semesterId: activeSemesterId,
              policyVersion: null,
              activityId: null,
              participationId: null,
              category: 'baseline-reset',
              memberId: null,
              familyIdAtTime: familyId,
              amount: chunk,
              source: 'leader-adjustment',
              reversesTransactionId: null,
              reason: `Reset family points baseline to ${targetPoints} pts per member`,
              recordedAt: serverTimestamp(),
              recordedBy: actor.uid,
              recordedByName: actor.displayName,
            }),
          )
        }
      }
    }

    const logId = sentinelLogId ?? makeId('log')
    ops.push((b) =>
      b.set(doc(db, 'auditLogs', logId), {
        id: logId,
        actorUid: actor.uid,
        actorEmail: actor.email,
        action: 'points.baseline_50_applied',
        targetCollection: 'pointTransactions',
        targetId: 'all-members-50',
        summary: `Set all ${members.length} members to ${targetPoints} points each (${adjustedMembers} adjusted).`,
        createdAt: serverTimestamp(),
      }),
    )

    await commitOperationsInChunks(ops)
    const synced = await syncMemberPortalsFromFirestore(actor)
    return { adjustedMembers, portalsSynced: synced.portalsSynced }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'pointTransactions')
  }
}

// =============================================================================
// LEADER ACCOUNT PROVISIONING & INVITATIONS
// =============================================================================

export async function createAccountInvitation(
  actor: ActorInfo,
  workspace: LeaderWorkspaceData,
  input: {
    targetEmail: string
    role: 'leader' | 'member'
    memberId: string | null
    expiresHours?: number
  },
): Promise<{ rawCode: string; codeHash: string; expiresAt: string }> {
  const targetEmail = input.targetEmail.trim().toLowerCase()
  if (!targetEmail || !targetEmail.includes('@')) {
    throw new Error('Enter a valid email address.')
  }

  const linkedMember = input.memberId
    ? workspace.members.find((m) => m.id === input.memberId)
    : null
  const parentFamilyIds = input.memberId
    ? Array.from(
        new Set(
          workspace.parentAssignments
            .filter((p) => p.memberId === input.memberId && p.status === 'current')
            .map((p) => p.familyId),
        ),
      ).slice(0, 10)
    : []

  const randomBytes = new Uint8Array(12)
  globalThis.crypto.getRandomValues(randomBytes)
  const rawToken = Array.from(randomBytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase()
  const rawCode = `LS-${rawToken.slice(0, 6)}-${rawToken.slice(6, 12)}`
  const codeHash = await sha256StringHex(rawCode)

  const hours = input.expiresHours ?? 24
  const expiresDate = new Date(Date.now() + hours * 3600 * 1000)

  try {
    const batch = writeBatch(db)
    batch.set(doc(db, 'invitations', codeHash), {
      id: codeHash,
      targetEmail,
      role: input.role,
      memberId: linkedMember?.id ?? null,
      memberFamilyId: linkedMember?.familyId ?? null,
      parentFamilyIds,
      status: 'pending',
      expiresAt: Timestamp.fromDate(expiresDate),
      createdAt: serverTimestamp(),
      createdBy: actor.uid,
      claimedByUid: null,
      claimedAt: null,
    })

    const log = auditLogPayload(
      actor,
      'account.invitation_created',
      'invitations',
      codeHash,
      `Issued 24h ${input.role} invitation for ${targetEmail}.`,
    )
    batch.set(doc(db, 'auditLogs', log.id), log.data)
    await batch.commit()

    return { rawCode, codeHash, expiresAt: expiresDate.toISOString() }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `invitations/${codeHash}`)
  }
}

export async function approveOrUpdateUserAccess(
  actor: ActorInfo,
  workspace: LeaderWorkspaceData,
  input: {
    targetUser: UserProfileDoc
    status: UserProfileDoc['status']
    isLeader: boolean
    memberId: string | null
  },
): Promise<void> {
  // Prevent removing last active leader
  const activeLeaders = workspace.users.filter((u) => u.status === 'active' && u.isLeader)
  const isRemovingLeaderAuthority =
    input.targetUser.isLeader &&
    input.targetUser.status === 'active' &&
    (!input.isLeader || input.status !== 'active')

  if (isRemovingLeaderAuthority && activeLeaders.length <= 1) {
    throw new Error(
      'Cannot remove or revoke the last active department leader. Provision another active leader first.',
    )
  }

  const linkedMember = input.memberId
    ? workspace.members.find((m) => m.id === input.memberId)
    : null
  const parentFamilyIds = input.memberId
    ? Array.from(
        new Set(
          workspace.parentAssignments
            .filter((p) => p.memberId === input.memberId && p.status === 'current')
            .map((p) => p.familyId),
        ),
      ).slice(0, 10)
    : []

  try {
    const batch = writeBatch(db)
    batch.update(doc(db, 'users', input.targetUser.uid), {
      status: input.status,
      isLeader: input.isLeader,
      memberId: linkedMember?.id ?? null,
      memberFamilyId: linkedMember?.familyId ?? null,
      parentFamilyIds,
      updatedAt: serverTimestamp(),
    })

    if (input.isLeader && input.status === 'active') {
      batch.set(doc(db, 'admins', input.targetUser.uid), {
        uid: input.targetUser.uid,
        email: input.targetUser.email,
        grantedAt: serverTimestamp(),
        grantedBy: actor.uid,
      })
    } else if (input.targetUser.uid !== actor.uid) {
      batch.delete(doc(db, 'admins', input.targetUser.uid))
    }

    const log = auditLogPayload(
      actor,
      'account.access_updated',
      'users',
      input.targetUser.uid,
      `Updated access for ${input.targetUser.email}: status=${input.status}, leader=${input.isLeader ? 'yes' : 'no'}.`,
    )
    batch.set(doc(db, 'auditLogs', log.id), log.data)
    await batch.commit()
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${input.targetUser.uid}`)
  }
}

const SYNTHETIC_SEED_EXACT_IDS = new Set([
  'fam-grace',
  'fam-hope',
  'fam-peace',
  'fam-joy',
  'fam-mercy',
  'fam-faith',
  'fam-unity',
  'fam-compassion',
  'fam-archive-2024',
  'pol-draft-2026-s1',
  'sem-2026-s1',
  'act-welcome-gathering',
  'act-grace-meeting-1',
  'act-campus-care',
])

export function isSyntheticSeedId(docId: string): boolean {
  return docId.startsWith('syn-') || SYNTHETIC_SEED_EXACT_IDS.has(docId)
}

export function hasSyntheticSeedRecords(workspace: LeaderWorkspaceData): boolean {
  return (
    workspace.families.some((f) => isSyntheticSeedId(f.id)) ||
    workspace.members.some((m) => isSyntheticSeedId(m.id)) ||
    workspace.parentAssignments.some((p) => isSyntheticSeedId(p.id)) ||
    workspace.semesters.some((s) => isSyntheticSeedId(s.id)) ||
    workspace.activities.some((a) => isSyntheticSeedId(a.id)) ||
    workspace.competitionPolicies.some((p) => isSyntheticSeedId(p.id)) ||
    workspace.participationRecords.some((r) => isSyntheticSeedId(r.id))
  )
}

export type LoveShare2019ImportResult = {
  removedCount: number
  familiesAdded: number
  membersAdded: number
  parentsAdded: number
  phonesAdded: number
  semesterCreated: boolean
  autoAssigned?: PlannedFamilyAssignment[]
}

async function commitOperationsInChunks(
  operations: Array<(batch: ReturnType<typeof writeBatch>) => void>,
): Promise<void> {
  const CHUNK_SIZE = 350
  for (let i = 0; i < operations.length; i += CHUNK_SIZE) {
    const batch = writeBatch(db)
    for (const op of operations.slice(i, i + CHUNK_SIZE)) op(batch)
    await batch.commit()
  }
}

export async function purgeSyntheticSeedAndSyncLoveShare2019(
  actor: ActorInfo,
): Promise<LoveShare2019ImportResult> {
  try {
    const [
      familiesSnap,
      membersSnap,
      memberPrivateSnap,
      parentsSnap,
      policiesSnap,
      semestersSnap,
      activitiesSnap,
      participationSnap,
      usersSnap,
      portalsSnap,
    ] = await Promise.all([
      getDocs(collection(db, 'families')),
      getDocs(collection(db, 'members')),
      getDocs(collection(db, 'memberPrivate')),
      getDocs(collection(db, 'familyParentAssignments')),
      getDocs(collection(db, 'competitionPolicies')),
      getDocs(collection(db, 'semesters')),
      getDocs(collection(db, 'activities')),
      getDocs(collection(db, 'participationRecords')),
      getDocs(collection(db, 'users')),
      getDocs(collection(db, 'memberPortals')),
    ])

    const deleteOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = []
    let removedCount = 0

    const queueSyntheticDeletes = (
      collectionName: string,
      snap: Awaited<ReturnType<typeof getDocs>>,
    ) => {
      for (const docSnap of snap.docs) {
        if (isSyntheticSeedId(docSnap.id)) {
          removedCount += 1
          deleteOps.push((b) => b.delete(doc(db, collectionName, docSnap.id)))
        }
      }
    }

    queueSyntheticDeletes('participationRecords', participationSnap)
    queueSyntheticDeletes('activities', activitiesSnap)
    queueSyntheticDeletes('familyParentAssignments', parentsSnap)
    queueSyntheticDeletes('memberPrivate', memberPrivateSnap)
    queueSyntheticDeletes('members', membersSnap)
    queueSyntheticDeletes('families', familiesSnap)
    queueSyntheticDeletes('competitionPolicies', policiesSnap)
    queueSyntheticDeletes('semesters', semestersSnap)

    // Clear any dangling synthetic references on user profiles
    for (const userDoc of usersSnap.docs) {
      const data = userDoc.data()
      const memberId = typeof data.memberId === 'string' ? data.memberId : null
      const memberFamilyId = typeof data.memberFamilyId === 'string' ? data.memberFamilyId : null
      const parentFamilyIds = Array.isArray(data.parentFamilyIds)
        ? data.parentFamilyIds.map(String)
        : []

      const needsMemberClear = Boolean(memberId && isSyntheticSeedId(memberId))
      const needsFamilyClear = Boolean(memberFamilyId && isSyntheticSeedId(memberFamilyId))
      let nextParentFamilyIds = parentFamilyIds.filter((fid) => !isSyntheticSeedId(fid))
      if (memberId === 'ls2019-mem-p6-1' && nextParentFamilyIds.includes('ls2019-fam-6')) {
        nextParentFamilyIds = nextParentFamilyIds.filter((fid) => fid !== 'ls2019-fam-6')
      } else if (
        memberId === 'ls2019-mem-g6-05' &&
        !nextParentFamilyIds.includes('ls2019-fam-6') &&
        nextParentFamilyIds.length < 10
      ) {
        nextParentFamilyIds = [...nextParentFamilyIds, 'ls2019-fam-6']
      }
      const needsParentsChange =
        nextParentFamilyIds.length !== parentFamilyIds.length ||
        nextParentFamilyIds.some((fid, i) => fid !== parentFamilyIds[i])

      if (needsMemberClear || needsFamilyClear || needsParentsChange) {
        deleteOps.push((b) =>
          b.update(doc(db, 'users', userDoc.id), {
            memberId: needsMemberClear ? null : memberId,
            memberFamilyId: needsFamilyClear ? null : memberFamilyId,
            parentFamilyIds: nextParentFamilyIds,
            updatedAt: serverTimestamp(),
          }),
        )
      }
    }

    if (deleteOps.length > 0) {
      await commitOperationsInChunks(deleteOps)
    }

    const existingFamiliesById = new Map(
      familiesSnap.docs.filter((d) => !isSyntheticSeedId(d.id)).map((d) => [d.id, d.data()]),
    )
    const existingMembersById = new Map(
      membersSnap.docs.filter((d) => !isSyntheticSeedId(d.id)).map((d) => [d.id, d.data()]),
    )
    const existingParentsById = new Map(
      parentsSnap.docs.filter((d) => !isSyntheticSeedId(d.id)).map((d) => [d.id, d.data()]),
    )
    const existingPrivateIds = new Set(
      memberPrivateSnap.docs
        .filter((d) => !isSyntheticSeedId(d.id))
        .filter((d) => {
          const phone = d.data().phoneNumber
          return typeof phone === 'string' && phone.trim().length > 0
        })
        .map((d) => d.id),
    )
    const customLivePhoneSet = new Set<string>()
    for (const privDoc of memberPrivateSnap.docs) {
      if (isSyntheticSeedId(privDoc.id) || privDoc.id.startsWith('ls2019-')) continue
      if (!existingMembersById.has(privDoc.id)) continue
      for (const key of extractNormalizedPhoneKeys(privDoc.data().phoneNumber)) {
        customLivePhoneSet.add(key)
      }
    }
    const hasExistingFenuMember = membersSnap.docs.some(
      (d) =>
        !isSyntheticSeedId(d.id) &&
        (d.id === FENU_CANONICAL_MEMBER_ID || isFenuMemberName(d.data().fullName)),
    )
    const hasExistingClevMember = membersSnap.docs.some(
      (d) =>
        !isSyntheticSeedId(d.id) &&
        (d.id === CLEV_CANONICAL_MEMBER_ID || isClevMemberName(d.data().fullName)),
    )
    const removeThreeSentinelSnap = await getDoc(doc(db, 'auditLogs', 'log_remove_unassigned_three_v1'))
    const skipClevImport = hasExistingClevMember || removeThreeSentinelSnap.exists()
    const usedCodes = new Set<string>(
      Object.values(LOVE_SHARE_2019_RETIRED_DUPLICATE_MAP).map((r) => r.retiredCode),
    )
    for (const memDoc of membersSnap.docs) {
      if (isSyntheticSeedId(memDoc.id)) continue
      const code = memDoc.data().memberCode
      if (isValidMemberCode(code)) {
        usedCodes.add(code)
      }
    }
    for (const portalDoc of portalsSnap.docs) {
      const pMemberId = typeof portalDoc.data().memberId === 'string' ? portalDoc.data().memberId : ''
      if (pMemberId && isSyntheticSeedId(pMemberId)) continue
      if (isValidMemberCode(portalDoc.id)) {
        usedCodes.add(portalDoc.id)
      }
    }
    const nonSyntheticSemesters = semestersSnap.docs
      .filter((d) => !isSyntheticSeedId(d.id))
      .map((d) => normalizeSemester(d.data()))
    const hasActiveSemester = nonSyntheticSemesters.some((s) => s.status === 'active')
    const has2019Semester = nonSyntheticSemesters.some((s) => s.id === 'sem-love-share-2019')

    const createOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = []
    let familiesAdded = 0
    let membersAdded = 0
    let parentsAdded = 0
    let phonesAdded = 0
    let semesterCreated = false

    for (const group of LOVE_SHARE_2019_GROUPS) {
      const existingFamily = existingFamiliesById.get(group.id)
      if (!existingFamily) {
        familiesAdded += 1
        createOps.push((b) =>
          b.set(doc(db, 'families', group.id), {
            id: group.id,
            name: group.name,
            status: 'active',
            version: 1,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
            updatedBy: actor.uid,
          }),
        )
      } else if (isLegacyFamilyName(group.id, existingFamily.name)) {
        const nextVersion = (typeof existingFamily.version === 'number' ? existingFamily.version : 1) + 1
        createOps.push((b) =>
          b.update(doc(db, 'families', group.id), {
            name: group.name,
            version: nextVersion,
            updatedAt: serverTimestamp(),
            updatedBy: actor.uid,
          }),
        )
      }

      for (const parent of group.parents) {
        const existingParent = existingParentsById.get(parent.id)
        if (!existingParent) {
          parentsAdded += 1
          createOps.push((b) =>
            b.set(doc(db, 'familyParentAssignments', parent.id), {
              id: parent.id,
              familyId: group.id,
              memberId: parent.memberId,
              parentUserId: null,
              parentName: parent.parentName,
              role: parent.role,
              status: 'current',
              assignedAt: serverTimestamp(),
              assignedBy: actor.uid,
              endedAt: null,
              endedBy: null,
            }),
          )

          const phId = makeId('pah')
          createOps.push((b) =>
            b.set(doc(db, 'parentAssignmentHistory', phId), {
              id: phId,
              assignmentId: parent.id,
              familyId: group.id,
              familyName: group.name,
              memberId: parent.memberId,
              parentName: parent.parentName,
              action: 'assigned',
              role: parent.role,
              changedAt: serverTimestamp(),
              changedBy: actor.uid,
              changedByName: actor.displayName,
            }),
          )
        } else if (
          existingParent.memberId !== parent.memberId ||
          isLegacyParentName(parent.id, existingParent.parentName)
        ) {
          createOps.push((b) =>
            b.update(doc(db, 'familyParentAssignments', parent.id), {
              memberId: parent.memberId,
              parentName: parent.parentName,
            }),
          )
        }
      }

      for (const member of group.members) {
        const existingMember = existingMembersById.get(member.id)
        if (!existingMember) {
          if (member.id === FENU_CANONICAL_MEMBER_ID && hasExistingFenuMember) {
            continue
          }
          if (member.id === CLEV_CANONICAL_MEMBER_ID && skipClevImport) {
            continue
          }
          const phoneAlreadyOnCustomMember =
            Boolean(member.phoneNumber) &&
            extractNormalizedPhoneKeys(member.phoneNumber).some((k) => customLivePhoneSet.has(k))
          if (phoneAlreadyOnCustomMember) {
            continue
          }
          membersAdded += 1
          const preferredCode = LOVE_SHARE_2019_CODE_MAP[member.id] ?? null
          const assignedCode =
            preferredCode && !usedCodes.has(preferredCode)
              ? preferredCode
              : allocateNextMemberCode(usedCodes)
          usedCodes.add(assignedCode)
          createOps.push((b) =>
            b.set(doc(db, 'members', member.id), {
              id: member.id,
              fullName: member.fullName,
              status: 'active',
              familyId: group.id,
              memberCode: assignedCode,
              photoDataUrl: null,
              version: 1,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
              updatedBy: actor.uid,
            }),
          )

          const mahId = makeId('mah')
          createOps.push((b) =>
            b.set(doc(db, 'memberAssignmentHistory', mahId), {
              id: mahId,
              memberId: member.id,
              previousFamilyId: null,
              newFamilyId: group.id,
              previousFamilyName: null,
              newFamilyName: group.name,
              changedAt: serverTimestamp(),
              changedBy: actor.uid,
              changedByName: actor.displayName,
            }),
          )
        } else if (isLegacyMemberName(member.id, existingMember.fullName)) {
          const nextVersion =
            (typeof existingMember.version === 'number' ? existingMember.version : 1) + 1
          createOps.push((b) =>
            b.update(doc(db, 'members', member.id), {
              fullName: member.fullName,
              version: nextVersion,
              updatedAt: serverTimestamp(),
              updatedBy: actor.uid,
            }),
          )
        }

        if (member.phoneNumber && !existingPrivateIds.has(member.id)) {
          phonesAdded += 1
          const phoneNumber = member.phoneNumber
          createOps.push((b) =>
            b.set(doc(db, 'memberPrivate', member.id), {
              memberId: member.id,
              phoneNumber,
              updatedAt: serverTimestamp(),
              updatedBy: actor.uid,
            }),
          )
        }
      }
    }

    if (!hasActiveSemester && !has2019Semester) {
      semesterCreated = true
      createOps.push((b) =>
        b.set(doc(db, 'semesters', 'sem-love-share-2019'), {
          id: 'sem-love-share-2019',
          name: 'Love Share 2019',
          startDate: todayAddisIsoDate(),
          endDate: null,
          status: 'active',
          policyId: null,
          policyVersion: null,
          policySnapshot: null,
          startedAt: serverTimestamp(),
          closedAt: null,
          finalFamilySnapshots: null,
          recognitionRecords: [],
          createdBy: actor.uid,
        }),
      )
    }

    if (removedCount === 0 && createOps.length === 0) {
      return {
        removedCount: 0,
        familiesAdded: 0,
        membersAdded: 0,
        parentsAdded: 0,
        phonesAdded: 0,
        semesterCreated: false,
      }
    }

    const summaryParts: string[] = []
    if (removedCount > 0) {
      summaryParts.push(`removed ${removedCount} pre-created sample records`)
    }
    if (familiesAdded > 0 || membersAdded > 0 || parentsAdded > 0 || phonesAdded > 0) {
      summaryParts.push(
        `imported Love Share 2019 directory (${familiesAdded} families, ${parentsAdded} parents, ${membersAdded} members, ${phonesAdded} leader-only phones)`,
      )
    }
    const log = auditLogPayload(
      actor,
      removedCount > 0 ? 'directory.synthetic_purged_and_synced' : 'directory.love_share_2019_imported',
      'families',
      'love-share-2019',
      `Synced Love Share 2019 directory: ${summaryParts.join('; ') || 'updated parent links and records'}.`,
    )
    createOps.push((b) => b.set(doc(db, 'auditLogs', log.id), log.data))

    await commitOperationsInChunks(createOps)
    await syncMemberPortalsFromFirestore(actor)
    return { removedCount, familiesAdded, membersAdded, parentsAdded, phonesAdded, semesterCreated }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'love-share-2019-sync')
  }
}

export async function ensureOnlyLoveShare2019Directory(
  actor: ActorInfo,
): Promise<LoveShare2019ImportResult | null> {
  try {
    const [
      familiesSnap,
      membersSnap,
      memberPrivateSnap,
      parentsSnap,
      semestersSnap,
      activitiesSnap,
      policiesSnap,
      portalsSnap,
    ] = await Promise.all([
      getDocs(collection(db, 'families')),
      getDocs(collection(db, 'members')),
      getDocs(collection(db, 'memberPrivate')),
      getDocs(collection(db, 'familyParentAssignments')),
      getDocs(collection(db, 'semesters')),
      getDocs(collection(db, 'activities')),
      getDocs(collection(db, 'competitionPolicies')),
      getDocs(collection(db, 'memberPortals')),
    ])

    const hasSynthetic =
      familiesSnap.docs.some((d) => isSyntheticSeedId(d.id)) ||
      membersSnap.docs.some((d) => isSyntheticSeedId(d.id)) ||
      parentsSnap.docs.some((d) => isSyntheticSeedId(d.id)) ||
      semestersSnap.docs.some((d) => isSyntheticSeedId(d.id)) ||
      activitiesSnap.docs.some((d) => isSyntheticSeedId(d.id)) ||
      policiesSnap.docs.some((d) => isSyntheticSeedId(d.id))

    const isEmpty = familiesSnap.empty && membersSnap.empty

    const existingMembersById = new Map(membersSnap.docs.map((d) => [d.id, d.data()]))
    const existingParentsById = new Map(parentsSnap.docs.map((d) => [d.id, d.data()]))
    const existingFamiliesById = new Map(familiesSnap.docs.map((d) => [d.id, d.data()]))
    const customLivePhoneSet = new Set<string>()
    for (const privDoc of memberPrivateSnap.docs) {
      if (isSyntheticSeedId(privDoc.id) || privDoc.id.startsWith('ls2019-')) continue
      if (!existingMembersById.has(privDoc.id)) continue
      for (const key of extractNormalizedPhoneKeys(privDoc.data().phoneNumber)) {
        customLivePhoneSet.add(key)
      }
    }

    // One-time cleanup: permanently remove absent Thoone (Batch 18) and #124 Yalew Belete (Batch 17),
    // and remove unassigned/duplicate #179 Clev without touching any already-assigned Clev record.
    const removeThreeSentinelId = 'log_remove_unassigned_three_v1'
    let removeThreeRemovedCount = 0
    let removeThreeDone = false

    if (!isEmpty && !hasSynthetic) {
      const removeThreeSnap = await getDoc(doc(db, 'auditLogs', removeThreeSentinelId))
      removeThreeDone = removeThreeSnap.exists()
      if (!removeThreeDone) {
        const activeFamilyIds = familiesSnap.docs
          .filter((d) => !isSyntheticSeedId(d.id) && d.data().status === 'active')
          .map((d) => d.id)
        const currentParentMemberIds = new Set<string>()
        for (const pDoc of parentsSnap.docs) {
          const pData = pDoc.data()
          if (pData.status === 'current' && typeof pData.memberId === 'string' && pData.memberId) {
            currentParentMemberIds.add(pData.memberId)
          }
        }
        const liveMembersForRemoval = membersSnap.docs
          .filter((d) => !isSyntheticSeedId(d.id))
          .map((d) => normalizeMember(d.data()))
        const livePortalsForRemoval = portalsSnap.docs.map((d) => ({
          code: d.id,
          memberId: typeof d.data().memberId === 'string' ? d.data().memberId : '',
        }))
        const livePrivateDocIds = new Set(memberPrivateSnap.docs.map((d) => d.id))

        const removePlan = planRemoveUnassignedThree({
          activeFamilyIds,
          members: liveMembersForRemoval,
          currentParentMemberIds,
          portals: livePortalsForRemoval,
        })

        const removeOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = []
        const deletedIdSet = new Set<string>()

        for (const item of removePlan.membersToDelete) {
          deletedIdSet.add(item.memberId)
          existingMembersById.delete(item.memberId)
          removeOps.push((b) => b.delete(doc(db, 'members', item.memberId)))
          if (livePrivateDocIds.has(item.memberId)) {
            removeOps.push((b) => b.delete(doc(db, 'memberPrivate', item.memberId)))
          }
        }

        for (const code of removePlan.portalCodesToDelete) {
          if (isValidMemberCode(code)) {
            removeOps.push((b) => b.delete(doc(db, 'memberPortals', code)))
          }
        }

        if (deletedIdSet.size > 0) {
          const usersSnap = await getDocs(collection(db, 'users'))
          for (const uDoc of usersSnap.docs) {
            const user = normalizeUser(uDoc.data())
            if (!user.memberId || !deletedIdSet.has(user.memberId)) continue
            removeOps.push((b) =>
              b.update(doc(db, 'users', user.uid), {
                memberId: null,
                memberFamilyId: null,
                parentFamilyIds: user.parentFamilyIds,
                updatedAt: serverTimestamp(),
              }),
            )
          }
        }

        const removeSummary =
          removePlan.membersToDelete.length > 0
            ? `Removed ${removePlan.membersToDelete.length} member(s): ${removePlan.membersToDelete
                .map((m) => m.memberName)
                .join(', ')}.`.slice(0, 390)
            : 'Verified absent Thoone, Yalew Belete, and unassigned Clev records are already removed.'

        removeOps.push((b) =>
          b.set(doc(db, 'auditLogs', removeThreeSentinelId), {
            id: removeThreeSentinelId,
            actorUid: actor.uid,
            actorEmail: actor.email,
            action: 'member.remove_unassigned_three_v1',
            targetCollection: 'members',
            targetId: 'remove-unassigned-three',
            summary: removeSummary,
            createdAt: serverTimestamp(),
          }),
        )

        await commitOperationsInChunks(removeOps)
        removeThreeDone = true
        removeThreeRemovedCount = removePlan.membersToDelete.length

        if (removePlan.affectedFamilyIds.length > 0) {
          await syncMemberPortalsFromFirestore(actor, {
            onlyFamilyIds: removePlan.affectedFamilyIds,
          })
        }
      }
    }

    // One-time placement for Fenu (Batch 17, 0941792058) into whichever active family
    // currently has the fewest members in live Firestore, clearing 0941792058 from any
    // other member (such as Group 5 Temu) so there are zero duplicate phone numbers.
    const fenuSentinelId = 'log_fenu_least_family_v1'
    let fenuAutoAssigned: PlannedFamilyAssignment[] = []
    let fenuMembersAdded = 0
    let fenuPhonesAdded = 0
    let fenuChanged = false

    if (!isEmpty && !hasSynthetic) {
      const fenuSentinelSnap = await getDoc(doc(db, 'auditLogs', fenuSentinelId))
      if (!fenuSentinelSnap.exists()) {
        const liveFamilies = familiesSnap.docs
          .filter((d) => !isSyntheticSeedId(d.id))
          .map((d) => normalizeFamily(d.data()))
        const liveRawMembers = membersSnap.docs
          .filter((d) => !isSyntheticSeedId(d.id) && existingMembersById.has(d.id))
          .map((d) => ({ id: d.id, raw: d.data(), normalized: normalizeMember(d.data()) }))
        const livePrivateById: Record<string, string> = {}
        const livePrivateDocIds = new Set<string>()
        for (const privDoc of memberPrivateSnap.docs) {
          if (isSyntheticSeedId(privDoc.id)) continue
          livePrivateDocIds.add(privDoc.id)
          const phone = privDoc.data().phoneNumber
          if (typeof phone === 'string' && phone.trim()) {
            livePrivateById[privDoc.id] = phone.trim()
          }
        }

        const fenuPlan = planFenuLeastFamilyAssignment({
          families: liveFamilies,
          members: liveRawMembers.map((r) => r.normalized),
          memberPrivateById: livePrivateById,
        })

        const fenuOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = []
        const rawById = new Map(liveRawMembers.map((r) => [r.id, r]))
        const familyNameById = new Map(liveFamilies.map((f) => [f.id, f.name]))

        if (fenuPlan.action === 'create' && fenuPlan.targetFamilyId && fenuPlan.targetFamilyName) {
          const usedCodes = new Set<string>(
            Object.values(LOVE_SHARE_2019_RETIRED_DUPLICATE_MAP).map((r) => r.retiredCode),
          )
          for (const memDoc of membersSnap.docs) {
            if (isSyntheticSeedId(memDoc.id)) continue
            const code = memDoc.data().memberCode
            if (isValidMemberCode(code)) usedCodes.add(code)
          }
          for (const portalDoc of portalsSnap.docs) {
            if (isValidMemberCode(portalDoc.id)) usedCodes.add(portalDoc.id)
          }
          const preferredCode = LOVE_SHARE_2019_CODE_MAP[fenuPlan.targetMemberId] ?? null
          const assignedCode =
            preferredCode && !usedCodes.has(preferredCode)
              ? preferredCode
              : allocateNextMemberCode(usedCodes)

          const newFenuDoc = {
            id: fenuPlan.targetMemberId,
            fullName: fenuPlan.memberName,
            status: 'active',
            familyId: fenuPlan.targetFamilyId,
            memberCode: assignedCode,
            photoDataUrl: null,
            version: 1,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
            updatedBy: actor.uid,
          }
          fenuOps.push((b) => b.set(doc(db, 'members', fenuPlan.targetMemberId), newFenuDoc))
          existingMembersById.set(fenuPlan.targetMemberId, newFenuDoc)

          const histId = makeId('mah')
          fenuOps.push((b) =>
            b.set(doc(db, 'memberAssignmentHistory', histId), {
              id: histId,
              memberId: fenuPlan.targetMemberId,
              previousFamilyId: null,
              newFamilyId: fenuPlan.targetFamilyId,
              previousFamilyName: null,
              newFamilyName: fenuPlan.targetFamilyName,
              changedAt: serverTimestamp(),
              changedBy: actor.uid,
              changedByName: actor.displayName,
            }),
          )

          fenuMembersAdded = 1
          fenuChanged = true
          fenuAutoAssigned.push({
            memberId: fenuPlan.targetMemberId,
            memberName: fenuPlan.memberName,
            previousFamilyId: null,
            familyId: fenuPlan.targetFamilyId,
            familyName: fenuPlan.targetFamilyName,
            reason: 'random-balanced',
          })
        } else if (
          fenuPlan.action === 'assign-existing' &&
          fenuPlan.targetFamilyId &&
          fenuPlan.targetFamilyName
        ) {
          const entry = rawById.get(fenuPlan.targetMemberId)
          if (entry) {
            const nextVersion = (typeof entry.raw.version === 'number' ? entry.raw.version : 1) + 1
            const prevFamName = fenuPlan.previousFamilyId
              ? familyNameById.get(fenuPlan.previousFamilyId) ?? null
              : null

            fenuOps.push((b) =>
              b.update(doc(db, 'members', fenuPlan.targetMemberId), {
                status: 'active',
                familyId: fenuPlan.targetFamilyId,
                version: nextVersion,
                updatedAt: serverTimestamp(),
                updatedBy: actor.uid,
              }),
            )

            const histId = makeId('mah')
            fenuOps.push((b) =>
              b.set(doc(db, 'memberAssignmentHistory', histId), {
                id: histId,
                memberId: fenuPlan.targetMemberId,
                previousFamilyId: fenuPlan.previousFamilyId,
                newFamilyId: fenuPlan.targetFamilyId,
                previousFamilyName: prevFamName,
                newFamilyName: fenuPlan.targetFamilyName,
                changedAt: serverTimestamp(),
                changedBy: actor.uid,
                changedByName: actor.displayName,
              }),
            )

            const usersSnap = await getDocs(collection(db, 'users'))
            for (const uDoc of usersSnap.docs) {
              const user = normalizeUser(uDoc.data())
              if (user.memberId !== fenuPlan.targetMemberId) continue
              fenuOps.push((b) =>
                b.update(doc(db, 'users', user.uid), {
                  memberFamilyId: fenuPlan.targetFamilyId,
                  parentFamilyIds: user.parentFamilyIds,
                  updatedAt: serverTimestamp(),
                }),
              )
            }

            fenuChanged = true
            fenuAutoAssigned.push({
              memberId: fenuPlan.targetMemberId,
              memberName: fenuPlan.memberName,
              previousFamilyId: fenuPlan.previousFamilyId,
              familyId: fenuPlan.targetFamilyId,
              familyName: fenuPlan.targetFamilyName,
              reason: 'random-balanced',
            })
          }
        }

        if (fenuPlan.setFenuPhone) {
          const cleanPhone = fenuPlan.setFenuPhone.trim().slice(0, 40)
          fenuOps.push((b) =>
            b.set(doc(db, 'memberPrivate', fenuPlan.targetMemberId), {
              memberId: fenuPlan.targetMemberId,
              phoneNumber: cleanPhone,
              updatedAt: serverTimestamp(),
              updatedBy: actor.uid,
            }),
          )
          fenuPhonesAdded = 1
          fenuChanged = true
        }

        for (const dupId of fenuPlan.clearDuplicatePhoneMemberIds) {
          if (livePrivateDocIds.has(dupId)) {
            fenuOps.push((b) => b.delete(doc(db, 'memberPrivate', dupId)))
            fenuChanged = true
          }
        }

        const fenuSummary =
          fenuPlan.action === 'create' || fenuPlan.action === 'assign-existing'
            ? `Assigned ${fenuPlan.memberName} to ${fenuPlan.targetFamilyName ?? 'least-populated family'} (fewest members).`.slice(
                0,
                390,
              )
            : fenuChanged
              ? `Updated ${fenuPlan.memberName} phone and cleared duplicate phone.`
              : `Verified ${fenuPlan.memberName} is assigned to an active family.`

        fenuOps.push((b) =>
          b.set(doc(db, 'auditLogs', fenuSentinelId), {
            id: fenuSentinelId,
            actorUid: actor.uid,
            actorEmail: actor.email,
            action: 'member.fenu_least_family_v1',
            targetCollection: 'members',
            targetId: fenuPlan.targetMemberId,
            summary: fenuSummary,
            createdAt: serverTimestamp(),
          }),
        )

        await commitOperationsInChunks(fenuOps)
        if (fenuChanged) {
          await syncMemberPortalsFromFirestore(actor, {
            onlyMemberIds: [fenuPlan.targetMemberId, ...fenuPlan.clearDuplicatePhoneMemberIds],
            onlyFamilyIds: fenuPlan.affectedFamilyIds,
          })
        }
      }
    }

    const hasExistingFenuMember = Array.from(existingMembersById.entries()).some(
      ([id, data]) =>
        !isSyntheticSeedId(id) &&
        (id === FENU_CANONICAL_MEMBER_ID || isFenuMemberName(data.fullName)),
    )
    const hasExistingClevMember = Array.from(existingMembersById.entries()).some(
      ([id, data]) =>
        !isSyntheticSeedId(id) &&
        (id === CLEV_CANONICAL_MEMBER_ID || isClevMemberName(data.fullName)),
    )

    const missingDirectoryUpdates = LOVE_SHARE_2019_GROUPS.some((group) => {
      const fam = existingFamiliesById.get(group.id)
      if (!fam) return true
      if (isLegacyFamilyName(group.id, fam.name)) return true
      if (
        group.members.some((m) => {
          const existing = existingMembersById.get(m.id)
          if (!existing) {
            if (m.id === FENU_CANONICAL_MEMBER_ID && hasExistingFenuMember) {
              return false
            }
            if (m.id === CLEV_CANONICAL_MEMBER_ID && (removeThreeDone || hasExistingClevMember)) {
              return false
            }
            const phoneAlreadyOnCustomMember =
              Boolean(m.phoneNumber) &&
              extractNormalizedPhoneKeys(m.phoneNumber).some((k) => customLivePhoneSet.has(k))
            return !phoneAlreadyOnCustomMember
          }
          return isLegacyMemberName(m.id, existing.fullName)
        })
      ) {
        return true
      }
      if (
        group.parents.some((p) => {
          const par = existingParentsById.get(p.id)
          return !par || par.memberId !== p.memberId || isLegacyParentName(p.id, par.parentName)
        })
      ) {
        return true
      }
      return false
    })

    let syncResult: LoveShare2019ImportResult | null = null

    if (hasSynthetic || isEmpty || missingDirectoryUpdates) {
      syncResult = await purgeSyntheticSeedAndSyncLoveShare2019(actor)
      const baselineSnap = await getDoc(doc(db, 'auditLogs', BASELINE_50_SENTINEL_LOG_ID))
      if (!baselineSnap.exists()) {
        await resetAllMembersToStartingPoints(
          actor,
          DEFAULT_MEMBER_STARTING_POINTS,
          BASELINE_50_SENTINEL_LOG_ID,
        )
      }
    } else {
      const baselineSnap = await getDoc(doc(db, 'auditLogs', BASELINE_50_SENTINEL_LOG_ID))
      if (!baselineSnap.exists()) {
        await resetAllMembersToStartingPoints(
          actor,
          DEFAULT_MEMBER_STARTING_POINTS,
          BASELINE_50_SENTINEL_LOG_ID,
        )
      }
    }

    // One-time balanced random assignment for any currently unassigned active members
    // (e.g., members added before the family selector was added, or canonical members missing a familyId).
    const autoAssignSentinelId = 'log_auto_assign_unassigned_v1'
    const autoAssignSnap = await getDoc(doc(db, 'auditLogs', autoAssignSentinelId))
    let autoAssigned: PlannedFamilyAssignment[] = []

    if (!autoAssignSnap.exists()) {
      const [latestFamiliesSnap, latestMembersSnap, latestUsersSnap] = await Promise.all([
        syncResult ? getDocs(collection(db, 'families')) : Promise.resolve(familiesSnap),
        syncResult ? getDocs(collection(db, 'members')) : Promise.resolve(membersSnap),
        getDocs(collection(db, 'users')),
      ])

      const latestFamilies = latestFamiliesSnap.docs.map((d) => normalizeFamily(d.data()))
      const latestRawMembers = latestMembersSnap.docs.map((d) => ({
        id: d.id,
        raw: d.data(),
        normalized: normalizeMember(d.data()),
      }))
      const latestUsers = latestUsersSnap.docs.map((d) => normalizeUser(d.data()))
      const familyNameById = new Map(latestFamilies.map((f) => [f.id, f.name]))

      const plan = planBalancedRandomAssignments({
        families: latestFamilies,
        members: latestRawMembers.map((r) => r.normalized),
      })

      const assignOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = []
      const rawById = new Map(latestRawMembers.map((r) => [r.id, r]))

      for (const item of plan) {
        const entry = rawById.get(item.memberId)
        if (!entry) continue
        const nextVersion = (typeof entry.raw.version === 'number' ? entry.raw.version : 1) + 1
        const prevFamName = item.previousFamilyId
          ? familyNameById.get(item.previousFamilyId) ?? null
          : null

        assignOps.push((b) =>
          b.update(doc(db, 'members', item.memberId), {
            familyId: item.familyId,
            version: nextVersion,
            updatedAt: serverTimestamp(),
            updatedBy: actor.uid,
          }),
        )

        const histId = makeId('mah')
        assignOps.push((b) =>
          b.set(doc(db, 'memberAssignmentHistory', histId), {
            id: histId,
            memberId: item.memberId,
            previousFamilyId: item.previousFamilyId,
            newFamilyId: item.familyId,
            previousFamilyName: prevFamName,
            newFamilyName: item.familyName,
            changedAt: serverTimestamp(),
            changedBy: actor.uid,
            changedByName: actor.displayName,
          }),
        )

        for (const user of latestUsers) {
          if (user.memberId !== item.memberId) continue
          assignOps.push((b) =>
            b.update(doc(db, 'users', user.uid), {
              memberFamilyId: item.familyId,
              parentFamilyIds: user.parentFamilyIds,
              updatedAt: serverTimestamp(),
            }),
          )
        }
      }

      const summary =
        plan.length > 0
          ? `Assigned ${plan.length} unassigned member(s): ${plan
              .map((p) => `${p.memberName} → ${p.familyName}`)
              .join(', ')}.`.slice(0, 390)
          : 'Verified all active members are assigned to active families.'

      assignOps.push((b) =>
        b.set(doc(db, 'auditLogs', autoAssignSentinelId), {
          id: autoAssignSentinelId,
          actorUid: actor.uid,
          actorEmail: actor.email,
          action: 'member.family_auto_assigned',
          targetCollection: 'members',
          targetId: 'unassigned-auto',
          summary,
          createdAt: serverTimestamp(),
        }),
      )

      await commitOperationsInChunks(assignOps)
      if (plan.length > 0) {
        autoAssigned = plan
        await syncMemberPortalsFromFirestore(actor, {
          onlyMemberIds: plan.map((p) => p.memberId),
          onlyFamilyIds: plan.map((p) => p.familyId),
        })
      }
    }

    // One-time roster update: transfer active Beki/Becky into Group 7 (Dave & Sisay)
    // and balance any remaining unassigned active members into active families.
    const rosterUpdateV2SentinelId = 'log_roster_update_v2'
    const rosterUpdateV2Snap = await getDoc(doc(db, 'auditLogs', rosterUpdateV2SentinelId))

    if (!rosterUpdateV2Snap.exists()) {
      const needFreshDocs = Boolean(syncResult) || autoAssigned.length > 0
      const [latestFamiliesSnap, latestMembersSnap, latestUsersSnap] = await Promise.all([
        needFreshDocs ? getDocs(collection(db, 'families')) : Promise.resolve(familiesSnap),
        needFreshDocs ? getDocs(collection(db, 'members')) : Promise.resolve(membersSnap),
        getDocs(collection(db, 'users')),
      ])

      const latestFamilies = latestFamiliesSnap.docs.map((d) => normalizeFamily(d.data()))
      const latestRawMembers = latestMembersSnap.docs.map((d) => ({
        id: d.id,
        raw: d.data(),
        normalized: normalizeMember(d.data()),
      }))
      const latestUsers = latestUsersSnap.docs.map((d) => normalizeUser(d.data()))
      const familyNameById = new Map(latestFamilies.map((f) => [f.id, f.name]))

      const plan = planBekiTransferAndUnassigned({
        families: latestFamilies,
        members: latestRawMembers.map((r) => r.normalized),
        targetFamilyId: BEKI_TARGET_FAMILY_ID,
      })

      const moveOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = []
      const rawById = new Map(latestRawMembers.map((r) => [r.id, r]))

      for (const item of plan) {
        const entry = rawById.get(item.memberId)
        if (!entry) continue
        const nextVersion = (typeof entry.raw.version === 'number' ? entry.raw.version : 1) + 1
        const prevFamName = item.previousFamilyId
          ? familyNameById.get(item.previousFamilyId) ?? null
          : null

        moveOps.push((b) =>
          b.update(doc(db, 'members', item.memberId), {
            familyId: item.familyId,
            version: nextVersion,
            updatedAt: serverTimestamp(),
            updatedBy: actor.uid,
          }),
        )

        const histId = makeId('mah')
        moveOps.push((b) =>
          b.set(doc(db, 'memberAssignmentHistory', histId), {
            id: histId,
            memberId: item.memberId,
            previousFamilyId: item.previousFamilyId,
            newFamilyId: item.familyId,
            previousFamilyName: prevFamName,
            newFamilyName: item.familyName,
            changedAt: serverTimestamp(),
            changedBy: actor.uid,
            changedByName: actor.displayName,
          }),
        )

        for (const user of latestUsers) {
          if (user.memberId !== item.memberId) continue
          moveOps.push((b) =>
            b.update(doc(db, 'users', user.uid), {
              memberFamilyId: item.familyId,
              parentFamilyIds: user.parentFamilyIds,
              updatedAt: serverTimestamp(),
            }),
          )
        }
      }

      const summary =
        plan.length > 0
          ? `Updated ${plan.length} family assignment(s): ${plan
              .map((p) => `${p.memberName} → ${p.familyName}`)
              .join(', ')}.`.slice(0, 390)
          : 'Verified Beki transfer and active member family balance.'

      moveOps.push((b) =>
        b.set(doc(db, 'auditLogs', rosterUpdateV2SentinelId), {
          id: rosterUpdateV2SentinelId,
          actorUid: actor.uid,
          actorEmail: actor.email,
          action: 'member.roster_update_v2',
          targetCollection: 'members',
          targetId: 'roster-v2',
          summary,
          createdAt: serverTimestamp(),
        }),
      )

      await commitOperationsInChunks(moveOps)
      if (plan.length > 0) {
        autoAssigned = [...autoAssigned, ...plan]
        const affectedFamilyIds = new Set<string>()
        for (const item of plan) {
          if (item.previousFamilyId) affectedFamilyIds.add(item.previousFamilyId)
          affectedFamilyIds.add(item.familyId)
        }
        await syncMemberPortalsFromFirestore(actor, {
          onlyMemberIds: plan.map((p) => p.memberId),
          onlyFamilyIds: Array.from(affectedFamilyIds),
        })
      }
    }

    // One-time roster deduplication: remove confirmed duplicate member records,
    // delete their stale portals/private docs, fix copied duplicate phone numbers,
    // and refresh affected family portals & parent contact lists.
    const dedupSentinelId = 'log_dedup_roster_v1'
    const dedupSnap = await getDoc(doc(db, 'auditLogs', dedupSentinelId))
    let dedupRemovedCount = 0
    let dedupChanged = false

    if (!dedupSnap.exists()) {
      const [
        latestMembersSnap,
        latestPrivateSnap,
        latestParentsSnap,
        latestPortalsSnap,
        latestUsersSnap,
      ] = await Promise.all([
        getDocs(collection(db, 'members')),
        getDocs(collection(db, 'memberPrivate')),
        getDocs(collection(db, 'familyParentAssignments')),
        getDocs(collection(db, 'memberPortals')),
        getDocs(collection(db, 'users')),
      ])

      const latestMembers = latestMembersSnap.docs.map((d) => normalizeMember(d.data()))
      const memberById = new Map(latestMembers.map((m) => [m.id, m]))
      const privateById: Record<string, string> = {}
      const existingPrivateDocIds = new Set<string>()
      for (const privDoc of latestPrivateSnap.docs) {
        existingPrivateDocIds.add(privDoc.id)
        const phone = privDoc.data().phoneNumber
        if (typeof phone === 'string' && phone.trim()) {
          privateById[privDoc.id] = phone.trim()
        }
      }
      const currentParentMemberIds = new Set<string>()
      for (const pDoc of latestParentsSnap.docs) {
        const pData = pDoc.data()
        if (pData.status === 'current' && typeof pData.memberId === 'string' && pData.memberId) {
          currentParentMemberIds.add(pData.memberId)
        }
      }
      const latestPortals = latestPortalsSnap.docs.map((d) => ({
        code: d.id,
        memberId: typeof d.data().memberId === 'string' ? d.data().memberId : '',
      }))
      const latestUsers = latestUsersSnap.docs.map((d) => normalizeUser(d.data()))

      const dedupPlan = planLiveRosterDeduplication({
        members: latestMembers,
        memberPrivateById: privateById,
        currentParentMemberIds,
        portals: latestPortals,
      })

      const dedupOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = []
      const survivingByDeletedId = new Map<string, string | null>()

      for (const item of dedupPlan.membersToDelete) {
        survivingByDeletedId.set(item.memberId, item.survivingMemberId)
        dedupOps.push((b) => b.delete(doc(db, 'members', item.memberId)))
        if (existingPrivateDocIds.has(item.memberId)) {
          dedupOps.push((b) => b.delete(doc(db, 'memberPrivate', item.memberId)))
        }
      }

      for (const code of dedupPlan.portalCodesToDelete) {
        if (isValidMemberCode(code)) {
          dedupOps.push((b) => b.delete(doc(db, 'memberPortals', code)))
        }
      }

      for (const user of latestUsers) {
        if (!user.memberId || !survivingByDeletedId.has(user.memberId)) continue
        const survivingId = survivingByDeletedId.get(user.memberId) ?? null
        const survivingMember = survivingId ? memberById.get(survivingId) ?? null : null
        dedupOps.push((b) =>
          b.update(doc(db, 'users', user.uid), {
            memberId: survivingMember?.id ?? null,
            memberFamilyId: survivingMember?.familyId ?? null,
            parentFamilyIds: user.parentFamilyIds,
            updatedAt: serverTimestamp(),
          }),
        )
      }

      for (const fix of dedupPlan.phoneUpdates) {
        if (fix.nextPhone && fix.nextPhone.trim().length > 0) {
          const cleanPhone = fix.nextPhone.trim().slice(0, 40)
          dedupOps.push((b) =>
            b.set(doc(db, 'memberPrivate', fix.memberId), {
              memberId: fix.memberId,
              phoneNumber: cleanPhone,
              updatedAt: serverTimestamp(),
              updatedBy: actor.uid,
            }),
          )
        } else if (existingPrivateDocIds.has(fix.memberId)) {
          dedupOps.push((b) => b.delete(doc(db, 'memberPrivate', fix.memberId)))
        }
      }

      const dedupSummary =
        dedupPlan.membersToDelete.length > 0 || dedupPlan.phoneUpdates.length > 0
          ? `Deduplicated roster: removed ${dedupPlan.membersToDelete.length} duplicate record(s) and fixed ${dedupPlan.phoneUpdates.length} duplicate phone(s).`.slice(
              0,
              390,
            )
          : 'Verified roster has zero duplicate member records or repeated phone numbers.'

      dedupOps.push((b) =>
        b.set(doc(db, 'auditLogs', dedupSentinelId), {
          id: dedupSentinelId,
          actorUid: actor.uid,
          actorEmail: actor.email,
          action: 'member.roster_deduplicated_v1',
          targetCollection: 'members',
          targetId: 'roster-dedup-v1',
          summary: dedupSummary,
          createdAt: serverTimestamp(),
        }),
      )

      await commitOperationsInChunks(dedupOps)
      dedupRemovedCount = dedupPlan.membersToDelete.length
      dedupChanged = dedupPlan.membersToDelete.length > 0 || dedupPlan.phoneUpdates.length > 0

      if (dedupChanged) {
        const survivingIds = dedupPlan.membersToDelete
          .map((d) => d.survivingMemberId)
          .filter((id): id is string => Boolean(id))
        const updatedPhoneIds = dedupPlan.phoneUpdates.map((p) => p.memberId)
        await syncMemberPortalsFromFirestore(actor, {
          onlyMemberIds: [...survivingIds, ...updatedPhoneIds],
          onlyFamilyIds: dedupPlan.affectedFamilyIds,
        })
      }
    }

    const allAutoAssigned = [...fenuAutoAssigned, ...autoAssigned]
    const totalRemovedCount = dedupRemovedCount + removeThreeRemovedCount

    if (syncResult) {
      return {
        ...syncResult,
        removedCount: syncResult.removedCount + totalRemovedCount,
        membersAdded: syncResult.membersAdded + fenuMembersAdded,
        phonesAdded: syncResult.phonesAdded + fenuPhonesAdded,
        autoAssigned: allAutoAssigned,
      }
    }

    const familyAvgSentinelId = 'log_family_avg_sync_v1'
    const parentContactsSentinelId = 'log_parent_children_contacts_v1'
    const [familyAvgSnap, parentContactsSnap] = await Promise.all([
      getDoc(doc(db, 'auditLogs', familyAvgSentinelId)),
      getDoc(doc(db, 'auditLogs', parentContactsSentinelId)),
    ])

    const needsCodeOrPortalSync =
      !familyAvgSnap.exists() ||
      !parentContactsSnap.exists() ||
      portalsSnap.size < membersSnap.size ||
      membersSnap.docs.some((d) => !isValidMemberCode(d.data().memberCode)) ||
      portalsSnap.docs.some((d) => typeof d.data().isFamilyParent !== 'boolean') ||
      portalsSnap.docs.some((d) => d.data().individualPoints === 0 && d.data().familyPoints === 0)

    if (needsCodeOrPortalSync) {
      await syncMemberPortalsFromFirestore(actor)
      if (!familyAvgSnap.exists() || !parentContactsSnap.exists()) {
        const logBatch = writeBatch(db)
        if (!familyAvgSnap.exists()) {
          logBatch.set(doc(db, 'auditLogs', familyAvgSentinelId), {
            id: familyAvgSentinelId,
            actorUid: actor.uid,
            actorEmail: actor.email,
            action: 'points.family_average_sync',
            targetCollection: 'memberPortals',
            targetId: 'all',
            summary: 'Updated member portals to display family average points.',
            createdAt: serverTimestamp(),
          })
        }
        if (!parentContactsSnap.exists()) {
          logBatch.set(doc(db, 'auditLogs', parentContactsSentinelId), {
            id: parentContactsSentinelId,
            actorUid: actor.uid,
            actorEmail: actor.email,
            action: 'portals.parent_children_contacts_sync',
            targetCollection: 'memberPortals',
            targetId: 'all',
            summary: 'Synced family parent portals with their guided children phone numbers.',
            createdAt: serverTimestamp(),
          })
        }
        await logBatch.commit()
      }
    }

    if (allAutoAssigned.length > 0 || dedupChanged || fenuChanged || removeThreeRemovedCount > 0) {
      return {
        removedCount: totalRemovedCount,
        familiesAdded: 0,
        membersAdded: fenuMembersAdded,
        parentsAdded: 0,
        phonesAdded: fenuPhonesAdded,
        semesterCreated: false,
        autoAssigned: allAutoAssigned,
      }
    }

    return null
  } catch (error) {
    if (isOfflineOrUnavailableError(error)) {
      return null
    }
    handleFirestoreError(error, OperationType.WRITE, 'love-share-2019-autosync')
  }
}

export async function importLoveShare2019DirectoryIntoFirestore(
  actor: ActorInfo,
): Promise<LoveShare2019ImportResult> {
  return purgeSyntheticSeedAndSyncLoveShare2019(actor)
}

export function buildBackupPayloadFromWorkspace(
  actor: ActorInfo,
  workspace: LeaderWorkspaceData,
): DepartmentBackupPayload {
  return {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    exportedBy: actor.email,
    projectId: FIREBASE_PROJECT_ID,
    databaseId: FIREBASE_DATABASE_ID,
    collections: {
      members: workspace.members,
      memberPrivate: Object.entries(workspace.memberPrivateMap).map(([memberId, phoneNumber]) => ({
        memberId,
        phoneNumber,
      })),
      families: workspace.families,
      familyParentAssignments: workspace.parentAssignments,
      memberAssignmentHistory: workspace.memberAssignmentHistory,
      parentAssignmentHistory: workspace.parentAssignmentHistory,
      competitionPolicies: workspace.competitionPolicies,
      semesters: workspace.semesters,
      activities: workspace.activities,
      participationRecords: workspace.participationRecords,
      pointTransactions: workspace.pointTransactions,
      users: workspace.users,
      auditLogs: workspace.auditLogs,
    },
  }
}

/**
 * Fetches full, unbounded collections directly from Firestore when exporting an
 * encrypted backup so bounded live dashboard listeners never truncate archival backups.
 */
export async function loadCompleteBackupPayloadFromFirestore(
  actor: ActorInfo,
): Promise<DepartmentBackupPayload> {
  try {
    const [
      membersSnap,
      memberPrivateSnap,
      familiesSnap,
      parentsSnap,
      mahSnap,
      pahSnap,
      policiesSnap,
      semestersSnap,
      activitiesSnap,
      participationSnap,
      pointTxSnap,
      usersSnap,
      auditSnap,
    ] = await Promise.all([
      getDocs(collection(db, 'members')),
      getDocs(collection(db, 'memberPrivate')),
      getDocs(collection(db, 'families')),
      getDocs(collection(db, 'familyParentAssignments')),
      getDocs(collection(db, 'memberAssignmentHistory')),
      getDocs(collection(db, 'parentAssignmentHistory')),
      getDocs(collection(db, 'competitionPolicies')),
      getDocs(collection(db, 'semesters')),
      getDocs(collection(db, 'activities')),
      getDocs(collection(db, 'participationRecords')),
      getDocs(collection(db, 'pointTransactions')),
      getDocs(collection(db, 'users')),
      getDocs(collection(db, 'auditLogs')),
    ])

    return {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      exportedBy: actor.email,
      projectId: FIREBASE_PROJECT_ID,
      databaseId: FIREBASE_DATABASE_ID,
      collections: {
        members: membersSnap.docs.map((d) => normalizeMember(d.data())),
        memberPrivate: memberPrivateSnap.docs
          .map((d) => ({
            memberId: d.id,
            phoneNumber: String(d.data().phoneNumber ?? '').trim(),
          }))
          .filter((entry) => entry.phoneNumber.length > 0),
        families: familiesSnap.docs.map((d) => normalizeFamily(d.data())),
        familyParentAssignments: parentsSnap.docs.map((d) => normalizeParentAssignment(d.data())),
        memberAssignmentHistory: mahSnap.docs.map((d) => {
          const raw = d.data()
          return {
            id: String(raw.id ?? d.id),
            memberId: String(raw.memberId ?? ''),
            previousFamilyId: typeof raw.previousFamilyId === 'string' ? raw.previousFamilyId : null,
            newFamilyId: typeof raw.newFamilyId === 'string' ? raw.newFamilyId : null,
            previousFamilyName: typeof raw.previousFamilyName === 'string' ? raw.previousFamilyName : null,
            newFamilyName: typeof raw.newFamilyName === 'string' ? raw.newFamilyName : null,
            changedAt: toIso(raw.changedAt),
            changedBy: String(raw.changedBy ?? ''),
            changedByName: String(raw.changedByName ?? ''),
          } satisfies MemberAssignmentHistoryDoc
        }),
        parentAssignmentHistory: pahSnap.docs.map((d) => {
          const raw = d.data()
          return {
            id: String(raw.id ?? d.id),
            assignmentId: String(raw.assignmentId ?? ''),
            familyId: String(raw.familyId ?? ''),
            familyName: String(raw.familyName ?? ''),
            memberId: typeof raw.memberId === 'string' ? raw.memberId : null,
            parentName: String(raw.parentName ?? ''),
            action: raw.action === 'ended' ? 'ended' : 'assigned',
            role: raw.role === 'mother' ? 'mother' : 'father',
            changedAt: toIso(raw.changedAt),
            changedBy: String(raw.changedBy ?? ''),
            changedByName: String(raw.changedByName ?? ''),
          } satisfies ParentAssignmentHistoryDoc
        }),
        competitionPolicies: policiesSnap.docs.map((d) => normalizePolicy(d.data())),
        semesters: semestersSnap.docs.map((d) => normalizeSemester(d.data())),
        activities: activitiesSnap.docs.map((d) => normalizeActivity(d.data())),
        participationRecords: participationSnap.docs.map((d) => normalizeParticipation(d.data())),
        pointTransactions: pointTxSnap.docs.map((d) => normalizePointTx(d.data())),
        users: usersSnap.docs.map((d) => normalizeUser(d.data())),
        auditLogs: auditSnap.docs.map((d) => normalizeAuditLog(d.data())),
      },
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'backup-export')
  }
}

/**
 * Loads the guaranteed latest live families, members, parent assignments, and semesters
 * directly from Firestore right before generating an ID Document / PDF / Word (.doc).
 * Flushes local pending writes briefly when online so brand-new edits are always included,
 * and falls back cleanly to local Firestore cache when offline.
 */
export async function loadLatestDirectorySnapshotFromFirestore(): Promise<{
  families: FamilyDoc[]
  members: MemberDoc[]
  parentAssignments: ParentAssignmentDoc[]
  semesters: SemesterDoc[]
}> {
  const fetchCollections = async (fromServer: boolean) => {
    const reader = fromServer ? getDocsFromServer : getDocs
    const [familiesSnap, membersSnap, parentsSnap, semestersSnap] = await Promise.all([
      reader(collection(db, 'families')),
      reader(collection(db, 'members')),
      reader(collection(db, 'familyParentAssignments')),
      reader(collection(db, 'semesters')),
    ])
    return {
      families: familiesSnap.docs
        .map((d) => normalizeFamily(d.data()))
        .sort((a, b) => a.name.localeCompare(b.name)),
      members: membersSnap.docs
        .map((d) => normalizeMember(d.data()))
        .sort((a, b) => a.fullName.localeCompare(b.fullName)),
      parentAssignments: parentsSnap.docs.map((d) => normalizeParentAssignment(d.data())),
      semesters: semestersSnap.docs
        .map((d) => normalizeSemester(d.data()))
        .sort((a, b) => b.startedAt.localeCompare(a.startedAt)),
    }
  }

  if (!isNavigatorOffline()) {
    try {
      let pendingSettled = false
      await Promise.race([
        waitForPendingWrites(db).then(() => {
          pendingSettled = true
        }),
        new Promise<void>((resolve) => setTimeout(resolve, 2500)),
      ])
      if (pendingSettled) {
        return await fetchCollections(true)
      }
    } catch {
      // Fall back to default Firestore cache+server merge below (includes local pending writes)
    }
  }

  return fetchCollections(false)
}

