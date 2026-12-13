import { useMemo, useState } from 'react'
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BookOpen,
  CheckCircle2,
  Compass,
  Eye,
  FileSearch,
  HelpCircle,
  History,
  KeyRound,
  Lightbulb,
  Lock,
  MessageSquarePlus,
  Send,
  Share2,
  Sparkles,
  Users,
} from 'lucide-react'
import {
  INVESTIGATION_STAGE_LABELS,
  MYSTERY_CATEGORY_LABELS,
  MYSTERY_DIFFICULTY_LABELS,
  SUPPORT_ROLE_META,
  type InvestigationStage,
  type MysteryClueAssignmentDoc,
  type MysteryContributionDoc,
  type MysteryContributionKind,
  type MysteryHistoryDoc,
  type MysteryOfficialSubmissionDoc,
  type MysterySessionDoc,
  type MysterySolutionDoc,
} from '../types'

export type MysteryQuestMemberHubProps = {
  familyName: string
  viewerMemberId: string | null
  viewerName: string
  viewerIsFamilyParent: boolean
  viewerIsLeader: boolean
  isPreviewMode?: boolean
  session: MysterySessionDoc | null
  clues: MysteryClueAssignmentDoc[]
  contributions: MysteryContributionDoc[]
  submission: MysteryOfficialSubmissionDoc | null
  solution: MysterySolutionDoc | null
  history: MysteryHistoryDoc[]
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
}

type HubTab = 'briefing' | 'clue' | 'board' | 'submit' | 'reveal' | 'history'

const CONTRIBUTION_LABELS: Record<MysteryContributionKind, string> = {
  interpretation: 'Interpretation',
  contradiction: 'Contradiction',
  'lead-note': 'Lead Finding',
  'team-decision': 'Team Decision',
  reflection: 'Family Reflection',
}

