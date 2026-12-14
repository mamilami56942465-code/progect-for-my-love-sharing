import { sha256StringHex } from '../data/backupCrypto'
import type {
  FrozenMysteryBriefing,
  InvestigationStage,
  MysteryClueAssignmentDoc,
  MysteryClueTemplate,
  MysteryDefinition,
  MysteryHistoryDoc,
  MysteryRoleContext,
  MysterySessionDoc,
  MysteryValidationIssue,
  MysteryValidationResult,
  SupportRoleId,
} from './types'

export const SUPPORT_ROLE_ROTATION: SupportRoleId[] = [
  'evidence-investigator',
  'timeline-investigator',
  'scripture-researcher',
  'pattern-analyst',
  'alternative-theory-reviewer',
  'final-reasoning-presenter',
]

export type ParticipantInput = {
  memberId: string
  fullName: string
}

export type ClueDistributionItem = {
  clue: MysteryClueTemplate
  assignedMemberId: string | null
  assignedMemberName: string
  assignedRole: SupportRoleId
  isFallbackClue: boolean
}

export type ClueDistributionPlan = {
  assignments: ClueDistributionItem[]
  supportingAssignments: Array<{
    memberId: string
    fullName: string
    assignedRole: SupportRoleId
    pairedClueId: string
    pairedClueTitle: string
  }>
  representativeMemberId: string | null
  representativeName: string | null
}

export type ClueDistributionContext = {
  fallbackClue?: MysteryClueTemplate
  investigationLeads?: Array<{
    id: string
    kind: 'suspect' | 'location' | 'object' | 'event'
    name: string
    summary: string
    stage: 1 | 2 | 3
  }>
  stageNotes?: string[]
  setting?: string
  centralQuestion?: string
}

const LEAD_KIND_AMHARIC: Record<'suspect' | 'location' | 'object' | 'event', string> = {
  suspect: 'የሰው መረጃ',
  location: 'የቦታ ምልከታ',
  object: 'የዕቃ ምርመራ',
  event: 'የክስተት ዝርዝር',
}

/**
 * Builds additional unique, non-duplicate, logically interlocking mystery pieces whenever a family
 * has more members than the mystery's base clue list, so NO ONE is ever left as a spectator.
 * Never leaks the final solution; instead distributes exclusive field dossiers & cross-check keys
 * that must be combined face-to-face with the primary clues.
 */
