import test from 'node:test'
import assert from 'node:assert/strict'
import {
  calculateFairFamilyScores,
  canArchiveFamily,
  createReversalTransaction,
  evaluatePermissionMatrix,
  isPolicyConfigured,
  validateActivityInput,
  type CompetitionPolicy,
  type RoleContext,
} from '../src/data/competitionPolicy.ts'
import { isValidCalendarDate } from '../src/data/dateUtils.ts'
import {
  decryptBackupPayload,
  encryptBackupPayload,
  verifyBackupIntegrity,
} from '../src/data/backupCrypto.ts'
import { buildSyntheticDepartmentDataset } from '../src/data/syntheticSeed.ts'

test('Date validation rejects impossible dates and accepts valid leap days', () => {
  assert.equal(isValidCalendarDate('2026-02-31'), false)
  assert.equal(isValidCalendarDate('2026-02-29'), false)
  assert.equal(isValidCalendarDate('2028-02-29'), true)
  assert.notEqual(
    validateActivityInput({
      name: 'Invalid Date Activity',
      category: 'department-program',
      date: '2026-02-31',
      familyId: null,
    }),
    null,
  )
})

test('Competition policy stays Not configured until explicitly approved and preserves familyIdAtTime', () => {
  const dataset = buildSyntheticDepartmentDataset()
  assert.equal(isPolicyConfigured(dataset.competitionPolicies[0]), false)

  const unconfigured = calculateFairFamilyScores({
    policy: dataset.competitionPolicies[0],
    semesterId: 'sem-2026-s1',
    families: dataset.families,
    members: dataset.members,
    participationRecords: dataset.participationRecords,
    transactions: dataset.pointTransactions,
  })
  assert.equal(unconfigured.configured, false)

  const approved: CompetitionPolicy = {
    ...dataset.competitionPolicies[0],
    status: 'approved',
    comparisonMethod: 'per-eligible-member-average',
    approvedBy: 'leader-1',
    approvedAt: '2026-09-15T08:00:00.000Z',
  }
  assert.equal(isPolicyConfigured(approved), true)

  const tx = dataset.pointTransactions[0]
  const reversal = createReversalTransaction({
    id: 'tx-rev-1',
    original: tx,
    reason: 'Correcting pilot entry',
    recordedAt: '2026-10-05T10:00:00.000Z',
    recordedBy: 'leader-1',
    recordedByName: 'Leader',
  })
  assert.equal(reversal.amount, -tx.amount)
  assert.equal(reversal.familyIdAtTime, tx.familyIdAtTime)
})

test('Family archive guard and RBAC matrix enforce strict data isolation', () => {
  assert.equal(
    canArchiveFamily({
      familyId: 'fam-grace',
      members: [{ status: 'active', familyId: 'fam-grace' }],
      parentAssignments: [],
    }).allowed,
    false,
  )

  const unverifiedEmailLeader: RoleContext = {
    authenticated: true,
    emailVerified: false,
    status: 'active',
    isLeader: true,
    memberId: null,
    memberFamilyId: null,
    parentFamilyIds: [],
  }
  assert.equal(
    evaluatePermissionMatrix(unverifiedEmailLeader, { type: 'read-member-private', memberId: 'm1' }),
    false,
  )

  const familyParent: RoleContext = {
    authenticated: true,
    emailVerified: true,
    status: 'active',
    isLeader: false,
    memberId: 'syn-mem-001',
    memberFamilyId: 'fam-grace',
    parentFamilyIds: ['fam-hope'],
  }
  assert.equal(
    evaluatePermissionMatrix(familyParent, { type: 'read-member-private', memberId: 'syn-mem-001' }),
    false,
  )
  assert.equal(
    evaluatePermissionMatrix(familyParent, { type: 'read-family', familyId: 'fam-hope' }),
    true,
  )
  assert.equal(
    evaluatePermissionMatrix(familyParent, { type: 'read-family', familyId: 'fam-peace' }),
    false,
  )
})

