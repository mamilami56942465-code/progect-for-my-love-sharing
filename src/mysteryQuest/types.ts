export type MysteryCategory =
  | 'biblical-historical'
  | 'scripture-discovery'
  | 'character-decisions'
  | 'logic-deduction'
  | 'timeline-reconstruction'
  | 'pattern-discovery'
  | 'historical-investigation'
  | 'ethical-dilemma'
  | 'everyday-christian-values'
  | 'general-reasoning'
  | 'information-sharing'
  | 'creative-narrative'

export const MYSTERY_CATEGORY_LABELS: Record<MysteryCategory, string> = {
  'biblical-historical': 'Biblical Historical',
  'scripture-discovery': 'Scripture Discovery',
  'character-decisions': 'Character & Decisions',
  'logic-deduction': 'Logic & Deduction',
  'timeline-reconstruction': 'Timeline Reconstruction',
  'pattern-discovery': 'Pattern Discovery',
  'historical-investigation': 'Historical Investigation',
  'ethical-dilemma': 'Ethical Dilemma',
  'everyday-christian-values': 'Christian Values in Life',
  'general-reasoning': 'General Reasoning',
  'information-sharing': 'Information Sharing',
  'creative-narrative': 'Creative Narrative',
}

export type MysteryDifficulty = 'accessible' | 'moderate' | 'challenging'

export const MYSTERY_DIFFICULTY_LABELS: Record<MysteryDifficulty, string> = {
  accessible: 'Accessible',
  moderate: 'Moderate',
  challenging: 'Challenging',
}

export type MysteryContentStatus =
  | 'draft'
  | 'validated'
  | 'approved'
  | 'published'
  | 'archived'

export type MysteryAnswerMode =
  | 'multiple-choice'
  | 'structured-selection'
  | 'ordering'
  | 'short-text'

export type ClueEvidenceType =
  | 'testimony'
  | 'document'
  | 'timeline'
  | 'observation'
  | 'scripture'
  | 'artifact'

export type SupportRoleId =
  | 'lead-clue-holder'
  | 'evidence-investigator'
  | 'timeline-investigator'
  | 'scripture-researcher'
  | 'pattern-analyst'
  | 'alternative-theory-reviewer'
  | 'final-reasoning-presenter'

export const SUPPORT_ROLE_META: Record<
  SupportRoleId,
  { label: string; responsibility: string }
> = {
  'lead-clue-holder': {
    label: 'Primary Clue Holder',
    responsibility:
      'Present your private evidence clearly and check how it aligns with other clues.',
  },
  'evidence-investigator': {
    label: 'Evidence Investigator',
    responsibility:
      'Compare physical facts, objects, and testimonies to spot missing links or hidden details.',
  },
  'timeline-investigator': {
    label: 'Timeline Investigator',
    responsibility:
      'Track sequence, travel times, and overlapping events so no alibi goes unchecked.',
  },
  'scripture-researcher': {
    label: 'Scripture & Context Researcher',
    responsibility:
      'Verify historical context, textual details, and biblical principles when relevant.',
  },
  'pattern-analyst': {
    label: 'Pattern Analyst',
    responsibility:
      'Look for repeated motifs, numbers, relationships, or subtle contradictions across clues.',
  },
  'alternative-theory-reviewer': {
    label: 'Alternative-Theory Reviewer',
    responsibility:
      'Stress-test the family hypothesis by asking what else could explain the same facts.',
  },
  'final-reasoning-presenter': {
    label: 'Final Reasoning Presenter',
    responsibility:
      'Synthesize every voice in the family and summarize the agreed answer before submission.',
  },
}

export type MysteryClueTemplate = {
  id: string
  title: string
  evidenceType: ClueEvidenceType
  stage: 1 | 2 | 3
  whyItMatters: string
  content: string
  connectionHint: string
}

export type MysteryInvestigationLead = {
  id: string
  kind: 'suspect' | 'location' | 'object' | 'event'
  name: string
  summary: string
  stage: 1 | 2 | 3
}

export type MysteryHintItem = {
  level: 1 | 2 | 3
  label: string
  text: string
  disclosureNote: string
}

export type MysteryAnswerSpec = {
  mode: MysteryAnswerMode
  prompt: string
  options?: string[]
  orderingItems?: string[]
  structuredFields?: Array<{
    key: string
    label: string
    options: string[]
  }>
  correctAnswer: string
  acceptedAlternatives: string[]
  explanationPlaceholder?: string
}

export type MysterySolutionSpec = {
  correctAnswerDisplay: string
  fullReasoning: string
  clueConnections: Array<{
    clueId: string
    clueTitle: string
    howItConnects: string
  }>
  scriptureReferences: Array<{
    reference: string
    relevance: string
  }>
  keyLessons: string[]
  discussionPrompts: string[]
}

export type MysteryDefinition = {
  id: string
  seasonNumber: number
  weekSuggestion: number
  version: number
  status: MysteryContentStatus
  title: string
  subtitle: string
  category: MysteryCategory
  difficulty: MysteryDifficulty
  estimatedMinutes: number
  briefing: string
  setting: string
  centralQuestion: string
  clues: MysteryClueTemplate[]
  fallbackClue: MysteryClueTemplate
  investigationLeads: MysteryInvestigationLead[]
  stageNotes: [string, string, string, string]
  hints: [MysteryHintItem, MysteryHintItem, MysteryHintItem]
  answer: MysteryAnswerSpec
  solution: MysterySolutionSpec
  updatedAt?: string
  updatedBy?: string
}