function buildExtraEssentialPieces(params: {
  baseClues: MysteryClueTemplate[]
  neededCount: number
  extraContext?: ClueDistributionContext
}): MysteryClueTemplate[] {
  if (params.neededCount <= 0) return []
  const extras: MysteryClueTemplate[] = []
  const seenContent = new Set(params.baseClues.map((c) => c.content.trim().toLowerCase()))

  const pushUnique = (item: MysteryClueTemplate) => {
    const key = item.content.trim().toLowerCase()
    if (!key || seenContent.has(key)) return false
    seenContent.add(key)
    extras.push(item)
    return true
  }

  // 1. Include the mystery's verification witness/fallback clue as an essential piece
  if (params.extraContext?.fallbackClue && extras.length < params.neededCount) {
    pushUnique({
      ...params.extraContext.fallbackClue,
      id: `${params.extraContext.fallbackClue.id}_piece`,
      whyItMatters:
        params.extraContext.fallbackClue.whyItMatters ||
        'ይህ የማረጋገጫ ፍንጭ የቤተሰቡን መላምት ከተሳሳተ ግምት ያድናል።',
    })
  }

  // 2. Transform each investigation lead into an exclusive Field Dossier held by one member
  const leads = params.extraContext?.investigationLeads ?? []
  for (let i = 0; i < leads.length && extras.length < params.neededCount; i += 1) {
    const lead = leads[i]
    const pairedBase = params.baseClues[i % Math.max(1, params.baseClues.length)]
    const kindLabel = LEAD_KIND_AMHARIC[lead.kind]
    pushUnique({
      id: `${lead.id}_dossier`,
      title: `${kindLabel}፡ ${lead.name}`,
      evidenceType: lead.kind === 'suspect' ? 'testimony' : lead.kind === 'object' ? 'artifact' : 'observation',
      stage: lead.stage,
      whyItMatters: `ስለ «${lead.name}» ይህን ልዩ መረጃ የምታውቀው አንተ ብቻ ነህ — ከ«${pairedBase?.title ?? 'ዋናው ፍንጭ'}» ጋር ካልተገናኘ ታሪኩ ይጎድላል።`,
      content: `የመስክ ማስታወሻ ስለ «${lead.name}»፦ ${lead.summary} ቤተሰቡ በጠረጴዛ ዙሪያ ሲወያይ ይህን ነጥብ ከ«${pairedBase?.title ?? 'ሌሎች ፍንጮች'}» ጋር በማነጻጸር የሚጋጭ ወይም የሚገጥም ነገር እንዳለ ጠይቅ!`,
      connectionHint: `«${lead.name}» በታሪኩ ውስጥ ያለውን ሚና ከ«${pairedBase?.title ?? 'ዋናው ፍንጭ'}» ጋር ያገናኛል።`,
    })
  }

  // 3. Build interlocking Cross-Check Keys from primary clues' connectionHints & stageNotes
  const stageNotes = params.extraContext?.stageNotes ?? []
  let round = 0
  while (extras.length < params.neededCount && params.baseClues.length > 0 && round < 4) {
    for (let i = 0; i < params.baseClues.length && extras.length < params.neededCount; i += 1) {
      const clueA = params.baseClues[i]
      const clueB = params.baseClues[(i + 1 + round) % params.baseClues.length]
      const note = stageNotes[(i + round) % Math.max(1, stageNotes.length)]
      const pieceNum = extras.length + 1
      const text =
        round === 0 && clueA.connectionHint.trim().length >= 16
          ? `የመገጣጠሚያ ቁልፍ #${pieceNum}፦ «${clueA.title}» የያዘውን ጓደኛህን ፈልገህ ቃሉን ስማ! ${clueA.connectionHint}${
              note ? ` በተጨማሪም ቤተሰቡን ይህን ጠይቅ፦ “${note}”` : ''
            }`
          : `የምርመራ ቁልፍ #${pieceNum}፦ «${clueA.title}» እና «${clueB.title}» የሚሉትን ሁለት ፍንጮች በአንድ ላይ አገናዝብ! ${
              note ? `መሪ ጥያቄህ፦ “${note}”` : 'በሁለቱ መካከል ያለውን የሰዓት ወይም የምክንያት ግንኙነት አጣራ።'
            } (ቁልፍ ጥያቄ፦ ${params.extraContext?.centralQuestion ?? 'ሁለቱ ፍንጮች አንድ ላይ ምን ያሳያሉ?'})`

      pushUnique({
        id: `${clueA.id}_link_${round}_${i}`,
        title: `የመገጣጠሚያ ቁልፍ #${pieceNum} (${clueA.title})`,
        evidenceType: 'document',
        stage: clueA.stage,
        whyItMatters: `«${clueA.title}» እና «${clueB.title}» የሚገጣጠሙበትን ቁልፍ የያዝከው አንተ ነህ — ካልተናገርክ ቤተሰቡ የተሳሳተ መደምደሚያ ላይ ሊደርስ ይችላል።`,
        content: text,
        connectionHint: `«${clueA.title}» እና «${clueB.title}» አንድ ላይ እንዲገጣጠሙ ያግዛል።`,
      })
    }
    round += 1
  }

  return extras
}

/**
 * Deterministic, fair, zero-spectator clue & role distribution supporting any family size (1..50+).
 * - Rotates starting offsets by weekNumber so no member is stuck in the same slot every week.
 * - Small families (< clues): every participant receives 1+ distinct primary clues (round-robin).
 * - Large families (> clues): EVERY SINGLE family member receives a unique, non-duplicate,
 *   essential piece of the mystery (primary clues + verification witness + field dossiers +
 *   interlocking cross-check keys). Zero spectators!
 * - Empty family (0 active members): creates unassigned pool slots ready for late entry.
 */
