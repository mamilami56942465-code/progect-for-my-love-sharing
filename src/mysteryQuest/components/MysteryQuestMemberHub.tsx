import { useEffect, useMemo, useState } from 'react'
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Coffee,
  Compass,
  Eye,
  Globe2,
  HeartHandshake,
  History,
  KeyRound,
  Lightbulb,
  Lock,
  MailOpen,
  MessageSquarePlus,
  Send,
  ShieldAlert,
  Sparkles,
  Trophy,
  Unlock,
  Users,
} from 'lucide-react'
import {
  computeMemberHandshakeCode,
  isRescuedClue,
  verifyTableHandshakeCodes,
} from '../engine'
import {
  MYSTERY_CATEGORY_LABELS,
  MYSTERY_DIFFICULTY_LABELS,
  SUPPORT_ROLE_META,
  type InvestigationStage,
  type MysteryCampusCheerDoc,
  type MysteryCampusCheerKind,
  type MysteryCampusFamilyCardDoc,
  type MysteryClueAssignmentDoc,
  type MysteryContributionDoc,
  type MysteryContributionKind,
  type MysteryHistoryDoc,
  type MysteryOfficialSubmissionDoc,
  type MysterySessionDoc,
  type MysterySolutionDoc,
} from '../types'

// Preserve legacy HubTab values so callers never break, while rendering 3 streamlined tabs: play | campus | history
export type HubTab =
  | 'play'
  | 'briefing'
  | 'clue'
  | 'board'
  | 'submit'
  | 'reveal'
  | 'campus'
  | 'history'

type VisibleTab = 'play' | 'campus' | 'history'

function normalizeTab(tab?: HubTab, hasSession?: boolean): VisibleTab {
  if (tab === 'campus') return 'campus'
  if (tab === 'history') return 'history'
  if (tab === 'play' || tab === 'briefing' || tab === 'clue' || tab === 'board' || tab === 'submit' || tab === 'reveal') {
    return hasSession ? 'play' : 'campus'
  }
  return hasSession ? 'play' : 'campus'
}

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

const LEAD_KIND_LABELS: Record<'suspect' | 'location' | 'object' | 'event', string> = {
  suspect: 'ሰው',
  location: 'ቦታ',
  object: 'ዕቃ / ፍንጭ',
  event: 'ክስተት',
}

const CHEER_KIND_LABELS: Record<MysteryCampusCheerKind, string> = {
  prayer: 'ጸሎት',
  cheer: 'ማበረታቻ',
  celebration: 'የደስታ ብሥራት',
  challenge: 'የወዳጅነት ፈተና',
}

const QUICK_TEAM_REACTIONS = [
  '☕ ዛሬ ቡና እንገናኝ — ፍንጭ አለኝ!',
  '🍽️ ምሳ / እራት ላይ ካፌ እንገናኝ!',
  '🧐 ቆይ ሰዓቱንና ምስክሮቹን እንገናዘብ!',
  '🤝 በርቱ ቤተሰብ — አንድ ላይ እንፈታዋለን!',
]

const HANGOUT_PLACES = [
  '☕ ቡና ጠረጴዛ',
  '🍽️ ምሳ / እራት',
  '🌳 ጊቢ ሕብረት',
  '🙏 ሳምንታዊ ስብሰባ',
]

const QUICK_CAMPUS_CHEERS: Array<{ kind: MysteryCampusCheerKind; text: string }> = [
  {
    kind: 'prayer',
    text: 'ለቤተሰባችሁ በዚህ ሳምንት ጣፋጭ ሕብረትና ጥበብ እንጸልያለን!',
  },
  {
    kind: 'cheer',
    text: 'በርቱ ቤተሰብ! ፍንጫችሁን አጋርታችሁ በአንድነት ጨርሱት!',
  },
  {
    kind: 'celebration',
    text: 'እግዚአብሔር ይመስገን — የዚህን ሳምንት ጨዋታ በአንድነት ፈታነው!',
  },
  {
    kind: 'challenge',
    text: 'ያለ ፍንጭ (0 ፍንጭ) መፍታት ትችላላችሁ? እንሞክር!',
  },
]

type LeadVoteKey = 'suspect' | 'key' | 'cleared'

const LEAD_VOTE_META: Array<{
  key: LeadVoteKey
  label: string
  storedValue: string
  activeCls: string
}> = [
  { key: 'suspect', label: 'ጠርጣሪ', storedValue: 'ጠርጣሪ', activeCls: 'mq-vote-btn-suspect' },
  { key: 'key', label: 'ቁልፍ ፍንጭ', storedValue: 'ቁልፍ ፍንጭ', activeCls: 'mq-vote-btn-key' },
  { key: 'cleared', label: 'ነጻ', storedValue: 'ነጻ', activeCls: 'mq-vote-btn-cleared' },
]

function parseLeadVoteKey(raw: string): LeadVoteKey | null {
  if (raw === 'ጠርጣሪ' || raw === 'Suspicious') return 'suspect'
  if (raw === 'ቁልፍ ፍንጭ' || raw === 'Key Evidence') return 'key'
  if (raw === 'ነጻ' || raw === 'Cleared') return 'cleared'
  return null
}

function formatCampusStatus(status: MysteryCampusFamilyCardDoc['status']): string {
  if (status === 'revealed' || status === 'completed' || status === 'submitted') return 'ጨርሰዋል!'
  if (status === 'active') return 'በጨዋታ ላይ'
  if (status === 'paused') return 'ቆሟል'
  if (status === 'scheduled') return 'ተዘጋጅቷል'
  return 'በመጠባበቅ ላይ'
}

