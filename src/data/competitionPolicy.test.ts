import { describe, expect, it } from 'vitest'
import {
  calculateFairFamilyScores,
  canArchiveFamily,
  createReversalTransaction,
  evaluatePermissionMatrix,
  isPolicyConfigured,
  validateActivityInput,
  type CompetitionPolicy,
  type LedgerPointTransaction,
  type ParticipationEntry,
  type RoleContext,
} from './competitionPolicy'
import { isValidCalendarDate, isValidTimeOfDay } from './dateUtils'
import { buildSyntheticDepartmentDataset } from './syntheticSeed'

const approvedPolicy: CompetitionPolicy = {
  id: 'pol-v1',
  version: 1,
  name: '2026 Approved Fellowship Policy',
  status: 'approved',
  startingPoints: 0,
  comparisonMethod: 'per-eligible-member-average',
  pointsByStatus: {
    'not-recorded': 0,
    participated: 3,
    'participated-on-time': 4,
    'participated-late': 2,
    excused: 0,
    'did-not-participate': 0,
  },
  allowManualAdjustments: true,
  notes: 'Approved by Love Sharing leaders.',
  approvedBy: 'leader-1',
  approvedAt: '2026-09-14T10:00:00.000Z',
  createdAt: '2026-09-14T09:00:00.000Z',
  updatedAt: '2026-09-14T10:00:00.000Z',
}

describe('Date validation and activity input guards', () => {
  it('rejects impossible calendar dates like Feb 31 and accepts leap days', () => {
    expect(isValidCalendarDate('2026-02-31')).toBe(false)
    expect(isValidCalendarDate('2026-02-29')).toBe(false)
    expect(isValidCalendarDate('2028-02-29')).toBe(true)
    expect(isValidCalendarDate('2026-10-04')).toBe(true)
    expect(isValidTimeOfDay('15:30')).toBe(true)
    expect(isValidTimeOfDay('25:00')).toBe(false)
  })

  it('rejects family meetings without an active family and invalid dates', () => {
    expect(
      validateActivityInput({
        name: 'Prayer & Care',
        category: 'family-meeting',
        date: '2026-02-31',
        familyId: 'fam-1',
      }),
    ).toContain('valid calendar date')

    expect(
      validateActivityInput({
        name: 'Family Check-in',
        category: 'family-meeting',
        date: '2026-10-05',
        familyId: null,
      }),
    ).toContain('Select the family')

    expect(
      validateActivityInput({
        name: 'Family Check-in',
        category: 'family-meeting',
        date: '2026-10-05',
        familyId: 'fam-archived',
        activeFamilyIds: new Set(['fam-1']),
      }),
    ).toContain('active families')
  })
})

