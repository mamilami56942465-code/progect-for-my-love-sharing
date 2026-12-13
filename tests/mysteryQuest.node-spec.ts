import assert from 'node:assert/strict'
import test from 'node:test'
import { DEFAULT_SEASON_1_SEED, SEASON_1_MYSTERIES } from '../src/mysteryQuest/catalog'
import {
  buildAcceptedAnswerHashes,
  buildLateEntryClueAssignment,
  canAssignMysteryToFamily,
  distributeCluesAndRoles,
  evaluateMysteryPermission,
  evaluateSubmittedAnswer,
  selectNextUnusedMysteryForFamily,
  validateMysteryDefinition,
} from '../src/mysteryQuest/engine'

test('Season 1 ships 52 unique, validated weekly mysteries across all 12 categories', () => {
  assert.equal(SEASON_1_MYSTERIES.length, 52)
  const ids = new Set(SEASON_1_MYSTERIES.map((m) => m.id))
  const titles = new Set(SEASON_1_MYSTERIES.map((m) => m.title.trim().toLowerCase()))
  const categories = new Set(SEASON_1_MYSTERIES.map((m) => m.category))

  assert.equal(ids.size, 52)
  assert.equal(titles.size, 52)
  assert.equal(categories.size, 12)

  for (const m of SEASON_1_MYSTERIES) {
    const res = validateMysteryDefinition(m, { existingMysteries: SEASON_1_MYSTERIES })
    assert.equal(res.valid, true, `Validation failed for ${m.id}: ${JSON.stringify(res.issues)}`)
  }
})

test('52-week consecutive allocation yields zero repeats and blocks week 53 repeat', () => {
  const sessions: Array<{ familyId: string; seasonId: string; mysteryId: string; weekNumber: number }> = []
  const history: Array<{ familyId: string; seasonId: string; mysteryId: string; weekNumber: number }> = []

  for (let week = 1; week <= 52; week += 1) {
    const picked = selectNextUnusedMysteryForFamily({
      familyId: 'fam-1',
      seasonId: DEFAULT_SEASON_1_SEED.id,
      seasonNumber: 1,
      catalog: SEASON_1_MYSTERIES,
      sessions,
      history,
    })
    assert.ok(picked, `Expected unused mystery for week ${week}`)
    const check = canAssignMysteryToFamily({
      mysteryId: picked.id,
      familyId: 'fam-1',
      seasonId: DEFAULT_SEASON_1_SEED.id,
      sessions,
      history,
      weekNumber: week,
    })
    assert.equal(check.allowed, true)
    sessions.push({ familyId: 'fam-1', seasonId: DEFAULT_SEASON_1_SEED.id, mysteryId: picked.id, weekNumber: week })
    history.push({ familyId: 'fam-1', seasonId: DEFAULT_SEASON_1_SEED.id, mysteryId: picked.id, weekNumber: week })
  }

  assert.equal(new Set(history.map((h) => h.mysteryId)).size, 52)
  const week53 = selectNextUnusedMysteryForFamily({
    familyId: 'fam-1',
    seasonId: DEFAULT_SEASON_1_SEED.id,
    seasonNumber: 1,
    catalog: SEASON_1_MYSTERIES,
    sessions,
    history,
  })
  assert.equal(week53, null)
})

test('Answer hashing matches canonical answers across all 4 answer modes', async () => {
  const sampleByMode = ['multiple-choice', 'structured-selection', 'ordering', 'short-text'].map(
    (mode) => SEASON_1_MYSTERIES.find((m) => m.answer.mode === mode)!,
  )
  for (const mystery of sampleByMode) {
    assert.ok(mystery)
    const hashes = await buildAcceptedAnswerHashes('test-salt', mystery)
    const ok = await evaluateSubmittedAnswer({
      salt: 'test-salt',
      acceptedHashes: hashes,
      submittedAnswer: mystery.answer.correctAnswer,
    })
    assert.equal(ok.isCorrect, true)
  }
})

test('Dynamic clue distribution, late entry, and strict RBAC guards behave deterministically', () => {
  const m = SEASON_1_MYSTERIES[0]
  const plan = distributeCluesAndRoles({
    clues: m.clues,
    participants: [
      { memberId: 'm1', fullName: 'A' },
      { memberId: 'm2', fullName: 'B' },
      { memberId: 'm3', fullName: 'C' },
      { memberId: 'm4', fullName: 'D' },
      { memberId: 'm5', fullName: 'E' },
      { memberId: 'm6', fullName: 'F' },
    ],
    weekNumber: 4,
  })
  assert.equal(plan.assignments.length, 4)
  assert.equal(plan.supportingAssignments.length, 2)

  const late = buildLateEntryClueAssignment({
    sessionId: 's1',
    familyId: 'f1',
    member: { memberId: 'm7', fullName: 'G' },
    existingAssignments: [],
    fallbackClue: m.fallbackClue,
    weekNumber: 4,
    nowIso: '2026-10-12T08:00:00.000Z',
  })
  assert.equal(late.isFallbackClue, true)

  assert.equal(
    evaluateMysteryPermission(
      {
        authenticated: true,
        emailVerified: true,
        status: 'active',
        isLeader: false,
        memberId: 'm1',
        memberFamilyId: 'f1',
        parentFamilyIds: [],
      },
      { type: 'read-solution', familyId: 'f1', sessionStatus: 'active' },
    ),
    false,
  )
})
