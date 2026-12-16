import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Coffee,
  HelpCircle,
  History,
  KeyRound,
  Lock,
  Sparkles,
  Unlock,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import {
  requestAiHeartReflection,
  requestAiMysteryNudge,
  type AiHeartReflectionResponse,
  type AiNudgeResponse,
} from '../aiMysteryClient'
import { SEASON_1_MYSTERIES } from '../catalog'
import { computeMemberHandshakeCode, verifyTableHandshakeCodes } from '../engine'
import {
  playCardFlipSound,
  playHotspotPing,
  playSuspenseBuild,
  playTableUnlockChord,
  playTruthRevealChime,
} from '../gameAudio'
import { buildMeaningfulLessonDeck, NATURAL_DIFFICULTY_LABELS } from '../gameFlow'
import {
  computeFamilyStreak,
  getMemberPlayfulSpark,
  getNextWeekTeaser,
  SUSPECT_STATUS_META,
} from '../gamePsychology'
import { useMysteryBoardState } from '../hooks/useMysteryBoardState'
import {
  computeQuestGuideState,
  computeSpotlightStep,
  type QuestGuideActionKind,
  type QuestPhase,
} from '../questGuide'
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
import { MysteryTableBoard, type MysteryPieceEntry } from './MysteryTableBoard'
import { MysteryTruthDeck } from './MysteryTruthDeck'
import { MysteryVisualStage } from './MysteryVisualStage'
import { QuestCoachBar } from './QuestCoachBar'
import { SecretClueEnvelope } from './SecretClueEnvelope'
import { SpotlightBeacon } from './SpotlightBeacon'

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