describe('Configurable competition policy and fair family scoring', () => {
  it('reports Not configured until an approved policy with a comparison method exists', () => {
    expect(isPolicyConfigured(null)).toBe(false)
    expect(
      isPolicyConfigured({
        ...approvedPolicy,
        status: 'draft',
      }),
    ).toBe(false)
    expect(
      isPolicyConfigured({
        ...approvedPolicy,
        comparisonMethod: 'unconfigured',
      }),
    ).toBe(false)

    const report = calculateFairFamilyScores({
      policy: null,
      semesterId: 'sem-1',
      families: [{ id: 'fam-a', name: 'Grace Family', status: 'active' }],
      members: [{ id: 'm1', status: 'active', familyId: 'fam-a' }],
      participationRecords: [],
      transactions: [],
    })
    expect(report.configured).toBe(false)
  })

  it('preserves historical familyIdAtTime attribution even after a member moves families', () => {
    const transactions: LedgerPointTransaction[] = [
      {
        id: 'tx-1',
        semesterId: 'sem-1',
        policyVersion: 1,
        activityId: 'act-1',
        participationId: 'p-1',
        category: 'department-program',
        memberId: 'm1',
        familyIdAtTime: 'fam-a', // Earned while in Grace Family!
        amount: 10,
        source: 'participation',
        reversesTransactionId: null,
        reason: 'Participated on time',
        recordedAt: '2026-09-20T12:00:00.000Z',
        recordedBy: 'leader-1',
        recordedByName: 'Leader',
      },
    ]

    const participations: ParticipationEntry[] = [
      {
        id: 'p-1',
        activityId: 'act-1',
        semesterId: 'sem-1',
        memberId: 'm1',
        memberName: 'Abel Tesfaye',
        familyIdAtTime: 'fam-a',
        status: 'participated-on-time',
        recordedAt: '2026-09-20T12:00:00.000Z',
        recordedBy: 'leader-1',
        recordedByName: 'Leader',
        revisions: [],
      },
    ]

    // Member m1 later moved to fam-b, but fam-a keeps the historical 10 points!
    const report = calculateFairFamilyScores({
      policy: approvedPolicy,
      semesterId: 'sem-1',
      families: [
        { id: 'fam-a', name: 'Grace Family', status: 'active' },
        { id: 'fam-b', name: 'Hope Family', status: 'active' },
      ],
      members: [
        { id: 'm2', status: 'active', familyId: 'fam-a' },
        { id: 'm1', status: 'active', familyId: 'fam-b' },
      ],
      participationRecords: participations,
      transactions,
    })

    expect(report.configured).toBe(true)
    if (!report.configured) return
    const grace = report.families.find((f) => f.familyId === 'fam-a')
    const hope = report.families.find((f) => f.familyId === 'fam-b')
    expect(grace?.rawPoints).toBe(10)
    expect(hope?.rawPoints).toBe(0)
  })

  it('starts every member from the 50-point constant and applies additions and deductions cleanly', () => {
    const fiftyBasePolicy: CompetitionPolicy = {
      ...approvedPolicy,
      startingPoints: 50,
    }
    const transactions: LedgerPointTransaction[] = [
      {
        id: 'tx-plus',
        semesterId: 'sem-1',
        policyVersion: 1,
        activityId: 'act-1',
        participationId: null,
        category: 'department-program',
        memberId: 'm1',
        familyIdAtTime: 'fam-a',
        amount: 4,
        source: 'participation',
        reversesTransactionId: null,
        reason: 'On time',
        recordedAt: '2026-09-20T12:00:00.000Z',
        recordedBy: 'leader-1',
        recordedByName: 'Leader',
      },
      {
        id: 'tx-minus',
        semesterId: 'sem-1',
        policyVersion: 1,
        activityId: 'act-2',
        participationId: null,
        category: 'department-program',
        memberId: 'm2',
        familyIdAtTime: 'fam-a',
        amount: -2,
        source: 'participation',
        reversesTransactionId: null,
        reason: 'Absent',
        recordedAt: '2026-09-21T12:00:00.000Z',
        recordedBy: 'leader-1',
        recordedByName: 'Leader',
      },
    ]

    const report = calculateFairFamilyScores({
      policy: fiftyBasePolicy,
      semesterId: 'sem-1',
      families: [{ id: 'fam-a', name: 'Group 1', status: 'active' }],
      members: [
        { id: 'm1', status: 'active', familyId: 'fam-a' },
        { id: 'm2', status: 'active', familyId: 'fam-a' },
      ],
      participationRecords: [],
      transactions,
    })

    expect(report.configured).toBe(true)
    if (!report.configured) return
    // 2 members * 50 base + 4 - 2 = 102 raw, 51.0 per member average
    expect(report.families[0].rawPoints).toBe(102)
    expect(report.families[0].normalizedScore).toBe(51)
  })

  it('creates append-only reversal transactions referencing the original entry', () => {
    const original: LedgerPointTransaction = {
      id: 'tx-100',
      semesterId: 'sem-1',
      policyVersion: 1,
      activityId: null,
      participationId: null,
      category: 'service-teamwork',
      memberId: 'm1',
      familyIdAtTime: 'fam-a',
      amount: 8,
      source: 'service-contribution',
      reversesTransactionId: null,
      reason: 'Recorded twice in error',
      recordedAt: '2026-09-25T10:00:00.000Z',
      recordedBy: 'leader-1',
      recordedByName: 'Leader',
    }

    const reversal = createReversalTransaction({
      id: 'tx-101',
      original,
      reason: 'Reversing duplicate service entry',
      recordedAt: '2026-09-25T10:05:00.000Z',
      recordedBy: 'leader-1',
      recordedByName: 'Leader',
    })

    expect(reversal.amount).toBe(-8)
    expect(reversal.source).toBe('reversal')
    expect(reversal.reversesTransactionId).toBe('tx-100')
    expect(reversal.familyIdAtTime).toBe('fam-a')
  })
})

