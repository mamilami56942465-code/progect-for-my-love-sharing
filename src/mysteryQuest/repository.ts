import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  Timestamp,
  where,
  writeBatch,
  type DocumentData,
} from 'firebase/firestore'
import { db } from '../firebase/config'
import { isOfflineOrUnavailableError } from '../firebase/offlineUtils'
import type { ActorInfo } from '../firebase/repository'
import type { FamilyDoc, MemberDoc } from '../firebase/types'
import { DEFAULT_SEASON_1_SEED, SEASON_1_MYSTERIES } from './catalog'
import {
  buildAcceptedAnswerHashes,
  buildFrozenBriefingSnapshot,
  buildLateEntryClueAssignment,
  canAssignMysteryToFamily,
  distributeCluesAndRoles,
  evaluateSubmittedAnswer,
  reassignAbsentMemberClue,
  selectNextUnusedMysteryForFamily,
  validateMysteryDefinition,
} from './engine'
import type {
  InvestigationStage,
  MysteryCampusCheerDoc,
  MysteryCampusCheerKind,
  MysteryCampusFamilyCardDoc,
  MysteryClueAssignmentDoc,
  MysteryContentStatus,
  MysteryContributionDoc,
  MysteryContributionKind,
  MysteryDefinition,
  MysteryDistributionMode,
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

function mapCampusCardDoc(id: string, d: DocumentData): MysteryCampusFamilyCardDoc {
  return {
    id,
    familyId: String(d.familyId ?? id),
    familyName: String(d.familyName ?? ''),
    activeSessionId: typeof d.activeSessionId === 'string' ? d.activeSessionId : null,
    activeWeekNumber: typeof d.activeWeekNumber === 'number' ? d.activeWeekNumber : null,
    activeMysteryTitle: typeof d.activeMysteryTitle === 'string' ? d.activeMysteryTitle : null,
    activeCategory: (d.activeCategory as MysteryCampusFamilyCardDoc['activeCategory']) ?? null,
    status: (d.status as MysteryCampusFamilyCardDoc['status']) ?? 'waiting',
    currentStage: (Number(d.currentStage ?? 1) as InvestigationStage) || 1,
    sharedCluesCount: Number(d.sharedCluesCount ?? 0),
    totalCluesCount: Number(d.totalCluesCount ?? 0),
    solvedCount: Number(d.solvedCount ?? 0),
    lastSolvedTitle: typeof d.lastSolvedTitle === 'string' ? d.lastSolvedTitle : null,
    cheerCount: Number(d.cheerCount ?? 0),
    updatedAt: tsToIso(d.updatedAt),
  }
}

function mapCampusCheerDoc(id: string, d: DocumentData): MysteryCampusCheerDoc {
  return {
    id,
    fromFamilyId: String(d.fromFamilyId ?? ''),
    fromFamilyName: String(d.fromFamilyName ?? ''),
    fromMemberId: typeof d.fromMemberId === 'string' ? d.fromMemberId : null,
    fromMemberCode: typeof d.fromMemberCode === 'string' ? d.fromMemberCode : null,
    fromMemberName: String(d.fromMemberName ?? ''),
    toFamilyId: String(d.toFamilyId ?? 'all'),
    toFamilyName: String(d.toFamilyName ?? 'All Families'),
    kind: (d.kind as MysteryCampusCheerKind) ?? 'cheer',
    message: String(d.message ?? ''),
    createdAt: tsToIso(d.createdAt),
  }
}

export type PortalActorProof = {
  memberCode?: string | null
  memberId?: string | null
}

export type LeaderMysteryWorkspaceData = {
  seasons: MysterySeasonDoc[]
  library: MysteryDefinition[]
  sessions: MysterySessionDoc[]
  cluesBySessionId: Record<string, MysteryClueAssignmentDoc[]>
  history: MysteryHistoryDoc[]
  campusBoard: MysteryCampusFamilyCardDoc[]
  campusCheers: MysteryCampusCheerDoc[]
}

export type CampusMysteryHallData = {
  campusBoard: MysteryCampusFamilyCardDoc[]
  campusCheers: MysteryCampusCheerDoc[]
}

/**
 * Real-time subscription to the spoiler-free Campus Mystery Hall (all families' progress + cheers).
 * Works for Leaders, Google-Auth Members, AND 3-Digit Member Portal players.
 */
export function subscribeCampusMysteryHall(
  onData: (data: CampusMysteryHallData) => void,
  onError: (err: unknown) => void,
): () => void {
  const state: CampusMysteryHallData = {
    campusBoard: [],
    campusCheers: [],
  }
  let disposed = false
  let emitScheduled = false
  const scheduleEmit = () => {
    if (disposed || emitScheduled) return
    emitScheduled = true
    queueMicrotask(() => {
      emitScheduled = false
      if (disposed) return
      onData({
        campusBoard: state.campusBoard,
        campusCheers: state.campusCheers,
      })
    })
  }

  const unsubBoard = onSnapshot(
    collection(db, 'mysteryCampusBoard'),
    (snap) => {
      state.campusBoard = snap.docs
        .map((d) => mapCampusCardDoc(d.id, d.data()))
        .sort((a, b) => a.familyName.localeCompare(b.familyName))
      scheduleEmit()
    },
    onError,
  )

  let unsubCheersFallback: (() => void) | null = null

  const unsubCheers = onSnapshot(
    query(collection(db, 'mysteryCampusCheers'), orderBy('createdAt', 'desc'), limit(40)),
    (snap) => {
      state.campusCheers = snap.docs.map((d) => mapCampusCheerDoc(d.id, d.data()))
      scheduleEmit()
    },
    () => {
      if (disposed || unsubCheersFallback) return
      // Fallback without orderBy index if newly deployed
      unsubCheersFallback = onSnapshot(
        query(collection(db, 'mysteryCampusCheers'), limit(40)),
        (snap) => {
          state.campusCheers = snap.docs
            .map((d) => mapCampusCheerDoc(d.id, d.data()))
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          scheduleEmit()
        },
        onError,
      )
    },
  )

  return () => {
    disposed = true
    unsubBoard()
    unsubCheers()
    if (unsubCheersFallback) {
      unsubCheersFallback()
      unsubCheersFallback = null
    }
  }
}

/**
 * Leader real-time subscription to Mystery Quest seasons, catalog, sessions, clues, history, and Campus Hall.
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
    campusBoard: [],
    campusCheers: [],
  }

  const clueUnsubs = new Map<string, () => void>()
  const emit = () =>
    onData({
      seasons: [...state.seasons],
      library: [...state.library],
      sessions: [...state.sessions],
      cluesBySessionId: { ...state.cluesBySessionId },
      history: [...state.history],
      campusBoard: [...state.campusBoard],
      campusCheers: [...state.campusCheers],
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

      // Keep live clue listeners strictly on non-completed sessions so 52 weeks x 9 families
      // never accumulate hundreds of idle subcollection listeners.
      const liveClueSessionIds = new Set(
        state.sessions.filter((s) => s.status !== 'completed').map((s) => s.id),
      )
      for (const [sid, unsub] of clueUnsubs.entries()) {
        if (!liveClueSessionIds.has(sid)) {
          unsub()
          clueUnsubs.delete(sid)
          delete state.cluesBySessionId[sid]
        }
      }
      for (const session of state.sessions) {
        if (session.status === 'completed') continue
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
    query(collection(db, 'mysteryHistory'), limit(250)),
    (snap) => {
      state.history = snap.docs
        .map((docSnap) => mapHistoryDoc(docSnap.id, docSnap.data()))
        .sort((a, b) => b.completedAt.localeCompare(a.completedAt))
      emit()
    },
    onError,
  )

  const unsubCampus = subscribeCampusMysteryHall(
    (hall) => {
      state.campusBoard = hall.campusBoard
      state.campusCheers = hall.campusCheers
      emit()
    },
    () => {},
  )

  return () => {
    unsubSeasons()
    unsubLibrary()
    unsubSessions()
    unsubHistory()
    unsubCampus()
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
  campusBoard: MysteryCampusFamilyCardDoc[]
  campusCheers: MysteryCampusCheerDoc[]
  loaded: boolean
}

/**
 * Strictly family-scoped & private-clue-safe subscription for verified Google members & family parents.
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
    campusBoard: [],
    campusCheers: [],
    loaded: false,
  }

  let sharedClueMap = new Map<string, MysteryClueAssignmentDoc>()
  let privateClueMap = new Map<string, MysteryClueAssignmentDoc>()

  let sessionChildUnsubs: Array<() => void> = []
  let solutionUnsub: (() => void) | null = null
  let watchedSessionId: string | null = null
  let watchedRevealedSessionId: string | null = null

  let disposed = false
  let emitScheduled = false
  let cluesDirty = false

  const scheduleEmit = (markCluesDirty = false) => {
    if (markCluesDirty) cluesDirty = true
    if (disposed || emitScheduled) return
    emitScheduled = true
    queueMicrotask(() => {
      emitScheduled = false
      if (disposed) return
      if (cluesDirty) {
        cluesDirty = false
        const merged = new Map<string, MysteryClueAssignmentDoc>()
        for (const [k, v] of sharedClueMap.entries()) merged.set(k, v)
        for (const [k, v] of privateClueMap.entries()) merged.set(k, v)
        state.clues = Array.from(merged.values()).sort(
          (a, b) => a.stage - b.stage || a.title.localeCompare(b.title),
        )
      }
      onData({
        activeSession: state.activeSession,
        clues: state.clues,
        contributions: state.contributions,
        submission: state.submission,
        solution: state.solution,
        history: state.history,
        campusBoard: state.campusBoard,
        campusCheers: state.campusCheers,
        loaded: state.loaded,
      })
    })
  }

  const clearSessionChildren = () => {
    for (const u of sessionChildUnsubs) u()
    sessionChildUnsubs = []
    sharedClueMap = new Map()
    privateClueMap = new Map()
    if (state.clues.length > 0) {
      state.clues = []
    }
    cluesDirty = false
    if (state.contributions.length > 0) {
      state.contributions = []
    }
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
      state.loaded = true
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
        scheduleEmit()
        return
      }

      if (watchedSessionId !== prioritized.id) {
        clearSessionChildren()
        watchedSessionId = prioritized.id

        const unsubShared = onSnapshot(
          query(
            collection(db, 'mysterySessions', prioritized.id, 'clues'),
            where('familyId', '==', params.familyId),
            where('isSharedWithFamily', '==', true),
          ),
          (clueSnap) => {
            sharedClueMap = new Map(clueSnap.docs.map((d) => [d.id, mapClueDoc(d.id, d.data())]))
            scheduleEmit(true)
          },
          () => {},
        )
        sessionChildUnsubs.push(unsubShared)

        if (params.memberId) {
          const unsubMine = onSnapshot(
            query(
              collection(db, 'mysterySessions', prioritized.id, 'clues'),
              where('familyId', '==', params.familyId),
              where('assignedMemberId', '==', params.memberId),
            ),
            (clueSnap) => {
              privateClueMap = new Map(clueSnap.docs.map((d) => [d.id, mapClueDoc(d.id, d.data())]))
              scheduleEmit(true)
            },
            () => {},
          )
          sessionChildUnsubs.push(unsubMine)
        }

        const unsubContrib = onSnapshot(
          query(
            collection(db, 'mysterySessions', prioritized.id, 'contributions'),
            where('familyId', '==', params.familyId),
          ),
          (contribSnap) => {
            state.contributions = contribSnap.docs
              .map((d) => mapContributionDoc(d.id, d.data()))
              .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
            scheduleEmit()
          },
          () => {},
        )
        sessionChildUnsubs.push(unsubContrib)

        const unsubSub = onSnapshot(
          doc(db, 'mysterySessions', prioritized.id, 'submissions', 'official'),
          (subSnap) => {
            state.submission = subSnap.exists() ? mapSubmissionDoc(subSnap.data()) : null
            scheduleEmit()
          },
          () => {},
        )
        sessionChildUnsubs.push(unsubSub)
      }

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
            scheduleEmit()
          },
          () => {},
        )
      } else if (!canReadSolution) {
        clearSolutionSub()
      }

      scheduleEmit()
    },
    onError,
  )

  const unsubHistory = onSnapshot(
    query(collection(db, 'mysteryHistory'), where('familyId', '==', params.familyId)),
    (snap) => {
      state.history = snap.docs
        .map((d) => mapHistoryDoc(d.id, d.data()))
        .sort((a, b) => b.completedAt.localeCompare(a.completedAt))
      scheduleEmit()
    },
    onError,
  )

  const unsubCampus = subscribeCampusMysteryHall(
    (hall) => {
      state.campusBoard = hall.campusBoard
      state.campusCheers = hall.campusCheers
      scheduleEmit()
    },
    () => {},
  )

  return () => {
    disposed = true
    unsubSessions()
    unsubHistory()
    unsubCampus()
    clearSessionChildren()
    clearSolutionSub()
  }
}

/**
 * Real-time subscription for 3-digit Member Code portal players (ZERO Google login required!).
 * Reads activeSessionId from mysteryCampusBoard/{familyId}, fetches ONLY shared clues + the member's
 * own code-keyed private clue docs (`mc_{code}_0`, `mc_{code}_1`, `mc_{code}_2`).
 */
export function subscribeCodeMemberMysteryPortal(
  params: {
    familyId: string
    memberId: string
    memberCode: string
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
    campusBoard: [],
    campusCheers: [],
    loaded: false,
  }

  let sharedClueMap = new Map<string, MysteryClueAssignmentDoc>()
  let privateClueMap = new Map<string, MysteryClueAssignmentDoc>()

  let sessionDocUnsub: (() => void) | null = null
  let sessionChildUnsubs: Array<() => void> = []
  let solutionUnsub: (() => void) | null = null
  let watchedSessionId: string | null = null
  let watchedRevealedSessionId: string | null = null

  let disposed = false
  let emitScheduled = false
  let cluesDirty = false

  const scheduleEmit = (markCluesDirty = false) => {
    if (markCluesDirty) cluesDirty = true
    if (disposed || emitScheduled) return
    emitScheduled = true
    queueMicrotask(() => {
      emitScheduled = false
      if (disposed) return
      if (cluesDirty) {
        cluesDirty = false
        const merged = new Map<string, MysteryClueAssignmentDoc>()
        for (const [k, v] of sharedClueMap.entries()) merged.set(k, v)
        for (const [k, v] of privateClueMap.entries()) merged.set(k, v)
        state.clues = Array.from(merged.values()).sort(
          (a, b) => a.stage - b.stage || a.title.localeCompare(b.title),
        )
      }
      onData({
        activeSession: state.activeSession,
        clues: state.clues,
        contributions: state.contributions,
        submission: state.submission,
        solution: state.solution,
        history: state.history,
        campusBoard: state.campusBoard,
        campusCheers: state.campusCheers,
        loaded: state.loaded,
      })
    })
  }

  const clearSessionWatchers = () => {
    if (sessionDocUnsub) {
      sessionDocUnsub()
      sessionDocUnsub = null
    }
    for (const u of sessionChildUnsubs) u()
    sessionChildUnsubs = []
    if (solutionUnsub) {
      solutionUnsub()
      solutionUnsub = null
    }
    sharedClueMap = new Map()
    privateClueMap = new Map()
    if (state.clues.length > 0) {
      state.clues = []
    }
    cluesDirty = false
    state.activeSession = null
    if (state.contributions.length > 0) {
      state.contributions = []
    }
    state.submission = null
    state.solution = null
    watchedSessionId = null
    watchedRevealedSessionId = null
  }

  const watchSession = (sessionId: string) => {
    if (watchedSessionId === sessionId) return
    clearSessionWatchers()
    watchedSessionId = sessionId

    sessionDocUnsub = onSnapshot(
      doc(db, 'mysterySessions', sessionId),
      (snap) => {
        if (!snap.exists()) {
          state.activeSession = null
          scheduleEmit()
          return
        }
        const sess = mapSessionDoc(snap.id, snap.data())
        state.activeSession = sess

        const canReadSolution =
          sess.status === 'submitted' || sess.status === 'revealed' || sess.status === 'completed'
        if (canReadSolution && watchedRevealedSessionId !== sess.id) {
          if (solutionUnsub) solutionUnsub()
          watchedRevealedSessionId = sess.id
          solutionUnsub = onSnapshot(
            doc(db, 'mysterySessionSolutions', sess.id),
            (solSnap) => {
              state.solution = solSnap.exists() ? mapSolutionDoc(solSnap.id, solSnap.data()) : null
              scheduleEmit()
            },
            () => {},
          )
        }
        scheduleEmit()
      },
      () => {},
    )

    // Shared clues on family board
    const unsubShared = onSnapshot(
      query(
        collection(db, 'mysterySessions', sessionId, 'clues'),
        where('isSharedWithFamily', '==', true),
      ),
      (clueSnap) => {
        sharedClueMap = new Map(clueSnap.docs.map((d) => [d.id, mapClueDoc(d.id, d.data())]))
        scheduleEmit(true)
      },
      () => {},
    )
    sessionChildUnsubs.push(unsubShared)

    // Member's own code-keyed private clues (mc_{code}_0 .. mc_{code}_4)
    for (const slotIdx of [0, 1, 2, 3, 4]) {
      const clueDocId = `mc_${params.memberCode}_${slotIdx}`
      const unsubSlot = onSnapshot(
        doc(db, 'mysterySessions', sessionId, 'clues', clueDocId),
        (clueSnap) => {
          if (clueSnap.exists()) {
            privateClueMap.set(clueDocId, mapClueDoc(clueSnap.id, clueSnap.data()))
          } else {
            privateClueMap.delete(clueDocId)
          }
          scheduleEmit(true)
        },
        () => {},
      )
      sessionChildUnsubs.push(unsubSlot)
    }

    // Family board contributions (bounded to keep mobile reads lightweight)
    const unsubContrib = onSnapshot(
      query(collection(db, 'mysterySessions', sessionId, 'contributions'), limit(150)),
      (contribSnap) => {
        state.contributions = contribSnap.docs
          .map((d) => mapContributionDoc(d.id, d.data()))
          .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
        scheduleEmit()
      },
      () => {},
    )
    sessionChildUnsubs.push(unsubContrib)

    // Official submission
    const unsubSub = onSnapshot(
      doc(db, 'mysterySessions', sessionId, 'submissions', 'official'),
      (subSnap) => {
        state.submission = subSnap.exists() ? mapSubmissionDoc(subSnap.data()) : null
        scheduleEmit()
      },
      () => {},
    )
    sessionChildUnsubs.push(unsubSub)
  }

  const unsubCampus = subscribeCampusMysteryHall(
    (hall) => {
      state.loaded = true
      state.campusBoard = hall.campusBoard
      state.campusCheers = hall.campusCheers
      const ownCard = hall.campusBoard.find((c) => c.familyId === params.familyId)
      if (ownCard?.activeSessionId) {
        watchSession(ownCard.activeSessionId)
      } else {
        clearSessionWatchers()
      }
      scheduleEmit()
    },
    (err) => {
      state.loaded = true
      scheduleEmit()
      onError(err)
    },
  )

  const unsubHistory = onSnapshot(
    query(collection(db, 'mysteryHistory'), where('familyId', '==', params.familyId), limit(60)),
    (snap) => {
      state.history = snap.docs
        .map((d) => mapHistoryDoc(d.id, d.data()))
        .sort((a, b) => b.completedAt.localeCompare(a.completedAt))
      scheduleEmit()
    },
    () => {},
  )

  return () => {
    disposed = true
    unsubCampus()
    unsubHistory()
    clearSessionWatchers()
  }
}

const ETHIOPIC_SCRIPT_RE = /[\u1200-\u137F]/

/**
 * Seeds Season 1 and all 52 unique weekly mysteries into Firestore.
 * Also upgrades any legacy non-Amharic Season 1 entries to the authentic Amharic catalog
 * while preserving custom Amharic edits.
 */
export async function seedSeason1CatalogToFirestore(actor: ActorInfo): Promise<number> {
  const existingSeason = await getDoc(doc(db, 'mysterySeasons', DEFAULT_SEASON_1_SEED.id))
  const existingLibrarySnap = await getDocs(collection(db, 'mysteryLibrary'))
  const existingById = new Map(existingLibrarySnap.docs.map((d) => [d.id, d.data()]))

  const needsSeasonSync =
    !existingSeason.exists() ||
    !ETHIOPIC_SCRIPT_RE.test(String(existingSeason.data()?.name ?? ''))

  const toWrite = SEASON_1_MYSTERIES.filter((m) => {
    const existing = existingById.get(m.id)
    if (!existing) return true
    return !ETHIOPIC_SCRIPT_RE.test(String(existing.title ?? ''))
  })

  if (!needsSeasonSync && toWrite.length === 0) {
    return 0
  }

  const chunkSize = 35
  for (let i = 0; i < Math.max(1, toWrite.length); i += chunkSize) {
    const batch = writeBatch(db)
    if (i === 0 && needsSeasonSync) {
      batch.set(doc(db, 'mysterySeasons', DEFAULT_SEASON_1_SEED.id), {
        id: DEFAULT_SEASON_1_SEED.id,
        seasonNumber: DEFAULT_SEASON_1_SEED.seasonNumber,
        name: DEFAULT_SEASON_1_SEED.name,
        description: DEFAULT_SEASON_1_SEED.description,
        status: DEFAULT_SEASON_1_SEED.status,
        totalWeeks: DEFAULT_SEASON_1_SEED.totalWeeks,
        startDate: DEFAULT_SEASON_1_SEED.startDate,
        createdBy: existingSeason.exists()
          ? String(existingSeason.data()?.createdBy ?? actor.uid)
          : actor.uid,
        createdAt: existingSeason.exists()
          ? existingSeason.data()?.createdAt ?? serverTimestamp()
          : serverTimestamp(),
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
        summary: `Synced ${toWrite.length} Amharic Season 1 Family Mystery Quest entries.`,
        createdAt: serverTimestamp(),
      })
    }
    await batch.commit()
  }
  return toWrite.length
}

/**
 * Automatic day-one setup for leaders:
 * 1. Seeds/upgrades Season 1 + 52 Amharic mysteries in Firestore.
 * 2. If zero sessions exist and active families exist, launches Week 1 for ALL active families
 *    and populates the Campus Mystery Hall + welcoming Amharic kickoff message.
 * 3. Safely upgrades any active, unplayed legacy English Season 1 sessions to Amharic without
 *    touching submitted, revealed, or archived sessions.
 */
export async function ensureSeason1MysteryQuestReady(
  actor: ActorInfo,
  families: FamilyDoc[],
  members: MemberDoc[],
): Promise<{ seededCount: number; launchedCount: number }> {
  const activeFamilies = families.filter((f) => f.status === 'active')
  if (activeFamilies.length === 0) {
    return { seededCount: 0, launchedCount: 0 }
  }

  const seededCount = await seedSeason1CatalogToFirestore(actor)
  const existingSessionsSnap = await getDocs(collection(db, 'mysterySessions'))
  const existingHistorySnap = await getDocs(collection(db, 'mysteryHistory'))
  const existingSessions = existingSessionsSnap.docs.map((d) => mapSessionDoc(d.id, d.data()))
  const existingHistory = existingHistorySnap.docs.map((d) => mapHistoryDoc(d.id, d.data()))

  let launchedCount = 0
  if (existingSessions.length === 0) {
    const season: MysterySeasonDoc = {
      ...DEFAULT_SEASON_1_SEED,
      createdAt: new Date().toISOString(),
      createdBy: actor.uid,
    }
    const todayIso = new Date().toISOString().slice(0, 10)
    const res = await launchWeeklyMysteryForAllFamilies(actor, {
      season,
      families: activeFamilies,
      members,
      library: SEASON_1_MYSTERIES,
      existingSessions,
      existingHistory,
      weekNumber: 1,
      meetingDate: todayIso,
      mode: 'same-for-all',
      sameMysteryId: SEASON_1_MYSTERIES[0].id,
      startImmediately: true,
    })
    launchedCount = res.launchedCount
  } else {
    // Safely localize clues & Campus Board titles for any unplayed legacy English sessions
    // without touching immutable session identity fields (briefingSnapshot, acceptedAnswerHashes)
    // or immutable mysterySessionSolutions documents.
    const catalogById = new Map(SEASON_1_MYSTERIES.map((m) => [m.id, m]))
    const unplayedEnglishSessions = existingSessions.filter(
      (s) =>
        (s.status === 'active' || s.status === 'scheduled') &&
        !s.submittedAt &&
        !ETHIOPIC_SCRIPT_RE.test(s.briefingSnapshot.title) &&
        catalogById.has(s.mysteryId),
    )

    for (const sess of unplayedEnglishSessions) {
      const freshMystery = catalogById.get(sess.mysteryId)
      if (!freshMystery) continue
      try {
        const clueSnap = await getDocs(collection(db, 'mysterySessions', sess.id, 'clues'))
        const clueById = new Map(freshMystery.clues.map((c) => [c.id, c]))
        const boardSnap = await getDoc(doc(db, 'mysteryCampusBoard', sess.familyId))

        const batch = writeBatch(db)
        let hasWrites = false

        if (boardSnap.exists() && !ETHIOPIC_SCRIPT_RE.test(String(boardSnap.data()?.activeMysteryTitle ?? ''))) {
          batch.update(doc(db, 'mysteryCampusBoard', sess.familyId), {
            activeMysteryTitle: freshMystery.title,
            activeCategory: freshMystery.category,
            updatedAt: serverTimestamp(),
          })
          hasWrites = true
        }

        for (const cDoc of clueSnap.docs) {
          const cData = cDoc.data()
          if (ETHIOPIC_SCRIPT_RE.test(String(cData.title ?? ''))) continue
          const clueKey = String(cData.clueId ?? '')
          const matchedClue = clueById.get(clueKey)
          if (matchedClue) {
            batch.update(doc(db, 'mysterySessions', sess.id, 'clues', cDoc.id), {
              title: matchedClue.title,
              evidenceType: matchedClue.evidenceType,
              whyItMatters: matchedClue.whyItMatters,
              content: matchedClue.content,
              updatedAt: serverTimestamp(),
            })
            hasWrites = true
          } else if (cData.isFallbackClue) {
            batch.update(doc(db, 'mysterySessions', sess.id, 'clues', cDoc.id), {
              title: freshMystery.fallbackClue.title,
              whyItMatters: freshMystery.fallbackClue.connectionHint,
              content: freshMystery.fallbackClue.content,
              updatedAt: serverTimestamp(),
            })
            hasWrites = true
          }
        }
        if (hasWrites) {
          await batch.commit()
        }
      } catch {
        // Non-blocking legacy localization check
      }
    }

    // Auto-enroll newly added or transferred active family members into open unsubmitted sessions
    // so they immediately receive their unique clue without waiting for next week.
    const openSessions = existingSessions.filter(
      (s) => (s.status === 'active' || s.status === 'scheduled') && !s.submittedAt,
    )
    for (const sess of openSessions) {
      const missingMembers = members.filter(
        (m) =>
          m.status === 'active' &&
          m.familyId === sess.familyId &&
          !sess.participantMemberIds.includes(m.id),
      )
      if (missingMembers.length === 0) continue
      try {
        let currentSession = sess
        for (const member of missingMembers) {
          const clueSnap = await getDocs(collection(db, 'mysterySessions', sess.id, 'clues'))
          const existingClues = clueSnap.docs.map((d) => mapClueDoc(d.id, d.data()))
          await addLateMemberToSessionRecord({
            session: currentSession,
            existingClues,
            member: {
              memberId: member.id,
              fullName: member.fullName,
              memberCode: member.memberCode ?? null,
            },
          })
          currentSession = {
            ...currentSession,
            participantMemberIds: Array.from(
              new Set([...currentSession.participantMemberIds, member.id]),
            ),
            totalCluesCount: Math.min(30, currentSession.totalCluesCount + 1),
          }
        }
      } catch {
        // Non-blocking late-member enrollment check
      }
    }

    // Ensure every active family has a mysteryCampusBoard card synced
    const boardSnap = await getDocs(collection(db, 'mysteryCampusBoard'))
    const existingBoardIds = new Set(boardSnap.docs.map((d) => d.id))
    const missing = activeFamilies.filter((f) => !existingBoardIds.has(f.id))
    if (missing.length > 0) {
      const batch = writeBatch(db)
      for (const fam of missing) {
        const famSessions = existingSessions.filter((s) => s.familyId === fam.id)
        const latest =
          famSessions.find((s) => s.status === 'active') ??
          famSessions.find((s) => s.status === 'revealed' || s.status === 'submitted') ??
          famSessions[0] ??
          null
        const solvedHist = existingHistory.filter((h) => h.familyId === fam.id && h.isCorrect)
        const refreshedTitle =
          latest && catalogById.has(latest.mysteryId) && !ETHIOPIC_SCRIPT_RE.test(latest.briefingSnapshot.title)
            ? catalogById.get(latest.mysteryId)!.title
            : latest?.briefingSnapshot.title ?? null
        batch.set(doc(db, 'mysteryCampusBoard', fam.id), {
          id: fam.id,
          familyId: fam.id,
          familyName: fam.name,
          activeSessionId: latest?.id ?? null,
          activeWeekNumber: latest?.weekNumber ?? null,
          activeMysteryTitle: refreshedTitle,
          activeCategory: latest?.briefingSnapshot.category ?? null,
          status: latest?.status ?? 'waiting',
          currentStage: latest?.currentStage ?? 1,
          sharedCluesCount: latest?.sharedCluesCount ?? 0,
          totalCluesCount: latest?.totalCluesCount ?? 0,
          solvedCount: solvedHist.length,
          lastSolvedTitle: solvedHist[0]?.mysteryTitle ?? null,
          cheerCount: 0,
          updatedAt: serverTimestamp(),
        })
      }
      await batch.commit()
    }
  }

  // Ensure the welcome message on the Campus Fellowship Wall is present and in authentic Amharic
  const cheerId = 'cheer_season1_welcome'
  const existingCheer = await getDoc(doc(db, 'mysteryCampusCheers', cheerId))
  if (
    !existingCheer.exists() ||
    !ETHIOPIC_SCRIPT_RE.test(String(existingCheer.data()?.message ?? ''))
  ) {
    const batch = writeBatch(db)
    batch.set(
      doc(db, 'mysteryCampusCheers', cheerId),
      {
        id: cheerId,
        fromFamilyId: 'department',
        fromFamilyName: 'ፍቅር ማካፈል ዲፓርትመንት',
        fromMemberId: null,
        fromMemberName: actor.displayName || 'የዲፓርትመንት መሪ',
        toFamilyId: 'all',
        toFamilyName: 'ለሁሉም የፍቅር ማካፈል ቤተሰቦች',
        kind: 'prayer',
        message:
          'የምዕራፍ 1 የቤተሰብ ሚስጥር ጨዋታ ተጀምሯል! ፍንጫችሁን አጋርታችሁ አብራችሁ ፍቱት — ሌሎች ቤተሰቦችንም አበረታቱ!',
        createdAt: existingCheer.exists()
          ? existingCheer.data()?.createdAt ?? serverTimestamp()
          : serverTimestamp(),
      },
      { merge: true },
    )
    await batch.commit()
  }

  return { seededCount, launchedCount }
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
 * Atomically creates the frozen session, code-keyed private clue docs, locked solution document,
 * and updates the family's Campus Mystery Hall card.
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
    participants: Array<{ memberId: string; fullName: string; memberCode?: string | null }>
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
    participants: payload.participants.map((p) => ({ memberId: p.memberId, fullName: p.fullName })),
    weekNumber: payload.weekNumber,
    extraContext: {
      fallbackClue: payload.mystery.fallbackClue,
      investigationLeads: payload.mystery.investigationLeads,
      stageNotes: payload.mystery.stageNotes,
      setting: payload.mystery.setting,
      centralQuestion: payload.mystery.centralQuestion,
    },
  })

  const codeByMemberId = new Map<string, string>()
  for (const p of payload.participants) {
    if (p.memberCode && /^[0-9]{3}$/.test(p.memberCode)) {
      codeByMemberId.set(p.memberId, p.memberCode)
    }
  }

  let existingBoard: DocumentData | null = null
  try {
    const existingBoardSnap = await getDoc(doc(db, 'mysteryCampusBoard', payload.family.id))
    existingBoard = existingBoardSnap.exists() ? existingBoardSnap.data() : null
  } catch (probeErr) {
    if (!isOfflineOrUnavailableError(probeErr)) {
      throw probeErr
    }
  }
  const solvedCount = payload.existingHistory.filter(
    (h) => h.familyId === payload.family.id && h.isCorrect,
  ).length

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

  // Private clue assignment documents keyed by `mc_{3DigitCode}_{slotIdx}` when memberCode exists
  const slotCounterByCode = new Map<string, number>()
  plan.assignments.forEach((item, idx) => {
    const memberCode = item.assignedMemberId ? codeByMemberId.get(item.assignedMemberId) ?? null : null
    let clueDocId = `clue_${idx + 1}`
    if (memberCode) {
      const slot = slotCounterByCode.get(memberCode) ?? 0
      slotCounterByCode.set(memberCode, slot + 1)
      clueDocId = `mc_${memberCode}_${slot}`
    }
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
      assignedMemberCode: memberCode,
      assignedMemberName: item.assignedMemberName,
      assignedRole: item.assignedRole,
      isFallbackClue: item.isFallbackClue,
      isSharedWithFamily: false,
      discussed: false,
      sharedNote: '',
      updatedAt: serverTimestamp(),
    })
  })

  // Update spoiler-free Campus Mystery Hall card for this family
  batch.set(doc(db, 'mysteryCampusBoard', payload.family.id), {
    id: payload.family.id,
    familyId: payload.family.id,
    familyName: payload.family.name,
    activeSessionId: sessionId,
    activeWeekNumber: payload.weekNumber,
    activeMysteryTitle: payload.mystery.title,
    activeCategory: payload.mystery.category,
    status: payload.startImmediately ? 'active' : 'scheduled',
    currentStage: 1,
    sharedCluesCount: 0,
    totalCluesCount: plan.assignments.length,
    solvedCount: Math.max(Number(existingBoard?.solvedCount ?? 0), solvedCount),
    lastSolvedTitle: existingBoard?.lastSolvedTitle ?? null,
    cheerCount: Number(existingBoard?.cheerCount ?? 0),
    updatedAt: serverTimestamp(),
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

/**
 * 1-Click All-Family Weekly Launcher:
 * Supports BOTH "Same Mystery for All Families" AND "Different Unique Mystery per Family".
 */
export async function launchWeeklyMysteryForAllFamilies(
  actor: ActorInfo,
  payload: {
    season: MysterySeasonDoc
    families: FamilyDoc[]
    members: MemberDoc[]
    library: MysteryDefinition[]
    existingSessions: MysterySessionDoc[]
    existingHistory: MysteryHistoryDoc[]
    weekNumber: number
    meetingDate: string
    mode: MysteryDistributionMode
    sameMysteryId?: string
    startImmediately: boolean
  },
): Promise<{ launchedCount: number; skippedFamilies: string[] }> {
  const activeFamilies = payload.families.filter((f) => f.status === 'active')
  const publishedPool = payload.library
    .filter((m) => m.seasonNumber === payload.season.seasonNumber && m.status === 'published')
    .sort((a, b) => a.weekSuggestion - b.weekSuggestion)

  const sameMystery = payload.sameMysteryId
    ? publishedPool.find((m) => m.id === payload.sameMysteryId) ?? publishedPool[0]
    : publishedPool.find((m) => m.weekSuggestion === payload.weekNumber) ?? publishedPool[0]

  const pickedInThisBatch = new Set<string>()
  let launchedCount = 0
  const skippedFamilies: string[] = []
  const workingSessions = [...payload.existingSessions]

  for (const family of activeFamilies) {
    let chosen: MysteryDefinition | null = null
    if (payload.mode === 'same-for-all') {
      chosen = sameMystery ?? null
    } else {
      // Pick an unplayed mystery for this family that hasn't been picked for another family in this batch
      const nonBatchPool = publishedPool.filter((m) => !pickedInThisBatch.has(m.id))
      chosen =
        selectNextUnusedMysteryForFamily({
          familyId: family.id,
          seasonId: payload.season.id,
          seasonNumber: payload.season.seasonNumber,
          catalog: nonBatchPool.length > 0 ? nonBatchPool : publishedPool,
          sessions: workingSessions,
          history: payload.existingHistory,
        }) ??
        selectNextUnusedMysteryForFamily({
          familyId: family.id,
          seasonId: payload.season.id,
          seasonNumber: payload.season.seasonNumber,
          catalog: publishedPool,
          sessions: workingSessions,
          history: payload.existingHistory,
        })
    }

    if (!chosen) {
      skippedFamilies.push(family.name)
      continue
    }

    const check = canAssignMysteryToFamily({
      mysteryId: chosen.id,
      familyId: family.id,
      seasonId: payload.season.id,
      sessions: workingSessions,
      history: payload.existingHistory,
      weekNumber: payload.weekNumber,
    })
    if (!check.allowed) {
      skippedFamilies.push(family.name)
      continue
    }

    const familyParticipants = payload.members
      .filter((m) => m.status === 'active' && m.familyId === family.id)
      .map((m) => ({
        memberId: m.id,
        fullName: m.fullName,
        memberCode: m.memberCode ?? null,
      }))

    const createdId = await scheduleMysterySessionRecord(actor, {
      season: payload.season,
      family,
      mystery: chosen,
      weekNumber: payload.weekNumber,
      meetingDate: payload.meetingDate,
      startImmediately: payload.startImmediately,
      participants: familyParticipants,
      existingSessions: workingSessions,
      existingHistory: payload.existingHistory,
    })

    pickedInThisBatch.add(chosen.id)
    launchedCount += 1
    workingSessions.push({
      id: createdId,
      seasonId: payload.season.id,
      seasonNumber: payload.season.seasonNumber,
      weekNumber: payload.weekNumber,
      mysteryId: chosen.id,
      contentVersion: chosen.version,
      familyId: family.id,
      familyName: family.name,
      meetingDate: payload.meetingDate,
      status: payload.startImmediately ? 'active' : 'scheduled',
      currentStage: 1,
      unlockedHintLevel: 0,
      representativeMemberId: null,
      representativeName: null,
      participantMemberIds: familyParticipants.map((p) => p.memberId),
      totalCluesCount: chosen.clues.length,
      sharedCluesCount: 0,
      answerSalt: '',
      acceptedAnswerHashes: [],
      briefingSnapshot: buildFrozenBriefingSnapshot(chosen),
      submittedAt: null,
      submittedByUid: null,
      submittedByName: null,
      submittedAnswerDisplay: null,
      submittedExplanation: null,
      isCorrect: null,
      revealedAt: null,
      completedAt: null,
      createdAt: new Date().toISOString(),
      createdBy: actor.uid,
      updatedAt: new Date().toISOString(),
    })
  }

  return { launchedCount, skippedFamilies }
}

async function syncCampusBoardProgress(
  familyId: string,
  patch: Partial<{
    status: MysteryCampusFamilyCardDoc['status']
    currentStage: InvestigationStage
    sharedCluesCount: number
    totalCluesCount: number
    solvedIncrement: boolean
    lastSolvedTitle: string
  }>,
  actorProof?: PortalActorProof,
): Promise<void> {
  try {
    const boardRef = doc(db, 'mysteryCampusBoard', familyId)
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(boardRef)
      if (!snap.exists()) return
      const cur = snap.data()
      const nextSolved = patch.solvedIncrement
        ? Number(cur.solvedCount ?? 0) + 1
        : Number(cur.solvedCount ?? 0)
      tx.update(boardRef, {
        status: patch.status ?? cur.status,
        currentStage: patch.currentStage ?? cur.currentStage,
        sharedCluesCount: patch.sharedCluesCount ?? cur.sharedCluesCount,
        ...(patch.totalCluesCount !== undefined ? { totalCluesCount: patch.totalCluesCount } : {}),
        solvedCount: nextSolved,
        lastSolvedTitle: patch.lastSolvedTitle ?? cur.lastSolvedTitle ?? null,
        ...(actorProof?.memberCode ? { actorMemberCode: actorProof.memberCode } : {}),
        ...(actorProof?.memberId ? { actorMemberId: actorProof.memberId } : {}),
        updatedAt: serverTimestamp(),
      })
    })
  } catch {
    // Non-blocking Campus Hall mirror sync
  }
}