test('Encrypted backup round-trip verifies integrity without data loss', async () => {
  const dataset = buildSyntheticDepartmentDataset()
  const envelope = await encryptBackupPayload(
    {
      schemaVersion: 1,
      exportedAt: '2026-10-05T08:00:00.000Z',
      exportedBy: 'leader@synthetic.local',
      projectId: 'emerald-sphere-cg33w',
      databaseId: 'ai-studio-test',
      collections: {
        ...dataset,
        users: [],
      },
    },
    'AMUECSF-Handover-Key-2026!',
  )
  const decrypted = await decryptBackupPayload(envelope, 'AMUECSF-Handover-Key-2026!')
  const report = verifyBackupIntegrity(decrypted)
  assert.equal(report.valid, true)
  assert.equal(report.counts.members, 100)
})

import {
  allocateNextMemberCode,
  buildPrintableIdDocumentHtml,
  getLoveShare2019CodeMap,
} from '../src/data/memberCodeModel.ts'
import { LOVE_SHARE_2019_RETIRED_DUPLICATE_MAP } from '../src/data/loveShare2019Directory.ts'

test('3-digit member codes are unique across all 99 directory members and exclude phones in printable ID sheet', () => {
  const codeMap = getLoveShare2019CodeMap()
  const codes = Object.values(codeMap)
  const retired = Object.values(LOVE_SHARE_2019_RETIRED_DUPLICATE_MAP).map((r) => r.retiredCode)
  assert.equal(codes.length, 99)
  assert.equal(new Set(codes).size, 99)
  assert.equal(codeMap['ls2019-mem-g2-09'], '179')
  assert.equal(codeMap['ls2019-mem-g9-09'], '202')
  assert.equal(codeMap['ls2019-mem-g2-10'], '203')
  assert.equal(allocateNextMemberCode([...codes, ...retired]), '204')

  const html = buildPrintableIdDocumentHtml({
    title: 'Member IDs',
    generatedDate: '2026-12-02',
    groups: [
      {
        familyName: 'Group 1 (Habte & Tade)',
        parentsLabel: 'Habte · Tade',
        members: [{ code: '101', fullName: 'Thoone (Batch 18)' }],
      },
    ],
  })
  assert.equal(html.includes('101'), true)
  assert.equal(html.includes('0912256511'), false)
})

import {
  computeFamilyAveragePoints,
  computeMemberPointsBalance,
  DEFAULT_MEMBER_STARTING_POINTS,
} from '../src/data/competitionPolicy.ts'

test('Every member starts at the 50-point constant and moves up or down with activity transactions', () => {
  assert.equal(DEFAULT_MEMBER_STARTING_POINTS, 50)
  assert.equal(
    computeMemberPointsBalance({
      memberId: 'm1',
      transactions: [],
      activeSemesterId: 'sem-1',
    }),
    50,
  )
  assert.equal(
    computeMemberPointsBalance({
      memberId: 'm1',
      activeSemesterId: 'sem-1',
      transactions: [
        {
          id: 'tx-1',
          semesterId: 'sem-1',
          policyVersion: 1,
          activityId: null,
          participationId: null,
          category: 'department-program',
          memberId: 'm1',
          familyIdAtTime: 'ls2019-fam-1',
          amount: 4,
          source: 'participation',
          reversesTransactionId: null,
          reason: 'Attended',
          recordedAt: '2026-10-01T10:00:00Z',
          recordedBy: 'leader',
          recordedByName: 'Leader',
        },
        {
          id: 'tx-2',
          semesterId: 'sem-1',
          policyVersion: 1,
          activityId: null,
          participationId: null,
          category: 'department-program',
          memberId: 'm1',
          familyIdAtTime: 'ls2019-fam-1',
          amount: -7,
          source: 'participation',
          reversesTransactionId: null,
          reason: 'Missed session',
          recordedAt: '2026-10-02T10:00:00Z',
          recordedBy: 'leader',
          recordedByName: 'Leader',
        },
      ],
    }),
    47,
  )
})