export function MysteryQuestMemberHub({
  familyName,
  viewerMemberId,
  viewerName,
  viewerIsFamilyParent,
  viewerIsLeader,
  isPreviewMode = false,
  session,
  clues,
  contributions,
  submission,
  solution,
  history,
  onBack,
  onShareClue,
  onAddContribution,
  onAdvanceStage,
  onUnlockHint,
  onSubmitOfficialAnswer,
  onCompleteSession,
}: MysteryQuestMemberHubProps) {
  const isRevealed =
    session?.status === 'submitted' ||
    session?.status === 'revealed' ||
    session?.status === 'completed'

  const [activeTab, setActiveTab] = useState<HubTab>(
    session ? (isRevealed ? 'reveal' : 'briefing') : 'history',
  )
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null)

  // Personal clue draft note per clue id
  const [clueNotes, setClueNotes] = useState<Record<string, string>>({})

  // Evidence board contribution composer
  const [noteKind, setNoteKind] = useState<MysteryContributionKind>('interpretation')
  const [noteTarget, setNoteTarget] = useState<string>('')
  const [noteText, setNoteText] = useState('')

  // Voluntary reflection note
  const [reflectionText, setReflectionText] = useState('')

  // Collective answer form states for all 4 modes
  const [selectedMcOption, setSelectedMcOption] = useState('')
  const [structuredValues, setStructuredValues] = useState<Record<string, string>>({})
  const [orderedItems, setOrderedItems] = useState<string[]>(
    () => session?.briefingSnapshot.orderingItems ?? [],
  )
  const [shortTextAnswer, setShortTextAnswer] = useState('')
  const [reasoningNote, setReasoningNote] = useState('')
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false)

  // Keep orderedItems initialized when session changes
  const effectiveOrderedItems = useMemo(() => {
    const base = session?.briefingSnapshot.orderingItems ?? []
    if (orderedItems.length === base.length && base.every((item) => orderedItems.includes(item))) {
      return orderedItems
    }
    return base
  }, [orderedItems, session?.briefingSnapshot.orderingItems])

  // Split personal clues vs shared family board clues
  const myClues = useMemo(() => {
    if (!viewerMemberId) return isPreviewMode ? clues.slice(0, 1) : []
    return clues.filter((c) => c.assignedMemberId === viewerMemberId)
  }, [clues, isPreviewMode, viewerMemberId])

  const sharedClues = useMemo(
    () => clues.filter((c) => c.isSharedWithFamily),
    [clues],
  )

  const visibleLeads = useMemo(() => {
    if (!session) return []
    return session.briefingSnapshot.investigationLeads.filter(
      (lead) => lead.stage <= session.currentStage,
    )
  }, [session])

  const boardContributions = useMemo(
    () => contributions.filter((c) => c.kind !== 'reflection'),
    [contributions],
  )

  const reflectionContributions = useMemo(
    () => contributions.filter((c) => c.kind === 'reflection'),
    [contributions],
  )

  const canFacilitate =
    viewerIsLeader ||
    viewerIsFamilyParent ||
    Boolean(viewerMemberId && session?.representativeMemberId === viewerMemberId)

  const canSubmitOfficial =
    Boolean(session && session.status === 'active' && !submission) &&
    (canFacilitate || !session?.representativeMemberId)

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
        text: err instanceof Error ? err.message : 'Something went wrong. Please try again.',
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

  return (
    <div className="mq-root" data-testid="mystery-quest-member-hub">
      <div className="mq-hub">
        {/* Top Navy Header */}
        <header className="mq-hero">
          <div className="mq-hero-top">
            <div className="mq-hero-kicker">
              <Compass size={16} aria-hidden="true" />
              <span>
                Family Mystery Quest · {familyName}
                {isPreviewMode ? ' · Member Preview' : ''}
              </span>
            </div>
            {onBack && (
              <button
                type="button"
                className="mq-btn mq-btn-ghost-dark mq-btn-sm"
                onClick={onBack}
              >
                <ArrowLeft size={16} aria-hidden="true" />
                <span>Back to Portal</span>
              </button>
            )}
          </div>

          {session ? (
            <>
              <h2 className="mq-hero-title">{session.briefingSnapshot.title}</h2>
              <p className="mq-hero-subtitle">{session.briefingSnapshot.subtitle}</p>
              <p className="mq-meta-line">
                Season {session.seasonNumber} · Week {session.weekNumber} ·{' '}
                {MYSTERY_CATEGORY_LABELS[session.briefingSnapshot.category]} ·{' '}
                {MYSTERY_DIFFICULTY_LABELS[session.briefingSnapshot.difficulty]} ·{' '}
                {session.briefingSnapshot.estimatedMinutes} min · Meeting {session.meetingDate} ·
                Status: {session.status}
              </p>

              {/* 4-Stage Progress Stepper */}
              <div className="mq-stepper" role="list" aria-label="Investigation stages">
                {([1, 2, 3, 4] as InvestigationStage[]).map((stageNum) => {
                  const done = session.currentStage > stageNum || isRevealed
                  const active = session.currentStage === stageNum && !isRevealed
                  return (
                    <div
                      key={stageNum}
                      role="listitem"
                      className={`mq-step ${
                        active ? 'mq-step-active' : done ? 'mq-step-done' : ''
                      }`}
                    >
                      {stageNum}. {INVESTIGATION_STAGE_LABELS[stageNum]}
                    </div>
                  )
                })}
              </div>
            </>
          ) : (
            <>
              <h2 className="mq-hero-title">Ready for Your Next Family Mystery</h2>
              <p className="mq-hero-subtitle">
                Every week brings a brand-new cooperative mystery where every member’s clue counts.
              </p>
            </>
          )}
        </header>

        {/* Sub-Navigation */}
        <nav className="mq-tabs" aria-label="Mystery Quest sections">
          {session && (
            <>
              <button
                type="button"
                className={`mq-tab ${activeTab === 'briefing' ? 'mq-tab-active' : ''}`}
                onClick={() => setActiveTab('briefing')}
              >
                <BookOpen size={16} aria-hidden="true" />
                <span>Briefing</span>
              </button>
              <button
                type="button"
                className={`mq-tab ${activeTab === 'clue' ? 'mq-tab-active' : ''}`}
                onClick={() => setActiveTab('clue')}
                data-testid="mq-tab-clue"
              >
                <KeyRound size={16} aria-hidden="true" />
                <span>My Clue ({myClues.length})</span>
              </button>
              <button
                type="button"
                className={`mq-tab ${activeTab === 'board' ? 'mq-tab-active' : ''}`}
                onClick={() => setActiveTab('board')}
                data-testid="mq-tab-board"
              >
                <FileSearch size={16} aria-hidden="true" />
                <span>Evidence Board ({sharedClues.length})</span>
              </button>
              {!isRevealed && (
                <button
                  type="button"
                  className={`mq-tab ${activeTab === 'submit' ? 'mq-tab-active' : ''}`}
                  onClick={() => setActiveTab('submit')}
                  data-testid="mq-tab-submit"
                >
                  <Send size={16} aria-hidden="true" />
                  <span>Team Answer</span>
                </button>
              )}
              {isRevealed && (
                <button
                  type="button"
                  className={`mq-tab ${activeTab === 'reveal' ? 'mq-tab-active' : ''}`}
                  onClick={() => setActiveTab('reveal')}
                  data-testid="mq-tab-reveal"
                >
                  <Sparkles size={16} aria-hidden="true" />
                  <span>Solution & Reflect</span>
                </button>
              )}
            </>
          )}
          <button
            type="button"
            className={`mq-tab ${activeTab === 'history' ? 'mq-tab-active' : ''}`}
            onClick={() => setActiveTab('history')}
            data-testid="mq-tab-history"
          >
            <History size={16} aria-hidden="true" />
            <span>Past Mysteries ({history.length})</span>
          </button>
        </nav>

        <div className="mq-body">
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
              This mystery session is currently paused by your department leader. You can still read
              your briefing while waiting to resume.
            </div>
          )}

          {session?.status === 'scheduled' && (
            <div className="mq-banner mq-banner-info">
              This mystery is scheduled for {session.meetingDate}. Clues and submissions open once
              your leader activates the weekly session.
            </div>
          )}

          {/* ================= SCREEN 1 & 2: BRIEFING ================= */}
          {activeTab === 'briefing' && session && (
            <div className="mq-grid-2">
              <article className="mq-card">
                <h3 className="mq-card-title">
                  <BookOpen size={18} aria-hidden="true" />
                  <span>Mystery Briefing</span>
                </h3>
                <p className="mq-card-sub">Setting: {session.briefingSnapshot.setting}</p>
                <p className="mq-prose">{session.briefingSnapshot.briefing}</p>
                <div className="mq-question-box">
                  Central Mystery Question: {session.briefingSnapshot.centralQuestion}
                </div>
                <div className="mq-actions-wrap">
                  <button
                    type="button"
                    className="mq-btn mq-btn-navy"
                    onClick={() => setActiveTab('clue')}
                  >
                    <KeyRound size={16} aria-hidden="true" />
                    <span>Open My Private Clue</span>
                  </button>
                  <button
                    type="button"
                    className="mq-btn mq-btn-outline"
                    onClick={() => setActiveTab('board')}
                  >
                    <FileSearch size={16} aria-hidden="true" />
                    <span>Go to Evidence Board</span>
                  </button>
                </div>
              </article>

              <aside className="mq-card mq-card-navy">
                <h3 className="mq-card-title">
                  <Users size={18} aria-hidden="true" />
                  <span>How Cooperative Solving Works</span>
                </h3>
                <ol className="mq-prose" style={{ paddingLeft: 20, margin: 0, display: 'grid', gap: 8 }}>
                  <li>
                    <strong>Every member holds a different piece.</strong> No one has the full
                    answer alone.
                  </li>
                  <li>
                    <strong>Speak up & listen closely.</strong> Share your clue aloud during your
                    family meeting and post it to the Evidence Board when ready.
                  </li>
                  <li>
                    <strong>Reason together through 4 stages.</strong> Spot contradictions, verify
                    leads, and decide together before unlocking hints.
                  </li>
                  <li>
                    <strong>Submit one collective answer.</strong> Official Representative for this
                    week:{' '}
                    <strong>{session.representativeName || 'Family Parent / Any Member'}</strong>.
                  </li>
                </ol>
                <hr className="mq-divider" />
                <p className="mq-card-sub">
                  Current Stage Focus ({INVESTIGATION_STAGE_LABELS[session.currentStage]}):{' '}
                  {session.briefingSnapshot.stageNotes[session.currentStage - 1]}
                </p>
                <p className="mq-card-sub">
                  Family Mystery Quest is designed for fellowship and curiosity—it does not modify
                  department competition points.
                </p>
              </aside>
            </div>
          )}

          {/* ================= SCREEN 3: PERSONAL CLUE ASSIGNMENT ================= */}
          {activeTab === 'clue' && session && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {myClues.length === 0 ? (
                <div className="mq-card mq-card-gold">
                  <h3 className="mq-card-title">
                    <Users size={18} aria-hidden="true" />
                    <span>Supporting Investigator Role</span>
                  </h3>
                  <p className="mq-prose">
                    You do not have a private clue card locked to your account right now—either
                    because you joined after the mystery began or because your family has more
                    participants than primary clue cards. You still play a vital role!
                  </p>
                  <div className="mq-why-box">
                    <strong>How to contribute right now:</strong> Listen to each teammate’s clue on
                    the Evidence Board, test alternative theories, track contradictions, and ask
                    your leader to assign you the fallback cross-check clue if needed.
                  </div>
                  <div>
                    <button
                      type="button"
                      className="mq-btn mq-btn-navy"
                      onClick={() => setActiveTab('board')}
                    >
                      <span>Join Family Evidence Board</span>
                    </button>
                  </div>
                </div>
              ) : (
                myClues.map((clue) => {
                  const roleMeta = SUPPORT_ROLE_META[clue.assignedRole]
                  const draftNote = clueNotes[clue.id] ?? clue.sharedNote ?? ''
                  return (
                    <article key={clue.id} className="mq-card mq-card-gold" data-testid="mq-personal-clue-card">
                      <div className="mq-list-item-header">
                        <h3 className="mq-card-title">
                          <KeyRound size={18} aria-hidden="true" />
                          <span>{clue.title}</span>
                        </h3>
                        <span className="mq-item-meta">
                          {clue.evidenceType.toUpperCase()} · Stage {clue.stage}
                          {clue.isFallbackClue ? ' · Late-Entry Cross-Check Clue' : ' · Private Clue'}
                        </span>
                      </div>

                      <p className="mq-card-sub">
                        <strong>Your Role ({roleMeta.label}):</strong> {roleMeta.responsibility}
                      </p>

                      <div className="mq-clue-content">{clue.content}</div>

                      <div className="mq-why-box">
                        <strong>Why your clue matters to {familyName}:</strong> {clue.whyItMatters}
                      </div>

                      <div className="mq-banner mq-banner-info">
                        {clue.isSharedWithFamily
                          ? 'Shared with your family’s Evidence Board. Keep listening to see how other clues connect to yours!'
                          : 'Only you can see this clue until you share it with your family board. Read it aloud in your circle first, then share it when ready.'}
                      </div>

                      {session.status === 'active' && onShareClue && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                          <label className="mq-label" htmlFor={`clue-note-${clue.id}`}>
                            Your quick takeaway for the family (optional)
                          </label>
                          <input
                            id={`clue-note-${clue.id}`}
                            type="text"
                            className="mq-input"
                            placeholder="e.g., This rules out Tuesday evening..."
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
                                  'Clue shared to your family’s Evidence Board!',
                                )
                              }
                            >
                              <Share2 size={16} aria-hidden="true" />
                              <span>
                                {clue.isSharedWithFamily
                                  ? 'Update Shared Note'
                                  : 'Share Clue with Family Board'}
                              </span>
                            </button>
                            {clue.isSharedWithFamily && !clue.discussed && (
                              <button
                                type="button"
                                className="mq-btn mq-btn-sage"
                                disabled={busy}
                                onClick={() =>
                                  void runAction(
                                    () => onShareClue(clue.id, draftNote.trim(), true),
                                    'Marked as discussed with family.',
                                  )
                                }
                              >
                                <CheckCircle2 size={16} aria-hidden="true" />
                                <span>Mark Discussed</span>
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </article>
                  )
                })
              )}
            </div>
          )}

          {/* ================= SCREEN 4 & 5: EVIDENCE BOARD, STAGES & HINTS ================= */}
          {activeTab === 'board' && session && (
            <div className="mq-grid-2">
              {/* Left Column: Shared Clues + Investigation Leads */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <section className="mq-card">
                  <div className="mq-list-item-header">
                    <h3 className="mq-card-title">
                      <FileSearch size={18} aria-hidden="true" />
                      <span>Shared Family Clues</span>
                    </h3>
                    <span className="mq-item-meta">
                      {sharedClues.length} of {session.totalCluesCount} clues on board
                    </span>
                  </div>

                  {sharedClues.length === 0 ? (
                    <p className="mq-card-sub">
                      No clues have been posted to the board yet. Open <strong>My Clue</strong> to
                      share your evidence once your family starts talking.
                    </p>
                  ) : (
                    <ul className="mq-list">
                      {sharedClues.map((c) => (
                        <li key={c.id} className="mq-list-item">
                          <div className="mq-list-item-header">
                            <span className="mq-item-title">{c.title}</span>
                            <span className="mq-item-meta">
                              Shared by {c.assignedMemberName} ·{' '}
                              {c.discussed ? 'Discussed' : 'On board'}
                            </span>
                          </div>
                          <p className="mq-prose">{c.content}</p>
                          {c.sharedNote && (
                            <p className="mq-card-sub">
                              <strong>Note:</strong> {c.sharedNote}
                            </p>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                <section className="mq-card">
                  <h3 className="mq-card-title">
                    <Eye size={18} aria-hidden="true" />
                    <span>Investigation Leads (Stage 1–{session.currentStage})</span>
                  </h3>
                  <ul className="mq-list">
                    {visibleLeads.map((lead) => (
                      <li key={lead.id} className="mq-list-item">
                        <div className="mq-list-item-header">
                          <span className="mq-item-title">{lead.name}</span>
                          <span className="mq-item-meta">
                            {lead.kind.toUpperCase()} · Unlocked Stage {lead.stage}
                          </span>
                        </div>
                        <p className="mq-card-sub">{lead.summary}</p>
                      </li>
                    ))}
                  </ul>
                </section>
              </div>

              {/* Right Column: Stage Progression, Hints & Team Notes */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                {/* Progressive Stages & Hints */}
                <section className="mq-card mq-card-navy">
                  <h3 className="mq-card-title">
                    <Lightbulb size={18} aria-hidden="true" />
                    <span>Investigation Stages & Hints</span>
                  </h3>
                  <ul className="mq-list">
                    {session.briefingSnapshot.stageNotes
                      .slice(0, session.currentStage)
                      .map((note, idx) => (
                        <li key={idx} className="mq-list-item">
                          <span className="mq-item-title">
                            Stage {idx + 1}: {INVESTIGATION_STAGE_LABELS[(idx + 1) as InvestigationStage]}
                          </span>
                          <p className="mq-card-sub">{note}</p>
                        </li>
                      ))}
                  </ul>

                  {session.status === 'active' && session.currentStage < 4 && canFacilitate && onAdvanceStage && (
                    <button
                      type="button"
                      className="mq-btn mq-btn-navy"
                      disabled={busy}
                      data-testid="mq-advance-stage-btn"
                      onClick={() =>
                        void runAction(
                          () => onAdvanceStage((session.currentStage + 1) as InvestigationStage),
                          `Advanced to Stage ${session.currentStage + 1}: ${
                            INVESTIGATION_STAGE_LABELS[(session.currentStage + 1) as InvestigationStage]
                          }.`,
                        )
                      }
                    >
                      <span>
                        Unlock Stage {session.currentStage + 1}:{' '}
                        {INVESTIGATION_STAGE_LABELS[(session.currentStage + 1) as InvestigationStage]}
                      </span>
                    </button>
                  )}

                  <hr className="mq-divider" />

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div className="mq-list-item-header">
                      <span className="mq-item-title">
                        <HelpCircle size={15} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 6 }} />
                        Optional Hints ({session.unlockedHintLevel}/3 unlocked)
                      </span>
                    </div>
                    <p className="mq-card-sub">
                      Hints are completely optional and never deduct department points—your session
                      summary simply records how many hints your family used.
                    </p>

                    {session.briefingSnapshot.hints.map((hint) => {
                      const unlocked = session.unlockedHintLevel >= hint.level
                      const isNext = session.unlockedHintLevel + 1 === hint.level
                      return (
                        <div key={hint.level} className="mq-list-item">
                          <div className="mq-list-item-header">
                            <span className="mq-item-title">
                              Hint {hint.level}: {hint.label}
                            </span>
                            <span className="mq-item-meta">
                              {unlocked ? 'Unlocked' : 'Locked'}
                            </span>
                          </div>
                          {unlocked ? (
                            <p className="mq-prose">{hint.text}</p>
                          ) : (
                            <>
                              <p className="mq-card-sub">{hint.disclosureNote}</p>
                              {isNext && session.status === 'active' && canFacilitate && onUnlockHint && (
                                <button
                                  type="button"
                                  className="mq-btn mq-btn-outline mq-btn-sm"
                                  disabled={busy}
                                  data-testid={`mq-unlock-hint-${hint.level}`}
                                  onClick={() =>
                                    void runAction(
                                      () => onUnlockHint(hint.level),
                                      `Hint ${hint.level} (${hint.label}) unlocked for your family.`,
                                    )
                                  }
                                >
                                  <Lightbulb size={15} aria-hidden="true" />
                                  <span>Unlock Hint {hint.level}</span>
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </section>

                {/* Team Investigation Notes & Contradictions */}
                <section className="mq-card">
                  <h3 className="mq-card-title">
                    <MessageSquarePlus size={18} aria-hidden="true" />
                    <span>Family Investigation Notes ({boardContributions.length})</span>
                  </h3>

                  {session.status === 'active' && onAddContribution && (
                    <form
                      style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
                      onSubmit={(e) => {
                        e.preventDefault()
                        if (!noteText.trim()) return
                        void runAction(async () => {
                          await onAddContribution({
                            kind: noteKind,
                            targetRef: noteTarget || null,
                            text: noteText.trim(),
                            isVoluntary: false,
                          })
                          setNoteText('')
                        }, 'Added note to the family investigation board.')
                      }}
                    >
                      <div className="mq-form-row">
                        <div>
                          <label className="mq-label" htmlFor="mq-note-kind">
                            Note Type
                          </label>
                          <select
                            id="mq-note-kind"
                            className="mq-select"
                            value={noteKind}
                            onChange={(e) => setNoteKind(e.target.value as MysteryContributionKind)}
                          >
                            <option value="interpretation">Interpretation</option>
                            <option value="contradiction">Spotted Contradiction</option>
                            <option value="lead-note">Lead Observation</option>
                            <option value="team-decision">Team Decision</option>
                          </select>
                        </div>
                        <div>
                          <label className="mq-label" htmlFor="mq-note-target">
                            Related Lead (Optional)
                          </label>
                          <select
                            id="mq-note-target"
                            className="mq-select"
                            value={noteTarget}
                            onChange={(e) => setNoteTarget(e.target.value)}
                          >
                            <option value="">General mystery</option>
                            {visibleLeads.map((l) => (
                              <option key={l.id} value={l.name}>
                                {l.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                      <div>
                        <label className="mq-label" htmlFor="mq-note-text">
                          Share your deduction or question
                        </label>
                        <textarea
                          id="mq-note-text"
                          className="mq-textarea"
                          placeholder="Write what your family noticed when comparing clues..."
                          value={noteText}
                          onChange={(e) => setNoteText(e.target.value)}
                          maxLength={500}
                        />
                      </div>
                      <div>
                        <button
                          type="submit"
                          className="mq-btn mq-btn-navy"
                          disabled={busy || !noteText.trim()}
                          data-testid="mq-post-note-btn"
                        >
                          <MessageSquarePlus size={16} aria-hidden="true" />
                          <span>Post to Board</span>
                        </button>
                      </div>
                    </form>
                  )}

                  {boardContributions.length > 0 && (
                    <ul className="mq-list">
                      {boardContributions.map((item) => (
                        <li key={item.id} className="mq-list-item">
                          <div className="mq-list-item-header">
                            <span className="mq-item-title">
                              {CONTRIBUTION_LABELS[item.kind]}
                              {item.targetRef ? ` · ${item.targetRef}` : ''}
                            </span>
                            <span className="mq-item-meta">{item.authorName}</span>
                          </div>
                          <p className="mq-prose">{item.text}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>
            </div>
          )}

          {/* ================= SCREEN 6: COLLECTIVE TEAM SUBMISSION ================= */}
          {activeTab === 'submit' && session && !isRevealed && (
            <section className="mq-card mq-card-gold" data-testid="mq-submit-panel">
              <h3 className="mq-card-title">
                <Send size={18} aria-hidden="true" />
                <span>Submit Collective Family Answer</span>
              </h3>
              <p className="mq-prose">{session.briefingSnapshot.answerPrompt}</p>

              <div className="mq-banner mq-banner-info">
                <strong>One Official Submission Rule:</strong> Each family submits{' '}
                <strong>one</strong> collective answer for the week. Official Representative:{' '}
                <strong>{session.representativeName || 'Family Parent / Any Member'}</strong>.
                {!canSubmitOfficial && (
                  <>
                    {' '}
                    You are signed in as {viewerName}—discuss your answer with your family so the
                    representative or family parent can submit once everyone agrees.
                  </>
                )}
              </div>

              {/* Mode 1: Multiple Choice */}
              {session.briefingSnapshot.answerMode === 'multiple-choice' && (
                <div className="mq-option-list" role="radiogroup" aria-label="Answer options">
                  {session.briefingSnapshot.answerOptions.map((opt) => {
                    const selected = selectedMcOption === opt
                    return (
                      <button
                        key={opt}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        className={`mq-option-btn ${selected ? 'mq-option-btn-selected' : ''}`}
                        onClick={() => setSelectedMcOption(opt)}
                      >
                        <span aria-hidden="true">{selected ? '●' : '○'}</span>
                        <span>{opt}</span>
                      </button>
                    )
                  })}
                </div>
              )}

              {/* Mode 2: Structured Selection */}
              {session.briefingSnapshot.answerMode === 'structured-selection' && (
                <div className="mq-form-row">
                  {session.briefingSnapshot.structuredFields.map((field) => (
                    <div key={field.key}>
                      <label className="mq-label" htmlFor={`mq-struct-${field.key}`}>
                        {field.label}
                      </label>
                      <select
                        id={`mq-struct-${field.key}`}
                        className="mq-select"
                        value={structuredValues[field.key] ?? ''}
                        onChange={(e) =>
                          setStructuredValues((prev) => ({
                            ...prev,
                            [field.key]: e.target.value,
                          }))
                        }
                      >
                        <option value="">Choose {field.label}...</option>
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

              {/* Mode 3: Ordering */}
              {session.briefingSnapshot.answerMode === 'ordering' && (
                <div className="mq-option-list" aria-label="Sequence ordering controls">
                  {effectiveOrderedItems.map((item, index) => (
                    <div key={item} className="mq-order-row">
                      <span>
                        <strong>{index + 1}.</strong> {item}
                      </span>
                      <div className="mq-order-controls">
                        <button
                          type="button"
                          className="mq-btn mq-btn-outline mq-btn-sm"
                          aria-label={`Move ${item} up`}
                          disabled={index === 0}
                          onClick={() => moveOrderItem(index, -1)}
                        >
                          <ArrowUp size={16} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="mq-btn mq-btn-outline mq-btn-sm"
                          aria-label={`Move ${item} down`}
                          disabled={index === effectiveOrderedItems.length - 1}
                          onClick={() => moveOrderItem(index, 1)}
                        >
                          <ArrowDown size={16} aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Mode 4: Short Text */}
              {session.briefingSnapshot.answerMode === 'short-text' && (
                <div>
                  <label className="mq-label" htmlFor="mq-short-text-answer">
                    Family Answer
                  </label>
                  <input
                    id="mq-short-text-answer"
                    type="text"
                    className="mq-input"
                    placeholder="Type your family’s agreed answer..."
                    value={shortTextAnswer}
                    onChange={(e) => setShortTextAnswer(e.target.value)}
                  />
                </div>
              )}

              <div>
                <label className="mq-label" htmlFor="mq-reasoning-note">
                  How did your family combine the clues? (Optional reasoning summary)
                </label>
                <textarea
                  id="mq-reasoning-note"
                  className="mq-textarea"
                  placeholder={session.briefingSnapshot.explanationPlaceholder}
                  value={reasoningNote}
                  onChange={(e) => setReasoningNote(e.target.value)}
                  maxLength={600}
                />
              </div>

              {confirmSubmitOpen && composedAnswer ? (
                <div className="mq-banner mq-banner-gold" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div>
                    <strong>Confirm Final Family Submission:</strong> “{composedAnswer.display}”
                    <br />
                    Once submitted, this week’s answer is locked and the official solution will be
                    revealed for your family.
                  </div>
                  <div className="mq-actions-wrap">
                    <button
                      type="button"
                      className="mq-btn mq-btn-gold"
                      disabled={busy || !onSubmitOfficialAnswer}
                      data-testid="mq-confirm-submit-btn"
                      onClick={() => {
                        if (!onSubmitOfficialAnswer || !composedAnswer) return
                        void runAction(async () => {
                          await onSubmitOfficialAnswer({
                            rawAnswer: composedAnswer.raw,
                            displayAnswer: composedAnswer.display,
                            reasoningNote: reasoningNote.trim(),
                          })
                          setConfirmSubmitOpen(false)
                          setActiveTab('reveal')
                        }, 'Official family answer submitted! Solution revealed below.')
                      }}
                    >
                      <CheckCircle2 size={16} aria-hidden="true" />
                      <span>Lock & Reveal Solution</span>
                    </button>
                    <button
                      type="button"
                      className="mq-btn mq-btn-outline"
                      disabled={busy}
                      onClick={() => setConfirmSubmitOpen(false)}
                    >
                      <span>Cancel & Keep Discussing</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="mq-actions-wrap">
                  <button
                    type="button"
                    className="mq-btn mq-btn-navy"
                    disabled={busy || !canSubmitOfficial || !composedAnswer}
                    data-testid="mq-prepare-submit-btn"
                    onClick={() => setConfirmSubmitOpen(true)}
                  >
                    <Send size={16} aria-hidden="true" />
                    <span>Review & Submit Official Answer</span>
                  </button>
                </div>
              )}
            </section>
          )}

          {/* ================= SCREEN 7 & 8: SOLUTION REVEAL & VOLUNTARY REFLECTION ================= */}
          {activeTab === 'reveal' && session && isRevealed && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }} data-testid="mq-solution-reveal">
              <section
                className={`mq-banner ${
                  session.isCorrect ? 'mq-banner-success' : 'mq-banner-gold'
                }`}
              >
                <strong>
                  {session.isCorrect
                    ? 'Mystery Solved Together!'
                    : 'Mystery Solution Revealed — Great Cooperative Investigation!'}
                </strong>
                <div>
                  Team Submitted Answer:{' '}
                  <strong>{session.submittedAnswerDisplay || submission?.answerDisplay || 'Authorized leader reveal'}</strong>
                  {solution && (
                    <>
                      {' '}
                      · Official Solution: <strong>{solution.solution.correctAnswerDisplay}</strong>
                    </>
                  )}
                </div>
                <div className="mq-item-meta" style={{ marginTop: 4 }}>
                  Hints used: {session.unlockedHintLevel}/3 · Content version v{session.contentVersion} ·
                  No competition points modified
                </div>
              </section>

              {solution ? (
                <div className="mq-grid-2">
                  <article className="mq-card">
                    <h3 className="mq-card-title">
                      <Sparkles size={18} aria-hidden="true" />
                      <span>Full Reasoning & Solution</span>
                    </h3>
                    <p className="mq-prose">{solution.solution.fullReasoning}</p>

                    <h4 className="mq-card-title" style={{ fontSize: '0.96rem', marginTop: 6 }}>
                      How Individual Clues Connected
                    </h4>
                    <ul className="mq-list">
                      {solution.solution.clueConnections.map((conn) => (
                        <li key={conn.clueId} className="mq-list-item">
                          <span className="mq-item-title">{conn.clueTitle}</span>
                          <p className="mq-card-sub">{conn.howItConnects}</p>
                        </li>
                      ))}
                    </ul>

                    {solution.solution.scriptureReferences.length > 0 && (
                      <>
                        <h4 className="mq-card-title" style={{ fontSize: '0.96rem', marginTop: 6 }}>
                          Scripture References
                        </h4>
                        <ul className="mq-list">
                          {solution.solution.scriptureReferences.map((ref) => (
                            <li key={ref.reference} className="mq-list-item">
                              <span className="mq-item-title">{ref.reference}</span>
                              <p className="mq-card-sub">{ref.relevance}</p>
                            </li>
                          ))}
                        </ul>
                      </>
                    )}
                  </article>

                  <aside className="mq-card mq-card-navy">
                    <h3 className="mq-card-title">
                      <BookOpen size={18} aria-hidden="true" />
                      <span>Key Takeaways & Family Discussion</span>
                    </h3>
                    <ul className="mq-prose" style={{ paddingLeft: 20, margin: 0, display: 'grid', gap: 6 }}>
                      {solution.solution.keyLessons.map((lesson, idx) => (
                        <li key={idx}>{lesson}</li>
                      ))}
                    </ul>

                    <hr className="mq-divider" />

                    <h4 className="mq-card-title" style={{ fontSize: '0.95rem' }}>
                      Optional Discussion Prompts
                    </h4>
                    <ul className="mq-prose" style={{ paddingLeft: 20, margin: 0, display: 'grid', gap: 6 }}>
                      {solution.solution.discussionPrompts.map((prompt, idx) => (
                        <li key={idx}>{prompt}</li>
                      ))}
                    </ul>

                    <hr className="mq-divider" />

                    {/* Voluntary Personal Reflection */}
                    <div>
                      <h4 className="mq-card-title" style={{ fontSize: '0.95rem' }}>
                        Voluntary Family Reflection (Optional)
                      </h4>
                      <p className="mq-card-sub" style={{ marginBottom: 8 }}>
                        Personal reflections are always voluntary—share a thought only if you wish.
                      </p>
                      {onAddContribution && (
                        <form
                          style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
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
                            }, 'Voluntary reflection saved.')
                          }}
                        >
                          <textarea
                            className="mq-textarea"
                            placeholder="Optional takeaway or gratitude from today’s mystery..."
                            value={reflectionText}
                            onChange={(e) => setReflectionText(e.target.value)}
                            maxLength={500}
                          />
                          <div>
                            <button
                              type="submit"
                              className="mq-btn mq-btn-outline mq-btn-sm"
                              disabled={busy || !reflectionText.trim()}
                            >
                              <span>Save Optional Reflection</span>
                            </button>
                          </div>
                        </form>
                      )}
                      {reflectionContributions.length > 0 && (
                        <ul className="mq-list" style={{ marginTop: 10 }}>
                          {reflectionContributions.map((r) => (
                            <li key={r.id} className="mq-list-item">
                              <span className="mq-item-title">{r.authorName}</span>
                              <p className="mq-prose">{r.text}</p>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    {session.status !== 'completed' && canFacilitate && onCompleteSession && (
                      <>
                        <hr className="mq-divider" />
                        <button
                          type="button"
                          className="mq-btn mq-btn-sage"
                          disabled={busy}
                          data-testid="mq-complete-session-btn"
                          onClick={() =>
                            void runAction(
                              () => onCompleteSession(),
                              'Weekly mystery archived to your family history!',
                            )
                          }
                        >
                          <CheckCircle2 size={16} aria-hidden="true" />
                          <span>Complete & Save to Family History</span>
                        </button>
                      </>
                    )}
                    {session.status === 'completed' && (
                      <div className="mq-banner mq-banner-success">
                        This weekly mystery is completed and preserved in your family’s history.
                      </div>
                    )}
                  </aside>
                </div>
              ) : (
                <div className="mq-card">
                  <p className="mq-prose">
                    <Lock size={15} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 6 }} />
                    Loading official solution details...
                  </p>
                </div>
              )}
            </div>
          )}

          {/* ================= SCREEN 9: PAST MYSTERIES & HISTORY ================= */}
          {activeTab === 'history' && (
            <section className="mq-card" data-testid="mq-history-panel">
              <h3 className="mq-card-title">
                <History size={18} aria-hidden="true" />
                <span>Previous Mysteries & Family History ({history.length})</span>
              </h3>
              <p className="mq-card-sub">
                Completed mysteries are permanently archived with their exact content version so
                your family never repeats the same mystery in a season.
              </p>

              {history.length === 0 ? (
                <div className="mq-banner mq-banner-info">
                  Your family hasn’t archived a completed mystery yet. Once you finish your first
                  weekly mystery, its summary will stay here for review anytime.
                </div>
              ) : (
                <ul className="mq-list">
                  {history.map((item) => (
                    <li key={item.id} className="mq-list-item">
                      <div className="mq-list-item-header">
                        <span className="mq-item-title">
                          Season {item.seasonNumber} · Week {item.weekNumber}: {item.mysteryTitle}
                        </span>
                        <span className="mq-item-meta">
                          {item.isCorrect ? 'Solved' : 'Completed'} · v{item.contentVersion} ·{' '}
                          {item.meetingDate}
                        </span>
                      </div>
                      <p className="mq-card-sub">
                        {MYSTERY_CATEGORY_LABELS[item.category]} · {item.participantCount}{' '}
                        participants · {item.cluesSharedCount} clues shared · {item.hintsUsed}/3
                        hints
                      </p>
                      <p className="mq-prose">
                        <strong>Solution:</strong> {item.correctAnswerDisplay}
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
