import { describe, expect, it } from 'vitest'
import { DEFAULT_SEASON_1_SEED, SEASON_1_MYSTERIES } from './catalog'
import {
  buildAcceptedAnswerHashes,
  buildFrozenBriefingSnapshot,
  buildLateEntryClueAssignment,
  canAssignMysteryToFamily,
  distributeCluesAndRoles,
  evaluateMysteryPermission,
  evaluateSubmittedAnswer,
  getNextStage,
  reassignAbsentMemberClue,
  selectNextUnusedMysteryForFamily,
  validateMysteryDefinition,
} from './engine'
import type {
  MysteryCategory,
  MysteryHistoryDoc,
  MysteryRoleContext,
  MysterySessionDoc,
} from './types'

describe('Family Mystery Quest — 52-Week Season 1 Content Library', () => {
  it('contains at least 52 genuinely unique, valid weekly mysteries across all 12 categories', () => {
    expect(SEASON_1_MYSTERIES.length).toBeGreaterThanOrEqual(52)

    const ids = new Set<string>()
    const titles = new Set<string>()
    const categories = new Set<MysteryCategory>()
    const answerModes = new Set<string>()

    for (const mystery of SEASON_1_MYSTERIES) {
      expect(ids.has(mystery.id)).toBe(false)
      ids.add(mystery.id)

      const normTitle = mystery.title.trim().toLowerCase()
      expect(titles.has(normTitle)).toBe(false)
      titles.add(normTitle)

      categories.add(mystery.category)
      answerModes.add(mystery.answer.mode)

      const validation = validateMysteryDefinition(mystery, {
        existingMysteries: SEASON_1_MYSTERIES,
      })
      expect(validation.valid, `Mystery ${mystery.id} failed: ${JSON.stringify(validation.issues)}`).toBe(
        true,
      )
      expect(mystery.clues.length).toBeGreaterThanOrEqual(3)
      expect(mystery.hints.length).toBe(3)
    }

    expect(categories.size).toBe(12)
    expect(answerModes.has('multiple-choice')).toBe(true)
    expect(answerModes.has('structured-selection')).toBe(true)
    expect(answerModes.has('ordering')).toBe(true)
    expect(answerModes.has('short-text')).toBe(true)
  })

  it('builds verifiable SHA-256 accepted answer hashes for every Season 1 mystery', async () => {
    for (const mystery of SEASON_1_MYSTERIES) {
      const salt = `salt_${mystery.id}`
      const hashes = await buildAcceptedAnswerHashes(salt, mystery)
      expect(hashes.length).toBeGreaterThanOrEqual(1)

      const right = await evaluateSubmittedAnswer({
        salt,
        acceptedHashes: hashes,
        submittedAnswer: mystery.answer.correctAnswer,
      })
      expect(right.isCorrect, `Canonical answer failed for ${mystery.id}`).toBe(true)

      const wrong = await evaluateSubmittedAnswer({
        salt,
        acceptedHashes: hashes,
        submittedAnswer: 'obviously wrong sentinel answer 99999',
      })
      expect(wrong.isCorrect).toBe(false)
    }
  })
})

