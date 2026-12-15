import { describe, expect, it } from 'vitest'
import {
  BEKI_TARGET_FAMILY_ID,
  extractNormalizedPhoneKeys,
  FENU_CANONICAL_MEMBER_ID,
  FENU_CANONICAL_PHONE,
  isBekiTransferCandidate,
  isFenuMemberName,
  normalizeEthiopianPhone,
  pickBalancedRandomFamily,
  pickLeastPopulatedActiveFamily,
  planBalancedRandomAssignments,
  planBekiTransferAndUnassigned,
  planFenuLeastFamilyAssignment,
  type AssignableFamily,
  type AssignableMember,
} from './familyAssignmentHelper'

const sampleFamilies: AssignableFamily[] = [
  { id: 'ls2019-fam-1', name: 'Group 1 (Habte & Tade)', status: 'active' },
  { id: 'ls2019-fam-2', name: 'Group 2 (Lidu & Fira)', status: 'active' },
  { id: 'ls2019-fam-3', name: 'Group 3 (Samri & Temu)', status: 'active' },
  { id: 'fam-archived', name: 'Archived Group', status: 'archived' },
]

describe('familyAssignmentHelper', () => {
  it('picks only from the smallest active families and never archived families', () => {
    const counts = new Map<string, number>([
      ['ls2019-fam-1', 12],
      ['ls2019-fam-2', 10],
      ['ls2019-fam-3', 10],
      ['fam-archived', 0],
    ])

    const first = pickBalancedRandomFamily(sampleFamilies, counts, () => 0.1)
    const second = pickBalancedRandomFamily(sampleFamilies, counts, () => 0.9)

    expect(first?.id).toBe('ls2019-fam-2')
    expect(second?.id).toBe('ls2019-fam-3')
  })

  it('restores canonical Love Share 2019 members like Clev to their canonical group and balances custom members like Beki', () => {
    const members: AssignableMember[] = [
      { id: 'm1', fullName: 'Existing 1', status: 'active', familyId: 'ls2019-fam-1' },
      { id: 'm2', fullName: 'Existing 2', status: 'active', familyId: 'ls2019-fam-1' },
      { id: 'm3', fullName: 'Existing 3', status: 'active', familyId: 'ls2019-fam-2' },
      // Canonical Clev accidentally missing familyId
      { id: 'ls2019-mem-g2-09', fullName: 'Clev', status: 'active', familyId: null },
      // Newly added unassigned member Beki
      { id: 'mem-beki', fullName: 'Beki', status: 'active', familyId: null },
      // Inactive member must NOT be assigned
      { id: 'mem-inactive', fullName: 'Former Member', status: 'inactive', familyId: null },
    ]

    const plan = planBalancedRandomAssignments({
      families: sampleFamilies,
      members,
      rng: () => 0.4,
    })

    expect(plan).toHaveLength(2)
    expect(plan[0]).toMatchObject({
      memberId: 'ls2019-mem-g2-09',
      familyId: 'ls2019-fam-2',
      reason: 'canonical',
    })
    // Group 3 has 0 active members while Groups 1 and 2 have 2 each, so Beki goes to Group 3
    expect(plan[1]).toMatchObject({
      memberId: 'mem-beki',
      familyId: 'ls2019-fam-3',
      reason: 'random-balanced',
    })
  })

  it('spreads multiple unassigned members across groups rather than piling onto one group', () => {
    const members: AssignableMember[] = [
      { id: 'mem-a', fullName: 'Beki', status: 'active', familyId: null },
      { id: 'mem-b', fullName: 'Meki', status: 'active', familyId: null },
      { id: 'mem-c', fullName: 'Dani', status: 'active', familyId: null },
    ]

    const plan = planBalancedRandomAssignments({
      families: sampleFamilies,
      members,
      rng: () => 0,
    })

    expect(plan.map((p) => p.familyId)).toEqual(['ls2019-fam-1', 'ls2019-fam-2', 'ls2019-fam-3'])
  })

  it('returns an empty plan when no active families exist', () => {
    const plan = planBalancedRandomAssignments({
      families: [{ id: 'fam-archived', name: 'Archived', status: 'archived' }],
      members: [{ id: 'mem-a', fullName: 'Beki', status: 'active', familyId: null }],
    })
    expect(plan).toEqual([])
  })

  it('normalizes Ethiopian international and local phone formats reliably for duplicate checks', () => {
    expect(normalizeEthiopianPhone('+251941792058')).toBe('0941792058')
    expect(normalizeEthiopianPhone('+251 929-796-359')).toBe('0929796359')
    expect(normalizeEthiopianPhone('00251916835568')).toBe('0916835568')
    expect(normalizeEthiopianPhone('928397729')).toBe('0928397729')
    expect(normalizeEthiopianPhone('0945184993')).toBe('0945184993')
    expect(extractNormalizedPhoneKeys('+251707197595 / 0908093897')).toEqual([
      '0707197595',
      '0908093897',
    ])
  })

  it('identifies Beki/Becky transfer candidates without false positives', () => {
    expect(isBekiTransferCandidate('Beki')).toBe(true)
    expect(isBekiTransferCandidate('Becky (Batch 17)')).toBe(true)
    expect(isBekiTransferCandidate('  beki  ')).toBe(true)
    expect(isBekiTransferCandidate('Bety (Batch 17)')).toBe(false)
    expect(isBekiTransferCandidate('Besufikad (Batch 17)')).toBe(false)
  })

  it('transfers Beki out of Group 2 or Group 6 into Group 7 and balances remaining unassigned members accurately', () => {
    const families: AssignableFamily[] = [
      { id: 'ls2019-fam-2', name: 'Group 2 (Lidu & Fira)', status: 'active' },
      { id: 'ls2019-fam-6', name: 'Group 6 (Aman 16 & Flagot)', status: 'active' },
      { id: 'ls2019-fam-7', name: 'Group 7 (Dave & Sisay)', status: 'active' },
    ]
    const members: AssignableMember[] = [
      { id: 'mem-beki', fullName: 'Beki', status: 'active', familyId: 'ls2019-fam-2' },
      { id: 'm-g2-1', fullName: 'Clev', status: 'active', familyId: 'ls2019-fam-2' },
      { id: 'm-g6-1', fullName: 'Aman 16', status: 'active', familyId: 'ls2019-fam-6' },
      { id: 'm-g6-2', fullName: 'Flagot', status: 'active', familyId: 'ls2019-fam-6' },
      { id: 'm-g7-1', fullName: 'Dave', status: 'active', familyId: 'ls2019-fam-7' },
      { id: 'mem-new', fullName: 'Unassigned Guest', status: 'active', familyId: null },
    ]

    const plan = planBekiTransferAndUnassigned({
      families,
      members,
      targetFamilyId: BEKI_TARGET_FAMILY_ID,
      rng: () => 0,
    })

    expect(plan).toHaveLength(2)
    expect(plan[0]).toMatchObject({
      memberId: 'mem-beki',
      previousFamilyId: 'ls2019-fam-2',
      familyId: 'ls2019-fam-7',
      reason: 'requested-transfer',
    })
    // After Beki moves from Group 2 (2->1) to Group 7 (1->2), Group 2 is smallest (1) while Groups 6 & 7 have 2
    expect(plan[1]).toMatchObject({
      memberId: 'mem-new',
      familyId: 'ls2019-fam-2',
      reason: 'random-balanced',
    })

    // Running again after Beki is already in Group 7 produces no duplicate transfer
    const secondPass = planBekiTransferAndUnassigned({
      families,
      members: [
        { id: 'mem-beki', fullName: 'Beki', status: 'active', familyId: 'ls2019-fam-7' },
        { id: 'm-g2-1', fullName: 'Clev', status: 'active', familyId: 'ls2019-fam-2' },
      ],
      targetFamilyId: BEKI_TARGET_FAMILY_ID,
    })
    expect(secondPass).toEqual([])
  })

  it('places missing Fenu into the active family with the fewest members and clears her phone from Temu', () => {
    expect(isFenuMemberName('Fenu')).toBe(true)
    expect(isFenuMemberName('Fenu (Batch 17)')).toBe(true)
    expect(isFenuMemberName('Temu (Batch 17)')).toBe(false)

    const families: AssignableFamily[] = [
      { id: 'ls2019-fam-1', name: 'Group 1', status: 'active' },
      { id: 'ls2019-fam-2', name: 'Group 2', status: 'active' },
      { id: 'ls2019-fam-9', name: 'Group 9', status: 'active' },
      { id: 'fam-archived', name: 'Old Group', status: 'archived' },
    ]
    const members: AssignableMember[] = [
      { id: 'm1', fullName: 'Member 1', status: 'active', familyId: 'ls2019-fam-1' },
      { id: 'm2', fullName: 'Member 2', status: 'active', familyId: 'ls2019-fam-1' },
      { id: 'm3', fullName: 'Member 3', status: 'active', familyId: 'ls2019-fam-2' },
      { id: 'm4', fullName: 'Member 4', status: 'active', familyId: 'ls2019-fam-2' },
      { id: 'ls2019-mem-g5-04', fullName: 'Temu (Batch 17)', status: 'active', familyId: 'ls2019-fam-1' },
      { id: 'm9', fullName: 'Member 9', status: 'active', familyId: 'ls2019-fam-9' },
    ]

    const smallest = pickLeastPopulatedActiveFamily(
      families,
      new Map([
        ['ls2019-fam-1', 3],
        ['ls2019-fam-2', 2],
        ['ls2019-fam-9', 1],
        ['fam-archived', 0],
      ]),
    )
    expect(smallest?.id).toBe('ls2019-fam-9')

    const plan = planFenuLeastFamilyAssignment({
      families,
      members,
      memberPrivateById: {
        'ls2019-mem-g5-04': '0941792058',
      },
    })

    expect(plan).toMatchObject({
      action: 'create',
      targetMemberId: FENU_CANONICAL_MEMBER_ID,
      memberName: 'Fenu (Batch 17)',
      targetFamilyId: 'ls2019-fam-9',
      targetFamilyName: 'Group 9',
      setFenuPhone: FENU_CANONICAL_PHONE,
      clearDuplicatePhoneMemberIds: ['ls2019-mem-g5-04'],
    })
  })

  it('assigns an existing unassigned custom Fenu to the least-populated family without creating a duplicate', () => {
    const families: AssignableFamily[] = [
      { id: 'ls2019-fam-2', name: 'Group 2', status: 'active' },
      { id: 'ls2019-fam-7', name: 'Group 7', status: 'active' },
    ]
    const members: AssignableMember[] = [
      { id: 'm1', fullName: 'Member 1', status: 'active', familyId: 'ls2019-fam-2' },
      { id: 'm2', fullName: 'Member 2', status: 'active', familyId: 'ls2019-fam-2' },
      { id: 'm3', fullName: 'Member 3', status: 'active', familyId: 'ls2019-fam-7' },
      { id: 'mem-custom-fenu', fullName: 'Fenu', status: 'active', familyId: null },
      { id: 'ls2019-mem-g5-04', fullName: 'Temu (Batch 17)', status: 'active', familyId: 'ls2019-fam-2' },
    ]

    const plan = planFenuLeastFamilyAssignment({
      families,
      members,
      memberPrivateById: {
        'mem-custom-fenu': '+251941792058',
        'ls2019-mem-g5-04': '0941792058',
      },
    })

    expect(plan).toMatchObject({
      action: 'assign-existing',
      targetMemberId: 'mem-custom-fenu',
      memberName: 'Fenu',
      previousFamilyId: null,
      targetFamilyId: 'ls2019-fam-7',
      setFenuPhone: null,
      clearDuplicatePhoneMemberIds: ['ls2019-mem-g5-04'],
    })

    // Once Fenu is assigned and Temu duplicate phone is cleared, planner returns noop
    const cleanPass = planFenuLeastFamilyAssignment({
      families,
      members: members.map((m) =>
        m.id === 'mem-custom-fenu' ? { ...m, familyId: 'ls2019-fam-7' } : m,
      ),
      memberPrivateById: {
        'mem-custom-fenu': '0941792058',
      },
    })
    expect(cleanPass.action).toBe('noop')
  })
})