export async function updateMysterySessionStatusRecord(
  sessionId: string,
  status: MysterySessionDoc['status'],
  familyId?: string,
): Promise<void> {
  const batch = writeBatch(db)
  batch.update(doc(db, 'mysterySessions', sessionId), {
    status,
    updatedAt: serverTimestamp(),
  })
  await batch.commit()
  if (familyId) {
    await syncCampusBoardProgress(familyId, { status })
  }
}

export async function advanceMysterySessionStageRecord(
  sessionId: string,
  nextStage: InvestigationStage,
  familyId?: string,
  actorProof?: PortalActorProof,
): Promise<void> {
  let updatedStage: InvestigationStage | null = null
  let resolvedFamilyId = familyId ?? ''

  await runTransaction(db, async (tx) => {
    const sessionRef = doc(db, 'mysterySessions', sessionId)
    const snap = await tx.get(sessionRef)
    if (!snap.exists()) return
    const data = snap.data()
    resolvedFamilyId = String(data.familyId ?? resolvedFamilyId)
    if (data.status !== 'active') return
    const currentStage = Number(data.currentStage ?? 1)
    if (currentStage >= nextStage || currentStage >= 4) {
      // Already unlocked/advanced by another teammate at the same table — treat as idempotent success.
      return
    }
    const targetStage = Math.min(4, currentStage + 1) as InvestigationStage
    updatedStage = targetStage
    tx.update(sessionRef, {
      currentStage: targetStage,
      ...(actorProof?.memberCode ? { lastActorMemberCode: actorProof.memberCode } : {}),
      ...(actorProof?.memberId ? { lastActorMemberId: actorProof.memberId } : {}),
      updatedAt: serverTimestamp(),
    })
  })

  if (resolvedFamilyId && updatedStage !== null) {
    await syncCampusBoardProgress(resolvedFamilyId, { currentStage: updatedStage }, actorProof)
  }
}

