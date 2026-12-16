import { describe, expect, it } from 'vitest'
import {
  allocateNextMemberCode,
  buildPrintableIdDocumentHtml,
  computeMemberPortalSnapshot,
  getLoveShare2019CodeMap,
  isValidMemberCode,
  normalizeMemberCode,
} from './memberCodeModel'
import {
  LOVE_SHARE_2019_GROUPS,
  LOVE_SHARE_2019_RETIRED_DUPLICATE_MAP,
} from './loveShare2019Directory'

describe('3-digit member code model', () => {
  it('assigns unique 3-digit codes (102–203, skipping retired slots) to all 97 members without shifting original IDs', () => {
    const codeMap = getLoveShare2019CodeMap()
    const values = Object.values(codeMap)
    expect(values.length).toBe(97)
    expect(new Set(values).size).toBe(97)
    expect(codeMap['ls2019-mem-g1-02']).toBe('102')
    expect(codeMap['ls2019-mem-g1-03']).toBe('103')
    expect(codeMap['ls2019-mem-g2-06']).toBe('116')
    expect(codeMap['ls2019-mem-g3-05']).toBe('123')
    expect(codeMap['ls2019-mem-g3-07']).toBe('125')
    expect(codeMap['ls2019-mem-g9-02']).toBe('172')
    expect(codeMap['ls2019-mem-g9-04']).toBe('174')
    expect(codeMap['ls2019-mem-g9-08']).toBe('178')
    expect(codeMap['ls2019-mem-g2-09']).toBe('179')
    expect(codeMap['ls2019-mem-p1-1']).toBe('180')
    expect(codeMap['ls2019-mem-p9-2']).toBe('197')
    expect(codeMap['ls2019-mem-g6-09']).toBe('198')
    expect(codeMap['ls2019-mem-g8-09']).toBe('200')
    expect(codeMap['ls2019-mem-g8-10']).toBe('201')
    expect(codeMap['ls2019-mem-g9-09']).toBe('202')
    expect(codeMap['ls2019-mem-g2-10']).toBe('203')
    expect(values).not.toContain('124')
    expect(values).not.toContain('173')
    for (const code of values) {
      expect(isValidMemberCode(code)).toBe(true)
    }
  })

  it('allocates the smallest unused 3-digit code and normalizes input', () => {
    expect(normalizeMemberCode(' 1a0-5b9 ')).toBe('105')
    expect(allocateNextMemberCode(['101', '102', '104'])).toBe('103')
    const retired = Object.values(LOVE_SHARE_2019_RETIRED_DUPLICATE_MAP).map((r) => r.retiredCode)
    expect(allocateNextMemberCode([...Object.values(getLoveShare2019CodeMap()), ...retired])).toBe('204')
  })

  it('computes member portal snapshot with only own family, points, evaluation, and activities', () => {
    const g1 = LOVE_SHARE_2019_GROUPS[0]
    const g2 = LOVE_SHARE_2019_GROUPS[1]
    const targetMember = {
      id: g1.members[0].id,
      fullName: g1.members[0].fullName,
      status: 'active' as const,
      familyId: g1.id,
      memberCode: '101',
    }
    const allMembers = [...g1.members, ...g2.members].map((m) => ({
      id: m.id,
      fullName: m.fullName,
      status: 'active' as const,
      familyId: m.familyId,
    }))
    const snapshot = computeMemberPortalSnapshot({
      member: targetMember,
      code: '101',
      families: [
        { id: g1.id, name: g1.name, status: 'active' },
        { id: g2.id, name: g2.name, status: 'active' },
      ],
      members: allMembers,
      parentAssignments: [
        ...g1.parents.map((p) => ({
          familyId: p.familyId,
          parentName: p.parentName,
          role: p.role,
          status: 'current' as const,
        })),
        ...g2.parents.map((p) => ({
          familyId: p.familyId,
          parentName: p.parentName,
          role: p.role,
          status: 'current' as const,
        })),
      ],
      activities: [
        {
          id: 'act-1',
          name: 'Weekly Fellowship',
          category: 'department-program',
          date: '2026-10-10',
          time: '16:00',
          semesterId: 'sem-1',
          familyId: null,
          participationRequirement: 'expected',
          createdAt: '2026-10-01T00:00:00Z',
          createdBy: 'leader',
        },
        {
          id: 'act-2',
          name: 'Group 2 Private Meeting',
          category: 'family-meeting',
          date: '2026-10-12',
          time: '17:00',
          semesterId: 'sem-1',
          familyId: g2.id,
          participationRequirement: 'expected',
          createdAt: '2026-10-01T00:00:00Z',
          createdBy: 'leader',
        },
      ],
      participationRecords: [
        {
          id: 'part-1',
          activityId: 'act-1',
          semesterId: 'sem-1',
          memberId: targetMember.id,
          memberName: targetMember.fullName,
          familyIdAtTime: g1.id,
          status: 'participated',
          recordedAt: '2026-10-10T18:00:00Z',
          recordedBy: 'leader',
          recordedByName: 'Leader',
          revisions: [],
        },
      ],
      pointTransactions: [
        {
          id: 'tx-1',
          semesterId: 'sem-1',
          policyVersion: null,
          activityId: 'act-1',
          participationId: 'part-1',
          category: 'department-program',
          memberId: targetMember.id,
          familyIdAtTime: g1.id,
          amount: 10,
          source: 'service-contribution',
          reversesTransactionId: null,
          reason: 'Hospitality',
          recordedAt: '2026-10-10T18:00:00Z',
          recordedBy: 'leader',
          recordedByName: 'Leader',
        },
        {
          id: 'tx-2',
          semesterId: 'sem-1',
          policyVersion: null,
          activityId: null,
          participationId: null,
          category: 'team-contribution',
          memberId: g1.members[1].id,
          familyIdAtTime: g1.id,
          amount: 15,
          source: 'team-contribution',
          reversesTransactionId: null,
          reason: 'Group setup',
          recordedAt: '2026-10-11T18:00:00Z',
          recordedBy: 'leader',
          recordedByName: 'Leader',
        },
      ],
      activeSemesterId: 'sem-1',
      approvedPolicy: null,
    })

    expect(snapshot.code).toBe('101')
    expect(snapshot.familyName).toBe(g1.name)
    expect(snapshot.parents.map((p) => p.name)).toEqual(['Habte', 'Tade'])
    expect(snapshot.familyMembers.length).toBe(g1.members.length)
    expect(snapshot.familyMembers.some((m) => m.fullName.includes('Ashenafi'))).toBe(false)
    expect(snapshot.activities.map((a) => a.activityId)).toEqual(['act-1'])
    // 50-point starting constant per member: individual = 50 + 10 = 60; family = avg((g1.members.length * 50 + 25) / g1.members.length)
    expect(snapshot.individualPoints).toBe(60)
    expect(snapshot.familyPoints).toBe(Math.round((g1.members.length * 50 + 25) / g1.members.length))
    expect(snapshot.attendanceRate).toBe(100)
    expect(snapshot.evaluationLabel).toBe('Strong')

    // Deductions reduce below the 50-point starting constant
    const deductedSnapshot = computeMemberPortalSnapshot({
      member: targetMember,
      code: '101',
      families: [{ id: g1.id, name: g1.name, status: 'active' }],
      members: allMembers,
      parentAssignments: [],
      activities: [],
      participationRecords: [],
      pointTransactions: [
        {
          id: 'tx-deduct',
          semesterId: 'sem-1',
          policyVersion: null,
          activityId: null,
          participationId: null,
          category: 'department-program',
          memberId: targetMember.id,
          familyIdAtTime: g1.id,
          amount: -4,
          source: 'participation',
          reversesTransactionId: null,
          reason: 'Missed activity',
          recordedAt: '2026-10-12T18:00:00Z',
          recordedBy: 'leader',
          recordedByName: 'Leader',
        },
      ],
      activeSemesterId: 'sem-1',
      approvedPolicy: null,
    })
    expect(deductedSnapshot.individualPoints).toBe(46)
    expect(deductedSnapshot.familyPoints).toBe(Math.round((g1.members.length * 50 - 4) / g1.members.length))
  })

  it('builds a printable ID document containing 3-digit codes and zero phone numbers', () => {
    const html = buildPrintableIdDocumentHtml({
      title: 'Love Sharing — Member IDs',
      generatedDate: '2026-12-02',
      groups: [
        {
          familyName: 'Group 1 (Habte & Tade)',
          parentsLabel: 'Habte · Tade',
          members: [
            { code: '101', fullName: 'Thoone (Batch 18)' },
            { code: '102', fullName: 'Abeni (Batch 18)' },
          ],
        },
      ],
    })
    expect(html).toContain('101')
    expect(html).toContain('Abeni (Batch 18)')
    expect(html).not.toContain('0912256511')
  })

  it('grants Group 6 parent contacts to Aman 16 (#151) and treats Kute (#190) as a regular member without shifting codes', () => {
    const codeMap = getLoveShare2019CodeMap()
    expect(codeMap['ls2019-mem-g6-05']).toBe('151')
    expect(codeMap['ls2019-mem-p6-1']).toBe('190')

    const g6 = LOVE_SHARE_2019_GROUPS.find((g) => g.id === 'ls2019-fam-6')!
    const members = g6.members.map((m) => ({
      id: m.id,
      fullName: m.fullName,
      status: 'active' as const,
      familyId: m.familyId,
      memberCode: codeMap[m.id],
    }))
    const memberPrivateMap: Record<string, string> = {}
    for (const m of g6.members) {
      if (m.phoneNumber) memberPrivateMap[m.id] = m.phoneNumber
    }
    const parentAssignments = g6.parents.map((p) => ({
      familyId: p.familyId,
      memberId: p.memberId,
      parentName: p.parentName,
      role: p.role,
      status: 'current' as const,
    }))

    const amanMember = members.find((m) => m.id === 'ls2019-mem-g6-05')!
    const kuteMember = members.find((m) => m.id === 'ls2019-mem-p6-1')!

    const amanPortal = computeMemberPortalSnapshot({
      member: amanMember,
      code: '151',
      families: [{ id: g6.id, name: g6.name, status: 'active' }],
      members,
      parentAssignments,
      memberPrivateMap,
      activities: [],
      participationRecords: [],
      pointTransactions: [],
      activeSemesterId: 'sem-1',
      approvedPolicy: null,
    })

    expect(amanPortal.isFamilyParent).toBe(true)
    expect(amanPortal.parentRole).toBe('father')
    expect(amanPortal.familyName).toBe('Group 6 (Aman 16 & Flagot)')
    const kuteContact = amanPortal.childrenContacts?.find((c) => c.memberId === 'ls2019-mem-p6-1')
    expect(kuteContact?.fullName).toBe('Kute')
    expect(kuteContact?.isCoParent).toBe(false)
    expect(kuteContact?.phoneNumber).toBe('+251707197595 / 0908093897')

    const kutePortal = computeMemberPortalSnapshot({
      member: kuteMember,
      code: '190',
      families: [{ id: g6.id, name: g6.name, status: 'active' }],
      members,
      parentAssignments,
      memberPrivateMap,
      activities: [],
      participationRecords: [],
      pointTransactions: [],
      activeSemesterId: 'sem-1',
      approvedPolicy: null,
    })

    expect(kutePortal.isFamilyParent).toBe(false)
    expect(kutePortal.parentRole).toBeNull()
    expect(kutePortal.childrenContacts).toEqual([])
    expect(kutePortal.parents.map((p) => p.name)).toEqual(['Aman 16', 'Flagot'])
  })
})
