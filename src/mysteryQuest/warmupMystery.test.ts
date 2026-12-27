import { describe, expect, it } from 'vitest'
import {
  WARMUP_STORY,
  computeNextUnlaunchedWeek,
  createInitialWarmupState,
  flipWarmupClue,
  guessWarmupCulprit,
  toggleWarmupClearSuspect,
} from './warmupMystery'

describe('warmupMystery — playable onboarding mini-mystery', () => {
  it('encourages flipping at least 2 clues before guessing so players learn not to rush', () => {
    const start = createInitialWarmupState()
    const rushed = guessWarmupCulprit(start, WARMUP_STORY.culpritId)
    expect(rushed.feedbackKind).toBe('hint')
    expect(rushed.attempts).toBe(1)
  })

  it('gives a gentle evidence-based nudge on a wrong guess or clearing the culprit', () => {
    let state = createInitialWarmupState()
    state = flipWarmupClue(state, 'wc1')
    state = flipWarmupClue(state, 'wc2')

    const wrongGuess = guessWarmupCulprit(state, 'abel')
    expect(wrongGuess.feedbackKind).toBe('wrong')
    expect(wrongGuess.feedbackMessage).toContain('ፍንጭ #1')

    const badClear = toggleWarmupClearSuspect(state, 'yonas')
    expect(badClear.feedbackKind).toBe('wrong')
    expect(badClear.clearedSuspectIds).not.toContain('yonas')
  })

  it('completes the AHA mastery flow when clues are flipped, innocents cleared, and culprit picked', () => {
    let state = createInitialWarmupState()
    state = flipWarmupClue(state, 'wc1')
    state = flipWarmupClue(state, 'wc2')
    state = flipWarmupClue(state, 'wc3')
    expect(state.flippedClueIds).toHaveLength(3)

    state = toggleWarmupClearSuspect(state, 'abel')
    state = toggleWarmupClearSuspect(state, 'sara')
    expect(state.clearedSuspectIds).toEqual(['abel', 'sara'])

    state = guessWarmupCulprit(state, 'yonas')
    expect(state.feedbackKind).toBe('solved')
    expect(state.selectedSuspectId).toBe('yonas')
  })

  it('computes the next unlaunched week cleanly and clamps to totalWeeks', () => {
    expect(computeNextUnlaunchedWeek([])).toBe(1)
    expect(computeNextUnlaunchedWeek([{ weekNumber: 1 }])).toBe(2)
    expect(computeNextUnlaunchedWeek([{ weekNumber: 1 }, { weekNumber: 3 }])).toBe(4)
    expect(computeNextUnlaunchedWeek([{ weekNumber: 52 }], 52)).toBe(52)
  })
})