export async function unlockMysterySessionHintRecord(
  sessionId: string,
  nextLevel: 1 | 2 | 3,
  actorProof?: PortalActorProof,
): Promise<void> {
  await runTransaction(db, async (tx) => {
    const sessionRef = doc(db, 'mysterySessions', sessionId)
    const snap = await tx.get(sessionRef)
    if (!snap.exists()) return
    const data = snap.data()
    if (data.status !== 'active') return
    const currentLevel = Number(data.unlockedHintLevel ?? 0)
    if (currentLevel >= nextLevel || currentLevel >= 3) {
      // Already unlocked by another teammate — idempotent no-op avoids PERMISSION_DENIED race.
      return
    }
    const targetLevel = Math.min(3, currentLevel + 1) as 1 | 2 | 3
    tx.update(sessionRef, {
      unlockedHintLevel: targetLevel,
      ...(actorProof?.memberCode ? { lastActorMemberCode: actorProof.memberCode } : {}),
      ...(actorProof?.memberId ? { lastActorMemberId: actorProof.memberId } : {}),
      updatedAt: serverTimestamp(),
    })
  })
}

export async function shareOwnClueRecord(params: {
  sessionId: string
  familyId?: string
  clueId: string
  sharedNote: string
  discussed: boolean
  actorProof?: PortalActorProof
}): Promise<void> {
  let nextSharedCount: number | null = null
  let resolvedFamilyId = params.familyId ?? ''
  await runTransaction(db, async (tx) => {
    const clueRef = doc(db, 'mysterySessions', params.sessionId, 'clues', params.clueId)
    const sessionRef = doc(db, 'mysterySessions', params.sessionId)
    const [clueSnap, sessionSnap] = await Promise.all([tx.get(clueRef), tx.get(sessionRef)])
    if (!clueSnap.exists() || !sessionSnap.exists()) {
      throw new Error('Mystery clue or session no longer exists.')
    }
    resolvedFamilyId = String(sessionSnap.data().familyId ?? resolvedFamilyId)
    const wasShared = Boolean(clueSnap.data().isSharedWithFamily)
    tx.update(clueRef, {
      isSharedWithFamily: true,
      discussed: params.discussed,
      sharedNote: params.sharedNote.slice(0, 400),
      ...(params.actorProof?.memberCode ? { actorMemberCode: params.actorProof.memberCode } : {}),
      updatedAt: serverTimestamp(),
    })
    if (!wasShared) {
      const prevCount = Number(sessionSnap.data().sharedCluesCount ?? 0)
      nextSharedCount = prevCount + 1
      tx.update(sessionRef, {
        sharedCluesCount: nextSharedCount,
        ...(params.actorProof?.memberCode
          ? { lastActorMemberCode: params.actorProof.memberCode }
          : {}),
        ...(params.actorProof?.memberId ? { lastActorMemberId: params.actorProof.memberId } : {}),
        updatedAt: serverTimestamp(),
      })
    }
  })

  if (resolvedFamilyId && nextSharedCount !== null) {
    await syncCampusBoardProgress(
      resolvedFamilyId,
      { sharedCluesCount: nextSharedCount },
      params.actorProof,
    )
  }
}