test('Family points equals the average of all active family members points', () => {
  const members = [
    { id: 'm1', status: 'active' as const, familyId: 'fam-1' },
    { id: 'm2', status: 'active' as const, familyId: 'fam-1' },
    { id: 'm3', status: 'active' as const, familyId: 'fam-1' },
    { id: 'm4', status: 'active' as const, familyId: 'fam-1' },
  ]
  assert.equal(
    computeFamilyAveragePoints({
      familyId: 'fam-1',
      members,
      transactions: [],
      activeSemesterId: 'sem-1',
    }),
    50,
  )
  assert.equal(
    computeFamilyAveragePoints({
      familyId: 'fam-1',
      members,
      activeSemesterId: 'sem-1',
      transactions: [
        {
          id: 'tx-avg-1',
          semesterId: 'sem-1',
          policyVersion: 1,
          activityId: null,
          participationId: null,
          category: 'service-teamwork',
          memberId: 'm1',
          familyIdAtTime: 'fam-1',
          amount: 12,
          source: 'service-contribution',
          reversesTransactionId: null,
          reason: 'Team leadership',
          recordedAt: '2026-10-03T10:00:00Z',
          recordedBy: 'leader',
          recordedByName: 'Leader',
        },
      ],
    }),
    53,
  )
})

import {
  findNewTaskNotifications,
  getActivityTimingLabel,
  partitionMemberFeedActivities,
} from '../src/data/taskFeed.ts'
import { computeMemberPortalSnapshot } from '../src/data/memberCodeModel.ts'

test('Task validation accepts weekly plan details and optional family targeting across categories', () => {
  const activeFamilies = new Set(['fam-1', 'fam-2'])
  assert.equal(
    validateActivityInput({
      name: 'Friday Outreach Prep',
      description: 'Meet at Main Hall B at 4:00 PM with prayer cards.',
      category: 'service-teamwork',
      date: '2026-10-15',
      time: '16:00',
      familyId: 'fam-1',
      activeFamilyIds: activeFamilies,
    }),
    null,
  )
  assert.notEqual(
    validateActivityInput({
      name: 'Too Long Details',
      description: 'x'.repeat(1001),
      category: 'department-program',
      date: '2026-10-15',
      familyId: null,
      activeFamilyIds: activeFamilies,
    }),
    null,
  )
  assert.notEqual(
    validateActivityInput({
      name: 'Archived Family Task',
      category: 'service-teamwork',
      date: '2026-10-15',
      familyId: 'fam-archived',
      activeFamilyIds: activeFamilies,
    }),
    null,
  )
})

