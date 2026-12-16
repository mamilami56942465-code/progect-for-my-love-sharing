import { describe, expect, it } from 'vitest'
import {
  planLiveRosterDeduplication,
  planRemoveUnassignedThree,
} from './rosterDeduplication'

describe('planLiveRosterDeduplication', () => {
  it('removes confirmed retired canonical records, deletes their portals, and applies duplicate-phone fixes', () => {
    const plan = planLiveRosterDeduplication({
      members: [
        { id: 'ls2019-mem-g1-01', fullName: 'Thoone (Batch 18)', status: 'active', familyId: 'ls2019-fam-1', memberCode: '101' },
        { id: 'ls2019-mem-g1-03', fullName: 'Etsub (Batch 18)', status: 'active', familyId: 'ls2019-fam-1', memberCode: '103' },
        { id: 'ls2019-mem-g2-05', fullName: 'Mahi (Batch 17)', status: 'active', familyId: 'ls2019-fam-2', memberCode: '115' },
        { id: 'ls2019-mem-g4-02', fullName: 'Mery (Batch 18)', status: 'active', familyId: 'ls2019-fam-4', memberCode: '129' },
        { id: 'ls2019-mem-g5-01', fullName: 'Meron (Batch 18)', status: 'active', familyId: 'ls2019-fam-5', memberCode: '138' },
        { id: 'ls2019-mem-g5-08', fullName: 'Iyasu (Batch 16)', status: 'active', familyId: 'ls2019-fam-5', memberCode: '145' },
        { id: 'ls2019-mem-g6-10', fullName: 'Meron (Batch 18)', status: 'active', familyId: 'ls2019-fam-6', memberCode: '199' },
        { id: 'ls2019-mem-g8-06', fullName: 'Takeba (Batch 17)', status: 'active', familyId: 'ls2019-fam-8', memberCode: '168' },
        { id: 'ls2019-mem-p8-2', fullName: 'Mahi', status: 'active', familyId: 'ls2019-fam-8', memberCode: '195' },
        { id: 'ls2019-mem-g9-01', fullName: 'Etsubdink (Ithub dink) (Batch 18)', status: 'active', familyId: 'ls2019-fam-9', memberCode: '171' },
        { id: 'ls2019-mem-g9-02', fullName: 'Minte (Batch 18)', status: 'active', familyId: 'ls2019-fam-9', memberCode: '172' },
        { id: 'ls2019-mem-g9-03', fullName: 'Thoone (Batch 18)', status: 'active', familyId: 'ls2019-fam-9', memberCode: '173' },
        { id: 'ls2019-mem-p9-2', fullName: 'Abigu', status: 'active', familyId: 'ls2019-fam-9', memberCode: '197' },
      ],
      memberPrivateById: {
        'ls2019-mem-g1-03': '0904825253',
        'ls2019-mem-g2-05': '0964520010',
        'ls2019-mem-g4-02': '0980214145',
        'ls2019-mem-g5-01': '0980214145',
        'ls2019-mem-g5-08': '0965925455',
        'ls2019-mem-g6-10': '0966892167',
        'ls2019-mem-g8-06': '0968895356',
        'ls2019-mem-p8-2': '0964520010',
        'ls2019-mem-g9-01': '0904825253',
        'ls2019-mem-g9-02': '0913380801',
        'ls2019-mem-g9-03': '0912987803',
        'ls2019-mem-p9-2': '0913380801',
      },
      currentParentMemberIds: ['ls2019-mem-p8-2', 'ls2019-mem-p9-2'],
      portals: [
        { code: '101', memberId: 'ls2019-mem-g1-01' },
        { code: '115', memberId: 'ls2019-mem-g2-05' },
        { code: '171', memberId: 'ls2019-mem-g9-01' },
        { code: '199', memberId: 'ls2019-mem-g6-10' },
        { code: '195', memberId: 'ls2019-mem-p8-2' },
      ],
    })

    expect(plan.membersToDelete.map((d) => d.memberId).sort()).toEqual([
      'ls2019-mem-g1-01',
      'ls2019-mem-g2-05',
      'ls2019-mem-g6-10',
      'ls2019-mem-g9-01',
      'ls2019-mem-g9-03',
    ])
    expect(plan.portalCodesToDelete.sort()).toEqual(['101', '115', '171', '199'])

    const phoneFixById = new Map(plan.phoneUpdates.map((u) => [u.memberId, u.nextPhone]))
    expect(phoneFixById.get('ls2019-mem-g5-01')).toBe('0966892167')
    expect(phoneFixById.get('ls2019-mem-g9-02')).toBeNull()
    expect(phoneFixById.get('ls2019-mem-g8-06')).toBeNull()
    expect(phoneFixById.get('ls2019-mem-g5-08')).toBeNull()
    // Mery keeps 0980214145 untouched
    expect(phoneFixById.has('ls2019-mem-g4-02')).toBe(false)
  })

  it('removes custom duplicate members matching phone + compatible name, and clears duplicate phone on distinct people', () => {
    const plan = planLiveRosterDeduplication({
      members: [
        { id: 'ls2019-mem-g6-09', fullName: 'Bety (Batch 17)', status: 'active', familyId: 'ls2019-fam-6', memberCode: '198' },
        // Manually entered duplicate of Bety with +251 format
        { id: 'mem-manual-bety', fullName: 'Bety', status: 'active', familyId: 'ls2019-fam-2', memberCode: '204' },
        // Distinct custom member accidentally given Bety's phone
        { id: 'mem-distinct-person', fullName: 'Selam', status: 'active', familyId: 'ls2019-fam-3', memberCode: '205' },
      ],
      memberPrivateById: {
        'ls2019-mem-g6-09': '0929796359',
        'mem-manual-bety': '+251929796359',
        'mem-distinct-person': '0929796359',
      },
      currentParentMemberIds: [],
      portals: [
        { code: '198', memberId: 'ls2019-mem-g6-09' },
        { code: '204', memberId: 'mem-manual-bety' },
        { code: '205', memberId: 'mem-distinct-person' },
      ],
    })

    expect(plan.membersToDelete.map((d) => d.memberId)).toEqual(['mem-manual-bety'])
    expect(plan.portalCodesToDelete).toEqual(['204'])
    // Distinct person is NOT deleted; only their duplicate phone is cleared
    expect(plan.phoneUpdates).toEqual([
      expect.objectContaining({
        memberId: 'mem-distinct-person',
        nextPhone: null,
      }),
    ])
  })

  it('produces zero changes when the roster is already clean and never overwrites leader manual phone edits', () => {
    const plan = planLiveRosterDeduplication({
      members: [
        { id: 'ls2019-mem-g5-01', fullName: 'Meron (Batch 18)', status: 'active', familyId: 'ls2019-fam-5', memberCode: '138' },
        { id: 'ls2019-mem-g8-06', fullName: 'Takeba (Batch 17)', status: 'active', familyId: 'ls2019-fam-8', memberCode: '168' },
      ],
      memberPrivateById: {
        'ls2019-mem-g5-01': '0966892167',
        // Leader already entered Takeba's real new number
        'ls2019-mem-g8-06': '0911223344',
      },
      currentParentMemberIds: [],
      portals: [
        { code: '138', memberId: 'ls2019-mem-g5-01' },
        { code: '168', memberId: 'ls2019-mem-g8-06' },
      ],
    })

    expect(plan.membersToDelete).toEqual([])
    expect(plan.portalCodesToDelete).toEqual([])
    expect(plan.phoneUpdates).toEqual([])
  })
})

