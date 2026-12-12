import { describe, expect, it } from 'vitest'
import {
  addMemberToDepartment,
  archiveFamily,
  assignFamilyParent,
  assignMemberToFamily,
  createFamily,
  endFamilyParentAssignment,
  getCurrentFamilyParents,
  getFamilyAssignmentLabel,
  getFamilyMemberCounts,
  getFamilyMembers,
  renameFamily,
  unassignMemberFromFamily,
  updateMemberRecordByLeader,
  validateDepartmentState,
} from './familyModel'
import type { DepartmentState, Family, FamilyParentAssignment } from './familyModel'
import type { Member } from './memberModel'

const members: Member[] = [
  { id: 'm1', fullName: 'Aster Bekele', status: 'active', familyId: null },
  { id: 'm2', fullName: 'Biruk Alemu', status: 'active', familyId: 'f1' },
  { id: 'm3', fullName: 'Chaltu Girma', status: 'active', familyId: null },
  { id: 'm4', fullName: 'Dawit Mekonnen', status: 'inactive', familyId: null },
  { id: 'm5', fullName: 'Eden Tadesse', status: 'active', familyId: null },
]
const families: Family[] = [
  { id: 'f1', name: 'Olive Grove', status: 'active' },
  { id: 'f2', name: 'Cedar House', status: 'active' },
  { id: 'f3', name: 'Archived Home', status: 'archived' },
]
const parents: FamilyParentAssignment[] = [
  { id: 'p1', familyId: 'f1', memberId: 'm3', status: 'current' },
  { id: 'p2', familyId: 'f2', memberId: 'm3', status: 'current' },
]
const state: DepartmentState = { members, families, parentAssignments: parents }

