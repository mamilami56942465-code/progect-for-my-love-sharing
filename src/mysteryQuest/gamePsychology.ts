import type { AiGeneratedMysteryPayload } from './aiMysteryClient'
import type {
  ClueEvidenceType,
  MysteryCategory,
  MysteryClueTemplate,
  MysteryDefinition,
  MysteryDifficulty,
  MysteryHistoryDoc,
  MysteryInvestigationLead,
} from './types'

export type SuspectTokenStatus = 'unknown' | 'suspect' | 'cleared'

export const SUSPECT_STATUS_META: Record<
  SuspectTokenStatus,
  { icon: string; label: string; nextHint: string }
> = {
  unknown: { icon: '❓', label: 'ያልተጣራ', nextHint: 'ለመጠርጠር ንካ' },
  suspect: { icon: '🎯', label: 'ተጠርጣሪ', nextHint: 'ነጻ ለማውጣት ንካ' },
  cleared: { icon: '✅', label: 'ነጻ ወጣ', nextHint: 'ለመመለስ ንካ' },
}

export function cycleSuspectStatus(current: SuspectTokenStatus): SuspectTokenStatus {
  if (current === 'unknown') return 'suspect'
  if (current === 'suspect') return 'cleared'
  return 'unknown'
}

export interface MemberPlayfulSpark {
  emoji: string
  label: string
  microTip: string
}

const PLAYFUL_SPARKS: MemberPlayfulSpark[] = [
  { emoji: '⏱️', label: 'የሰዓት አዳኝ', microTip: '“መቼ?” ብለህ ጠይቅ' },
  { emoji: '⚡', label: 'ተቃራኒ ጠያቂ', microTip: 'የሚጋጩ ፍንጮችን አጋልጥ' },
  { emoji: '🔍', label: 'የዝርዝር ዓይን', microTip: 'ትንሽ ምልክት አታሳልፍ' },
  { emoji: '🕊️', label: 'ዝምተኛ ጋባዥ', microTip: 'ዝም ያለን ሰው ሐሳብ ጠይቅ' },
  { emoji: '🧩', label: 'አገናዛቢ', microTip: 'ሁለት ፍንጭ አዛምድ' },
  { emoji: '💡', label: 'ሌላ እይታ', microTip: '“ሌላ ምክንያት ቢኖርስ?” በል' },
  { emoji: '🧭', label: 'ታሪክ ጠቅላላ', microTip: 'ዋናውን ሐሳብ ጠቅለል አድርግ' },
  { emoji: '🔥', label: 'ውይይት ቀስቃሽ', microTip: 'በፈገግታ ጨዋታውን አነቃቃ' },
]

export function getMemberPlayfulSpark(memberId: string, weekNumber: number): MemberPlayfulSpark {
  let hash = Math.abs(weekNumber) * 31
  for (let i = 0; i < memberId.length; i += 1) {
    hash = (hash * 33 + memberId.charCodeAt(i)) >>> 0
  }
  return PLAYFUL_SPARKS[hash % PLAYFUL_SPARKS.length] ?? PLAYFUL_SPARKS[0]
}

export interface FamilyStreakSummary {
  solvedCount: number
  streakWeeks: number
  badgeEmoji: string
  badgeLabel: string
  nextMilestone: number
}

export function computeFamilyStreak(history: MysteryHistoryDoc[]): FamilyStreakSummary {
  const uniqueWeeks = Array.from(
    new Set(history.map((item) => item.weekNumber).filter((w) => Number.isFinite(w) && w > 0)),
  ).sort((a, b) => b - a)

  const solvedCount = history.length
  let streakWeeks = 0
  if (uniqueWeeks.length > 0) {
    streakWeeks = 1
    for (let i = 1; i < uniqueWeeks.length; i += 1) {
      if (uniqueWeeks[i - 1] - uniqueWeeks[i] === 1) {
        streakWeeks += 1
      } else {
        break
      }
    }
  }

  if (solvedCount >= 12) {
    return {
      solvedCount,
      streakWeeks,
      badgeEmoji: '👑',
      badgeLabel: 'የጥበብ ሊቃውንት',
      nextMilestone: 26,
    }
  }
  if (solvedCount >= 6) {
    return {
      solvedCount,
      streakWeeks,
      badgeEmoji: '⭐',
      badgeLabel: 'የብርሃን ቤተሰብ',
      nextMilestone: 12,
    }
  }
  if (solvedCount >= 3) {
    return {
      solvedCount,
      streakWeeks,
      badgeEmoji: '🔥',
      badgeLabel: 'ተከታታይ መርማሪዎች',
      nextMilestone: 6,
    }
  }
  return {
    solvedCount,
    streakWeeks,
    badgeEmoji: '🌱',
    badgeLabel: 'ጀማሪ መርማሪዎች',
    nextMilestone: 3,
  }
}

