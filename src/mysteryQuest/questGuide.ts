import type { SuspectTokenStatus } from './gamePsychology'
import type { MysterySessionStatus } from './types'

export type QuestPhase = 'clue' | 'table' | 'truth' | 'history'

export type QuestGuideStepId =
  | 'unseal-clue'
  | 'inspect-scene'
  | 'open-table'
  | 'gather-pieces'
  | 'narrow-suspects'
  | 'use-guidance'
  | 'seal-truth'
  | 'open-heart-deck'
  | 'quest-complete'

export type QuestGuideActionKind =
  | 'scroll-clue'
  | 'scroll-scene'
  | 'open-gate'
  | 'enter-table'
  | 'scroll-pieces'
  | 'scroll-suspects'
  | 'open-hints'
  | 'scroll-truth-seal'
  | 'scroll-heart-deck'
  | 'complete-session'
  | 'none'

export type TableReadinessLevel = 'gathering' | 'narrowing' | 'ready'

export type EvidenceReadiness = {
  level: TableReadinessLevel
  requiredPieces: number
  assembledCount: number
  totalPieces: number
  suspectDecisionCount: number
  suspectFocusCount: number
  clearedCount: number
  readyToReveal: boolean
  summaryLabel: string
}

export type QuestGuideInput = {
  phase: QuestPhase
  sessionStatus: MysterySessionStatus
  isTableUnlocked: boolean
  isRevealed: boolean
  hasUnsealedClue: boolean
  hasPersonalClues: boolean
  inspectedHotspotCount: number
  totalHotspots: number
  assembledCount: number
  totalPieces: number
  markedSuspectsCount: number
  suspectFocusCount: number
  clearedCount: number
  unlockedHints: number
  hasAiNudge: boolean
  openedHeartCardsCount: number
  totalHeartCards: number
}

export type QuestGuideSnapshot = {
  stepId: QuestGuideStepId
  stepNumber: number
  totalSteps: number
  progressPct: number
  badgeLabel: string
  headline: string
  instruction: string
  whyTip: string
  actionLabel: string | null
  actionKind: QuestGuideActionKind
  isCelebration: boolean
  readiness: EvidenceReadiness
}

export type PersistedMysteryBoardState = {
  hasUnsealedClue: boolean
  inspectedLeadIds: string[]
  assembledPieces: Record<string, boolean>
  suspectMarks: Record<string, SuspectTokenStatus>
  rescuedClueIds: Record<string, boolean>
  flippedCards: Record<string, boolean>
  guideMinimized: boolean
  completedTutorial: boolean
}

const DEFAULT_FLIPPED_CARDS: Record<string, boolean> = {
  scripture: true,
  life: false,
  prayer: false,
}

export function createDefaultBoardState(): PersistedMysteryBoardState {
  return {
    hasUnsealedClue: false,
    inspectedLeadIds: [],
    assembledPieces: {},
    suspectMarks: {},
    rescuedClueIds: {},
    flippedCards: { ...DEFAULT_FLIPPED_CARDS },
    guideMinimized: false,
    completedTutorial: false,
  }
}

export function buildBoardStorageKey(sessionId: string, viewerMemberId: string | null): string {
  const safeSession = sessionId.replace(/[^a-zA-Z0-9_-]/g, '_')
  const safeMember = (viewerMemberId || 'guest').replace(/[^a-zA-Z0-9_-]/g, '_')
  return `mq_board_v2:${safeSession}:${safeMember}`
}

export function loadPersistedBoardState(
  sessionId: string | null | undefined,
  viewerMemberId: string | null,
): PersistedMysteryBoardState {
  const fallback = createDefaultBoardState()
  if (!sessionId || typeof window === 'undefined') return fallback
  try {
    const raw = window.localStorage.getItem(buildBoardStorageKey(sessionId, viewerMemberId))
    if (!raw) return fallback
    const parsed = JSON.parse(raw) as Partial<PersistedMysteryBoardState>
    return {
      hasUnsealedClue: Boolean(parsed.hasUnsealedClue),
      inspectedLeadIds: Array.isArray(parsed.inspectedLeadIds)
        ? parsed.inspectedLeadIds.filter((id): id is string => typeof id === 'string')
        : [],
      assembledPieces:
        parsed.assembledPieces && typeof parsed.assembledPieces === 'object'
          ? parsed.assembledPieces
          : {},
      suspectMarks:
        parsed.suspectMarks && typeof parsed.suspectMarks === 'object'
          ? parsed.suspectMarks
          : {},
      rescuedClueIds:
        parsed.rescuedClueIds && typeof parsed.rescuedClueIds === 'object'
          ? parsed.rescuedClueIds
          : {},
      flippedCards:
        parsed.flippedCards && typeof parsed.flippedCards === 'object'
          ? { ...DEFAULT_FLIPPED_CARDS, ...parsed.flippedCards }
          : { ...DEFAULT_FLIPPED_CARDS },
      guideMinimized: Boolean(parsed.guideMinimized),
      completedTutorial: Boolean(parsed.completedTutorial),
    }
  } catch {
    return fallback
  }
}

