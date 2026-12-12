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

test('3-digit member codes are unique across all 97 directory members and exclude phones in printable ID sheet', () => {
  const codeMap = getLoveShare2019CodeMap()
  const codes = Object.values(codeMap)
  assert.equal(codes.length, 97)
  assert.equal(new Set(codes).size, 97)
  assert.equal(codeMap['ls2019-mem-g2-09'], '179')
  assert.equal(allocateNextMemberCode(codes), '198')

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

import { computeMemberPointsBalance, DEFAULT_MEMBER_STARTING_POINTS } from '../src/data/competitionPolicy.ts'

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