export function distributeCluesAndRoles(params: {
  clues: MysteryClueTemplate[]
  participants: ParticipantInput[]
  weekNumber: number
  extraContext?: ClueDistributionContext
}): ClueDistributionPlan {
  const sortedParticipants = [...params.participants].sort((a, b) =>
    a.memberId.localeCompare(b.memberId),
  )
  const baseClues = params.clues
  const weekOffset = Math.max(0, params.weekNumber - 1)

  if (sortedParticipants.length === 0) {
    return {
      assignments: baseClues.map((clue) => ({
        clue,
        assignedMemberId: null,
        assignedMemberName: 'Unassigned (Ready for member)',
        assignedRole: 'lead-clue-holder',
        isFallbackClue: false,
      })),
      supportingAssignments: [],
      representativeMemberId: null,
      representativeName: null,
    }
  }

  // Rotate participant order deterministically by weekNumber
  const offset = weekOffset % sortedParticipants.length
  const rotated = [
    ...sortedParticipants.slice(offset),
    ...sortedParticipants.slice(0, offset),
  ]

  // Guarantee EVERY family member receives a unique piece of the mystery
  const extraNeeded = Math.max(0, rotated.length - baseClues.length)
  const extraPieces = buildExtraEssentialPieces({
    baseClues,
    neededCount: extraNeeded,
    extraContext: params.extraContext,
  })
  const fullClueDeck = [...baseClues, ...extraPieces]

  const assignments: ClueDistributionItem[] = fullClueDeck.map((clue, index) => {
    const holder = rotated[index % rotated.length]
    const isPrimary = index < baseClues.length
    const role: SupportRoleId = isPrimary
      ? index === rotated.length - 1
        ? 'final-reasoning-presenter'
        : 'lead-clue-holder'
      : index === rotated.length - 1
        ? 'final-reasoning-presenter'
        : SUPPORT_ROLE_ROTATION[(index - baseClues.length + weekOffset) % (SUPPORT_ROLE_ROTATION.length - 1)]

    return {
      clue,
      assignedMemberId: holder.memberId,
      assignedMemberName: holder.fullName,
      assignedRole: role,
      isFallbackClue: false,
    }
  })

  // Representative defaults to the rotated presenter for fair weekly rotation
  const rep = rotated[rotated.length - 1]

  return {
    assignments,
    supportingAssignments: [],
    representativeMemberId: rep.memberId,
    representativeName: rep.fullName,
  }
}

/**
 * Safely onboards a late-arriving member into an already-active mystery session
 * without disrupting already-assigned or discussed clues.
 */
export function buildLateEntryClueAssignment(params: {
  sessionId: string
  familyId: string
  member: ParticipantInput
  existingAssignments: MysteryClueAssignmentDoc[]
  fallbackClue: MysteryClueTemplate
  weekNumber: number
  nowIso: string
}): MysteryClueAssignmentDoc {
  const alreadyHasClue = params.existingAssignments.some(
    (a) => a.assignedMemberId === params.member.memberId,
  )
  if (alreadyHasClue) {
    throw new Error(`${params.member.fullName} already has an assignment in this session.`)
  }

  // Prefer an unassigned primary clue first if one exists
  const unassignedPrimary = params.existingAssignments.find((a) => !a.assignedMemberId)
  if (unassignedPrimary) {
    return {
      ...unassignedPrimary,
      assignedMemberId: params.member.memberId,
      assignedMemberName: params.member.fullName,
      updatedAt: params.nowIso,
    }
  }

  const roleIdx =
    (params.existingAssignments.length + params.weekNumber) % SUPPORT_ROLE_ROTATION.length
  const assignedRole = SUPPORT_ROLE_ROTATION[roleIdx]

  return {
    id: `clue_late_${params.member.memberId}`.replace(/[^a-zA-Z0-9_-]/g, ''),
    sessionId: params.sessionId,
    familyId: params.familyId,
    clueId: params.fallbackClue.id,
    title: params.fallbackClue.title,
    evidenceType: params.fallbackClue.evidenceType,
    stage: params.fallbackClue.stage,
    whyItMatters: params.fallbackClue.whyItMatters,
    content: params.fallbackClue.content,
    assignedMemberId: params.member.memberId,
    assignedMemberName: params.member.fullName,
    assignedRole,
    isFallbackClue: true,
    isSharedWithFamily: false,
    discussed: false,
    sharedNote: '',
    updatedAt: params.nowIso,
  }
}

/**
 * Reassigns an absent member's clue to another active family member or releases it to the family board.
 */
