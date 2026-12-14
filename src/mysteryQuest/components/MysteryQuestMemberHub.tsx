import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Coffee,
  Compass,
  Flame,
  HeartHandshake,
  HelpCircle,
  History,
  KeyRound,
  Lock,
  Pause,
  Play,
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
  playTableUnlockChord,
  playTruthRevealChime,
  readSoundEnabled,
  saveSoundEnabled,
} from '../gameAudio'
import {
  buildHeartConversationDeck,
  NATURAL_CATEGORY_LABELS,
  NATURAL_DIFFICULTY_LABELS,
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
  const isTableUnlocked = Boolean(
    session && (session.currentStage >= 2 || isRevealed),
  )

  const [viewMode, setViewMode] = useState<GameViewMode>(() => {
    if (initialTab === 'history') return 'history'
    return resolveInitialGameView({
      hasSession: Boolean(session),
      hasSeenIntro: readIntroSeen(),
      isRevealed,
      isTableUnlocked,
    })
  })

  // Physical Table Unlock Ceremony state (2-code side-by-side handshake)
  const [showGatePanel, setShowGatePanel] = useState(false)
  const [codeOne, setCodeOne] = useState('')
  const [codeTwo, setCodeTwo] = useState('')
  const [gateError, setGateError] = useState<string | null>(null)
  const [busyAction, setBusyAction] = useState<string | null>(null)
  const [actionNotice, setActionNotice] = useState<string | null>(null)

  // Physical Table Ceremony state (pure local tabletop helpers — ZERO online chat/solving)
  const [timerSeconds, setTimerSeconds] = useState<number>(TIMER_DEFAULT_SECONDS)
  const [timerRunning, setTimerRunning] = useState<boolean>(false)
  const [spokenSeats, setSpokenSeats] = useState<Record<string, boolean>>({})
  const [showMyClueAtTable, setShowMyClueAtTable] = useState(false)
  const [confirmTruthSeal, setConfirmTruthSeal] = useState(false)

  // Truth Reveal & Christ-Centered Heart Deck state
  const [flippedHeartCards, setFlippedHeartCards] = useState<Record<string, boolean>>({
    scripture: true,
  })
  const [bonusQuestionIndex, setBonusQuestionIndex] = useState(0)
  const [showClueConnections, setShowClueConnections] = useState(false)

  // Automatically shift to truth-reveal only when the session transitions into revealed
  const prevRevealedRef = useRef(isRevealed)
  useEffect(() => {
    if (!prevRevealedRef.current && isRevealed) {
      setViewMode('truth-reveal')
    }
    prevRevealedRef.current = isRevealed
  }, [isRevealed])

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

  // Pre-fill first code input with viewer's own 2-digit table code so opening together takes 3 seconds
  useEffect(() => {
    if (myTableCode && !codeOne) {
      setCodeOne(myTableCode)
    }
  }, [myTableCode, codeOne])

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

  // Deduplicated family roster of who holds a hidden clue (names only — ZERO clue text leaked!)
  const clueHolders = useMemo(() => {
    const map = new Map<string, { memberId: string; name: string; count: number }>()
    for (const c of clues) {
      if (c.isFallbackClue || !c.assignedMemberId) continue
      const existing = map.get(c.assignedMemberId)
      if (existing) {
        existing.count += 1
      } else {
        map.set(c.assignedMemberId, {
          memberId: c.assignedMemberId,
          name: c.assignedMemberName,
          count: 1,
        })
      }
    }
    return Array.from(map.values())
  }, [clues])

  // Seated members list for turn-by-turn spoken sharing around the coffee table
  const tableSeats = useMemo(() => {
    const seen = new Map<string, { memberId: string; name: string; hasClue: boolean }>()
    for (const h of clueHolders) {
      seen.set(h.memberId, { memberId: h.memberId, name: h.name, hasClue: true })
    }
    for (const m of familyMembers) {
      if (!seen.has(m.memberId)) {
        seen.set(m.memberId, { memberId: m.memberId, name: m.fullName, hasClue: false })
      }
    }
    return Array.from(seen.values())
  }, [clueHolders, familyMembers])

  const heartDeck = useMemo(
    () =>
      buildHeartConversationDeck({
        solution,
        weekNumber: session?.weekNumber ?? 1,
        bonusQuestionIndex,
      }),
    [solution, session?.weekNumber, bonusQuestionIndex],
  )

  const canFacilitate = viewerIsFamilyParent || viewerIsLeader

  const handleToggleSound = () => {
    const next = !soundEnabled
    setSoundEnabled(next)
    saveSoundEnabled(next)
    if (next) playHotspotPing(true)
  }

  const handleEnterFromIntro = () => {
    saveIntroSeen()
    setHasSeenIntro(true)
    playHotspotPing(soundEnabled)
    if (!session) {
      setViewMode(history.length > 0 ? 'history' : 'intro')
      return
    }
    if (isRevealed) {
      setViewMode('truth-reveal')
    } else if (isTableUnlocked) {
      setViewMode('table-ceremony')
    } else {
      setViewMode('solo-prep')
    }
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
      setViewMode('table-ceremony')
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
      enteredCodes: [codeOne, codeTwo],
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
      setViewMode('table-ceremony')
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
    try {
      await onSubmitOfficialAnswer({
        rawAnswer: 'in-person-table-reveal',
        displayAnswer: 'በአካል ተገናኝተን ፈትተነዋል',
        reasoningNote: '',
      })
      playTruthRevealChime(soundEnabled)
      setConfirmTruthSeal(false)
      setViewMode('truth-reveal')
    } catch (err) {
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

  const toggleSeatSpoken = (memberId: string) => {
    playHotspotPing(soundEnabled)
    setSpokenSeats((prev) => ({ ...prev, [memberId]: !prev[memberId] }))
  }

  const toggleHeartCard = (cardId: string) => {
    playCardFlipSound(soundEnabled)
    setFlippedHeartCards((prev) => ({ ...prev, [cardId]: !prev[cardId] }))
  }

  const spokenCount = tableSeats.filter((s) => spokenSeats[s.memberId]).length
  const timerPct = (timerSeconds / TIMER_DEFAULT_SECONDS) * 100
  const ringCircumference = 2 * Math.PI * 34
  const ringDashOffset = ringCircumference * (1 - timerPct / 100)

  const unlockedHints = session
    ? session.briefingSnapshot.hints.filter((h) => h.level <= session.unlockedHintLevel)
    : []

  return (
    <div className="mq-root" data-testid="mystery-quest-member-hub">
      <div className="mq-game-shell">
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
                setViewMode(viewMode === 'intro' && session ? (isRevealed ? 'truth-reveal' : isTableUnlocked ? 'table-ceremony' : 'solo-prep') : 'intro')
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
                  setViewMode(viewMode === 'history' && session ? (isRevealed ? 'truth-reveal' : isTableUnlocked ? 'table-ceremony' : 'solo-prep') : 'history')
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

        {/* Clean Journey Progress Bar (only when a session is active & not in intro/history) */}
        {session && viewMode !== 'intro' && viewMode !== 'history' && (
          <nav className="mq-journey-bar" aria-label="የጨዋታው ደረጃዎች">
            <button
              type="button"
              className={`mq-journey-step ${viewMode === 'solo-prep' ? 'mq-journey-active' : ''} ${
                isTableUnlocked ? 'mq-journey-done' : ''
              }`}
              onClick={() => setViewMode('solo-prep')}
              data-testid="mq-step-solo"
            >
              <span className="mq-journey-num">1</span>
              <span>ሚስጥርህ</span>
            </button>

            <span className="mq-journey-sep" aria-hidden="true" />

            <button
              type="button"
              className={`mq-journey-step ${viewMode === 'table-ceremony' ? 'mq-journey-active' : ''} ${
                isRevealed ? 'mq-journey-done' : ''
              }`}
              onClick={() => {
                if (isTableUnlocked) {
                  setViewMode('table-ceremony')
                } else {
                  setViewMode('solo-prep')
                  setShowGatePanel(true)
                }
              }}
              data-testid="mq-step-table"
            >
              <span className="mq-journey-num">2</span>
              <span>የቤተሰብ ጠረጴዛ</span>
            </button>

            <span className="mq-journey-sep" aria-hidden="true" />

            <button
              type="button"
              className={`mq-journey-step ${viewMode === 'truth-reveal' ? 'mq-journey-active' : ''}`}
              disabled={!isRevealed}
              onClick={() => isRevealed && setViewMode('truth-reveal')}
              data-testid="mq-step-truth"
            >
              <span className="mq-journey-num">3</span>
              <span>እውነትና ሕብረት</span>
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
              STAGE 0: SHORT, ENGAGING VISUAL WELCOME / HOW TO PLAY
              ================================================================= */}
          {viewMode === 'intro' && (
            <section className="mq-intro-stage" data-testid="mq-intro-stage">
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
                    አንድ ሚስጥር — ግን ብቻህን አትፈታውም!
                  </h2>
                  <p className="mq-intro-sub">
                    ይህ ጨዋታ በስልክ ተነጥለህ የምትሞላው ጥያቄ አይደለም፤ ከ{familyName} ጋር ቡና፣ ምሳ ወይም
                    ሳምንታዊ ስብሰባ ላይ ፊት ለፊት ተገናኝተህ እየተጫወትክ የምትፈታው የጋራ ሚስጥር ነው።
                  </p>
                </div>
              </div>

              <div className="mq-intro-steps">
                <article className="mq-intro-step-card">
                  <div className="mq-intro-step-icon">
                    <KeyRound size={20} aria-hidden="true" />
                  </div>
                  <h3>1. ሚስጥርህን እይ</h3>
                  <p>የታሸገውን ፍንጭህን ክፈት። ይህን ፍንጭ የምታውቀው አንተ ብቻ ነህ — በስልክ አትላከው!</p>
                </article>

                <article className="mq-intro-step-card">
                  <div className="mq-intro-step-icon">
                    <Coffee size={20} aria-hidden="true" />
                  </div>
                  <h3>2. በአካል ተገናኙ</h3>
                  <p>ቡና፣ ምሳ ወይም ስብሰባ ላይ ስትሰበሰቡ ጠረጴዛውን ክፈቱና ፍንጫችሁን ተራ በተራ ተናገሩ።</p>
                </article>

                <article className="mq-intro-step-card">
                  <div className="mq-intro-step-icon">
                    <HeartHandshake size={20} aria-hidden="true" />
                  </div>
                  <h3>3. ፍቱትና ተዋወቁ</h3>
                  <p>መልሱን በድምፅ ከገመታችሁ በኋላ እውነቱን ክፈቱ፤ በቃሉና በልብ ወግ ካርዶች በክርስቶስ ፍቅር ተቀራረቡ።</p>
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
                    <span>{hasSeenIntro ? 'ወደ ጨዋታው ተመለስ' : 'ወደ ጨዋታው ግባ'}</span>
                    <ArrowRight size={18} aria-hidden="true" />
                  </button>
                </div>
              ) : (
                <div className="mq-empty-session-note">
                  <p>
                    የዚህ ሳምንት አዲስ ሚስጥር ገና በመሪዎች አልተጀመረም። እንደተጀመረ እዚህ ጋር የታሸገ ፍንጭህ ይጠብቅሃል!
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
              STAGE 1: SOLO CURIOSITY & PREPARATION (ZERO ONLINE SOLVING)
              ================================================================= */}
          {viewMode === 'solo-prep' && session && (
            <div className="mq-solo-stack" data-testid="mq-solo-prep">
              {/* 1. Living 2D Visual Scene + Clickable Story Hotspots */}
              <MysteryVisualStage
                category={session.briefingSnapshot.category}
                title={session.briefingSnapshot.title}
                setting={session.briefingSnapshot.setting}
                briefing={session.briefingSnapshot.briefing}
                centralQuestion={session.briefingSnapshot.centralQuestion}
                leads={session.briefingSnapshot.investigationLeads}
                soundEnabled={soundEnabled}
              />

              {/* 2. Tactile Wax-Sealed Personal Clue Envelope */}
              <SecretClueEnvelope
                viewerName={viewerName}
                familyName={familyName}
                clues={myClues}
                tableCode={myTableCode}
                soundEnabled={soundEnabled}
              />

              {/* 3. Who Holds the Other Pieces? (Encourages inviting each other to coffee/lunch) */}
              {clueHolders.length > 0 && (
                <section className="mq-fellowship-roster" aria-label="ፍንጭ የያዙ የቤተሰብ አባላት">
                  <div className="mq-roster-head">
                    <h3 className="mq-section-title">
                      <Users size={18} aria-hidden="true" />
                      <span>የቀሩት ፍንጮች በማን እጅ ናቸው?</span>
                    </h3>
                    <p className="mq-section-sub">
                      ሁሉም የተለያየ ሚስጥር ይዘዋል — ቡና ወይም ምሳ ላይ ተጠራርታችሁ አብራችሁ ፍቱት!
                    </p>
                  </div>
                  <ul className="mq-roster-grid">
                    {clueHolders.map((holder) => {
                      const isMe = holder.memberId === viewerMemberId
                      return (
                        <li
                          key={holder.memberId}
                          className={`mq-roster-card ${isMe ? 'mq-roster-card-me' : ''}`}
                        >
                          <span className="mq-roster-avatar" aria-hidden="true">
                            {holder.name.trim().charAt(0)}
                          </span>
                          <div className="mq-roster-info">
                            <span className="mq-roster-name">
                              {holder.name}
                              {isMe ? ' (አንተ)' : ''}
                            </span>
                            <span className="mq-roster-hint">
                              {isMe ? 'ፍንጭህ በእጅህ ነው' : 'የተደበቀ ፍንጭ ይዟል'}
                            </span>
                          </div>
                          <Lock size={14} className="mq-roster-lock" aria-hidden="true" />
                        </li>
                      )
                    })}
                  </ul>
                </section>
              )}

              {/* 4. Physical Meetup Doorway (Zero online answer forms!) */}
              <section className="mq-meetup-door" data-testid="mq-meetup-gate">
                {isTableUnlocked ? (
                  <div className="mq-meetup-open-row">
                    <div>
                      <p className="mq-meetup-kicker">
                        <Unlock size={15} aria-hidden="true" />
                        <span>የቤተሰብ ጠረጴዛ ተከፍቷል</span>
                      </p>
                      <h3 className="mq-meetup-title">
                        ፊት ለፊት ተገናኝታችኋል — ወደ ጠረጴዛው ግቡ!
                      </h3>
                    </div>
                    <button
                      type="button"
                      className="mq-game-btn mq-game-btn-gold"
                      onClick={() => {
                        playTableUnlockChord(soundEnabled)
                        setViewMode('table-ceremony')
                      }}
                      data-testid="mq-enter-table-btn"
                    >
                      <Coffee size={17} aria-hidden="true" />
                      <span>ወደ ጠረጴዛው ግባ</span>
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
                          ይህ ሚስጥር በስልክ ብቻ አይፈታም። ፊት ለፊት ስትሰበሰቡ ጠረጴዛውን ክፈቱና አብራችሁ ተጫወቱ።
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
                              ሁላችሁም ፊት ለፊት ከተቀመጣችሁ በአንድ ንካ የቤተሰቡን ጠረጴዛ ክፈት።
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
                                value={codeOne}
                                onChange={(e) =>
                                  setCodeOne(e.target.value.replace(/\D/g, '').slice(0, 2))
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
                                codeOne.length < 2 ||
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
              STAGE 2: PHYSICAL TABLE CEREMONY (FACE-TO-FACE — NO QUIZ FORMS!)
              ================================================================= */}
          {viewMode === 'table-ceremony' && session && (
            <div className="mq-table-stack" data-testid="mq-table-ceremony">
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
                    <span>የ{familyName} ጠረጴዛ ተከፍቷል</span>
                  </span>
                  <h2 className="mq-table-banner-title">
                    ስልኮችን አስቀምጡና ፊት ለፊት ተጫወቱ!
                  </h2>
                  <p className="mq-table-banner-q">
                    <strong>ዋናው ጥያቄ፡</strong> {session.briefingSnapshot.centralQuestion}
                  </p>
                </div>
              </section>

              {/* Quick Pocket Reminder of Viewer's Own Clue so they can read it aloud */}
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
                      <span>የአንተን ፍንጭ ለማንበብ {showMyClueAtTable ? 'ደብቅ' : 'ክፈት'}</span>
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

              {/* Interactive Tabletop Tools: Turn-by-Turn Spoken Circle + Gentle 5-Min Timer */}
              <div className="mq-table-grid">
                {/* Turn-by-Turn Spoken Clue Circle (Pure local checkmarks, ZERO text input!) */}
                <section className="mq-table-card" aria-label="ተራ በተራ ፍንጭ ማንበቢያ">
                  <div className="mq-table-card-head">
                    <h3 className="mq-section-title">
                      <Users size={18} aria-hidden="true" />
                      <span>ተራ በተራ ፍንጫችሁን ተናገሩ</span>
                    </h3>
                    <span className="mq-table-counter">
                      {spokenCount}/{tableSeats.length} ተናግረዋል
                    </span>
                  </div>
                  <p className="mq-section-sub">
                    እያንዳንዱ ሰው ፍንጩን በድምፅ ሲያነብ ስሙን ነካ አድርጉ — ዝምተኛ አባላትም ተራ እንዲያገኙ!
                  </p>
                  <div className="mq-seat-grid">
                    {tableSeats.map((seat) => {
                      const done = Boolean(spokenSeats[seat.memberId])
                      return (
                        <button
                          key={seat.memberId}
                          type="button"
                          className={`mq-seat-btn ${done ? 'mq-seat-done' : ''}`}
                          aria-pressed={done}
                          onClick={() => toggleSeatSpoken(seat.memberId)}
                        >
                          <span className="mq-seat-name">{seat.name}</span>
                          {done ? (
                            <CheckCircle2 size={16} aria-hidden="true" />
                          ) : (
                            <span className="mq-seat-role">
                              {seat.hasClue ? 'ፍንጭ' : 'አድማጭ'}
                            </span>
                          )}
                        </button>
                      )
                    })}
                  </div>
                </section>

                {/* Optional Gentle Tabletop Timer (Real Board Game Touch!) */}
                <section className="mq-table-card mq-timer-card" aria-label="የውይይት ሰዓት">
                  <h3 className="mq-section-title">
                    <Flame size={18} aria-hidden="true" />
                    <span>የጠረጴዛ ሰዓት (አማራጭ)</span>
                  </h3>
                  <p className="mq-section-sub">
                    5 ደቂቃ ሞክሩና ሃሳባችሁን አዋህዱ — ሰዓቱ ቢያልቅም ችግር የለውም!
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
                      {timerRunning ? <Pause size={15} aria-hidden="true" /> : <Play size={15} aria-hidden="true" />}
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

              {/* Optional Sealed Lantern Hints (Tap only if genuinely stuck) */}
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
                          className={`mq-lantern-card ${isOpen ? 'mq-lantern-open' : ''}`}
                        >
                          <div className="mq-lantern-head">
                            <span className="mq-lantern-num">ፋኖስ {hint.level}</span>
                            {isOpen ? (
                              <Sparkles size={15} aria-hidden="true" />
                            ) : (
                              <Lock size={14} aria-hidden="true" />
                            )}
                          </div>
                          {isOpen ? (
                            <p className="mq-lantern-text">{hint.text}</p>
                          ) : (
                            <button
                              type="button"
                              className="mq-lantern-unlock-btn"
                              disabled={!isNext || busyAction === `hint-${hint.level}` || !onUnlockHint}
                              onClick={() => handleRevealHint(hint.level)}
                              data-testid={`mq-unlock-hint-${hint.level}`}
                            >
                              {busyAction === `hint-${hint.level}`
                                ? 'እየተከፈተ...'
                                : isNext
                                  ? 'ፋኖሱን አብራ'
                                  : `መጀመሪያ ፋኖስ ${hint.level - 1} ክፈት`}
                            </button>
                          )}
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
                  <span>የመጨረሻው እርምጃ</span>
                </span>
                <h3 className="mq-truth-seal-title">
                  መልሱን በድምፅ ከፍ አድርጋችሁ ገምታችኋል?
                </h3>
                <p className="mq-truth-seal-sub">
                  ምንም ፎርም መሙላት አያስፈልግም! ሁላችሁም በአንድ ድምፅ መልሳችሁን ከተናገራችሁ በኋላ የታሸገውን እውነት
                  ክፈቱና ትክክለኛውን ታሪክ ከቃሉ ጋር አብራችሁ ተመልከቱ።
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
              STAGE 3: UNVEILED TRUTH & CHRIST-CENTERED HEART CONVERSATION DECK
              ================================================================= */}
          {viewMode === 'truth-reveal' && session && (
            <div className="mq-reveal-stack" data-testid="mq-truth-reveal">
              {/* Official Unveiled Truth Parchment */}
              <section className="mq-truth-parchment">
                <span className="mq-truth-badge">
                  <Sparkles size={15} aria-hidden="true" />
                  <span>የሳምንት {session.weekNumber} እውነት ተገልጧል</span>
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
                        >
                          <span>
                            ፍንጮቹ እንዴት እንደተገናኙ {showClueConnections ? 'ደብቅ' : 'እይ'} (
                            {solution.solution.clueConnections.length})
                          </span>
                        </button>
                        {showClueConnections && (
                          <ul className="mq-connections-list">
                            {solution.solution.clueConnections.map((conn) => (
                              <li key={conn.clueId}>
                                <strong>{conn.clueTitle}፡</strong> {conn.howItConnects}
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

              {/* Christ-Centered 3D Flippable Heart-to-Heart Fellowship Cards */}
              <section className="mq-heart-section" aria-label="የልብ ወግ ካርዶች">
                <div className="mq-roster-head">
                  <h3 className="mq-section-title">
                    <HeartHandshake size={19} aria-hidden="true" />
                    <span>የልብ ወግ ካርዶች — ወደ ክርስቶስና እርስ በርስ እንቅረብ</span>
                  </h3>
                  <p className="mq-section-sub">
                    ካርዶቹን በተራ ነካ አድርጋችሁ ግለጡና ከጠረጴዛችሁ ሳትነሱ በቃሉና በፍቅር ተጨዋወቱ።
                  </p>
                </div>

                <div className="mq-heart-deck" data-testid="mq-heart-deck">
                  {heartDeck.map((card) => {
                    const isOpen = Boolean(flippedHeartCards[card.id])
                    return (
                      <div key={card.id} className="mq-heart-slot">
                        <button
                          type="button"
                          className={`mq-heart-card ${isOpen ? 'mq-heart-flipped' : ''}`}
                          aria-expanded={isOpen}
                          data-testid={`mq-heart-card-${card.id}`}
                          onClick={() => toggleHeartCard(card.id)}
                        >
                          <div className="mq-heart-inner">
                            {/* Front face (tactile card back before flipping) */}
                            <div className="mq-heart-face mq-heart-front">
                              <span className="mq-heart-badge">{card.badge}</span>
                              <div className="mq-heart-front-icon" aria-hidden="true">
                                {card.kind === 'scripture' ? (
                                  <BookOpen size={28} />
                                ) : card.kind === 'conversation' ? (
                                  <HeartHandshake size={28} />
                                ) : (
                                  <Flame size={28} />
                                )}
                              </div>
                              <strong className="mq-heart-front-title">{card.title}</strong>
                              <span className="mq-heart-tap-hint">ለመግለጥ ነካ አድርግ</span>
                            </div>

                            {/* Back face (revealed scripture / heart question / prayer) */}
                            <div className="mq-heart-face mq-heart-back">
                              <span className="mq-heart-badge">{card.badge}</span>
                              <h4 className="mq-heart-back-title">{card.title}</h4>
                              <p className="mq-heart-back-body">{card.body}</p>
                              {card.subtext && (
                                <span className="mq-heart-back-sub">{card.subtext}</span>
                              )}
                            </div>
                          </div>
                        </button>

                        {card.kind === 'conversation' && isOpen && (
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
                            <span>ሌላ የልብ ወግ ጥያቄ አውጣ</span>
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
              STAGE 4: SIMPLE PAST WEEKS HISTORY
              ================================================================= */}
          {viewMode === 'history' && (
            <section className="mq-history-stage" data-testid="mq-history-stage">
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
                    onClick={() =>
                      setViewMode(
                        isRevealed ? 'truth-reveal' : isTableUnlocked ? 'table-ceremony' : 'solo-prep',
                      )
                    }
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
