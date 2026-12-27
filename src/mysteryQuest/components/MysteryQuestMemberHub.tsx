import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  HelpCircle,
  History,
  Lock,
  Sparkles,
  Volume2,
  VolumeX,
  X,
  ArrowLeft,
} from 'lucide-react'
import {
  requestAiHeartReflection,
  requestAiMysteryNudge,
  type AiHeartReflectionResponse,
  type AiNudgeResponse,
} from '../aiMysteryClient'
import { SEASON_1_MYSTERIES } from '../catalog'
import {
  buildClueSharePayload,
  buildMysteryPieces,
  canShareOwnClue,
  computePieceSharingSnapshot,
} from '../clueSharing'
import { computeMemberHandshakeCode } from '../engine'
import {
  playCardFlipSound,
  playHotspotPing,
  playPieceLockSound,
  playSuspenseBuild,
  playTableUnlockChord,
  playTruthRevealChime,
} from '../gameAudio'
import { buildMeaningfulLessonDeck, NATURAL_DIFFICULTY_LABELS } from '../gameFlow'
import {
  computeFamilyStreak,
  getMemberPlayfulSpark,
  getNextWeekTeaser,
} from '../gamePsychology'
import { useMysteryBoardState } from '../hooks/useMysteryBoardState'
import {
  computeQuestGuideState,
  type QuestGuideActionKind,
  type QuestPhase,
} from '../questGuide'
import {
  hasSeenWarmup,
  HOST_MEETING_BEATS,
  markWarmupSeen,
  WARMUP_STORY,
} from '../warmupMystery'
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
} from '../types'
import { MeetupGatePanel } from './MeetupGatePanel'
import { MysteryHistoryView } from './MysteryHistoryView'
import { MysteryTableBoard } from './MysteryTableBoard'
import { MysteryTruthDeck } from './MysteryTruthDeck'
import { MysteryVisualStage } from './MysteryVisualStage'
import { QuestCoachStrip } from './QuestCoachStrip'
import { SecretClueEnvelope } from './SecretClueEnvelope'
import { WarmupTutorialCard } from './WarmupTutorialCard'

export type HubTab =
  | 'play'
  | 'briefing'
  | 'clue'
  | 'board'
  | 'submit'
  | 'reveal'
  | 'campus'
  | 'history'

export type MysteryQuestMemberHubProps = {
  familyId?: string
  familyName: string
  viewerMemberId: string | null
  viewerMemberCode?: string | null
  viewerName: string
  viewerIsFamilyParent: boolean
  viewerIsLeader: boolean
  familyMembers?: Array<{ memberId: string; fullName: string }>
  isPreviewMode?: boolean
  isInstantLocalMode?: boolean
  initialTab?: HubTab
  session: MysterySessionDoc | null
  clues: MysteryClueAssignmentDoc[]
  contributions: MysteryContributionDoc[]
  submission: MysteryOfficialSubmissionDoc | null
  solution: MysterySolutionDoc | null
  history: MysteryHistoryDoc[]
  campusBoard?: MysteryCampusFamilyCardDoc[]
  campusCheers?: MysteryCampusCheerDoc[]
  onBack?: () => void
  onShareClue?: (clueId: string, sharedNote: string, discussed: boolean) => Promise<void>
  onAddContribution?: (payload: {
    kind: MysteryContributionKind
    targetRef: string | null
    text: string
    isVoluntary: boolean
  }) => Promise<void>
  onAdvanceStage?: (nextStage: InvestigationStage) => Promise<void>
  onUnlockHint?: (nextLevel: 1 | 2 | 3) => Promise<void>
  onSubmitOfficialAnswer?: (payload: {
    rawAnswer: string
    displayAnswer: string
    reasoningNote: string
  }) => Promise<void>
  onCompleteSession?: () => Promise<void>
  onSendCampusCheer?: (payload: {
    toFamilyId: string
    toFamilyName: string
    kind: MysteryCampusCheerKind
    message: string
  }) => Promise<void>
}

function areCluesEquivalent(
  prev: readonly MysteryClueAssignmentDoc[],
  next: readonly MysteryClueAssignmentDoc[],
): boolean {
  if (prev === next) return true
  if (prev.length !== next.length) return false
  for (let i = 0; i < prev.length; i += 1) {
    const a = prev[i]
    const b = next[i]
    if (
      a.id !== b.id ||
      a.isSharedWithFamily !== b.isSharedWithFamily ||
      a.discussed !== b.discussed ||
      a.sharedNote !== b.sharedNote ||
      a.assignedMemberId !== b.assignedMemberId ||
      a.assignedMemberName !== b.assignedMemberName ||
      a.updatedAt !== b.updatedAt
    ) {
      return false
    }
  }
  return true
}

function areFamilyMembersEquivalent(
  prev: ReadonlyArray<{ memberId: string; fullName: string }> = [],
  next: ReadonlyArray<{ memberId: string; fullName: string }> = [],
): boolean {
  if (prev === next) return true
  if (prev.length !== next.length) return false
  for (let i = 0; i < prev.length; i += 1) {
    if (prev[i].memberId !== next[i].memberId || prev[i].fullName !== next[i].fullName) {
      return false
    }
  }
  return true
}

