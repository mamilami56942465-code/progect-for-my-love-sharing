import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Coffee,
  Compass,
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
} from 'lucide-react'
import bunaFellowshipImg from '../../assets/images/mq_scene_buna_fellowship_1797235719273.jpg'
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
  NATURAL_CATEGORY_LABELS,
  NATURAL_DIFFICULTY_LABELS,
  NATURAL_ROLE_LABELS,
  resolveInitialGameView,
  type GameViewMode,
} from '../gameFlow'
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

// Keep exported HubTab union backwards-compatible with all callers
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

const INTRO_SEEN_KEY = 'mq_seen_intro_v2'
const TIMER_DEFAULT_SECONDS = 5 * 60

function readIntroSeen(): boolean {
  try {
    return typeof window !== 'undefined' && window.localStorage.getItem(INTRO_SEEN_KEY) === '1'
  } catch {
    return false
  }
}

function saveIntroSeen(): void {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(INTRO_SEEN_KEY, '1')
    }
  } catch {
    // Ignore storage errors
  }
}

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
  const [hasSeenIntro, setHasSeenIntro] = useState<boolean>(() => readIntroSeen())
  const [introImgFailed, setIntroImgFailed] = useState(false)
  const [tableImgFailed, setTableImgFailed] = useState(false)

  const isRevealed = Boolean(
    session &&
      (session.status === 'revealed' ||
        session.status === 'completed' ||
        session.status === 'submitted'),
  )
  const isTableUnlocked = Boolean(session && (session.currentStage >= 2 || isRevealed))

  const [viewMode, setViewMode] = useState<GameViewMode>(() => {
    if (initialTab === 'history') return 'history'
    if (initialTab === 'clue') return 'clue'
    return resolveInitialGameView({
      hasSession: Boolean(session),
      hasSeenIntro: readIntroSeen(),
      isRevealed,
      isTableUnlocked,
    })
  })

  // Physical Table Unlock Ceremony state (2-code side-by-side handshake)
  const [showGatePanel, setShowGatePanel] = useState(false)
  const [codeOneInput, setCodeOneInput] = useState<string | null>(null)
  const [codeTwo, setCodeTwo] = useState('')
  const [gateError, setGateError] = useState<string | null>(null)
  const [busyAction, setBusyAction] = useState<string | null>(null)
  const [actionNotice, setActionNotice] = useState<string | null>(null)

  // Track whether viewer has opened their personal wax-sealed clue
  const [clueOpened, setClueOpened] = useState(false)

  // Act 3: Physical Tabletop Investigation Board state (pure local helpers — ZERO online solving!)
  const [timerSeconds, setTimerSeconds] = useState<number>(TIMER_DEFAULT_SECONDS)
  const [timerRunning, setTimerRunning] = useState<boolean>(false)
  const [assembledPieces, setAssembledPieces] = useState<Record<string, boolean>>({})
  const [showMyClueAtTable, setShowMyClueAtTable] = useState(false)
  const [showAbsentRescue, setShowAbsentRescue] = useState(false)
  const [rescuedClueIds, setRescuedClueIds] = useState<Record<string, boolean>>({})
  const [confirmTruthSeal, setConfirmTruthSeal] = useState(false)
  const [showUnsealCurtain, setShowUnsealCurtain] = useState(false)
  const curtainTimerRef = useRef<number | null>(null)

  // Act 4 & Act 5: Shared Revelation + Meaningful Lesson 4-card 3D deck
  const [flippedLessonCards, setFlippedLessonCards] = useState<Record<string, boolean>>({
    truth: true,
    scripture: true,
  })
  const [bonusQuestionIndex, setBonusQuestionIndex] = useState(0)
  const [showClueConnections, setShowClueConnections] = useState(true)

  const gameShellRef = useRef<HTMLDivElement | null>(null)
  const hasMountedRef = useRef(false)

  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true
      return
    }
    gameShellRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [viewMode])

  useEffect(() => {
    return () => {
      if (curtainTimerRef.current !== null) {
        window.clearTimeout(curtainTimerRef.current)
      }
    }
  }, [])

  // Automatically shift to revelation when session transitions into revealed (unless curtain is active)
  const prevRevealedRef = useRef(isRevealed)
  useEffect(() => {
    if (!prevRevealedRef.current && isRevealed && !showUnsealCurtain) {
      setViewMode('revelation')
    }
    prevRevealedRef.current = isRevealed
  }, [isRevealed, showUnsealCurtain])

  // Gentle 1-second tabletop discussion countdown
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
    for (const m of familyMembers) {
      if (m.memberId) ids.add(m.memberId)
    }
    for (const c of clues) {
      if (c.assignedMemberId) ids.add(c.assignedMemberId)
    }
    if (viewerMemberId) ids.add(viewerMemberId)
    return Array.from(ids)
  }, [familyMembers, clues, viewerMemberId])

  // Every family member's mystery piece slot (ordered deterministically for the 3D Mystery Board)
  const mysteryPieces = useMemo(() => {
    const byMember = new Map<
      string,
      {
        pieceNumber: number
        memberId: string
        name: string
        clue: MysteryClueAssignmentDoc | null
      }
    >()
    let idx = 1
    for (const c of clues) {
      if (!c.assignedMemberId) continue
      if (!byMember.has(c.assignedMemberId)) {
        byMember.set(c.assignedMemberId, {
          pieceNumber: idx,
          memberId: c.assignedMemberId,
          name: c.assignedMemberName,
          clue: c,
        })
        idx += 1
      }
    }
    for (const m of familyMembers) {
      if (!byMember.has(m.memberId)) {
        byMember.set(m.memberId, {
          pieceNumber: idx,
          memberId: m.memberId,
          name: m.fullName,
          clue: null,
        })
        idx += 1
      }
    }
    return Array.from(byMember.values())
  }, [clues, familyMembers])

  const myPieceEntry = useMemo(
    () => mysteryPieces.find((p) => p.memberId === viewerMemberId) ?? null,
    [mysteryPieces, viewerMemberId],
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

  const canFacilitate = viewerIsFamilyParent || viewerIsLeader

  const handleToggleSound = () => {
    const next = !soundEnabled
    setSoundEnabled(next)
    saveSoundEnabled(next)
    if (next) playHotspotPing(true)
  }

  const returnToActiveView = (): GameViewMode => {
    if (!session) return history.length > 0 ? 'history' : 'intro'
    if (isRevealed) return 'revelation'
    if (isTableUnlocked) return 'table'
    return 'discovery'
  }

  const handleEnterFromIntro = () => {
    saveIntroSeen()
    setHasSeenIntro(true)
    playHotspotPing(soundEnabled)
    setViewMode(returnToActiveView())
  }

  const handleOpenTableAsFacilitator = async () => {
    if (!session) return
    setGateError(null)
    setActionNotice(null)
    setBusyAction('unlock-table')
    try {
      if (onAdvanceStage && session.currentStage < 2) {
        await onAdvanceStage(2)
      }
      playTableUnlockChord(soundEnabled)
      setShowGatePanel(false)
      setViewMode('table')
    } catch (err) {
      setGateError(err instanceof Error ? err.message : 'ጠረጴዛውን መክፈት አልተቻለም።')
    } finally {
      setBusyAction(null)
    }
  }

  const handleOpenTableWithHandshake = async () => {
    if (!session) return
    setGateError(null)
    setActionNotice(null)

    const check = verifyTableHandshakeCodes({
      sessionId: session.id,
      participantMemberIds,
      enteredCodes: [effectiveCodeOne, codeTwo],
      viewerMemberId,
    })

    if (!check.valid) {
      setGateError(check.reason ?? 'ሁለቱ የጠረጴዛ ኮዶች አልተዛመዱም — እንደገና ሞክር።')
      return
    }

    setBusyAction('unlock-handshake')
    try {
      if (onAdvanceStage && session.currentStage < 2) {
        await onAdvanceStage(2)
      }
      playTableUnlockChord(soundEnabled)
      setShowGatePanel(false)
      setViewMode('table')
    } catch (err) {
      setGateError(err instanceof Error ? err.message : 'ጠረጴዛውን መክፈት አልተቻለም።')
    } finally {
      setBusyAction(null)
    }
  }

  const handleRevealHint = async (level: 1 | 2 | 3) => {
    if (!onUnlockHint) return
    setBusyAction(`hint-${level}`)
    setActionNotice(null)
    try {
      await onUnlockHint(level)
      playCardFlipSound(soundEnabled)
    } catch (err) {
      setActionNotice(err instanceof Error ? err.message : 'ፍንጩን መክፈት አልተቻለም።')
    } finally {
      setBusyAction(null)
    }
  }

  const handleBreakTruthSeal = async () => {
    if (!onSubmitOfficialAnswer) return
    setBusyAction('reveal-truth')
    setActionNotice(null)
    setShowUnsealCurtain(true)
    playSuspenseBuild(soundEnabled)
    try {
      await onSubmitOfficialAnswer({
        rawAnswer: 'in-person-table-reveal',
        displayAnswer: 'በአካል ተገናኝተን ፈትተነዋል',
        reasoningNote: '',
      })
      setConfirmTruthSeal(false)
      curtainTimerRef.current = window.setTimeout(() => {
        playTruthRevealChime(soundEnabled)
        setShowUnsealCurtain(false)
        setViewMode('revelation')
      }, 1050)
    } catch (err) {
      setShowUnsealCurtain(false)
      setActionNotice(err instanceof Error ? err.message : 'እውነቱን መክፈት አልተቻለም።')
    } finally {
      setBusyAction(null)
    }
  }

  const handleArchiveWeek = async () => {
    if (!onCompleteSession) return
    setBusyAction('archive')
    setActionNotice(null)
    try {
      await onCompleteSession()
      playTableUnlockChord(soundEnabled)
      setActionNotice('የዚህ ሳምንት ሚስጥር በቤተሰብ ታሪክ ውስጥ ተመዝግቧል።')
    } catch (err) {
      setActionNotice(err instanceof Error ? err.message : 'መመዝገብ አልተቻለም።')
    } finally {
      setBusyAction(null)
    }
  }

  const togglePieceAssembled = (memberId: string) => {
    const willBeOn = !assembledPieces[memberId]
    const nextState = { ...assembledPieces, [memberId]: willBeOn }
    const nextAssembled = mysteryPieces.filter((p) => nextState[p.memberId]).length
    if (willBeOn && mysteryPieces.length > 0 && nextAssembled === mysteryPieces.length) {
      playTableUnlockChord(soundEnabled)
    } else if (willBeOn) {
      playPieceLockSound(soundEnabled)
    } else {
      playCardFlipSound(soundEnabled)
    }
    setAssembledPieces(nextState)
  }

  const toggleRescueClue = (clueId: string, memberId: string) => {
    const nextOpen = !rescuedClueIds[clueId]
    playCardFlipSound(soundEnabled)
    setRescuedClueIds((prev) => ({ ...prev, [clueId]: nextOpen }))
    if (nextOpen) {
      setAssembledPieces((prev) => ({ ...prev, [memberId]: true }))
    }
  }

  const toggleLessonCard = (cardId: string) => {
    playCardFlipSound(soundEnabled)
    setFlippedLessonCards((prev) => ({ ...prev, [cardId]: !prev[cardId] }))
  }

  const assembledCount = mysteryPieces.filter((p) => assembledPieces[p.memberId]).length
  const totalPieces = mysteryPieces.length
  const assemblyPct = totalPieces > 0 ? Math.round((assembledCount / totalPieces) * 100) : 0

  const timerPct = (timerSeconds / TIMER_DEFAULT_SECONDS) * 100
  const ringCircumference = 2 * Math.PI * 34
  const ringDashOffset = ringCircumference * (1 - timerPct / 100)

  const unlockedHints = session
    ? session.briefingSnapshot.hints.filter((h) => h.level <= session.unlockedHintLevel)
    : []

  const otherMembersWithClues = useMemo(
    () =>
      mysteryPieces.filter(
        (p) => p.memberId !== viewerMemberId && p.clue !== null,
      ),
    [mysteryPieces, viewerMemberId],
  )

  return (
    <div className="mq-root" data-testid="mystery-quest-member-hub">
      <div className="mq-game-shell" ref={gameShellRef}>
        {/* Dramatic Suspense Curtain when Unsealing the Official Truth */}
        {showUnsealCurtain && (
          <div
            className="mq-unseal-curtain"
            role="status"
            aria-live="polite"
            data-testid="mq-unseal-curtain"
          >
            <div className="mq-unseal-curtain-inner">
              <span className="mq-unseal-ring" aria-hidden="true" />
              <Sparkles size={34} className="mq-unseal-star" aria-hidden="true" />
              <h3>የታሸገው እውነት እየተገለጠ ነው...</h3>
              <p>የ{familyName} ፍንጮች በሙሉ እየተገጣጠሙ ነው!</p>
            </div>
          </div>
        )}

        {/* Compact Tabletop Game Header */}
        <header className="mq-topbar">
          <div className="mq-topbar-left">
            {onBack && (
              <button
                type="button"
                className="mq-top-icon-btn"
                onClick={onBack}
                aria-label="ተመለስ"
              >
                <ArrowLeft size={17} aria-hidden="true" />
                <span>ተመለስ</span>
              </button>
            )}
            <div className="mq-topbar-identity">
              <span className="mq-topbar-family">{familyName}</span>
              <span className="mq-topbar-meta">
                {session
                  ? `ሳምንት ${session.weekNumber} · ${NATURAL_CATEGORY_LABELS[session.briefingSnapshot.category]} · ${NATURAL_DIFFICULTY_LABELS[session.briefingSnapshot.difficulty]}`
                  : 'ሳምንታዊ የቤተሰብ ሚስጥር'}
              </span>
            </div>
          </div>

          <div className="mq-topbar-actions">
            <button
              type="button"
              className={`mq-top-icon-btn ${viewMode === 'intro' ? 'mq-top-icon-active' : ''}`}
              onClick={() => {
                playHotspotPing(soundEnabled)
                setViewMode(viewMode === 'intro' ? returnToActiveView() : 'intro')
              }}
              aria-label="እንዴት እንጫወት?"
              data-testid="mq-guide-btn"
            >
              <HelpCircle size={17} aria-hidden="true" />
              <span className="mq-hide-xs">አጨዋወት</span>
            </button>

            {history.length > 0 && (
              <button
                type="button"
                className={`mq-top-icon-btn ${viewMode === 'history' ? 'mq-top-icon-active' : ''}`}
                onClick={() => {
                  playHotspotPing(soundEnabled)
                  setViewMode(viewMode === 'history' ? returnToActiveView() : 'history')
                }}
                aria-label="ያለፉ ሳምንታት"
                data-testid="mq-history-btn"
              >
                <History size={17} aria-hidden="true" />
                <span className="mq-hide-xs">ታሪክ ({history.length})</span>
              </button>
            )}

            <button
              type="button"
              className="mq-top-icon-btn"
              onClick={handleToggleSound}
              aria-label={soundEnabled ? 'ድምፅ ዝጋ' : 'ድምፅ ክፈት'}
              data-testid="mq-sound-toggle"
            >
              {soundEnabled ? (
                <Volume2 size={17} aria-hidden="true" />
              ) : (
                <VolumeX size={17} aria-hidden="true" />
              )}
            </button>
          </div>
        </header>

        {/* 5-Act Journey Progress Bar (Discovery -> Clue -> Investigation -> Revelation -> Lesson) */}
        {session && viewMode !== 'intro' && viewMode !== 'history' && (
          <nav className="mq-journey-bar mq-journey-5act" aria-label="የሚስጥሩ 5 ደረጃዎች">
            <button
              type="button"
              className={`mq-journey-step ${viewMode === 'discovery' ? 'mq-journey-active' : ''} ${
                clueOpened || isTableUnlocked ? 'mq-journey-done' : ''
              }`}
              onClick={() => {
                playHotspotPing(soundEnabled)
                setViewMode('discovery')
              }}
              data-testid="mq-step-discovery"
            >
              <span className="mq-journey-num">1</span>
              <span className="mq-journey-label">መግቢያ</span>
            </button>

            <button
              type="button"
              className={`mq-journey-step ${viewMode === 'clue' ? 'mq-journey-active' : ''} ${
                clueOpened || isTableUnlocked ? 'mq-journey-done' : ''
              }`}
              onClick={() => {
                playHotspotPing(soundEnabled)
                setViewMode('clue')
              }}
              data-testid="mq-step-clue"
            >
              <span className="mq-journey-num">2</span>
              <span className="mq-journey-label">ፍንጭህ</span>
            </button>

            <button
              type="button"
              className={`mq-journey-step ${viewMode === 'table' ? 'mq-journey-active' : ''} ${
                isRevealed ? 'mq-journey-done' : ''
              }`}
              onClick={() => {
                playHotspotPing(soundEnabled)
                if (isTableUnlocked) {
                  setViewMode('table')
                } else {
                  setViewMode('clue')
                  setShowGatePanel(true)
                }
              }}
              data-testid="mq-step-table"
            >
              <span className="mq-journey-num">3</span>
              <span className="mq-journey-label">ምርመራ</span>
            </button>

            <button
              type="button"
              className={`mq-journey-step ${viewMode === 'revelation' ? 'mq-journey-active' : ''} ${
                isRevealed && viewMode === 'lesson' ? 'mq-journey-done' : ''
              }`}
              disabled={!isRevealed}
              onClick={() => {
                if (!isRevealed) return
                playHotspotPing(soundEnabled)
                setViewMode('revelation')
              }}
              data-testid="mq-step-revelation"
            >
              <span className="mq-journey-num">4</span>
              <span className="mq-journey-label">እውነት</span>
            </button>

            <button
              type="button"
              className={`mq-journey-step ${viewMode === 'lesson' ? 'mq-journey-active' : ''}`}
              disabled={!isRevealed}
              onClick={() => {
                if (!isRevealed) return
                playCardFlipSound(soundEnabled)
                setViewMode('lesson')
              }}
              data-testid="mq-step-lesson"
            >
              <span className="mq-journey-num">5</span>
              <span className="mq-journey-label">ትምህርት</span>
            </button>
          </nav>
        )}

        <div className="mq-game-body">
          {actionNotice && (
            <div className="mq-game-notice" role="status">
              {actionNotice}
            </div>
          )}

          {/* =================================================================
              ACT 0: SHORT, ENGAGING VISUAL WELCOME / HOW TO PLAY
              ================================================================= */}
          {viewMode === 'intro' && (
            <section className="mq-intro-stage mq-act-enter" data-testid="mq-intro-stage">
              <div className="mq-intro-banner">
                {!introImgFailed ? (
                  <img
                    src={bunaFellowshipImg}
                    alt="ቤተሰብ በቡና ጠረጴዛ ዙሪያ ሲጫወቱ"
                    referrerPolicy="no-referrer"
                    className="mq-intro-img"
                    onError={() => setIntroImgFailed(true)}
                  />
                ) : (
                  <div className="mq-stage-fallback" aria-hidden="true" />
                )}
                <div className="mq-intro-scrim" aria-hidden="true" />
                <div className="mq-intro-hero-copy">
                  <span className="mq-intro-kicker">
                    <Compass size={15} aria-hidden="true" />
                    <span>የቤተሰብ ሚስጥር ጨዋታ</span>
                  </span>
                  <h2 className="mq-intro-title">
                    እያንዳንዳችን አንድ ቁራጭ ይዘናል — ካልተገናኘን አይፈታም!
                  </h2>
                  <p className="mq-intro-sub">
                    በ{familyName} ውስጥ ማንም ተመልካች የለም! እያንዳንዱ አባል የራሱን የታሸገ ቁራጭ ይቀበላል፤ ቡና ወይም
                    ስብሰባ ላይ ፊት ለፊት ተገናኝታችሁ ቁራጮቻችሁን አገናኙ፣ እውነቱን ግለጡና ከቃሉ ጋር ወደ ሕይወታችሁ ውሰዱት።
                  </p>
                </div>
              </div>

              <div className="mq-intro-steps">
                <article className="mq-intro-step-card">
                  <div className="mq-intro-step-icon">
                    <KeyRound size={20} aria-hidden="true" />
                  </div>
                  <h3>1. ቁራጭህን ስበር</h3>
                  <p>
                    እያንዳንዱ የቤተሰብ አባል የራሱ ልዩ የታሸገ ፍንጭ አለው። ማኅተሙን ሰብረህ አንብብ — ግን በስልክ አትላከው!
                  </p>
                </article>

                <article className="mq-intro-step-card">
                  <div className="mq-intro-step-icon">
                    <Coffee size={20} aria-hidden="true" />
                  </div>
                  <h3>2. ፊት ለፊት አገናኙ</h3>
                  <p>
                    ስትሰበሰቡ የምርመራ ሰሌዳውን ክፈቱ። ሁሉም ቁራጩን ሲናገር ካርዱ ይገለበጣል — ሙሉው ሥዕል ይታያል!
                  </p>
                </article>

                <article className="mq-intro-step-card">
                  <div className="mq-intro-step-icon">
                    <HeartHandshake size={20} aria-hidden="true" />
                  </div>
                  <h3>3. እውነትና ትምህርት</h3>
                  <p>
                    መልሱን ከገመታችሁ በኋላ እውነቱን ክፈቱ፤ ለጊቢ ሕይወታችሁና ለእምነታችሁ የሚሆን ጥልቅ ትምህርት አብራችሁ ተካፈሉ።
                  </p>
                </article>
              </div>

              {session ? (
                <div className="mq-intro-cta-row">
                  <button
                    type="button"
                    className="mq-game-btn mq-game-btn-gold mq-game-btn-lg"
                    onClick={handleEnterFromIntro}
                    data-testid="mq-enter-game-btn"
                  >
                    <Sparkles size={18} aria-hidden="true" />
                    <span>{hasSeenIntro ? 'ወደ ጨዋታው ተመለስ' : 'ሚስጥሩን ጀምር'}</span>
                    <ArrowRight size={18} aria-hidden="true" />
                  </button>
                </div>
              ) : (
                <div className="mq-empty-session-note">
                  <p>
                    የዚህ ሳምንት አዲስ ሚስጥር ገና በመሪዎች አልተጀመረም። እንደተጀመረ እዚህ ጋር የታሸገ ቁራጭህ ይጠብቅሃል!
                  </p>
                  {history.length > 0 && (
                    <button
                      type="button"
                      className="mq-game-btn mq-game-btn-outline"
                      onClick={() => setViewMode('history')}
                    >
                      <History size={16} aria-hidden="true" />
                      <span>ያለፉትን ሳምንታት ታሪክ እይ ({history.length})</span>
                    </button>
                  )}
                </div>
              )}
            </section>
          )}

          {/* =================================================================
              ACT 1: DISCOVERY — LIVING SCENE & WHOLE-FAMILY ESSENTIAL ROSTER
              ================================================================= */}
          {viewMode === 'discovery' && session && (
            <div className="mq-solo-stack mq-act-enter" data-testid="mq-discovery-stage">
              <MysteryVisualStage
                category={session.briefingSnapshot.category}
                title={session.briefingSnapshot.title}
                setting={session.briefingSnapshot.setting}
                briefing={session.briefingSnapshot.briefing}
                centralQuestion={session.briefingSnapshot.centralQuestion}
                leads={session.briefingSnapshot.investigationLeads}
                soundEnabled={soundEnabled}
              />

              {/* Direct Dramatic Transition into Act 2: Your Sealed Personal Piece */}
              <section className="mq-next-act-banner" data-testid="mq-to-clue-banner">
                <div className="mq-next-act-copy">
                  <span className="mq-next-act-kicker">
                    <Puzzle size={15} aria-hidden="true" />
                    <span>
                      {myPieceEntry
                        ? `ቁራጭ ${myPieceEntry.pieceNumber} ከ ${totalPieces} ለአንተ ታሽጓል`
                        : `ሁሉም ${totalPieces} አባላት የራሳቸው ቁራጭ አላቸው`}
                    </span>
                  </span>
                  <h3>የአንተን ሚስጥራዊ ቁራጭ ለመስበር ዝግጁ ነህ?</h3>
                  <p>
                    እያንዳንዱ የ{familyName} አባል የተለየ ቁራጭ ይዟል። የአንተ ቁራጭ ሳይነገር ሚስጥሩ ሙሉ በሙሉ አይፈታም!
                  </p>
                </div>
                <button
                  type="button"
                  className="mq-game-btn mq-game-btn-gold mq-game-btn-lg"
                  onClick={() => {
                    playSuspenseBuild(soundEnabled)
                    setViewMode('clue')
                  }}
                  data-testid="mq-go-to-clue-btn"
                >
                  <KeyRound size={18} aria-hidden="true" />
                  <span>ወደ ፍንጭህ ሂድ</span>
                  <ArrowRight size={18} aria-hidden="true" />
                </button>
              </section>

              {/* Whole-Family Roster — Every Member Holds an Essential Piece (Zero Spectators!) */}
              {mysteryPieces.length > 0 && (
                <section
                  className="mq-fellowship-roster"
                  aria-label="እያንዳንዱ አባል የያዘው የሚስጥር ቁራጭ"
                  data-testid="mq-essential-roster"
                >
                  <div className="mq-roster-head">
                    <div className="mq-table-card-head">
                      <h3 className="mq-section-title">
                        <Users size={18} aria-hidden="true" />
                        <span>ሁላችንም አስፈላጊ ነን — {totalPieces} ቁራጮች በ{totalPieces} እጆች</span>
                      </h3>
                    </div>
                    <p className="mq-section-sub">
                      ማንም ተመልካች የለም! እያንዳንዱ አባል የተለየ ፍንጭ ይዟል — ቡና ወይም ስብሰባ ላይ ፊት ለፊት አገናኟቸው።
                    </p>
                  </div>
                  <ul className="mq-roster-grid">
                    {mysteryPieces.map((piece) => {
                      const isMe = piece.memberId === viewerMemberId
                      return (
                        <li
                          key={piece.memberId}
                          className={`mq-roster-card ${isMe ? 'mq-roster-card-me' : ''}`}
                        >
                          <span className="mq-roster-avatar" aria-hidden="true">
                            #{piece.pieceNumber}
                          </span>
                          <div className="mq-roster-info">
                            <span className="mq-roster-name">
                              {piece.name}
                              {isMe ? ' (አንተ)' : ''}
                            </span>
                            <span className="mq-roster-hint">
                              {isMe
                                ? 'የአንተ ልዩ ቁራጭ ተዘጋጅቷል'
                                : piece.clue
                                  ? `${NATURAL_ROLE_LABELS[piece.clue.assignedRole]} · ቁራጭ #${piece.pieceNumber}`
                                  : 'የቤተሰብ መርማሪ'}
                            </span>
                          </div>
                          <Lock size={14} className="mq-roster-lock" aria-hidden="true" />
                        </li>
                      )
                    })}
                  </ul>
                </section>
              )}
            </div>
          )}

          {/* =================================================================
              ACT 2: INDIVIDUAL CLUE — 3D WAX-SEAL CRACK & FLIP + MEETUP DOOR
              ================================================================= */}
          {viewMode === 'clue' && session && (
            <div className="mq-solo-stack mq-act-enter" data-testid="mq-clue-stage">
              <SecretClueEnvelope
                viewerName={viewerName}
                familyName={familyName}
                clues={myClues}
                tableCode={myTableCode}
                soundEnabled={soundEnabled}
                pieceIndex={myPieceEntry?.pieceNumber ?? null}
                totalPieces={totalPieces}
                onOpened={() => setClueOpened(true)}
                onProceedToTable={() => {
                  if (isTableUnlocked) {
                    playTableUnlockChord(soundEnabled)
                    setViewMode('table')
                  } else {
                    playHotspotPing(soundEnabled)
                    setShowGatePanel(true)
                  }
                }}
              />

              {/* Physical Meetup Doorway (Zero online answer forms!) */}
              <section className="mq-meetup-door" data-testid="mq-meetup-gate">
                {isTableUnlocked ? (
                  <div className="mq-meetup-open-row">
                    <div>
                      <p className="mq-meetup-kicker">
                        <Unlock size={15} aria-hidden="true" />
                        <span>የምርመራ ጠረጴዛው ተከፍቷል</span>
                      </p>
                      <h3 className="mq-meetup-title">
                        ፊት ለፊት ተገናኝታችኋል — ቁራጮቻችሁን ለማገናኘት ግቡ!
                      </h3>
                    </div>
                    <button
                      type="button"
                      className="mq-game-btn mq-game-btn-gold"
                      onClick={() => {
                        playTableUnlockChord(soundEnabled)
                        setViewMode('table')
                      }}
                      data-testid="mq-enter-table-btn"
                    >
                      <Coffee size={17} aria-hidden="true" />
                      <span>ወደ ምርመራ ሰሌዳ ግባ</span>
                      <ArrowRight size={17} aria-hidden="true" />
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="mq-meetup-open-row">
                      <div>
                        <p className="mq-meetup-kicker">
                          <Coffee size={15} aria-hidden="true" />
                          <span>በአካል ሲገናኙ ብቻ</span>
                        </p>
                        <h3 className="mq-meetup-title">
                          ቡና፣ ምሳ ወይም ስብሰባ ላይ ተገናኝታችኋል?
                        </h3>
                        <p className="mq-meetup-desc">
                          ይህ ሚስጥር በስልክ ብቻ አይፈታም። ፊት ለፊት ስትሰበሰቡ ጠረጴዛውን ክፈቱና የሁላችሁንም ቁራጮች አገናኙ!
                        </p>
                      </div>
                      <button
                        type="button"
                        className="mq-game-btn mq-game-btn-gold"
                        onClick={() => {
                          playHotspotPing(soundEnabled)
                          setShowGatePanel((prev) => !prev)
                        }}
                        data-testid="mq-open-gate-btn"
                      >
                        <Unlock size={17} aria-hidden="true" />
                        <span>{showGatePanel ? 'ዝጋ' : 'በአካል ተገናኝተናል'}</span>
                      </button>
                    </div>

                    {showGatePanel && (
                      <div className="mq-gate-panel" data-testid="mq-gate-panel">
                        {canFacilitate && (
                          <div className="mq-gate-option">
                            <p className="mq-gate-option-title">
                              የቤተሰብ ወላጅ / መሪ ማረጋገጫ
                            </p>
                            <p className="mq-gate-option-sub">
                              ሁላችሁም ፊት ለፊት ከተቀመጣችሁ በአንድ ንካ የቤተሰቡን የምርመራ ሰሌዳ ክፈት።
                            </p>
                            <button
                              type="button"
                              className="mq-game-btn mq-game-btn-gold"
                              disabled={busyAction === 'unlock-table'}
                              onClick={handleOpenTableAsFacilitator}
                              data-testid="mq-facilitator-unlock-btn"
                            >
                              <Sparkles size={17} aria-hidden="true" />
                              <span>
                                {busyAction === 'unlock-table'
                                  ? 'እየተከፈተ ነው...'
                                  : 'ሁላችንም ተገናኝተናል — ጠረጴዛውን ክፈት'}
                              </span>
                            </button>
                          </div>
                        )}

                        <div className="mq-gate-option">
                          <p className="mq-gate-option-title">
                            ሁለት አባላት ጎን ለጎን ሆነው መክፈት
                          </p>
                          <p className="mq-gate-option-sub">
                            የአንተን ባለ 2 አሃዝ የጠረጴዛ ኮድ እና አጠገብህ የተቀመጠውን ጓደኛህን ኮድ አስገባ።
                          </p>
                          <div className="mq-handshake-inputs">
                            <label className="mq-code-field">
                              <span>ኮድ 1</span>
                              <input
                                type="text"
                                inputMode="numeric"
                                maxLength={2}
                                className="mq-code-input"
                                value={effectiveCodeOne}
                                onChange={(e) =>
                                  setCodeOneInput(e.target.value.replace(/\D/g, '').slice(0, 2))
                                }
                                placeholder="00"
                                data-testid="mq-handshake-code-1"
                              />
                            </label>
                            <span className="mq-plus-sign" aria-hidden="true">
                              +
                            </span>
                            <label className="mq-code-field">
                              <span>ኮድ 2 (የጓደኛህ)</span>
                              <input
                                type="text"
                                inputMode="numeric"
                                maxLength={2}
                                className="mq-code-input"
                                value={codeTwo}
                                onChange={(e) =>
                                  setCodeTwo(e.target.value.replace(/\D/g, '').slice(0, 2))
                                }
                                placeholder="00"
                                data-testid="mq-handshake-code-2"
                              />
                            </label>
                            <button
                              type="button"
                              className="mq-game-btn mq-game-btn-navy"
                              disabled={
                                busyAction === 'unlock-handshake' ||
                                effectiveCodeOne.length < 2 ||
                                codeTwo.length < 2
                              }
                              onClick={handleOpenTableWithHandshake}
                              data-testid="mq-handshake-unlock-btn"
                            >
                              <Unlock size={16} aria-hidden="true" />
                              <span>
                                {busyAction === 'unlock-handshake' ? 'እየተረጋገጠ...' : 'ክፈት'}
                              </span>
                            </button>
                          </div>
                        </div>

                        {gateError && (
                          <p className="mq-gate-error" role="alert">
                            {gateError}
                          </p>
                        )}
                      </div>
                    )}
                  </>
                )}
              </section>
            </div>
          )}

          {/* =================================================================
              ACT 3: GROUP INVESTIGATION — 3D MYSTERY BOARD (ZERO QUIZ FORMS!)
              ================================================================= */}
          {viewMode === 'table' && session && (
            <div className="mq-table-stack mq-act-enter" data-testid="mq-table-ceremony">
              {/* Warm Buna Fellowship Table Banner */}
              <section className="mq-table-banner">
                {!tableImgFailed ? (
                  <img
                    src={bunaFellowshipImg}
                    alt="የቤተሰብ የቡና ጠረጴዛ ሕብረት"
                    referrerPolicy="no-referrer"
                    className="mq-table-banner-img"
                    onError={() => setTableImgFailed(true)}
                  />
                ) : (
                  <div className="mq-stage-fallback" aria-hidden="true" />
                )}
                <div className="mq-intro-scrim" aria-hidden="true" />
                <div className="mq-table-banner-copy">
                  <span className="mq-intro-kicker">
                    <Coffee size={15} aria-hidden="true" />
                    <span>የ{familyName} የጋራ ምርመራ ሰሌዳ</span>
                  </span>
                  <h2 className="mq-table-banner-title">
                    እያንዳንዱ ቁራጭ ሲነገር ካርዱን ገልብጡ!
                  </h2>
                  <p className="mq-table-banner-q">
                    <strong>ዋናው ጥያቄ፡</strong> {session.briefingSnapshot.centralQuestion}
                  </p>
                </div>
              </section>

              {/* Quick Pocket Reminder of Viewer's Own Piece so they can read it aloud */}
              {myClues.length > 0 && (
                <section className="mq-pocket-clue">
                  <button
                    type="button"
                    className="mq-pocket-toggle"
                    onClick={() => {
                      playCardFlipSound(soundEnabled)
                      setShowMyClueAtTable((prev) => !prev)
                    }}
                    data-testid="mq-pocket-clue-toggle"
                  >
                    <span className="mq-pocket-toggle-label">
                      <KeyRound size={16} aria-hidden="true" />
                      <span>
                        የአንተን ቁራጭ ({myPieceEntry ? `#${myPieceEntry.pieceNumber}` : ''}) ለማንበብ{' '}
                        {showMyClueAtTable ? 'ደብቅ' : 'ክፈት'}
                      </span>
                    </span>
                    <span className="mq-pocket-state">{showMyClueAtTable ? 'ዝጋ' : 'እይ'}</span>
                  </button>
                  {showMyClueAtTable && (
                    <div className="mq-pocket-body">
                      {myClues.map((c) => (
                        <div key={c.id} className="mq-pocket-slip">
                          <h4>{c.title}</h4>
                          <p>{c.content}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              )}

              {/* 3D Mystery Assembly Board + Gentle Tabletop Timer */}
              <div className="mq-table-grid">
                {/* 3D Flippable Mystery Piece Tiles for ALL Family Members */}
                <section
                  className="mq-table-card mq-mystery-board-card"
                  aria-label="የቤተሰብ 3D የሚስጥር ቁራጭ ሰሌዳ"
                  data-testid="mq-mystery-board"
                >
                  <div className="mq-table-card-head">
                    <h3 className="mq-section-title">
                      <Puzzle size={18} aria-hidden="true" />
                      <span>የሚስጥሩ ቁራጮች ሰሌዳ</span>
                    </h3>
                    <span className="mq-table-counter" data-testid="mq-assembly-counter">
                      {assembledCount}/{totalPieces} ተገጣጥመዋል ({assemblyPct}%)
                    </span>
                  </div>

                  {/* Live Mystery Assembly Meter */}
                  <div className="mq-assembly-meter" aria-hidden="true">
                    <div
                      className={`mq-assembly-fill ${assemblyPct === 100 ? 'is-complete' : ''}`}
                      style={{ transform: `scaleX(${assemblyPct / 100})` }}
                    />
                  </div>

                  {totalPieces > 0 && assembledCount === totalPieces ? (
                    <div
                      className="mq-board-complete-banner"
                      role="status"
                      data-testid="mq-board-complete-banner"
                    >
                      <Sparkles size={17} aria-hidden="true" />
                      <span>
                        ድንቅ! ሁሉም {totalPieces} ቁራጮች ተገጣጥመዋል — መልሳችሁን በድምፅ ተስማሙና ከታች የታሸገውን
                        እውነት ክፈቱ!
                      </span>
                    </div>
                  ) : (
                    <p className="mq-section-sub">
                      እያንዳንዱ ሰው የያዘውን ቁራጭ በድምፅ ሲያጋራ ካርዱን ገልብጡ — ዝምተኛ አባላትም ድምፃቸው እንዲሰማ!
                    </p>
                  )}

                  <div className="mq-piece-tile-grid">
                    {mysteryPieces.map((piece) => {
                      const isFlipped = Boolean(assembledPieces[piece.memberId])
                      const isMe = piece.memberId === viewerMemberId
                      return (
                        <button
                          key={piece.memberId}
                          type="button"
                          className={`mq-piece-tile ${isFlipped ? 'is-flipped' : ''} ${
                            isMe ? 'is-mine' : ''
                          }`}
                          aria-pressed={isFlipped}
                          data-testid={`mq-piece-tile-${piece.pieceNumber}`}
                          onClick={() => togglePieceAssembled(piece.memberId)}
                        >
                          <span className="mq-piece-tile-inner">
                            {/* Front: Sealed Piece awaiting spoken share */}
                            <span className="mq-piece-tile-face mq-piece-tile-front">
                              <span className="mq-piece-tile-num">ቁራጭ #{piece.pieceNumber}</span>
                              <strong className="mq-piece-tile-name">
                                {piece.name}
                                {isMe ? ' (አንተ)' : ''}
                              </strong>
                              <span className="mq-piece-tile-hint">ሲናገሩ ገልብጥ</span>
                            </span>

                            {/* Back: Piece locked into the shared mystery */}
                            <span className="mq-piece-tile-face mq-piece-tile-back">
                              <span className="mq-piece-tile-status">
                                <CheckCircle2 size={14} aria-hidden="true" />
                                <span>ተገጣጥሟል</span>
                              </span>
                              <strong className="mq-piece-tile-name">{piece.name}</strong>
                              <span className="mq-piece-tile-title">
                                {piece.clue?.title ?? 'ሃሳብ ተጋርቷል'}
                              </span>
                            </span>
                          </span>
                        </button>
                      )
                    })}
                  </div>

                  {/* Graceful Absent-Member Piece Rescue (No Attendance Pressure!) */}
                  {otherMembersWithClues.length > 0 && (
                    <div className="mq-absent-rescue">
                      <button
                        type="button"
                        className="mq-absent-toggle"
                        onClick={() => {
                          playHotspotPing(soundEnabled)
                          setShowAbsentRescue((prev) => !prev)
                        }}
                        data-testid="mq-absent-rescue-toggle"
                      >
                        <Eye size={15} aria-hidden="true" />
                        <span>
                          ዛሬ ያልተገኘ ጓደኛ አለ? የጎደለውን ቁራጭ እዚህ እዩ ({showAbsentRescue ? 'ዝጋ' : 'ክፈት'})
                        </span>
                      </button>

                      {showAbsentRescue && (
                        <div className="mq-absent-list" data-testid="mq-absent-rescue-list">
                          <p className="mq-absent-note">
                            ማንም በፈተና ወይም በሕመም ቢቀር ጨዋታው አይቆምም! ዛሬ ያልተገኘውን ጓደኛ ቁራጭ ብቻ ነካ
                            አድርጋችሁ በጠረጴዛው ላይ አንብቡት።
                          </p>
                          <div className="mq-absent-chips">
                            {otherMembersWithClues.map((piece) => {
                              if (!piece.clue) return null
                              const open = Boolean(rescuedClueIds[piece.clue.id])
                              return (
                                <div key={piece.clue.id} className="mq-absent-item">
                                  <button
                                    type="button"
                                    className={`mq-absent-chip ${open ? 'is-open' : ''}`}
                                    onClick={() => toggleRescueClue(piece.clue!.id, piece.memberId)}
                                  >
                                    <span>
                                      ቁራጭ #{piece.pieceNumber} · {piece.name}
                                    </span>
                                    <span>{open ? 'ደብቅ' : 'አንብብ'}</span>
                                  </button>
                                  {open && (
                                    <div className="mq-absent-revealed">
                                      <strong>{piece.clue.title}</strong>
                                      <p>{piece.clue.content}</p>
                                    </div>
                                  )}
                                </div>
                              )
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </section>

                {/* Optional Gentle Tabletop Timer (Real Board Game Touch!) */}
                <section className="mq-table-card mq-timer-card" aria-label="የውይይት ሰዓት">
                  <h3 className="mq-section-title">
                    <Flame size={18} aria-hidden="true" />
                    <span>የጠረጴዛ ሰዓት (አማራጭ)</span>
                  </h3>
                  <p className="mq-section-sub">
                    5 ደቂቃ ተወያዩና ፍንጮቻችሁን አገናኙ — ሰዓቱ ቢያልቅም ችግር የለውም!
                  </p>

                  <div className="mq-timer-dial">
                    <svg className="mq-timer-svg" viewBox="0 0 84 84" aria-hidden="true">
                      <circle className="mq-timer-track" cx="42" cy="42" r="34" />
                      <circle
                        className="mq-timer-progress"
                        cx="42"
                        cy="42"
                        r="34"
                        strokeDasharray={ringCircumference}
                        strokeDashoffset={ringDashOffset}
                      />
                    </svg>
                    <span className="mq-timer-digits" data-testid="mq-timer-display">
                      {formatTimerClock(timerSeconds)}
                    </span>
                  </div>

                  <div className="mq-timer-controls">
                    <button
                      type="button"
                      className="mq-game-btn mq-game-btn-navy mq-game-btn-sm"
                      onClick={() => {
                        playHotspotPing(soundEnabled)
                        if (timerSeconds === 0) setTimerSeconds(TIMER_DEFAULT_SECONDS)
                        setTimerRunning((prev) => !prev)
                      }}
                      data-testid="mq-timer-toggle-btn"
                    >
                      {timerRunning ? (
                        <Pause size={15} aria-hidden="true" />
                      ) : (
                        <Play size={15} aria-hidden="true" />
                      )}
                      <span>{timerRunning ? 'አቁም' : 'ጀምር'}</span>
                    </button>
                    <button
                      type="button"
                      className="mq-game-btn mq-game-btn-outline mq-game-btn-sm"
                      onClick={() => {
                        setTimerRunning(false)
                        setTimerSeconds(TIMER_DEFAULT_SECONDS)
                      }}
                    >
                      <RotateCcw size={15} aria-hidden="true" />
                      <span>አድስ</span>
                    </button>
                  </div>
                </section>
              </div>

              {/* 3D Flippable Sealed Lantern Hints (Tap only if genuinely stuck) */}
              {session.briefingSnapshot.hints.length > 0 && (
                <section className="mq-lantern-section" aria-label="አማራጭ የፋኖስ ፍንጮች">
                  <div className="mq-table-card-head">
                    <h3 className="mq-section-title">
                      <Flame size={18} aria-hidden="true" />
                      <span>ከተቸገራችሁ ብቻ — የፋኖስ ፍንጮች</span>
                    </h3>
                    <span className="mq-table-counter">
                      {unlockedHints.length}/{session.briefingSnapshot.hints.length} ተከፍተዋል
                    </span>
                  </div>

                  <div className="mq-lantern-grid">
                    {session.briefingSnapshot.hints.map((hint) => {
                      const isOpen = hint.level <= session.unlockedHintLevel
                      const isNext = hint.level === session.unlockedHintLevel + 1
                      return (
                        <div
                          key={hint.level}
                          className={`mq-lantern-3d ${isOpen ? 'is-open' : ''}`}
                        >
                          <div className="mq-lantern-3d-inner">
                            <div className="mq-lantern-face mq-lantern-front">
                              <div className="mq-lantern-head">
                                <span className="mq-lantern-num">ፋኖስ {hint.level}</span>
                                <Lock size={14} aria-hidden="true" />
                              </div>
                              <button
                                type="button"
                                className="mq-lantern-unlock-btn"
                                disabled={
                                  !isNext ||
                                  busyAction === `hint-${hint.level}` ||
                                  !onUnlockHint
                                }
                                onClick={() => handleRevealHint(hint.level)}
                                data-testid={`mq-unlock-hint-${hint.level}`}
                              >
                                {busyAction === `hint-${hint.level}`
                                  ? 'እየበራ ነው...'
                                  : isNext
                                    ? 'ፋኖሱን አብራ'
                                    : `መጀመሪያ ፋኖስ ${hint.level - 1} ክፈት`}
                              </button>
                            </div>

                            <div className="mq-lantern-face mq-lantern-back">
                              <div className="mq-lantern-head">
                                <span className="mq-lantern-num">ፋኖስ {hint.level} · በርቷል</span>
                                <Sparkles size={15} aria-hidden="true" />
                              </div>
                              <p className="mq-lantern-text">{hint.text}</p>
                            </div>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </section>
              )}

              {/* Spoken Consensus + Golden Truth Seal (ZERO Quiz Forms, Radios, or Textboxes!) */}
              <section className="mq-truth-seal-card" data-testid="mq-truth-seal-section">
                <span className="mq-truth-kicker">
                  <Sparkles size={16} aria-hidden="true" />
                  <span>ደረጃ 4 · እውነቱን መግለጥ</span>
                </span>
                <h3 className="mq-truth-seal-title">
                  መልሱን በድምፅ ከፍ አድርጋችሁ ተስማምታችኋል?
                </h3>
                <p className="mq-truth-seal-sub">
                  ምንም ፎርም መሙላት አያስፈልግም! ሁላችሁም በአንድ ድምፅ መልሳችሁን ከተናገራችሁ በኋላ የታሸገውን እውነት
                  ክፈቱና ትክክለኛው ታሪክ እንዴት እንደተገጣጠመ ተመልከቱ።
                </p>

                {!confirmTruthSeal ? (
                  <button
                    type="button"
                    className="mq-game-btn mq-game-btn-gold mq-game-btn-lg"
                    onClick={() => {
                      playHotspotPing(soundEnabled)
                      setConfirmTruthSeal(true)
                    }}
                    data-testid="mq-prepare-reveal-btn"
                  >
                    <KeyRound size={18} aria-hidden="true" />
                    <span>መልሳችንን ተናግረናል — እውነቱን ክፈት</span>
                  </button>
                ) : (
                  <div className="mq-confirm-seal-box">
                    <p>
                      ሁላችሁም ድምፃችሁን ሰጥታችሁ ተስማምታችኋል? አሁን የታሸገው መልስ ለመላው ቤተሰብ ይገለጣል!
                    </p>
                    <div className="mq-confirm-seal-actions">
                      <button
                        type="button"
                        className="mq-game-btn mq-game-btn-gold"
                        disabled={busyAction === 'reveal-truth'}
                        onClick={handleBreakTruthSeal}
                        data-testid="mq-confirm-reveal-btn"
                      >
                        <Sparkles size={17} aria-hidden="true" />
                        <span>
                          {busyAction === 'reveal-truth'
                            ? 'እውነቱ እየተገለጠ ነው...'
                            : 'አዎ! የታሸገውን እውነት ክፈት'}
                        </span>
                      </button>
                      <button
                        type="button"
                        className="mq-game-btn mq-game-btn-ghost"
                        onClick={() => setConfirmTruthSeal(false)}
                      >
                        ቆይ ትንሽ እንወያይ
                      </button>
                    </div>
                  </div>
                )}
              </section>
            </div>
          )}

          {/* =================================================================
              ACT 4: SHARED REVELATION — UNVEILED TRUTH & CLUE-CHAIN MAP
              ================================================================= */}
          {viewMode === 'revelation' && session && (
            <div className="mq-reveal-stack mq-act-enter" data-testid="mq-truth-reveal">
              <section className="mq-truth-parchment">
                <span className="mq-truth-badge">
                  <Sparkles size={15} aria-hidden="true" />
                  <span>ደረጃ 4 · የሳምንት {session.weekNumber} እውነት ተገልጧል</span>
                </span>
                <h2 className="mq-truth-heading">{session.briefingSnapshot.title}</h2>

                {solution ? (
                  <>
                    <div className="mq-truth-answer-box" data-testid="mq-official-answer">
                      <span className="mq-truth-answer-label">ትክክለኛው መልስ</span>
                      <p className="mq-truth-answer-text">
                        {solution.solution.correctAnswerDisplay}
                      </p>
                    </div>

                    <p className="mq-truth-story">{solution.solution.fullReasoning}</p>

                    {solution.solution.clueConnections.length > 0 && (
                      <div className="mq-connections-wrap">
                        <button
                          type="button"
                          className="mq-connections-toggle"
                          onClick={() => {
                            playCardFlipSound(soundEnabled)
                            setShowClueConnections((prev) => !prev)
                          }}
                          data-testid="mq-toggle-connections-btn"
                        >
                          <span>
                            ቁራጮቹ እንዴት እንደተገጣጠሙ {showClueConnections ? 'ደብቅ' : 'እይ'} (
                            {solution.solution.clueConnections.length})
                          </span>
                        </button>
                        {showClueConnections && (
                          <ul className="mq-connections-list">
                            {solution.solution.clueConnections.map((conn, idx) => (
                              <li key={conn.clueId}>
                                <span className="mq-conn-num">{idx + 1}</span>
                                <span>
                                  <strong>{conn.clueTitle}፡</strong> {conn.howItConnects}
                                </span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}
                  </>
                ) : (
                  <p className="mq-truth-story">
                    እውነቱ ከሰርቨር እየተጫነ ነው — ትንሽ ጠብቅ ወይም ገጹን አድስ።
                  </p>
                )}
              </section>

              {/* Bridge from Revelation into Act 5: The Meaningful Lesson */}
              <section className="mq-next-act-banner mq-lesson-bridge">
                <div className="mq-next-act-copy">
                  <span className="mq-next-act-kicker">
                    <HeartHandshake size={15} aria-hidden="true" />
                    <span>ደረጃ 5 · ዋናው ቁም ነገር</span>
                  </span>
                  <h3>ከዚህ ሚስጥር ወደ ሕይወታችን ምን እንወስዳለን?</h3>
                  <p>
                    ጨዋታው ገና አላለቀም — ዋናው ውበቱ አሁን ነው! የታሪኩን ትምህርት፣ የእግዚአብሔርን ቃል፣ የጊቢ ሕይወት
                    ውይይትና ጸሎት በ4 ካርዶች አብራችሁ ክፈቱ።
                  </p>
                </div>
                <button
                  type="button"
                  className="mq-game-btn mq-game-btn-gold mq-game-btn-lg"
                  onClick={() => {
                    playTruthRevealChime(soundEnabled)
                    setViewMode('lesson')
                  }}
                  data-testid="mq-go-to-lesson-btn"
                >
                  <BookOpen size={18} aria-hidden="true" />
                  <span>ወደ ትምህርትና ሕብረት ሂድ</span>
                  <ArrowRight size={18} aria-hidden="true" />
                </button>
              </section>
            </div>
          )}

          {/* =================================================================
              ACT 5: MEANINGFUL LESSON — 4-CARD 3D CHRIST-CENTERED LIFE DECK
              ================================================================= */}
          {viewMode === 'lesson' && session && (
            <div className="mq-reveal-stack mq-act-enter" data-testid="mq-lesson-stage">
              <section className="mq-lesson-hero">
                <span className="mq-truth-badge">
                  <HeartHandshake size={15} aria-hidden="true" />
                  <span>ደረጃ 5 · ትምህርት፣ የልብ ወግና ጸሎት</span>
                </span>
                <h2 className="mq-truth-heading">
                  ከጠረጴዛችን ሳንነሳ ይዘነው የምንወጣው እውነት
                </h2>
                <p className="mq-section-sub">
                  እያንዳንዱን ካርድ ነካ አድርጋችሁ ገልብጡ። ስልኮችን መሃል ላይ አስቀምጡና እያንዳንዱ አባል ከልቡ ይናገር!
                </p>
              </section>

              <section className="mq-heart-section" aria-label="የትምህርትና የልብ ወግ ካርዶች">
                <div className="mq-lesson-deck" data-testid="mq-heart-deck">
                  {lessonDeck.map((card) => {
                    const isOpen = Boolean(flippedLessonCards[card.id])
                    return (
                      <div key={card.id} className="mq-heart-slot">
                        <button
                          type="button"
                          className={`mq-heart-card mq-lesson-card ${isOpen ? 'mq-heart-flipped' : ''}`}
                          aria-expanded={isOpen}
                          data-testid={`mq-lesson-card-${card.id}`}
                          onClick={() => toggleLessonCard(card.id)}
                        >
                          <div className="mq-heart-inner">
                            {/* Front face (sealed gold & navy card) */}
                            <div className="mq-heart-face mq-heart-front">
                              <span className="mq-heart-badge">{card.badge}</span>
                              <div className="mq-heart-front-icon" aria-hidden="true">
                                {card.kind === 'truth' ? (
                                  <Lightbulb size={28} />
                                ) : card.kind === 'scripture' ? (
                                  <BookOpen size={28} />
                                ) : card.kind === 'life' ? (
                                  <HeartHandshake size={28} />
                                ) : (
                                  <Flame size={28} />
                                )}
                              </div>
                              <strong className="mq-heart-front-title">{card.title}</strong>
                              <span className="mq-heart-tap-hint">ለመግለጥ ነካ አድርግ</span>
                            </div>

                            {/* Back face (revealed substantive Christian & campus-life card) */}
                            <div className="mq-heart-face mq-heart-back">
                              <span className="mq-heart-badge">{card.badge}</span>
                              <h4 className="mq-heart-back-title">{card.title}</h4>
                              <p className="mq-heart-back-body">{card.body}</p>
                              {card.highlight && (
                                <p className="mq-lesson-highlight">{card.highlight}</p>
                              )}
                              {card.subtext && (
                                <span className="mq-heart-back-sub">{card.subtext}</span>
                              )}
                            </div>
                          </div>
                        </button>

                        {card.kind === 'life' && isOpen && (
                          <button
                            type="button"
                            className="mq-shuffle-btn"
                            onClick={() => {
                              playCardFlipSound(soundEnabled)
                              setBonusQuestionIndex((prev) => prev + 1)
                            }}
                            data-testid="mq-next-heart-question-btn"
                          >
                            <RefreshCw size={14} aria-hidden="true" />
                            <span>ሌላ የልብ ውይይት ጥያቄ አውጣ</span>
                          </button>
                        )}
                      </div>
                    )
                  })}
                </div>
              </section>

              {/* Clean Parent/Leader Archive Button */}
              {canFacilitate && session.status === 'revealed' && onCompleteSession && (
                <div className="mq-archive-bar">
                  <p>
                    ውይይታችሁንና ጸሎታችሁን ስትጨርሱ የዚህን ሳምንት ሚስጥር በቤተሰብ ታሪክ ውስጥ መዝግቡት።
                  </p>
                  <button
                    type="button"
                    className="mq-game-btn mq-game-btn-sage"
                    disabled={busyAction === 'archive'}
                    onClick={handleArchiveWeek}
                    data-testid="mq-archive-week-btn"
                  >
                    <CheckCircle2 size={17} aria-hidden="true" />
                    <span>
                      {busyAction === 'archive' ? 'እየተመዘገበ ነው...' : 'በታሪካችን መዝግብ'}
                    </span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* =================================================================
              ARCHIVE: SIMPLE PAST WEEKS HISTORY
              ================================================================= */}
          {viewMode === 'history' && (
            <section className="mq-history-stage mq-act-enter" data-testid="mq-history-stage">
              <div className="mq-history-head">
                <div>
                  <h2 className="mq-section-title">
                    <History size={19} aria-hidden="true" />
                    <span>የ{familyName} ያለፉ ሚስጥሮች</span>
                  </h2>
                  <p className="mq-section-sub">
                    አብራችሁ በቡናና በስብሰባ ጠረጴዛ የፈታችኋቸው ሳምንታዊ ሚስጥሮች።
                  </p>
                </div>
                {session && (
                  <button
                    type="button"
                    className="mq-game-btn mq-game-btn-outline mq-game-btn-sm"
                    onClick={() => setViewMode(returnToActiveView())}
                  >
                    <ArrowLeft size={15} aria-hidden="true" />
                    <span>ወደዚህ ሳምንት ተመለስ</span>
                  </button>
                )}
              </div>

              {history.length === 0 ? (
                <div className="mq-empty-session-note">
                  <p>ገና የተመዘገበ ያለፈ ሳምንት የለም — የመጀመሪያውን ሚስጥር አብራችሁ ፍቱ!</p>
                </div>
              ) : (
                <ul className="mq-history-list">
                  {history.map((item) => (
                    <li key={item.id} className="mq-history-item">
                      <div>
                        <span className="mq-history-week">
                          ሳምንት {item.weekNumber} · {NATURAL_CATEGORY_LABELS[item.category]}
                        </span>
                        <h3 className="mq-history-title">{item.mysteryTitle}</h3>
                      </div>
                      <CheckCircle2 size={18} className="mq-history-check" aria-hidden="true" />
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  )
}