export type MysterySeasonDoc = {
  id: string
  seasonNumber: number
  name: string
  description: string
  status: 'draft' | 'active' | 'archived'
  totalWeeks: number
  startDate: string
  createdAt: string
  createdBy: string
}

export type MysterySessionStatus =
  | 'scheduled'
  | 'active'
  | 'paused'
  | 'submitted'
  | 'revealed'
  | 'completed'

export type InvestigationStage = 1 | 2 | 3 | 4

export const INVESTIGATION_STAGE_LABELS: Record<InvestigationStage, string> = {
  1: 'Initial Discovery',
  2: 'Active Investigation',
  3: 'Additional Evidence',
  4: 'Final Reasoning',
}

/**
 * Frozen public briefing snapshot stored inside mysterySessions/{sessionId}.
 * NEVER contains the solution text or correctAnswer plain string!
 */
export type FrozenMysteryBriefing = {
  mysteryId: string
  contentVersion: number
  title: string
  subtitle: string
  category: MysteryCategory
  difficulty: MysteryDifficulty
  estimatedMinutes: number
  briefing: string
  setting: string
  centralQuestion: string
  investigationLeads: MysteryInvestigationLead[]
  stageNotes: [string, string, string, string]
  hints: [MysteryHintItem, MysteryHintItem, MysteryHintItem]
  answerPrompt: string
  answerMode: MysteryAnswerMode
  answerOptions: string[]
  orderingItems: string[]
  structuredFields: Array<{ key: string; label: string; options: string[] }>
  explanationPlaceholder: string
  fallbackClue: MysteryClueTemplate
}

export type MysterySessionDoc = {
  id: string
  seasonId: string
  seasonNumber: number
  weekNumber: number
  mysteryId: string
  contentVersion: number
  familyId: string
  familyName: string
  meetingDate: string
  status: MysterySessionStatus
  currentStage: InvestigationStage
  unlockedHintLevel: 0 | 1 | 2 | 3
  representativeMemberId: string | null
  representativeName: string | null
  participantMemberIds: string[]
  totalCluesCount: number
  sharedCluesCount: number
  answerSalt: string
  acceptedAnswerHashes: string[]
  briefingSnapshot: FrozenMysteryBriefing
  submittedAt: string | null
  submittedByUid: string | null
  submittedByName: string | null
  submittedAnswerDisplay: string | null
  submittedExplanation: string | null
  isCorrect: boolean | null
  revealedAt: string | null
  completedAt: string | null
  createdAt: string
  createdBy: string
  updatedAt: string
}

export type MysteryClueAssignmentDoc = {
  id: string
  sessionId: string
  familyId: string
  clueId: string
  title: string
  evidenceType: ClueEvidenceType
  stage: 1 | 2 | 3
  whyItMatters: string
  content: string
  assignedMemberId: string | null
  assignedMemberName: string
  assignedRole: SupportRoleId
  isFallbackClue: boolean
  isSharedWithFamily: boolean
  discussed: boolean
  sharedNote: string
  updatedAt: string
}

export type MysteryContributionKind =
  | 'interpretation'
  | 'contradiction'
  | 'lead-note'
  | 'team-decision'
  | 'reflection'

export type MysteryContributionDoc = {
  id: string
  sessionId: string
  familyId: string
  authorUid: string
  authorMemberId: string | null
  authorName: string
  kind: MysteryContributionKind
  targetRef: string | null
  text: string
  isVoluntary: boolean
  createdAt: string
}

export type MysteryOfficialSubmissionDoc = {
  id: 'official'
  sessionId: string
  familyId: string
  seasonId: string
  mysteryId: string
  contentVersion: number
  submittedByUid: string
  submittedByMemberId: string | null
  submittedByName: string
  answerNormalized: string
  answerDisplay: string
  reasoningNote: string
  hintsUsed: 0 | 1 | 2 | 3
  isCorrect: boolean
  submittedAt: string
}

export type MysterySolutionDoc = {
  sessionId: string
  familyId: string
  mysteryId: string
  contentVersion: number
  solution: MysterySolutionSpec
  createdAt: string
}

export type MysteryHistoryDoc = {
  id: string
  sessionId: string
  seasonId: string
  seasonNumber: number
  weekNumber: number
  mysteryId: string
  mysteryTitle: string
  category: MysteryCategory
  contentVersion: number
  familyId: string
  familyName: string
  meetingDate: string
  isCorrect: boolean
  hintsUsed: 0 | 1 | 2 | 3
  participantCount: number
  cluesSharedCount: number
  submittedAnswerDisplay: string
  correctAnswerDisplay: string
  completedAt: string
}

export type MysteryValidationIssue = {
  severity: 'error' | 'warning'
  field: string
  message: string
}

export type MysteryValidationResult = {
  valid: boolean
  issues: MysteryValidationIssue[]
}

export type MysteryRoleContext = {
  authenticated: boolean
  emailVerified: boolean
  status: 'none' | 'pending' | 'active' | 'suspended' | 'revoked'
  isLeader: boolean
  memberId: string | null
  memberFamilyId: string | null
  parentFamilyIds: string[]
}
