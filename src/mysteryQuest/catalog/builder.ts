import type {
  ClueEvidenceType,
  MysteryAnswerMode,
  MysteryCategory,
  MysteryDefinition,
  MysteryDifficulty,
  MysteryInvestigationLead,
} from '../types'

export type CompactClue = {
  code: string
  title: string
  type: ClueEvidenceType
  stage: 1 | 2 | 3
  why: string
  text: string
  connects: string
}

export type CompactMysterySeed = {
  week: number
  title: string
  subtitle: string
  category: MysteryCategory
  difficulty: MysteryDifficulty
  minutes: number
  setting: string
  briefing: string
  question: string
  clues: [CompactClue, CompactClue, CompactClue, CompactClue]
  fallback: { title: string; type: ClueEvidenceType; why: string; text: string }
  leads: Array<Omit<MysteryInvestigationLead, 'id'>>
  stageNotes: [string, string, string, string]
  hints: [string, string, string]
  answerMode: MysteryAnswerMode
  answerPrompt: string
  options?: string[]
  orderingItems?: string[]
  structuredFields?: Array<{ key: string; label: string; options: string[] }>
  correctAnswer: string
  acceptedAlternatives?: string[]
  correctAnswerDisplay?: string
  reasoning: string
  scripture?: Array<{ ref: string; why: string }>
  lessons: string[]
  prompts: string[]
}

export function buildSeasonMystery(
  seasonNumber: number,
  seed: CompactMysterySeed,
): MysteryDefinition {
  const weekPad = String(seed.week).padStart(2, '0')
  const id = `mq-s${seasonNumber}-w${weekPad}`

  const clues = seed.clues.map((c, idx) => ({
    id: `${id}-c${idx + 1}`,
    title: c.title,
    evidenceType: c.type,
    stage: c.stage,
    whyItMatters: c.why,
    content: c.text,
    connectionHint: c.connects,
  }))

  return {
    id,
    seasonNumber,
    weekSuggestion: seed.week,
    version: 1,
    status: 'published',
    title: seed.title,
    subtitle: seed.subtitle,
    category: seed.category,
    difficulty: seed.difficulty,
    estimatedMinutes: seed.minutes,
    briefing: seed.briefing,
    setting: seed.setting,
    centralQuestion: seed.question,
    clues,
    fallbackClue: {
      id: `${id}-fallback`,
      title: seed.fallback.title,
      evidenceType: seed.fallback.type,
      stage: 2,
      whyItMatters: seed.fallback.why,
      content: seed.fallback.text,
      connectionHint: 'ዘግይቶ የመጣ ወይም ያልተገኘ አባል ሲኖር ፍንጮቹን ለማረጋገጥ ይረዳል።',
    },
    investigationLeads: seed.leads.map((l, idx) => ({
      id: `${id}-lead-${idx + 1}`,
      ...l,
    })),
    stageNotes: seed.stageNotes,
    hints: [
      {
        level: 1,
        label: 'ቀላል ጠቋሚ',
        text: seed.hints[0],
        disclosureNote: 'ትንሽ ፍንጭ ብቻ — ነጥብ አይቀንስም።',
      },
      {
        level: 2,
        label: 'ጠንከር ያለ ፍንጭ',
        text: seed.hints[1],
        disclosureNote: 'ሁለት ዋና ፍንጮችን እንዴት እንደሚገናኙ ይጠቁማል።',
      },
      {
        level: 3,
        label: 'ቁልፍ መፍትሔ ፍንጭ',
        text: seed.hints[2],
        disclosureNote: 'መጨረሻ ላይ ከተቸገራችሁ ወደ መልሱ ያቀርባችኋል።',
      },
    ],
    answer: {
      mode: seed.answerMode,
      prompt: seed.answerPrompt,
      options: seed.options,
      orderingItems: seed.orderingItems,
      structuredFields: seed.structuredFields,
      correctAnswer: seed.correctAnswer,
      acceptedAlternatives: seed.acceptedAlternatives ?? [],
      explanationPlaceholder:
        'ቤተሰባችሁ ፍንጮቹን እንዴት እንዳገናኛቸው በአጭሩ ጻፉ (አማራጭ)።',
    },
    solution: {
      correctAnswerDisplay: seed.correctAnswerDisplay ?? seed.correctAnswer,
      fullReasoning: seed.reasoning,
      clueConnections: seed.clues.map((c, idx) => ({
        clueId: `${id}-c${idx + 1}`,
        clueTitle: c.title,
        howItConnects: c.connects,
      })),
      scriptureReferences: (seed.scripture ?? []).map((s) => ({
        reference: s.ref,
        relevance: s.why,
      })),
      keyLessons: seed.lessons,
      discussionPrompts: seed.prompts,
    },
  }
}