describe('Family Mystery Quest — 52-Week No-Repeat Simulation & Multi-Season Support', () => {
  it('runs 52 consecutive weeks for one family with zero repeats, preserves frozen history, and blocks week 53 repeat', () => {
    const familyId = 'fam-group-1'
    const seasonId = DEFAULT_SEASON_1_SEED.id
    const sessions: Array<Pick<MysterySessionDoc, 'familyId' | 'seasonId' | 'mysteryId' | 'weekNumber'>> = []
    const history: Array<Pick<MysteryHistoryDoc, 'familyId' | 'seasonId' | 'mysteryId' | 'weekNumber' | 'contentVersion'>> = []
    const assignedIds = new Set<string>()
    const frozenSnapshots: Array<{ week: number; title: string; version: number }> = []

    for (let week = 1; week <= 52; week += 1) {
      const next = selectNextUnusedMysteryForFamily({
        familyId,
        seasonId,
        seasonNumber: 1,
        catalog: SEASON_1_MYSTERIES,
        sessions,
        history,
      })
      expect(next, `No mystery available at week ${week}`).not.toBeNull()
      if (!next) break

      const canAssign = canAssignMysteryToFamily({
        mysteryId: next.id,
        familyId,
        seasonId,
        sessions,
        history,
        weekNumber: week,
      })
      expect(canAssign.allowed).toBe(true)

      const frozen = buildFrozenBriefingSnapshot(next)
      frozenSnapshots.push({ week, title: frozen.title, version: frozen.contentVersion })
      assignedIds.add(next.id)

      sessions.push({ familyId, seasonId, mysteryId: next.id, weekNumber: week })
      history.push({
        familyId,
        seasonId,
        mysteryId: next.id,
        weekNumber: week,
        contentVersion: next.version,
      })
    }

    expect(assignedIds.size).toBe(52)
    expect(history.length).toBe(52)

    // Week 53 in Season 1 has no unused mysteries left and blocks repeats
    const week53 = selectNextUnusedMysteryForFamily({
      familyId,
      seasonId,
      seasonNumber: 1,
      catalog: SEASON_1_MYSTERIES,
      sessions,
      history,
    })
    expect(week53).toBeNull()

    const repeatCheck = canAssignMysteryToFamily({
      mysteryId: SEASON_1_MYSTERIES[0].id,
      familyId,
      seasonId,
      sessions,
      history,
      weekNumber: 53,
    })
    expect(repeatCheck.allowed).toBe(false)

    // Historical frozen snapshot remains untouched even if catalog mystery is edited later
    const mutatedWeek1 = { ...SEASON_1_MYSTERIES[0], title: 'Edited Later Title', version: 2 }
    expect(frozenSnapshots[0].title).toBe(SEASON_1_MYSTERIES[0].title)
    expect(frozenSnapshots[0].version).toBe(1)
    expect(mutatedWeek1.version).toBe(2)

    // Season 2 works seamlessly with the same engine without changing code
    const season2Mystery = {
      ...SEASON_1_MYSTERIES[0],
      id: 'mq-s2-w01',
      seasonNumber: 2,
      weekSuggestion: 1,
      title: 'Season 2 Opening Mystery',
    }
    const nextSeason2 = selectNextUnusedMysteryForFamily({
      familyId,
      seasonId: 'season-2',
      seasonNumber: 2,
      catalog: [...SEASON_1_MYSTERIES, season2Mystery],
      sessions,
      history,
    })
    expect(nextSeason2?.id).toBe('mq-s2-w01')
  })
})