export function MysteryQuestMemberHub({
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
  onAdvanceStage,
  onUnlockHint,
  onSubmitOfficialAnswer,
  onCompleteSession,
}: MysteryQuestMemberHubProps) {
  const [showQuickGuide, setShowQuickGuide] = useState(false)

  const {
    soundEnabled,
    toggleSound,
    boardState,
    suspectMarks,
    timerSeconds,
    timerRunning,
    setTimerRunning,
    resetTimer,
    markClueUnsealed,
    recordInspectedLead,
    togglePiece,
    toggleSuspect,
    toggleRescuedClue,
    toggleHeartCard,
    completeTutorial,
    restartTutorial,
  } = useMysteryBoardState(session?.id, viewerMemberId)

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

  // Physical Table Unlock Ceremony
  const [showGatePanel, setShowGatePanel] = useState(false)
  const [codeOneInput, setCodeOneInput] = useState<string | null>(null)
  const [codeTwo, setCodeTwo] = useState('')
  const [gateError, setGateError] = useState<string | null>(null)
  const [busyAction, setBusyAction] = useState<string | null>(null)
  const [actionNotice, setActionNotice] = useState<string | null>(null)

  // Phase 2 & 3 AI & Curtain states
  const [showStandardHints, setShowStandardHints] = useState(false)
  const [showUnsealCurtain, setShowUnsealCurtain] = useState(false)
  const curtainTimerRef = useRef<number | null>(null)

  const [aiNudge, setAiNudge] = useState<AiNudgeResponse | null>(null)
  const [aiNudgeCount, setAiNudgeCount] = useState(0)
  const [aiNudgeLoading, setAiNudgeLoading] = useState(false)
  const [aiNudgeError, setAiNudgeError] = useState<string | null>(null)

  const [bonusQuestionIndex, setBonusQuestionIndex] = useState(0)
  const [aiReflection, setAiReflection] = useState<AiHeartReflectionResponse | null>(null)
  const [aiReflectionLoading, setAiReflectionLoading] = useState(false)
  const [aiReflectionError, setAiReflectionError] = useState<string | null>(null)

  // Section refs for smooth Guided Coach scroll-to-target
  const gameShellRef = useRef<HTMLDivElement | null>(null)
  const sceneSectionRef = useRef<HTMLDivElement | null>(null)
  const envelopeSectionRef = useRef<HTMLDivElement | null>(null)
  const gateSectionRef = useRef<HTMLElement | null>(null)
  const piecesSectionRef = useRef<HTMLElement | null>(null)
  const suspectsSectionRef = useRef<HTMLElement | null>(null)
  const hintsSectionRef = useRef<HTMLElement | null>(null)
  const truthSealRef = useRef<HTMLElement | null>(null)
  const heartDeckRef = useRef<HTMLElement | null>(null)
  const waxSealRef = useRef<HTMLButtonElement | null>(null)
  const hotspotSpotlightRef = useRef<HTMLButtonElement | null>(null)
  const openGateBtnRef = useRef<HTMLButtonElement | null>(null)
  const firstPieceRef = useRef<HTMLButtonElement | null>(null)
  const firstSuspectRef = useRef<HTMLButtonElement | null>(null)
  const truthSealBtnRef = useRef<HTMLButtonElement | null>(null)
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

  const effectiveCodeOne = codeOneInput ?? myTableCode ?? ''

  const participantMemberIds = useMemo(() => {
    const ids = new Set<string>()
    for (const m of familyMembers) if (m.memberId) ids.add(m.memberId)
    for (const c of clues) if (c.assignedMemberId) ids.add(c.assignedMemberId)
    if (viewerMemberId) ids.add(viewerMemberId)
    return Array.from(ids)
  }, [familyMembers, clues, viewerMemberId])

  const mysteryPieces = useMemo<MysteryPieceEntry[]>(() => {
    const byMember = new Map<string, MysteryPieceEntry>()
    let idx = 1
    for (const c of clues) {
      if (!c.assignedMemberId || byMember.has(c.assignedMemberId)) continue
      byMember.set(c.assignedMemberId, {
        pieceNumber: idx,
        memberId: c.assignedMemberId,
        name: c.assignedMemberName,
        clue: c,
      })
      idx += 1
    }
    for (const m of familyMembers) {
      if (byMember.has(m.memberId)) continue
      byMember.set(m.memberId, {
        pieceNumber: idx,
        memberId: m.memberId,
        name: m.fullName,
        clue: null,
      })
      idx += 1
    }
    return Array.from(byMember.values())
  }, [clues, familyMembers])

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
  const assembledCount = mysteryPieces.filter((p) => Boolean(boardState.assembledPieces[p.memberId])).length
  const totalPieces = mysteryPieces.length
  const suspects = session?.briefingSnapshot.investigationLeads ?? []
  const unlockedHints = session?.unlockedHintLevel ?? 0

  const suspectDecisions = suspects.filter((s) => {
    const st = suspectMarks[s.id] ?? 'unknown'
    return st !== 'unknown'
  })
  const suspectFocusCount = suspects.filter((s) => suspectMarks[s.id] === 'suspect').length
  const clearedCount = suspects.filter((s) => suspectMarks[s.id] === 'cleared').length
  const openedHeartCardsCount = heartCards.filter((c) => Boolean(boardState.flippedCards[c.id])).length

  const questGuide = useMemo(() => {
    if (!session || phase === 'history') return null
    return computeQuestGuideState({
      phase,
      sessionStatus: session.status,
      isTableUnlocked,
      isRevealed,
      hasUnsealedClue: boardState.hasUnsealedClue,
      hasPersonalClues: myClues.length > 0,
      inspectedHotspotCount: boardState.inspectedLeadIds.length,
      totalHotspots: Math.min(5, suspects.length),
      assembledCount,
      totalPieces,
      markedSuspectsCount: suspectDecisions.length,
      suspectFocusCount,
      clearedCount,
      unlockedHints,
      hasAiNudge: Boolean(aiNudge),
      openedHeartCardsCount,
      totalHeartCards: heartCards.length,
    })
  }, [
    aiNudge,
    assembledCount,
    boardState.hasUnsealedClue,
    boardState.inspectedLeadIds.length,
    clearedCount,
    heartCards.length,
    isRevealed,
    isTableUnlocked,
    myClues.length,
    openedHeartCardsCount,
    phase,
    session,
    suspectDecisions.length,
    suspectFocusCount,
    suspects.length,
    totalPieces,
    unlockedHints,
  ])

  const spotlightStep = useMemo(() => {
    if (!session || phase === 'history') return null
    return computeSpotlightStep({
      phase,
      tutorialCompleted: boardState.completedTutorial,
      isTableUnlocked,
      isRevealed,
      hasPersonalClues: myClues.length > 0,
      hasUnsealedClue: boardState.hasUnsealedClue,
      inspectedHotspotCount: boardState.inspectedLeadIds.length,
      totalHotspots: Math.min(5, suspects.length),
      assembledCount,
      totalPieces,
      markedSuspectsCount: suspectDecisions.length,
      openedHeartCardsCount,
      totalHeartCards: heartCards.length,
    })
  }, [
    assembledCount,
    boardState.completedTutorial,
    boardState.hasUnsealedClue,
    boardState.inspectedLeadIds.length,
    heartCards.length,
    isRevealed,
    isTableUnlocked,
    myClues.length,
    openedHeartCardsCount,
    phase,
    session,
    suspectDecisions.length,
    suspects.length,
    totalPieces,
  ])

  const prevSpotlightRef = useRef(spotlightStep?.targetId ?? null)
  useEffect(() => {
    const nextId = spotlightStep?.targetId ?? null
    const prevId = prevSpotlightRef.current
    prevSpotlightRef.current = nextId
    if (!nextId || nextId === prevId) return
    const timer = window.setTimeout(() => {
      switch (nextId) {
        case 'wax-seal':
          waxSealRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
          break
        case 'hotspot-0':
          sceneSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
          break
        case 'open-table':
          openGateBtnRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
          break
        case 'first-piece':
          firstPieceRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
          break
        case 'first-suspect':
          firstSuspectRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
          break
        case 'truth-seal':
          truthSealBtnRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
          break
        case 'heart-card':
          heartDeckRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
          break
      }
    }, 180)
    return () => window.clearTimeout(timer)
  }, [spotlightStep?.targetId])

  const handleOpenTableAsFacilitator = async () => {
    if (!session) return
    setGateError(null)
    setBusyAction('unlock-table')
    try {
      if (onAdvanceStage && session.currentStage < 2) {
        await onAdvanceStage(2)
      }
      playTableUnlockChord(soundEnabled)
      setShowGatePanel(false)
      setPhase('table')
    } catch (err) {
      setGateError(err instanceof Error ? err.message : 'ጠረጴዛውን መክፈት አልተቻለም።')
    } finally {
      setBusyAction(null)
    }
  }

  const handleOpenTableWithHandshake = async () => {
    if (!session) return
    setGateError(null)
    const check = verifyTableHandshakeCodes({
      sessionId: session.id,
      participantMemberIds,
      enteredCodes: [effectiveCodeOne, codeTwo],
      viewerMemberId,
    })
    if (!check.valid) {
      setGateError(check.reason ?? 'ሁለቱ ኮዶች አልተዛመዱም — ደግመህ ሞክር።')
      return
    }
    setBusyAction('unlock-handshake')
    try {
      if (onAdvanceStage && session.currentStage < 2) {
        await onAdvanceStage(2)
      }
      playTableUnlockChord(soundEnabled)
      setShowGatePanel(false)
      setPhase('table')
    } catch (err) {
      setGateError(err instanceof Error ? err.message : 'ጠረጴዛውን መክፈት አልተቻለም።')
    } finally {
      setBusyAction(null)
    }
  }

  const handleRequestAiNudge = async () => {
    if (!session || aiNudgeLoading) return
    setAiNudgeLoading(true)
    setAiNudgeError(null)
    playSuspenseBuild(soundEnabled)
    try {
      const flippedClues = mysteryPieces
        .filter((p) => boardState.assembledPieces[p.memberId] && p.clue)
        .map((p) => ({
          label: p.clue!.title,
          text: p.clue!.content,
        }))

      const nextNum = Math.min(3, aiNudgeCount + 1)
      const res = await requestAiMysteryNudge({
        mysteryTitle: session.briefingSnapshot.title,
        setting: session.briefingSnapshot.setting,
        centralQuestion: session.briefingSnapshot.centralQuestion,
        revealedClues: flippedClues,
        suspects: suspects.map(
          (s) => `${s.name} (${SUSPECT_STATUS_META[suspectMarks[s.id] ?? 'unknown'].label})`,
        ),
        nudgeNumber: nextNum,
      })
      setAiNudge(res)
      setAiNudgeCount(nextNum)
      playCardFlipSound(soundEnabled)
    } catch (err) {
      setAiNudgeError(err instanceof Error ? err.message : 'የAI ፍንጭ ማምጣት አልተቻለም።')
    } finally {
      setAiNudgeLoading(false)
    }
  }

  const handleRevealHint = async (level: 1 | 2 | 3) => {
    if (!onUnlockHint) return
    setBusyAction(`hint-${level}`)
    try {
      await onUnlockHint(level)
      playCardFlipSound(soundEnabled)
    } catch (err) {
      setActionNotice(err instanceof Error ? err.message : 'ፍንጩን መክፈት አልተቻለም።')
    } finally {
      setBusyAction(null)
    }
  }

  const handleRevealTruthTogether = async () => {
    if (!session) return
    setBusyAction('reveal-truth')
    setActionNotice(null)
    setShowUnsealCurtain(true)
    playSuspenseBuild(soundEnabled)

    const revealStart = Date.now()
    try {
      if (onSubmitOfficialAnswer && !isRevealed) {
        await onSubmitOfficialAnswer({
          rawAnswer: 'IN_PERSON_FAMILY_DISCUSSION',
          displayAnswer: 'በአካል በቤተሰብ ውይይት የተፈታ',
          reasoningNote: 'ቤተሰቡ ፊት ለፊት ተወያይቶ እውነቱን ገልጧል።',
        })
      }
      if (onCompleteSession && session.status !== 'completed') {
        try {
          await onCompleteSession()
        } catch {
          // Reveal already succeeded
        }
      }
      const elapsed = Date.now() - revealStart
      const remaining = Math.max(0, 720 - elapsed)
      curtainTimerRef.current = window.setTimeout(() => {
        playTruthRevealChime(soundEnabled)
        setShowUnsealCurtain(false)
        setPhase('truth')
      }, remaining)
    } catch (err) {
      setShowUnsealCurtain(false)
      setActionNotice(err instanceof Error ? err.message : 'እውነቱን መግለጥ አልተቻለም።')
    } finally {
      setBusyAction(null)
    }
  }

  const handleFinalizeSession = async () => {
    if (!onCompleteSession || !session || session.status === 'completed') return
    setBusyAction('complete-session')
    setActionNotice(null)
    try {
      await onCompleteSession()
      completeTutorial()
      playTruthRevealChime(soundEnabled)
      setActionNotice('የሳምንቱ ሚስጥር በቤተሰብ ታሪክ ውስጥ በተሳካ ሁኔታ ተመዝግቧል!')
    } catch (err) {
      setActionNotice(err instanceof Error ? err.message : 'ሚስጥሩን መመዝገብ አልተቻለም።')
    } finally {
      setBusyAction(null)
    }
  }

  const handleRequestAiReflection = async () => {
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
      playCardFlipSound(soundEnabled)
    } catch (err) {
      setAiReflectionError(err instanceof Error ? err.message : 'አዲስ የAI ጥያቄ ማምጣት አልተቻለም።')
    } finally {
      setAiReflectionLoading(false)
    }
  }

  const handleNavPhase = (target: QuestPhase) => {
    if (target === 'table' && !isTableUnlocked) {
      playHotspotPing(soundEnabled)
      setShowGatePanel(true)
      window.setTimeout(() => {
        gateSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      }, 60)
      return
    }
    if (target === 'truth' && !isRevealed) return
    playHotspotPing(soundEnabled)
    setPhase(target)
  }

  const handleCoachAction = (kind: QuestGuideActionKind) => {
    playHotspotPing(soundEnabled)
    switch (kind) {
      case 'scroll-clue':
        envelopeSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
        break
      case 'scroll-scene':
        sceneSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
        break
      case 'open-gate':
        setShowGatePanel(true)
        window.setTimeout(() => {
          gateSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
        }, 60)
        break
      case 'enter-table':
        setPhase('table')
        break
      case 'scroll-pieces':
        piecesSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
        break
      case 'scroll-suspects':
        suspectsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
        break
      case 'open-hints':
        setShowStandardHints(true)
        hintsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
        break
      case 'scroll-truth-seal':
        truthSealRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
        break
      case 'scroll-heart-deck':
        heartDeckRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
        break
      case 'complete-session':
        void handleFinalizeSession()
        break
      default:
        break
    }
  }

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

      {/* Compact Single-Row Game Header */}
      <header className="mq-topbar">
        <div className="mq-topbar-left">
          {onBack && (
            <button
              type="button"
              className="mq-icon-btn"
              onClick={onBack}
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

      {/* Instant 10-Second Visual Quick Guide Popover */}
      {showQuickGuide && (
        <section className="mq-quick-guide" data-testid="mq-quick-guide">
          <div className="mq-quick-guide-head">
            <h3>በ3 ቀላል እርምጃ ተጫወቱ</h3>
            <button
              type="button"
              className="mq-icon-close"
              onClick={() => setShowQuickGuide(false)}
              aria-label="ዝጋ"
            >
              <X size={16} />
            </button>
          </div>
          <div className="mq-quick-guide-grid">
            <div>
              <strong>1. ፍንጭህን እይ</strong>
              <p>ማኅተሙን ስበር — ግን በስልክ አትላከው!</p>
            </div>
            <div>
              <strong>2. ቡና ላይ ተሰባሰቡ</strong>
              <p>ፊት ለፊት ፍንጮቻችሁን አገናኝታችሁ ተጠርጣሪውን አጣሩ።</p>
            </div>
            <div>
              <strong>3. እውነቱን ግለጡ</strong>
              <p>መልሱን እዩና የልብ ውይይት አድርጉ!</p>
            </div>
          </div>
          {session && phase !== 'history' && (
            <button
              type="button"
              className="mq-replay-tour-btn"
              onClick={() => {
                restartTutorial()
                setShowQuickGuide(false)
              }}
              data-testid="mq-replay-tour-btn"
            >
              <Sparkles size={14} aria-hidden="true" />
              <span>የደረጃ-በደረጃ መመሪያውን አሳይ</span>
            </button>
          )}
        </section>
      )}

      {/* Ultra-Clean 3-Step Visual Stepper */}
      {session && phase !== 'history' && (
        <nav className="mq-step-bar mq-step-bar-3" aria-label="የጨዋታው 3 ደረጃዎች" data-testid="mq-stage-bar">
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

      {/* Slim Single-Row Live Quest HUD */}
      {questGuide && (
        <QuestCoachBar
          guide={questGuide}
          tutorialCompleted={boardState.completedTutorial}
          onTriggerAction={handleCoachAction}
          onRestartTutorial={() => {
            restartTutorial()
            window.setTimeout(() => handleCoachAction(questGuide.actionKind), 60)
          }}
        />
      )}

      {actionNotice && (
        <div className="mq-notice-bar" role="status">
          {actionNotice}
        </div>
      )}

      {/* PHASE 1: Clue & Scene Discovery */}
      {session && phase === 'clue' && (
        <div className="mq-view-stack" data-testid="mq-discovery-view">
          <div ref={sceneSectionRef}>
            <MysteryVisualStage
              category={session.briefingSnapshot.category}
              title={session.briefingSnapshot.title}
              setting={`${session.briefingSnapshot.setting} · ${NATURAL_DIFFICULTY_LABELS[session.briefingSnapshot.difficulty]}`}
              briefing={session.briefingSnapshot.briefing}
              centralQuestion={session.briefingSnapshot.centralQuestion}
              leads={suspects}
              soundEnabled={soundEnabled}
              initialInspectedIds={boardState.inspectedLeadIds}
              onInspectLead={recordInspectedLead}
              spotlightStep={spotlightStep}
              onDismissSpotlight={completeTutorial}
              hotspotSpotlightRef={hotspotSpotlightRef}
            />
          </div>

          <div ref={envelopeSectionRef}>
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
              spotlightStep={spotlightStep}
              onDismissSpotlight={completeTutorial}
              waxSealRef={waxSealRef}
              onProceedToTable={() => {
                playHotspotPing(soundEnabled)
                if (isTableUnlocked) {
                  setPhase('table')
                } else {
                  setShowGatePanel(true)
                  window.setTimeout(() => {
                    gateSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
                  }, 60)
                }
              }}
            />
          </div>

          <section className="mq-meetup-door-wrap" ref={gateSectionRef} data-testid="mq-meetup-door">
            <SpotlightBeacon
              step={spotlightStep}
              targetId="open-table"
              direction="down"
              onDismiss={completeTutorial}
            />
            <div className="mq-meetup-door">
              <div className="mq-meetup-door-copy">
                <span className="mq-meetup-icon" aria-hidden="true">
                  <Coffee size={20} />
                </span>
                <div>
                  <h3>
                    {isTableUnlocked
                      ? 'የቤተሰብ ጠረጴዛው ክፍት ነው!'
                      : `🧩 ${totalPieces} ቁራጮች — ቡና ላይ ተሰባሰባችሁ?`}
                  </h3>
                  <p>
                    {isTableUnlocked
                      ? 'ሁላችሁም ተቀምጣችሁ ፍንጮቻችሁን አገናኙ።'
                      : 'በአካል ስትገናኙ ጠረጴዛውን ክፈቱና አብራችሁ ፍቱ!'}
                  </p>
                </div>
              </div>

              {isTableUnlocked ? (
                <button
                  ref={openGateBtnRef}
                  type="button"
                  className={`mq-game-btn mq-game-btn-gold ${
                    spotlightStep?.targetId === 'open-table' ? 'mq-tour-target-active' : ''
                  }`}
                  onClick={() => {
                    playHotspotPing(soundEnabled)
                    setPhase('table')
                  }}
                  data-testid="mq-enter-table-btn"
                >
                  <span>ወደ ጠረጴዛው ግባ</span>
                  <ArrowRight size={17} />
                </button>
              ) : (
                <button
                  ref={openGateBtnRef}
                  type="button"
                  className={`mq-game-btn mq-game-btn-gold ${
                    spotlightStep?.targetId === 'open-table' ? 'mq-tour-target-active' : ''
                  }`}
                  onClick={() => {
                    playHotspotPing(soundEnabled)
                    setShowGatePanel((prev) => !prev)
                    setGateError(null)
                  }}
                  data-testid="mq-open-gate-btn"
                >
                  <Unlock size={17} />
                  <span>{showGatePanel ? 'ዝጋ' : 'ጠረጴዛውን ክፈት'}</span>
                </button>
              )}
            </div>
          </section>

          {showGatePanel && !isTableUnlocked && (
            <section className="mq-gate-panel" data-testid="mq-gate-panel">
              {canFacilitate && (
                <div className="mq-gate-facilitator">
                  <p>
                    <Users size={15} /> ሁላችሁም ፊት ለፊት ከተሰባሰባችሁ ጠረጴዛውን በአንድ ንኪ ክፈት፦
                  </p>
                  <button
                    type="button"
                    className="mq-game-btn mq-game-btn-gold"
                    disabled={busyAction !== null}
                    onClick={() => void handleOpenTableAsFacilitator()}
                    data-testid="mq-facilitator-unlock-btn"
                  >
                    <Unlock size={17} />
                    <span>{busyAction === 'unlock-table' ? 'እየከፈተ ነው...' : 'አሁን ጠረጴዛውን ክፈት'}</span>
                  </button>
                </div>
              )}

              <div className="mq-gate-handshake">
                <h4>ወይም በ2 ጓደኞች ኮድ ክፈቱ</h4>
                <div className="mq-code-pair">
                  <label className="mq-code-field">
                    <span>የአንተ ኮድ</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={4}
                      value={effectiveCodeOne}
                      onChange={(e) => setCodeOneInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                      placeholder="123"
                      data-testid="mq-code-one-input"
                    />
                  </label>
                  <label className="mq-code-field">
                    <span>የጓደኛህ ኮድ</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={4}
                      value={codeTwo}
                      onChange={(e) => setCodeTwo(e.target.value.replace(/\D/g, '').slice(0, 4))}
                      placeholder="456"
                      data-testid="mq-code-two-input"
                    />
                  </label>
                </div>

                {gateError && (
                  <p className="mq-error-msg" role="alert">
                    {gateError}
                  </p>
                )}

                <button
                  type="button"
                  className="mq-game-btn mq-game-btn-emerald"
                  disabled={busyAction !== null}
                  onClick={() => void handleOpenTableWithHandshake()}
                  data-testid="mq-handshake-submit-btn"
                >
                  <KeyRound size={17} />
                  <span>{busyAction === 'unlock-handshake' ? 'እያረጋገጠ...' : 'በኮድ ክፈት'}</span>
                </button>
              </div>
            </section>
          )}
        </div>
      )}

      {/* PHASE 2: Cooperative Tabletop Deduction */}
      {session && phase === 'table' && questGuide && (
        <MysteryTableBoard
          session={session}
          myClues={myClues}
          mysteryPieces={mysteryPieces}
          viewerMemberId={viewerMemberId}
          assembledPieces={boardState.assembledPieces}
          suspectMarks={suspectMarks}
          rescuedClueIds={boardState.rescuedClueIds}
          readiness={questGuide.readiness}
          timerSeconds={timerSeconds}
          timerRunning={timerRunning}
          isRevealed={isRevealed}
          unlockedHints={unlockedHints}
          busyAction={busyAction}
          aiNudge={aiNudge}
          aiNudgeLoading={aiNudgeLoading}
          aiNudgeError={aiNudgeError}
          showStandardHints={showStandardHints}
          setShowStandardHints={setShowStandardHints}
          onToggleTimer={() => setTimerRunning((v) => !v)}
          onResetTimer={resetTimer}
          onTogglePiece={togglePiece}
          onToggleSuspect={toggleSuspect}
          onToggleRescuedClue={toggleRescuedClue}
          onRequestAiNudge={() => void handleRequestAiNudge()}
          onUnlockHint={onUnlockHint}
          onRevealHint={(lvl) => void handleRevealHint(lvl)}
          onRevealTruthTogether={() => void handleRevealTruthTogether()}
          onGoToTruth={() => setPhase('truth')}
          onPlayPing={() => playHotspotPing(soundEnabled)}
          spotlightStep={spotlightStep}
          onDismissSpotlight={completeTutorial}
          piecesSectionRef={piecesSectionRef}
          suspectsSectionRef={suspectsSectionRef}
          hintsSectionRef={hintsSectionRef}
          truthSealRef={truthSealRef}
          firstPieceRef={firstPieceRef}
          firstSuspectRef={firstSuspectRef}
          truthSealBtnRef={truthSealBtnRef}
        />
      )}

      {/* PHASE 3: Truth Reveal & Heart Deck */}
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
          spotlightStep={spotlightStep}
          onDismissSpotlight={completeTutorial}
          onToggleCard={toggleHeartCard}
          onNextQuestion={() => {
            playCardFlipSound(soundEnabled)
            setBonusQuestionIndex((i) => i + 1)
          }}
          onRequestAiReflection={() => void handleRequestAiReflection()}
          onCompleteSession={onCompleteSession ? handleFinalizeSession : undefined}
          heartDeckRef={heartDeckRef}
        />
      )}

      {/* HISTORY ARCHIVE */}
      {phase === 'history' && (
        <div className="mq-view-stack" data-testid="mq-history-view">
          <section className="mq-history-panel">
            <div className="mq-history-head">
              <div>
                <h3>
                  {streak.badgeEmoji} የ{familyName} የተፈቱ ሚስጥሮች ({history.length})
                </h3>
                <p>{streak.badgeLabel}</p>
              </div>
              {session && (
                <button
                  type="button"
                  className="mq-game-btn mq-game-btn-gold"
                  onClick={() => setPhase(isRevealed ? 'truth' : isTableUnlocked ? 'table' : 'clue')}
                >
                  ወደ ጨዋታው ተመለስ
                </button>
              )}
            </div>

            {history.length === 0 ? (
              <div className="mq-empty-state">
                <p>ገና የተጠናቀቀ ሚስጥር የለም — የመጀመሪያውን ሚስጥር ዛሬ አብራችሁ ፍቱ!</p>
              </div>
            ) : (
              <div className="mq-history-list">
                {history.map((item) => (
                  <article key={item.id} className="mq-history-card">
                    <span className="mq-history-week">ሳምንት {item.weekNumber}</span>
                    <h4>{item.mysteryTitle}</h4>
                    <p>{item.correctAnswerDisplay}</p>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  )
}
