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
  'biblical-historical': 'የመጽሐፍ ቅዱስ ታሪክ',
  'scripture-discovery': 'የቃል ፍለጋ',
  'character-decisions': 'ባህሪና ውሳኔ',
  'logic-deduction': 'አመክንዮ ጨዋታ',
  'timeline-reconstruction': 'የሰዓት ቅደም ተከተል',
  'pattern-discovery': 'የተደበቀ ንድፍ',
  'historical-investigation': 'ታሪካዊ ምርመራ',
  'ethical-dilemma': 'የሕሊና ፈተና',
  'everyday-christian-values': 'የጊቢና የሕይወት እሴት',
  'general-reasoning': 'ብልሃትና ምርመራ',
  'information-sharing': 'የፍንጭ ቅንጅት',
  'creative-narrative': 'አዝናኝ ታሪክ',
}

export type MysteryDifficulty = 'accessible' | 'moderate' | 'challenging'

export const MYSTERY_DIFFICULTY_LABELS: Record<MysteryDifficulty, string> = {
  accessible: 'ቀላል',
  moderate: 'መካከለኛ',
  challenging: 'ፈታኝ',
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
    label: 'ዋና ፍንጭ ያዥ',
    responsibility: 'ፍንጭህን ለቤተሰቡ አንብብና ከሌሎች ጋር አገናዝብ።',
  },
  'evidence-investigator': {
    label: 'ማስረጃ አጣሪ',
    responsibility: 'የቀረቡትን ፍንጮች እያነጻጸርክ የተደበቀውን እውነት ፈልግ።',
  },
  'timeline-investigator': {
    label: 'የሰዓት ተከታታይ',
    responsibility: 'ማን መቼ የት እንደነበረ በቅደም ተከተል አጣራ።',
  },
  'scripture-researcher': {
    label: 'የቃል ፈላጊ',
    responsibility: 'ታሪኩ ከመጽሐፍ ቅዱስ እውነት ጋር እንዴት እንደሚገናኝ አሳይ።',
  },
  'pattern-analyst': {
    label: 'ልዩነት አዳኝ',
    responsibility: 'በፍንጮች መካከል ያለውን ግጭት ወይም ተመሳሳይነት ጠቁም።',
  },
  'alternative-theory-reviewer': {
    label: 'ሌላ እይታ አቅራቢ',
    responsibility: '“ቆይ ሌላ ምክንያት ቢኖርስ?” ብለህ ቤተሰቡ እንዳይቸኩል ጠይቅ።',
  },
  'final-reasoning-presenter': {
    label: 'የመጨረሻ አጠቃላይ',
    responsibility: 'የሁሉንም ሐሳብ ሰብስበህ የቤተሰቡን የጋራ መልስ አቅርብ።',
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
  1: 'ፍንጭ መክፈት',
  2: 'መመርመር',
  3: 'ማገናዘብ',
  4: 'የጋራ መልስ',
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
  assignedMemberCode?: string | null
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
  | 'lead-vote'
  | 'team-decision'
  | 'reflection'
  | 'encouragement'

export type MysteryContributionDoc = {
  id: string
  sessionId: string
  familyId: string
  authorUid: string
  authorMemberId: string | null
  authorMemberCode?: string | null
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
  submittedByMemberCode?: string | null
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

export type MysteryDistributionMode = 'same-for-all' | 'unique-per-family'

export type MysteryCampusCheerKind = 'prayer' | 'cheer' | 'celebration' | 'challenge'

export type MysteryCampusFamilyCardDoc = {
  id: string
  familyId: string
  familyName: string
  activeSessionId: string | null
  activeWeekNumber: number | null
  activeMysteryTitle: string | null
  activeCategory: MysteryCategory | null
  status: 'waiting' | MysterySessionStatus
  currentStage: InvestigationStage
  sharedCluesCount: number
  totalCluesCount: number
  solvedCount: number
  lastSolvedTitle: string | null
  cheerCount: number
  updatedAt: string
}

export type MysteryCampusCheerDoc = {
  id: string
  fromFamilyId: string
  fromFamilyName: string
  fromMemberId: string | null
  fromMemberCode?: string | null
  fromMemberName: string
  toFamilyId: string
  toFamilyName: string
  kind: MysteryCampusCheerKind
  message: string
  createdAt: string
}