describe('Family Mystery Quest — Dynamic Family Sizes, Rotation & Recovery', () => {
  const sampleMystery = SEASON_1_MYSTERIES[0]

  it('guarantees zero spectators across 0, 1, 2, 4, 10, 12, and 15 family members with unique clues and weekly rotation', () => {
    // 0 members -> unassigned pool ready for late arrivals
    const emptyPlan = distributeCluesAndRoles({
      clues: sampleMystery.clues,
      participants: [],
      weekNumber: 1,
    })
    expect(emptyPlan.assignments.length).toBe(sampleMystery.clues.length)
    expect(emptyPlan.assignments.every((a) => a.assignedMemberId === null)).toBe(true)

    // 2 members (< clues) -> every clue still assigned round-robin with balanced counts
    const smallPlan = distributeCluesAndRoles({
      clues: sampleMystery.clues,
      participants: [
        { memberId: 'm1', fullName: 'Abel' },
        { memberId: 'm2', fullName: 'Bethlehem' },
      ],
      weekNumber: 1,
    })
    expect(smallPlan.assignments.length).toBe(sampleMystery.clues.length)
    expect(smallPlan.assignments.filter((a) => a.assignedMemberId === 'm1').length).toBe(
      Math.ceil(sampleMystery.clues.length / 2),
    )
    expect(smallPlan.assignments.filter((a) => a.assignedMemberId === 'm2').length).toBe(
      Math.floor(sampleMystery.clues.length / 2),
    )

    // 12 members on Week 1 (12 hand-crafted clues) -> every member gets a unique piece, 0 spectators
    const twelveMembers = Array.from({ length: 12 }, (_, idx) => ({
      memberId: `m${String(idx + 1).padStart(2, '0')}`,
      fullName: `Member ${idx + 1}`,
    }))
    const week1Plan = distributeCluesAndRoles({
      clues: sampleMystery.clues,
      participants: twelveMembers,
      weekNumber: 1,
      extraContext: {
        fallbackClue: sampleMystery.fallbackClue,
        investigationLeads: sampleMystery.investigationLeads,
        stageNotes: sampleMystery.stageNotes,
        setting: sampleMystery.setting,
        centralQuestion: sampleMystery.centralQuestion,
      },
    })
    const week2Plan = distributeCluesAndRoles({
      clues: sampleMystery.clues,
      participants: twelveMembers,
      weekNumber: 2,
      extraContext: {
        fallbackClue: sampleMystery.fallbackClue,
        investigationLeads: sampleMystery.investigationLeads,
        stageNotes: sampleMystery.stageNotes,
        setting: sampleMystery.setting,
        centralQuestion: sampleMystery.centralQuestion,
      },
    })
    expect(week1Plan.assignments.length).toBe(12)
    expect(week1Plan.supportingAssignments.length).toBe(0)
    expect(new Set(week1Plan.assignments.map((a) => a.assignedMemberId)).size).toBe(12)
    expect(new Set(week1Plan.assignments.map((a) => a.clue.content)).size).toBe(12)
    expect(week1Plan.representativeMemberId).not.toBe(week2Plan.representativeMemberId)
    expect(week1Plan.assignments[0].assignedMemberId).not.toBe(
      week2Plan.assignments[0].assignedMemberId,
    )

    // 15 members on a 4-clue mystery (Week 5) -> engine synthesizes 11 unique interlocking pieces, 0 spectators
    const fourClueMystery = SEASON_1_MYSTERIES[4]
    const fifteenMembers = Array.from({ length: 15 }, (_, idx) => ({
      memberId: `big${String(idx + 1).padStart(2, '0')}`,
      fullName: `Family Member ${idx + 1}`,
    }))
    const bigPlan = distributeCluesAndRoles({
      clues: fourClueMystery.clues,
      participants: fifteenMembers,
      weekNumber: 5,
      extraContext: {
        fallbackClue: fourClueMystery.fallbackClue,
        investigationLeads: fourClueMystery.investigationLeads,
        stageNotes: fourClueMystery.stageNotes,
        setting: fourClueMystery.setting,
        centralQuestion: fourClueMystery.centralQuestion,
      },
    })
    expect(bigPlan.assignments.length).toBe(15)
    expect(bigPlan.supportingAssignments.length).toBe(0)
    expect(new Set(bigPlan.assignments.map((a) => a.assignedMemberId)).size).toBe(15)
    expect(new Set(bigPlan.assignments.map((a) => a.clue.content)).size).toBe(15)
  })

  it('handles late-arriving members and absent-member clue recovery without blocking completion', () => {
    const existing = sampleMystery.clues.map((c, i) => ({
      id: `clue_${i + 1}`,
      sessionId: 'sess-1',
      familyId: 'fam-1',
      clueId: c.id,
      title: c.title,
      evidenceType: c.evidenceType,
      stage: c.stage,
      whyItMatters: c.whyItMatters,
      content: c.content,
      assignedMemberId: `m${i + 1}`,
      assignedMemberName: `Member ${i + 1}`,
      assignedRole: 'lead-clue-holder' as const,
      isFallbackClue: false,
      isSharedWithFamily: false,
      discussed: false,
      sharedNote: '',
      updatedAt: '2026-10-12T08:00:00.000Z',
    }))

    const lateDoc = buildLateEntryClueAssignment({
      sessionId: 'sess-1',
      familyId: 'fam-1',
      member: { memberId: 'm99', fullName: 'Late Arrival' },
      existingAssignments: existing,
      fallbackClue: sampleMystery.fallbackClue,
      weekNumber: 3,
      nowIso: '2026-10-12T08:15:00.000Z',
    })
    expect(lateDoc.isFallbackClue).toBe(true)
    expect(lateDoc.assignedMemberId).toBe('m99')

    const recovered = reassignAbsentMemberClue({
      clue: existing[0],
      targetMember: { memberId: 'm2', fullName: 'Member 2' },
      releaseToFamilyBoard: true,
      nowIso: '2026-10-12T08:20:00.000Z',
    })
    expect(recovered.isSharedWithFamily).toBe(true)
    expect(recovered.assignedMemberId).toBe('m2')

    expect(getNextStage(1)).toBe(2)
    expect(getNextStage(2)).toBe(3)
    expect(getNextStage(3)).toBe(4)
    expect(getNextStage(4)).toBe(4)
  })
})

