import { SEASON_1_MYSTERIES } from './catalog'
import {
  buildAcceptedAnswerHashes,
  buildFrozenBriefingSnapshot,
  distributeCluesAndRoles,
  evaluateSubmittedAnswer,
} from './engine'
import type {
  InvestigationStage,
  MysteryCampusCheerDoc,
  MysteryCampusCheerKind,
  MysteryCampusFamilyCardDoc,
  MysteryClueAssignmentDoc,
  MysteryContributionDoc,
  MysteryContributionKind,
  MysteryHistoryDoc,
  MysteryOfficialSubmissionDoc,
  MysterySessionDoc,
  MysterySolutionDoc,
} from './types'

export type LocalInstantBundle = {
  session: MysterySessionDoc
  clues: MysteryClueAssignmentDoc[]
  contributions: MysteryContributionDoc[]
  submission: MysteryOfficialSubmissionDoc | null
  solution: MysterySolutionDoc
  history: MysteryHistoryDoc[]
  campusBoard: MysteryCampusFamilyCardDoc[]
  campusCheers: MysteryCampusCheerDoc[]
}

export const DEFAULT_ACTIVE_WEEK_NUMBER = 2

const STORAGE_PREFIX = 'mq_instant_am_v6_'

function storageKey(familyId: string): string {
  return `${STORAGE_PREFIX}${familyId}`
}