export async function addMysteryContributionRecord(params: {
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
}): Promise<void> {
  const id = makeId('contrib')
  const batch = writeBatch(db)
  batch.set(doc(db, 'mysterySessions', params.sessionId, 'contributions', id), {
    id,
    sessionId: params.sessionId,
    familyId: params.familyId,
    authorUid: params.authorUid,
    authorMemberId: params.authorMemberId,
    ...(params.authorMemberCode ? { authorMemberCode: params.authorMemberCode } : {}),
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
 * Sends a spoiler-free Christian encouragement, prayer note, or celebration to the Campus Mystery Hall.
 */
export async function sendCampusCheerRecord(params: {
  fromFamilyId: string
  fromFamilyName: string
  fromMemberId: string | null
  fromMemberCode?: string | null
  fromMemberName: string
  toFamilyId: string
  toFamilyName: string
  kind: MysteryCampusCheerKind
  message: string
}): Promise<void> {
  const cheerId = makeId('cheer')
  const batch = writeBatch(db)
  batch.set(doc(db, 'mysteryCampusCheers', cheerId), {
    id: cheerId,
    fromFamilyId: params.fromFamilyId,
    fromFamilyName: params.fromFamilyName,
    fromMemberId: params.fromMemberId,
    ...(params.fromMemberCode ? { fromMemberCode: params.fromMemberCode } : {}),
    fromMemberName: params.fromMemberName,
    toFamilyId: params.toFamilyId,
    toFamilyName: params.toFamilyName,
    kind: params.kind,
    message: params.message.trim().slice(0, 240),
    createdAt: serverTimestamp(),
  })
  await batch.commit()

  if (params.toFamilyId !== 'all') {
    try {
      const boardRef = doc(db, 'mysteryCampusBoard', params.toFamilyId)
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(boardRef)
        if (!snap.exists()) return
        tx.update(boardRef, {
          cheerCount: Number(snap.data().cheerCount ?? 0) + 1,
          ...(params.fromMemberCode ? { actorMemberCode: params.fromMemberCode } : {}),
          ...(params.fromMemberId ? { actorMemberId: params.fromMemberId } : {}),
          updatedAt: serverTimestamp(),
        })
      })
    } catch {
      // Non-blocking cheer counter increment
    }
  }
}

/**
 * Atomic, duplicate-proof collective answer submission.
 * Works for Google-auth representatives/parents AND verified 3-digit Member Portal players.
 */
export async function submitOfficialMysteryAnswerRecord(params: {
  session: MysterySessionDoc
  actorUid: string
  actorMemberId: string | null
  actorMemberCode?: string | null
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
      ...(params.actorMemberCode ? { submittedByMemberCode: params.actorMemberCode } : {}),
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
      ...(params.actorMemberCode ? { lastActorMemberCode: params.actorMemberCode } : {}),
      ...(params.actorMemberId ? { lastActorMemberId: params.actorMemberId } : {}),
      updatedAt: serverTimestamp(),
    })
  })

  await syncCampusBoardProgress(
    params.session.familyId,
    {
      status: 'revealed',
      solvedIncrement: evaluation.isCorrect,
      lastSolvedTitle: evaluation.isCorrect ? params.session.briefingSnapshot.title : undefined,
    },
    { memberCode: params.actorMemberCode, memberId: params.actorMemberId },
  )

  return { isCorrect: evaluation.isCorrect }
}