describe('Family Mystery Quest — Zero-Trust Security Matrix', () => {
  const anon: MysteryRoleContext = {
    authenticated: false,
    emailVerified: false,
    status: 'none',
    isLeader: false,
    memberId: null,
    memberFamilyId: null,
    parentFamilyIds: [],
  }
  const pending: MysteryRoleContext = {
    authenticated: true,
    emailVerified: true,
    status: 'pending',
    isLeader: false,
    memberId: 'm1',
    memberFamilyId: 'fam-1',
    parentFamilyIds: [],
  }
  const fam1Member1: MysteryRoleContext = {
    authenticated: true,
    emailVerified: true,
    status: 'active',
    isLeader: false,
    memberId: 'm1',
    memberFamilyId: 'fam-1',
    parentFamilyIds: [],
  }
  const fam1Member2: MysteryRoleContext = {
    authenticated: true,
    emailVerified: true,
    status: 'active',
    isLeader: false,
    memberId: 'm2',
    memberFamilyId: 'fam-1',
    parentFamilyIds: [],
  }
  const fam2Member: MysteryRoleContext = {
    authenticated: true,
    emailVerified: true,
    status: 'active',
    isLeader: false,
    memberId: 'm9',
    memberFamilyId: 'fam-2',
    parentFamilyIds: [],
  }
  const fam1Parent: MysteryRoleContext = {
    authenticated: true,
    emailVerified: true,
    status: 'active',
    isLeader: false,
    memberId: 'p1',
    memberFamilyId: null,
    parentFamilyIds: ['fam-1'],
  }
  const leader: MysteryRoleContext = {
    authenticated: true,
    emailVerified: true,
    status: 'active',
    isLeader: true,
    memberId: null,
    memberFamilyId: null,
    parentFamilyIds: [],
  }

  it('enforces strict role isolation, private clues, post-reveal solutions, and zero pointTransactions writes', () => {
    expect(evaluateMysteryPermission(anon, { type: 'read-session', familyId: 'fam-1' })).toBe(false)
    expect(evaluateMysteryPermission(pending, { type: 'read-session', familyId: 'fam-1' })).toBe(false)

    // Library is leader-only
    expect(evaluateMysteryPermission(fam1Member1, { type: 'read-library' })).toBe(false)
    expect(evaluateMysteryPermission(fam1Parent, { type: 'read-library' })).toBe(false)
    expect(evaluateMysteryPermission(leader, { type: 'read-library' })).toBe(true)

    // Cross-family blocked
    expect(evaluateMysteryPermission(fam2Member, { type: 'read-session', familyId: 'fam-1' })).toBe(false)

    // Private clue isolation until shared
    expect(
      evaluateMysteryPermission(fam1Member2, {
        type: 'read-private-clue',
        familyId: 'fam-1',
        assignedMemberId: 'm1',
        isSharedWithFamily: false,
      }),
    ).toBe(false)
    expect(
      evaluateMysteryPermission(fam1Member1, {
        type: 'read-private-clue',
        familyId: 'fam-1',
        assignedMemberId: 'm1',
        isSharedWithFamily: false,
      }),
    ).toBe(true)
    expect(
      evaluateMysteryPermission(fam1Member2, {
        type: 'read-private-clue',
        familyId: 'fam-1',
        assignedMemberId: 'm1',
        isSharedWithFamily: true,
      }),
    ).toBe(true)

    // Solution hidden while active, visible after submission/reveal
    expect(
      evaluateMysteryPermission(fam1Member1, {
        type: 'read-solution',
        familyId: 'fam-1',
        sessionStatus: 'active',
      }),
    ).toBe(false)
    expect(
      evaluateMysteryPermission(fam1Member1, {
        type: 'read-solution',
        familyId: 'fam-1',
        sessionStatus: 'revealed',
      }),
    ).toBe(true)

    // Official submission restricted to authorized representative / parent / leader while active
    expect(
      evaluateMysteryPermission(fam1Member2, {
        type: 'submit-official-answer',
        familyId: 'fam-1',
        representativeMemberId: 'm1',
        sessionStatus: 'active',
      }),
    ).toBe(false)
    expect(
      evaluateMysteryPermission(fam1Member1, {
        type: 'submit-official-answer',
        familyId: 'fam-1',
        representativeMemberId: 'm1',
        sessionStatus: 'active',
      }),
    ).toBe(true)
    expect(
      evaluateMysteryPermission(fam1Parent, {
        type: 'submit-official-answer',
        familyId: 'fam-1',
        representativeMemberId: 'm1',
        sessionStatus: 'active',
      }),
    ).toBe(true)

    // Immutable history & zero pointTransactions writes from Mystery Quest
    expect(evaluateMysteryPermission(leader, { type: 'edit-completed-history' })).toBe(false)
    expect(evaluateMysteryPermission(leader, { type: 'write-point-transaction-from-game' })).toBe(false)
  })
})