export interface NextWeekTeaser {
  weekNumber: number
  title: string
  setting: string
  subtitle: string
}

export function getNextWeekTeaser(
  currentWeekNumber: number,
  catalog: MysteryDefinition[],
): NextWeekTeaser | null {
  if (!catalog.length) return null
  const exact = catalog.find((m) => m.weekSuggestion === currentWeekNumber + 1)
  const fallbackNext =
    exact ??
    catalog
      .filter((m) => m.weekSuggestion > currentWeekNumber)
      .sort((a, b) => a.weekSuggestion - b.weekSuggestion)[0] ??
    null
  if (!fallbackNext) return null
  return {
    weekNumber: fallbackNext.weekSuggestion,
    title: fallbackNext.title,
    setting: fallbackNext.setting,
    subtitle: fallbackNext.subtitle,
  }
}

export type DifficultyBalanceZone = 'too-easy' | 'goldilocks' | 'too-hard'

export interface MysteryBalanceAudit {
  score: number
  zone: DifficultyBalanceZone
  zoneLabel: string
  spoilerClueIds: string[]
  hintSpoilsAnswer: boolean
  avgClueWords: number
  warnings: string[]
}

const AMHARIC_STOP_WORDS = new Set([
  'ነው',
  'ናት',
  'ናቸው',
  'ላይ',
  'ውስጥ',
  'ጋር',
  'እና',
  'ወይም',
  'ግን',
  'ብቻ',
  'እንደ',
  'ስለ',
  'ለምን',
  'ማን',
  'የት',
  'መቼ',
  'ነበር',
  'አለ',
  'አለች',
  'ብሎ',
  'ብላ',
  'ወደ',
  'ከዚህ',
  'ይህ',
  'ያለው',
  'በፊት',
  'በኋላ',
])

