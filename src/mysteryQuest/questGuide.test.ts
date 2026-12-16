import { describe, expect, it } from 'vitest'
import {
  buildBoardStorageKey,
  computeEvidenceReadiness,
  computeQuestGuideState,
  computeSpotlightStep,
  createDefaultBoardState,
  loadPersistedBoardState,
  savePersistedBoardState,
  type QuestGuideInput,
} from './questGuide'

function makeInput(overrides: Partial<QuestGuideInput> = {}): QuestGuideInput {
  return {
    phase: 'clue',
    sessionStatus: 'active',
    isTableUnlocked: false,
    isRevealed: false,
    hasUnsealedClue: false,
    hasPersonalClues: true,
    inspectedHotspotCount: 0,
    totalHotspots: 3,
    assembledCount: 0,
    totalPieces: 5,
    markedSuspectsCount: 0,
    suspectFocusCount: 0,
    clearedCount: 0,
    unlockedHints: 0,
    hasAiNudge: false,
    openedHeartCardsCount: 1,
    totalHeartCards: 3,
    ...overrides,
  }
}

describe('Family Mystery Quest — Guided First-Time Player Coach Engine', () => {
  it('guides a brand-new player cleanly step-by-step from sealed envelope to completion', () => {
    // 1. Sealed clue on arrival
    const step1 = computeQuestGuideState(makeInput())
    expect(step1.stepId).toBe('unseal-clue')
    expect(step1.actionKind).toBe('scroll-clue')
    expect(step1.progressPct).toBeLessThan(25)

    // 2. Clue unsealed -> encourage inspecting scene hotspots
    const step2 = computeQuestGuideState(makeInput({ hasUnsealedClue: true }))
    expect(step2.stepId).toBe('inspect-scene')
    expect(step2.actionKind).toBe('scroll-scene')

    // 3. Hotspots inspected -> prompt to open Family Table face-to-face
    const step3 = computeQuestGuideState(
      makeInput({ hasUnsealedClue: true, inspectedHotspotCount: 1 }),
    )
    expect(step3.stepId).toBe('open-table')
    expect(step3.actionKind).toBe('open-gate')

    // 4. Table unlocked -> gather teammate clues
    const step4 = computeQuestGuideState(
      makeInput({
        phase: 'table',
        isTableUnlocked: true,
        hasUnsealedClue: true,
        inspectedHotspotCount: 2,
        assembledCount: 1,
        totalPieces: 5,
      }),
    )
    expect(step4.stepId).toBe('gather-pieces')
    expect(step4.actionKind).toBe('scroll-pieces')
    expect(step4.readiness.readyToReveal).toBe(false)

    // 5. Required pieces assembled -> prompt suspect elimination board
    const step5 = computeQuestGuideState(
      makeInput({
        phase: 'table',
        isTableUnlocked: true,
        hasUnsealedClue: true,
        inspectedHotspotCount: 2,
        assembledCount: 3,
        totalPieces: 5,
        markedSuspectsCount: 0,
      }),
    )
    expect(step5.stepId).toBe('narrow-suspects')
    expect(step5.actionKind).toBe('scroll-suspects')

    // 6. Pieces & suspects marked -> ready to seal truth!
    const step6 = computeQuestGuideState(
      makeInput({
        phase: 'table',
        isTableUnlocked: true,
        hasUnsealedClue: true,
        inspectedHotspotCount: 2,
        assembledCount: 5,
        totalPieces: 5,
        markedSuspectsCount: 2,
        suspectFocusCount: 1,
        clearedCount: 1,
      }),
    )
    expect(step6.stepId).toBe('seal-truth')
    expect(step6.actionKind).toBe('scroll-truth-seal')
    expect(step6.readiness.readyToReveal).toBe(true)

    // 7. Revealed -> Heart Circle deck
    const step7 = computeQuestGuideState(
      makeInput({
        phase: 'truth',
        sessionStatus: 'revealed',
        isTableUnlocked: true,
        isRevealed: true,
        openedHeartCardsCount: 1,
        totalHeartCards: 3,
      }),
    )
    expect(step7.stepId).toBe('open-heart-deck')
    expect(step7.actionKind).toBe('scroll-heart-deck')

    // 8. All Heart Cards opened + session completed -> Celebration!
    const step8 = computeQuestGuideState(
      makeInput({
        phase: 'truth',
        sessionStatus: 'completed',
        isTableUnlocked: true,
        isRevealed: true,
        openedHeartCardsCount: 3,
        totalHeartCards: 3,
      }),
    )
    expect(step8.stepId).toBe('quest-complete')
    expect(step8.progressPct).toBe(100)
    expect(step8.isCelebration).toBe(true)
  })

  it('computes accurate evidence readiness thresholds across small and large families', () => {
    const empty = computeEvidenceReadiness({
      assembledCount: 0,
      totalPieces: 0,
      markedSuspectsCount: 1,
      suspectFocusCount: 1,
      clearedCount: 0,
    })
    expect(empty.readyToReveal).toBe(true)

    const partial = computeEvidenceReadiness({
      assembledCount: 2,
      totalPieces: 8,
      markedSuspectsCount: 1,
      suspectFocusCount: 0,
      clearedCount: 1,
    })
    expect(partial.requiredPieces).toBe(5)
    expect(partial.level).toBe('narrowing')
    expect(partial.readyToReveal).toBe(false)

    const ready = computeEvidenceReadiness({
      assembledCount: 5,
      totalPieces: 8,
      markedSuspectsCount: 2,
      suspectFocusCount: 1,
      clearedCount: 1,
    })
    expect(ready.level).toBe('ready')
    expect(ready.readyToReveal).toBe(true)
  })

  it('persists and restores board progress per session and member in localStorage', () => {
    const key = buildBoardStorageKey('sess-1', 'mem-42')
    window.localStorage.removeItem(key)

    const initial = loadPersistedBoardState('sess-1', 'mem-42')
    expect(initial).toEqual(createDefaultBoardState())

    const updated = {
      ...initial,
      hasUnsealedClue: true,
      inspectedLeadIds: ['lead-1', 'lead-2'],
      assembledPieces: { 'mem-1': true, 'mem-42': true },
      suspectMarks: { 'lead-1': 'cleared' as const, 'lead-2': 'suspect' as const },
      flippedCards: { scripture: true, life: true, prayer: true },
    }
    savePersistedBoardState('sess-1', 'mem-42', updated)

    const restored = loadPersistedBoardState('sess-1', 'mem-42')
    expect(restored.hasUnsealedClue).toBe(true)
    expect(restored.inspectedLeadIds).toEqual(['lead-1', 'lead-2'])
    expect(restored.assembledPieces['mem-42']).toBe(true)
    expect(restored.suspectMarks['lead-2']).toBe('suspect')
    expect(restored.flippedCards.prayer).toBe(true)

    // Different member gets clean state
    const otherMember = loadPersistedBoardState('sess-1', 'mem-99')
    expect(otherMember.hasUnsealedClue).toBe(false)
    expect(otherMember.assembledPieces).toEqual({})
  })

  it('targets each exact button during interactive first-time spotlight tour and hides when dismissed', () => {
    const base = {
      phase: 'clue' as const,
      tutorialCompleted: false,
      isTableUnlocked: false,
      isRevealed: false,
      hasPersonalClues: true,
      hasUnsealedClue: false,
      inspectedHotspotCount: 0,
      totalHotspots: 4,
      assembledCount: 0,
      totalPieces: 11,
      markedSuspectsCount: 0,
      openedHeartCardsCount: 1,
      totalHeartCards: 3,
    }

    expect(computeSpotlightStep(base)?.targetId).toBe('wax-seal')
    expect(computeSpotlightStep({ ...base, hasUnsealedClue: true })?.targetId).toBe('hotspot-0')
    expect(
      computeSpotlightStep({ ...base, hasUnsealedClue: true, inspectedHotspotCount: 1 })?.targetId,
    ).toBe('open-table')

    expect(
      computeSpotlightStep({ ...base, phase: 'table', isTableUnlocked: true })?.targetId,
    ).toBe('first-piece')
    expect(
      computeSpotlightStep({
        ...base,
        phase: 'table',
        isTableUnlocked: true,
        assembledCount: 1,
      })?.targetId,
    ).toBe('first-suspect')
    expect(
      computeSpotlightStep({
        ...base,
        phase: 'table',
        isTableUnlocked: true,
        assembledCount: 2,
        markedSuspectsCount: 1,
      })?.targetId,
    ).toBe('truth-seal')

    expect(
      computeSpotlightStep({
        ...base,
        phase: 'truth',
        isTableUnlocked: true,
        isRevealed: true,
      })?.targetId,
    ).toBe('heart-card')

    expect(computeSpotlightStep({ ...base, tutorialCompleted: true })).toBeNull()
  })
})
