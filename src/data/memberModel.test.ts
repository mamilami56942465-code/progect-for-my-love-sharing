import { describe, expect, it } from 'vitest'
import {
  createMember,
  createMemberId,
  findPotentialDuplicates,
  filterMembers,
  getPhoneNumberWarning,
  getMemberCounts,
  updateMember,
  validateMemberName,
} from './memberModel'
import type { Member } from './memberModel'

const members: Member[] = [
  { id: 'one', fullName: 'Eden Bekele', status: 'active', familyId: null },
  { id: 'two', fullName: 'Dawit Mekonnen', status: 'inactive', familyId: null },
  { id: 'three', fullName: 'Hana Girma', status: 'active', familyId: 'family-1' },
]

describe('member model helpers', () => {
  it('creates a trimmed active member with optional phone and no family assignment', () => {
    const created = createMember(
      { fullName: '  New Member  ', phoneNumber: ' +251 911 123 456 ' },
      'new-id',
    )

    expect(created).toEqual({
      id: 'new-id',
      fullName: 'New Member',
      phoneNumber: '+251 911 123 456',
      status: 'active',
      familyId: null,
    })
  })

  it('creates an identifier independent of a name or array index', () => {
    expect(createMemberId()).toMatch(/^member-[\da-f-]{36}$/i)
  })

  it('validates blank names, preserves identity, and clears family assignment on inactivation', () => {
    expect(validateMemberName(' \t ')).toBe('Enter a member name.')
    expect(validateMemberName(' New Name ')).toBeNull()

    const edited = updateMember(members[2], {
      fullName: ' Updated Name ',
      phoneNumber: '',
      status: 'inactive',
    })
    expect(edited).toEqual({
      ...members[2],
      fullName: 'Updated Name',
      phoneNumber: undefined,
      status: 'inactive',
      familyId: null,
    })
    expect(edited.id).toBe(members[2].id)
    expect(updateMember(members[2], {
      fullName: 'Changed while active',
      phoneNumber: '',
      status: 'active',
    }).familyId).toBe('family-1')
    expect(members[0]).toEqual({
      id: 'one',
      fullName: 'Eden Bekele',
      status: 'active',
      familyId: null,
    })
  })

  it('warns on unusual phone syntax without rejecting or rewriting it', () => {
    expect(getPhoneNumberWarning('')).toBeNull()
    expect(getPhoneNumberWarning('+251 (911) 123-456')).toBeNull()
    expect(getPhoneNumberWarning('call me')).toMatch(/saved as entered/i)
    expect(createMember({ fullName: 'New Person', phoneNumber: 'call me' }, 'phone-id').phoneNumber)
      .toBe('call me')
  })

  it('searches case-insensitively and combines search with active filters', () => {
    expect(filterMembers(members, '  mekOnN  ', 'all').map(({ id }) => id)).toEqual(['two'])
    expect(filterMembers(members, 'eDeN', 'active').map(({ id }) => id)).toEqual(['one'])
    expect(filterMembers(members, 'eDeN', 'inactive')).toEqual([])
  })

  it('counts only active unassigned members as unassigned', () => {
    expect(getMemberCounts(members)).toEqual({
      active: 2,
      inactive: 1,
      unassignedActive: 1,
    })
    expect(filterMembers(members, '', 'unassigned').map(({ id }) => id)).toEqual(['one'])
  })

  it('filters explicit assigned and unassigned fixtures together with a surname search', () => {
    const familyTestMembers: Member[] = [
      {
        id: 'unassigned-bekele',
        fullName: 'Eden Bekele',
        status: 'active',
        familyId: null,
      },
      {
        id: 'assigned-bekele',
        fullName: 'Hana Bekele',
        status: 'active',
        familyId: 'family-test',
      },
      {
        id: 'unassigned-girma',
        fullName: 'Dawit Girma',
        status: 'active',
        familyId: null,
      },
    ]

    expect(filterMembers(familyTestMembers, '', 'unassigned').map(({ id }) => id)).toEqual([
      'unassigned-bekele',
      'unassigned-girma',
    ])
    expect(filterMembers(familyTestMembers, 'bekele', 'unassigned').map(({ id }) => id)).toEqual([
      'unassigned-bekele',
    ])
  })

  it('warns on normalized duplicate names or phone numbers without merging records', () => {
    const recordsWithPhone: Member[] = [
      ...members,
      { id: 'four', fullName: 'Another Person', phoneNumber: '+251 911-555-010', status: 'active', familyId: null },
    ]

    expect(findPotentialDuplicates(recordsWithPhone, {
      fullName: ' eden BEKELE ',
      phoneNumber: '',
    }).map(({ id }) => id)).toEqual(['one'])
    expect(findPotentialDuplicates(recordsWithPhone, {
      fullName: 'Different Person',
      phoneNumber: '+251 (911) 555 010',
    }).map(({ id }) => id)).toEqual(['four'])
    expect(findPotentialDuplicates(recordsWithPhone, {
      fullName: '',
      phoneNumber: '',
    })).toEqual([])
  })
})