export async function loadOrCreateInstantLocalBundle(params: {
  familyId: string
  familyName: string
  viewerMemberId: string
  viewerMemberCode: string
  viewerName: string
  familyMembers: Array<{ memberId: string; fullName: string }>
  weekNumber?: number
}): Promise<LocalInstantBundle> {
  try {
    const raw = localStorage.getItem(storageKey(params.familyId))
    if (raw) {
      const parsed = JSON.parse(raw) as LocalInstantBundle
      if (parsed?.session?.id && Array.isArray(parsed.clues)) {
        return parsed
      }
    }
  } catch {
    // Ignore storage access errors and construct fresh bundle
  }

  const weekNum = params.weekNumber ?? DEFAULT_ACTIVE_WEEK_NUMBER
  const mystery =
    SEASON_1_MYSTERIES.find((m) => m.weekSuggestion === weekNum) ?? SEASON_1_MYSTERIES[0]
  const nowIso = new Date().toISOString()
  const todayIso = nowIso.slice(0, 10)
  const sessionId = `local_mq_s1_w${weekNum}_${params.familyId.replace(/[^a-zA-Z0-9_-]/g, '')}`
  const answerSalt = `salt_${sessionId}`
  const acceptedAnswerHashes = await buildAcceptedAnswerHashes(answerSalt, mystery)
  const briefingSnapshot = buildFrozenBriefingSnapshot(mystery)

  const participants =
    params.familyMembers.length > 0
      ? params.familyMembers
      : [{ memberId: params.viewerMemberId, fullName: params.viewerName }]

  const plan = distributeCluesAndRoles({
    clues: mystery.clues,
    participants,
    weekNumber: weekNum,
    extraContext: {
      fallbackClue: mystery.fallbackClue,
      investigationLeads: mystery.investigationLeads,
      stageNotes: mystery.stageNotes,
      setting: mystery.setting,
      centralQuestion: mystery.centralQuestion,
    },
  })

  // Ensure the current viewer always has at least one personal clue in instant play
  const viewerHasClue = plan.assignments.some((a) => a.assignedMemberId === params.viewerMemberId)
  if (!viewerHasClue && plan.assignments.length > 0) {
    plan.assignments[0] = {
      ...plan.assignments[0],
      assignedMemberId: params.viewerMemberId,
      assignedMemberName: params.viewerName,
    }
  }

  const clues: MysteryClueAssignmentDoc[] = plan.assignments.map((item, idx) => ({
    id:
      item.assignedMemberId === params.viewerMemberId
        ? `mc_${params.viewerMemberCode}_${idx}`
        : `clue_${idx + 1}`,
    sessionId,
    familyId: params.familyId,
    clueId: item.clue.id,
    title: item.clue.title,
    evidenceType: item.clue.evidenceType,
    stage: item.clue.stage,
    whyItMatters: item.clue.whyItMatters,
    content: item.clue.content,
    assignedMemberId: item.assignedMemberId,
    assignedMemberCode:
      item.assignedMemberId === params.viewerMemberId ? params.viewerMemberCode : null,
    assignedMemberName: item.assignedMemberName,
    assignedRole: item.assignedRole,
    isFallbackClue: item.isFallbackClue,
    isSharedWithFamily: false,
    discussed: false,
    sharedNote: '',
    updatedAt: nowIso,
  }))

  const session: MysterySessionDoc = {
    id: sessionId,
    seasonId: 'season-1',
    seasonNumber: 1,
    weekNumber: weekNum,
    mysteryId: mystery.id,
    contentVersion: mystery.version,
    familyId: params.familyId,
    familyName: params.familyName,
    meetingDate: todayIso,
    status: 'active',
    currentStage: 1,
    unlockedHintLevel: 0,
    representativeMemberId: params.viewerMemberId,
    representativeName: params.viewerName,
    participantMemberIds: participants.map((p) => p.memberId),
    totalCluesCount: clues.length,
    sharedCluesCount: 0,
    answerSalt,
    acceptedAnswerHashes,
    briefingSnapshot,
    submittedAt: null,
    submittedByUid: null,
    submittedByName: null,
    submittedAnswerDisplay: null,
    submittedExplanation: null,
    isCorrect: null,
    revealedAt: null,
    completedAt: null,
    createdAt: nowIso,
    createdBy: 'system',
    updatedAt: nowIso,
  }

  const solution: MysterySolutionDoc = {
    sessionId,
    familyId: params.familyId,
    mysteryId: mystery.id,
    contentVersion: mystery.version,
    solution: mystery.solution,
    createdAt: nowIso,
  }

  const campusBoard: MysteryCampusFamilyCardDoc[] = [
    {
      id: params.familyId,
      familyId: params.familyId,
      familyName: params.familyName,
      activeSessionId: sessionId,
      activeWeekNumber: weekNum,
      activeMysteryTitle: mystery.title,
      activeCategory: mystery.category,
      status: 'active',
      currentStage: 1,
      sharedCluesCount: 0,
      totalCluesCount: clues.length,
      solvedCount: 0,
      lastSolvedTitle: null,
      cheerCount: 1,
      updatedAt: nowIso,
    },
  ]

  const campusCheers: MysteryCampusCheerDoc[] = [
    {
      id: 'cheer_welcome_1',
      fromFamilyId: 'department',
      fromFamilyName: 'ፍቅር ማካፈል ዲፓርትመንት',
      fromMemberId: null,
      fromMemberName: 'የሕብረት ቡድን',
      toFamilyId: 'all',
      toFamilyName: 'ለሁሉም የፍቅር ማካፈል ቤተሰቦች',
      kind: 'prayer',
      message:
        'እንኳን ወደ ምዕራፍ 1 የቤተሰብ ሚስጥር ጨዋታ በደህና መጣችሁ! አብራችሁ ቁጭ በሉ፣ ፍንጫችሁን ተጋሩ፣ በክርስቶስም እርስ በርሳችሁ ተበረታቱ።',
      createdAt: nowIso,
    },
  ]

  const bundle: LocalInstantBundle = {
    session,
    clues,
    contributions: [],
    submission: null,
    solution,
    history: [],
    campusBoard,
    campusCheers,
  }

  saveInstantLocalBundle(params.familyId, bundle)
  return bundle
}

export function saveInstantLocalBundle(familyId: string, bundle: LocalInstantBundle): void {
  try {
    localStorage.setItem(storageKey(familyId), JSON.stringify(bundle))
  } catch {
    // Ignore storage quota errors
  }
}

