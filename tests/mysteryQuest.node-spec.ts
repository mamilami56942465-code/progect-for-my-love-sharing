import assert from 'node:assert/strict'
import test from 'node:test'
import { DEFAULT_SEASON_1_SEED, SEASON_1_MYSTERIES } from '../src/mysteryQuest/catalog'
import {
  buildAcceptedAnswerHashes,
  buildLateEntryClueAssignment,
  canAssignMysteryToFamily,
  computeMemberHandshakeCode,
  distributeCluesAndRoles,
  evaluateMysteryPermission,
  evaluateSubmittedAnswer,
  isRescuedClue,
  selectNextUnusedMysteryForFamily,
  validateMysteryDefinition,
  verifyTableHandshakeCodes,
} from '../src/mysteryQuest/engine'
import {
  BONUS_FELLOWSHIP_QUESTIONS,
  buildHeartConversationDeck,
  buildMeaningfulLessonDeck,
  computeHotspotPositions,
  pickSceneTheme,
  resolveInitialGameView,
} from '../src/mysteryQuest/gameFlow'
import {
  auditMysteryBalance,
  buildDefinitionFromAiPayload,
  computeFamilyStreak,
  cycleSuspectStatus,
  getMemberPlayfulSpark,
  getNextWeekTeaser,
} from '../src/mysteryQuest/gamePsychology'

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