export function MysteryQuestMemberHub({
  familyId,
  familyName,
  viewerMemberId,
  viewerMemberCode,
  viewerName,
  viewerIsFamilyParent,
  viewerIsLeader,
  familyMembers = [],
  isPreviewMode = false,
  isInstantLocalMode = false,
  initialTab,
  session,
  clues,
  contributions,
  submission,
  solution,
  history,
  campusBoard = [],
  campusCheers = [],
  onBack,
  onShareClue,
  onAddContribution,
  onAdvanceStage,
  onUnlockHint,
  onSubmitOfficialAnswer,
  onCompleteSession,
  onSendCampusCheer,
}: MysteryQuestMemberHubProps) {
  const isRevealed =
    session?.status === 'submitted' ||
    session?.status === 'revealed' ||
    session?.status === 'completed'

  const isTableUnlocked =
    Boolean(session && session.currentStage >= 2) || isPreviewMode

  const [activeTab, setActiveTab] = useState<VisibleTab>(() =>
    normalizeTab(initialTab, Boolean(session)),
  )
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null)
  const [hintsOpen, setHintsOpen] = useState(false)
  const [hangoutPlace, setHangoutPlace] = useState<string>(HANGOUT_PLACES[0])
  const [handshakeCode1, setHandshakeCode1] = useState('')
  const [handshakeCode2, setHandshakeCode2] = useState('')
  const [handshakeError, setHandshakeError] = useState('')

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior })
  }, [])

  // Interactive wax-sealed clue envelope open state (per clue id)
  const [unsealedClues, setUnsealedClues] = useState<Record<string, boolean>>({})
  const [clueNotes, setClueNotes] = useState<Record<string, string>>({})

  // Quick note composer on family board
  const [noteText, setNoteText] = useState('')

  // Voluntary reflection note
  const [reflectionText, setReflectionText] = useState('')

  // Campus Mystery Hall cheer composer
  const [cheerTargetId, setCheerTargetId] = useState<string>('all')
  const [cheerKind, setCheerKind] = useState<MysteryCampusCheerKind>('cheer')
  const [cheerMessage, setCheerMessage] = useState('')
  const [victoryShared, setVictoryShared] = useState(false)

  // Collective answer form states for all 4 modes
  const [selectedMcOption, setSelectedMcOption] = useState('')
  const [structuredValues, setStructuredValues] = useState<Record<string, string>>({})
  const [orderedItems, setOrderedItems] = useState<string[]>(
    () => session?.briefingSnapshot.orderingItems ?? [],
  )
  const [shortTextAnswer, setShortTextAnswer] = useState('')
  const [reasoningNote, setReasoningNote] = useState('')
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false)

  const effectiveOrderedItems = useMemo(() => {
    const base = session?.briefingSnapshot.orderingItems ?? []
    if (orderedItems.length === base.length && base.every((item) => orderedItems.includes(item))) {
      return orderedItems
    }
    return base
  }, [orderedItems, session?.briefingSnapshot.orderingItems])

  // Match personal clues by memberId OR 3-digit memberCode
  const myClues = useMemo(() => {
    const matched = clues.filter(
      (c) =>
        (viewerMemberId && c.assignedMemberId === viewerMemberId) ||
        (viewerMemberCode && c.assignedMemberCode === viewerMemberCode),
    )
    if (matched.length > 0) return matched
    return isPreviewMode ? clues.slice(0, 1) : []
  }, [clues, isPreviewMode, viewerMemberCode, viewerMemberId])

  const sharedClues = useMemo(() => clues.filter((c) => c.isSharedWithFamily), [clues])

  const viewerHandshakeCode = useMemo(() => {
    if (!session) return null
    const idForCode = viewerMemberId || myClues[0]?.assignedMemberId || null
    if (!idForCode) return null
    return computeMemberHandshakeCode(session.id, idForCode)
  }, [session, viewerMemberId, myClues])

  const seekRoster = useMemo(() => {
    const sharedMemberIds = new Set(
      sharedClues.map((c) => c.assignedMemberId).filter((id): id is string => Boolean(id)),
    )
    const byId = new Map<string, { memberId: string; fullName: string; checkedIn: boolean; isMe: boolean }>()

    for (const m of familyMembers) {
      byId.set(m.memberId, {
        memberId: m.memberId,
        fullName: m.fullName,
        checkedIn: sharedMemberIds.has(m.memberId),
        isMe: Boolean(viewerMemberId && m.memberId === viewerMemberId),
      })
    }
    for (const c of clues) {
      if (!c.assignedMemberId) continue
      const existing = byId.get(c.assignedMemberId)
      if (existing) {
        if (c.isSharedWithFamily) existing.checkedIn = true
      } else {
        byId.set(c.assignedMemberId, {
          memberId: c.assignedMemberId,
          fullName: c.assignedMemberName,
          checkedIn: c.isSharedWithFamily,
          isMe: Boolean(viewerMemberId && c.assignedMemberId === viewerMemberId),
        })
      }
    }
    return Array.from(byId.values()).sort((a, b) => {
      if (a.isMe !== b.isMe) return a.isMe ? -1 : 1
      if (a.checkedIn !== b.checkedIn) return a.checkedIn ? -1 : 1
      return a.fullName.localeCompare(b.fullName)
    })
  }, [familyMembers, clues, sharedClues, viewerMemberId])

  // Show ALL investigation leads immediately — no artificial stage lock!
  const allLeads = useMemo(
    () => session?.briefingSnapshot.investigationLeads ?? [],
    [session],
  )

  // Aggregate live lead votes per lead name (latest vote per author per lead)
  const leadVoteTallies = useMemo(() => {
    const tallies: Record<
      string,
      { suspect: number; key: number; cleared: number; myVote: LeadVoteKey | null }
    > = {}
    const latestByLeadAndAuthor = new Map<string, LeadVoteKey>()
    for (const c of contributions) {
      if (c.kind !== 'lead-vote' || !c.targetRef) continue
      const parsed = parseLeadVoteKey(c.text)
      if (!parsed) continue
      const authorKey = c.authorMemberId || c.authorUid || c.authorName
      latestByLeadAndAuthor.set(`${c.targetRef}::${authorKey}`, parsed)
    }
    const viewerKey = viewerMemberId || viewerName
    for (const [compound, val] of latestByLeadAndAuthor.entries()) {
      const sep = compound.lastIndexOf('::')
      const leadName = compound.slice(0, sep)
      const authorKey = compound.slice(sep + 2)
      if (!tallies[leadName]) {
        tallies[leadName] = { suspect: 0, key: 0, cleared: 0, myVote: null }
      }
      tallies[leadName][val] += 1
      if (authorKey === viewerKey) {
        tallies[leadName].myVote = val
      }
    }
    return tallies
  }, [contributions, viewerMemberId, viewerName])

  const boardContributions = useMemo(
    () => contributions.filter((c) => c.kind !== 'reflection' && c.kind !== 'lead-vote'),
    [contributions],
  )

  const reflectionContributions = useMemo(
    () => contributions.filter((c) => c.kind === 'reflection'),
    [contributions],
  )

  const canFacilitate =
    viewerIsLeader || viewerIsFamilyParent || Boolean(viewerMemberId || viewerMemberCode)

  const canSubmitOfficial =
    Boolean(session && session.status === 'active' && !submission) && canFacilitate

  const cluePct =
    session && session.totalCluesCount > 0
      ? Math.min(100, Math.round((session.sharedCluesCount / session.totalCluesCount) * 100))
      : 0

  const campusStats = useMemo(() => {
    const active = campusBoard.filter((c) => c.status === 'active').length
    const solved = campusBoard.reduce((acc, c) => acc + c.solvedCount, 0)
    return { active, solved, cheers: campusCheers.length }
  }, [campusBoard, campusCheers.length])

  const runAction = async (fn: () => Promise<void>, successMessage?: string) => {
    setBusy(true)
    setFeedback(null)
    try {
      await fn()
      if (successMessage) {
        setFeedback({ kind: 'success', text: successMessage })
      }
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'ችግር ተፈጥሯል — እባክህ ደግመህ ሞክር።',
      })
    } finally {
      setBusy(false)
    }
  }

  const moveOrderItem = (index: number, delta: -1 | 1) => {
    const next = [...effectiveOrderedItems]
    const target = index + delta
    if (target < 0 || target >= next.length) return
    const [moved] = next.splice(index, 1)
    next.splice(target, 0, moved)
    setOrderedItems(next)
  }

  const composeSubmissionAnswer = (): { raw: string; display: string } | null => {
    if (!session) return null
    const mode = session.briefingSnapshot.answerMode
    if (mode === 'multiple-choice') {
      if (!selectedMcOption.trim()) return null
      return { raw: selectedMcOption, display: selectedMcOption }
    }
    if (mode === 'structured-selection') {
      const fields = session.briefingSnapshot.structuredFields
      if (fields.length === 0) return null
      const values = fields.map((f) => (structuredValues[f.key] ?? '').trim())
      if (values.some((v) => !v)) return null
      return { raw: values.join(' | '), display: values.join(' — ') }
    }
    if (mode === 'ordering') {
      if (effectiveOrderedItems.length === 0) return null
      return {
        raw: effectiveOrderedItems.join(' -> '),
        display: effectiveOrderedItems.join(' → '),
      }
    }
    if (!shortTextAnswer.trim()) return null
    return { raw: shortTextAnswer.trim(), display: shortTextAnswer.trim() }
  }

  const composedAnswer = composeSubmissionAnswer()

  const resolvedCheerTargetName = useMemo(() => {
    if (cheerTargetId === 'all') return 'ለሁሉም የፍቅር ማካፈል ቤተሰቦች'
    return campusBoard.find((c) => c.familyId === cheerTargetId)?.familyName ?? 'የፍቅር ማካፈል ቤተሰብ'
  }, [campusBoard, cheerTargetId])

  return (
    <div className="mq-root" data-testid="mystery-quest-member-hub">
      <div className="mq-hub">
        {/* Top Navy Header */}
        <header className="mq-hero">
          <div className="mq-hero-top">
            <div className="mq-hero-kicker">
              <Compass size={16} aria-hidden="true" />
              <span>
                የቤተሰብ ሚስጥር ጨዋታ · {familyName}
                {viewerMemberCode ? ` · #${viewerMemberCode}` : ''}
                {isPreviewMode ? ' · የመሪ እይታ' : ''}
              </span>
            </div>
            {onBack && (
              <button
                type="button"
                className="mq-btn mq-btn-ghost-dark mq-btn-sm"
                onClick={onBack}
              >
                <ArrowLeft size={16} aria-hidden="true" />
                <span>ተመለስ</span>
              </button>
            )}
          </div>

          {session ? (
            <>
              <h2 className="mq-hero-title">{session.briefingSnapshot.title}</h2>
              <p className="mq-meta-line">
                ሳምንት {session.weekNumber} ·{' '}
                {MYSTERY_CATEGORY_LABELS[session.briefingSnapshot.category]} ·{' '}
                {MYSTERY_DIFFICULTY_LABELS[session.briefingSnapshot.difficulty]} ·{' '}
                {session.briefingSnapshot.estimatedMinutes} ደቂቃ
              </p>
              <div>
                <div
                  className="mq-entry-progress-row"
                  style={{ borderTop: 'none', paddingTop: 0, marginBottom: 6 }}
                >
                  <span>
                    {isRevealed
                      ? 'መልሱ ተገልጧል!'
                      : isTableUnlocked
                        ? `🤝 የቤተሰብ ጠረጴዛ ተከፍቷል · ${session.sharedCluesCount}/${session.totalCluesCount} ፍንጭ ተደምጧል`
                        : `☕ በአካል ለመገናኘት በመፈላለግ ላይ · ${session.sharedCluesCount}/${session.totalCluesCount} ፍንጭ`}
                  </span>
                  <span>{session.briefingSnapshot.setting}</span>
                </div>
                <div className="mq-progress-track" aria-hidden="true">
                  <div
                    className="mq-progress-fill"
                    style={{ width: `${isRevealed ? 100 : Math.max(12, cluePct)}%` }}
                  />
                </div>
              </div>
            </>
          ) : (
            <>
              <h2 className="mq-hero-title">እንኳን ወደ ቤተሰብ ሚስጥር ጨዋታ በደህና መጡ!</h2>
              <p className="mq-hero-subtitle">
                አዲስ ሳምንታዊ ጨዋታ እስኪለቀቅ ድረስ በካምፓስ አዳራሽ ሌሎች ቤተሰቦችን አበረታቱ።
              </p>
            </>
          )}
        </header>

        {/* Streamlined 3-Tab Navigation */}
        <nav className="mq-tabs mq-tabs-3" aria-label="የጨዋታው ክፍሎች">
          {session && (
            <button
              type="button"
              className={`mq-tab ${activeTab === 'play' ? 'mq-tab-active' : ''}`}
              onClick={() => setActiveTab('play')}
              data-testid="mq-tab-play"
            >
              <Sparkles size={16} aria-hidden="true" />
              <span>{isRevealed ? 'መልሱና ውይይቱ' : 'ጨዋታው'}</span>
            </button>
          )}
          <button
            type="button"
            className={`mq-tab ${activeTab === 'campus' ? 'mq-tab-active' : ''}`}
            onClick={() => setActiveTab('campus')}
            data-testid="mq-tab-campus"
          >
            <Globe2 size={16} aria-hidden="true" />
            <span>ካምፓስ አዳራሽ ({campusBoard.length})</span>
          </button>
          <button
            type="button"
            className={`mq-tab ${activeTab === 'history' ? 'mq-tab-active' : ''}`}
            onClick={() => setActiveTab('history')}
            data-testid="mq-tab-history"
          >
            <History size={16} aria-hidden="true" />
            <span>ታሪካችን ({history.length})</span>
          </button>
        </nav>

        <div className="mq-body">
          {isInstantLocalMode && (
            <div className="mq-banner mq-banner-info">
              <strong>ቀጥታ ጨዋታ፡</strong> አሁን በዚህ ስልክ ላይ ሳምንት 1ን መጫወት ትችላለህ — መሪው ሲከፍተው
              ሁሉም ቤተሰቦች በቀጥታ ይገናኛሉ።
            </div>
          )}

          {feedback && (
            <div
              role="status"
              className={`mq-banner ${
                feedback.kind === 'success' ? 'mq-banner-success' : 'mq-banner-danger'
              }`}
            >
              {feedback.text}
            </div>
          )}

          {session?.status === 'paused' && (
            <div className="mq-banner mq-banner-gold">
              ይህ ጨዋታ ለጊዜው በመሪው ቆሟል — ሲቀጥል ወዲያው መጫወት ትችላላችሁ።
            </div>
          )}

          {session?.status === 'scheduled' && (
            <div className="mq-banner mq-banner-info">
              ይህ ጨዋታ ለ{session.meetingDate} ተዘጋጅቷል — መሪው ሲከፍተው ይጀምራል።
            </div>
          )}

          {/* ================= TAB 1: UNIFIED PLAY & REVEAL FLOW ================= */}
          {activeTab === 'play' && session && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {/* 1. Compact Story Hook & Central Question */}
              <section className="mq-story-strip" data-testid="mq-story-card">
                <div className="mq-list-item-header">
                  <span className="mq-step-pill">
                    <BookOpen size={14} aria-hidden="true" />
                    <span>ታሪኩ በአጭሩ</span>
                  </span>
                  <span className="mq-item-meta">እያንዳንዱ አባል የተለየ ፍንጭ አለው</span>
                </div>
                <p className="mq-prose">{session.briefingSnapshot.briefing}</p>
                <div className="mq-question-box">
                  ጥያቄው፡ {session.briefingSnapshot.centralQuestion}
                </div>
              </section>

              {/* If Revealed: Show Solution & Reflection RIGHT AT THE TOP after story! */}
              {isRevealed && (
                <section
                  className="mq-card mq-card-gold mq-unsealed-card"
                  data-testid="mq-solution-reveal-card"
                >
                  <div className="mq-list-item-header">
                    <h3 className="mq-card-title">
                      <Trophy size={18} aria-hidden="true" />
                      <span>
                        {session.isCorrect
                          ? 'ድንቅ ነው ቤተሰብ — በትክክል ፈታችሁት!'
                          : 'መልሱ ተገለጠ — ጥሩ ሙከራ ነው!'}
                      </span>
                    </h3>
                    <span className="mq-item-meta">
                      {session.unlockedHintLevel} ፍንጭ ተጠቅማችኋል
                    </span>
                  </div>

                  {session.submittedAnswerDisplay && (
                    <div
                      className={`mq-banner ${
                        session.isCorrect ? 'mq-banner-success' : 'mq-banner-gold'
                      }`}
                    >
                      <strong>የቤተሰባችሁ መልስ፡</strong> {session.submittedAnswerDisplay}
                    </div>
                  )}

                  {solution ? (
                    <>
                      <div className="mq-question-box">
                        ትክክለኛው መልስ፡ {solution.solution.correctAnswerDisplay}
                      </div>
                      <p className="mq-prose">{solution.solution.fullReasoning}</p>

                      {solution.solution.clueConnections.length > 0 && (
                        <div>
                          <span className="mq-label">ፍንጮቹ እንዴት እንደተገናኙ፡</span>
                          <ul className="mq-list">
                            {solution.solution.clueConnections.map((conn) => (
                              <li key={conn.clueId} className="mq-list-item">
                                <span className="mq-item-title">{conn.clueTitle}</span>
                                <span className="mq-card-sub">{conn.howItConnects}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {solution.solution.scriptureReferences.length > 0 && (
                        <div className="mq-banner mq-banner-info">
                          {solution.solution.scriptureReferences.map((s) => (
                            <div key={s.reference}>
                              <strong>{s.reference}</strong> — {s.relevance}
                            </div>
                          ))}
                        </div>
                      )}

                      {solution.solution.discussionPrompts.length > 0 && (
                        <div className="mq-why-box">
                          <strong>የቤተሰብ ጨዋታ ጥያቄ፡</strong>{' '}
                          {solution.solution.discussionPrompts[0]}
                        </div>
                      )}
                    </>
                  ) : (
                    <p className="mq-card-sub">መልሱ እየተጫነ ነው...</p>
                  )}

                  <div className="mq-actions-wrap">
                    {onSendCampusCheer && !victoryShared && (
                      <button
                        type="button"
                        className="mq-btn mq-btn-gold"
                        disabled={busy}
                        data-testid="mq-celebrate-campus-btn"
                        onClick={() =>
                          void runAction(async () => {
                            await onSendCampusCheer({
                              toFamilyId: 'all',
                              toFamilyName: 'ለሁሉም የፍቅር ማካፈል ቤተሰቦች',
                              kind: 'celebration',
                              message: `${familyName} የሳምንት ${session.weekNumber}ን ጨዋታ (“${session.briefingSnapshot.title}”) በአንድነት ጨርሰናል — በርቱ ቤተሰቦች!`,
                            })
                            setVictoryShared(true)
                          }, 'የደስታ መልእክታችሁ በካምፓስ አዳራሽ ተለጠፈ!')
                        }
                      >
                        <Globe2 size={16} aria-hidden="true" />
                        <span>ለካምፓስ አዳራሽ አብስሩ!</span>
                      </button>
                    )}
                    {victoryShared && (
                      <button
                        type="button"
                        className="mq-btn mq-btn-outline"
                        onClick={() => setActiveTab('campus')}
                      >
                        <Globe2 size={16} aria-hidden="true" />
                        <span>ካምፓስ አዳራሽ እይ</span>
                      </button>
                    )}
                    {session.status !== 'completed' &&
                      (viewerIsLeader || viewerIsFamilyParent) &&
                      onCompleteSession && (
                        <button
                          type="button"
                          className="mq-btn mq-btn-sage"
                          disabled={busy}
                          data-testid="mq-complete-session-btn"
                          onClick={() =>
                            void runAction(
                              () => onCompleteSession(),
                              'ጨዋታው በቤተሰብ ታሪክ ውስጥ ተመዘገበ!',
                            )
                          }
                        >
                          <CheckCircle2 size={16} aria-hidden="true" />
                          <span>በታሪካችን መዝግብ</span>
                        </button>
                      )}
                  </div>

                  {/* Optional Voluntary Reflection */}
                  {onAddContribution && (
                    <form
                      style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingTop: 4 }}
                      onSubmit={(e) => {
                        e.preventDefault()
                        if (!reflectionText.trim()) return
                        void runAction(async () => {
                          await onAddContribution({
                            kind: 'reflection',
                            targetRef: null,
                            text: reflectionText.trim(),
                            isVoluntary: true,
                          })
                          setReflectionText('')
                        }, 'ሐሳብህ ተጋርቷል!')
                      }}
                    >
                      <label className="mq-label" htmlFor="mq-reflection-input">
                        የግል ሐሳብ ወይም ትምህርት አጋራ (በፈቃደኝነት)
                      </label>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <input
                          id="mq-reflection-input"
                          type="text"
                          className="mq-input"
                          style={{ flex: '1 1 200px' }}
                          placeholder="ከዛሬው ጨዋታ ምን ተማርክ?"
                          value={reflectionText}
                          onChange={(e) => setReflectionText(e.target.value)}
                        />
                        <button
                          type="submit"
                          className="mq-btn mq-btn-outline mq-btn-sm"
                          disabled={busy || !reflectionText.trim()}
                        >
                          <HeartHandshake size={15} aria-hidden="true" />
                          <span>አጋራ</span>
                        </button>
                      </div>
                    </form>
                  )}

                  {reflectionContributions.length > 0 && (
                    <ul className="mq-list">
                      {reflectionContributions.map((r) => (
                        <li key={r.id} className="mq-list-item">
                          <span className="mq-item-title">{r.authorName}</span>
                          <span className="mq-prose">{r.text}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              )}

              {/* 2. Personal Wax-Sealed Clue Envelope */}
              {!isRevealed && (
                <section aria-label="የአንተ ሚስጥራዊ ፍንጭ">
                  {myClues.length === 0 ? (
                    <div className="mq-card mq-card-gold">
                      <h3 className="mq-card-title">
                        <Users size={18} aria-hidden="true" />
                        <span>የቤተሰብ መርማሪ ሚና</span>
                      </h3>
                      <p className="mq-prose">
                        የዚህ ሳምንት ፍንጮች በቤተሰብህ ጓደኞች እጅ ናቸው — በቡና፣ በምሳ ወይም በእራት ተገናኝተህ
                        ፍንጮቻቸውን አድምጥ፣ ቅራኔዎቹን አገናዝብና አብራችሁ መልሱን ወስኑ!
                      </p>
                      {viewerHandshakeCode && (
                        <div className="mq-table-code-box" data-testid="mq-my-table-code">
                          <div className="mq-table-code-label">
                            <strong>የአንተ የጠረጴዛ ኮድ (ለአንተ ብቻ)</strong>
                            <span>በአካል ስትገናኙ የመልስ ሳጥኑን ለመክፈት ይህን ኮድ ንገራቸው</span>
                          </div>
                          <span className="mq-table-code-digits">{viewerHandshakeCode}</span>
                        </div>
                      )}
                    </div>
                  ) : (
                    myClues.map((clue, clueIdx) => {
                      const roleMeta = SUPPORT_ROLE_META[clue.assignedRole]
                      const draftNote = clueNotes[clue.id] ?? clue.sharedNote ?? ''
                      const isOpen = clue.isSharedWithFamily || Boolean(unsealedClues[clue.id])

                      if (!isOpen) {
                        return (
                          <div
                            key={clue.id}
                            className="mq-envelope"
                            data-testid="mq-sealed-envelope"
                          >
                            <div className="mq-hero-kicker">
                              <span>ሚስጥራዊ ፍንጭ · ለ {viewerName} ብቻ</span>
                            </div>
                            <button
                              type="button"
                              className="mq-envelope-seal"
                              aria-label={`ሚስጥራዊ ፍንጭህን ክፈት፡ ${clue.title}`}
                              data-testid="mq-unseal-clue-btn"
                              onClick={() =>
                                setUnsealedClues((prev) => ({ ...prev, [clue.id]: true }))
                              }
                            >
                              <MailOpen size={28} aria-hidden="true" />
                            </button>
                            <h3 className="mq-envelope-title">ሚስጥራዊ ፍንጭህ ደርሷል!</h3>
                            <p className="mq-envelope-sub">
                              ሚናህ፡ <strong>{roleMeta.label}</strong>። ከፍተህ ለብቻህ አንብበው — ግን በስልክ
                              አትላከው! በቡና፣ በምሳ ወይም በእራት ከ«{familyName}» ጋር ስትገናኝ በአካል አንብብላቸው!
                            </p>
                            <button
                              type="button"
                              className="mq-btn mq-btn-gold"
                              onClick={() =>
                                setUnsealedClues((prev) => ({ ...prev, [clue.id]: true }))
                              }
                            >
                              <MailOpen size={16} aria-hidden="true" />
                              <span>ምስጢራዊ ፍንጭህን ክፈት</span>
                            </button>
                          </div>
                        )
                      }

                      return (
                        <article
                          key={clue.id}
                          className="mq-card mq-card-gold mq-unsealed-card"
                          data-testid="mq-personal-clue-card"
                        >
                          <div className="mq-list-item-header">
                            <h3 className="mq-card-title">
                              <KeyRound size={18} aria-hidden="true" />
                              <span>{clue.title}</span>
                            </h3>
                            <span className="mq-item-meta">{roleMeta.label}</span>
                          </div>

                          <div className="mq-clue-content">{clue.content}</div>

                          <div className="mq-why-box">
                            <strong>ለምን አስፈላጊ ነው?</strong> {clue.whyItMatters}
                          </div>

                          {clueIdx === 0 && viewerHandshakeCode && (
                            <div className="mq-table-code-box" data-testid="mq-my-table-code">
                              <div className="mq-table-code-label">
                                <strong>የአንተ የጠረጴዛ ኮድ (ለአንተ ብቻ)</strong>
                                <span>
                                  በቡና ወይም በምሳ ስትገናኙ የመልስ ሳጥኑን ለመክፈት ይህን ኮድ ለቤተሰብህ ንገራቸው
                                </span>
                              </div>
                              <span className="mq-table-code-digits">{viewerHandshakeCode}</span>
                            </div>
                          )}

                          {session.status === 'active' && onShareClue && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                              <input
                                id={`clue-note-${clue.id}`}
                                type="text"
                                className="mq-input"
                                aria-label="አጭር ማስታወሻ ለቤተሰብህ"
                                placeholder="በጠረጴዛው ላይ ስታነብ የጨመርከው አጭር ሐሳብ (አማራጭ)..."
                                value={draftNote}
                                onChange={(e) =>
                                  setClueNotes((prev) => ({ ...prev, [clue.id]: e.target.value }))
                                }
                              />
                              <div className="mq-actions-wrap">
                                <button
                                  type="button"
                                  className="mq-btn mq-btn-navy"
                                  disabled={busy}
                                  data-testid="mq-share-clue-btn"
                                  onClick={() =>
                                    void runAction(
                                      () => onShareClue(clue.id, draftNote.trim(), true),
                                      'ፍንጭህ በጠረጴዛው ላይ እንደተደመጠ ተመዝግቧል! (ጽሑፉ በስልክ ሳይጋለጥ ይቆያል)',
                                    )
                                  }
                                >
                                  <Coffee size={16} aria-hidden="true" />
                                  <span>
                                    {clue.isSharedWithFamily
                                      ? 'ማስታወሻውን አዘምን'
                                      : 'በጠረጴዛው ላይ አንብቤያለሁ ✓'}
                                  </span>
                                </button>
                                {clue.isSharedWithFamily && (
                                  <span className="mq-item-meta">✓ በጠረጴዛው ላይ ተደምጧል</span>
                                )}
                              </div>
                            </div>
                          )}
                        </article>
                      )
                    })
                  )}
                </section>
              )}

              {/* 3. Seek Family Roster + Table Check-ins + Live Suspect/Lead Voting + Quick Chat + Collapsible Hints */}
              <div className="mq-grid-2">
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  {/* Seek Your Family Over Coffee / Lunch / Dinner (No Remote Clue Text Dump!) */}
                  <section className="mq-card" data-testid="mq-clue-holders-card">
                    <div className="mq-list-item-header">
                      <h3 className="mq-card-title">
                        <Coffee size={18} aria-hidden="true" />
                        <span>
                          {isRevealed ? 'የሁሉም ፍንጮች ዝርዝር' : 'ቤተሰብህን ፈልግ — ፍንጮችን በአካል አገናዝቡ'}
                        </span>
                      </h3>
                      <span className="mq-item-meta">
                        {sharedClues.length}/{session.totalCluesCount} ተደምጧል
                      </span>
                    </div>

                    {!isRevealed && (
                      <p className="mq-card-sub">
                        ሌሎች ፍንጮች በስልክ ላይ አይታዩም — ጓደኞችህን በቡና፣ በምሳ ወይም በእራት አግኝተህ ከአፋቸው ስማ!
                      </p>
                    )}

                    {!isRevealed && seekRoster.length > 0 && (
                      <ul className="mq-seek-grid">
                        {seekRoster.map((person) => (
                          <li
                            key={person.memberId}
                            className={`mq-seek-pill ${person.checkedIn ? 'mq-seek-pill-done' : ''}`}
                          >
                            <span className="mq-item-title">
                              {person.fullName}
                              {person.isMe ? ' (አንተ)' : ''}
                            </span>
                            <span className="mq-seek-status">
                              {person.checkedIn ? '✓ ተደምጧል' : '☕ ፈልገው'}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}

                    {sharedClues.length > 0 && (
                      <ul className="mq-list">
                        {sharedClues.map((c) => {
                          const isOwn =
                            (viewerMemberId && c.assignedMemberId === viewerMemberId) ||
                            (viewerMemberCode && c.assignedMemberCode === viewerMemberCode)
                          const showText = isRevealed || isOwn || isRescuedClue(c)
                          return (
                            <li key={c.id} className="mq-list-item">
                              <div className="mq-list-item-header">
                                <span className="mq-item-title">{c.title}</span>
                                <span className="mq-item-meta">{c.assignedMemberName}</span>
                              </div>
                              {showText ? (
                                <p className="mq-prose">{c.content}</p>
                              ) : (
                                <p className="mq-card-sub">
                                  ✓ በአካል ተጋርቷል — ዝርዝሩን በጠረጴዛው ላይ ከ{c.assignedMemberName} ስማ
                                </p>
                              )}
                              {c.sharedNote && (
                                <p className="mq-card-sub">
                                  <strong>ማስታወሻ፡</strong> {c.sharedNote}
                                </p>
                              )}
                            </li>
                          )
                        })}
                      </ul>
                    )}
                  </section>

                  {/* Interactive Suspect & Lead Voting — ALL leads immediately open! */}
                  {allLeads.length > 0 && (
                    <section className="mq-card" data-testid="mq-leads-board">
                      <div className="mq-list-item-header">
                        <h3 className="mq-card-title">
                          <Eye size={18} aria-hidden="true" />
                          <span>ጠርጣሪዎችና ዋና ነጥቦች</span>
                        </h3>
                        <span className="mq-item-meta">በአንድ ጠቅታ ድምፅ ስጡ</span>
                      </div>

                      <ul className="mq-list">
                        {allLeads.map((lead) => {
                          const tally = leadVoteTallies[lead.name] ?? {
                            suspect: 0,
                            key: 0,
                            cleared: 0,
                            myVote: null,
                          }
                          return (
                            <li key={lead.id} className="mq-list-item">
                              <div className="mq-list-item-header">
                                <span className="mq-item-title">{lead.name}</span>
                                <span className="mq-item-meta">
                                  {LEAD_KIND_LABELS[lead.kind]}
                                </span>
                              </div>
                              <p className="mq-card-sub">{lead.summary}</p>
                              {session.status === 'active' && onAddContribution && (
                                <div className="mq-vote-row">
                                  {LEAD_VOTE_META.map((item) => {
                                    const isMine = tally.myVote === item.key
                                    const count = tally[item.key]
                                    return (
                                      <button
                                        key={item.key}
                                        type="button"
                                        disabled={busy}
                                        data-testid={`mq-vote-${lead.id}-${item.key}`}
                                        className={`mq-vote-btn ${
                                          isMine || count > 0 ? item.activeCls : ''
                                        }`}
                                        onClick={() =>
                                          void runAction(
                                            () =>
                                              onAddContribution({
                                                kind: 'lead-vote',
                                                targetRef: lead.name,
                                                text: item.storedValue,
                                                isVoluntary: false,
                                              }),
                                            `“${lead.name}” — ${item.label} ተብሎ ተመዝግቧል።`,
                                          )
                                        }
                                      >
                                        {item.key === 'suspect' && (
                                          <ShieldAlert size={14} aria-hidden="true" />
                                        )}
                                        {item.key === 'key' && (
                                          <Sparkles size={14} aria-hidden="true" />
                                        )}
                                        {item.key === 'cleared' && (
                                          <CheckCircle2 size={14} aria-hidden="true" />
                                        )}
                                        <span>
                                          {item.label}
                                          {count > 0 ? ` (${count})` : ''}
                                        </span>
                                      </button>
                                    )
                                  })}
                                </div>
                              )}
                            </li>
                          )
                        })}
                      </ul>
                    </section>
                  )}
                </div>

                {/* Right Column: Quick Family Chat + Collapsible Hints + Team Answer */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  {/* Family Table Quick Chat */}
                  <section className="mq-card">
                    <h3 className="mq-card-title">
                      <MessageSquarePlus size={18} aria-hidden="true" />
                      <span>የቤተሰብ ውይይት ({boardContributions.length})</span>
                    </h3>

                    {session.status === 'active' && onAddContribution && (
                      <>
                        <div className="mq-quick-strip" aria-label="ፈጣን ምላሾች">
                          {QUICK_TEAM_REACTIONS.map((phrase) => (
                            <button
                              key={phrase}
                              type="button"
                              className="mq-quick-btn"
                              disabled={busy}
                              onClick={() =>
                                void runAction(
                                  () =>
                                    onAddContribution({
                                      kind: 'encouragement',
                                      targetRef: null,
                                      text: phrase,
                                      isVoluntary: false,
                                    }),
                                  'መልእክትህ ተለጥፏል!',
                                )
                              }
                            >
                              {phrase}
                            </button>
                          ))}
                        </div>

                        <form
                          style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}
                          onSubmit={(e) => {
                            e.preventDefault()
                            if (!noteText.trim()) return
                            void runAction(async () => {
                              await onAddContribution({
                                kind: 'interpretation',
                                targetRef: null,
                                text: noteText.trim(),
                                isVoluntary: false,
                              })
                              setNoteText('')
                            }, 'ሐሳብህ በሰሌዳው ላይ ታክሏል!')
                          }}
                        >
                          <input
                            type="text"
                            className="mq-input"
                            style={{ flex: '1 1 180px' }}
                            aria-label="የቤተሰብ ውይይት መልእክት"
                            placeholder="ሐሳብህን ወይም ጥርጣሬህን ጻፍ..."
                            value={noteText}
                            onChange={(e) => setNoteText(e.target.value)}
                          />
                          <button
                            type="submit"
                            className="mq-btn mq-btn-navy mq-btn-sm"
                            disabled={busy || !noteText.trim()}
                          >
                            <Send size={15} aria-hidden="true" />
                            <span>ላክ</span>
                          </button>
                        </form>
                      </>
                    )}

                    {boardContributions.length > 0 && (
                      <ul className="mq-list">
                        {boardContributions.slice(-6).reverse().map((item) => (
                          <li key={item.id} className="mq-list-item">
                            <span className="mq-item-title">{item.authorName}</span>
                            <span className="mq-prose">{item.text}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>

                  {/* Collapsible Optional Hints Drawer */}
                  {!isRevealed && (
                    <section className="mq-card mq-card-navy">
                      <button
                        type="button"
                        className="mq-hints-toggle"
                        aria-expanded={hintsOpen}
                        data-testid="mq-hints-toggle"
                        onClick={() => setHintsOpen((prev) => !prev)}
                      >
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                          <Lightbulb size={17} aria-hidden="true" />
                          <span>
                            ተቸገራችሁ? ፍንጭ ጠይቁ ({session.unlockedHintLevel}/3 ተከፍቷል)
                          </span>
                        </span>
                        {hintsOpen ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                      </button>

                      {hintsOpen && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                          {session.briefingSnapshot.hints.map((hint) => {
                            const unlocked = session.unlockedHintLevel >= hint.level
                            const isNext = session.unlockedHintLevel + 1 === hint.level
                            return (
                              <div key={hint.level} className="mq-list-item">
                                <div className="mq-list-item-header">
                                  <span className="mq-item-title">
                                    ፍንጭ {hint.level} · {hint.label}
                                  </span>
                                  <span className="mq-item-meta">
                                    {unlocked ? 'ተከፍቷል' : 'ዝግ'}
                                  </span>
                                </div>
                                {unlocked ? (
                                  <p className="mq-prose">{hint.text}</p>
                                ) : (
                                  isNext &&
                                  session.status === 'active' &&
                                  canFacilitate &&
                                  onUnlockHint && (
                                    <button
                                      type="button"
                                      className="mq-btn mq-btn-outline mq-btn-sm"
                                      disabled={busy}
                                      data-testid={`mq-unlock-hint-${hint.level}`}
                                      onClick={() =>
                                        void runAction(
                                          () => onUnlockHint(hint.level),
                                          `ፍንጭ ${hint.level} ተከፍቷል!`,
                                        )
                                      }
                                    >
                                      <Lightbulb size={15} aria-hidden="true" />
                                      <span>ፍንጭ {hint.level} ክፈት</span>
                                    </button>
                                  )
                                )}
                              </div>
                            )
                          })}
                        </div>
                      )}
                    </section>
                  )}

                  {/* 4. In-Person Meetup Gate OR Unlocked Team Answer Card */}
                  {!isRevealed && !isTableUnlocked && (
                    <section className="mq-lock-card" data-testid="mq-inperson-lock-card">
                      <h3 className="mq-card-title">
                        <Lock size={18} aria-hidden="true" />
                        <span>በስልክ ብቻ አይፈታም — በአካል እንገናኝ!</span>
                      </h3>
                      <p className="mq-prose">
                        መልስ መላኪያው የተዘጋው ቤተሰባችሁ በቡና፣ በምሳ፣ በእራት ወይም በሳምንታዊ ስብሰባ አንድ ላይ
                        ተቀምጦ ፍንጮቹን በአካል እንዲያገናዝብ ነው።
                      </p>

                      <div>
                        <span className="mq-label">ዛሬ የት ተገናኛችሁ?</span>
                        <div className="mq-hangout-row">
                          {HANGOUT_PLACES.map((place) => (
                            <button
                              key={place}
                              type="button"
                              className={`mq-hangout-chip ${
                                hangoutPlace === place ? 'mq-hangout-chip-active' : ''
                              }`}
                              onClick={() => setHangoutPlace(place)}
                            >
                              {place}
                            </button>
                          ))}
                        </div>
                      </div>

                      {(viewerIsFamilyParent || viewerIsLeader) &&
                        session.status === 'active' &&
                        onAdvanceStage && (
                          <button
                            type="button"
                            className="mq-btn mq-btn-gold"
                            disabled={busy}
                            data-testid="mq-parent-unlock-meeting-btn"
                            onClick={() =>
                              void runAction(async () => {
                                await onAdvanceStage(2)
                                if (onAddContribution) {
                                  await onAddContribution({
                                    kind: 'team-decision',
                                    targetRef: hangoutPlace,
                                    text: `${hangoutPlace} ላይ በአካል ተገናኝተናል — ፍንጮቻችንን አገናዝበን እንፍታ!`,
                                    isVoluntary: false,
                                  })
                                }
                              }, 'የቤተሰብ ጠረጴዛ ተከፍቷል — አሁን በአንድነት መልሱን ምረጡ!')
                            }
                          >
                            <Unlock size={16} aria-hidden="true" />
                            <span>በአካል ተገናኝተናል — የመልስ ሳጥኑን ክፈት</span>
                          </button>
                        )}

                      {session.status === 'active' && onAdvanceStage && (
                        <form
                          className="mq-handshake-box"
                          onSubmit={(e) => {
                            e.preventDefault()
                            setHandshakeError('')
                            const participantIds =
                              session.participantMemberIds.length > 0
                                ? session.participantMemberIds
                                : Array.from(
                                    new Set(
                                      [
                                        ...familyMembers.map((m) => m.memberId),
                                        ...clues
                                          .map((c) => c.assignedMemberId)
                                          .filter((id): id is string => Boolean(id)),
                                      ].filter(Boolean),
                                    ),
                                  )
                            const result = verifyTableHandshakeCodes({
                              sessionId: session.id,
                              participantMemberIds: participantIds,
                              enteredCodes: [handshakeCode1, handshakeCode2],
                              viewerMemberId,
                            })
                            if (!result.valid) {
                              setHandshakeError(result.reason ?? 'ኮዶቹ አልተዛመዱም።')
                              return
                            }
                            void runAction(async () => {
                              await onAdvanceStage(2)
                              if (onAddContribution) {
                                await onAddContribution({
                                  kind: 'team-decision',
                                  targetRef: hangoutPlace,
                                  text: `${hangoutPlace} ላይ በአካል ተገናኝተን በጠረጴዛ ኮድ ጨዋታውን ከፍተናል!`,
                                  isVoluntary: false,
                                })
                              }
                            }, 'ድንቅ ነው! በአካል መገናኘታችሁ ተረጋግጧል — አሁን የጋራ መልሳችሁን ላኩ!')
                          }}
                        >
                          <span className="mq-label">
                            {viewerIsFamilyParent || viewerIsLeader
                              ? 'ወይም 2 አባላት ባለ 2-አኃዝ «የጠረጴዛ ኮዳቸውን» ያስገቡ፦'
                              : 'አብራችሁ የተቀመጣችሁ 2 አባላት ባለ 2-አኃዝ «የጠረጴዛ ኮዳችሁን» አስገቡ፦'}
                          </span>
                          <div className="mq-handshake-row">
                            <input
                              type="text"
                              inputMode="numeric"
                              maxLength={2}
                              className="mq-code-input"
                              placeholder="ኮድ 1"
                              aria-label="የመጀመሪያ አባል የጠረጴዛ ኮድ"
                              data-testid="mq-handshake-code-1"
                              value={handshakeCode1}
                              onChange={(e) => {
                                setHandshakeCode1(e.target.value.replace(/\D/g, '').slice(0, 2))
                                setHandshakeError('')
                              }}
                            />
                            <span className="mq-item-meta">+</span>
                            <input
                              type="text"
                              inputMode="numeric"
                              maxLength={2}
                              className="mq-code-input"
                              placeholder="ኮድ 2"
                              aria-label="የሁለተኛ አባል የጠረጴዛ ኮድ"
                              data-testid="mq-handshake-code-2"
                              value={handshakeCode2}
                              onChange={(e) => {
                                setHandshakeCode2(e.target.value.replace(/\D/g, '').slice(0, 2))
                                setHandshakeError('')
                              }}
                            />
                            <button
                              type="submit"
                              className="mq-btn mq-btn-navy mq-btn-sm"
                              disabled={busy || handshakeCode1.length < 2 || handshakeCode2.length < 2}
                              data-testid="mq-handshake-unlock-btn"
                            >
                              <Unlock size={15} aria-hidden="true" />
                              <span>ጠረጴዛውን ክፈት</span>
                            </button>
                          </div>
                          {handshakeError && (
                            <p className="mq-banner mq-banner-danger" role="alert">
                              {handshakeError}
                            </p>
                          )}
                        </form>
                      )}
                    </section>
                  )}

                  {!isRevealed && isTableUnlocked && (
                    <section className="mq-card mq-card-gold" data-testid="mq-team-answer-card">
                      <div className="mq-banner mq-banner-success">
                        🤝 የቤተሰብ ጠረጴዛ ተከፍቷል — ሁላችሁም ተመካክራችሁ አንድ የጋራ መልስ ላኩ!
                      </div>
                      <h3 className="mq-card-title">
                        <Send size={18} aria-hidden="true" />
                        <span>የቤተሰቡ የጋራ መልስ</span>
                      </h3>
                      <p className="mq-card-sub">{session.briefingSnapshot.answerPrompt}</p>

                      {session.briefingSnapshot.answerMode === 'multiple-choice' && (
                        <div className="mq-option-list" role="radiogroup" aria-label="የመልስ አማራጮች">
                          {session.briefingSnapshot.answerOptions.map((opt) => (
                            <button
                              key={opt}
                              type="button"
                              role="radio"
                              aria-checked={selectedMcOption === opt}
                              className={`mq-option-btn ${
                                selectedMcOption === opt ? 'mq-option-btn-selected' : ''
                              }`}
                              onClick={() => {
                                setSelectedMcOption(opt)
                                setConfirmSubmitOpen(false)
                              }}
                            >
                              <span>{selectedMcOption === opt ? '●' : '○'}</span>
                              <span>{opt}</span>
                            </button>
                          ))}
                        </div>
                      )}

                      {session.briefingSnapshot.answerMode === 'structured-selection' && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                          {session.briefingSnapshot.structuredFields.map((field) => (
                            <div key={field.key}>
                              <label className="mq-label" htmlFor={`mq-struct-${field.key}`}>
                                {field.label}
                              </label>
                              <select
                                id={`mq-struct-${field.key}`}
                                className="mq-select"
                                value={structuredValues[field.key] ?? ''}
                                onChange={(e) => {
                                  setStructuredValues((prev) => ({
                                    ...prev,
                                    [field.key]: e.target.value,
                                  }))
                                  setConfirmSubmitOpen(false)
                                }}
                              >
                                <option value="">ምረጡ...</option>
                                {field.options.map((opt) => (
                                  <option key={opt} value={opt}>
                                    {opt}
                                  </option>
                                ))}
                              </select>
                            </div>
                          ))}
                        </div>
                      )}

                      {session.briefingSnapshot.answerMode === 'ordering' && (
                        <div className="mq-option-list">
                          {effectiveOrderedItems.map((item, idx) => (
                            <div key={item} className="mq-order-row">
                              <span className="mq-prose">
                                <strong>{idx + 1}.</strong> {item}
                              </span>
                              <div className="mq-order-controls">
                                <button
                                  type="button"
                                  className="mq-btn mq-btn-outline mq-btn-sm"
                                  aria-label={`ወደ ላይ ውሰድ፡ ${item}`}
                                  disabled={idx === 0}
                                  onClick={() => moveOrderItem(idx, -1)}
                                >
                                  <ArrowUp size={15} />
                                </button>
                                <button
                                  type="button"
                                  className="mq-btn mq-btn-outline mq-btn-sm"
                                  aria-label={`ወደ ታች ውሰድ፡ ${item}`}
                                  disabled={idx === effectiveOrderedItems.length - 1}
                                  onClick={() => moveOrderItem(idx, 1)}
                                >
                                  <ArrowDown size={15} />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {session.briefingSnapshot.answerMode === 'short-text' && (
                        <input
                          type="text"
                          className="mq-input"
                          aria-label="የጋራ መልስ"
                          placeholder="መልሳችሁን እዚህ ጻፉ..."
                          value={shortTextAnswer}
                          onChange={(e) => {
                            setShortTextAnswer(e.target.value)
                            setConfirmSubmitOpen(false)
                          }}
                        />
                      )}

                      <input
                        type="text"
                        className="mq-input"
                        aria-label="እንዴት እንደደረሳችሁበት በአጭሩ"
                        placeholder={session.briefingSnapshot.explanationPlaceholder}
                        value={reasoningNote}
                        onChange={(e) => setReasoningNote(e.target.value)}
                      />

                      {canSubmitOfficial && onSubmitOfficialAnswer && (
                        <>
                          {!confirmSubmitOpen ? (
                            <button
                              type="button"
                              className="mq-btn mq-btn-gold"
                              disabled={busy || !composedAnswer}
                              data-testid="mq-prepare-submit-btn"
                              onClick={() => setConfirmSubmitOpen(true)}
                            >
                              <Send size={16} aria-hidden="true" />
                              <span>የጋራ መልስ ላክ</span>
                            </button>
                          ) : (
                            <div
                              className="mq-banner mq-banner-gold"
                              style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
                            >
                              <span>
                                <strong>እርግጠኛ ናችሁ?</strong> መልሳችሁ፡ “{composedAnswer?.display}”
                              </span>
                              <div className="mq-actions-wrap">
                                <button
                                  type="button"
                                  className="mq-btn mq-btn-navy mq-btn-sm"
                                  disabled={busy || !composedAnswer}
                                  data-testid="mq-confirm-submit-btn"
                                  onClick={() => {
                                    if (!composedAnswer) return
                                    void runAction(async () => {
                                      await onSubmitOfficialAnswer({
                                        rawAnswer: composedAnswer.raw,
                                        displayAnswer: composedAnswer.display,
                                        reasoningNote: reasoningNote.trim(),
                                      })
                                      setConfirmSubmitOpen(false)
                                    }, 'የቤተሰባችሁ መልስ ተልኳል — መልሱ ከላይ ተገልጧል!')
                                  }}
                                >
                                  <CheckCircle2 size={15} aria-hidden="true" />
                                  <span>አዎ፣ አረጋግጥና ላክ</span>
                                </button>
                                <button
                                  type="button"
                                  className="mq-btn mq-btn-outline mq-btn-sm"
                                  onClick={() => setConfirmSubmitOpen(false)}
                                >
                                  <span>ቆይ እንመካከር</span>
                                </button>
                              </div>
                            </div>
                          )}
                        </>
                      )}
                    </section>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ================= TAB 2: CAMPUS MYSTERY HALL ================= */}
          {activeTab === 'campus' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }} data-testid="mq-campus-hall">
              <div className="mq-stat-row">
                <div className="mq-stat-box">
                  <div className="mq-stat-value">{campusBoard.length}</div>
                  <div className="mq-stat-label">የፍቅር ማካፈል ቤተሰቦች</div>
                </div>
                <div className="mq-stat-box">
                  <div className="mq-stat-value">{campusStats.active}</div>
                  <div className="mq-stat-label">አሁን በጨዋታ ላይ</div>
                </div>
                <div className="mq-stat-box">
                  <div className="mq-stat-value">{campusStats.solved}</div>
                  <div className="mq-stat-label">የተፈቱ ጨዋታዎች</div>
                </div>
                <div className="mq-stat-box">
                  <div className="mq-stat-value">{campusStats.cheers}</div>
                  <div className="mq-stat-label">የማበረታቻ መልእክቶች</div>
                </div>
              </div>

              <section className="mq-card">
                <h3 className="mq-card-title">
                  <Globe2 size={18} aria-hidden="true" />
                  <span>የካምፓስ ቤተሰቦች ቀጥታ ሁኔታ</span>
                </h3>
                <p className="mq-card-sub">
                  ያለ መልስ መጋለጥ ሌሎች ቤተሰቦች የት እንደደረሱ እዩና አበረታቷቸው!
                </p>

                {campusBoard.length === 0 ? (
                  <p className="mq-card-sub">ገና የተመዘገበ ቤተሰብ የለም።</p>
                ) : (
                  <div className="mq-campus-grid">
                    {campusBoard.map((card) => {
                      const isMine = Boolean(familyId && card.familyId === familyId)
                      const isSolved =
                        card.status === 'revealed' ||
                        card.status === 'completed' ||
                        card.status === 'submitted'
                      const pct =
                        card.totalCluesCount > 0
                          ? Math.min(
                              100,
                              Math.round((card.sharedCluesCount / card.totalCluesCount) * 100),
                            )
                          : 0
                      return (
                        <article
                          key={card.id}
                          className={`mq-campus-card ${
                            isMine
                              ? 'mq-campus-card-mine'
                              : isSolved
                                ? 'mq-campus-card-solved'
                                : ''
                          }`}
                        >
                          <div className="mq-list-item-header">
                            <span className="mq-item-title">
                              {card.familyName}
                              {isMine ? ' (የእኛ)' : ''}
                            </span>
                            <span
                              className={`mq-campus-status ${
                                isSolved ? 'mq-campus-status-solved' : ''
                              }`}
                            >
                              {formatCampusStatus(card.status)}
                            </span>
                          </div>
                          {card.activeMysteryTitle && (
                            <p className="mq-card-sub" style={{ margin: 0 }}>
                              ሳምንት {card.activeWeekNumber ?? 1}፡ {card.activeMysteryTitle}
                            </p>
                          )}
                          <div className="mq-progress-track mq-progress-track-light">
                            <div
                              className={`mq-progress-fill ${
                                isSolved ? 'mq-progress-fill-sage' : ''
                              }`}
                              style={{ width: `${isSolved ? 100 : Math.max(10, pct)}%` }}
                            />
                          </div>
                          <div className="mq-list-item-header">
                            <span className="mq-item-meta">
                              {card.sharedCluesCount}/{card.totalCluesCount} ፍንጭ · {card.cheerCount}{' '}
                              ማበረታቻ
                            </span>
                            {onSendCampusCheer && !isMine && (
                              <button
                                type="button"
                                className="mq-btn mq-btn-outline mq-btn-sm"
                                disabled={busy}
                                onClick={() =>
                                  void runAction(
                                    () =>
                                      onSendCampusCheer({
                                        toFamilyId: card.familyId,
                                        toFamilyName: card.familyName,
                                        kind: 'prayer',
                                        message: `ለ${card.familyName} ቤተሰብ — በርቱ! በጸሎትና በፍቅር አብረናችሁ ነን!`,
                                      }),
                                    `ለ${card.familyName} የማበረታቻ መልእክት ተልኳል!`,
                                  )
                                }
                              >
                                <HeartHandshake size={14} aria-hidden="true" />
                                <span>አበረታታ</span>
                              </button>
                            )}
                          </div>
                        </article>
                      )
                    })}
                  </div>
                )}
              </section>

              {/* Inter-Family Fellowship Wall */}
              <section className="mq-card mq-card-gold">
                <h3 className="mq-card-title">
                  <HeartHandshake size={18} aria-hidden="true" />
                  <span>የካምፓስ የፍቅርና የጸሎት ግድግዳ</span>
                </h3>

                {onSendCampusCheer && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <div className="mq-quick-strip">
                      {QUICK_CAMPUS_CHEERS.map((preset) => (
                        <button
                          key={preset.text}
                          type="button"
                          className="mq-quick-btn"
                          disabled={busy}
                          onClick={() =>
                            void runAction(
                              () =>
                                onSendCampusCheer({
                                  toFamilyId: cheerTargetId,
                                  toFamilyName: resolvedCheerTargetName,
                                  kind: preset.kind,
                                  message: preset.text,
                                }),
                              'መልእክትህ በካምፓስ ግድግዳ ላይ ተለጥፏል!',
                            )
                          }
                        >
                          {preset.text}
                        </button>
                      ))}
                    </div>

                    <form
                      style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
                      onSubmit={(e) => {
                        e.preventDefault()
                        if (!cheerMessage.trim()) return
                        void runAction(async () => {
                          await onSendCampusCheer({
                            toFamilyId: cheerTargetId,
                            toFamilyName: resolvedCheerTargetName,
                            kind: cheerKind,
                            message: cheerMessage.trim(),
                          })
                          setCheerMessage('')
                        }, 'መልእክትህ ተልኳል!')
                      }}
                    >
                      <div className="mq-form-row">
                        <select
                          className="mq-select"
                          aria-label="ለየትኛው ቤተሰብ"
                          value={cheerTargetId}
                          onChange={(e) => setCheerTargetId(e.target.value)}
                        >
                          <option value="all">ለሁሉም የፍቅር ማካፈል ቤተሰቦች</option>
                          {campusBoard.map((c) => (
                            <option key={c.familyId} value={c.familyId}>
                              ለ{c.familyName}
                            </option>
                          ))}
                        </select>
                        <select
                          className="mq-select"
                          aria-label="የመልእክት ዓይነት"
                          value={cheerKind}
                          onChange={(e) => setCheerKind(e.target.value as MysteryCampusCheerKind)}
                        >
                          {(Object.keys(CHEER_KIND_LABELS) as MysteryCampusCheerKind[]).map((k) => (
                            <option key={k} value={k}>
                              {CHEER_KIND_LABELS[k]}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <input
                          type="text"
                          className="mq-input"
                          style={{ flex: '1 1 200px' }}
                          placeholder="ያለ መልስ መጋለጥ ሌሎች ቤተሰቦችን አበረታታ..."
                          value={cheerMessage}
                          onChange={(e) => setCheerMessage(e.target.value)}
                          data-testid="mq-campus-cheer-input"
                        />
                        <button
                          type="submit"
                          className="mq-btn mq-btn-navy"
                          disabled={busy || !cheerMessage.trim()}
                          data-testid="mq-campus-cheer-submit"
                        >
                          <Send size={15} aria-hidden="true" />
                          <span>ለጥፍ</span>
                        </button>
                      </div>
                    </form>
                  </div>
                )}

                {campusCheers.length > 0 && (
                  <ul className="mq-list">
                    {campusCheers.slice(0, 15).map((cheer) => (
                      <li key={cheer.id} className="mq-cheer-item">
                        <div className="mq-list-item-header">
                          <span className="mq-item-title">
                            {cheer.fromMemberName} ({cheer.fromFamilyName}) → {cheer.toFamilyName}
                          </span>
                          <span className="mq-cheer-kind">{CHEER_KIND_LABELS[cheer.kind]}</span>
                        </div>
                        <span className="mq-prose">{cheer.message}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          )}

          {/* ================= TAB 3: PAST HISTORY ================= */}
          {activeTab === 'history' && (
            <section className="mq-card" data-testid="mq-history-list">
              <h3 className="mq-card-title">
                <History size={18} aria-hidden="true" />
                <span>የ{familyName} የተፈቱ ጨዋታዎች ({history.length})</span>
              </h3>
              {history.length === 0 ? (
                <p className="mq-card-sub">
                  ገና የተጠናቀቀ ጨዋታ የለም — የዚህን ሳምንት ጨዋታ ስትጨርሱ እዚህ ይመዘገባል።
                </p>
              ) : (
                <ul className="mq-list">
                  {history.map((item) => (
                    <li key={item.id} className="mq-list-item">
                      <div className="mq-list-item-header">
                        <span className="mq-item-title">
                          ሳምንት {item.weekNumber} · {item.mysteryTitle}
                        </span>
                        <span className="mq-item-meta">
                          {item.isCorrect ? '✓ በትክክል ተፈታ' : 'ተጠናቋል'} · {item.hintsUsed} ፍንጭ
                        </span>
                      </div>
                      <p className="mq-card-sub">
                        {MYSTERY_CATEGORY_LABELS[item.category]} · መልሱ፡ {item.correctAnswerDisplay}
                      </p>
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