export async function authorizeMysteryRevealRecord(
  sessionId: string,
  familyId?: string,
): Promise<void> {
  const batch = writeBatch(db)
  batch.update(doc(db, 'mysterySessions', sessionId), {
    status: 'revealed',
    revealedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  })
  await batch.commit()
  if (familyId) {
    await syncCampusBoardProgress(familyId, { status: 'revealed' })
  }
}

/**
 * Completes a revealed session and writes an immutable `mysteryHistory/{sessionId}` record.
 * Strictly NEVER writes to `pointTransactions`.
 */
export async function completeMysterySessionRecord(
  sessionId: string,
  actorProof?: PortalActorProof,
): Promise<void> {
  let resolvedFamilyId = ''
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
    resolvedFamilyId = String(s.familyId ?? '')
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
      familyId: resolvedFamilyId,
      familyName: String(s.familyName ?? ''),
      meetingDate: String(s.meetingDate ?? ''),
      isCorrect: Boolean(s.isCorrect),
      hintsUsed: Number(s.unlockedHintLevel ?? 0),
      participantCount: Array.isArray(s.participantMemberIds) ? s.participantMemberIds.length : 0,
      cluesSharedCount: Number(s.sharedCluesCount ?? 0),
      submittedAnswerDisplay: String(s.submittedAnswerDisplay ?? 'Leader reveal'),
      correctAnswerDisplay: correctDisplay,
      ...(actorProof?.memberCode ? { completedByMemberCode: actorProof.memberCode } : {}),
      ...(actorProof?.memberId ? { completedByMemberId: actorProof.memberId } : {}),
      completedAt: serverTimestamp(),
    })

    tx.update(sessionRef, {
      status: 'completed',
      completedAt: serverTimestamp(),
      ...(actorProof?.memberCode ? { lastActorMemberCode: actorProof.memberCode } : {}),
      ...(actorProof?.memberId ? { lastActorMemberId: actorProof.memberId } : {}),
      updatedAt: serverTimestamp(),
    })
  })

  if (resolvedFamilyId) {
    await syncCampusBoardProgress(resolvedFamilyId, { status: 'completed' }, actorProof)
  }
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
  let familyId = params.existingClue.familyId
  let nextSharedCount: number | null = null
  await runTransaction(db, async (tx) => {
    const clueRef = doc(db, 'mysterySessions', params.sessionId, 'clues', params.clueId)
    const sessionRef = doc(db, 'mysterySessions', params.sessionId)
    const [clueSnap, sessionSnap] = await Promise.all([tx.get(clueRef), tx.get(sessionRef)])
    if (!clueSnap.exists() || !sessionSnap.exists()) return
    familyId = String(sessionSnap.data().familyId ?? familyId)
    const wasShared = Boolean(clueSnap.data().isSharedWithFamily)

    tx.update(clueRef, {
      assignedMemberId: updated.assignedMemberId,
      assignedMemberName: updated.assignedMemberName,
      isSharedWithFamily: updated.isSharedWithFamily,
      updatedAt: serverTimestamp(),
    })
    if (!wasShared && updated.isSharedWithFamily) {
      nextSharedCount = Number(sessionSnap.data().sharedCluesCount ?? 0) + 1
      tx.update(sessionRef, {
        sharedCluesCount: nextSharedCount,
        updatedAt: serverTimestamp(),
      })
    }
  })
  if (nextSharedCount !== null) {
    await syncCampusBoardProgress(familyId, { sharedCluesCount: nextSharedCount })
  }
}