describe('planRemoveUnassignedThree', () => {
  it('removes unassigned Thoone, #124 Yalew Belete, and #179 Clev while preserving an already-assigned Clev', () => {
    const plan = planRemoveUnassignedThree({
      activeFamilyIds: ['ls2019-fam-2', 'ls2019-fam-3', 'ls2019-fam-6', 'ls2019-fam-9'],
      members: [
        { id: 'ls2019-mem-g9-03', fullName: 'Thoone (Batch 18)', status: 'active', familyId: null, memberCode: '173' },
        { id: 'ls2019-mem-g3-06', fullName: 'Yalew Belete (Batch 17)', status: 'active', familyId: null, memberCode: '124' },
        { id: 'ls2019-mem-g2-09', fullName: 'Clev', status: 'active', familyId: null, memberCode: '179' },
        { id: 'mem-assigned-clev', fullName: 'Cleve', status: 'active', familyId: 'ls2019-fam-6', memberCode: '204' },
        { id: 'ls2019-mem-g1-02', fullName: 'Abeni (Batch 18)', status: 'active', familyId: 'ls2019-fam-2', memberCode: '102' },
      ],
      currentParentMemberIds: [],
      portals: [
        { code: '173', memberId: 'ls2019-mem-g9-03' },
        { code: '124', memberId: 'ls2019-mem-g3-06' },
        { code: '179', memberId: 'ls2019-mem-g2-09' },
        { code: '204', memberId: 'mem-assigned-clev' },
        { code: '102', memberId: 'ls2019-mem-g1-02' },
      ],
    })

    expect(plan.membersToDelete.map((d) => d.memberId).sort()).toEqual([
      'ls2019-mem-g2-09',
      'ls2019-mem-g3-06',
      'ls2019-mem-g9-03',
    ])
    expect(plan.portalCodesToDelete.sort()).toEqual(['124', '173', '179'])
  })

  it('removes Thoone and Yalew Belete even if assigned, while keeping #179 Clev when Clev is assigned with no duplicate', () => {
    const plan = planRemoveUnassignedThree({
      activeFamilyIds: ['ls2019-fam-2', 'ls2019-fam-3', 'ls2019-fam-9'],
      members: [
        { id: 'ls2019-mem-g9-03', fullName: 'Thoone (Batch 18)', status: 'active', familyId: 'ls2019-fam-9', memberCode: '173' },
        { id: 'ls2019-mem-g3-06', fullName: 'Yalew Belete (Batch 17)', status: 'active', familyId: 'ls2019-fam-3', memberCode: '124' },
        { id: 'ls2019-mem-g2-09', fullName: 'Clev', status: 'active', familyId: 'ls2019-fam-2', memberCode: '179' },
      ],
      currentParentMemberIds: [],
      portals: [
        { code: '173', memberId: 'ls2019-mem-g9-03' },
        { code: '124', memberId: 'ls2019-mem-g3-06' },
        { code: '179', memberId: 'ls2019-mem-g2-09' },
      ],
    })

    expect(plan.membersToDelete.map((d) => d.memberId).sort()).toEqual([
      'ls2019-mem-g3-06',
      'ls2019-mem-g9-03',
    ])
    expect(plan.portalCodesToDelete.sort()).toEqual(['124', '173'])
    expect(plan.affectedFamilyIds.sort()).toEqual(['ls2019-fam-3', 'ls2019-fam-9'])
  })
})

