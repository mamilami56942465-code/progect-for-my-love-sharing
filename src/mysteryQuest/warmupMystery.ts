export type WarmupClueId = 'wc1' | 'wc2' | 'wc3'
export type WarmupSuspectId = 'abel' | 'sara' | 'yonas'

export interface WarmupClue {
  id: WarmupClueId
  number: number
  ownerName: string
  tag: string
  text: string
  ahaHint: string
}

export interface WarmupSuspect {
  id: WarmupSuspectId
  name: string
  role: string
  summary: string
}

export interface WarmupGameState {
  flippedClueIds: WarmupClueId[]
  clearedSuspectIds: WarmupSuspectId[]
  selectedSuspectId: WarmupSuspectId | null
  feedbackKind: 'idle' | 'hint' | 'wrong' | 'solved'
  feedbackMessage: string
  attempts: number
}

export const WARMUP_STORY = {
  title: 'የሙከራ ጨዋታ፡ የመጨረሻው ቡና!',
  setting: 'የዶርም ሕብረት ጠረጴዛ · 30 ሰከንድ',
  hook: 'ከጥዋቱ ፈተና በፊት ጀበናው ውስጥ አንድ ስኒ ቡና ብቻ ነበር። ሁሉም ዞር ብሎ ሲመለስ ግን ስኒው ባዶ ሆነ! እስኪ ይህችን ትንሽ እንቆቅልሽ አብረን እንፍታ — ወዲያው የዋናውን ጨዋታ ብልሃት ታውቃላችሁ!',
  question: 'የመጨረሻውን ስኒ ቡና የጠጣው ማን ነው?',
  culpritId: 'yonas' as WarmupSuspectId,
  solutionExplanation:
    'አቤል 10:00–10:30 ቤተ-መጻሕፍት ነበር (ስለዚህ ነፃ ነው)። ሳራ ደግሞ የምትወደው ሻይ ብቻ ነው። የቀረው ዮናስ ብቻ ነው — 10:15 ላይም የቡና ሽታ ያለበት ስኒ ኪሱ አጠገብ ተገኝቷል!',
  goldenRules: [
    {
      step: '1',
      title: 'አንድ ፍንጭ ብቻ አይበቃም',
      body: 'እያንዳንዱ ሰው አንድ ቁራጭ ብቻ ይዟል — ሁሉም ሲናገሩ ነው ሙሉው ሥዕል የሚታየው።',
    },
    {
      step: '2',
      title: 'የማይሆነውን “ነፃ” አውጡ',
      body: 'ሰዓትና ማስረጃ የሚያጸዱትን ሰዎች “ነፃ” ስትሉ እውነተኛው መልስ ፊት ለፊት ይቀራል።',
    },
    {
      step: '3',
      title: 'ተስማምታችሁ እውነቱን ግለጡ',
      body: 'ሳትቸኩሉ በድምፅ ከተነጋገራችሁ በኋላ “እውነቱን ግለጥ!” በሉና የልብ ውይይት አድርጉ።',
    },
  ],
} as const

export const WARMUP_CLUES: readonly WarmupClue[] = [
  {
    id: 'wc1',
    number: 1,
    ownerName: 'የሰላም ፍንጭ',
    tag: '⏱️ ሰዓትና ቦታ',
    text: 'አቤል ከ10:00 እስከ 10:30 ከጓደኞቹ ጋር ቤተ-መጻሕፍት ውስጥ ለፈተና ሲያነብ ነበር።',
    ahaHint: 'አቤል እዚህ አልነበረም — ስለዚህ “ነፃ” ነው!',
  },
  {
    id: 'wc2',
    number: 2,
    ownerName: 'የዳዊት ፍንጭ',
    tag: '☕ የልማድ ምልክት',
    text: 'ሳራ ቡና ፈጽሞ አትጠጣም፤ ዛሬም ትኩስ የሎሚ ሻይ እየጠጣች ነበር።',
    ahaHint: 'ሳራ ቡና አትጠጣም — እሷንም “ነፃ” ማለት እንችላለን!',
  },
  {
    id: 'wc3',
    number: 3,
    ownerName: 'የብሩክ ፍንጭ',
    tag: '🔍 ትንሽ ምልክት',
    text: '10:15 ላይ የመጨረሻው ቡና ሲጠፋ፣ ዮናስ ከጀበናው አጠገብ ባዶ ስኒ ይዞ እየሳቀ ወጥቷል።',
    ahaHint: 'አሁን ሦስቱንም ፍንጮች አገናኙ — መልሱ ግልጽ ሆነ!',
  },
] as const