export function savePersistedBoardState(
  sessionId: string | null | undefined,
  viewerMemberId: string | null,
  state: PersistedMysteryBoardState,
): void {
  if (!sessionId || typeof window === 'undefined') return
  try {
    window.localStorage.setItem(
      buildBoardStorageKey(sessionId, viewerMemberId),
      JSON.stringify(state),
    )
  } catch {
    // Ignore quota / private browsing errors
  }
}

export function computeEvidenceReadiness(params: {
  assembledCount: number
  totalPieces: number
  markedSuspectsCount: number
  suspectFocusCount: number
  clearedCount: number
}): EvidenceReadiness {
  const { assembledCount, totalPieces, markedSuspectsCount, suspectFocusCount, clearedCount } = params
  const requiredPieces =
    totalPieces <= 0 ? 0 : Math.min(totalPieces, Math.max(2, Math.ceil(totalPieces * 0.6)))
  const enoughPieces = totalPieces === 0 || assembledCount >= requiredPieces
  const hasSuspectDecision = markedSuspectsCount >= 1

  let level: TableReadinessLevel = 'gathering'
  if (enoughPieces && hasSuspectDecision) {
    level = 'ready'
  } else if (assembledCount >= 1 || hasSuspectDecision) {
    level = 'narrowing'
  }

  let summaryLabel = `የተሰሙ ፍንጮች ${assembledCount}/${totalPieces}`
  if (level === 'ready') {
    summaryLabel = `ጠረጴዛው ተዘጋጅቷል · ${assembledCount}/${totalPieces} ፍንጮች · ${markedSuspectsCount} ውሳኔዎች`
  } else if (!enoughPieces && totalPieces > 0) {
    const neededMore = Math.max(1, requiredPieces - assembledCount)
    summaryLabel = `ቢያንስ ${neededMore} ተጨማሪ ፍንጭ ስሙ (${assembledCount}/${totalPieces})`
  } else if (!hasSuspectDecision) {
    summaryLabel = 'ቢያንስ አንድ ተጠርጣሪ ላይ ምልክት አድርጉ'
  }

  return {
    level,
    requiredPieces,
    assembledCount,
    totalPieces,
    suspectDecisionCount: markedSuspectsCount,
    suspectFocusCount,
    clearedCount,
    readyToReveal: level === 'ready',
    summaryLabel,
  }
}