test('Weekly feed partitions upcoming tasks soonest-first and detects newly assigned task notifications', () => {
  const today = '2026-10-12'
  assert.equal(getActivityTimingLabel('2026-10-12', today), 'Today')
  assert.equal(getActivityTimingLabel('2026-10-13', today), 'Tomorrow')
  assert.equal(getActivityTimingLabel('2026-10-16', today), 'This week')
  assert.equal(getActivityTimingLabel('2026-10-10', today), null)

  const snapshot = computeMemberPortalSnapshot({
    member: { id: 'm1', fullName: 'Hana Tesfaye', status: 'active', familyId: 'fam-1' },
    code: '101',
    families: [{ id: 'fam-1', name: 'Group 1', status: 'active' }],
    members: [{ id: 'm1', fullName: 'Hana Tesfaye', status: 'active', familyId: 'fam-1' }],
    parentAssignments: [],
    activities: [
      {
        id: 'act-past',
        name: 'Past Gathering',
        description: 'Recap notes',
        category: 'department-program',
        date: '2026-10-08',
        time: '16:00',
        semesterId: 'sem-1',
        familyId: null,
        participationRequirement: 'expected',
        createdAt: '2026-10-01T00:00:00Z',
        createdBy: 'leader',
      },
      {
        id: 'act-next-week',
        name: 'Campus Service',
        description: 'Meet at main gate',
        category: 'service-teamwork',
        date: '2026-10-18',
        time: '15:00',
        semesterId: 'sem-1',
        familyId: null,
        participationRequirement: 'optional',
        createdAt: '2026-10-12T00:00:00Z',
        createdBy: 'leader',
      },
      {
        id: 'act-soonest',
        name: 'Group 1 Prayer',
        description: 'Bring prayer requests',
        category: 'family-meeting',
        date: '2026-10-14',
        time: '17:30',
        semesterId: 'sem-1',
        familyId: 'fam-1',
        participationRequirement: 'expected',
        createdAt: '2026-10-12T00:00:00Z',
        createdBy: 'leader',
      },
    ],
    participationRecords: [],
    pointTransactions: [],
    activeSemesterId: 'sem-1',
    approvedPolicy: null,
  })

  const { weeklyAndUpcoming, past } = partitionMemberFeedActivities(snapshot.activities, today)
  assert.deepEqual(
    weeklyAndUpcoming.map((a) => a.activityId),
    ['act-soonest', 'act-next-week'],
  )
  assert.deepEqual(
    past.map((a) => a.activityId),
    ['act-past'],
  )
  assert.equal(weeklyAndUpcoming[0].description, 'Bring prayer requests')
  assert.equal(weeklyAndUpcoming[0].scopeLabel, 'Group 1')

  // First visit alerts on upcoming uncompleted tasks
  const firstVisitAlerts = findNewTaskNotifications({
    activities: snapshot.activities,
    seenIds: null,
    todayIso: today,
  })
  assert.deepEqual(
    firstVisitAlerts.map((a) => a.activityId),
    ['act-soonest', 'act-next-week'],
  )

  // Returning visit alerts only on tasks not yet seen
  const returningAlerts = findNewTaskNotifications({
    activities: snapshot.activities,
    seenIds: new Set(['act-past', 'act-soonest']),
    todayIso: today,
  })
  assert.deepEqual(
    returningAlerts.map((a) => a.activityId),
    ['act-next-week'],
  )
})

test('Family parents receive their children phone numbers on portal login while regular members never receive phone numbers', () => {
  const members = [
    { id: 'p-father', fullName: 'Habte', status: 'active' as const, familyId: 'fam-1', memberCode: '180' },
    { id: 'p-mother', fullName: 'Tade', status: 'active' as const, familyId: 'fam-1', memberCode: '181' },
    { id: 'c-1', fullName: 'Thoone', status: 'active' as const, familyId: 'fam-1', memberCode: '101' },
    { id: 'c-2', fullName: 'Tinsae', status: 'active' as const, familyId: 'fam-1', memberCode: '102' },
    { id: 'other-1', fullName: 'Other Family Student', status: 'active' as const, familyId: 'fam-2', memberCode: '110' },
  ]
  const families = [
    { id: 'fam-1', name: 'Group 1 (Habte & Tade)', status: 'active' as const },
    { id: 'fam-2', name: 'Group 2', status: 'active' as const },
  ]
  const parentAssignments = [
    { familyId: 'fam-1', memberId: 'p-father', parentName: 'Habte', role: 'father' as const, status: 'current' as const },
    { familyId: 'fam-1', memberId: 'p-mother', parentName: 'Tade', role: 'mother' as const, status: 'current' as const },
  ]
  const memberPrivateMap = {
    'p-father': '0911111111',
    'p-mother': '0922222222',
    'c-1': '0912256511',
    'c-2': '0933333333',
    'other-1': '0999999999',
  }

  const parentPortal = computeMemberPortalSnapshot({
    member: members[0],
    code: '180',
    families,
    members,
    parentAssignments,
    memberPrivateMap,
    activities: [],
    participationRecords: [],
    pointTransactions: [],
    activeSemesterId: 'sem-1',
    approvedPolicy: null,
  })
  assert.equal(parentPortal.isFamilyParent, true)
  assert.equal(parentPortal.parentRole, 'father')
  assert.equal(parentPortal.childrenContacts?.length, 3) // 2 children + 1 co-parent; excludes self & other family
  const childIds = (parentPortal.childrenContacts ?? []).filter((c) => !c.isCoParent).map((c) => c.memberId)
  assert.deepEqual(childIds, ['c-1', 'c-2'])
  assert.equal(parentPortal.childrenContacts?.find((c) => c.memberId === 'c-1')?.phoneNumber, '0912256511')
  assert.equal(parentPortal.childrenContacts?.find((c) => c.memberId === 'p-mother')?.isCoParent, true)
  assert.equal(parentPortal.childrenContacts?.some((c) => c.memberId === 'other-1'), false)

  const childPortal = computeMemberPortalSnapshot({
    member: members[2],
    code: '101',
    families,
    members,
    parentAssignments,
    memberPrivateMap,
    activities: [],
    participationRecords: [],
    pointTransactions: [],
    activeSemesterId: 'sem-1',
    approvedPolicy: null,
  })
  assert.equal(childPortal.isFamilyParent, false)
  assert.equal(childPortal.parentRole, null)
  assert.deepEqual(childPortal.childrenContacts, [])
})