export const WARMUP_SUSPECTS: readonly WarmupSuspect[] = [
  {
    id: 'abel',
    name: 'አቤል',
    role: 'መጀመሪያ የተጠረጠረ',
    summary: 'በብዛት ቡና የሚወድ ተማሪ።',
  },
  {
    id: 'sara',
    name: 'ሳራ',
    role: 'ጠረጴዛው ጋር የነበረች',
    summary: '10:10 ላይ ወደ ጠረጴዛው ቀርባ ነበር።',
  },
  {
    id: 'yonas',
    name: 'ዮናስ',
    role: 'ዝም ብሎ የተቀመጠ',
    summary: 'ፈተና ስለነበረበት በጣም እንቅልፍ ይዞት ነበር።',
  },
] as const

export const HOST_MEETING_BEATS = [
  {
    time: '2 ደቂቃ',
    title: 'በግል ማኅተም ስበሩ',
    desc: 'ሁሉም በራሱ ስልክ ፍንጩን ብቻ ይመልከት — በቻት አትላኩ!',
  },
  {
    time: '3 ደቂቃ',
    title: 'ቡና ላይ ተሰባሰቡ',
    desc: 'በወላጅ ንኪ ወይም በ2 ጓደኞች ባለ 2 አሃዝ ኮድ ጠረጴዛውን ክፈቱ።',
  },
  {
    time: '7 ደቂቃ',
    title: 'በተራ አንብቡና አጣሩ',
    desc: 'እያንዳንዱ ሰው ፍንጩን ሲናገር ካርዱን ግለጡ፤ ተጠርጣሪዎችንም “ነፃ” እያላችሁ አጣሩ።',
  },
  {
    time: '5 ደቂቃ',
    title: 'እውነቱን ግለጡና ተወያዩ',
    desc: 'ታሪኩን አንብቡ፣ ቃሉን አብራችሁ ተካፈሉ፣ ከልብ ተነጋገሩና ጸልዩ።',
  },
] as const

export function createInitialWarmupState(): WarmupGameState {
  return {
    flippedClueIds: [],
    clearedSuspectIds: [],
    selectedSuspectId: null,
    feedbackKind: 'idle',
    feedbackMessage: 'መጀመሪያ ሦስቱንም ፍንጮች በመንካት ግለጡ!',
    attempts: 0,
  }
}

export function flipWarmupClue(state: WarmupGameState, clueId: WarmupClueId): WarmupGameState {
  if (state.flippedClueIds.includes(clueId)) return state
  const nextFlipped = [...state.flippedClueIds, clueId]
  const clue = WARMUP_CLUES.find((c) => c.id === clueId)
  const allFlipped = nextFlipped.length >= WARMUP_CLUES.length

  return {
    ...state,
    flippedClueIds: nextFlipped,
    feedbackKind: 'hint',
    feedbackMessage: allFlipped
      ? 'ድንቅ ነው! አሁን 3ቱንም ፍንጮች አይታችኋል — ንጹሑን “ነፃ” በሉና ትክክለኛውን ምረጡ!'
      : (clue?.ahaHint ?? 'ቀጣዩን ፍንጭም ግለጡ!'),
  }
}