export function reassignAbsentMemberClue(params: {
  clue: MysteryClueAssignmentDoc
  targetMember: ParticipantInput | null
  releaseToFamilyBoard?: boolean
  nowIso: string
}): MysteryClueAssignmentDoc {
  return {
    ...params.clue,
    assignedMemberId: params.targetMember?.memberId ?? params.clue.assignedMemberId,
    assignedMemberName: params.targetMember?.fullName ?? params.clue.assignedMemberName,
    isSharedWithFamily: params.releaseToFamilyBoard ? true : params.clue.isSharedWithFamily,
    updatedAt: params.nowIso,
  }
}

/**
 * Normalizes team answers across all 4 answer modes so minor capitalization/spacing
 * differences never falsely fail a valid family deduction.
 */
export function normalizeMysteryAnswer(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[“”"'`]/g, '')
    .replace(/\s*->\s*|\s*→\s*|\s*,\s*/g, ' | ')
    .replace(/\s+/g, ' ')
}

export async function hashNormalizedAnswer(salt: string, rawAnswer: string): Promise<string> {
  const normalized = normalizeMysteryAnswer(rawAnswer)
  return sha256StringHex(`${salt}::${normalized}`)
}

export async function buildAcceptedAnswerHashes(
  salt: string,
  mystery: MysteryDefinition,
): Promise<string[]> {
  const rawSet = new Set<string>([
    mystery.answer.correctAnswer,
    ...mystery.answer.acceptedAlternatives,
  ])
  const hashes: string[] = []
  for (const candidate of rawSet) {
    if (!candidate.trim()) continue
    hashes.push(await hashNormalizedAnswer(salt, candidate))
  }
  return Array.from(new Set(hashes))
}

export async function evaluateSubmittedAnswer(params: {
  salt: string
  acceptedHashes: string[]
  submittedAnswer: string
}): Promise<{ normalized: string; hash: string; isCorrect: boolean }> {
  const normalized = normalizeMysteryAnswer(params.submittedAnswer)
  const hash = await sha256StringHex(`${params.salt}::${normalized}`)
  return {
    normalized,
    hash,
    isCorrect: params.acceptedHashes.includes(hash),
  }
}

export function buildFrozenBriefingSnapshot(mystery: MysteryDefinition): FrozenMysteryBriefing {
  return {
    mysteryId: mystery.id,
    contentVersion: mystery.version,
    title: mystery.title,
    subtitle: mystery.subtitle,
    category: mystery.category,
    difficulty: mystery.difficulty,
    estimatedMinutes: mystery.estimatedMinutes,
    briefing: mystery.briefing,
    setting: mystery.setting,
    centralQuestion: mystery.centralQuestion,
    investigationLeads: mystery.investigationLeads.map((lead) => ({ ...lead })),
    stageNotes: [...mystery.stageNotes] as [string, string, string, string],
    hints: mystery.hints.map((h) => ({ ...h })) as [
      MysteryDefinition['hints'][0],
      MysteryDefinition['hints'][1],
      MysteryDefinition['hints'][2],
    ],
    answerPrompt: mystery.answer.prompt,
    answerMode: mystery.answer.mode,
    answerOptions: mystery.answer.options ? [...mystery.answer.options] : [],
    orderingItems: mystery.answer.orderingItems ? [...mystery.answer.orderingItems] : [],
    structuredFields: mystery.answer.structuredFields
      ? mystery.answer.structuredFields.map((f) => ({
          key: f.key,
          label: f.label,
          options: [...f.options],
        }))
      : [],
    explanationPlaceholder:
      mystery.answer.explanationPlaceholder ??
      'ቤተሰባችሁ ፍንጮቹን እንዴት እንዳገናኛቸው በአጭሩ ጻፉ (አማራጭ)።',
    fallbackClue: { ...mystery.fallbackClue },
  }
}

const SCRIPTURE_REF_REGEX =
  /^(?:[1-3]\s+)?(?:[A-Z][a-zA-Z]+(?:\s+[A-Z][a-zA-Z]+)*|[\u1200-\u137F]+(?:\s+[\u1200-\u137F]+)*)\s+\d+(?::\d+(?:-\d+)?)?(?:,\s*\d+(?:-\d+)?)*$/

/**
 * Validates a mystery before approval/publication:
 * checks duplicate IDs, clue completeness, answer consistency, explanation quality,
 * Scripture reference formatting, clue-connection mapping, and optional family repeat check.
 */
export function validateMysteryDefinition(
  mystery: MysteryDefinition,
  context?: {
    existingMysteries?: MysteryDefinition[]
    assignedMysteryIdsForFamilyInSeason?: Set<string>
  },
): MysteryValidationResult {
  const issues: MysteryValidationIssue[] = []

  if (!mystery.id || !/^[a-zA-Z0-9_-]{3,80}$/.test(mystery.id)) {
    issues.push({
      severity: 'error',
      field: 'id',
      message: 'Mystery ID must be 3–80 letters, numbers, dashes, or underscores.',
    })
  }

  if (context?.existingMysteries) {
    const dupId = context.existingMysteries.some(
      (other) => other !== mystery && other.id === mystery.id,
    )
    if (dupId) {
      issues.push({
        severity: 'error',
        field: 'id',
        message: `Duplicate mystery ID "${mystery.id}" detected in catalog.`,
      })
    }
    const dupTitle = context.existingMysteries.some(
      (other) =>
        other !== mystery &&
        other.id !== mystery.id &&
        other.title.trim().toLowerCase() === mystery.title.trim().toLowerCase(),
    )
    if (dupTitle) {
      issues.push({
        severity: 'error',
        field: 'title',
        message: `Duplicate mystery title "${mystery.title}" detected in catalog.`,
      })
    }
  }

  if (mystery.title.trim().length < 4) {
    issues.push({ severity: 'error', field: 'title', message: 'Title must be at least 4 characters.' })
  }
  if (mystery.briefing.trim().length < 40) {
    issues.push({
      severity: 'error',
      field: 'briefing',
      message: 'Briefing narrative must be at least 40 characters so the mystery has clear context.',
    })
  }
  if (mystery.centralQuestion.trim().length < 10) {
    issues.push({
      severity: 'error',
      field: 'centralQuestion',
      message: 'Central mystery question is missing or too short.',
    })
  }
  if (mystery.clues.length < 3) {
    issues.push({
      severity: 'error',
      field: 'clues',
      message: 'Every cooperative mystery requires at least 3 distinct private clues.',
    })
  }

  const clueIds = new Set<string>()
  const clueContents = new Set<string>()
  for (const clue of mystery.clues) {
    if (!clue.id.trim() || clueIds.has(clue.id)) {
      issues.push({
        severity: 'error',
        field: 'clues',
        message: `Clue ID "${clue.id}" is missing or duplicated.`,
      })
    }
    clueIds.add(clue.id)

    const normContent = clue.content.trim().toLowerCase()
    if (normContent.length < 20) {
      issues.push({
        severity: 'error',
        field: 'clues',
        message: `Clue "${clue.title}" has content that is too short.`,
      })
    }
    if (clueContents.has(normContent)) {
      issues.push({
        severity: 'error',
        field: 'clues',
        message: `Clue "${clue.title}" duplicates another clue's text.`,
      })
    }
    clueContents.add(normContent)
  }

  if (!mystery.fallbackClue?.content || mystery.fallbackClue.content.trim().length < 20) {
    issues.push({
      severity: 'error',
      field: 'fallbackClue',
      message: 'A valid fallback clue is required for late arrivals and absent-member recovery.',
    })
  }

  if (!mystery.answer.correctAnswer.trim()) {
    issues.push({
      severity: 'error',
      field: 'answer.correctAnswer',
      message: 'Defined canonical answer is required.',
    })
  }

  if (mystery.answer.mode === 'multiple-choice') {
    const opts = mystery.answer.options ?? []
    if (opts.length < 3) {
      issues.push({
        severity: 'error',
        field: 'answer.options',
        message: 'Multiple-choice mysteries must have at least 3 options.',
      })
    } else if (
      !opts.some(
        (opt) => normalizeMysteryAnswer(opt) === normalizeMysteryAnswer(mystery.answer.correctAnswer),
      )
    ) {
      issues.push({
        severity: 'error',
        field: 'answer.correctAnswer',
        message: 'Correct answer must match one of the multiple-choice options.',
      })
    }
  }

  if (mystery.answer.mode === 'ordering') {
    const items = mystery.answer.orderingItems ?? []
    if (items.length < 3) {
      issues.push({
        severity: 'error',
        field: 'answer.orderingItems',
        message: 'Ordering mysteries must provide at least 3 items to sequence.',
      })
    }
  }

  if (mystery.answer.mode === 'structured-selection') {
    const fields = mystery.answer.structuredFields ?? []
    if (fields.length < 2) {
      issues.push({
        severity: 'error',
        field: 'answer.structuredFields',
        message: 'Structured selection mysteries must define at least 2 deduction fields.',
      })
    }
  }

  if (mystery.solution.fullReasoning.trim().length < 40) {
    issues.push({
      severity: 'error',
      field: 'solution.fullReasoning',
      message: 'Solution reasoning must explain how the mystery is logically solved.',
    })
  }

  if (mystery.solution.clueConnections.length < 2) {
    issues.push({
      severity: 'error',
      field: 'solution.clueConnections',
      message: 'Solution must explain how at least 2 clues connect together.',
    })
  } else {
    for (const conn of mystery.solution.clueConnections) {
      if (!clueIds.has(conn.clueId)) {
        issues.push({
          severity: 'error',
          field: 'solution.clueConnections',
          message: `Solution references unknown clueId "${conn.clueId}".`,
        })
      }
    }
  }

  for (const ref of mystery.solution.scriptureReferences) {
    if (!SCRIPTURE_REF_REGEX.test(ref.reference.trim())) {
      issues.push({
        severity: 'error',
        field: 'solution.scriptureReferences',
        message: `Scripture reference "${ref.reference}" does not match standard citation format.`,
      })
    }
  }

  if (mystery.solution.discussionPrompts.length < 1) {
    issues.push({
      severity: 'error',
      field: 'solution.discussionPrompts',
      message: 'Provide at least one discussion prompt for post-mystery fellowship.',
    })
  }

  if (mystery.hints.length !== 3) {
    issues.push({
      severity: 'error',
      field: 'hints',
      message: 'Every mystery must provide 3 progressive hint levels.',
    })
  }

  if (context?.assignedMysteryIdsForFamilyInSeason?.has(mystery.id)) {
    issues.push({
      severity: 'error',
      field: 'allocation',
      message: 'This mystery has already been assigned to this family in the selected season.',
    })
  }

  return {
    valid: issues.every((i) => i.severity !== 'error'),
    issues,
  }
}

/**
 * Controlled No-Repeat Allocation Engine.
 * Tracks every mystery assigned or completed for (familyId, seasonId) across both
 * active/scheduled sessions and historical completion records.
 */
export function getUsedMysteryIdsForFamilySeason(params: {
  familyId: string
  seasonId: string
  sessions: Pick<MysterySessionDoc, 'familyId' | 'seasonId' | 'mysteryId'>[]
  history: Pick<MysteryHistoryDoc, 'familyId' | 'seasonId' | 'mysteryId'>[]
}): Set<string> {
  const used = new Set<string>()
  for (const s of params.sessions) {
    if (s.familyId === params.familyId && s.seasonId === params.seasonId) {
      used.add(s.mysteryId)
    }
  }
  for (const h of params.history) {
    if (h.familyId === params.familyId && h.seasonId === params.seasonId) {
      used.add(h.mysteryId)
    }
  }
  return used
}

export function selectNextUnusedMysteryForFamily(params: {
  familyId: string
  seasonId: string
  seasonNumber: number
  catalog: MysteryDefinition[]
  sessions: Pick<MysterySessionDoc, 'familyId' | 'seasonId' | 'mysteryId'>[]
  history: Pick<MysteryHistoryDoc, 'familyId' | 'seasonId' | 'mysteryId'>[]
}): MysteryDefinition | null {
  const used = getUsedMysteryIdsForFamilySeason({
    familyId: params.familyId,
    seasonId: params.seasonId,
    sessions: params.sessions,
    history: params.history,
  })

  const eligible = params.catalog
    .filter(
      (m) =>
        m.seasonNumber === params.seasonNumber &&
        (m.status === 'approved' || m.status === 'published') &&
        !used.has(m.id),
    )
    .sort((a, b) => a.weekSuggestion - b.weekSuggestion)

  return eligible[0] ?? null
}

export function canAssignMysteryToFamily(params: {
  mysteryId: string
  familyId: string
  seasonId: string
  sessions: Pick<MysterySessionDoc, 'familyId' | 'seasonId' | 'mysteryId' | 'weekNumber'>[]
  history: Pick<MysteryHistoryDoc, 'familyId' | 'seasonId' | 'mysteryId' | 'weekNumber'>[]
  weekNumber: number
}): { allowed: boolean; reason: string } {
  const used = getUsedMysteryIdsForFamilySeason({
    familyId: params.familyId,
    seasonId: params.seasonId,
    sessions: params.sessions,
    history: params.history,
  })
  if (used.has(params.mysteryId)) {
    return {
      allowed: false,
      reason: 'This mystery was already assigned to this family in the current season.',
    }
  }
  const duplicateWeek =
    params.sessions.some(
      (s) =>
        s.familyId === params.familyId &&
        s.seasonId === params.seasonId &&
        s.weekNumber === params.weekNumber,
    ) ||
    params.history.some(
      (h) =>
        h.familyId === params.familyId &&
        h.seasonId === params.seasonId &&
        h.weekNumber === params.weekNumber,
    )
  if (duplicateWeek) {
    return {
      allowed: false,
      reason: `Week ${params.weekNumber} is already scheduled or completed for this family.`,
    }
  }
  return { allowed: true, reason: '' }
}

/**
 * Valid stage progression guard: stages advance sequentially 1 -> 2 -> 3 -> 4.
 */
export function getNextStage(current: InvestigationStage): InvestigationStage {
  if (current === 1) return 2
  if (current === 2) return 3
  return 4
}

/**
 * Pure RBAC permission evaluator mirroring firestore.rules for Mystery Quest.
 */
export type MysteryPermissionAction =
  | { type: 'read-library' }
  | { type: 'publish-mystery' }
  | { type: 'read-session'; familyId: string }
  | { type: 'read-private-clue'; familyId: string; assignedMemberId: string | null; isSharedWithFamily: boolean }
  | { type: 'share-own-clue'; familyId: string; assignedMemberId: string | null; sessionStatus: MysterySessionDoc['status'] }
  | { type: 'submit-official-answer'; familyId: string; representativeMemberId: string | null; sessionStatus: MysterySessionDoc['status'] }
  | { type: 'read-solution'; familyId: string; sessionStatus: MysterySessionDoc['status'] }
  | { type: 'edit-completed-history' }
  | { type: 'write-point-transaction-from-game' }

export function evaluateMysteryPermission(
  actor: MysteryRoleContext,
  action: MysteryPermissionAction,
): boolean {
  if (!actor.authenticated || !actor.emailVerified) return false
  if (actor.status !== 'active') return false

  const canAccessFamily = (familyId: string) =>
    actor.isLeader ||
    (Boolean(familyId) &&
      (actor.memberFamilyId === familyId || actor.parentFamilyIds.includes(familyId)))

  switch (action.type) {
    case 'read-library':
    case 'publish-mystery':
      return actor.isLeader

    case 'read-session':
      return canAccessFamily(action.familyId)

    case 'read-private-clue':
      if (actor.isLeader) return true
      if (!canAccessFamily(action.familyId)) return false
      if (action.isSharedWithFamily) return true
      return Boolean(actor.memberId && action.assignedMemberId === actor.memberId)

    case 'share-own-clue':
      if (action.sessionStatus !== 'active') return false
      if (actor.isLeader) return true
      if (!canAccessFamily(action.familyId)) return false
      return Boolean(actor.memberId && action.assignedMemberId === actor.memberId)

    case 'submit-official-answer':
      if (action.sessionStatus !== 'active') return false
      if (actor.isLeader) return true
      if (!canAccessFamily(action.familyId)) return false
      if (actor.parentFamilyIds.includes(action.familyId)) return true
      if (!action.representativeMemberId) return true
      return Boolean(actor.memberId && action.representativeMemberId === actor.memberId)

    case 'read-solution':
      if (actor.isLeader) return true
      if (!canAccessFamily(action.familyId)) return false
      return (
        action.sessionStatus === 'submitted' ||
        action.sessionStatus === 'revealed' ||
        action.sessionStatus === 'completed'
      )

    case 'edit-completed-history':
    case 'write-point-transaction-from-game':
      return false
  }
}

/**
 * Deterministic 2-digit Secret Table Code (11..98) unique per member & weekly session.
 * Each member sees ONLY their own 2-digit code on their phone so unlocking the answer
 * box without a parent requires sitting face-to-face with teammates and exchanging codes.
 */
export function computeMemberHandshakeCode(sessionId: string, memberId: string): string {
  const input = `${sessionId.trim()}::${memberId.trim()}::table-meetup-v1`
  let hash = 2166136261
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  const normalized = (hash >>> 0) % 88 // 0..87
  return String(11 + normalized)
}

/**
 * Verifies that members sitting together in person entered valid 2-digit Table Codes
 * belonging to distinct family members, including at least one teammate other than the viewer.
 */
export function verifyTableHandshakeCodes(params: {
  sessionId: string
  participantMemberIds: string[]
  enteredCodes: string[]
  viewerMemberId?: string | null
}): { valid: boolean; matchedMemberIds: string[]; reason?: string } {
  const uniqueParticipants = Array.from(
    new Set(params.participantMemberIds.map((id) => id.trim()).filter(Boolean)),
  )
  const cleanedInputs = params.enteredCodes
    .map((c) => c.replace(/\D/g, '').slice(0, 2))
    .filter((c) => c.length === 2)

  if (cleanedInputs.length < 2 && uniqueParticipants.length >= 2) {
    return {
      valid: false,
      matchedMemberIds: [],
      reason: 'እባክህ የ2 የቤተሰብ አባላትን ባለ 2-አኃዝ «የጠረጴዛ ኮድ» አስገባ።',
    }
  }

  // Map each valid 2-digit code to all participants with that code (handle rare hash collisions gracefully)
  const participantsByCode = new Map<string, string[]>()
  for (const memberId of uniqueParticipants) {
    const code = computeMemberHandshakeCode(params.sessionId, memberId)
    const list = participantsByCode.get(code) ?? []
    list.push(memberId)
    participantsByCode.set(code, list)
  }

  const matched = new Set<string>()
  let matchedTeammate = false
  const viewerId = params.viewerMemberId?.trim() || null

  for (const code of cleanedInputs) {
    const owners = participantsByCode.get(code)
    if (!owners || owners.length === 0) continue
    // Prefer matching a teammate first if two members ever collide on the same 2-digit code
    const teammateOwner = owners.find((id) => id !== viewerId && !matched.has(id))
    const anyOwner = owners.find((id) => !matched.has(id))
    const chosen = teammateOwner ?? anyOwner
    if (chosen) {
      matched.add(chosen)
      if (!viewerId || chosen !== viewerId) {
        matchedTeammate = true
      }
    }
  }

  const requiredDistinct = uniqueParticipants.length >= 2 ? 2 : 1
  if (matched.size < requiredDistinct) {
    return {
      valid: false,
      matchedMemberIds: Array.from(matched),
      reason:
        'ኮዶቹ አልተዛመዱም ወይም ተመሳሳይ ኮድ ደግመሃል — ከቤተሰብ ጓደኛህ ስልክ ላይ ያለውን ባለ 2-አኃዝ ኮድ ጠይቀህ አስገባ።',
    }
  }

  const hasTeammates = viewerId
    ? uniqueParticipants.some((id) => id !== viewerId)
    : uniqueParticipants.length >= 2
  if (hasTeammates && !matchedTeammate) {
    return {
      valid: false,
      matchedMemberIds: Array.from(matched),
      reason: 'የአንተን ኮድ ብቻ አይበቃም — ቢያንስ የ1 የቤተሰብ ጓደኛህን ኮድ በአካል ተቀብለህ አስገባ።',
    }
  }

  return { valid: true, matchedMemberIds: Array.from(matched) }
}

/**
 * Returns true when a clue was rescued by a leader/parent for an absent member so
 * the family table can still read its evidence without being blocked.
 */
export function isRescuedClue(clue: {
  isFallbackClue?: boolean
  sharedNote?: string
}): boolean {
  if (clue.isFallbackClue) return true
  const note = (clue.sharedNote ?? '').trim()
  return note.startsWith('[RESCUED]') || note.toLowerCase().includes('released by leader')
}