function areSessionsEquivalent(
  prev: MysterySessionDoc | null,
  next: MysterySessionDoc | null,
): boolean {
  if (prev === next) return true
  if (!prev || !next) return false
  return (
    prev.id === next.id &&
    prev.status === next.status &&
    prev.currentStage === next.currentStage &&
    prev.unlockedHintLevel === next.unlockedHintLevel &&
    prev.sharedCluesCount === next.sharedCluesCount &&
    prev.totalCluesCount === next.totalCluesCount &&
    prev.weekNumber === next.weekNumber &&
    prev.mysteryId === next.mysteryId &&
    prev.updatedAt === next.updatedAt
  )
}

function areMemberHubPropsEqual(
  prev: MysteryQuestMemberHubProps,
  next: MysteryQuestMemberHubProps,
): boolean {
  return (
    prev.familyId === next.familyId &&
    prev.familyName === next.familyName &&
    prev.viewerMemberId === next.viewerMemberId &&
    prev.viewerMemberCode === next.viewerMemberCode &&
    prev.viewerName === next.viewerName &&
    prev.viewerIsFamilyParent === next.viewerIsFamilyParent &&
    prev.viewerIsLeader === next.viewerIsLeader &&
    prev.isPreviewMode === next.isPreviewMode &&
    prev.isInstantLocalMode === next.isInstantLocalMode &&
    prev.initialTab === next.initialTab &&
    Boolean(prev.onBack) === Boolean(next.onBack) &&
    Boolean(prev.onShareClue) === Boolean(next.onShareClue) &&
    Boolean(prev.onAdvanceStage) === Boolean(next.onAdvanceStage) &&
    Boolean(prev.onUnlockHint) === Boolean(next.onUnlockHint) &&
    Boolean(prev.onSubmitOfficialAnswer) === Boolean(next.onSubmitOfficialAnswer) &&
    Boolean(prev.onCompleteSession) === Boolean(next.onCompleteSession) &&
    areSessionsEquivalent(prev.session, next.session) &&
    areCluesEquivalent(prev.clues, next.clues) &&
    areFamilyMembersEquivalent(prev.familyMembers, next.familyMembers) &&
    prev.solution?.sessionId === next.solution?.sessionId &&
    prev.solution?.solution.correctAnswerDisplay === next.solution?.solution.correctAnswerDisplay &&
    prev.history.length === next.history.length &&
    prev.history[0]?.id === next.history[0]?.id
  )
}