export function toggleWarmupClearSuspect(
  state: WarmupGameState,
  suspectId: WarmupSuspectId,
): WarmupGameState {
  if (state.feedbackKind === 'solved') return state
  const isCleared = state.clearedSuspectIds.includes(suspectId)
  const nextCleared = isCleared
    ? state.clearedSuspectIds.filter((id) => id !== suspectId)
    : [...state.clearedSuspectIds, suspectId]

  if (!isCleared && suspectId === WARMUP_STORY.culpritId) {
    return {
      ...state,
      clearedSuspectIds: state.clearedSuspectIds,
      feedbackKind: 'wrong',
      feedbackMessage: 'ቆይ! የብሩክን ፍንጭ (#3) ድጋሚ እዩት — ዮናስ ባዶ ስኒ ይዞ ወጥቷል!',
    }
  }

  return {
    ...state,
    clearedSuspectIds: nextCleared,
    feedbackKind: 'hint',
    feedbackMessage:
      !isCleared && nextCleared.length === 2
        ? 'በጣም ጎበዝ! 2ቱን ነፃ አወጣችሁ — አሁን የቀረውን ሰው “የጠጣው ይህ ነው!” ብላችሁ ንኩ!'
        : !isCleared
          ? 'ጎበዝ! እንዲህ ነው በዋናው ጨዋታም የማይሆነውን “ነፃ” የምትሉት።'
          : 'ተመልሶ ወደ ጥርጣሬ ገብቷል።',
  }
}

export function guessWarmupCulprit(
  state: WarmupGameState,
  suspectId: WarmupSuspectId,
): WarmupGameState {
  if (state.feedbackKind === 'solved') return state
  const nextAttempts = state.attempts + 1

  if (state.flippedClueIds.length < 2) {
    return {
      ...state,
      selectedSuspectId: suspectId,
      attempts: nextAttempts,
      feedbackKind: 'hint',
      feedbackMessage: 'ሳትቸኩሉ ቢያንስ 2–3 ፍንጮችን ግለጡ! በዋናው ጨዋታም ቸኮላ ያሳስታል።',
    }
  }

  if (suspectId === WARMUP_STORY.culpritId) {
    return {
      ...state,
      selectedSuspectId: suspectId,
      clearedSuspectIds: ['abel', 'sara'],
      attempts: nextAttempts,
      feedbackKind: 'solved',
      feedbackMessage: 'አሃ! ትክክል! አሁን የጨዋታውን ብልሃት 100% ተረድታችኋል!',
    }
  }

  const nudgeBySuspect: Record<WarmupSuspectId, string> = {
    abel: 'ቆይ! ፍንጭ #1 አቤል 10:00–10:30 ቤተ-መጻሕፍት እንደነበር ይላል — ነፃ አውጡት!',
    sara: 'ቆይ! ፍንጭ #2 ሳራ ቡና እንደማትጠጣ ይላል — እሷም ነፃ ናት!',
    yonas: '',
  }

  return {
    ...state,
    selectedSuspectId: suspectId,
    attempts: nextAttempts,
    feedbackKind: 'wrong',
    feedbackMessage: nudgeBySuspect[suspectId] || 'ፍንጮቹን አንድ ላይ ድጋሚ አነጻጽሩ!',
  }
}

export function computeNextUnlaunchedWeek(
  sessions: ReadonlyArray<{ weekNumber: number }>,
  totalWeeks = 52,
): number {
  const maxWeek = sessions.reduce(
    (acc, s) => (Number.isFinite(s.weekNumber) ? Math.max(acc, s.weekNumber) : acc),
    0,
  )
  return Math.max(1, Math.min(totalWeeks, maxWeek + 1))
}

const WARMUP_SEEN_KEY = 'mq_warmup_seen_v1'

export function hasSeenWarmup(): boolean {
  if (typeof window === 'undefined') return false
  try {
    return window.localStorage.getItem(WARMUP_SEEN_KEY) === '1'
  } catch {
    return false
  }
}

export function markWarmupSeen(): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(WARMUP_SEEN_KEY, '1')
  } catch {
    // Ignore private browsing quota errors
  }
}