export function computeQuestGuideState(input: QuestGuideInput): QuestGuideSnapshot {
  const totalSteps = 7
  const readiness = computeEvidenceReadiness({
    assembledCount: input.assembledCount,
    totalPieces: input.totalPieces,
    markedSuspectsCount: input.markedSuspectsCount,
    suspectFocusCount: input.suspectFocusCount,
    clearedCount: input.clearedCount,
  })

  // Phase 3 / Revealed flow
  if (input.isRevealed || input.phase === 'truth') {
    const allCardsOpened =
      input.totalHeartCards > 0 && input.openedHeartCardsCount >= input.totalHeartCards
    const isCompleted = input.sessionStatus === 'completed'

    if (allCardsOpened && isCompleted) {
      return {
        stepId: 'quest-complete',
        stepNumber: totalSteps,
        totalSteps,
        progressPct: 100,
        badgeLabel: 'ተልዕኮ ተጠናቋል',
        headline: 'ግሩም! የሳምንቱን ሚስጥር አብራችሁ ፈታችሁ!',
        instruction:
          'ሁሉንም የልብ ውይይት ካርዶች ከፍታችሁ ጨርሳችኋል። ከላይ ያለውን የጸሎትና የሕይወት እርምጃ በቤተሰብ ተግብሩት!',
        whyTip: 'በየሳምንቱ ስትጨርሱ የቤተሰባችሁ ጉዞ ይመዘገባል — ለቀጣዩ ሳምንት ዝግጁ ናችሁ።',
        actionLabel: null,
        actionKind: 'none',
        isCelebration: true,
        readiness,
      }
    }

    if (!allCardsOpened) {
      return {
        stepId: 'open-heart-deck',
        stepNumber: 6,
        totalSteps,
        progressPct: 86,
        badgeLabel: 'ደረጃ 6/7 · የልብ ውይይት',
        headline: `የልብ ውይይት ካርዶችን ክፈቱ (${input.openedHeartCardsCount}/${input.totalHeartCards})`,
        instruction:
          'እያንዳንዱን ካርድ ነክታችሁ ቃሉን፣ የሕይወት ጥያቄውንና የሳምንቱን የጸሎት እርምጃ አብራችሁ ተወያዩ።',
        whyTip: 'ሚስጥሩን መፍታት መግቢያ ነው — እውነተኛው ትርፍ የልብ ውይይቱና መጸለያው ነው።',
        actionLabel: 'ወደ ውይይት ካርዶች ሂድ',
        actionKind: 'scroll-heart-deck',
        isCelebration: false,
        readiness,
      }
    }

    return {
      stepId: 'quest-complete',
      stepNumber: totalSteps,
      totalSteps,
      progressPct: 95,
      badgeLabel: 'ደረጃ 7/7 · ማጠናቀቅ',
      headline: 'ውይይቱን ጨርሳችኋል — ሚስጥሩን መዝግቡ!',
      instruction: 'የሳምንቱን ውይይት በታሪክ ለመመዝገብ እና የቤተሰብ ውጤቱን ለማስቀመጥ "ሚስጥሩን አጠናቅቅ" ይንኩ።',
      whyTip: 'ሲመዘገብ ለቀጣዩ ሳምንት ሚስጥር መንገዱ ይከፈታል።',
      actionLabel: 'ሚስጥሩን አጠናቅቅ',
      actionKind: 'complete-session',
      isCelebration: true,
      readiness,
    }
  }

  // Phase 1: Discovery before Table is entered
  if (input.phase === 'clue' || !input.isTableUnlocked) {
    if (input.hasPersonalClues && !input.hasUnsealedClue) {
      return {
        stepId: 'unseal-clue',
        stepNumber: 1,
        totalSteps,
        progressPct: 14,
        badgeLabel: 'ደረጃ 1/7 · ማኅተም ስበር',
        headline: 'መጀመሪያ የራስህን የምስጢር ፖስታ ክፈት!',
        instruction:
          'ወደ ታች ሸብልለህ ወርቃማውን ክብ ማኅተም ንካው — ግን ፍንጭህን በTelegram ወይም በስልክ አትላክ!',
        whyTip: 'እያንዳንዱ አባል የተለየ አንድ ቁራጭ ይዟል። ፊት ለፊት ስትነጋገሩ ብቻ ነው ሚስጥሩ የሚፈታው።',
        actionLabel: 'ወደ ፖስታዬ ሂድ',
        actionKind: 'scroll-clue',
        isCelebration: false,
        readiness,
      }
    }

    if (input.totalHotspots > 0 && input.inspectedHotspotCount === 0) {
      return {
        stepId: 'inspect-scene',
        stepNumber: 2,
        totalSteps,
        progressPct: 28,
        badgeLabel: 'ደረጃ 2/7 · ቦታውን መርምር',
        headline: 'ምስሉ ላይ ያሉትን ወርቃማ ነጥቦች ንካና መርምር!',
        instruction:
          'በላይኛው ስዕል ላይ የሚያበሩትን ክብ ነጥቦች ነክተህ ተጠርጣሪዎቹንና ቦታውን ተዋወቅ።',
        whyTip: 'ተጠርጣሪዎቹን አስቀድመህ ስታውቅ፣ ቡና ላይ የጓደኞችህ ፍንጭ ወዲያው ይገጣጠምልሃል።',
        actionLabel: 'ምስሉን መርምር',
        actionKind: 'scroll-scene',
        isCelebration: false,
        readiness,
      }
    }

    return {
      stepId: 'open-table',
      stepNumber: 3,
      totalSteps,
      progressPct: 42,
      badgeLabel: 'ደረጃ 3/7 · ጠረጴዛ ክፈት',
      headline: input.isTableUnlocked
        ? 'ጠረጴዛው ተከፍቷል — አሁን ከቤተሰብህ ጋር ግባ!'
        : 'ቡና ላይ ተገናኛችሁ? የቤተሰብ ጠረጴዛውን ክፈቱ!',
      instruction: input.isTableUnlocked
        ? 'ወደ የጋራ ጠረጴዛው ገብተህ የጓደኞችህን ፍንጭ አዳምጥ።'
        : 'አብሮህ ያለውን የአንድ ጓደኛህን ባለ 2 አሃዝ ኮድ አስገብተህ (ወይም በወላጅ/መሪ ንኪ) ጠረጴዛውን ክፈት።',
      whyTip: 'ጠረጴዛው የሚከፈተው ሰዎች በአካል አንድ ላይ ሲቀመጡ ብቻ ነው — ጨዋታው ሕያው የሚሆነው እዚያ ነው!',
      actionLabel: input.isTableUnlocked ? 'ወደ ጠረጴዛው ግባ' : 'ጠረጴዛውን ክፈት',
      actionKind: input.isTableUnlocked ? 'enter-table' : 'open-gate',
      isCelebration: false,
      readiness,
    }
  }

  // Phase 2: Family Table Cooperative Deduction
  if (input.totalPieces > 0 && input.assembledCount < readiness.requiredPieces) {
    return {
      stepId: 'gather-pieces',
      stepNumber: 4,
      totalSteps,
      progressPct: 56,
      badgeLabel: 'ደረጃ 4/7 · ፍንጮችን ሰብስቡ',
      headline: `በዙር ፍንጫችሁን ተናገሩ (${input.assembledCount}/${input.totalPieces})`,
      instruction:
        'እያንዳንዱ ሰው የራሱን ፍንጭ በድምፅ ሲያነብ ስሙ ላይ ንኩት፤ ያልመጣ አባል ካለ ከታች "ያልተገኘ አባል" የሚለውን ክፈቱ።',
      whyTip: 'አንድም ቁራጭ ካልተሰማ እንቆቅልሹ ይጎድላል። ቀድሞ የራስህን ፍንጭ "ፍንጬን እይ" ብለህ አንብብላቸው።',
      actionLabel: 'ወደ ቁራጮች ሰሌዳ ሂድ',
      actionKind: 'scroll-pieces',
      isCelebration: false,
      readiness,
    }
  }

  if (input.markedSuspectsCount === 0) {
    return {
      stepId: 'narrow-suspects',
      stepNumber: 5,
      totalSteps,
      progressPct: 70,
      badgeLabel: 'ደረጃ 5/7 · ተጠርጣሪ አጣሩ',
      headline: 'ከሰማችሁት ተነስታችሁ ተጠርጣሪዎችን አጣሩ!',
      instruction:
        'በያንዳንዱ ተጠርጣሪ ላይ በመንካት "ተጠርጣሪ" ወይም "ነፃ" ብላችሁ ምልክት አድርጉ — ይህም ትክክለኛውን መልስ ፊት ለፊት ያሳያል።',
      whyTip: 'የማይሆነውን "ነፃ" እያላችሁ ስታወጡ ትክክለኛው እውነት በግልጽ ይቀራል።',
      actionLabel: 'ተጠርጣሪዎችን አጣራ',
      actionKind: 'scroll-suspects',
      isCelebration: false,
      readiness,
    }
  }

  if (input.assembledCount < input.totalPieces && !input.hasAiNudge && input.unlockedHints === 0) {
    return {
      stepId: 'use-guidance',
      stepNumber: 5,
      totalSteps,
      progressPct: 76,
      badgeLabel: 'ደረጃ 5/7 · ማገናኘት',
      headline: 'ጥሩ እየሄዳችሁ ነው — ቀሪ ፍንጮችን አገናኙ ወይም አጋዥ ጠይቁ',
      instruction:
        'ቀሪዎቹን ቁራጮች ጨርሱ፤ ካከራከራችሁ ደግሞ መልሱን ሳይነግራችሁ አቅጣጫ የሚያሳይ "AI ፍንጭ" ተጠቀሙ።',
      whyTip: 'መልሱን ሳትቸኩሉ በምክንያት ስትደርሱበት ውይይቱ የበለጠ አስደሳች ይሆናል።',
      actionLabel: 'አጋዥ ፍንጭ እይ',
      actionKind: 'open-hints',
      isCelebration: false,
      readiness,
    }
  }

  return {
    stepId: 'seal-truth',
    stepNumber: 6,
    totalSteps,
    progressPct: 84,
    badgeLabel: 'ደረጃ 6/7 · እውነቱን ግለጡ',
    headline: 'ሁሉም መረጃ ተገናኝቷል — በአንድ መልስ ተስማሙ!',
    instruction:
      'ቤተሰቡ መልሱን በድምፅ ከተናገረ በኋላ ከታች "እውነቱን ግለጥ!" የሚለውን በመንካት ትክክለኛውን ታሪክ አረጋግጡ።',
    whyTip: 'ከተገለጠ በኋላ የልብ ውይይት ካርዶች ይከፈታሉ!',
    actionLabel: 'ወደ እውነቱ መስበሪያ ሂድ',
    actionKind: 'scroll-truth-seal',
    isCelebration: true,
    readiness,
  }
}
