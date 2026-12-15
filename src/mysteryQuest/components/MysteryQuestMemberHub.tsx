import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Coffee,
  Eye,
  Flame,
  HeartHandshake,
  HelpCircle,
  History,
  KeyRound,
  Lightbulb,
  Lock,
  Pause,
  Play,
  Puzzle,
  RefreshCw,
  RotateCcw,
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
  playPieceLockSound,
  playSuspenseBuild,
  playTableUnlockChord,
  playTruthRevealChime,
  readSoundEnabled,
  saveSoundEnabled,
} from '../gameAudio'
import {
  buildMeaningfulLessonDeck,
  NATURAL_DIFFICULTY_LABELS,
} from '../gameFlow'
import {
  computeFamilyStreak,
  cycleSuspectStatus,
  getMemberPlayfulSpark,
  getNextWeekTeaser,
  SUSPECT_STATUS_META,
  type SuspectTokenStatus,
} from '../gamePsychology'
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
import { MysteryVisualStage } from './MysteryVisualStage'
import { SecretClueEnvelope } from './SecretClueEnvelope'

export type HubTab =
  | 'play'
  | 'briefing'
  | 'clue'
  | 'board'
  | 'submit'
  | 'reveal'
  | 'campus'
  | 'history'

type SimplePhase = 'clue' | 'table' | 'truth' | 'history'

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

const TIMER_DEFAULT_SECONDS = 5 * 60

function formatTimerClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds))
  const m = Math.floor(safe / 60)
  const s = safe % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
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
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => readSoundEnabled())
  const [showQuickGuide, setShowQuickGuide] = useState(false)

  const isRevealed = Boolean(
    session &&
      (session.status === 'revealed' ||
        session.status === 'completed' ||
        session.status === 'submitted'),
  )
  const isTableUnlocked = Boolean(session && (session.currentStage >= 2 || isRevealed))

  const [phase, setPhase] = useState<SimplePhase>(() => {
    if (initialTab === 'history') return 'history'
    if (!session) return 'history'
    if (isRevealed) return 'truth'
    if (isTableUnlocked && initialTab !== 'clue') return 'table'
    return 'clue'
  })

  // Physical Table Unlock Ceremony (compact drawer)
  const [showGatePanel, setShowGatePanel] = useState(false)
  const [codeOneInput, setCodeOneInput] = useState<string | null>(null)
  const [codeTwo, setCodeTwo] = useState('')
  const [gateError, setGateError] = useState<string | null>(null)
  const [busyAction, setBusyAction] = useState<string | null>(null)
  const [actionNotice, setActionNotice] = useState<string | null>(null)

  // Phase 2: Tabletop Game Board (100% physical companion — zero online solving!)
  const [timerSeconds, setTimerSeconds] = useState<number>(TIMER_DEFAULT_SECONDS)
  const [timerRunning, setTimerRunning] = useState<boolean>(false)
  const [assembledPieces, setAssembledPieces] = useState<Record<string, boolean>>({})
  const [suspectMarks, setSuspectMarks] = useState<Record<string, SuspectTokenStatus>>({})
  const [showMyClueAtTable, setShowMyClueAtTable] = useState(false)
  const [showAbsentRescue, setShowAbsentRescue] = useState(false)
  const [rescuedClueIds, setRescuedClueIds] = useState<Record<string, boolean>>({})
  const [showStandardHints, setShowStandardHints] = useState(false)
  const [confirmTruthSeal, setConfirmTruthSeal] = useState(false)
  const [showUnsealCurtain, setShowUnsealCurtain] = useState(false)
  const curtainTimerRef = useRef<number | null>(null)

  // Live Gemini AI Game Master Socratic Nudge
  const [aiNudge, setAiNudge] = useState<AiNudgeResponse | null>(null)
  const [aiNudgeCount, setAiNudgeCount] = useState(0)
  const [aiNudgeLoading, setAiNudgeLoading] = useState(false)
  const [aiNudgeError, setAiNudgeError] = useState<string | null>(null)

  // Phase 3: Truth Reveal & Heart Deck + Gemini AI Heart Customizer
  const [showClueConnections, setShowClueConnections] = useState(false)
  const [flippedCards, setFlippedCards] = useState<Record<string, boolean>>({
    scripture: true,
    life: true,
    prayer: false,
  })
  const [bonusQuestionIndex, setBonusQuestionIndex] = useState(0)
  const [aiReflection, setAiReflection] = useState<AiHeartReflectionResponse | null>(null)
  const [aiReflectionLoading, setAiReflectionLoading] = useState(false)
  const [aiReflectionError, setAiReflectionError] = useState<string | null>(null)

  const gameShellRef = useRef<HTMLDivElement | null>(null)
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

  useEffect(() => {
    if (!timerRunning) return
    const id = window.setInterval(() => {
      setTimerSeconds((prev) => {
        if (prev <= 1) {
          setTimerRunning(false)
          return 0
        }
        return prev - 1
      })
    }, 1000)
    return () => window.clearInterval(id)
  }, [timerRunning])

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

  const mysteryPieces = useMemo(() => {
    const byMember = new Map<
      string,
      { pieceNumber: number; memberId: string; name: string; clue: MysteryClueAssignmentDoc | null }
    >()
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
    () =>
      getMemberPlayfulSpark(
        viewerMemberId ?? viewerName ?? 'member',
        session?.weekNumber ?? 1,
      ),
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

  // Compact 3-Card Heart Deck (Scripture, Life Question, Action & Prayer)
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
  const assembledCount = mysteryPieces.filter((p) => Boolean(assembledPieces[p.memberId])).length
  const totalPieces = mysteryPieces.length
  const allAssembled = totalPieces > 0 && assembledCount === totalPieces
  const suspects = session?.briefingSnapshot.investigationLeads ?? []
  const unlockedHints = session?.unlockedHintLevel ?? 0

  const handleToggleSound = () => {
    const next = !soundEnabled
    setSoundEnabled(next)
    saveSoundEnabled(next)
    if (next) playHotspotPing(true)
  }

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

  const handleTogglePiece = (memberId: string) => {
    setAssembledPieces((prev) => {
      const nextVal = !prev[memberId]
      if (nextVal) playPieceLockSound(soundEnabled)
      else playCardFlipSound(soundEnabled)
      return { ...prev, [memberId]: nextVal }
    })
  }

  const handleToggleSuspect = (leadId: string) => {
    playHotspotPing(soundEnabled)
    setSuspectMarks((prev) => ({
      ...prev,
      [leadId]: cycleSuspectStatus(prev[leadId] ?? 'unknown'),
    }))
  }

  const handleRequestAiNudge = async () => {
    if (!session || aiNudgeLoading) return
    setAiNudgeLoading(true)
    setAiNudgeError(null)
    playSuspenseBuild(soundEnabled)
    try {
      const flippedClues = mysteryPieces
        .filter((p) => assembledPieces[p.memberId] && p.clue)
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
        suspects: suspects.map((s) => `${s.name} (${SUSPECT_STATUS_META[suspectMarks[s.id] ?? 'unknown'].label})`),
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
        setConfirmTruthSeal(false)
        setPhase('truth')
      }, remaining)
    } catch (err) {
      setShowUnsealCurtain(false)
      setActionNotice(err instanceof Error ? err.message : 'እውነቱን መግለጥ አልተቻለም።')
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

  const handleNavPhase = (target: SimplePhase) => {
    if (target === 'table' && !isTableUnlocked) {
      playHotspotPing(soundEnabled)
      setShowGatePanel(true)
      return
    }
    if (target === 'truth' && !isRevealed) return
    playHotspotPing(soundEnabled)
    setPhase(target)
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
            onClick={() => setPhase(phase === 'history' ? (isRevealed ? 'truth' : isTableUnlocked ? 'table' : 'clue') : 'history')}
            aria-label="ያለፉ ሚስጥሮች"
            title="ያለፉ ሚስጥሮች"
            data-testid="mq-history-btn"
          >
            <History size={18} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="mq-icon-btn"
            onClick={handleToggleSound}
            aria-label={soundEnabled ? 'ድምፅ ዝጋ' : 'ድምፅ ክፈት'}
            data-testid="mq-sound-toggle"
          >
            {soundEnabled ? <Volume2 size={18} /> : <VolumeX size={18} />}
          </button>
        </div>
      </header>

      {/* Instant 10-Second Visual Quick Guide Popover (No blocking intro wall!) */}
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

      {actionNotice && (
        <div className="mq-notice-bar" role="status">
          {actionNotice}
        </div>
      )}

      {/* =================================================================
          PHASE 1: ፍንጭህ — Visual Hook + Your 3D Wax-Sealed Card (1 Screen!)
          ================================================================= */}
      {session && phase === 'clue' && (
        <div className="mq-view-stack" data-testid="mq-discovery-view">
          <MysteryVisualStage
            category={session.briefingSnapshot.category}
            title={session.briefingSnapshot.title}
            setting={`${session.briefingSnapshot.setting} · ${NATURAL_DIFFICULTY_LABELS[session.briefingSnapshot.difficulty]}`}
            briefing={session.briefingSnapshot.briefing}
            centralQuestion={session.briefingSnapshot.centralQuestion}
            leads={suspects}
            soundEnabled={soundEnabled}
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
            onProceedToTable={() => {
              if (isTableUnlocked) {
                playHotspotPing(soundEnabled)
                setPhase('table')
              } else {
                playHotspotPing(soundEnabled)
                setShowGatePanel(true)
              }
            }}
          />

          {/* Compact Meetup Gate Trigger & Drawer */}
          <section className="mq-meetup-door" data-testid="mq-meetup-door">
            <div className="mq-meetup-door-copy">
              <span className="mq-meetup-icon" aria-hidden="true">
                <Coffee size={20} />
              </span>
              <div>
                <h3>
                  {isTableUnlocked
                    ? 'የቤተሰብ ጠረጴዛው ክፍት ነው!'
                    : `🧩 ${totalPieces} ቁራጮች ተከፋፍለዋል — ቡና ላይ ተሰባሰባችሁ?`}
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
                type="button"
                className="mq-game-btn mq-game-btn-gold"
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
                type="button"
                className="mq-game-btn mq-game-btn-gold"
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

      {/* =================================================================
          PHASE 2: ጠረጴዛ — Cluedo Suspect Board + 3D Flips + AI Game Master
          ================================================================= */}
      {session && phase === 'table' && (
        <div className="mq-view-stack" data-testid="mq-table-view">
          {/* Compact Question + Quick Controls Bar */}
          <section className="mq-table-compact-head">
            <div className="mq-table-q-block">
              <span className="mq-table-live-pill">☕ የቤተሰብ ጠረጴዛ</span>
              <h2>{session.briefingSnapshot.centralQuestion}</h2>
            </div>

            <div className="mq-table-tools-row">
              <div className="mq-mini-timer" data-testid="mq-timer-clock">
                <span>{formatTimerClock(timerSeconds)}</span>
                <button
                  type="button"
                  className="mq-mini-btn"
                  onClick={() => setTimerRunning((v) => !v)}
                  aria-label={timerRunning ? 'አቁም' : 'ጀምር'}
                  data-testid="mq-timer-toggle"
                >
                  {timerRunning ? <Pause size={14} /> : <Play size={14} />}
                </button>
                <button
                  type="button"
                  className="mq-mini-btn"
                  onClick={() => {
                    setTimerRunning(false)
                    setTimerSeconds(TIMER_DEFAULT_SECONDS)
                  }}
                  aria-label="ዳግም አስጀምር"
                >
                  <RotateCcw size={13} />
                </button>
              </div>

              {myClues.length > 0 && (
                <button
                  type="button"
                  className="mq-mini-pill-btn"
                  onClick={() => setShowMyClueAtTable((v) => !v)}
                  data-testid="mq-pocket-clue-toggle"
                >
                  <Eye size={14} />
                  <span>{showMyClueAtTable ? 'ፍንጬን ደብቅ' : 'ፍንጬን እይ'}</span>
                </button>
              )}
            </div>

            {showMyClueAtTable && myClues.length > 0 && (
              <div className="mq-pocket-clue-body mq-pocket-inline">
                {myClues.map((c) => (
                  <div key={c.id} className="mq-pocket-item">
                    <strong>{c.title}</strong>
                    <p>{c.content}</p>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Cluedo-Style Tactile Suspect / Lead Deduction Board */}
          {suspects.length > 0 && (
            <section className="mq-suspect-board" data-testid="mq-suspect-board">
              <div className="mq-section-mini-head">
                <h3>🎯 ተጠርጣሪዎችን አጣሩ</h3>
                <span>በንኪ ምልክት አድርጉ</span>
              </div>
              <div className="mq-suspect-grid">
                {suspects.map((lead, idx) => {
                  const status = suspectMarks[lead.id] ?? 'unknown'
                  const meta = SUSPECT_STATUS_META[status]
                  return (
                    <button
                      key={lead.id}
                      type="button"
                      className={`mq-suspect-chip is-${status}`}
                      onClick={() => handleToggleSuspect(lead.id)}
                      data-testid={`mq-suspect-chip-${idx}`}
                    >
                      <div className="mq-suspect-top">
                        <span className="mq-suspect-name">{lead.name}</span>
                        <span className="mq-suspect-stamp">
                          {meta.icon} {meta.label}
                        </span>
                      </div>
                      <p className="mq-suspect-summary">{lead.summary}</p>
                    </button>
                  )
                })}
              </div>
            </section>
          )}

          {/* Compact 3D Family Piece Flip Grid */}
          <section className="mq-board-card" data-testid="mq-assembly-board">
            <div className="mq-board-head">
              <div className="mq-board-head-text">
                <h3>
                  <Puzzle size={17} /> ፍንጮችን አገናኙ ({assembledCount}/{totalPieces})
                </h3>
                <p>እያንዳንዱ አባል ፍንጩን ሲናገር ካርዱን ገልብጡት!</p>
              </div>
              <span className={`mq-board-counter ${allAssembled ? 'is-complete' : ''}`}>
                {assembledCount}/{totalPieces}
              </span>
            </div>

            <div className="mq-progress-track" aria-hidden="true">
              <div
                className="mq-progress-fill"
                style={{
                  width: `${totalPieces > 0 ? Math.round((assembledCount / totalPieces) * 100) : 0}%`,
                }}
              />
            </div>

            <div className="mq-piece-grid mq-piece-grid-compact">
              {mysteryPieces.map((piece) => {
                const isFlipped = Boolean(assembledPieces[piece.memberId])
                const firstName = piece.name.trim().split(/\s+/)[0] || piece.name
                return (
                  <button
                    key={piece.memberId}
                    type="button"
                    className={`mq-piece-tile mq-piece-tile-compact ${isFlipped ? 'is-flipped' : ''}`}
                    onClick={() => handleTogglePiece(piece.memberId)}
                    aria-pressed={isFlipped}
                    data-testid={`mq-piece-tile-${piece.pieceNumber}`}
                  >
                    <span className="mq-piece-tile-inner">
                      <span className="mq-piece-face mq-piece-front">
                        <span className="mq-piece-num">#{piece.pieceNumber}</span>
                        <span className="mq-piece-name">{firstName}</span>
                        <span className="mq-piece-state">🔒 ንካ</span>
                      </span>
                      <span className="mq-piece-face mq-piece-back">
                        <span className="mq-piece-num">
                          <CheckCircle2 size={13} /> #{piece.pieceNumber}
                        </span>
                        <span className="mq-piece-name">{firstName}</span>
                        <span className="mq-piece-state">
                          {piece.clue?.title ? piece.clue.title.slice(0, 18) : 'ተጋርቷል'}
                        </span>
                      </span>
                    </span>
                  </button>
                )
              })}
            </div>

            {/* Absent Member Rescue Drawer (Compact & Pressure-Free) */}
            {clues.length > 0 && (
              <div className="mq-absent-box">
                <button
                  type="button"
                  className="mq-text-toggle"
                  onClick={() => setShowAbsentRescue((v) => !v)}
                  data-testid="mq-absent-rescue-toggle"
                >
                  <Users size={15} />
                  <span>ዛሬ ያልተገኘ አባል ፍንጭ ክፈት</span>
                  {showAbsentRescue ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                </button>

                {showAbsentRescue && (
                  <div className="mq-absent-list">
                    {clues.map((c) => {
                      const isRescued = Boolean(rescuedClueIds[c.id])
                      return (
                        <div key={c.id} className="mq-absent-item">
                          <div className="mq-absent-item-head">
                            <strong>{c.assignedMemberName}</strong>
                            <button
                              type="button"
                              className="mq-mini-reveal-btn"
                              onClick={() => {
                                playCardFlipSound(soundEnabled)
                                setRescuedClueIds((prev) => ({ ...prev, [c.id]: !prev[c.id] }))
                              }}
                              data-testid={`mq-rescue-clue-${c.id}`}
                            >
                              {isRescued ? 'ደብቅ' : 'ክፈት'}
                            </button>
                          </div>
                          {isRescued && (
                            <div className="mq-absent-clue-text">
                              <p className="mq-absent-clue-title">{c.title}</p>
                              <p>{c.content}</p>
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* LIVE GEMINI AI GAME MASTER — Socratic Tabletop Nudge (Spoiler-Free!) */}
          <section className="mq-ai-gm-card" data-testid="mq-ai-gm-card">
            <div className="mq-ai-gm-head">
              <div>
                <span className="mq-ai-badge">✨ AI ጠረጴዛ አስተባባሪ</span>
                <h3>ተቸገራችሁ ወይም ተከራከራችሁ?</h3>
                <p>መልሱን ሳይነግራችሁ ትክክለኛውን ጥያቄ ይጠይቃችኋል!</p>
              </div>
              <button
                type="button"
                className="mq-game-btn mq-game-btn-gold"
                onClick={() => void handleRequestAiNudge()}
                disabled={aiNudgeLoading}
                data-testid="mq-ai-nudge-btn"
              >
                <Sparkles size={16} />
                <span>
                  {aiNudgeLoading
                    ? 'እያሰበ ነው...'
                    : aiNudge
                      ? 'ሌላ የAI ጥያቄ'
                      : 'የAI ፍንጭ ጠይቅ'}
                </span>
              </button>
            </div>

            {aiNudgeError && (
              <p className="mq-ai-error" role="alert" data-testid="mq-ai-nudge-error">
                {aiNudgeError}
              </p>
            )}

            {aiNudge && (
              <div className="mq-ai-nudge-result" data-testid="mq-ai-nudge-result">
                <span className="mq-ai-vibe">{aiNudge.vibeTag}</span>
                <p className="mq-ai-question">«{aiNudge.nudgeQuestion}»</p>
                {aiNudge.focusTip && <p className="mq-ai-tip">💡 {aiNudge.focusTip}</p>}
              </div>
            )}

            {/* Collapsible Standard 3-Lantern Fallback */}
            <div className="mq-standard-hints-wrap">
              <button
                type="button"
                className="mq-text-toggle"
                onClick={() => setShowStandardHints((v) => !v)}
                data-testid="mq-standard-hints-toggle"
              >
                <Lightbulb size={15} />
                <span>መደበኛ ፍንጮች ({unlockedHints}/3)</span>
                {showStandardHints ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
              </button>

              {showStandardHints && (
                <div className="mq-lantern-list">
                  {session.briefingSnapshot.hints.map((hint) => {
                    const isOpen = unlockedHints >= hint.level
                    const canOpenNow = hint.level === unlockedHints + 1 && Boolean(onUnlockHint)
                    return (
                      <div key={hint.level} className={`mq-lantern ${isOpen ? 'is-lit' : ''}`}>
                        {isOpen ? (
                          <div className="mq-lantern-open">
                            <span className="mq-lantern-num">ፍንጭ {hint.level}</span>
                            <p>{hint.text}</p>
                          </div>
                        ) : (
                          <button
                            type="button"
                            className="mq-lantern-locked"
                            disabled={!canOpenNow || busyAction !== null}
                            onClick={() => void handleRevealHint(hint.level)}
                            data-testid={`mq-unlock-hint-${hint.level}`}
                          >
                            <Lightbulb size={15} />
                            <span>
                              {canOpenNow
                                ? `ፍንጭ ${hint.level} ክፈት`
                                : `ፍንጭ ${hint.level} (ዝግ)`}
                            </span>
                          </button>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </section>

          {/* Dramatic Truth Seal */}
          <section className="mq-truth-seal" data-testid="mq-truth-seal">
            <h3>ሁላችሁም በአንድ መልስ ተስማማችሁ?</h3>
            <p>መልሳችሁን በድምፅ ተናግራችሁ ማኅተሙን ስበሩ!</p>

            {isRevealed ? (
              <button
                type="button"
                className="mq-game-btn mq-game-btn-gold"
                onClick={() => setPhase('truth')}
                data-testid="mq-go-revelation-btn"
              >
                <Sparkles size={17} />
                <span>እውነቱን እይ</span>
                <ArrowRight size={17} />
              </button>
            ) : !confirmTruthSeal ? (
              <button
                type="button"
                className="mq-game-btn mq-game-btn-gold"
                onClick={() => {
                  playHotspotPing(soundEnabled)
                  setConfirmTruthSeal(true)
                }}
                data-testid="mq-reveal-truth-prompt-btn"
              >
                <Sparkles size={17} />
                <span>እውነቱን ግለጥ!</span>
              </button>
            ) : (
              <div className="mq-confirm-box" data-testid="mq-confirm-reveal-box">
                <p>ሁላችሁም ዝግጁ ናችሁ? አሁን መልሱ ይገለጣል!</p>
                <div className="mq-confirm-actions">
                  <button
                    type="button"
                    className="mq-game-btn mq-game-btn-gold"
                    disabled={busyAction !== null}
                    onClick={() => void handleRevealTruthTogether()}
                    data-testid="mq-confirm-reveal-btn"
                  >
                    <CheckCircle2 size={17} />
                    <span>{busyAction === 'reveal-truth' ? 'እየተገለጠ...' : 'አዎ — ክፈቱት!'}</span>
                  </button>
                  <button
                    type="button"
                    className="mq-game-btn mq-game-btn-ghost"
                    onClick={() => setConfirmTruthSeal(false)}
                  >
                    ቆይ ትንሽ
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {/* =================================================================
          PHASE 3: እውነት — Climax Reveal + 3-Card Heart Deck + AI Question + Next-Week Teaser
          ================================================================= */}
      {session && phase === 'truth' && (
        <div className="mq-view-stack" data-testid="mq-revelation-view">
          <section className="mq-reveal-banner mq-reveal-dramatic">
            <span className="mq-reveal-kicker">
              <Sparkles size={15} />
              <span>ሚስጥሩ ተፈታ!</span>
            </span>
            <h2 className="mq-reveal-answer" data-testid="mq-revealed-answer">
              {solution?.solution.correctAnswerDisplay ?? 'እውነቱ ተገልጧል!'}
            </h2>
            {solution?.solution.fullReasoning && (
              <p className="mq-reveal-story">{solution.solution.fullReasoning}</p>
            )}

            {solution && solution.solution.clueConnections.length > 0 && (
              <div className="mq-connections-wrap">
                <button
                  type="button"
                  className="mq-text-toggle"
                  onClick={() => setShowClueConnections((v) => !v)}
                  data-testid="mq-connections-toggle"
                >
                  <Puzzle size={15} />
                  <span>ፍንጮቹ እንዴት ተገጣጠሙ?</span>
                  {showClueConnections ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                </button>

                {showClueConnections && (
                  <ul className="mq-connections-list">
                    {solution.solution.clueConnections.map((conn) => (
                      <li key={conn.clueId}>
                        <strong>{conn.clueTitle}</strong>
                        <span>{conn.howItConnects}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </section>

          {/* Compact 3-Card Heart Deck (Scripture · Campus Life · Prayer) */}
          <section className="mq-heart-deck" data-testid="mq-lesson-deck">
            <div className="mq-heart-deck-head">
              <h3>
                <HeartHandshake size={18} /> የልብ ውይይት ካርዶች
              </h3>
              <div className="mq-deck-actions">
                <button
                  type="button"
                  className="mq-shuffle-btn"
                  onClick={() => {
                    playCardFlipSound(soundEnabled)
                    setBonusQuestionIndex((i) => i + 1)
                  }}
                  data-testid="mq-next-question-btn"
                >
                  <RefreshCw size={14} />
                  <span>ቀጣይ ጥያቄ</span>
                </button>
                <button
                  type="button"
                  className="mq-shuffle-btn mq-shuffle-btn-ai"
                  disabled={aiReflectionLoading}
                  onClick={() => void handleRequestAiReflection()}
                  data-testid="mq-ai-reflection-btn"
                >
                  <Sparkles size={14} />
                  <span>{aiReflectionLoading ? 'እየፈጠረ...' : 'አዲስ የAI ጥያቄ'}</span>
                </button>
              </div>
            </div>

            {aiReflectionError && (
              <p className="mq-ai-error" role="alert">
                {aiReflectionError}
              </p>
            )}

            {aiReflection && (
              <div className="mq-ai-reflection-card" data-testid="mq-ai-reflection-result">
                <span className="mq-ai-badge">✨ ለ{familyName} የተዘጋጀ የAI ውይይት</span>
                <p className="mq-ai-question">«{aiReflection.reflectionQuestion}»</p>
                <p className="mq-ai-tip">🎯 የሳምንቱ እርምጃ፦ {aiReflection.dailyChallenge}</p>
                <p className="mq-ai-prayer">🙏 ጸሎት፦ {aiReflection.prayerPrompt}</p>
              </div>
            )}

            <div className="mq-lesson-grid">
              {heartCards.map((card) => {
                const isOpen = Boolean(flippedCards[card.id])
                return (
                  <button
                    key={card.id}
                    type="button"
                    className={`mq-lesson-card mq-lesson-${card.kind} ${isOpen ? 'is-open' : ''}`}
                    onClick={() => {
                      playCardFlipSound(soundEnabled)
                      setFlippedCards((prev) => ({ ...prev, [card.id]: !prev[card.id] }))
                    }}
                    aria-expanded={isOpen}
                    data-testid={`mq-lesson-card-${card.id}`}
                  >
                    <div className="mq-lesson-card-top">
                      <span className="mq-lesson-badge">{card.badge}</span>
                      <span className="mq-lesson-flip-hint">{isOpen ? 'ተከፍቷል' : 'ንካና ክፈት'}</span>
                    </div>

                    {isOpen ? (
                      <div className="mq-lesson-card-body">
                        <h4>
                          {card.kind === 'scripture' && <BookOpen size={15} />}
                          {card.kind === 'life' && <HeartHandshake size={15} />}
                          {card.kind === 'prayer' && <Flame size={15} />}
                          <span>{card.title}</span>
                        </h4>
                        <p className="mq-lesson-main">{card.body}</p>
                        {card.highlight && <p className="mq-lesson-extra">{card.highlight}</p>}
                      </div>
                    ) : (
                      <div className="mq-lesson-card-closed">
                        <span className="mq-lesson-closed-title">{card.title}</span>
                        <span className="mq-lesson-closed-sub">ካርዱን ለመገልበጥ ንካ</span>
                      </div>
                    )}
                  </button>
                )
              })}
            </div>
          </section>

          {/* Zeigarnik Cliffhanger: Next Week Locked Teaser + Family Streak */}
          {nextWeekTeaser && (
            <section className="mq-next-teaser" data-testid="mq-next-week-teaser">
              <div className="mq-next-teaser-top">
                <span className="mq-next-lock">
                  <Lock size={14} /> የሚቀጥለው ሳምንት ሚስጥር · ሳምንት {nextWeekTeaser.weekNumber}
                </span>
                <span className="mq-streak-pill">
                  {streak.badgeEmoji} {streak.badgeLabel} ({streak.solvedCount})
                </span>
              </div>
              <h4>{nextWeekTeaser.title}</h4>
              <p>{nextWeekTeaser.subtitle}</p>
            </section>
          )}
        </div>
      )}

      {/* =================================================================
          HISTORY ARCHIVE
          ================================================================= */}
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
