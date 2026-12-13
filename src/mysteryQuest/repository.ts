import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  Timestamp,
  where,
  writeBatch,
  type DocumentData,
} from 'firebase/firestore'
import { db } from '../firebase/config'
import type { ActorInfo } from '../firebase/repository'
import type { FamilyDoc } from '../firebase/types'
import { DEFAULT_SEASON_1_SEED, SEASON_1_MYSTERIES } from './catalog'
import {
  buildAcceptedAnswerHashes,
  buildFrozenBriefingSnapshot,
  buildLateEntryClueAssignment,
  canAssignMysteryToFamily,
  distributeCluesAndRoles,
  evaluateSubmittedAnswer,
  reassignAbsentMemberClue,
  validateMysteryDefinition,
} from './engine'
import type {
  InvestigationStage,
  MysteryClueAssignmentDoc,
  MysteryContentStatus,
  MysteryContributionDoc,
  MysteryContributionKind,
  MysteryDefinition,
  MysteryHistoryDoc,
  MysteryOfficialSubmissionDoc,
  MysterySeasonDoc,
  MysterySessionDoc,
  MysterySolutionDoc,
} from './types'

function tsToIso(val: unknown): string {
  if (!val) return ''
  if (val instanceof Timestamp) return val.toDate().toISOString()
  if (typeof val === 'string') return val
  if (typeof val === 'object' && val !== null && 'toDate' in val) {
    const fn = (val as { toDate?: () => Date }).toDate
    if (typeof fn === 'function') return fn().toISOString()
  }
  return ''
}

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8)
  return `${prefix}_${Date.now().toString(36)}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '')
}

function mapSeasonDoc(id: string, d: DocumentData): MysterySeasonDoc {
  return {
    id,
    seasonNumber: Number(d.seasonNumber ?? 1),
    name: String(d.name ?? ''),
    description: String(d.description ?? ''),
    status: (d.status as MysterySeasonDoc['status']) ?? 'active',
    totalWeeks: Number(d.totalWeeks ?? 52),
    startDate: String(d.startDate ?? ''),
    createdAt: tsToIso(d.createdAt),
    createdBy: String(d.createdBy ?? ''),
  }
}

function mapMysteryDoc(id: string, d: DocumentData): MysteryDefinition {
  return {
    ...(d as MysteryDefinition),
    id,
    updatedAt: tsToIso(d.updatedAt),
  }
}

function mapSessionDoc(id: string, d: DocumentData): MysterySessionDoc {
  return {
    ...(d as MysterySessionDoc),
    id,
    submittedAt: d.submittedAt ? tsToIso(d.submittedAt) : null,
    revealedAt: d.revealedAt ? tsToIso(d.revealedAt) : null,
    completedAt: d.completedAt ? tsToIso(d.completedAt) : null,
    createdAt: tsToIso(d.createdAt),
    updatedAt: tsToIso(d.updatedAt),
  }
}

function mapClueDoc(id: string, d: DocumentData): MysteryClueAssignmentDoc {
  return {
    ...(d as MysteryClueAssignmentDoc),
    id,
    updatedAt: tsToIso(d.updatedAt),
  }
}

function mapContributionDoc(id: string, d: DocumentData): MysteryContributionDoc {
  return {
    ...(d as MysteryContributionDoc),
    id,
    createdAt: tsToIso(d.createdAt),
  }
}

function mapSubmissionDoc(d: DocumentData): MysteryOfficialSubmissionDoc {
  return {
    ...(d as MysteryOfficialSubmissionDoc),
    id: 'official',
    submittedAt: tsToIso(d.submittedAt),
  }
}

function mapSolutionDoc(id: string, d: DocumentData): MysterySolutionDoc {
  return {
    ...(d as MysterySolutionDoc),
    sessionId: id,
    createdAt: tsToIso(d.createdAt),
  }
}

function mapHistoryDoc(id: string, d: DocumentData): MysteryHistoryDoc {
  return {
    ...(d as MysteryHistoryDoc),
    id,
    completedAt: tsToIso(d.completedAt),
  }
}

export type LeaderMysteryWorkspaceData = {
  seasons: MysterySeasonDoc[]
  library: MysteryDefinition[]
  sessions: MysterySessionDoc[]
  cluesBySessionId: Record<string, MysteryClueAssignmentDoc[]>
  history: MysteryHistoryDoc[]
}

/**
 * Leader real-time subscription to Mystery Quest seasons, catalog, sessions, clues, and history.
 */
export function subscribeLeaderMysteryWorkspace(
  onData: (data: LeaderMysteryWorkspaceData) => void,
  onError: (err: unknown) => void,
): () => void {
  const state: LeaderMysteryWorkspaceData = {
    seasons: [],
    library: [],
    sessions: [],
    cluesBySessionId: {},
    history: [],
  }

  const clueUnsubs = new Map<string, () => void>()
  const emit = () =>
    onData({
      seasons: [...state.seasons],
      library: [...state.library],
      sessions: [...state.sessions],
      cluesBySessionId: { ...state.cluesBySessionId },
      history: [...state.history],
    })

  const unsubSeasons = onSnapshot(
    collection(db, 'mysterySeasons'),
    (snap) => {
      state.seasons = snap.docs
        .map((docSnap) => mapSeasonDoc(docSnap.id, docSnap.data()))
        .sort((a, b) => a.seasonNumber - b.seasonNumber)
      emit()
    },
    onError,
  )

  const unsubLibrary = onSnapshot(
    collection(db, 'mysteryLibrary'),
    (snap) => {
      state.library = snap.docs
        .map((docSnap) => mapMysteryDoc(docSnap.id, docSnap.data()))
        .sort((a, b) => a.seasonNumber - b.seasonNumber || a.weekSuggestion - b.weekSuggestion)
      emit()
    },
    onError,
  )

  const unsubSessions = onSnapshot(
    collection(db, 'mysterySessions'),
    (snap) => {
      state.sessions = snap.docs
        .map((docSnap) => mapSessionDoc(docSnap.id, docSnap.data()))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))

      const activeIds = new Set(state.sessions.map((s) => s.id))
      for (const [sid, unsub] of clueUnsubs.entries()) {
        if (!activeIds.has(sid)) {
          unsub()
          clueUnsubs.delete(sid)
          delete state.cluesBySessionId[sid]
        }
      }
      for (const session of state.sessions) {
        if (!clueUnsubs.has(session.id)) {
          const u = onSnapshot(
            collection(db, 'mysterySessions', session.id, 'clues'),
            (clueSnap) => {
              state.cluesBySessionId[session.id] = clueSnap.docs
                .map((d) => mapClueDoc(d.id, d.data()))
                .sort((a, b) => a.stage - b.stage || a.title.localeCompare(b.title))
              emit()
            },
            () => {},
          )
          clueUnsubs.set(session.id, u)
        }
      }
      emit()
    },
    onError,
  )

  const unsubHistory = onSnapshot(
    collection(db, 'mysteryHistory'),
    (snap) => {
      state.history = snap.docs
        .map((docSnap) => mapHistoryDoc(docSnap.id, docSnap.data()))
        .sort((a, b) => b.completedAt.localeCompare(a.completedAt))
      emit()
    },
    onError,
  )

  return () => {
    unsubSeasons()
    unsubLibrary()
    unsubSessions()
    unsubHistory()
    for (const u of clueUnsubs.values()) u()
    clueUnsubs.clear()
  }
}

export type MemberMysteryPortalData = {
  activeSession: MysterySessionDoc | null
  clues: MysteryClueAssignmentDoc[]
  contributions: MysteryContributionDoc[]
  submission: MysteryOfficialSubmissionDoc | null
  solution: MysterySolutionDoc | null
  history: MysteryHistoryDoc[]
}

/**
 * Strictly family-scoped & private-clue-safe subscription for verified members & family parents.
 */
export function subscribeMemberMysteryPortal(
  params: {
    familyId: string
    memberId: string | null
  },
  onData: (data: MemberMysteryPortalData) => void,
  onError: (err: unknown) => void,
): () => void {
  const state: MemberMysteryPortalData = {
    activeSession: null,
    clues: [],
    contributions: [],
    submission: null,
    solution: null,
    history: [],
  }

  let sharedClueMap = new Map<string, MysteryClueAssignmentDoc>()
  let privateClueMap = new Map<string, MysteryClueAssignmentDoc>()

  let sessionChildUnsubs: Array<() => void> = []
  let solutionUnsub: (() => void) | null = null
  let watchedSessionId: string | null = null
  let watchedRevealedSessionId: string | null = null

  const emit = () => {
    const merged = new Map<string, MysteryClueAssignmentDoc>()
    for (const [k, v] of sharedClueMap.entries()) merged.set(k, v)
    for (const [k, v] of privateClueMap.entries()) merged.set(k, v)
    state.clues = Array.from(merged.values()).sort(
      (a, b) => a.stage - b.stage || a.title.localeCompare(b.title),
    )
    onData({
      activeSession: state.activeSession,
      clues: [...state.clues],
      contributions: [...state.contributions],
      submission: state.submission,
      solution: state.solution,
      history: [...state.history],
    })
  }

  const clearSessionChildren = () => {
    for (const u of sessionChildUnsubs) u()
    sessionChildUnsubs = []
    sharedClueMap = new Map()
    privateClueMap = new Map()
    state.contributions = []
    state.submission = null
    watchedSessionId = null
  }

  const clearSolutionSub = () => {
    if (solutionUnsub) {
      solutionUnsub()
      solutionUnsub = null
    }
    state.solution = null
    watchedRevealedSessionId = null
  }

  const unsubSessions = onSnapshot(
    query(collection(db, 'mysterySessions'), where('familyId', '==', params.familyId)),
    (snap) => {
      const sessions = snap.docs
        .map((d) => mapSessionDoc(d.id, d.data()))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))

      const prioritized =
        sessions.find((s) => s.status === 'active') ??
        sessions.find((s) => s.status === 'revealed' || s.status === 'submitted') ??
        sessions.find((s) => s.status === 'paused' || s.status === 'scheduled') ??
        sessions[0] ??
        null

      state.activeSession = prioritized

      if (!prioritized) {
        clearSessionChildren()
        clearSolutionSub()
        emit()
        return
      }

      if (watchedSessionId !== prioritized.id) {
        clearSessionChildren()
        watchedSessionId = prioritized.id

        // Query A: Clues already shared to family board
        const unsubShared = onSnapshot(
          query(
            collection(db, 'mysterySessions', prioritized.id, 'clues'),
            where('familyId', '==', params.familyId),
            where('isSharedWithFamily', '==', true),
          ),
          (clueSnap) => {
            sharedClueMap = new Map(clueSnap.docs.map((d) => [d.id, mapClueDoc(d.id, d.data())]))
            emit()
          },
          () => {},
        )
        sessionChildUnsubs.push(unsubShared)

        // Query B: Member's own private clue(s)
        if (params.memberId) {
          const unsubMine = onSnapshot(
            query(
              collection(db, 'mysterySessions', prioritized.id, 'clues'),
              where('familyId', '==', params.familyId),
              where('assignedMemberId', '==', params.memberId),
            ),
            (clueSnap) => {
              privateClueMap = new Map(clueSnap.docs.map((d) => [d.id, mapClueDoc(d.id, d.data())]))
              emit()
            },
            () => {},
          )
          sessionChildUnsubs.push(unsubMine)
        }

        // Contributions
        const unsubContrib = onSnapshot(
          query(
            collection(db, 'mysterySessions', prioritized.id, 'contributions'),
            where('familyId', '==', params.familyId),
          ),
          (contribSnap) => {
            state.contributions = contribSnap.docs
              .map((d) => mapContributionDoc(d.id, d.data()))
              .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
            emit()
          },
          () => {},
        )
        sessionChildUnsubs.push(unsubContrib)

        // Official submission (fixed doc ID 'official')
        const unsubSub = onSnapshot(
          doc(db, 'mysterySessions', prioritized.id, 'submissions', 'official'),
          (subSnap) => {
            state.submission = subSnap.exists() ? mapSubmissionDoc(subSnap.data()) : null
            emit()
          },
          () => {},
        )
        sessionChildUnsubs.push(unsubSub)
      }

      // Solution document is ONLY subscribed once session is submitted/revealed/completed
      const canReadSolution =
        prioritized.status === 'submitted' ||
        prioritized.status === 'revealed' ||
        prioritized.status === 'completed'

      if (canReadSolution && watchedRevealedSessionId !== prioritized.id) {
        clearSolutionSub()
        watchedRevealedSessionId = prioritized.id
        solutionUnsub = onSnapshot(
          doc(db, 'mysterySessionSolutions', prioritized.id),
          (solSnap) => {
            state.solution = solSnap.exists() ? mapSolutionDoc(solSnap.id, solSnap.data()) : null
            emit()
          },
          () => {},
        )
      } else if (!canReadSolution) {
        clearSolutionSub()
      }

      emit()
    },
    onError,
  )

  const unsubHistory = onSnapshot(
    query(collection(db, 'mysteryHistory'), where('familyId', '==', params.familyId)),
    (snap) => {
      state.history = snap.docs
        .map((d) => mapHistoryDoc(d.id, d.data()))
        .sort((a, b) => b.completedAt.localeCompare(a.completedAt))
      emit()
    },
    onError,
  )

  return () => {
    unsubSessions()
    unsubHistory()
    clearSessionChildren()
    clearSolutionSub()
  }
}

/**
 * Seeds Season 1 and all 52 unique weekly mysteries into Firestore without overwriting existing edits.
 */
export async function seedSeason1CatalogToFirestore(actor: ActorInfo): Promise<void> {
  const existingSeason = await getDoc(doc(db, 'mysterySeasons', DEFAULT_SEASON_1_SEED.id))
  const existingLibrarySnap = await getDocs(collection(db, 'mysteryLibrary'))
  const existingIds = new Set(existingLibrarySnap.docs.map((d) => d.id))

  const toWrite = SEASON_1_MYSTERIES.filter((m) => !existingIds.has(m.id))

  // Write season 1 + first chunk
  const chunkSize = 35
  for (let i = 0; i < Math.max(1, toWrite.length); i += chunkSize) {
    const batch = writeBatch(db)
    if (i === 0 && !existingSeason.exists()) {
      batch.set(doc(db, 'mysterySeasons', DEFAULT_SEASON_1_SEED.id), {
        ...DEFAULT_SEASON_1_SEED,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
      })
    }
    const chunk = toWrite.slice(i, i + chunkSize)
    for (const mystery of chunk) {
      batch.set(doc(db, 'mysteryLibrary', mystery.id), {
        ...mystery,
        updatedBy: actor.uid,
        updatedAt: serverTimestamp(),
      })
    }
    if (i === 0) {
      const logId = makeId('log')
      batch.set(doc(db, 'auditLogs', logId), {
        id: logId,
        actorUid: actor.uid,
        actorEmail: actor.email,
        action: 'mystery.catalog_seeded',
        targetCollection: 'mysteryLibrary',
        targetId: DEFAULT_SEASON_1_SEED.id,
        summary: `Synced ${toWrite.length} Season 1 Family Mystery Quest entries.`,
        createdAt: serverTimestamp(),
      })
    }
    await batch.commit()
  }
}

export async function createMysterySeasonRecord(
  actor: ActorInfo,
  payload: {
    seasonNumber: number
    name: string
    description: string
    totalWeeks: number
    startDate: string
  },
): Promise<void> {
  const id = `season-${payload.seasonNumber}`
  const batch = writeBatch(db)
  batch.set(doc(db, 'mysterySeasons', id), {
    id,
    seasonNumber: payload.seasonNumber,
    name: payload.name.trim(),
    description: payload.description.trim(),
    status: 'draft',
    totalWeeks: payload.totalWeeks,
    startDate: payload.startDate,
    createdBy: actor.uid,
    createdAt: serverTimestamp(),
  })
  const logId = makeId('log')
  batch.set(doc(db, 'auditLogs', logId), {
    id: logId,
    actorUid: actor.uid,
    actorEmail: actor.email,
    action: 'mystery.season_created',
    targetCollection: 'mysterySeasons',
    targetId: id,
    summary: `Created Mystery Quest Season ${payload.seasonNumber}: ${payload.name.trim()}`,
    createdAt: serverTimestamp(),
  })
  await batch.commit()
}

export async function saveMysteryDefinitionRecord(
  actor: ActorInfo,
  mystery: MysteryDefinition,
  existingLibrary: MysteryDefinition[],
): Promise<void> {
  const validation = validateMysteryDefinition(mystery, { existingMysteries: existingLibrary })
  if (!validation.valid) {
    throw new Error(
      validation.issues
        .filter((i) => i.severity === 'error')
        .map((i) => i.message)
        .join(' '),
    )
  }
  const existing = existingLibrary.find((m) => m.id === mystery.id)
  const nextVersion = existing ? existing.version + 1 : mystery.version
  const batch = writeBatch(db)
  batch.set(doc(db, 'mysteryLibrary', mystery.id), {
    ...mystery,
    version: nextVersion,
    updatedBy: actor.uid,
    updatedAt: serverTimestamp(),
  })
  const logId = makeId('log')
  batch.set(doc(db, 'auditLogs', logId), {
    id: logId,
    actorUid: actor.uid,
    actorEmail: actor.email,
    action: existing ? 'mystery.updated' : 'mystery.created',
    targetCollection: 'mysteryLibrary',
    targetId: mystery.id,
    summary: `${existing ? 'Updated' : 'Created'} mystery "${mystery.title}" (v${nextVersion}).`,
    createdAt: serverTimestamp(),
  })
  await batch.commit()
}

export async function updateMysteryStatusRecord(
  actor: ActorInfo,
  mysteryId: string,
  status: MysteryContentStatus,
): Promise<void> {
  const batch = writeBatch(db)
  batch.update(doc(db, 'mysteryLibrary', mysteryId), {
    status,
    updatedBy: actor.uid,
    updatedAt: serverTimestamp(),
  })
  const logId = makeId('log')
  batch.set(doc(db, 'auditLogs', logId), {
    id: logId,
    actorUid: actor.uid,
    actorEmail: actor.email,
    action: 'mystery.status_changed',
    targetCollection: 'mysteryLibrary',
    targetId: mysteryId,
    summary: `Changed mystery ${mysteryId} status to ${status}.`,
    createdAt: serverTimestamp(),
  })
  await batch.commit()
}

/**
 * Schedules/publishes a non-repeating weekly mystery session for an existing Love Sharing family.
 * Atomically creates the frozen session, private clue docs, and locked solution document.
 */
export async function scheduleMysterySessionRecord(
  actor: ActorInfo,
  payload: {
    season: MysterySeasonDoc
    family: FamilyDoc
    mystery: MysteryDefinition
    weekNumber: number
    meetingDate: string
    startImmediately: boolean
    participants: Array<{ memberId: string; fullName: string }>
    existingSessions: MysterySessionDoc[]
    existingHistory: MysteryHistoryDoc[]
  },
): Promise<string> {
  const check = canAssignMysteryToFamily({
    mysteryId: payload.mystery.id,
    familyId: payload.family.id,
    seasonId: payload.season.id,
    sessions: payload.existingSessions,
    history: payload.existingHistory,
    weekNumber: payload.weekNumber,
  })
  if (!check.allowed) {
    throw new Error(check.reason)
  }

  const sessionId = makeId(`mqs_s${payload.season.seasonNumber}_w${payload.weekNumber}`)
  const answerSalt = makeId('salt')
  const acceptedAnswerHashes = await buildAcceptedAnswerHashes(answerSalt, payload.mystery)
  const briefingSnapshot = buildFrozenBriefingSnapshot(payload.mystery)
  const plan = distributeCluesAndRoles({
    clues: payload.mystery.clues,
    participants: payload.participants,
    weekNumber: payload.weekNumber,
  })

  const batch = writeBatch(db)
  batch.set(doc(db, 'mysterySessions', sessionId), {
    id: sessionId,
    seasonId: payload.season.id,
    seasonNumber: payload.season.seasonNumber,
    weekNumber: payload.weekNumber,
    mysteryId: payload.mystery.id,
    contentVersion: payload.mystery.version,
    familyId: payload.family.id,
    familyName: payload.family.name,
    meetingDate: payload.meetingDate,
    status: payload.startImmediately ? 'active' : 'scheduled',
    currentStage: 1,
    unlockedHintLevel: 0,
    representativeMemberId: plan.representativeMemberId,
    representativeName: plan.representativeName,
    participantMemberIds: payload.participants.map((p) => p.memberId),
    totalCluesCount: plan.assignments.length,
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
    createdBy: actor.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  })

  // Locked solution document — readable ONLY after session is submitted/revealed/completed
  batch.set(doc(db, 'mysterySessionSolutions', sessionId), {
    sessionId,
    familyId: payload.family.id,
    mysteryId: payload.mystery.id,
    contentVersion: payload.mystery.version,
    solution: payload.mystery.solution,
    createdAt: serverTimestamp(),
  })

  // Private clue assignment documents
  plan.assignments.forEach((item, idx) => {
    const clueDocId = `clue_${idx + 1}`
    batch.set(doc(db, 'mysterySessions', sessionId, 'clues', clueDocId), {
      id: clueDocId,
      sessionId,
      familyId: payload.family.id,
      clueId: item.clue.id,
      title: item.clue.title,
      evidenceType: item.clue.evidenceType,
      stage: item.clue.stage,
      whyItMatters: item.clue.whyItMatters,
      content: item.clue.content,
      assignedMemberId: item.assignedMemberId,
      assignedMemberName: item.assignedMemberName,
      assignedRole: item.assignedRole,
      isFallbackClue: item.isFallbackClue,
      isSharedWithFamily: false,
      discussed: false,
      sharedNote: '',
      updatedAt: serverTimestamp(),
    })
  })

  const logId = makeId('log')
  batch.set(doc(db, 'auditLogs', logId), {
    id: logId,
    actorUid: actor.uid,
    actorEmail: actor.email,
    action: 'mystery.session_scheduled',
    targetCollection: 'mysterySessions',
    targetId: sessionId,
    summary: `Assigned "${payload.mystery.title}" (v${payload.mystery.version}) to ${payload.family.name} for Week ${payload.weekNumber}.`,
    createdAt: serverTimestamp(),
  })

  await batch.commit()
  return sessionId
}

export async function updateMysterySessionStatusRecord(
  sessionId: string,
  status: MysterySessionDoc['status'],
): Promise<void> {
  const batch = writeBatch(db)
  batch.update(doc(db, 'mysterySessions', sessionId), {
    status,
    updatedAt: serverTimestamp(),
  })
  await batch.commit()
}

export async function advanceMysterySessionStageRecord(
  sessionId: string,
  nextStage: InvestigationStage,
): Promise<void> {
  const batch = writeBatch(db)
  batch.update(doc(db, 'mysterySessions', sessionId), {
    currentStage: nextStage,
    updatedAt: serverTimestamp(),
  })
  await batch.commit()
}

export async function unlockMysterySessionHintRecord(
  sessionId: string,
  nextLevel: 1 | 2 | 3,
): Promise<void> {
  const batch = writeBatch(db)
  batch.update(doc(db, 'mysterySessions', sessionId), {
    unlockedHintLevel: nextLevel,
    updatedAt: serverTimestamp(),
  })
  await batch.commit()
}

export async function shareOwnClueRecord(params: {
  sessionId: string
  clueId: string
  sharedNote: string
  discussed: boolean
}): Promise<void> {
  await runTransaction(db, async (tx) => {
    const clueRef = doc(db, 'mysterySessions', params.sessionId, 'clues', params.clueId)
    const sessionRef = doc(db, 'mysterySessions', params.sessionId)
    const [clueSnap, sessionSnap] = await Promise.all([tx.get(clueRef), tx.get(sessionRef)])
    if (!clueSnap.exists() || !sessionSnap.exists()) {
      throw new Error('Mystery clue or session no longer exists.')
    }
    const wasShared = Boolean(clueSnap.data().isSharedWithFamily)
    tx.update(clueRef, {
      isSharedWithFamily: true,
      discussed: params.discussed,
      sharedNote: params.sharedNote.slice(0, 400),
      updatedAt: serverTimestamp(),
    })
    if (!wasShared) {
      const prevCount = Number(sessionSnap.data().sharedCluesCount ?? 0)
      tx.update(sessionRef, {
        sharedCluesCount: prevCount + 1,
        updatedAt: serverTimestamp(),
      })
    }
  })
}

export async function addMysteryContributionRecord(params: {
  sessionId: string
  familyId: string
  authorUid: string
  authorMemberId: string | null
  authorName: string
  kind: MysteryContributionKind
  targetRef: string | null
  text: string
  isVoluntary: boolean
}): Promise<void> {
  const id = makeId('contrib')
  const batch = writeBatch(db)
  batch.set(doc(db, 'mysterySessions', params.sessionId, 'contributions', id), {
    id,
    sessionId: params.sessionId,
    familyId: params.familyId,
    authorUid: params.authorUid,
    authorMemberId: params.authorMemberId,
    authorName: params.authorName,
    kind: params.kind,
    targetRef: params.targetRef,
    text: params.text.trim().slice(0, 500),
    isVoluntary: params.isVoluntary,
    createdAt: serverTimestamp(),
  })
  await batch.commit()
}

/**
 * Atomic, duplicate-proof collective answer submission.
 * Writes fixed doc ID `submissions/official` and transitions session to `revealed`.
 */
export async function submitOfficialMysteryAnswerRecord(params: {
  session: MysterySessionDoc
  actorUid: string
  actorMemberId: string | null
  actorName: string
  rawAnswer: string
  displayAnswer: string
  reasoningNote: string
}): Promise<{ isCorrect: boolean }> {
  const evaluation = await evaluateSubmittedAnswer({
    salt: params.session.answerSalt,
    acceptedHashes: params.session.acceptedAnswerHashes,
    submittedAnswer: params.rawAnswer,
  })

  await runTransaction(db, async (tx) => {
    const sessionRef = doc(db, 'mysterySessions', params.session.id)
    const subRef = doc(db, 'mysterySessions', params.session.id, 'submissions', 'official')
    const [sessionSnap, subSnap] = await Promise.all([tx.get(sessionRef), tx.get(subRef)])
    if (!sessionSnap.exists()) throw new Error('Mystery session not found.')
    if (subSnap.exists()) {
      throw new Error('Your family already submitted an official answer for this week.')
    }
    if (sessionSnap.data().status !== 'active') {
      throw new Error('This mystery session is no longer accepting submissions.')
    }

    tx.set(subRef, {
      id: 'official',
      sessionId: params.session.id,
      familyId: params.session.familyId,
      seasonId: params.session.seasonId,
      mysteryId: params.session.mysteryId,
      contentVersion: params.session.contentVersion,
      submittedByUid: params.actorUid,
      submittedByMemberId: params.actorMemberId,
      submittedByName: params.actorName,
      answerNormalized: evaluation.normalized,
      answerDisplay: params.displayAnswer.trim().slice(0, 300),
      reasoningNote: params.reasoningNote.trim().slice(0, 600),
      hintsUsed: Number(sessionSnap.data().unlockedHintLevel ?? 0),
      isCorrect: evaluation.isCorrect,
      submittedAt: serverTimestamp(),
    })

    tx.update(sessionRef, {
      status: 'revealed',
      submittedAt: serverTimestamp(),
      submittedByUid: params.actorUid,
      submittedByName: params.actorName,
      submittedAnswerDisplay: params.displayAnswer.trim().slice(0, 300),
      submittedExplanation: params.reasoningNote.trim().slice(0, 600),
      isCorrect: evaluation.isCorrect,
      revealedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  })

  return { isCorrect: evaluation.isCorrect }
}

export async function authorizeMysteryRevealRecord(sessionId: string): Promise<void> {
  const batch = writeBatch(db)
  batch.update(doc(db, 'mysterySessions', sessionId), {
    status: 'revealed',
    revealedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  })
  await batch.commit()
}

/**
 * Completes a revealed session and writes an immutable `mysteryHistory/{sessionId}` record.
 * Strictly NEVER writes to `pointTransactions`.
 */
export async function completeMysterySessionRecord(sessionId: string): Promise<void> {
  await runTransaction(db, async (tx) => {
    const sessionRef = doc(db, 'mysterySessions', sessionId)
    const solRef = doc(db, 'mysterySessionSolutions', sessionId)
    const histRef = doc(db, 'mysteryHistory', sessionId)

    const [sessionSnap, solSnap, histSnap] = await Promise.all([
      tx.get(sessionRef),
      tx.get(solRef),
      tx.get(histRef),
    ])
    if (!sessionSnap.exists()) throw new Error('Mystery session not found.')
    if (histSnap.exists()) {
      throw new Error('This mystery session has already been completed and archived.')
    }
    const s = sessionSnap.data()
    if (s.status !== 'submitted' && s.status !== 'revealed') {
      throw new Error('Reveal or submit the mystery before archiving it to history.')
    }
    const correctDisplay = solSnap.exists()
      ? String(solSnap.data().solution?.correctAnswerDisplay ?? 'Official Solution')
      : 'Official Solution'

    tx.set(histRef, {
      id: sessionId,
      sessionId,
      seasonId: String(s.seasonId),
      seasonNumber: Number(s.seasonNumber ?? 1),
      weekNumber: Number(s.weekNumber ?? 1),
      mysteryId: String(s.mysteryId),
      mysteryTitle: String(s.briefingSnapshot?.title ?? 'Weekly Mystery'),
      category: String(s.briefingSnapshot?.category ?? 'logic-deduction'),
      contentVersion: Number(s.contentVersion ?? 1),
      familyId: String(s.familyId),
      familyName: String(s.familyName ?? ''),
      meetingDate: String(s.meetingDate ?? ''),
      isCorrect: Boolean(s.isCorrect),
      hintsUsed: Number(s.unlockedHintLevel ?? 0),
      participantCount: Array.isArray(s.participantMemberIds) ? s.participantMemberIds.length : 0,
      cluesSharedCount: Number(s.sharedCluesCount ?? 0),
      submittedAnswerDisplay: String(s.submittedAnswerDisplay ?? 'Leader reveal'),
      correctAnswerDisplay: correctDisplay,
      completedAt: serverTimestamp(),
    })

    tx.update(sessionRef, {
      status: 'completed',
      completedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  })
}

export async function releaseOrReassignClueRecord(params: {
  sessionId: string
  clueId: string
  existingClue: MysteryClueAssignmentDoc
  targetMember: { memberId: string; fullName: string } | null
  releaseToFamilyBoard: boolean
}): Promise<void> {
  const updated = reassignAbsentMemberClue({
    clue: params.existingClue,
    targetMember: params.targetMember,
    releaseToFamilyBoard: params.releaseToFamilyBoard,
    nowIso: new Date().toISOString(),
  })
  await runTransaction(db, async (tx) => {
    const clueRef = doc(db, 'mysterySessions', params.sessionId, 'clues', params.clueId)
    const sessionRef = doc(db, 'mysterySessions', params.sessionId)
    const [clueSnap, sessionSnap] = await Promise.all([tx.get(clueRef), tx.get(sessionRef)])
    if (!clueSnap.exists() || !sessionSnap.exists()) return
    const wasShared = Boolean(clueSnap.data().isSharedWithFamily)

    tx.update(clueRef, {
      assignedMemberId: updated.assignedMemberId,
      assignedMemberName: updated.assignedMemberName,
      isSharedWithFamily: updated.isSharedWithFamily,
      updatedAt: serverTimestamp(),
    })
    if (!wasShared && updated.isSharedWithFamily) {
      tx.update(sessionRef, {
        sharedCluesCount: Number(sessionSnap.data().sharedCluesCount ?? 0) + 1,
        updatedAt: serverTimestamp(),
      })
    }
  })
}

export async function addLateMemberToSessionRecord(params: {
  session: MysterySessionDoc
  existingClues: MysteryClueAssignmentDoc[]
  member: { memberId: string; fullName: string }
}): Promise<void> {
  const lateDoc = buildLateEntryClueAssignment({
    sessionId: params.session.id,
    familyId: params.session.familyId,
    member: params.member,
    existingAssignments: params.existingClues,
    fallbackClue: params.session.briefingSnapshot.fallbackClue,
    weekNumber: params.session.weekNumber,
    nowIso: new Date().toISOString(),
  })
  const nextParticipants = Array.from(
    new Set([...params.session.participantMemberIds, params.member.memberId]),
  )
  const isNewClueDoc = !params.existingClues.some((c) => c.id === lateDoc.id)
  const batch = writeBatch(db)
  batch.set(doc(db, 'mysterySessions', params.session.id, 'clues', lateDoc.id), {
    ...lateDoc,
    updatedAt: serverTimestamp(),
  })
  batch.update(doc(db, 'mysterySessions', params.session.id), {
    participantMemberIds: nextParticipants,
    totalCluesCount: isNewClueDoc
      ? params.session.totalCluesCount + 1
      : params.session.totalCluesCount,
    updatedAt: serverTimestamp(),
  })
  await batch.commit()
}
