import { describe, expect, it } from 'vitest'
import type { DepartmentState } from './familyModel'
import type { Member } from './memberModel'
import {
  adjustMemberPoints,
  addMemberInitialPoints,
  adjustFamilyPoints,
  closeSemester,
  createActivity,
  createEmptyParticipationState,
  getFamilyPointHistory,
  getFamilyScore,
  getMemberPointBalance,
  initializeMemberPoints,
  recordParticipation,
  startSemester,
} from './participationModel'

const members: Member[] = [
  { id: 'member-one', fullName: 'Synthetic Member One', status: 'active', familyId: 'family-one' },
  { id: 'member-two', fullName: 'Synthetic Member Two', status: 'active', familyId: 'family-one' },
]

const department: DepartmentState = {
  members,
  families: [{ id: 'family-one', name: 'Synthetic Family', status: 'active' }],
  parentAssignments: [],
}

function startTestSemester() {
  const initialized = initializeMemberPoints(createEmptyParticipationState(), members, '2026-01-01T00:00:00.000Z')
  const result = startSemester(initialized, members, 'Test semester', 'semester-one', '2026-01-02T00:00:00.000Z')
  expect(result.ok).toBe(true)
  return result.state
}

describe('participation and points model', () => {
  it('grants 50 initial points once per member', () => {
    const initial = initializeMemberPoints(createEmptyParticipationState(), members)
    const repeated = initializeMemberPoints(initial, members)
    const duplicate = addMemberInitialPoints(initial, 'member-one')

    expect(initial.pointTransactions.filter((transaction) => transaction.source === 'initial-grant'))
      .toHaveLength(2)
    expect(initial.pointTransactions.find((transaction) => transaction.memberId === 'member-one')?.familyId)
      .toBe('family-one')
    expect(getMemberPointBalance(initial, 'member-one')).toBe(50)
    expect(repeated.pointTransactions).toHaveLength(2)
    expect(duplicate.ok).toBe(false)
    expect(getMemberPointBalance(duplicate.state, 'member-one')).toBe(50)
  })

  it('applies one point for an unexcused absence and reverses it when corrected', () => {
    const state = startTestSemester()
    const activity = createActivity(
      state,
      department,
      { name: 'Synthetic Sunday gathering', type: 'department-program', date: '2026-01-04', familyId: null },
      'activity-one',
    )
    expect(activity.ok).toBe(true)

    const absent = recordParticipation(
      activity.state, department, 'activity-one', 'member-one', 'absent', 'Synthetic leader',
      '2026-01-04T00:00:00.000Z',
    )
    expect(absent.ok).toBe(true)
    expect(getMemberPointBalance(absent.state, 'member-one', 'semester-one')).toBe(49)
    expect(absent.state.pointTransactions.at(-1)).toMatchObject({
      amount: -1,
      source: 'absence-deduction',
      familyId: 'family-one',
      recordedBy: 'Synthetic leader',
    })

    const corrected = recordParticipation(
      absent.state, department, 'activity-one', 'member-one', 'present', 'Synthetic leader',
      '2026-01-05T00:00:00.000Z',
    )
    expect(corrected.ok).toBe(true)
    expect(getMemberPointBalance(corrected.state, 'member-one', 'semester-one')).toBe(50)
    expect(corrected.state.pointTransactions.at(-1)).toMatchObject({
      amount: 1,
      source: 'attendance-correction',
    })
  })

  it('rejects impossible calendar dates while accepting leap days', () => {
    const state = startTestSemester()
    const invalid = createActivity(
      state,
      department,
      { name: 'Invalid date', type: 'department-program', date: '2026-02-31', familyId: null },
      'invalid-date',
    )
    const leapDay = createActivity(
      state,
      department,
      { name: 'Leap day', type: 'department-program', date: '2024-02-29', familyId: null },
      'leap-day',
    )

    expect(invalid).toMatchObject({ ok: false, error: 'Enter a valid activity date.' })
    expect(leapDay.ok).toBe(true)
  })

  it('keeps participation corrections and point history attributed to the original family', () => {
    const state = startTestSemester()
    const activity = createActivity(
      state,
      department,
      { name: 'Synthetic gathering', type: 'department-program', date: '2026-01-04', familyId: null },
      'history-activity',
    )
    const absent = recordParticipation(
      activity.state,
      department,
      'history-activity',
      'member-one',
      'absent',
      'Synthetic leader',
      '2026-01-04T10:00:00.000Z',
    )
    const reassignedDepartment: DepartmentState = {
      ...department,
      families: [
        ...department.families,
        { id: 'family-two', name: 'Other Synthetic Family', status: 'active' },
      ],
      members: department.members.map((member) =>
        member.id === 'member-one' ? { ...member, familyId: 'family-two' } : member,
      ),
    }
    const corrected = recordParticipation(
      absent.state,
      reassignedDepartment,
      'history-activity',
      'member-one',
      'present',
      'Synthetic leader',
      '2026-01-05T10:00:00.000Z',
    )
    const participation = corrected.state.records.find(
      (record) => record.activityId === 'history-activity' && record.memberId === 'member-one',
    )
    const relatedTransactions = corrected.state.pointTransactions.filter(
      (transaction) => transaction.participationId === participation?.id,
    )
    const familyOneHistory = getFamilyPointHistory(
      corrected.state,
      department.families[0],
      reassignedDepartment.members,
      'semester-one',
    )
    const familyTwoHistory = getFamilyPointHistory(
      corrected.state,
      reassignedDepartment.families[1],
      reassignedDepartment.members,
      'semester-one',
    )

    expect(participation?.history).toEqual([
      {
        fromStatus: 'absent',
        toStatus: 'present',
        recordedAt: '2026-01-05T10:00:00.000Z',
        recordedBy: 'Synthetic leader',
      },
    ])
    expect(relatedTransactions.map(({ source, familyId }) => [source, familyId])).toEqual([
      ['absence-deduction', 'family-one'],
      ['attendance-correction', 'family-one'],
    ])
    expect(familyOneHistory.map(({ source }) => source)).toContain('attendance-correction')
    expect(familyTwoHistory).toEqual([])

    const legacyUnattributedState = {
      ...corrected.state,
      pointTransactions: corrected.state.pointTransactions.map((transaction) =>
        transaction.participationId === participation?.id
          ? { ...transaction, familyId: null }
          : transaction,
      ),
    }
    expect(getFamilyPointHistory(
      legacyUnattributedState,
      reassignedDepartment.families[1],
      reassignedDepartment.members,
      'semester-one',
    )).toEqual([])
  })

  it('does not award points for presence or deduct points for excused absence', () => {
    const state = startTestSemester()
    const activity = createActivity(
      state,
      department,
      { name: 'Synthetic Sunday gathering', type: 'department-program', date: '2026-01-04', familyId: null },
      'activity-one',
    )
    const present = recordParticipation(
      activity.state, department, 'activity-one', 'member-one', 'present', 'Synthetic leader',
    )
    const excused = recordParticipation(
      present.state, department, 'activity-one', 'member-two', 'excused', 'Synthetic leader',
    )

    expect(getMemberPointBalance(excused.state, 'member-one', 'semester-one')).toBe(50)
    expect(getMemberPointBalance(excused.state, 'member-two', 'semester-one')).toBe(50)
    expect(excused.state.pointTransactions).toHaveLength(state.pointTransactions.length)
  })

  it('requires reasons for manual team adjustments and freezes the final family average on close', () => {
    const state = startTestSemester()
    const noReason = adjustFamilyPoints(
      state, department, 'family-one', 4, '  ', 'Synthetic leader', 'invalid-adjustment',
    )
    expect(noReason.ok).toBe(false)

    const adjusted = adjustFamilyPoints(
      state, department, 'family-one', 4, 'Synthetic shared service', 'Synthetic leader',
      'team-adjustment-one', '2026-01-06T00:00:00.000Z',
    )
    expect(adjusted.ok).toBe(true)
    expect(adjusted.state.pointTransactions.at(-1)).toMatchObject({
      amount: 4,
      reason: 'Synthetic shared service',
      source: 'team-adjustment',
      recordedBy: 'Synthetic leader',
    })
    expect(getFamilyScore(adjusted.state, department.families[0], members).score).toBe(52)

    const closed = closeSemester(adjusted.state, department, '2026-01-10T00:00:00.000Z')
    expect(closed.ok).toBe(true)
    expect(closed.state.activeSemesterId).toBeNull()
    expect(getFamilyScore(closed.state, department.families[0], members, 'semester-one').score).toBe(52)
    const reassignedMembers = members.map((member) =>
      member.id === 'member-one' ? { ...member, familyId: null } : member,
    )
    expect(getFamilyScore(
      closed.state,
      department.families[0],
      reassignedMembers,
      'semester-one',
    ).score).toBe(52)
    expect(addMemberInitialPoints(closed.state, 'member-one').ok).toBe(false)
  })

  it('records member point adjustments with a reason and preserves the other member balance', () => {
    const state = startTestSemester()
    const adjusted = adjustMemberPoints(
      state, department, 'member-one', -3, 'Synthetic exception', 'Synthetic leader',
      'member-adjustment-one', '2026-01-07T00:00:00.000Z',
    )

    expect(adjusted.ok).toBe(true)
    expect(getMemberPointBalance(adjusted.state, 'member-one', 'semester-one')).toBe(47)
    expect(getMemberPointBalance(adjusted.state, 'member-two', 'semester-one')).toBe(50)
    expect(adjusted.state.pointTransactions.at(-1)).toMatchObject({
      amount: -3,
      familyId: 'family-one',
      reason: 'Synthetic exception',
      source: 'leader-adjustment',
      recordedBy: 'Synthetic leader',
    })
  })
})