import {
  extractPrimaryPhoneForDial,
  hasPortalSnapshotChanged,
  parsePhoneNumbers,
} from '../src/data/memberCodeModel.ts'

test('Dual phone numbers parse cleanly so Call/Text links dial only the primary number', () => {
  assert.equal(extractPrimaryPhoneForDial('+251707197595 / 0908093897'), '+251707197595')
  assert.equal(extractPrimaryPhoneForDial('0964953062 / 0994151598'), '0964953062')
  assert.equal(extractPrimaryPhoneForDial('0912 25 65 11'), '0912256511')
  assert.equal(extractPrimaryPhoneForDial(''), '')

  const dual = parsePhoneNumbers('+251707197595 / 0908093897')
  assert.equal(dual.length, 2)
  assert.equal(dual[0].href, '+251707197595')
  assert.equal(dual[1].href, '0908093897')
})

test('Portal snapshot diff detects unchanged vs changed portals so 95+ user syncs skip no-op writes', () => {
  const baseSnapshot = computeMemberPortalSnapshot({
    member: { id: 'm1', fullName: 'Hana Tesfaye', status: 'active', familyId: 'fam-1', memberCode: '101' },
    code: '101',
    families: [{ id: 'fam-1', name: 'Group 1', status: 'active' }],
    members: [{ id: 'm1', fullName: 'Hana Tesfaye', status: 'active', familyId: 'fam-1', memberCode: '101' }],
    parentAssignments: [],
    activities: [],
    participationRecords: [],
    pointTransactions: [],
    activeSemesterId: 'sem-1',
    approvedPolicy: null,
    updatedAt: '2026-12-01T00:00:00Z',
  })

  const existingRaw: Record<string, unknown> = {
    ...baseSnapshot,
    updatedAt: '2026-11-01T00:00:00Z',
  }

  // Only updatedAt differs -> should NOT trigger a Firestore write
  assert.equal(hasPortalSnapshotChanged(existingRaw, baseSnapshot), false)

  // Points changed -> MUST trigger a Firestore write
  assert.equal(
    hasPortalSnapshotChanged(existingRaw, { ...baseSnapshot, individualPoints: baseSnapshot.individualPoints + 4 }),
    true,
  )

  // Missing doc -> MUST trigger a Firestore write
  assert.equal(hasPortalSnapshotChanged(undefined, baseSnapshot), true)
})