function extractKeywords(text: string): string[] {
  return text
    .replace(/[—–\-:,.;!?()"'«»“”]/g, ' ')
    .split(/\s+/)
    .map((token) => token.trim())
    .filter((token) => token.length >= 3 && !AMHARIC_STOP_WORDS.has(token))
}

/**
 * Evaluates a mystery against Goldilocks tabletop difficulty psychology:
 * - Not too easy (no single clue leaks both the culprit AND the core motive/action)
 * - Not too hard / boring (short punchy readable clues, clear leads, non-spoiler hints)
 */
export function auditMysteryBalance(mystery: MysteryDefinition): MysteryBalanceAudit {
  const warnings: string[] = []
  const spoilerClueIds: string[] = []

  const answerText = mystery.answer.correctAnswer.trim()
  const answerParts = answerText.split(/[—–\-:]/).map((p) => p.trim()).filter(Boolean)
  const primarySubjectTokens = extractKeywords(answerParts[0] ?? answerText).slice(0, 2)
  const motiveTokens = extractKeywords(answerParts.slice(1).join(' ') || answerText)
  const allAnswerKeywords = Array.from(new Set(extractKeywords(answerText)))

  let totalWords = 0
  const evidenceTypes = new Set<ClueEvidenceType>()

  for (const clue of mystery.clues) {
    evidenceTypes.add(clue.evidenceType)
    const words = clue.content.trim().split(/\s+/).filter(Boolean)
    totalWords += words.length

    const hasSubject =
      primarySubjectTokens.length > 0 &&
      primarySubjectTokens.some((tok) => clue.content.includes(tok))
    const matchedMotiveCount = motiveTokens.filter(
      (tok) => !primarySubjectTokens.includes(tok) && clue.content.includes(tok),
    ).length
    const totalMatched = allAnswerKeywords.filter((tok) => clue.content.includes(tok)).length

    // A single clue should never give away both who did it AND the exact motive/action in one shot
    if ((hasSubject && matchedMotiveCount >= 2) || (allAnswerKeywords.length >= 3 && totalMatched >= 3 && hasSubject)) {
      spoilerClueIds.push(clue.id)
    }
  }

  const avgClueWords =
    mystery.clues.length > 0 ? Math.round((totalWords / mystery.clues.length) * 10) / 10 : 0

  // Check if Hint 3 directly gives away the culprit + motive verbatim
  const hint3 = mystery.hints[2]?.text ?? ''
  const hint3Matches = allAnswerKeywords.filter((tok) => hint3.includes(tok)).length
  const hintSpoilsAnswer =
    primarySubjectTokens.some((tok) => hint3.includes(tok)) &&
    hint3Matches >= Math.min(3, Math.max(2, allAnswerKeywords.length))

  let score = 100

  if (spoilerClueIds.length > 0) {
    score -= Math.min(40, spoilerClueIds.length * 16)
    warnings.push(
      `${spoilerClueIds.length} ፍንጭ(ዎች) መልሱን ቀድመው ያሾልካሉ — ሚስጥሩ በጣም ቀላል ሊሆን ይችላል።`,
    )
  }

  if (hintSpoilsAnswer) {
    score -= 12
    warnings.push('3ኛው ፍንጭ መልሱን በቀጥታ ይናገራል — ጥያቄ ብቻ ቢሆን ይሻላል።')
  }

  if (mystery.clues.length < 8) {
    score -= 18
    warnings.push('ከ8 በታች ፍንጭ ነው ያለው — ለትልቅ ቤተሰብ ተመልካች ሊፈጠር ይችላል።')
  }

  if (evidenceTypes.size < 3) {
    score -= 8
    warnings.push('የማስረጃ ዓይነቶቹ ተመሳሳይ ናቸው (ሰነድ፣ ምስክር፣ ሰዓት ቢቀላቀሉ ይደምቃል)።')
  }

  if (mystery.investigationLeads.length < 2) {
    score -= 10
    warnings.push('ቢያንስ 2–4 ተጠርጣሪዎች/መሪዎች ቢኖሩ የጠረጴዛው ውይይት ይደምቃል።')
  }

  if (avgClueWords > 38) {
    score -= 12
    warnings.push('ፍንጮቹ ረዘም ይላሉ — አጭርና ፈጣን ቢሆኑ ተማሪዎች አይሰለቹም።')
  } else if (avgClueWords < 8 && mystery.clues.length > 0) {
    score -= 10
    warnings.push('ፍንጮቹ በጣም አጭር ስለሆኑ ለመፍታት ግልጽ ላይሆኑ ይችላሉ።')
  }

  score = Math.max(0, Math.min(100, score))

  let zone: DifficultyBalanceZone = 'goldilocks'
  let zoneLabel = 'ፍጹም ሚዛናዊ (አጓጊ)'
  if (spoilerClueIds.length >= 2 || (spoilerClueIds.length === 1 && hintSpoilsAnswer)) {
    zone = 'too-easy'
    zoneLabel = 'በጣም ቀላል (ፍንጭ ያሾልካል)'
  } else if (avgClueWords > 40 || mystery.clues.length < 6 || score < 62) {
    zone = 'too-hard'
    zoneLabel = 'ሚዛን ያስፈልገዋል'
  }

  return {
    score,
    zone,
    zoneLabel,
    spoilerClueIds,
    hintSpoilsAnswer,
    avgClueWords,
    warnings,
  }
}

const EVIDENCE_CYCLE: ClueEvidenceType[] = [
  'timeline',
  'observation',
  'document',
  'testimony',
  'artifact',
  'scripture',
]

export function buildDefinitionFromAiPayload(
  payload: AiGeneratedMysteryPayload,
  opts: {
    category: MysteryCategory
    difficulty: MysteryDifficulty
    nextWeekNumber: number
  },
): MysteryDefinition {
  const id = `ai-mystery-${Date.now()}`
  const clues: MysteryClueTemplate[] = payload.clues.map((item, idx) => ({
    id: `${id}-c${idx + 1}`,
    title: item.label || `ፍንጭ #${idx + 1}`,
    evidenceType: EVIDENCE_CYCLE[idx % EVIDENCE_CYCLE.length] ?? 'observation',
    stage: idx < 4 ? 1 : idx < 8 ? 2 : 3,
    whyItMatters: item.keyFact || 'ይህን ቁራጭ ከሌሎቹ ጋር አገናዝብ።',
    content: item.text,
    connectionHint: item.connectsWith || 'ከሌላው አባል ፍንጭ ጋር አነጻጽረው።',
  }))

  const fallbackClue: MysteryClueTemplate = {
    id: `${id}-fallback`,
    title: 'ተጨማሪ ማረጋገጫ ፍንጭ',
    evidenceType: 'observation',
    stage: 2,
    whyItMatters: 'ዘግይቶ የመጣ አባል ውይይቱን እንዲያጠናክር ይረዳል።',
    content: payload.howCluesConnect || 'ሁሉንም ሰዓትና ምስክርነት አንድ ላይ አገናኝታችሁ ፈትሹ።',
    connectionHint: 'ከሌሎቹ ቁራጮች ጋር አዛምድ።',
  }

  const leads: MysteryInvestigationLead[] = (payload.suspects ?? [])
    .slice(0, 5)
    .map((name, idx) => ({
      id: `${id}-lead-${idx + 1}`,
      kind: 'suspect',
      name,
      summary: 'በጠረጴዛ ላይ ከፍንጮቹ ጋር አጣሩት።',
      stage: idx < 2 ? 1 : 2,
    }))

  const h1 = payload.hints[0] ?? 'መጀመሪያ የሰዓቱንና የቦታውን ፍንጮች አነጻጽሩ።'
  const h2 = payload.hints[1] ?? 'የሚጋጩ የሚመስሉ ሁለት ፍንጮችን አንድ ላይ አንብቡ።'
  const h3 = payload.hints[2] ?? 'አሳሳቹን ምልክት ከነጻ ሰዎች ምስክርነት ጋር አጣሩ።'

  return {
    id,
    seasonNumber: 1,
    weekSuggestion: opts.nextWeekNumber,
    version: 1,
    status: 'approved',
    title: payload.title,
    subtitle: payload.centralQuestion,
    category: opts.category,
    difficulty: opts.difficulty,
    estimatedMinutes: 15,
    briefing: payload.briefing,
    setting: payload.setting || 'የአርባ ምንጭ ዩኒቨርሲቲ ጊቢ',
    centralQuestion: payload.centralQuestion,
    clues,
    fallbackClue,
    investigationLeads: leads,
    stageNotes: [
      'ፍንጭህን ቀስ ብለህ አንብብ — በስልክ አትላከው!',
      'በጠረጴዛ ላይ ተጠርጣሪዎችን እየመረመራችሁ አጣሩ።',
      'ሁሉም ቁራጭ ሲገናኝ የጋራ መደምደሚያችሁን ወስኑ።',
      'እውነቱን ግለጡና የልብ ውይይት አድርጉ።',
    ],
    hints: [
      { level: 1, label: '1ኛ ፍንጭ', text: h1, disclosureNote: 'መነሻ ፍንጭ' },
      { level: 2, label: '2ኛ ፍንጭ', text: h2, disclosureNote: 'የማገናዘቢያ ፍንጭ' },
      { level: 3, label: '3ኛ ፍንጭ', text: h3, disclosureNote: 'የመጨረሻ ፍንጭ' },
    ],
    answer: {
      mode: 'multiple-choice',
      prompt: payload.centralQuestion,
      options: [payload.revealAnswer, ...(payload.suspects ?? []).slice(0, 3)],
      correctAnswer: payload.revealAnswer,
      acceptedAlternatives: [payload.revealAnswer],
    },
    solution: {
      correctAnswerDisplay: payload.revealAnswer,
      fullReasoning: payload.revealStory,
      clueConnections: clues.slice(0, 4).map((c) => ({
        clueId: c.id,
        clueTitle: c.title,
        howItConnects: c.connectionHint,
      })),
      scriptureReferences: (payload.scriptures ?? []).map((s) => ({
        reference: s.reference,
        relevance: s.text,
      })),
      keyLessons: payload.keyLessons?.length
        ? payload.keyLessons
        : ['እውነቱን ሳናጣራ በቸኮላ መፍረድ አይገባም።'],
      discussionPrompts: payload.discussionPrompts?.length
        ? payload.discussionPrompts
        : ['ዛሬ ከዚህ ሚስጥር ለሕይወትህ ምን ወሰድክ?'],
    },
  }
}