export async function addLateMemberToSessionRecord(params: {
  session: MysterySessionDoc
  existingClues: MysteryClueAssignmentDoc[]
  member: { memberId: string; fullName: string; memberCode?: string | null }
}): Promise<void> {
  const lateDoc = buildLateEntryClueAssignment({
    sessionId: params.session.id,
    familyId: params.session.familyId,
    member: { memberId: params.member.memberId, fullName: params.member.fullName },
    existingAssignments: params.existingClues,
    fallbackClue: params.session.briefingSnapshot.fallbackClue,
    weekNumber: params.session.weekNumber,
    nowIso: new Date().toISOString(),
  })
  const clueDocId =
    params.member.memberCode && /^[0-9]{3}$/.test(params.member.memberCode)
      ? `mc_${params.member.memberCode}_0`
      : lateDoc.id

  let nextTotalClues: number | null = null
  await runTransaction(db, async (tx) => {
    const sessionRef = doc(db, 'mysterySessions', params.session.id)
    const clueRef = doc(db, 'mysterySessions', params.session.id, 'clues', clueDocId)
    const [sessionSnap, clueSnap] = await Promise.all([tx.get(sessionRef), tx.get(clueRef)])
    if (!sessionSnap.exists()) {
      throw new Error('Mystery session no longer exists.')
    }
    const sessionData = sessionSnap.data()
    const liveParticipants = Array.isArray(sessionData.participantMemberIds)
      ? sessionData.participantMemberIds.map(String)
      : []
    const nextParticipants = Array.from(new Set([...liveParticipants, params.member.memberId]))
    const currentTotal = Number(sessionData.totalCluesCount ?? params.session.totalCluesCount)
    nextTotalClues = clueSnap.exists() ? currentTotal : Math.min(30, currentTotal + 1)

    tx.set(clueRef, {
      ...lateDoc,
      id: clueDocId,
      assignedMemberCode: params.member.memberCode ?? null,
      updatedAt: serverTimestamp(),
    })
    tx.update(sessionRef, {
      participantMemberIds: nextParticipants,
      totalCluesCount: nextTotalClues,
      updatedAt: serverTimestamp(),
    })
  })

  if (nextTotalClues !== null) {
    await syncCampusBoardProgress(params.session.familyId, { totalCluesCount: nextTotalClues })
  }
}