test('Zero-spectator clue distribution, late entry, and strict RBAC guards behave deterministically', () => {
  const m = SEASON_1_MYSTERIES[4] // 4-clue mystery expanded seamlessly for 12 family members
  const twelveParticipants = Array.from({ length: 12 }, (_, idx) => ({
    memberId: `m${idx + 1}`,
    fullName: `Member ${idx + 1}`,
  }))
  const plan = distributeCluesAndRoles({
    clues: m.clues,
    participants: twelveParticipants,
    weekNumber: 4,
    extraContext: {
      fallbackClue: m.fallbackClue,
      investigationLeads: m.investigationLeads,
      stageNotes: m.stageNotes,
      setting: m.setting,
      centralQuestion: m.centralQuestion,
    },
  })
  assert.equal(plan.assignments.length, 12)
  assert.equal(plan.supportingAssignments.length, 0)
  assert.equal(new Set(plan.assignments.map((a) => a.assignedMemberId)).size, 12)
  assert.equal(new Set(plan.assignments.map((a) => a.clue.content)).size, 12)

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

test('In-person table handshake codes are deterministic 2-digit numbers and block solo unlocking', () => {
  const sessionId = 'session-w1-fam-1'
  const participants = ['m1', 'm2', 'm3', 'm4']
  const code1 = computeMemberHandshakeCode(sessionId, 'm1')
  const code2 = computeMemberHandshakeCode(sessionId, 'm2')
  const code3 = computeMemberHandshakeCode(sessionId, 'm3')

  assert.match(code1, /^\d{2}$/)
  assert.equal(code1, computeMemberHandshakeCode(sessionId, 'm1'))
  assert.ok(Number(code1) >= 11 && Number(code1) <= 98)

  // Reject single code or duplicate own code
  const soloDup = verifyTableHandshakeCodes({
    sessionId,
    participantMemberIds: participants,
    enteredCodes: [code1, code1],
    viewerMemberId: 'm1',
  })
  assert.equal(soloDup.valid, false)

  // Reject unknown code
  const badCode = verifyTableHandshakeCodes({
    sessionId,
    participantMemberIds: participants,
    enteredCodes: [code1, '00'],
    viewerMemberId: 'm1',
  })
  assert.equal(badCode.valid, false)

  // Accept viewer + 1 distinct teammate (if hash collided, pick m3)
  const partnerCode = code2 !== code1 ? code2 : code3
  const okPair = verifyTableHandshakeCodes({
    sessionId,
    participantMemberIds: participants,
    enteredCodes: [code1, partnerCode],
    viewerMemberId: 'm1',
  })
  assert.equal(okPair.valid, true)
  assert.equal(okPair.matchedMemberIds.length, 2)

  // Rescued clue helper detects facilitator-rescued clues only
  assert.equal(isRescuedClue({ isFallbackClue: false, sharedNote: '[RESCUED] Absent member clue' }), true)
  assert.equal(isRescuedClue({ isFallbackClue: true, sharedNote: '' }), true)
  assert.equal(isRescuedClue({ isFallbackClue: false, sharedNote: 'Read aloud at coffee' }), false)
})

test('5-act tabletop game flow helpers pick valid scenes, mobile-safe hotspots, initial view, and 4-card meaningful lesson deck', () => {
  assert.equal(pickSceneTheme('biblical-historical'), 'biblical')
  assert.equal(pickSceneTheme('everyday-christian-values'), 'buna')
  assert.equal(pickSceneTheme('logic-deduction'), 'campus')
  assert.equal(pickSceneTheme(null), 'campus')

  assert.deepEqual(computeHotspotPositions(0), [])
  const spots = computeHotspotPositions(6)
  assert.equal(spots.length, 6)
  for (const s of spots) {
    assert.ok(s.xPct >= 20 && s.xPct <= 80, `xPct out of safe bounds: ${s.xPct}`)
    assert.ok(s.yPct >= 20 && s.yPct <= 55, `yPct must stay above mobile bottom caption: ${s.yPct}`)
  }

  assert.equal(
    resolveInitialGameView({
      hasSession: false,
      hasSeenIntro: true,
      isRevealed: false,
      isTableUnlocked: false,
    }),
    'intro',
  )
  assert.equal(
    resolveInitialGameView({
      hasSession: true,
      hasSeenIntro: false,
      isRevealed: false,
      isTableUnlocked: false,
    }),
    'intro',
  )
  assert.equal(
    resolveInitialGameView({
      hasSession: true,
      hasSeenIntro: true,
      isRevealed: false,
      isTableUnlocked: false,
    }),
    'discovery',
  )
  assert.equal(
    resolveInitialGameView({
      hasSession: true,
      hasSeenIntro: true,
      isRevealed: false,
      isTableUnlocked: true,
    }),
    'table',
  )
  assert.equal(
    resolveInitialGameView({
      hasSession: true,
      hasSeenIntro: false,
      isRevealed: true,
      isTableUnlocked: true,
    }),
    'revelation',
  )

  const deck0 = buildHeartConversationDeck({ solution: null, weekNumber: 1, bonusQuestionIndex: 0 })
  assert.equal(deck0.length, 3)
  assert.ok(BONUS_FELLOWSHIP_QUESTIONS.includes(deck0[1].body))

  // Verify 4-card Meaningful Lesson Deck across every mystery category
  const sampleWeek1 = SEASON_1_MYSTERIES[0]
  const sampleSolution = {
    sessionId: 's1',
    familyId: 'f1',
    mysteryId: sampleWeek1.id,
    contentVersion: 1,
    solution: sampleWeek1.solution,
    createdAt: '2026-10-12T08:00:00.000Z',
  }
  const lesson0 = buildMeaningfulLessonDeck({
    solution: sampleSolution,
    category: sampleWeek1.category,
    weekNumber: 1,
    bonusQuestionIndex: 0,
  })
  assert.equal(lesson0.length, 4)
  assert.deepEqual(
    lesson0.map((c) => c.kind),
    ['truth', 'scripture', 'life', 'prayer'],
  )
  assert.ok(lesson0[0].body.length > 20)
  assert.ok(lesson0[1].title.includes('ምሳሌ'))
  assert.ok(lesson0[2].highlight && lesson0[2].highlight.length > 20)
  assert.ok(lesson0[3].highlight && lesson0[3].highlight.includes('ጸሎት'))

  const lesson1 = buildMeaningfulLessonDeck({
    solution: sampleSolution,
    category: sampleWeek1.category,
    weekNumber: 1,
    bonusQuestionIndex: 1,
  })
  assert.notEqual(lesson0[2].body, lesson1[2].body)
})

test('Full 52-week catalog has zero stale 4-clue wording, rich Q1 (Weeks 1-13) depth, and Firestore-safe clue lengths', () => {
  const staleFourCluePattern =
    /አራቱን ፍንጮች|አራቱ ፍንጮች|ከአራቱ ፍንጮች|በአራቱ ፍንጮች|አራት ፍንጮች|አራት ፍንጭ|አራታችሁ/

  for (const mystery of SEASON_1_MYSTERIES) {
    const serialized = JSON.stringify({
      title: mystery.title,
      subtitle: mystery.subtitle,
      briefing: mystery.briefing,
      centralQuestion: mystery.centralQuestion,
      clues: mystery.clues,
      stageNotes: mystery.stageNotes,
      hints: mystery.hints,
    })
    assert.equal(
      staleFourCluePattern.test(serialized),
      false,
      `Found stale 4-clue wording in ${mystery.id} (${mystery.title})`,
    )

    // Verify Firestore security rule bounds on every clue
    for (const c of mystery.clues) {
      assert.ok(c.id.length <= 128, `clueId too long in ${mystery.id}`)
      assert.ok(c.title.length <= 180, `title too long in ${mystery.id}`)
      assert.ok(c.whyItMatters.length <= 500, `whyItMatters too long in ${mystery.id}`)
      assert.ok(c.content.length <= 1500, `content too long in ${mystery.id}`)
      assert.ok(c.stage >= 1 && c.stage <= 3, `invalid stage in ${mystery.id}`)
    }

    // All 13 Quarter 1 mysteries (full 3-month semester) ship 8+ hand-crafted clues & deep lessons
    if (mystery.weekSuggestion <= 13) {
      assert.ok(
        mystery.clues.length >= 8,
        `Week ${mystery.weekSuggestion} expected >= 8 hand-crafted clues, got ${mystery.clues.length}`,
      )
      assert.ok(
        mystery.solution.scriptureReferences.length >= 2,
        `Week ${mystery.weekSuggestion} expected >= 2 Scriptures`,
      )
      assert.ok(
        mystery.solution.keyLessons.length >= 2,
        `Week ${mystery.weekSuggestion} expected >= 2 meaningful lessons`,
      )
      assert.ok(
        mystery.solution.discussionPrompts.length >= 2,
        `Week ${mystery.weekSuggestion} expected >= 2 discussion prompts`,
      )
    }
  }

  // Confirm 4-clue Q2 mystery expands seamlessly to 12 unique non-duplicate pieces
  const week14 = SEASON_1_MYSTERIES[13]
  const plan12 = distributeCluesAndRoles({
    clues: week14.clues,
    participants: Array.from({ length: 12 }, (_, i) => ({
      memberId: `q2m${i + 1}`,
      fullName: `አባል ${i + 1}`,
    })),
    weekNumber: 14,
    extraContext: {
      fallbackClue: week14.fallbackClue,
      investigationLeads: week14.investigationLeads,
      stageNotes: week14.stageNotes,
      setting: week14.setting,
      centralQuestion: week14.centralQuestion,
    },
  })
  assert.equal(plan12.assignments.length, 12)
  assert.equal(new Set(plan12.assignments.map((a) => a.clue.content)).size, 12)
  assert.equal(plan12.supportingAssignments.length, 0)
})

test('Weeks 1-3 pass Goldilocks balance with zero single-clue spoilers and non-spoiler Hint 3', () => {
  for (let i = 0; i < 3; i += 1) {
    const mystery = SEASON_1_MYSTERIES[i]
    const audit = auditMysteryBalance(mystery)
    assert.equal(
      audit.spoilerClueIds.length,
      0,
      `Week ${mystery.weekSuggestion} still has spoiler clues: ${audit.spoilerClueIds.join(', ')}`,
    )
    assert.equal(
      audit.hintSpoilsAnswer,
      false,
      `Week ${mystery.weekSuggestion} Hint 3 directly spoils the answer`,
    )
    assert.equal(audit.zone, 'goldilocks', `Week ${mystery.weekSuggestion} expected goldilocks, got ${audit.zone}`)
    assert.ok(audit.score >= 80, `Week ${mystery.weekSuggestion} score too low: ${audit.score}`)
  }

  // Confirm auditor flags a mystery where one clue leaks the whole answer
  const rigged = {
    ...SEASON_1_MYSTERIES[0],
    clues: [
      {
        ...SEASON_1_MYSTERIES[0].clues[0],
        content: 'ቤቴል የተበጠሰውን ጅማት ለማስቀየር ጊታሩን እንደወሰደች ታየች።',
      },
      ...SEASON_1_MYSTERIES[0].clues.slice(1),
    ],
  }
  const riggedAudit = auditMysteryBalance(rigged)
  assert.ok(riggedAudit.spoilerClueIds.length >= 1, 'Expected auditor to catch single-clue spoiler')
})

test('Game psychology helpers (suspect cycling, sparks, streaks, next-week teaser, AI mystery converter) work deterministically', () => {
  assert.equal(cycleSuspectStatus('unknown'), 'suspect')
  assert.equal(cycleSuspectStatus('suspect'), 'cleared')
  assert.equal(cycleSuspectStatus('cleared'), 'unknown')

  const spark1 = getMemberPlayfulSpark('member-01', 1)
  const spark1Again = getMemberPlayfulSpark('member-01', 1)
  assert.deepEqual(spark1, spark1Again)
  assert.ok(spark1.label.length > 0 && spark1.microTip.length > 0)

  const streak = computeFamilyStreak([
    {
      id: 'h1',
      sessionId: 's1',
      seasonId: 'season-1',
      seasonNumber: 1,
      weekNumber: 1,
      mysteryId: 'm1',
      mysteryTitle: 'T1',
      category: 'logic-deduction',
      contentVersion: 1,
      familyId: 'f1',
      familyName: 'F1',
      meetingDate: '2026-01-04',
      isCorrect: true,
      hintsUsed: 0,
      participantCount: 10,
      cluesSharedCount: 10,
      submittedAnswerDisplay: 'A',
      correctAnswerDisplay: 'A',
      completedAt: '2026-01-04T10:00:00Z',
    },
    {
      id: 'h2',
      sessionId: 's2',
      seasonId: 'season-1',
      seasonNumber: 1,
      weekNumber: 2,
      mysteryId: 'm2',
      mysteryTitle: 'T2',
      category: 'biblical-historical',
      contentVersion: 1,
      familyId: 'f1',
      familyName: 'F1',
      meetingDate: '2026-01-11',
      isCorrect: true,
      hintsUsed: 1,
      participantCount: 10,
      cluesSharedCount: 10,
      submittedAnswerDisplay: 'B',
      correctAnswerDisplay: 'B',
      completedAt: '2026-01-11T10:00:00Z',
    },
    {
      id: 'h3',
      sessionId: 's3',
      seasonId: 'season-1',
      seasonNumber: 1,
      weekNumber: 3,
      mysteryId: 'm3',
      mysteryTitle: 'T3',
      category: 'scripture-discovery',
      contentVersion: 1,
      familyId: 'f1',
      familyName: 'F1',
      meetingDate: '2026-01-18',
      isCorrect: true,
      hintsUsed: 0,
      participantCount: 10,
      cluesSharedCount: 10,
      submittedAnswerDisplay: 'C',
      correctAnswerDisplay: 'C',
      completedAt: '2026-01-18T10:00:00Z',
    },
  ])
  assert.equal(streak.solvedCount, 3)
  assert.equal(streak.streakWeeks, 3)
  assert.equal(streak.badgeEmoji, '🔥')

  const teaser = getNextWeekTeaser(1, SEASON_1_MYSTERIES)
  assert.ok(teaser)
  assert.equal(teaser.weekNumber, 2)
  assert.ok(teaser.title.length > 0)

  const aiDef = buildDefinitionFromAiPayload(
    {
      title: 'የፈተናው ማስታወሻ ደብተር ሚስጥር',
      setting: 'የአርባ ምንጭ ዩኒቨርሲቲ ቤተ-መጻሕፍት',
      briefing: 'ከፈተና በፊት አንድ የቡድን ማስታወሻ ደብተር ከቤተ-መጻሕፍቱ ጠረጴዛ ጠፋ፤ ሁላችሁም የያዛችሁትን ፍንጭ አገናኙ።',
      centralQuestion: 'ደብተሩን የወሰደው ማን ነው? ለምንስ?',
      suspects: ['ናሆም', 'ሳራ', 'ኤልያስ'],
      clues: Array.from({ length: 8 }, (_, idx) => ({
        label: `ፍንጭ #${idx + 1}`,
        text: `በቤተ-መጻሕፍቱ ጠረጴዛ ቁጥር ${idx + 1} አጠገብ አንድ ትንሽ ማስታወሻና የሰዓት ምልክት ተገኝቷል።`,
        keyFact: `ቁልፍ ነጥብ ${idx + 1}`,
        connectsWith: 'ከሌላው ፍንጭ ጋር ይገናኛል።',
      })),
      hints: ['ሰዓቱን አነጻጽሩ።', 'የቤተ-መጻሕፍቱን መዝገብ እዩ።', 'ማስታወሻውንና የቡና ጽዋውን አገናኙ።'],
      revealAnswer: 'ሳራ — ለታመመ ጓደኛዋ ፎቶኮፒ ለማድረግ',
      revealStory: 'ሳራ ለታመመው ጓደኛዋ ፎቶኮፒ አድርጋ ለመመለስ ወስዳው ነበር፤ ነገር ግን በፍጥነት ስለወጣች ማስታወሻ መተው ረሳች።',
      howCluesConnect: 'የሰዓቱና የፎቶኮፒ ቤቱ ደረሰኝ ሲገናኝ እውነቱ ይገለጣል።',
      scriptures: [{ reference: 'ገላትያ 6:2', text: 'እርስ በርሳችሁ ሸክማችሁን ተሸከሙ።' }],
      keyLessons: ['በፍቅር ከመጠየቅ በፊት በቸኮላ መፍረድ አይገባም።'],
      discussionPrompts: ['በፈተና ሳምንት ጓደኛህን እንዴት ልትደግፍ ትችላለህ?'],
      prayerPrompt: 'ጌታ ሆይ በፈተና ጊዜ እርስ በርስ የምንደጋገፍበት ፍቅር ስጠን።',
    },
    { category: 'everyday-christian-values', difficulty: 'moderate', nextWeekNumber: 53 },
  )
  const valid = validateMysteryDefinition(aiDef)
  assert.equal(valid.valid, true, `AI mystery failed validation: ${JSON.stringify(valid.issues)}`)
  assert.equal(aiDef.clues.length, 8)
})