describe('Family archive guards and role permission matrix', () => {
  it('blocks family archival while active members or current parent assignments remain', () => {
    expect(
      canArchiveFamily({
        familyId: 'fam-a',
        members: [{ status: 'active', familyId: 'fam-a' }],
        parentAssignments: [],
      }).allowed,
    ).toBe(false)

    expect(
      canArchiveFamily({
        familyId: 'fam-a',
        members: [{ status: 'inactive', familyId: null }],
        parentAssignments: [{ familyId: 'fam-a', status: 'current' }],
      }).allowed,
    ).toBe(false)

    expect(
      canArchiveFamily({
        familyId: 'fam-a',
        members: [{ status: 'inactive', familyId: null }],
        parentAssignments: [{ familyId: 'fam-a', status: 'ended' }],
      }).allowed,
    ).toBe(true)
  })

  it('enforces PII isolation, scoped family reads, and immutable audit logs', () => {
    const leader: RoleContext = {
      authenticated: true,
      emailVerified: true,
      status: 'active',
      isLeader: true,
      memberId: 'm-leader',
      memberFamilyId: 'fam-a',
      parentFamilyIds: [],
    }
    const parent: RoleContext = {
      authenticated: true,
      emailVerified: true,
      status: 'active',
      isLeader: false,
      memberId: 'm-parent',
      memberFamilyId: 'fam-a',
      parentFamilyIds: ['fam-b'], // Cross-family parent!
    }
    const member: RoleContext = {
      authenticated: true,
      emailVerified: true,
      status: 'active',
      isLeader: false,
      memberId: 'm-1',
      memberFamilyId: 'fam-a',
      parentFamilyIds: [],
    }

    // PII strictly leader-only
    expect(evaluatePermissionMatrix(leader, { type: 'read-member-private', memberId: 'm-1' })).toBe(true)
    expect(evaluatePermissionMatrix(parent, { type: 'read-member-private', memberId: 'm-1' })).toBe(false)
    expect(evaluatePermissionMatrix(member, { type: 'read-member-private', memberId: 'm-1' })).toBe(false)

    // Cross-family parent reads own family (fam-a) and guided family (fam-b), NOT fam-c
    expect(evaluatePermissionMatrix(parent, { type: 'read-family', familyId: 'fam-a' })).toBe(true)
    expect(evaluatePermissionMatrix(parent, { type: 'read-family', familyId: 'fam-b' })).toBe(true)
    expect(evaluatePermissionMatrix(parent, { type: 'read-family', familyId: 'fam-c' })).toBe(false)

    // Immutable logs/transactions denied even for leader
    expect(evaluatePermissionMatrix(leader, { type: 'modify-audit-log' })).toBe(false)
    expect(evaluatePermissionMatrix(leader, { type: 'delete-point-transaction' })).toBe(false)
  })

  it('builds a clean 100-member synthetic fellowship dataset with cross-family parents and unconfigured policy', () => {
    const dataset = buildSyntheticDepartmentDataset()
    expect(dataset.members.length).toBe(100)
    expect(dataset.families.filter((f) => f.status === 'active').length).toBe(8)
    expect(dataset.competitionPolicies.every((p) => !isPolicyConfigured(p))).toBe(true)
    // Verify cross-family parent exists (member 0 in fam-grace guides fam-hope)
    expect(
      dataset.familyParentAssignments.some(
        (p) => p.memberId === 'syn-mem-001' && p.familyId === 'fam-hope',
      ),
    ).toBe(true)
  })
})