export const MysteryQuestMemberHub = memo(function MysteryQuestMemberHub({
  familyName,
  viewerMemberId,
  viewerName,
  viewerIsFamilyParent,
  viewerIsLeader,
  familyMembers = [],
  initialTab,
  session,
  clues,
  solution,
  history,
  onBack,
  onShareClue,
  onAdvanceStage,
  onUnlockHint,
  onSubmitOfficialAnswer,
  onCompleteSession,
}: MysteryQuestMemberHubProps) {
  const [showQuickGuide, setShowQuickGuide] = useState(false)
  const [showWarmup, setShowWarmup] = useState(false)
  const [warmupDismissed, setWarmupDismissed] = useState<boolean>(() => hasSeenWarmup())

  const {
    soundEnabled,
    toggleSound,
    boardState,
    suspectMarks,
    markClueUnsealed,
    recordInspectedLead,
    markPieceAssembled,
    togglePiece,
    toggleSuspect,
    toggleRescuedClue,
    toggleHeartCard,
    completeTutorial,
  } = useMysteryBoardState(session?.id, viewerMemberId)

  // Keep latest callbacks & volatile primitives in refs so child handlers remain referentially stable
  const callbacksRef = useRef({
    onBack,
    onShareClue,
    onAdvanceStage,
    onUnlockHint,
    onSubmitOfficialAnswer,
    onCompleteSession,
  })
  const soundEnabledRef = useRef(soundEnabled)

  useEffect(() => {
    callbacksRef.current = {
      onBack,
      onShareClue,
      onAdvanceStage,
      onUnlockHint,
      onSubmitOfficialAnswer,
      onCompleteSession,
    }
    soundEnabledRef.current = soundEnabled
  })

  const isRevealed = Boolean(
    session &&
      (session.status === 'revealed' ||
        session.status === 'completed' ||
        session.status === 'submitted'),
  )
  const isTableUnlocked = Boolean(session && (session.currentStage >= 2 || isRevealed))

  const [phase, setPhase] = useState<QuestPhase>(() => {
    if (initialTab === 'history') return 'history'
    if (!session) return 'history'
    if (isRevealed) return 'truth'
    if (isTableUnlocked && initialTab !== 'clue') return 'table'
    return 'clue'
  })

  // Physical Table Unlock & UI state
  const [showGatePanel, setShowGatePanel] = useState(false)
  const [busyAction, setBusyAction] = useState<string | null>(null)
  const [actionNotice, setActionNotice] = useState<string | null>(null)
  const [pendingShareClueIds, setPendingShareClueIds] = useState<Record<string, boolean>>({})
  const pendingShareRef = useRef<Record<string, boolean>>({})

  // Phase 2 & 3 AI & Curtain states
  const [showStandardHints, setShowStandardHints] = useState(false)
  const [showUnsealCurtain, setShowUnsealCurtain] = useState(false)
  const curtainTimerRef = useRef<number | null>(null)

  const [aiNudge, setAiNudge] = useState<AiNudgeResponse | null>(null)
  const [aiNudgeCount, setAiNudgeCount] = useState(0)
  const [aiNudgeLoading, setAiNudgeLoading] = useState(false)
  const [aiNudgeError, setAiNudgeError] = useState<string | null>(null)
  const aiNudgeHistoryRef = useRef<string[]>([])

  const [bonusQuestionIndex, setBonusQuestionIndex] = useState(0)
  const [aiReflection, setAiReflection] = useState<AiHeartReflectionResponse | null>(null)
  const [aiReflectionLoading, setAiReflectionLoading] = useState(false)
  const [aiReflectionError, setAiReflectionError] = useState<string | null>(null)

  const currentSessionId = session?.id ?? null
  useEffect(() => {
    setAiNudge(null)
    setAiNudgeCount(0)
    setAiNudgeError(null)
    aiNudgeHistoryRef.current = []
    setAiReflection(null)
    setAiReflectionError(null)
  }, [currentSessionId])

  const gameShellRef = useRef<HTMLDivElement | null>(null)
  const gateSectionRef = useRef<HTMLElement | null>(null)
  const hasMountedRef = useRef(false)

  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true
      return
    }
    gameShellRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [phase])

  useEffect(() => {
    return () => {
      if (curtainTimerRef.current !== null) {
        window.clearTimeout(curtainTimerRef.current)
      }
    }
  }, [])

  const prevRevealedRef = useRef(isRevealed)
  useEffect(() => {
    if (!prevRevealedRef.current && isRevealed && !showUnsealCurtain) {
      setPhase('truth')
    }
    prevRevealedRef.current = isRevealed
  }, [isRevealed, showUnsealCurtain])

  const myClues = useMemo(() => {
    if (!viewerMemberId) return []
    return clues.filter((c) => c.assignedMemberId === viewerMemberId)
  }, [clues, viewerMemberId])

  const myTableCode = useMemo(() => {
    if (!session || !viewerMemberId) return null
    return computeMemberHandshakeCode(session.id, viewerMemberId)
  }, [session, viewerMemberId])

  const participantMemberIds = useMemo(() => {
    const ids = new Set<string>()
    for (const m of familyMembers) if (m.memberId) ids.add(m.memberId)
    for (const c of clues) if (c.assignedMemberId) ids.add(c.assignedMemberId)
    if (viewerMemberId) ids.add(viewerMemberId)
    return Array.from(ids)
  }, [familyMembers, clues, viewerMemberId])

  const mysteryPieces = useMemo(
    () => buildMysteryPieces(clues, familyMembers),
    [clues, familyMembers],
  )

  const sharingSnapshot = useMemo(
    () =>
      computePieceSharingSnapshot({
        pieces: mysteryPieces,
        clues,
        assembledPieces: boardState.assembledPieces,
        rescuedClueIds: boardState.rescuedClueIds,
        viewerMemberId,
      }),
    [mysteryPieces, clues, boardState.assembledPieces, boardState.rescuedClueIds, viewerMemberId],
  )

  const myPieceEntry = useMemo(
    () => mysteryPieces.find((p) => p.memberId === viewerMemberId) ?? null,
    [mysteryPieces, viewerMemberId],
  )

  const mySpark = useMemo(
    () => getMemberPlayfulSpark(viewerMemberId ?? viewerName ?? 'member', session?.weekNumber ?? 1),
    [viewerMemberId, viewerName, session?.weekNumber],
  )

  const streak = useMemo(() => computeFamilyStreak(history), [history])

  const nextWeekTeaser = useMemo(
    () => (session ? getNextWeekTeaser(session.weekNumber, SEASON_1_MYSTERIES) : null),
    [session],
  )

  const lessonDeck = useMemo(
    () =>
      buildMeaningfulLessonDeck({
        solution,
        category: session?.briefingSnapshot.category ?? 'everyday-christian-values',
        weekNumber: session?.weekNumber ?? 1,
        bonusQuestionIndex,
      }),
    [solution, session?.briefingSnapshot.category, session?.weekNumber, bonusQuestionIndex],
  )

  const heartCards = useMemo(() => {
    const scripture = lessonDeck.find((c) => c.kind === 'scripture')
    const life = lessonDeck.find((c) => c.kind === 'life')
    const prayer = lessonDeck.find((c) => c.kind === 'prayer')
    const ordered = [scripture, life, prayer].filter((c): c is NonNullable<typeof c> => Boolean(c))
    const labels = ['1 · የእግዚአብሔር ቃል', '2 · የልብ ውይይት', '3 · የሳምንቱ እርምጃና ጸሎት']
    return ordered.map((card, idx) => ({
      ...card,
      badge: labels[idx] ?? card.badge,
    }))
  }, [lessonDeck])

  const canFacilitate = viewerIsFamilyParent || viewerIsLeader
  const { assembledCount, totalPieces } = sharingSnapshot
  const suspects = useMemo(
    () => session?.briefingSnapshot.investigationLeads ?? [],
    [session?.briefingSnapshot.investigationLeads],
  )
  const unlockedHints = session?.unlockedHintLevel ?? 0
  const settingLabel = session
    ? `${session.briefingSnapshot.setting} · ${NATURAL_DIFFICULTY_LABELS[session.briefingSnapshot.difficulty]}`
    : ''

  const questGuide = useMemo(() => {
    if (!session) return null
    const markedSuspectsCount = suspects.filter(
      (s) => (suspectMarks[s.id] ?? 'unknown') !== 'unknown',
    ).length
    const suspectFocusCount = suspects.filter((s) => suspectMarks[s.id] === 'suspect').length
    const clearedCount = suspects.filter((s) => suspectMarks[s.id] === 'cleared').length
    const openedHeartCardsCount = heartCards.filter((c) =>
      Boolean(boardState.flippedCards[c.id]),
    ).length

    return computeQuestGuideState({
      phase,
      sessionStatus: session.status,
      isTableUnlocked,
      isRevealed,
      hasUnsealedClue: boardState.hasUnsealedClue,
      hasPersonalClues: myClues.length > 0,
      inspectedHotspotCount: boardState.inspectedLeadIds.length,
      totalHotspots: suspects.length,
      assembledCount,
      totalPieces,
      markedSuspectsCount,
      suspectFocusCount,
      clearedCount,
      unlockedHints,
      hasAiNudge: Boolean(aiNudge),
      openedHeartCardsCount,
      totalHeartCards: heartCards.length,
    })
  }, [
    session,
    suspects,
    suspectMarks,
    heartCards,
    boardState.flippedCards,
    boardState.hasUnsealedClue,
    boardState.inspectedLeadIds.length,
    phase,
    isTableUnlocked,
    isRevealed,
    myClues.length,
    assembledCount,
    totalPieces,
    unlockedHints,
    aiNudge,
  ])

  const handleOpenTableWithHandshake = useCallback(async () => {
    const advanceStage = callbacksRef.current.onAdvanceStage
    if (!session || !advanceStage) return
    setBusyAction('unlock-handshake')
    try {
      await advanceStage(2)
      playTableUnlockChord(soundEnabledRef.current)
      setShowGatePanel(false)
      setPhase('table')
    } finally {
      setBusyAction(null)
    }
  }, [session])

  const handleOpenTableAsFacilitator = useCallback(async () => {
    const advanceStage = callbacksRef.current.onAdvanceStage
    if (!session || !advanceStage) return
    setBusyAction('unlock-table')
    try {
      await advanceStage(2)
      playTableUnlockChord(soundEnabledRef.current)
      setShowGatePanel(false)
      setPhase('table')
    } finally {
      setBusyAction(null)
    }
  }, [session])

  const handleShareOwnClue = useCallback(
    async (clueId: string, sharedNote = '') => {
      const shareFn = callbacksRef.current.onShareClue
      if (!shareFn) return
      const target = clues.find((c) => c.id === clueId) ?? null
      if (
        !canShareOwnClue({
          clue: target,
          viewerMemberId,
          isTableUnlocked,
          pendingClueIds: pendingShareRef.current,
        })
      ) {
        return
      }
      pendingShareRef.current = { ...pendingShareRef.current, [clueId]: true }
      setPendingShareClueIds(pendingShareRef.current)
      setActionNotice(null)
      try {
        const payload = buildClueSharePayload({ clueId, note: sharedNote, discussed: true })
        await shareFn(payload.clueId, payload.sharedNote, payload.discussed)
        if (viewerMemberId) {
          markPieceAssembled(viewerMemberId)
        }
        playPieceLockSound(soundEnabledRef.current)
      } catch (err) {
        setActionNotice(err instanceof Error ? err.message : 'ፍንጩን ለቤተሰቡ ማጋራት አልተቻለም።')
      } finally {
        const nextPending = { ...pendingShareRef.current }
        delete nextPending[clueId]
        pendingShareRef.current = nextPending
        setPendingShareClueIds(nextPending)
      }
    },
    [clues, viewerMemberId, isTableUnlocked, markPieceAssembled],
  )

  const handleRevealHint = useCallback(async (nextLevel: 1 | 2 | 3) => {
    const unlockFn = callbacksRef.current.onUnlockHint
    if (!unlockFn) return
    setBusyAction(`hint-${nextLevel}`)
    setActionNotice(null)
    try {
      await unlockFn(nextLevel)
      playCardFlipSound(soundEnabledRef.current)
    } catch (err) {
      setActionNotice(err instanceof Error ? err.message : 'ፍንጩን መክፈት አልተቻለም።')
    } finally {
      setBusyAction(null)
    }
  }, [])

  const handleRequestAiNudge = useCallback(async () => {
    if (!session || aiNudgeLoading) return
    setAiNudgeLoading(true)
    setAiNudgeError(null)
    try {
      const revealedClues = mysteryPieces
        .filter((p) => p.clue && (boardState.assembledPieces[p.memberId] || p.clue.isSharedWithFamily))
        .map((p) => ({
          label: `${p.name} — ${p.clue!.title}`,
          text: p.clue!.content,
        }))

      const activeSuspects = suspects
        .filter((l) => boardState.suspectMarks[l.id] !== 'cleared')
        .map((l) => l.name)

      const res = await requestAiMysteryNudge({
        mysteryTitle: session.briefingSnapshot.title,
        setting: session.briefingSnapshot.setting,
        centralQuestion: session.briefingSnapshot.centralQuestion,
        revealedClues,
        suspects: activeSuspects.length > 0 ? activeSuspects : suspects.map((l) => l.name),
        nudgeNumber: aiNudgeCount + 1,
        previousQuestions: aiNudgeHistoryRef.current,
      })
      aiNudgeHistoryRef.current = [...aiNudgeHistoryRef.current, res.nudgeQuestion].slice(-5)
      setAiNudge(res)
      setAiNudgeCount((c) => c + 1)
      playCardFlipSound(soundEnabledRef.current)
    } catch (err) {
      setAiNudgeError(err instanceof Error ? err.message : 'የAI አስተባባሪን ማግኘት አልተቻለም።')
    } finally {
      setAiNudgeLoading(false)
    }
  }, [
    session,
    aiNudgeLoading,
    mysteryPieces,
    boardState.assembledPieces,
    boardState.suspectMarks,
    suspects,
    aiNudgeCount,
  ])

  const handleRevealTruthTogether = useCallback(async () => {
    const submitFn = callbacksRef.current.onSubmitOfficialAnswer
    const advanceFn = callbacksRef.current.onAdvanceStage
    if (!submitFn || !session) return
    setBusyAction('reveal-truth')
    setActionNotice(null)
    playSuspenseBuild(soundEnabledRef.current)
    setShowUnsealCurtain(true)
    const revealStart = Date.now()

    try {
      await submitFn({
        rawAnswer: 'IN_PERSON_FAMILY_DISCUSSION',
        displayAnswer: 'የቤተሰብ የቃል ውይይት',
        reasoningNote: 'በአካል ተገናኝተን ተነጋግረን እውነቱን ገልጠናል።',
      })
      if (advanceFn && session.currentStage < 4) {
        try {
          await advanceFn(4)
        } catch {
          // Reveal already succeeded
        }
      }
      const elapsed = Date.now() - revealStart
      const remaining = Math.max(0, 760 - elapsed)
      curtainTimerRef.current = window.setTimeout(() => {
        playTruthRevealChime(soundEnabledRef.current)
        setShowUnsealCurtain(false)
        setPhase('truth')
      }, remaining)
    } catch (err) {
      setShowUnsealCurtain(false)
      setActionNotice(err instanceof Error ? err.message : 'እውነቱን መግለጥ አልተቻለም።')
    } finally {
      setBusyAction(null)
    }
  }, [session])

  const handleFinalizeSession = useCallback(async () => {
    const completeFn = callbacksRef.current.onCompleteSession
    if (!completeFn || !session || session.status === 'completed') return
    setBusyAction('complete-session')
    setActionNotice(null)
    try {
      await completeFn()
      completeTutorial()
      playTruthRevealChime(soundEnabledRef.current)
      setActionNotice('የሳምንቱ ሚስጥር በቤተሰብ ታሪክ ውስጥ በተሳካ ሁኔታ ተመዝግቧል!')
    } catch (err) {
      setActionNotice(err instanceof Error ? err.message : 'ሚስጥሩን መመዝገብ አልተቻለም።')
    } finally {
      setBusyAction(null)
    }
  }, [session, completeTutorial])

  const handleRequestAiReflection = useCallback(async () => {
    if (!session || aiReflectionLoading) return
    setAiReflectionLoading(true)
    setAiReflectionError(null)
    try {
      const res = await requestAiHeartReflection({
        mysteryTitle: session.briefingSnapshot.title,
        lesson: solution?.solution.keyLessons[0] ?? session.briefingSnapshot.centralQuestion,
        scriptureRef: solution?.solution.scriptureReferences[0]?.reference ?? 'ምሳሌ 18:13',
        familyName,
      })
      setAiReflection(res)
      playCardFlipSound(soundEnabledRef.current)
    } catch (err) {
      setAiReflectionError(err instanceof Error ? err.message : 'አዲስ የAI ጥያቄ ማምጣት አልተቻለም።')
    } finally {
      setAiReflectionLoading(false)
    }
  }, [session, aiReflectionLoading, solution, familyName])

  const handleNavPhase = useCallback(
    (target: QuestPhase) => {
      if (target === 'table' && !isTableUnlocked) {
        playHotspotPing(soundEnabledRef.current)
        setPhase('clue')
        setShowGatePanel(true)
        window.setTimeout(() => {
          gateSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
        }, 80)
        return
      }
      if (target === 'truth' && !isRevealed) return
      playHotspotPing(soundEnabledRef.current)
      setPhase(target)
    },
    [isTableUnlocked, isRevealed],
  )

  const handlePing = useCallback(() => {
    playHotspotPing(soundEnabledRef.current)
  }, [])

  const handleToggleGatePanel = useCallback(() => {
    setShowGatePanel((prev) => !prev)
  }, [])

  const handleEnterTable = useCallback(() => {
    setPhase('table')
  }, [])

  const handleGoToTruth = useCallback(() => {
    setPhase('truth')
  }, [])

  const handleNextQuestion = useCallback(() => {
    playCardFlipSound(soundEnabledRef.current)
    setBonusQuestionIndex((i) => i + 1)
  }, [])

  const handleReturnFromHistory = useCallback(() => {
    setPhase(isRevealed ? 'truth' : isTableUnlocked ? 'table' : 'clue')
  }, [isRevealed, isTableUnlocked])

  const handleOpenWarmup = useCallback(() => {
    playHotspotPing(soundEnabledRef.current)
    setShowQuickGuide(false)
    setShowWarmup(true)
    window.setTimeout(() => {
      document
        .querySelector('[data-testid="mq-warmup-card"]')
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }, 60)
  }, [])

  const handleSkipWarmup = useCallback(() => {
    markWarmupSeen()
    setWarmupDismissed(true)
    setShowWarmup(false)
  }, [])

  const handleCompleteWarmup = useCallback(() => {
    markWarmupSeen()
    setWarmupDismissed(true)
    setShowWarmup(false)
    window.setTimeout(() => {
      document
        .querySelector('[data-testid="mq-visual-stage"], [data-testid="mq-pieces-board"]')
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }, 80)
  }, [])

  const handleCoachAction = useCallback(
    (actionKind: QuestGuideActionKind) => {
      playHotspotPing(soundEnabledRef.current)
      const scrollToSelector = (selector: string, block: ScrollLogicalPosition = 'center') => {
        const el = document.querySelector(selector)
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block })
        }
      }

      switch (actionKind) {
        case 'scroll-clue':
          scrollToSelector(
            '[data-testid="mq-sealed-envelope"], [data-testid="mq-personal-clue-card"]',
          )
          break
        case 'scroll-scene':
          scrollToSelector('[data-testid="mq-visual-stage"]', 'start')
          break
        case 'open-gate':
          setShowGatePanel(true)
          window.setTimeout(() => {
            gateSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
          }, 80)
          break
        case 'enter-table':
          setPhase('table')
          break
        case 'scroll-pieces':
          scrollToSelector('[data-testid="mq-pieces-board"]')
          break
        case 'scroll-suspects':
          scrollToSelector('[data-testid="mq-suspect-board"]')
          break
        case 'open-hints':
          setShowStandardHints(true)
          window.setTimeout(() => {
            scrollToSelector('[data-testid="mq-ai-gm-card"]')
          }, 80)
          break
        case 'scroll-truth-seal':
          scrollToSelector('[data-testid="mq-truth-seal"]')
          break
        case 'scroll-heart-deck':
          scrollToSelector('[data-testid="mq-lesson-deck"]', 'start')
          break
        case 'complete-session':
          void handleFinalizeSession()
          break
        case 'none':
        default:
          break
      }
    },
    [handleFinalizeSession],
  )

  return (
    <div
      className="mq-root mq-shell"
      ref={gameShellRef}
      data-testid="mystery-quest-member-hub"
    >
      {/* Dramatic Truth Unseal Curtain */}
      {showUnsealCurtain && (
        <div
          className="mq-unseal-curtain"
          role="status"
          aria-live="assertive"
          data-testid="mq-unseal-curtain"
        >
          <div className="mq-unseal-curtain-inner">
            <span className="mq-unseal-orb" aria-hidden="true">
              <Sparkles size={34} />
            </span>
            <h3>ማኅተሙ እየተሰበረ ነው...</h3>
            <p>ሁሉም ቁራጭ ተገጣጠመ — እውነቱ እየተገለጠ ነው!</p>
          </div>
        </div>
      )}

      {/* Compact Game Header */}
      <header className="mq-topbar">
        <div className="mq-topbar-left">
          {onBack && (
            <button
              type="button"
              className="mq-icon-btn"
              onClick={() => callbacksRef.current.onBack?.()}
              aria-label="ተመለስ"
              data-testid="mq-back-btn"
            >
              <ArrowLeft size={18} aria-hidden="true" />
            </button>
          )}
          <div className="mq-topbar-title">
            <span className="mq-topbar-kicker">
              {session ? `ሳምንት ${session.weekNumber} · ${familyName}` : familyName}
            </span>
            <h1>{session ? session.briefingSnapshot.title : 'የቤተሰብ ሚስጥር'}</h1>
          </div>
        </div>

        <div className="mq-topbar-actions">
          <span className="mq-streak-chip" title="የቤተሰብ ጉዞ" data-testid="mq-streak-chip">
            {streak.badgeEmoji} {streak.solvedCount}
          </span>
          <button
            type="button"
            className="mq-icon-btn"
            onClick={() => setShowQuickGuide((v) => !v)}
            aria-label="አጨዋወቱ እንዴት ነው?"
            title="አጨዋወቱ"
            data-testid="mq-help-btn"
          >
            <HelpCircle size={18} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={`mq-icon-btn ${phase === 'history' ? 'is-active' : ''}`}
            onClick={() =>
              setPhase(
                phase === 'history' ? (isRevealed ? 'truth' : isTableUnlocked ? 'table' : 'clue') : 'history',
              )
            }
            aria-label="ያለፉ ሚስጥሮች"
            title="ያለፉ ሚስጥሮች"
            data-testid="mq-history-btn"
          >
            <History size={18} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="mq-icon-btn"
            onClick={toggleSound}
            aria-label={soundEnabled ? 'ድምፅ ዝጋ' : 'ድምፅ ክፈት'}
            data-testid="mq-sound-toggle"
          >
            {soundEnabled ? <Volume2 size={18} /> : <VolumeX size={18} />}
          </button>
        </div>
      </header>

      {/* Host Meeting Guide & Playable Warm-Up Launcher */}
      {showQuickGuide && (
        <section className="mq-quick-guide mq-host-guide" data-testid="mq-quick-guide">
          <div className="mq-quick-guide-head">
            <div>
              <span className="mq-host-kicker">የ17 ደቂቃ የቤተሰብ ስብሰባ መመሪያ</span>
              <h3>ጨዋታውን በቀላሉ እንዴት እንጫወት?</h3>
            </div>
            <button
              type="button"
              className="mq-icon-close"
              onClick={() => setShowQuickGuide(false)}
              aria-label="ዝጋ"
            >
              <X size={15} />
            </button>
          </div>

          <div className="mq-host-beats">
            {HOST_MEETING_BEATS.map((beat, idx) => (
              <div key={beat.title} className="mq-host-beat">
                <div className="mq-host-beat-meta">
                  <span>{idx + 1}</span>
                  <span>{beat.time}</span>
                </div>
                <strong>{beat.title}</strong>
                <p>{beat.desc}</p>
              </div>
            ))}
          </div>

          <div className="mq-host-rules">
            {WARMUP_STORY.goldenRules.map((rule) => (
              <p key={rule.step}>
                <strong>{rule.step}. {rule.title}:</strong> {rule.body}
              </p>
            ))}
          </div>

          <div className="mq-host-guide-actions">
            <button
              type="button"
              className="mq-host-warmup-btn"
              onClick={handleOpenWarmup}
              data-testid="mq-open-warmup-btn"
            >
              <Sparkles size={15} aria-hidden="true" />
              <span>30 ሰከንድ የሙከራ ጨዋታ ጀምር</span>
            </button>
          </div>
        </section>
      )}

      {/* 3 Clear Phase Tabs */}
      {session && phase !== 'history' && (
        <nav className="mq-step-bar-3" aria-label="የጨዋታው 3 ደረጃዎች" data-testid="mq-stage-bar">
          <button
            type="button"
            className={`mq-step-pill ${phase === 'clue' ? 'is-active' : 'is-done'}`}
            onClick={() => handleNavPhase('clue')}
            data-testid="mq-nav-clue"
          >
            <span className="mq-step-num">1</span>
            <span>ፍንጭህ</span>
          </button>

          <button
            type="button"
            className={`mq-step-pill ${phase === 'table' ? 'is-active' : isRevealed ? 'is-done' : ''}`}
            onClick={() => handleNavPhase('table')}
            data-testid="mq-nav-table"
          >
            <span className="mq-step-num">{isTableUnlocked ? '2' : <Lock size={12} />}</span>
            <span>ጠረጴዛ</span>
          </button>

          <button
            type="button"
            className={`mq-step-pill ${phase === 'truth' ? 'is-active' : ''}`}
            onClick={() => handleNavPhase('truth')}
            disabled={!isRevealed}
            data-testid="mq-nav-truth"
          >
            <span className="mq-step-num">{isRevealed ? '3' : <Lock size={12} />}</span>
            <span>እውነት</span>
          </button>
        </nav>
      )}

      {actionNotice && (
        <div className="mq-notice-bar" role="status">
          {actionNotice}
        </div>
      )}

      {/* Playable 30-Second Warm-Up Mini-Mystery Trainer */}
      {showWarmup && (
        <WarmupTutorialCard
          soundEnabled={soundEnabled}
          onClose={() => setShowWarmup(false)}
          onCompleteAndStart={handleCompleteWarmup}
        />
      )}

      {/* ACT 1: Living 2D Visual Scene + Secret Clue Envelope + Meetup Gate */}
      {session && phase === 'clue' && (
        <div className="mq-view-stack" data-testid="mq-discovery-view">
          {questGuide && <QuestCoachStrip guide={questGuide} onAction={handleCoachAction} />}

          {!showWarmup && !warmupDismissed && !boardState.completedTutorial && (
            <section className="mq-warmup-invite" data-testid="mq-warmup-invite">
              <div className="mq-warmup-invite-text">
                <span className="mq-warmup-invite-kicker">ለመጀመሪያ ጊዜ? · 30 ሰከንድ</span>
                <strong>በተግባር እንማር፡ የመጨረሻው ቡና!</strong>
                <p>ሳይነብቡ ትንሽ እንቆቅልሽ አብረን ፈትተን የዋናውን ጨዋታ ብልሃት በፍጥነት እንያዝ።</p>
              </div>
              <div className="mq-warmup-invite-actions">
                <button
                  type="button"
                  className="mq-warmup-invite-start"
                  onClick={handleOpenWarmup}
                  data-testid="mq-start-warmup-btn"
                >
                  የሙከራ ጨዋታ ጀምር
                </button>
                <button
                  type="button"
                  className="mq-warmup-invite-skip"
                  onClick={handleSkipWarmup}
                  data-testid="mq-skip-warmup-btn"
                >
                  አውቀዋለሁ
                </button>
              </div>
            </section>
          )}

          <MysteryVisualStage
            category={session.briefingSnapshot.category}
            title={session.briefingSnapshot.title}
            setting={settingLabel}
            briefing={session.briefingSnapshot.briefing}
            centralQuestion={session.briefingSnapshot.centralQuestion}
            leads={suspects}
            soundEnabled={soundEnabled}
            initialInspectedIds={boardState.inspectedLeadIds}
            onInspectLead={recordInspectedLead}
          />

          <SecretClueEnvelope
            viewerName={viewerName}
            familyName={familyName}
            clues={myClues}
            tableCode={myTableCode}
            soundEnabled={soundEnabled}
            pieceIndex={myPieceEntry?.pieceNumber ?? null}
            totalPieces={totalPieces}
            spark={mySpark}
            persistedUnsealed={boardState.hasUnsealedClue}
            onOpened={markClueUnsealed}
          />

          <MeetupGatePanel
            sessionId={session.id}
            familyName={familyName}
            isTableUnlocked={isTableUnlocked}
            canFacilitate={canFacilitate}
            hasStageAdvancer={Boolean(onAdvanceStage)}
            viewerMemberId={viewerMemberId}
            myTableCode={myTableCode}
            participantMemberIds={participantMemberIds}
            busyAction={busyAction}
            showGatePanel={showGatePanel}
            onToggleGatePanel={handleToggleGatePanel}
            onEnterTable={handleEnterTable}
            onUnlockAsFacilitator={handleOpenTableAsFacilitator}
            onUnlockWithHandshake={handleOpenTableWithHandshake}
            onPing={handlePing}
            gateSectionRef={gateSectionRef}
          />
        </div>
      )}

      {/* ACT 2: Cooperative Tabletop Deduction & Streamlined Family Clue Sharing */}
      {session && phase === 'table' && questGuide && (
        <div className="mq-view-stack">
          <QuestCoachStrip guide={questGuide} onAction={handleCoachAction} />
          <MysteryTableBoard
          session={session}
          myClues={myClues}
          mysteryPieces={mysteryPieces}
          viewerMemberId={viewerMemberId}
          assembledPieces={boardState.assembledPieces}
          suspectMarks={suspectMarks}
          rescuedClueIds={boardState.rescuedClueIds}
          sharingSnapshot={sharingSnapshot}
          pendingShareClueIds={pendingShareClueIds}
          canShareWithFamily={Boolean(onShareClue)}
          readiness={questGuide.readiness}
          isRevealed={isRevealed}
          unlockedHints={unlockedHints}
          busyAction={busyAction}
          aiNudge={aiNudge}
          aiNudgeLoading={aiNudgeLoading}
          aiNudgeError={aiNudgeError}
          showStandardHints={showStandardHints}
          setShowStandardHints={setShowStandardHints}
          onTogglePiece={togglePiece}
          onShareOwnClue={onShareClue ? handleShareOwnClue : undefined}
          onToggleSuspect={toggleSuspect}
          onToggleRescuedClue={toggleRescuedClue}
          onRequestAiNudge={handleRequestAiNudge}
          onUnlockHint={onUnlockHint}
          onRevealHint={handleRevealHint}
          onRevealTruthTogether={handleRevealTruthTogether}
          onGoToTruth={handleGoToTruth}
          onPlayPing={handlePing}
        />
        </div>
      )}

      {/* ACT 3: Truth Reveal & Heart Deck */}
      {session && phase === 'truth' && (
        <MysteryTruthDeck
          familyName={familyName}
          session={session}
          solution={solution}
          heartCards={heartCards}
          flippedCards={boardState.flippedCards}
          streak={streak}
          nextWeekTeaser={nextWeekTeaser}
          aiReflection={aiReflection}
          aiReflectionLoading={aiReflectionLoading}
          aiReflectionError={aiReflectionError}
          busyAction={busyAction}
          onToggleCard={toggleHeartCard}
          onNextQuestion={handleNextQuestion}
          onRequestAiReflection={handleRequestAiReflection}
          onCompleteSession={onCompleteSession ? handleFinalizeSession : undefined}
        />
      )}

      {/* HISTORY ARCHIVE */}
      {phase === 'history' && (
        <MysteryHistoryView
          familyName={familyName}
          history={history}
          streak={streak}
          hasSession={Boolean(session)}
          onReturnToGame={handleReturnFromHistory}
        />
      )}
    </div>
  )
}, areMemberHubPropsEqual)
