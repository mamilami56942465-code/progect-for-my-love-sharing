import { useMemo, useState } from 'react'
import type { LeaderWorkspaceData, MemberCodePortalDoc } from '../firebase/types'
import { LOVE_SHARE_2019_GROUPS } from '../data/loveShare2019Directory'
import {
  allocateNextMemberCode,
  computeMemberPortalSnapshot,
  LOVE_SHARE_2019_CODE_MAP,
} from '../data/memberCodeModel'
import { LeaderShell, type LeaderTab } from './LeaderShell'
import { LeaderOverviewView } from './LeaderOverviewView'
import { LeaderMembersView } from './LeaderMembersView'
import { LeaderFamiliesView } from './LeaderFamiliesView'
import { LeaderActivitiesView } from './LeaderActivitiesView'
import { LeaderContinuityView } from './LeaderContinuityView'
import { CodeMemberProfileView } from './MemberPortalView'
import { AccessPendingScreen } from './AuthScreen'
import { FIREBASE_DATABASE_ID, FIREBASE_PROJECT_ID } from '../firebase/config'

export type PreviewRole = 'leader' | 'parent' | 'member-parent' | 'member' | 'unassigned' | 'pending'

function buildLoveSharePreviewWorkspace(): LeaderWorkspaceData {
  const now = '2026-10-12T08:00:00.000Z'
  const families = LOVE_SHARE_2019_GROUPS.map((g) => ({
    id: g.id,
    name: g.name,
    status: 'active' as const,
    version: 1,
    createdAt: now,
    updatedAt: now,
    updatedBy: 'preview-leader',
  }))
  const parentAssignments = LOVE_SHARE_2019_GROUPS.flatMap((g) =>
    g.parents.map((p) => ({
      id: p.id,
      familyId: g.id,
      memberId: p.memberId,
      parentUserId: null,
      parentName: p.parentName,
      role: p.role,
      status: 'current' as const,
      assignedAt: now,
      assignedBy: 'preview-leader',
      endedAt: null,
      endedBy: null,
    })),
  )
  const members = LOVE_SHARE_2019_GROUPS.flatMap((g) =>
    g.members.map((m) => ({
      id: m.id,
      fullName: m.fullName,
      status: 'active' as const,
      familyId: g.id,
      memberCode: LOVE_SHARE_2019_CODE_MAP[m.id] ?? null,
      photoDataUrl: null,
      version: 1,
      createdAt: now,
      updatedAt: now,
      updatedBy: 'preview-leader',
    })),
  )
  const memberPrivateMap: Record<string, string> = {}
  for (const g of LOVE_SHARE_2019_GROUPS) {
    for (const m of g.members) {
      if (m.phoneNumber) memberPrivateMap[m.id] = m.phoneNumber
    }
  }

  const g1 = LOVE_SHARE_2019_GROUPS[0]
  return {
    members,
    memberPrivateMap,
    families,
    parentAssignments,
    memberAssignmentHistory: [],
    parentAssignmentHistory: [],
    competitionPolicies: [],
    semesters: [
      {
        id: 'sem-love-share-2019',
        name: 'Love Share 2019',
        startDate: '2026-09-14',
        endDate: null,
        status: 'active',
        policyId: null,
        policyVersion: null,
        policySnapshot: null,
        startedAt: now,
        closedAt: null,
        finalFamilySnapshots: null,
        recognitionRecords: [],
        createdBy: 'preview-leader',
      },
    ],
    activities: [
      {
        id: 'act-weekly-1',
        name: 'Weekly Fellowship',
        category: 'department-program',
        date: '2026-10-10',
        time: '16:00',
        semesterId: 'sem-love-share-2019',
        familyId: null,
        participationRequirement: 'expected',
        createdAt: now,
        createdBy: 'preview-leader',
      },
      {
        id: 'act-g1-meet',
        name: 'Group 1 Prayer & Sharing',
        category: 'family-meeting',
        date: '2026-10-14',
        time: '17:30',
        semesterId: 'sem-love-share-2019',
        familyId: g1.id,
        participationRequirement: 'expected',
        createdAt: now,
        createdBy: 'preview-leader',
      },
      {
        id: 'act-care-visit',
        name: 'Campus Hospitality Visit',
        category: 'service-teamwork',
        date: '2026-10-18',
        time: '15:00',
        semesterId: 'sem-love-share-2019',
        familyId: null,
        participationRequirement: 'optional',
        createdAt: now,
        createdBy: 'preview-leader',
      },
    ],
    participationRecords: [
      {
        id: 'part-1',
        activityId: 'act-weekly-1',
        semesterId: 'sem-love-share-2019',
        memberId: g1.members[1].id,
        memberName: g1.members[1].fullName,
        familyIdAtTime: g1.id,
        status: 'participated-on-time',
        recordedAt: now,
        recordedBy: 'preview-leader',
        recordedByName: 'Admin',
        revisions: [],
      },
      {
        id: 'part-2',
        activityId: 'act-g1-meet',
        semesterId: 'sem-love-share-2019',
        memberId: g1.members[1].id,
        memberName: g1.members[1].fullName,
        familyIdAtTime: g1.id,
        status: 'participated',
        recordedAt: now,
        recordedBy: 'preview-leader',
        recordedByName: 'Admin',
        revisions: [],
      },
    ],
    pointTransactions: [
      {
        id: 'tx-1',
        semesterId: 'sem-love-share-2019',
        policyVersion: null,
        activityId: 'act-weekly-1',
        participationId: 'part-1',
        category: 'department-program',
        memberId: g1.members[1].id,
        familyIdAtTime: g1.id,
        amount: 12,
        source: 'service-contribution',
        reversesTransactionId: null,
        reason: 'Hospitality coordination',
        recordedAt: now,
        recordedBy: 'preview-leader',
        recordedByName: 'Admin',
      },
      {
        id: 'tx-2',
        semesterId: 'sem-love-share-2019',
        policyVersion: null,
        activityId: null,
        participationId: null,
        category: 'team-contribution',
        memberId: g1.members[2].id,
        familyIdAtTime: g1.id,
        amount: 34,
        source: 'team-contribution',
        reversesTransactionId: null,
        reason: 'Group 1 service outreach',
        recordedAt: now,
        recordedBy: 'preview-leader',
        recordedByName: 'Admin',
      },
    ],
    users: [
      {
        uid: 'preview-leader',
        email: 'admin@preview.local',
        displayName: 'Department Admin',
        status: 'active',
        isLeader: true,
        memberId: null,
        memberFamilyId: null,
        parentFamilyIds: [],
        claimedInvitationId: null,
        createdAt: now,
        updatedAt: now,
      },
    ],
    invitations: [],
    auditLogs: [
      {
        id: 'log-1',
        actorUid: 'preview-leader',
        actorEmail: 'admin@preview.local',
        action: 'directory.synced',
        targetCollection: 'families',
        targetId: 'love-share-2019',
        summary: 'Synced 97 members across 9 families',
        createdAt: now,
      },
    ],
  }
}