describe('family domain transitions', () => {
  it('creates trimmed families, rejects blank names, and warns without blocking duplicate names', () => {
    const created = createFamily(state, '  New Family  ', 'f4')
    expect(created.ok).toBe(true)
    expect(created.state.families.at(-1)).toEqual({
      id: 'f4',
      name: 'New Family',
      status: 'active',
    })
    expect(createFamily(state, ' \t ', 'f5')).toMatchObject({
      ok: false,
      state,
      error: 'Enter a family name.',
    })
    const duplicate = createFamily(state, ' olive grove ', 'f6')
    expect(duplicate.ok).toBe(true)
    expect(duplicate.warning).toMatch(/similar name/i)
  })

  it('rejects duplicate family IDs and renames without changing ID or relationships', () => {
    expect(createFamily(state, 'Another', 'f1')).toMatchObject({ ok: false, state })
    const renamed = renameFamily(state, 'f1', '  Olive Circle ')
    expect(renamed.state.families[0]).toEqual({ id: 'f1', name: 'Olive Circle', status: 'active' })
    expect(getFamilyMembers(renamed.state, 'f1')).toEqual([members[1]])
    expect(getCurrentFamilyParents(renamed.state, 'f1')).toHaveLength(1)
  })

  it('allows long family names without arbitrary length limits', () => {
    const name = 'A'.repeat(1000)
    expect(createFamily(state, name, 'long-family').state.families.at(-1)?.name).toBe(name)
  })

  it('assigns active unassigned members and reassigns only the member source record', () => {
    const assigned = assignMemberToFamily(state, 'm1', 'f1')
    expect(assigned.ok).toBe(true)
    expect(getFamilyMembers(assigned.state, 'f1').map(({ id }) => id)).toEqual(['m1', 'm2'])
    expect(assigned.state.members.find(({ id }) => id === 'm1')?.familyId).toBe('f1')

    const moved = assignMemberToFamily(assigned.state, 'm1', 'f2')
    expect(moved.state.members.find(({ id }) => id === 'm1')?.familyId).toBe('f2')
    expect(moved.state.members.find(({ id }) => id === 'm2')?.familyId).toBe('f1')
  })

  it('records each family assignment transition without rewriting earlier history', () => {
    const assigned = assignMemberToFamily(
      state,
      'm1',
      'f1',
      '2026-02-01T10:00:00.000Z',
      'leader-one',
    )
    const reassigned = assignMemberToFamily(
      assigned.state,
      'm1',
      'f2',
      '2026-02-02T10:00:00.000Z',
      'leader-two',
    )
    const unassigned = unassignMemberFromFamily(
      reassigned.state,
      'm1',
      '2026-02-03T10:00:00.000Z',
      'leader-one',
    )

    expect(unassigned.state.familyAssignmentHistory).toEqual([
      {
        id: expect.any(String),
        memberId: 'm1',
        previousFamilyId: null,
        newFamilyId: 'f1',
        changedAt: '2026-02-01T10:00:00.000Z',
        changedBy: 'leader-one',
      },
      {
        id: expect.any(String),
        memberId: 'm1',
        previousFamilyId: 'f1',
        newFamilyId: 'f2',
        changedAt: '2026-02-02T10:00:00.000Z',
        changedBy: 'leader-two',
      },
      {
        id: expect.any(String),
        memberId: 'm1',
        previousFamilyId: 'f2',
        newFamilyId: null,
        changedAt: '2026-02-03T10:00:00.000Z',
        changedBy: 'leader-one',
      },
    ])
    expect(assigned.state.familyAssignmentHistory).toHaveLength(1)
  })

  it('rejects repeated, inactive, missing, and archived family assignments without mutation', () => {
    for (const [memberId, familyId] of [
      ['m2', 'f1'],
      ['m4', 'f1'],
      ['m1', 'missing'],
      ['m1', 'f3'],
    ]) {
      const result = assignMemberToFamily(state, memberId, familyId)
      expect(result.ok).toBe(false)
      expect(result.state).toBe(state)
    }
  })

  it('unassigns without removing the member and derives family counts from member.familyId', () => {
    const unassigned = unassignMemberFromFamily(state, 'm2')
    expect(unassigned.state.members.find(({ id }) => id === 'm2')).toEqual({
      ...members[1],
      familyId: null,
    })
    expect(unassigned.state.members).toHaveLength(members.length)
    expect(getFamilyMembers(unassigned.state, 'f1')).toEqual([])
    expect(getFamilyMemberCounts(state).get('f1')).toEqual({
      members: 1,
      parents: 1,
      needsParentReview: false,
    })
  })

  it('assigns parents independently, allowing multiple families and multiple parents', () => {
    const firstFamilyParent = assignFamilyParent(
      state,
      'f1',
      'm1',
      'mother',
      'p3',
      '2026-02-01T10:00:00.000Z',
      'leader-one',
    )
    const secondParent = assignFamilyParent(
      firstFamilyParent.state,
      'f1',
      'm5',
      'father',
      'p4',
      '2026-02-02T10:00:00.000Z',
      'leader-two',
    )
    expect(getCurrentFamilyParents(secondParent.state, 'f1').map(({ member }) => member?.id))
      .toEqual(['m3', 'm1', 'm5'])
    expect(secondParent.state.parentAssignments.slice(-2).map(({ role }) => role))
      .toEqual(['mother', 'father'])
    expect(secondParent.state.parentAssignments.slice(-2)).toMatchObject([
      { assignedAt: '2026-02-01T10:00:00.000Z', assignedBy: 'leader-one' },
      { assignedAt: '2026-02-02T10:00:00.000Z', assignedBy: 'leader-two' },
    ])
    expect(secondParent.state.members.find(({ id }) => id === 'm1')?.familyId).toBeNull()
    expect(getCurrentFamilyParents(secondParent.state, 'f2')).toHaveLength(1)
  })

  it('rejects duplicate current parent pairs, inactive parents, and archived destinations', () => {
    for (const [familyId, memberId] of [
      ['f1', 'm3'],
      ['f1', 'm4'],
      ['f3', 'm1'],
    ]) {
      const result = assignFamilyParent(state, familyId, memberId, 'mother', 'new-parent')
      expect(result.ok).toBe(false)
      expect(result.state).toBe(state)
    }
  })

  it('ends only the selected parent relationship and preserves ordinary membership', () => {
    const stateWithMembership = {
      ...state,
      members: members.map((member) =>
        member.id === 'm3' ? { ...member, familyId: 'f2' } : member,
      ),
    }
    const ended = endFamilyParentAssignment(
      stateWithMembership,
      'p1',
      '2026-02-03T10:00:00.000Z',
      'leader-one',
    )
    expect(ended.state.parentAssignments[0]).toMatchObject({
      status: 'ended',
      endedAt: '2026-02-03T10:00:00.000Z',
      endedBy: 'leader-one',
    })
    expect(ended.state.parentAssignments[1]).toEqual(parents[1])
    expect(ended.state.members.find(({ id }) => id === 'm3')?.familyId).toBe('f2')
    expect(getFamilyMemberCounts(ended.state).get('f1')?.needsParentReview).toBe(true)
  })

  it('blocks archiving while members or parents remain and preserves the family record', () => {
    expect(archiveFamily(state, 'f1')).toMatchObject({ ok: false, state })
    const noMembers = unassignMemberFromFamily(state, 'm2').state
    expect(archiveFamily(noMembers, 'f1')).toMatchObject({ ok: false, state: noMembers })
    const noParents = endFamilyParentAssignment(
      endFamilyParentAssignment(noMembers, 'p1').state,
      'p2',
    ).state
    const archived = archiveFamily(noParents, 'f1')
    expect(archived.ok).toBe(true)
    expect(archived.state.families.find(({ id }) => id === 'f1')).toEqual({
      id: 'f1',
      name: 'Olive Grove',
      status: 'archived',
    })
    expect(assignMemberToFamily(archived.state, 'm1', 'f1').ok).toBe(false)
  })

  it('inactivates atomically, clearing membership and ending every parent relationship', () => {
    const initial: DepartmentState = {
      ...state,
      members: members.map((member) =>
        member.id === 'm3' ? { ...member, familyId: 'f1' } : member,
      ),
    }
    const result = updateMemberRecordByLeader(
      initial,
      'm3',
      {
        fullName: 'Chaltu Girma',
        phoneNumber: '',
        status: 'inactive',
      },
      '2026-02-04T10:00:00.000Z',
      'leader-one',
    )
    expect(result.state.members.find(({ id }) => id === 'm3')).toMatchObject({
      id: 'm3',
      status: 'inactive',
      familyId: null,
    })
    expect(result.state.parentAssignments.filter((item) => item.memberId === 'm3'))
      .toMatchObject(parents.map((item) => ({
        ...item,
        status: 'ended',
        endedAt: '2026-02-04T10:00:00.000Z',
        endedBy: 'leader-one',
      })))
    expect(result.affectedFamilyIds).toEqual(['f1', 'f2'])
    expect(result.state.members.find(({ id }) => id === 'm1')).toEqual(members[0])
    expect(result.state.familyAssignmentHistory).toEqual([{
      id: expect.any(String),
      memberId: 'm3',
      previousFamilyId: 'f1',
      newFamilyId: null,
      changedAt: '2026-02-04T10:00:00.000Z',
      changedBy: 'leader-one',
    }])
  })

  it('reactivates without restoring family or parent responsibilities', () => {
    const inactive = updateMemberRecordByLeader(state, 'm3', {
      fullName: 'Chaltu Girma',
      phoneNumber: '',
      status: 'inactive',
    }).state
    const reactivated = updateMemberRecordByLeader(inactive, 'm3', {
      fullName: 'Chaltu Girma',
      phoneNumber: '',
      status: 'active',
    })
    expect(reactivated.state.members.find(({ id }) => id === 'm3')).toMatchObject({
      status: 'active',
      familyId: null,
    })
    expect(reactivated.state.parentAssignments.every((item) => item.status === 'ended')).toBe(true)
  })

  it('adds stable member IDs and rejects duplicate IDs', () => {
    expect(addMemberToDepartment(state, { fullName: ' New Person ', phoneNumber: '' }, 'm6'))
      .toMatchObject({ ok: true })
    expect(addMemberToDepartment(state, { fullName: 'Other Person', phoneNumber: '' }, 'm1'))
      .toMatchObject({ ok: false, state })
  })

  it('reports malformed family and parent references instead of treating them as unassigned', () => {
    const invalid: DepartmentState = {
      members: [{ ...members[0], familyId: 'missing-family' }, members[3]],
      families,
      parentAssignments: [
        { id: 'bad-parent', familyId: 'missing-family', memberId: 'missing-member', status: 'current' },
        { id: 'inactive-parent', familyId: 'f1', memberId: 'm4', status: 'current' },
      ],
    }
    const errors = validateDepartmentState(invalid)
    expect(errors).toEqual(expect.arrayContaining([
      expect.stringMatching(/references a missing family/i),
      expect.stringMatching(/inactive member.*current parent/i),
      expect.stringMatching(/references a missing member/i),
      expect.stringMatching(/references a missing family/i),
    ]))
    expect(getFamilyAssignmentLabel(invalid, invalid.members[0])).toMatch(/invalid family assignment/i)
  })

  it('does not mutate source state or unrelated records on transitions', () => {
    const before = structuredClone(state)
    const result = assignMemberToFamily(state, 'm1', 'f1')
    expect(state).toEqual(before)
    expect(result.state.members.find(({ id }) => id === 'm2')).toEqual(members[1])
    expect(result.state.parentAssignments).toBe(state.parentAssignments)
  })
})