export async function applyLocalSubmission(
  bundle: LocalInstantBundle,
  params: {
    actorUid: string
    actorMemberId: string
    actorName: string
    rawAnswer: string
    displayAnswer: string
    reasoningNote: string
  },
): Promise<{ next: LocalInstantBundle; isCorrect: boolean }> {
  const evaluation = await evaluateSubmittedAnswer({
    salt: bundle.session.answerSalt,
    acceptedHashes: bundle.session.acceptedAnswerHashes,
    submittedAnswer: params.rawAnswer,
  })
  const nowIso = new Date().toISOString()
  const submission: MysteryOfficialSubmissionDoc = {
    id: 'official',
    sessionId: bundle.session.id,
    familyId: bundle.session.familyId,
    seasonId: bundle.session.seasonId,
    mysteryId: bundle.session.mysteryId,
    contentVersion: bundle.session.contentVersion,
    submittedByUid: params.actorUid,
    submittedByMemberId: params.actorMemberId,
    submittedByName: params.actorName,
    answerNormalized: evaluation.normalized,
    answerDisplay: params.displayAnswer,
    reasoningNote: params.reasoningNote,
    hintsUsed: bundle.session.unlockedHintLevel,
    isCorrect: evaluation.isCorrect,
    submittedAt: nowIso,
  }
  const nextSession: MysterySessionDoc = {
    ...bundle.session,
    status: 'revealed',
    submittedAt: nowIso,
    submittedByUid: params.actorUid,
    submittedByName: params.actorName,
    submittedAnswerDisplay: params.displayAnswer,
    submittedExplanation: params.reasoningNote,
    isCorrect: evaluation.isCorrect,
    revealedAt: nowIso,
    updatedAt: nowIso,
  }
  const nextBoard = bundle.campusBoard.map((card) =>
    card.familyId === bundle.session.familyId
      ? {
          ...card,
          status: 'revealed' as const,
          solvedCount: evaluation.isCorrect ? card.solvedCount + 1 : card.solvedCount,
          lastSolvedTitle: evaluation.isCorrect
            ? bundle.session.briefingSnapshot.title
            : card.lastSolvedTitle,
          updatedAt: nowIso,
        }
      : card,
  )
  const next: LocalInstantBundle = {
    ...bundle,
    session: nextSession,
    submission,
    campusBoard: nextBoard,
  }
  saveInstantLocalBundle(bundle.session.familyId, next)
  return { next, isCorrect: evaluation.isCorrect }
}

export function applyLocalContribution(
  bundle: LocalInstantBundle,
  params: {
    authorUid: string
    authorMemberId: string
    authorName: string
    kind: MysteryContributionKind
    targetRef: string | null
    text: string
    isVoluntary: boolean
  },
): LocalInstantBundle {
  const nowIso = new Date().toISOString()
  const next: LocalInstantBundle = {
    ...bundle,
    contributions: [
      ...bundle.contributions,
      {
        id: `local_c_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        sessionId: bundle.session.id,
        familyId: bundle.session.familyId,
        authorUid: params.authorUid,
        authorMemberId: params.authorMemberId,
        authorName: params.authorName,
        kind: params.kind,
        targetRef: params.targetRef,
        text: params.text.trim().slice(0, 500),
        isVoluntary: params.isVoluntary,
        createdAt: nowIso,
      },
    ],
  }
  saveInstantLocalBundle(bundle.session.familyId, next)
  return next
}

export function applyLocalCampusCheer(
  bundle: LocalInstantBundle,
  params: {
    fromFamilyId: string
    fromFamilyName: string
    fromMemberId: string | null
    fromMemberName: string
    toFamilyId: string
    toFamilyName: string
    kind: MysteryCampusCheerKind
    message: string
  },
): LocalInstantBundle {
  const nowIso = new Date().toISOString()
  const next: LocalInstantBundle = {
    ...bundle,
    campusBoard: bundle.campusBoard.map((card) =>
      card.familyId === params.toFamilyId
        ? { ...card, cheerCount: card.cheerCount + 1, updatedAt: nowIso }
        : card,
    ),
    campusCheers: [
      {
        id: `local_cheer_${Date.now()}`,
        fromFamilyId: params.fromFamilyId,
        fromFamilyName: params.fromFamilyName,
        fromMemberId: params.fromMemberId,
        fromMemberName: params.fromMemberName,
        toFamilyId: params.toFamilyId,
        toFamilyName: params.toFamilyName,
        kind: params.kind,
        message: params.message.trim().slice(0, 240),
        createdAt: nowIso,
      },
      ...bundle.campusCheers,
    ],
  }
  saveInstantLocalBundle(bundle.session.familyId, next)
  return next
}

export function applyLocalStageOrHint(
  bundle: LocalInstantBundle,
  patch: { currentStage?: InvestigationStage; unlockedHintLevel?: 0 | 1 | 2 | 3 },
): LocalInstantBundle {
  const nowIso = new Date().toISOString()
  const next: LocalInstantBundle = {
    ...bundle,
    session: {
      ...bundle.session,
      ...patch,
      updatedAt: nowIso,
    },
    campusBoard: bundle.campusBoard.map((c) =>
      c.familyId === bundle.session.familyId
        ? { ...c, currentStage: patch.currentStage ?? c.currentStage, updatedAt: nowIso }
        : c,
    ),
  }
  saveInstantLocalBundle(bundle.session.familyId, next)
  return next
}