export function PreviewWorkbench({ role }: { role: PreviewRole }) {
  const initialData = useMemo<LeaderWorkspaceData>(() => buildLoveSharePreviewWorkspace(), [])
  const [workspace, setWorkspace] = useState<LeaderWorkspaceData>(initialData)
  const [activeTab, setActiveTab] = useState<LeaderTab>('overview')
  const [feedback, setFeedback] = useState('')
  const [previewPhoto, setPreviewPhoto] = useState<string | null>(null)

  if (role === 'pending') {
    return (
      <AccessPendingScreen
        email="new-admin@preview.local"
        emailVerified={true}
        profile={null}
        onClaimInvitation={async () => {}}
        onSignOut={async () => {}}
      />
    )
  }

  if (role !== 'leader') {
    const member = workspace.members[1]
    const portalSnapshot: MemberCodePortalDoc = computeMemberPortalSnapshot({
      member,
      code: member.memberCode ?? '102',
      existingPhotoDataUrl: previewPhoto,
      families: workspace.families,
      members: workspace.members,
      parentAssignments: workspace.parentAssignments,
      activities: workspace.activities,
      participationRecords: workspace.participationRecords,
      pointTransactions: workspace.pointTransactions,
      activeSemesterId: workspace.semesters[0]?.id ?? null,
      approvedPolicy: null,
    })

    return (
      <CodeMemberProfileView
        portal={portalSnapshot}
        onUpdatePhoto={async (url) => setPreviewPhoto(url)}
        onSignOut={() => {}}
      />
    )
  }

  return (
    <LeaderShell
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      leaderName="Department Admin"
      leaderEmail="admin@preview.local"
      feedback={feedback}
      onDismissFeedback={() => setFeedback('')}
      onSignOut={async () => {}}
    >
      {activeTab === 'overview' ? (
        <LeaderOverviewView workspace={workspace} onNavigate={setActiveTab} />
      ) : null}
      {activeTab === 'members' ? (
        <LeaderMembersView
          workspace={workspace}
          onAddMember={async ({ fullName, phoneNumber }) => {
            const id = `mem-${Date.now()}`
            const nextCode = allocateNextMemberCode(workspace.members.map((m) => m.memberCode))
            setWorkspace((prev) => ({
              ...prev,
              members: [
                {
                  id,
                  fullName: fullName.trim(),
                  status: 'active',
                  familyId: null,
                  memberCode: nextCode,
                  photoDataUrl: null,
                  version: 1,
                  createdAt: new Date().toISOString(),
                  updatedAt: new Date().toISOString(),
                  updatedBy: 'preview-leader',
                },
                ...prev.members,
              ],
              memberPrivateMap: phoneNumber.trim()
                ? { ...prev.memberPrivateMap, [id]: phoneNumber.trim() }
                : prev.memberPrivateMap,
            }))
            setFeedback(`Added ${fullName.trim()} (#${nextCode}).`)
          }}
          onUpdateMember={async ({ memberId, fullName, phoneNumber, status }) => {
            setWorkspace((prev) => ({
              ...prev,
              members: prev.members.map((m) =>
                m.id === memberId
                  ? {
                      ...m,
                      fullName: fullName.trim(),
                      status,
                      familyId: status === 'inactive' ? null : m.familyId,
                    }
                  : m,
              ),
              memberPrivateMap: {
                ...prev.memberPrivateMap,
                [memberId]: phoneNumber.trim(),
              },
            }))
            setFeedback(`Saved ${fullName.trim()}.`)
          }}
        />
      ) : null}
      {activeTab === 'families' ? (
        <LeaderFamiliesView
          workspace={workspace}
          onCreateFamily={async (name) => {
            setWorkspace((prev) => ({
              ...prev,
              families: [
                ...prev.families,
                {
                  id: `fam-${Date.now()}`,
                  name: name.trim(),
                  status: 'active',
                  version: 1,
                  createdAt: new Date().toISOString(),
                  updatedAt: new Date().toISOString(),
                  updatedBy: 'preview-leader',
                },
              ],
            }))
            setFeedback(`Created ${name.trim()}.`)
          }}
          onRenameFamily={async (family, name) => {
            setWorkspace((prev) => ({
              ...prev,
              families: prev.families.map((f) =>
                f.id === family.id ? { ...f, name: name.trim() } : f,
              ),
            }))
            setFeedback(`Renamed to ${name.trim()}.`)
          }}
          onArchiveFamily={async (familyId) => {
            setWorkspace((prev) => ({
              ...prev,
              families: prev.families.map((f) =>
                f.id === familyId ? { ...f, status: 'archived' } : f,
              ),
            }))
            setFeedback('Family archived.')
          }}
          onAssignMember={async (memberId, familyId) => {
            setWorkspace((prev) => ({
              ...prev,
              members: prev.members.map((m) => (m.id === memberId ? { ...m, familyId } : m)),
            }))
            setFeedback('Updated.')
          }}
          onAssignParent={async ({ familyId, memberId, role: parentRole }) => {
            const member = workspace.members.find((m) => m.id === memberId)
            if (!member) return
            setWorkspace((prev) => ({
              ...prev,
              parentAssignments: [
                ...prev.parentAssignments,
                {
                  id: `par-${Date.now()}`,
                  familyId,
                  memberId,
                  parentUserId: null,
                  parentName: member.fullName,
                  role: parentRole,
                  status: 'current',
                  assignedAt: new Date().toISOString(),
                  assignedBy: 'preview-leader',
                  endedAt: null,
                  endedBy: null,
                },
              ],
            }))
            setFeedback('Parent assigned.')
          }}
          onEndParent={async (assignmentId) => {
            setWorkspace((prev) => ({
              ...prev,
              parentAssignments: prev.parentAssignments.map((p) =>
                p.id === assignmentId ? { ...p, status: 'ended' } : p,
              ),
            }))
            setFeedback('Parent ended.')
          }}
        />
      ) : null}
      {activeTab === 'activities' ? (
        <LeaderActivitiesView
          workspace={workspace}
          onStartSemester={async ({ name, startDate }) => {
            setWorkspace((prev) => ({
              ...prev,
              semesters: [
                {
                  id: `sem-${Date.now()}`,
                  name,
                  startDate,
                  endDate: null,
                  status: 'active',
                  policyId: null,
                  policyVersion: null,
                  policySnapshot: null,
                  startedAt: new Date().toISOString(),
                  closedAt: null,
                  finalFamilySnapshots: null,
                  recognitionRecords: [],
                  createdBy: 'preview-leader',
                },
                ...prev.semesters,
              ],
            }))
            setFeedback(`Started ${name}.`)
          }}
          onCloseSemester={async (sem, endDate) => {
            setWorkspace((prev) => ({
              ...prev,
              semesters: prev.semesters.map((s) =>
                s.id === sem.id ? { ...s, status: 'closed', endDate } : s,
              ),
            }))
            setFeedback(`Closed ${sem.name}.`)
          }}
          onSavePolicy={async (pol) => {
            const nextVer = workspace.competitionPolicies.length + 1
            setWorkspace((prev) => ({
              ...prev,
              competitionPolicies: [
                {
                  id: `pol-${Date.now()}`,
                  version: nextVer,
                  name: pol.name,
                  status: pol.approveImmediately ? 'approved' : 'draft',
                  startingPoints: pol.startingPoints,
                  comparisonMethod: pol.comparisonMethod,
                  pointsByStatus: pol.pointsByStatus,
                  allowManualAdjustments: pol.allowManualAdjustments,
                  notes: pol.notes,
                  approvedBy: pol.approveImmediately ? 'preview-leader' : null,
                  approvedAt: pol.approveImmediately ? new Date().toISOString() : null,
                  createdAt: new Date().toISOString(),
                  updatedAt: new Date().toISOString(),
                },
                ...prev.competitionPolicies,
              ],
            }))
            setFeedback('Policy saved.')
          }}
          onCreateActivity={async (act) => {
            setWorkspace((prev) => ({
              ...prev,
              activities: [
                {
                  id: `act-${Date.now()}`,
                  ...act,
                  createdAt: new Date().toISOString(),
                  createdBy: 'preview-leader',
                },
                ...prev.activities,
              ],
            }))
            setFeedback(`Created ${act.name}.`)
          }}
          onRecordParticipation={async ({ activity, member, status }) => {
            setWorkspace((prev) => {
              const idx = prev.participationRecords.findIndex(
                (r) => r.activityId === activity.id && r.memberId === member.id,
              )
              if (idx >= 0) {
                const updated = [...prev.participationRecords]
                updated[idx] = { ...updated[idx], status }
                return { ...prev, participationRecords: updated }
              }
              return {
                ...prev,
                participationRecords: [
                  ...prev.participationRecords,
                  {
                    id: `part-${Date.now()}-${member.id}`,
                    activityId: activity.id,
                    semesterId: activity.semesterId,
                    memberId: member.id,
                    memberName: member.fullName,
                    familyIdAtTime: member.familyId,
                    status,
                    recordedAt: new Date().toISOString(),
                    recordedBy: 'preview-leader',
                    recordedByName: 'Admin',
                    revisions: [],
                  },
                ],
              }
            })
          }}
          onRecordPointTx={async (tx) => {
            setWorkspace((prev) => ({
              ...prev,
              pointTransactions: [
                {
                  id: `tx-${Date.now()}`,
                  policyVersion: null,
                  activityId: null,
                  participationId: null,
                  reversesTransactionId: null,
                  recordedAt: new Date().toISOString(),
                  recordedBy: 'preview-leader',
                  recordedByName: 'Admin',
                  ...tx,
                },
                ...prev.pointTransactions,
              ],
            }))
            setFeedback('Points recorded.')
          }}
          onReverseTx={async (original, reason) => {
            setWorkspace((prev) => ({
              ...prev,
              pointTransactions: [
                {
                  ...original,
                  id: `txrev-${Date.now()}`,
                  amount: -original.amount,
                  source: 'reversal',
                  reversesTransactionId: original.id,
                  reason,
                  recordedAt: new Date().toISOString(),
                },
                ...prev.pointTransactions,
              ],
            }))
            setFeedback('Reversed.')
          }}
        />
      ) : null}
      {activeTab === 'continuity' ? (
        <LeaderContinuityView
          workspace={workspace}
          currentUid="preview-leader"
          onCreateInvitation={async () => ({
            rawCode: 'LS-DEMO01-DEMO02',
            codeHash: 'preview-hash',
            expiresAt: new Date(Date.now() + 86400_000).toISOString(),
          })}
          onUpdateUserAccess={async ({ targetUser, status, isLeader, memberId }) => {
            setWorkspace((prev) => ({
              ...prev,
              users: prev.users.map((u) =>
                u.uid === targetUser.uid ? { ...u, status, isLeader, memberId } : u,
              ),
            }))
            setFeedback('Updated.')
          }}
          onBuildBackupPayload={() => ({
            schemaVersion: 1,
            exportedAt: new Date().toISOString(),
            exportedBy: 'admin@preview.local',
            projectId: FIREBASE_PROJECT_ID,
            databaseId: FIREBASE_DATABASE_ID,
            collections: {
              members: workspace.members,
              memberPrivate: Object.entries(workspace.memberPrivateMap).map(
                ([memberId, phoneNumber]) => ({ memberId, phoneNumber }),
              ),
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
          })}
        />
      ) : null}
    </LeaderShell>
  )
}
