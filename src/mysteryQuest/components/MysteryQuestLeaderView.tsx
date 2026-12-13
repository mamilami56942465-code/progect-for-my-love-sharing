import { useMemo, useState } from 'react'
import {
  Archive,
  BookOpen,
  CalendarPlus,
  CheckCircle2,
  Compass,
  Database,
  Eye,
  Layers,
  Lightbulb,
  Pause,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  UserPlus,
  Users,
} from 'lucide-react'
import type { FamilyDoc, MemberDoc } from '../../firebase/types'
import {
  buildFrozenBriefingSnapshot,
  canAssignMysteryToFamily,
  distributeCluesAndRoles,
  getUsedMysteryIdsForFamilySeason,
  selectNextUnusedMysteryForFamily,
  validateMysteryDefinition,
} from '../engine'
import {
  INVESTIGATION_STAGE_LABELS,
  MYSTERY_CATEGORY_LABELS,
  MYSTERY_DIFFICULTY_LABELS,
  SUPPORT_ROLE_META,
  type InvestigationStage,
  type MysteryAnswerMode,
  type MysteryCategory,
  type MysteryClueAssignmentDoc,
  type MysteryContentStatus,
  type MysteryDefinition,
  type MysteryDifficulty,
  type MysteryHistoryDoc,
  type MysterySeasonDoc,
  type MysterySessionDoc,
  type MysterySolutionDoc,
} from '../types'
import { MysteryQuestMemberHub } from './MysteryQuestMemberHub'

export type MysteryQuestLeaderViewProps = {
  families: FamilyDoc[]
  members: MemberDoc[]
  seasons: MysterySeasonDoc[]
  library: MysteryDefinition[]
  sessions: MysterySessionDoc[]
  cluesBySessionId: Record<string, MysteryClueAssignmentDoc[]>
  history: MysteryHistoryDoc[]
  onSeedSeason1Catalog: () => Promise<void>
  onCreateSeason: (payload: {
    seasonNumber: number
    name: string
    description: string
    totalWeeks: number
    startDate: string
  }) => Promise<void>
  onSaveMystery: (mystery: MysteryDefinition) => Promise<void>
  onUpdateMysteryStatus: (mysteryId: string, status: MysteryContentStatus) => Promise<void>
  onScheduleSession: (payload: {
    season: MysterySeasonDoc
    family: FamilyDoc
    mystery: MysteryDefinition
    weekNumber: number
    meetingDate: string
    startImmediately: boolean
    participants: Array<{ memberId: string; fullName: string }>
  }) => Promise<void>
  onUpdateSessionStatus: (
    sessionId: string,
    status: MysterySessionDoc['status'],
  ) => Promise<void>
  onAdvanceSessionStage: (sessionId: string, nextStage: InvestigationStage) => Promise<void>
  onUnlockSessionHint: (sessionId: string, nextLevel: 1 | 2 | 3) => Promise<void>
  onReleaseOrReassignClue: (payload: {
    sessionId: string
    clueId: string
    targetMember: { memberId: string; fullName: string } | null
    releaseToFamilyBoard: boolean
  }) => Promise<void>
  onAddLateMember: (payload: {
    session: MysterySessionDoc
    member: { memberId: string; fullName: string }
  }) => Promise<void>
  onAuthorizeReveal: (sessionId: string) => Promise<void>
  onCompleteSession: (sessionId: string) => Promise<void>
}

type LeaderSubTab = 'sessions' | 'schedule' | 'library' | 'seasons'

const ALL_CATEGORIES = Object.keys(MYSTERY_CATEGORY_LABELS) as MysteryCategory[]

export function MysteryQuestLeaderView({
  families,
  members,
  seasons,
  library,
  sessions,
  cluesBySessionId,
  history,
  onSeedSeason1Catalog,
  onCreateSeason,
  onSaveMystery,
  onUpdateMysteryStatus,
  onScheduleSession,
  onUpdateSessionStatus,
  onAdvanceSessionStage,
  onUnlockSessionHint,
  onReleaseOrReassignClue,
  onAddLateMember,
  onAuthorizeReveal,
  onCompleteSession,
}: MysteryQuestLeaderViewProps) {
  const [subTab, setSubTab] = useState<LeaderSubTab>('sessions')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(null)

  // Schedule form state
  const defaultSeasonId = seasons.find((s) => s.status === 'active')?.id ?? seasons[0]?.id ?? 'season-1'
  const [scheduleSeasonId, setScheduleSeasonId] = useState(defaultSeasonId)
  const [scheduleFamilyId, setScheduleFamilyId] = useState(families[0]?.id ?? '')
  const [scheduleWeek, setScheduleWeek] = useState(1)
  const [scheduleDate, setScheduleDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [scheduleMysteryId, setScheduleMysteryId] = useState('')
  const [startImmediately, setStartImmediately] = useState(true)

  // Library filters & preview/editor
  const [searchQuery, setSearchQuery] = useState('')
  const [categoryFilter, setCategoryFilter] = useState<string>('all')
  const [statusFilter, setStatusFilter] = useState<string>('all')
  const [previewMystery, setPreviewMystery] = useState<MysteryDefinition | null>(null)
  const [previewStage, setPreviewStage] = useState<InvestigationStage>(1)
  const [previewHintLevel, setPreviewHintLevel] = useState<0 | 1 | 2 | 3>(0)
  const [previewRevealed, setPreviewRevealed] = useState(false)
  const [previewShared, setPreviewShared] = useState(false)

  // Draft editor state
  const [draftOpen, setDraftOpen] = useState(false)
  const [draftTitle, setDraftTitle] = useState('')
  const [draftSubtitle, setDraftSubtitle] = useState('')
  const [draftSeasonNumber, setDraftSeasonNumber] = useState(2)
  const [draftWeekSuggestion, setDraftWeekSuggestion] = useState(1)
  const [draftCategory, setDraftCategory] = useState<MysteryCategory>('logic-deduction')
  const [draftDifficulty, setDraftDifficulty] = useState<MysteryDifficulty>('moderate')
  const [draftSetting, setDraftSetting] = useState('')
  const [draftBriefing, setDraftBriefing] = useState('')
  const [draftQuestion, setDraftQuestion] = useState('')
  const [draftAnswerMode, setDraftAnswerMode] = useState<MysteryAnswerMode>('multiple-choice')
  const [draftOptionsRaw, setDraftOptionsRaw] = useState('Option A\nOption B\nOption C\nOption D')
  const [draftCorrectAnswer, setDraftCorrectAnswer] = useState('Option A')
  const [draftClue1, setDraftClue1] = useState('')
  const [draftClue2, setDraftClue2] = useState('')
  const [draftClue3, setDraftClue3] = useState('')
  const [draftReasoning, setDraftReasoning] = useState('')
  const [draftPrompt, setDraftPrompt] = useState('')

  // New Season form state
  const [newSeasonNumber, setNewSeasonNumber] = useState(
    Math.max(2, ...seasons.map((s) => s.seasonNumber + 1)),
  )
  const [newSeasonName, setNewSeasonName] = useState('')
  const [newSeasonDesc, setNewSeasonDesc] = useState('')
  const [newSeasonWeeks, setNewSeasonWeeks] = useState(52)
  const [newSeasonStart, setNewSeasonStart] = useState('2027-01-03')

  // Session confirmation action & late-member selector
  const [confirmAction, setConfirmAction] = useState<{
    sessionId: string
    label: string
    run: () => Promise<void>
  } | null>(null)
  const [lateMemberBySession, setLateMemberBySession] = useState<Record<string, string>>({})

  const activeSeason = useMemo(
    () =>
      seasons.find((s) => s.id === scheduleSeasonId) ??
      seasons[0] ?? {
        id: 'season-1',
        seasonNumber: 1,
        name: 'Season 1',
        description: '',
        status: 'active' as const,
        totalWeeks: 52,
        startDate: '2026-01-04',
        createdAt: '',
        createdBy: 'system',
      },
    [scheduleSeasonId, seasons],
  )

  const selectedFamily = useMemo(
    () => families.find((f) => f.id === scheduleFamilyId) ?? families[0] ?? null,
    [families, scheduleFamilyId],
  )

  const activeMembersByFamily = useMemo(() => {
    const map: Record<string, MemberDoc[]> = {}
    for (const m of members) {
      if (m.status !== 'active' || !m.familyId) continue
      const key = m.familyId
      if (!map[key]) map[key] = []
      map[key].push(m)
    }
    return map
  }, [members])

  const selectedFamilyMembers = useMemo(
    () => (selectedFamily ? activeMembersByFamily[selectedFamily.id] ?? [] : []),
    [activeMembersByFamily, selectedFamily],
  )

  const selectedMystery = useMemo(() => {
    if (scheduleMysteryId) {
      const found = library.find((m) => m.id === scheduleMysteryId)
      if (found) return found
    }
    if (!selectedFamily) return library[0] ?? null
    return (
      selectNextUnusedMysteryForFamily({
        familyId: selectedFamily.id,
        seasonId: activeSeason.id,
        seasonNumber: activeSeason.seasonNumber,
        catalog: library,
        sessions,
        history,
      }) ?? library[0] ?? null
    )
  }, [activeSeason, history, library, scheduleMysteryId, selectedFamily, sessions])

  const scheduleAllocationCheck = useMemo(() => {
    if (!selectedFamily || !selectedMystery) {
      return { allowed: false, reason: 'Select a family and mystery first.' }
    }
    return canAssignMysteryToFamily({
      mysteryId: selectedMystery.id,
      familyId: selectedFamily.id,
      seasonId: activeSeason.id,
      sessions,
      history,
      weekNumber: scheduleWeek,
    })
  }, [activeSeason.id, history, scheduleWeek, selectedFamily, selectedMystery, sessions])

  const distributionPreview = useMemo(() => {
    if (!selectedMystery) return null
    return distributeCluesAndRoles({
      clues: selectedMystery.clues,
      participants: selectedFamilyMembers.map((m) => ({
        memberId: m.id,
        fullName: m.fullName,
      })),
      weekNumber: scheduleWeek,
    })
  }, [scheduleWeek, selectedFamilyMembers, selectedMystery])

  const filteredLibrary = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return library
      .filter((m) => {
        if (categoryFilter !== 'all' && m.category !== categoryFilter) return false
        if (statusFilter !== 'all' && m.status !== statusFilter) return false
        if (q) {
          return (
            m.title.toLowerCase().includes(q) ||
            m.id.toLowerCase().includes(q) ||
            m.subtitle.toLowerCase().includes(q)
          )
        }
        return true
      })
      .sort((a, b) => a.seasonNumber - b.seasonNumber || a.weekSuggestion - b.weekSuggestion)
  }, [categoryFilter, library, searchQuery, statusFilter])

  const runLeaderAction = async (fn: () => Promise<void>, successMessage: string) => {
    setBusy(true)
    setNotice(null)
    try {
      await fn()
      setNotice({ kind: 'success', text: successMessage })
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Action failed. Please check permissions and inputs.',
      })
    } finally {
      setBusy(false)
    }
  }

  // Build synthetic preview session when leader clicks "Preview as Member"
  const previewBundle = useMemo(() => {
    if (!previewMystery) return null
    const nowIso = previewMystery.updatedAt || '2026-04-19T18:00:00.000Z'
    const briefingSnapshot = buildFrozenBriefingSnapshot(previewMystery)
    const session: MysterySessionDoc = {
      id: `preview-${previewMystery.id}`,
      seasonId: `season-${previewMystery.seasonNumber}`,
      seasonNumber: previewMystery.seasonNumber,
      weekNumber: previewMystery.weekSuggestion,
      mysteryId: previewMystery.id,
      contentVersion: previewMystery.version,
      familyId: 'preview-family',
      familyName: 'Preview Family Circle',
      meetingDate: nowIso.slice(0, 10),
      status: previewRevealed ? 'revealed' : 'active',
      currentStage: previewStage,
      unlockedHintLevel: previewHintLevel,
      representativeMemberId: 'preview-member-1',
      representativeName: 'Leader Preview',
      participantMemberIds: ['preview-member-1'],
      totalCluesCount: previewMystery.clues.length,
      sharedCluesCount: previewShared ? previewMystery.clues.length : 1,
      answerSalt: 'preview',
      acceptedAnswerHashes: [],
      briefingSnapshot,
      submittedAt: previewRevealed ? nowIso : null,
      submittedByUid: previewRevealed ? 'preview' : null,
      submittedByName: previewRevealed ? 'Leader Preview' : null,
      submittedAnswerDisplay: previewRevealed ? previewMystery.solution.correctAnswerDisplay : null,
      submittedExplanation: null,
      isCorrect: previewRevealed ? true : null,
      revealedAt: previewRevealed ? nowIso : null,
      completedAt: null,
      createdAt: nowIso,
      createdBy: 'preview',
      updatedAt: nowIso,
    }
    const clues: MysteryClueAssignmentDoc[] = previewMystery.clues.map((c, idx) => ({
      id: `preview-clue-${idx + 1}`,
      sessionId: session.id,
      familyId: session.familyId,
      clueId: c.id,
      title: c.title,
      evidenceType: c.evidenceType,
      stage: c.stage,
      whyItMatters: c.whyItMatters,
      content: c.content,
      assignedMemberId: idx === 0 ? 'preview-member-1' : `preview-member-${idx + 1}`,
      assignedMemberName: idx === 0 ? 'You (Preview Member)' : `Teammate ${idx + 1}`,
      assignedRole: idx === 0 ? 'lead-clue-holder' : 'evidence-investigator',
      isFallbackClue: false,
      isSharedWithFamily: previewShared || idx > 0,
      discussed: idx > 0,
      sharedNote: idx > 0 ? 'Sample shared family observation.' : '',
      updatedAt: nowIso,
    }))
    const solution: MysterySolutionDoc = {
      sessionId: session.id,
      familyId: session.familyId,
      mysteryId: previewMystery.id,
      contentVersion: previewMystery.version,
      solution: previewMystery.solution,
      createdAt: nowIso,
    }
    return { session, clues, solution }
  }, [previewHintLevel, previewMystery, previewRevealed, previewShared, previewStage])

  if (previewMystery && previewBundle) {
    return (
      <div className="mq-root" data-testid="mq-leader-member-preview">
        <div className="mq-banner mq-banner-gold" style={{ marginBottom: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <span>
            <strong>Leader Preview Mode:</strong> Inspecting “{previewMystery.title}” exactly as
            family members experience it.
          </span>
          <button
            type="button"
            className="mq-btn mq-btn-navy mq-btn-sm"
            onClick={() => {
              setPreviewMystery(null)
              setPreviewStage(1)
              setPreviewHintLevel(0)
              setPreviewRevealed(false)
              setPreviewShared(false)
            }}
          >
            <span>Exit Preview</span>
          </button>
        </div>

        <MysteryQuestMemberHub
          familyName="Preview Family Circle"
          viewerMemberId="preview-member-1"
          viewerName="Leader Preview"
          viewerIsFamilyParent
          viewerIsLeader
          isPreviewMode
          session={previewBundle.session}
          clues={previewBundle.clues}
          contributions={[]}
          submission={null}
          solution={previewRevealed ? previewBundle.solution : null}
          history={[]}
          onShareClue={async () => {
            setPreviewShared(true)
          }}
          onAdvanceStage={async (next) => {
            setPreviewStage(next)
          }}
          onUnlockHint={async (level) => {
            setPreviewHintLevel(level)
          }}
          onSubmitOfficialAnswer={async () => {
            setPreviewRevealed(true)
          }}
        />
      </div>
    )
  }

  return (
    <div className="mq-root" data-testid="mystery-quest-leader-view">
      <div className="mq-hub">
        <header className="mq-hero">
          <div className="mq-hero-top">
            <div className="mq-hero-kicker">
              <Compass size={16} aria-hidden="true" />
              <span>Leader Console · Family Mystery Quest</span>
            </div>
            {library.length < 52 && (
              <button
                type="button"
                className="mq-btn mq-btn-gold mq-btn-sm"
                disabled={busy}
                data-testid="mq-seed-catalog-btn"
                onClick={() =>
                  void runLeaderAction(
                    () => onSeedSeason1Catalog(),
                    'Synced the 52-week Season 1 Mystery Catalog to Firestore.',
                  )
                }
              >
                <Database size={16} aria-hidden="true" />
                <span>Sync 52-Week Season 1 Catalog</span>
              </button>
            )}
          </div>
          <h2 className="mq-hero-title">Weekly Mystery Operations & 52-Week Library</h2>
          <p className="mq-hero-subtitle">
            Assign non-repeating cooperative mysteries using existing Love Sharing families, manage
            live sessions, recover absent members’ clues, and prepare future seasons.
          </p>
        </header>

        {/* Summary Stats */}
        <div className="mq-body" style={{ paddingBottom: 0 }}>
          <div className="mq-stat-row">
            <div className="mq-stat-box">
              <div className="mq-stat-value">{seasons.length}</div>
              <div className="mq-stat-label">Configured Seasons</div>
            </div>
            <div className="mq-stat-box">
              <div className="mq-stat-value">{library.length}</div>
              <div className="mq-stat-label">Unique Mysteries</div>
            </div>
            <div className="mq-stat-box">
              <div className="mq-stat-value">
                {sessions.filter((s) => s.status === 'active' || s.status === 'scheduled').length}
              </div>
              <div className="mq-stat-label">Active / Scheduled</div>
            </div>
            <div className="mq-stat-box">
              <div className="mq-stat-value">{history.length}</div>
              <div className="mq-stat-label">Completed Sessions</div>
            </div>
          </div>
        </div>

        {/* Sub-Tabs */}
        <nav className="mq-tabs" aria-label="Leader Mystery Quest tabs" style={{ marginTop: 14 }}>
          <button
            type="button"
            className={`mq-tab ${subTab === 'sessions' ? 'mq-tab-active' : ''}`}
            onClick={() => setSubTab('sessions')}
            data-testid="mq-leader-tab-sessions"
          >
            <Play size={16} aria-hidden="true" />
            <span>Live Sessions ({sessions.length})</span>
          </button>
          <button
            type="button"
            className={`mq-tab ${subTab === 'schedule' ? 'mq-tab-active' : ''}`}
            onClick={() => setSubTab('schedule')}
            data-testid="mq-leader-tab-schedule"
          >
            <CalendarPlus size={16} aria-hidden="true" />
            <span>Schedule & Assign</span>
          </button>
          <button
            type="button"
            className={`mq-tab ${subTab === 'library' ? 'mq-tab-active' : ''}`}
            onClick={() => setSubTab('library')}
            data-testid="mq-leader-tab-library"
          >
            <BookOpen size={16} aria-hidden="true" />
            <span>Library ({library.length})</span>
          </button>
          <button
            type="button"
            className={`mq-tab ${subTab === 'seasons' ? 'mq-tab-active' : ''}`}
            onClick={() => setSubTab('seasons')}
            data-testid="mq-leader-tab-seasons"
          >
            <Layers size={16} aria-hidden="true" />
            <span>Seasons & History</span>
          </button>
        </nav>

        <div className="mq-body">
          {notice && (
            <div
              role="status"
              className={`mq-banner ${
                notice.kind === 'success' ? 'mq-banner-success' : 'mq-banner-danger'
              }`}
            >
              {notice.text}
            </div>
          )}

          {confirmAction && (
            <div className="mq-banner mq-banner-gold" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <strong>Confirm Leader Action:</strong> {confirmAction.label}
              <div className="mq-actions-wrap">
                <button
                  type="button"
                  className="mq-btn mq-btn-gold mq-btn-sm"
                  disabled={busy}
                  onClick={() => {
                    const action = confirmAction
                    setConfirmAction(null)
                    void runLeaderAction(action.run, `Completed: ${action.label}`)
                  }}
                >
                  <span>Confirm</span>
                </button>
                <button
                  type="button"
                  className="mq-btn mq-btn-outline mq-btn-sm"
                  onClick={() => setConfirmAction(null)}
                >
                  <span>Cancel</span>
                </button>
              </div>
            </div>
          )}

          {/* ================= TAB 1: LIVE SESSIONS ================= */}
          {subTab === 'sessions' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {sessions.length === 0 ? (
                <div className="mq-card">
                  <h3 className="mq-card-title">No Weekly Sessions Scheduled Yet</h3>
                  <p className="mq-prose">
                    Use <strong>Schedule & Assign</strong> to release a unique cooperative mystery
                    for any Love Sharing family.
                  </p>
                  <div>
                    <button
                      type="button"
                      className="mq-btn mq-btn-navy"
                      onClick={() => setSubTab('schedule')}
                    >
                      <CalendarPlus size={16} aria-hidden="true" />
                      <span>Schedule First Family Mystery</span>
                    </button>
                  </div>
                </div>
              ) : (
                sessions.map((session) => {
                  const sessionClues = cluesBySessionId[session.id] ?? []
                  const familyMembers = activeMembersByFamily[session.familyId] ?? []
                  const assignedIds = new Set(
                    sessionClues.map((c) => c.assignedMemberId).filter(Boolean),
                  )
                  const unassignedFamilyMembers = familyMembers.filter(
                    (m) => !assignedIds.has(m.id),
                  )
                  const selectedLateMemberId =
                    lateMemberBySession[session.id] ?? unassignedFamilyMembers[0]?.id ?? ''

                  return (
                    <article key={session.id} className="mq-card" data-testid={`mq-session-card-${session.id}`}>
                      <div className="mq-list-item-header">
                        <div>
                          <h3 className="mq-card-title">
                            {session.familyName} · Week {session.weekNumber}:{' '}
                            {session.briefingSnapshot.title}
                          </h3>
                          <p className="mq-card-sub">
                            Season {session.seasonNumber} · v{session.contentVersion} · Meeting{' '}
                            {session.meetingDate} · Status: <strong>{session.status}</strong> ·
                            Stage {session.currentStage}/4 (
                            {INVESTIGATION_STAGE_LABELS[session.currentStage]}) · Hints{' '}
                            {session.unlockedHintLevel}/3 · Representative:{' '}
                            {session.representativeName || 'Any family parent'}
                          </p>
                        </div>
                      </div>

                      {/* Session Lifecycle Controls */}
                      <div className="mq-actions-wrap">
                        {(session.status === 'scheduled' || session.status === 'paused') && (
                          <button
                            type="button"
                            className="mq-btn mq-btn-sage mq-btn-sm"
                            disabled={busy}
                            onClick={() =>
                              void runLeaderAction(
                                () => onUpdateSessionStatus(session.id, 'active'),
                                `Activated ${session.familyName} Week ${session.weekNumber}.`,
                              )
                            }
                          >
                            <Play size={15} aria-hidden="true" />
                            <span>{session.status === 'paused' ? 'Resume' : 'Open Session'}</span>
                          </button>
                        )}
                        {session.status === 'active' && (
                          <>
                            <button
                              type="button"
                              className="mq-btn mq-btn-outline mq-btn-sm"
                              disabled={busy}
                              onClick={() =>
                                void runLeaderAction(
                                  () => onUpdateSessionStatus(session.id, 'paused'),
                                  `Paused ${session.familyName} Week ${session.weekNumber}.`,
                                )
                              }
                            >
                              <Pause size={15} aria-hidden="true" />
                              <span>Pause</span>
                            </button>
                            {session.currentStage < 4 && (
                              <button
                                type="button"
                                className="mq-btn mq-btn-navy mq-btn-sm"
                                disabled={busy}
                                onClick={() =>
                                  void runLeaderAction(
                                    () =>
                                      onAdvanceSessionStage(
                                        session.id,
                                        (session.currentStage + 1) as InvestigationStage,
                                      ),
                                    `Advanced ${session.familyName} to Stage ${session.currentStage + 1}.`,
                                  )
                                }
                              >
                                <span>Advance to Stage {session.currentStage + 1}</span>
                              </button>
                            )}
                            {session.unlockedHintLevel < 3 && (
                              <button
                                type="button"
                                className="mq-btn mq-btn-outline mq-btn-sm"
                                disabled={busy}
                                onClick={() =>
                                  void runLeaderAction(
                                    () =>
                                      onUnlockSessionHint(
                                        session.id,
                                        (session.unlockedHintLevel + 1) as 1 | 2 | 3,
                                      ),
                                    `Unlocked Hint ${session.unlockedHintLevel + 1} for ${session.familyName}.`,
                                  )
                                }
                              >
                                <Lightbulb size={15} aria-hidden="true" />
                                <span>Unlock Hint {session.unlockedHintLevel + 1}</span>
                              </button>
                            )}
                            <button
                              type="button"
                              className="mq-btn mq-btn-danger-outline mq-btn-sm"
                              disabled={busy}
                              onClick={() =>
                                setConfirmAction({
                                  sessionId: session.id,
                                  label: `Authorize immediate Solution Reveal for ${session.familyName} (Week ${session.weekNumber})`,
                                  run: () => onAuthorizeReveal(session.id),
                                })
                              }
                            >
                              <Sparkles size={15} aria-hidden="true" />
                              <span>Authorize Reveal</span>
                            </button>
                          </>
                        )}
                        {(session.status === 'submitted' || session.status === 'revealed') && (
                          <button
                            type="button"
                            className="mq-btn mq-btn-sage mq-btn-sm"
                            disabled={busy}
                            onClick={() =>
                              setConfirmAction({
                                sessionId: session.id,
                                label: `Complete and archive ${session.familyName} Week ${session.weekNumber} into immutable Family History`,
                                run: () => onCompleteSession(session.id),
                              })
                            }
                          >
                            <CheckCircle2 size={15} aria-hidden="true" />
                            <span>Complete & Archive</span>
                          </button>
                        )}
                      </div>

                      {/* Absent-Member Clue Recovery & Late-Entry Onboarding */}
                      {sessionClues.length > 0 && session.status !== 'completed' && (
                        <>
                          <hr className="mq-divider" />
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                            <span className="mq-item-title">
                              Assigned Clues & Absent-Member Recovery ({sessionClues.length})
                            </span>
                            <ul className="mq-list">
                              {sessionClues.map((clue) => (
                                <li key={clue.id} className="mq-list-item">
                                  <div className="mq-list-item-header">
                                    <span className="mq-item-title">
                                      {clue.title} — {clue.assignedMemberName}
                                    </span>
                                    <span className="mq-item-meta">
                                      {SUPPORT_ROLE_META[clue.assignedRole].label} ·{' '}
                                      {clue.isSharedWithFamily ? 'Shared on board' : 'Private'}
                                    </span>
                                  </div>
                                  {!clue.isSharedWithFamily && (
                                    <div className="mq-actions-wrap">
                                      <button
                                        type="button"
                                        className="mq-btn mq-btn-outline mq-btn-sm"
                                        disabled={busy}
                                        onClick={() =>
                                          void runLeaderAction(
                                            () =>
                                              onReleaseOrReassignClue({
                                                sessionId: session.id,
                                                clueId: clue.id,
                                                targetMember: null,
                                                releaseToFamilyBoard: true,
                                              }),
                                            `Released "${clue.title}" to ${session.familyName}'s board so an absent member never blocks completion.`,
                                          )
                                        }
                                      >
                                        <RefreshCw size={14} aria-hidden="true" />
                                        <span>Release Absent Member’s Clue to Board</span>
                                      </button>
                                    </div>
                                  )}
                                </li>
                              ))}
                            </ul>
                          </div>
                        </>
                      )}

                      {unassignedFamilyMembers.length > 0 &&
                        (session.status === 'active' || session.status === 'scheduled') && (
                          <div className="mq-actions-wrap" style={{ paddingTop: 6 }}>
                            <label
                              className="mq-label"
                              htmlFor={`late-member-${session.id}`}
                              style={{ marginBottom: 0 }}
                            >
                              Late-Arriving Member:
                            </label>
                            <select
                              id={`late-member-${session.id}`}
                              className="mq-select"
                              style={{ width: 'auto', minWidth: 200 }}
                              value={selectedLateMemberId}
                              onChange={(e) =>
                                setLateMemberBySession((prev) => ({
                                  ...prev,
                                  [session.id]: e.target.value,
                                }))
                              }
                            >
                              {unassignedFamilyMembers.map((m) => (
                                <option key={m.id} value={m.id}>
                                  {m.fullName}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              className="mq-btn mq-btn-outline mq-btn-sm"
                              disabled={busy || !selectedLateMemberId}
                              onClick={() => {
                                const member = unassignedFamilyMembers.find(
                                  (m) => m.id === selectedLateMemberId,
                                )
                                if (!member) return
                                void runLeaderAction(
                                  () =>
                                    onAddLateMember({
                                      session,
                                      member: { memberId: member.id, fullName: member.fullName },
                                    }),
                                  `Added ${member.fullName} to ${session.familyName} with a cross-check clue & supporting role.`,
                                )
                              }}
                            >
                              <UserPlus size={15} aria-hidden="true" />
                              <span>Add Late Member</span>
                            </button>
                          </div>
                        )}
                    </article>
                  )
                })
              )}
            </div>
          )}

          {/* ================= TAB 2: SCHEDULE & ASSIGN ================= */}
          {subTab === 'schedule' && (
            <div className="mq-grid-2">
              <section className="mq-card">
                <h3 className="mq-card-title">
                  <CalendarPlus size={18} aria-hidden="true" />
                  <span>Assign Weekly Mystery (No-Repeat Enforced)</span>
                </h3>

                <div className="mq-form-row">
                  <div>
                    <label className="mq-label" htmlFor="mq-sched-season">
                      Season
                    </label>
                    <select
                      id="mq-sched-season"
                      className="mq-select"
                      value={activeSeason.id}
                      onChange={(e) => setScheduleSeasonId(e.target.value)}
                    >
                      {seasons.map((s) => (
                        <option key={s.id} value={s.id}>
                          Season {s.seasonNumber}: {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mq-label" htmlFor="mq-sched-family">
                      Existing Love Sharing Family
                    </label>
                    <select
                      id="mq-sched-family"
                      className="mq-select"
                      value={selectedFamily?.id ?? ''}
                      onChange={(e) => setScheduleFamilyId(e.target.value)}
                    >
                      {families.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name} ({(activeMembersByFamily[f.id] ?? []).length} members)
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="mq-form-row">
                  <div>
                    <label className="mq-label" htmlFor="mq-sched-week">
                      Week Number (1–{activeSeason.totalWeeks})
                    </label>
                    <input
                      id="mq-sched-week"
                      type="number"
                      min={1}
                      max={activeSeason.totalWeeks}
                      className="mq-input"
                      value={scheduleWeek}
                      onChange={(e) => setScheduleWeek(Math.max(1, Number(e.target.value) || 1))}
                    />
                  </div>
                  <div>
                    <label className="mq-label" htmlFor="mq-sched-date">
                      Weekly Meeting Date
                    </label>
                    <input
                      id="mq-sched-date"
                      type="date"
                      className="mq-input"
                      value={scheduleDate}
                      onChange={(e) => setScheduleDate(e.target.value)}
                    />
                  </div>
                </div>

                <div>
                  <div className="mq-list-item-header" style={{ marginBottom: 6 }}>
                    <label className="mq-label" htmlFor="mq-sched-mystery" style={{ marginBottom: 0 }}>
                      Select Mystery
                    </label>
                    {selectedFamily && (
                      <button
                        type="button"
                        className="mq-btn mq-btn-outline mq-btn-sm"
                        onClick={() => {
                          const next = selectNextUnusedMysteryForFamily({
                            familyId: selectedFamily.id,
                            seasonId: activeSeason.id,
                            seasonNumber: activeSeason.seasonNumber,
                            catalog: library,
                            sessions,
                            history,
                          })
                          if (next) {
                            setScheduleMysteryId(next.id)
                            setScheduleWeek(next.weekSuggestion)
                          }
                        }}
                      >
                        <Sparkles size={14} aria-hidden="true" />
                        <span>Auto-Pick Next Unused</span>
                      </button>
                    )}
                  </div>
                  <select
                    id="mq-sched-mystery"
                    className="mq-select"
                    value={selectedMystery?.id ?? ''}
                    onChange={(e) => setScheduleMysteryId(e.target.value)}
                  >
                    {library
                      .filter(
                        (m) =>
                          m.seasonNumber === activeSeason.seasonNumber &&
                          (m.status === 'approved' || m.status === 'published'),
                      )
                      .sort((a, b) => a.weekSuggestion - b.weekSuggestion)
                      .map((m) => {
                        const used =
                          selectedFamily &&
                          getUsedMysteryIdsForFamilySeason({
                            familyId: selectedFamily.id,
                            seasonId: activeSeason.id,
                            sessions,
                            history,
                          }).has(m.id)
                        return (
                          <option key={m.id} value={m.id}>
                            Week {m.weekSuggestion}: {m.title} ({MYSTERY_CATEGORY_LABELS[m.category]}
                            ){used ? ' [ALREADY USED]' : ''}
                          </option>
                        )
                      })}
                  </select>
                </div>

                <label style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 44, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={startImmediately}
                    onChange={(e) => setStartImmediately(e.target.checked)}
                    style={{ width: 18, height: 18 }}
                  />
                  <span>Open session immediately so family members can view their clues right away</span>
                </label>

                {!scheduleAllocationCheck.allowed ? (
                  <div className="mq-banner mq-banner-danger">{scheduleAllocationCheck.reason}</div>
                ) : (
                  <div className="mq-banner mq-banner-success">
                    No-repeat check passed! This mystery has never been assigned to{' '}
                    <strong>{selectedFamily?.name}</strong> in Season {activeSeason.seasonNumber}.
                  </div>
                )}

                <div className="mq-actions-wrap">
                  <button
                    type="button"
                    className="mq-btn mq-btn-gold"
                    disabled={busy || !scheduleAllocationCheck.allowed || !selectedFamily || !selectedMystery}
                    data-testid="mq-assign-mystery-btn"
                    onClick={() => {
                      if (!selectedFamily || !selectedMystery) return
                      void runLeaderAction(async () => {
                        await onScheduleSession({
                          season: activeSeason,
                          family: selectedFamily,
                          mystery: selectedMystery,
                          weekNumber: scheduleWeek,
                          meetingDate: scheduleDate,
                          startImmediately,
                          participants: selectedFamilyMembers.map((m) => ({
                            memberId: m.id,
                            fullName: m.fullName,
                          })),
                        })
                        setSubTab('sessions')
                      }, `Assigned "${selectedMystery.title}" to ${selectedFamily.name} for Week ${scheduleWeek}.`)
                    }}
                  >
                    <CalendarPlus size={16} aria-hidden="true" />
                    <span>{startImmediately ? 'Publish & Open Weekly Mystery' : 'Schedule Weekly Mystery'}</span>
                  </button>
                </div>
              </section>

              {/* Dynamic Clue & Role Distribution Preview */}
              <aside className="mq-card mq-card-navy">
                <h3 className="mq-card-title">
                  <Users size={18} aria-hidden="true" />
                  <span>Automatic Fair Clue & Role Preview</span>
                </h3>
                <p className="mq-card-sub">
                  Dynamically adapts to {selectedFamily?.name ?? 'this family'}’s current size (
                  {selectedFamilyMembers.length} active members) and rotates roles automatically for
                  Week {scheduleWeek}.
                </p>

                {distributionPreview && (
                  <>
                    <div className="mq-banner mq-banner-info">
                      Weekly Official Representative:{' '}
                      <strong>
                        {distributionPreview.representativeName ?? 'Family Parent / Leader'}
                      </strong>
                    </div>
                    <ul className="mq-list">
                      {distributionPreview.assignments.map((item, idx) => (
                        <li key={`${item.clue.id}-${idx}`} className="mq-list-item">
                          <span className="mq-item-title">{item.clue.title}</span>
                          <span className="mq-item-meta">
                            Assigned to: <strong>{item.assignedMemberName}</strong> ·{' '}
                            {SUPPORT_ROLE_META[item.assignedRole].label}
                          </span>
                        </li>
                      ))}
                      {distributionPreview.supportingAssignments.map((sup) => (
                        <li key={sup.memberId} className="mq-list-item">
                          <span className="mq-item-title">{sup.fullName}</span>
                          <span className="mq-item-meta">
                            Supporting Role: <strong>{SUPPORT_ROLE_META[sup.assignedRole].label}</strong>{' '}
                            (focus: {sup.pairedClueTitle})
                          </span>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </aside>
            </div>
          )}

          {/* ================= TAB 3: 52-WEEK CONTENT LIBRARY ================= */}
          {subTab === 'library' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="mq-card">
                <div className="mq-list-item-header">
                  <h3 className="mq-card-title">
                    <BookOpen size={18} aria-hidden="true" />
                    <span>Mystery Content Library ({filteredLibrary.length} shown)</span>
                  </h3>
                  <button
                    type="button"
                    className="mq-btn mq-btn-navy mq-btn-sm"
                    onClick={() => setDraftOpen((v) => !v)}
                    data-testid="mq-toggle-draft-btn"
                  >
                    <Plus size={16} aria-hidden="true" />
                    <span>{draftOpen ? 'Close Draft Composer' : 'Create New Mystery Draft'}</span>
                  </button>
                </div>

                <div className="mq-form-row" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))' }}>
                  <input
                    type="search"
                    className="mq-input"
                    placeholder="Search title or ID..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                  <select
                    className="mq-select"
                    aria-label="Filter by category"
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                  >
                    <option value="all">All 12 Categories</option>
                    {ALL_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {MYSTERY_CATEGORY_LABELS[cat]}
                      </option>
                    ))}
                  </select>
                  <select
                    className="mq-select"
                    aria-label="Filter by lifecycle status"
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                  >
                    <option value="all">All Statuses</option>
                    <option value="draft">Draft</option>
                    <option value="validated">Validated</option>
                    <option value="approved">Approved</option>
                    <option value="published">Published</option>
                    <option value="archived">Archived</option>
                  </select>
                </div>
              </div>

              {/* Draft Composer (for Season 2+ or custom Season 1 mysteries) */}
              {draftOpen && (
                <form
                  className="mq-card mq-card-gold"
                  onSubmit={(e) => {
                    e.preventDefault()
                    const id = `mq-s${draftSeasonNumber}-w${String(draftWeekSuggestion).padStart(2, '0')}-${Date.now().toString(36).slice(-4)}`
                    const optionsList = draftOptionsRaw
                      .split('\n')
                      .map((s) => s.trim())
                      .filter(Boolean)
                    const newMystery: MysteryDefinition = {
                      id,
                      seasonNumber: draftSeasonNumber,
                      weekSuggestion: draftWeekSuggestion,
                      version: 1,
                      status: 'draft',
                      title: draftTitle.trim(),
                      subtitle: draftSubtitle.trim() || 'Original cooperative weekly mystery',
                      category: draftCategory,
                      difficulty: draftDifficulty,
                      estimatedMinutes: 18,
                      setting: draftSetting.trim() || 'Campus fellowship gathering',
                      briefing: draftBriefing.trim(),
                      centralQuestion: draftQuestion.trim(),
                      clues: [
                        {
                          id: `${id}-c1`,
                          title: 'Primary Clue 1',
                          evidenceType: 'document',
                          stage: 1,
                          whyItMatters: 'Provides the opening anchor fact.',
                          content: draftClue1.trim(),
                          connectionHint: 'Links with Clue 2 and Clue 3.',
                        },
                        {
                          id: `${id}-c2`,
                          title: 'Primary Clue 2',
                          evidenceType: 'testimony',
                          stage: 1,
                          whyItMatters: 'Narrows down the key relationship.',
                          content: draftClue2.trim(),
                          connectionHint: 'Combines with Clue 1 to eliminate false theories.',
                        },
                        {
                          id: `${id}-c3`,
                          title: 'Primary Clue 3',
                          evidenceType: 'observation',
                          stage: 2,
                          whyItMatters: 'Supplies the decisive confirmation.',
                          content: draftClue3.trim(),
                          connectionHint: 'Completes the logical deduction.',
                        },
                      ],
                      fallbackClue: {
                        id: `${id}-fallback`,
                        title: 'Cross-Check Summary Clue',
                        evidenceType: 'document',
                        stage: 2,
                        whyItMatters: 'Helps late-arriving members verify every primary clue.',
                        content:
                          'Review all three primary clues together and confirm each constraint fits without contradiction.',
                        connectionHint: 'Cross-checks the team deduction.',
                      },
                      investigationLeads: [
                        {
                          id: `${id}-lead-1`,
                          kind: 'event',
                          name: 'Core Evidence Review',
                          summary: 'Compare every teammate’s clue before deciding.',
                          stage: 1,
                        },
                      ],
                      stageNotes: [
                        'Share every member’s opening clue clearly.',
                        'Compare clues to rule out assumptions.',
                        'Cross-check your leading theory against every fact.',
                        'Agree on one collective answer together.',
                      ],
                      hints: [
                        {
                          level: 1,
                          label: 'Subtle Guidance',
                          text: 'Write down each teammate’s clue side by side.',
                          disclosureNote: 'No competition points are affected.',
                        },
                        {
                          level: 2,
                          label: 'Focused Direction',
                          text: 'Look closely at how Clue 2 narrows Clue 1.',
                          disclosureNote: 'Narrows the key link.',
                        },
                        {
                          level: 3,
                          label: 'Direct Breakthrough',
                          text: 'Combine Clue 3 with Clues 1 and 2 to lock in the final answer.',
                          disclosureNote: 'Highlights the decisive deduction.',
                        },
                      ],
                      answer: {
                        mode: draftAnswerMode,
                        prompt: draftQuestion.trim(),
                        options: draftAnswerMode === 'multiple-choice' ? optionsList : undefined,
                        orderingItems: draftAnswerMode === 'ordering' ? optionsList : undefined,
                        correctAnswer: draftCorrectAnswer.trim(),
                        acceptedAlternatives: [],
                      },
                      solution: {
                        correctAnswerDisplay: draftCorrectAnswer.trim(),
                        fullReasoning: draftReasoning.trim(),
                        clueConnections: [
                          {
                            clueId: `${id}-c1`,
                            clueTitle: 'Primary Clue 1',
                            howItConnects: 'Establishes the foundation fact.',
                          },
                          {
                            clueId: `${id}-c2`,
                            clueTitle: 'Primary Clue 2',
                            howItConnects: 'Connects with Clue 1 and Clue 3 to confirm the answer.',
                          },
                        ],
                        scriptureReferences: [],
                        keyLessons: ['Careful teamwork reveals what no individual clue shows alone.'],
                        discussionPrompts: [
                          draftPrompt.trim() ||
                            'What helped your family listen closely to each other during this mystery?',
                        ],
                      },
                    }
                    const validation = validateMysteryDefinition(newMystery, {
                      existingMysteries: library,
                    })
                    if (!validation.valid) {
                      setNotice({
                        kind: 'error',
                        text: `Validation blocked draft: ${validation.issues
                          .filter((i) => i.severity === 'error')
                          .map((i) => i.message)
                          .join(' ')}`,
                      })
                      return
                    }
                    void runLeaderAction(async () => {
                      await onSaveMystery(newMystery)
                      setDraftOpen(false)
                      setDraftTitle('')
                      setDraftBriefing('')
                      setDraftQuestion('')
                      setDraftClue1('')
                      setDraftClue2('')
                      setDraftClue3('')
                      setDraftReasoning('')
                    }, `Saved draft mystery "${newMystery.title}" (Season ${newMystery.seasonNumber}).`)
                  }}
                >
                  <h3 className="mq-card-title">Create New Mystery Draft (Supports Season 2+)</h3>
                  <div className="mq-form-row">
                    <div>
                      <label className="mq-label" htmlFor="mq-d-title">
                        Mystery Title
                      </label>
                      <input
                        id="mq-d-title"
                        className="mq-input"
                        required
                        value={draftTitle}
                        onChange={(e) => setDraftTitle(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="mq-label" htmlFor="mq-d-sub">
                        Subtitle
                      </label>
                      <input
                        id="mq-d-sub"
                        className="mq-input"
                        value={draftSubtitle}
                        onChange={(e) => setDraftSubtitle(e.target.value)}
                      />
                    </div>
                  </div>
                  <div className="mq-form-row" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))' }}>
                    <div>
                      <label className="mq-label" htmlFor="mq-d-season">
                        Season #
                      </label>
                      <input
                        id="mq-d-season"
                        type="number"
                        min={1}
                        className="mq-input"
                        value={draftSeasonNumber}
                        onChange={(e) => setDraftSeasonNumber(Math.max(1, Number(e.target.value) || 1))}
                      />
                    </div>
                    <div>
                      <label className="mq-label" htmlFor="mq-d-week">
                        Suggested Week
                      </label>
                      <input
                        id="mq-d-week"
                        type="number"
                        min={1}
                        max={52}
                        className="mq-input"
                        value={draftWeekSuggestion}
                        onChange={(e) => setDraftWeekSuggestion(Math.max(1, Number(e.target.value) || 1))}
                      />
                    </div>
                    <div>
                      <label className="mq-label" htmlFor="mq-d-cat">
                        Category
                      </label>
                      <select
                        id="mq-d-cat"
                        className="mq-select"
                        value={draftCategory}
                        onChange={(e) => setDraftCategory(e.target.value as MysteryCategory)}
                      >
                        {ALL_CATEGORIES.map((c) => (
                          <option key={c} value={c}>
                            {MYSTERY_CATEGORY_LABELS[c]}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mq-label" htmlFor="mq-d-diff">
                        Difficulty
                      </label>
                      <select
                        id="mq-d-diff"
                        className="mq-select"
                        value={draftDifficulty}
                        onChange={(e) => setDraftDifficulty(e.target.value as MysteryDifficulty)}
                      >
                        <option value="accessible">Accessible</option>
                        <option value="moderate">Moderate</option>
                        <option value="challenging">Challenging</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="mq-label" htmlFor="mq-d-setting">
                      Setting
                    </label>
                    <input
                      id="mq-d-setting"
                      className="mq-input"
                      value={draftSetting}
                      onChange={(e) => setDraftSetting(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="mq-label" htmlFor="mq-d-briefing">
                      Narrative Briefing (min 40 chars)
                    </label>
                    <textarea
                      id="mq-d-briefing"
                      className="mq-textarea"
                      required
                      value={draftBriefing}
                      onChange={(e) => setDraftBriefing(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="mq-label" htmlFor="mq-d-question">
                      Central Mystery Question
                    </label>
                    <input
                      id="mq-d-question"
                      className="mq-input"
                      required
                      value={draftQuestion}
                      onChange={(e) => setDraftQuestion(e.target.value)}
                    />
                  </div>
                  <div className="mq-form-row">
                    <div>
                      <label className="mq-label" htmlFor="mq-d-c1">
                        Private Clue 1 (min 20 chars)
                      </label>
                      <textarea
                        id="mq-d-c1"
                        className="mq-textarea"
                        required
                        value={draftClue1}
                        onChange={(e) => setDraftClue1(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="mq-label" htmlFor="mq-d-c2">
                        Private Clue 2 (min 20 chars)
                      </label>
                      <textarea
                        id="mq-d-c2"
                        className="mq-textarea"
                        required
                        value={draftClue2}
                        onChange={(e) => setDraftClue2(e.target.value)}
                      />
                    </div>
                  </div>
                  <div>
                    <label className="mq-label" htmlFor="mq-d-c3">
                      Private Clue 3 (min 20 chars)
                    </label>
                    <textarea
                      id="mq-d-c3"
                      className="mq-textarea"
                      required
                      value={draftClue3}
                      onChange={(e) => setDraftClue3(e.target.value)}
                    />
                  </div>
                  <div className="mq-form-row">
                    <div>
                      <label className="mq-label" htmlFor="mq-d-mode">
                        Answer Mode
                      </label>
                      <select
                        id="mq-d-mode"
                        className="mq-select"
                        value={draftAnswerMode}
                        onChange={(e) => setDraftAnswerMode(e.target.value as MysteryAnswerMode)}
                      >
                        <option value="multiple-choice">Multiple Choice</option>
                        <option value="short-text">Short Text</option>
                        <option value="ordering">Ordering</option>
                      </select>
                    </div>
                    <div>
                      <label className="mq-label" htmlFor="mq-d-ans">
                        Canonical Correct Answer
                      </label>
                      <input
                        id="mq-d-ans"
                        className="mq-input"
                        required
                        value={draftCorrectAnswer}
                        onChange={(e) => setDraftCorrectAnswer(e.target.value)}
                      />
                    </div>
                  </div>
                  {(draftAnswerMode === 'multiple-choice' || draftAnswerMode === 'ordering') && (
                    <div>
                      <label className="mq-label" htmlFor="mq-d-opts">
                        Options / Ordering Items (one per line)
                      </label>
                      <textarea
                        id="mq-d-opts"
                        className="mq-textarea"
                        value={draftOptionsRaw}
                        onChange={(e) => setDraftOptionsRaw(e.target.value)}
                      />
                    </div>
                  )}
                  <div>
                    <label className="mq-label" htmlFor="mq-d-reason">
                      Full Solution Reasoning (min 40 chars)
                    </label>
                    <textarea
                      id="mq-d-reason"
                      className="mq-textarea"
                      required
                      value={draftReasoning}
                      onChange={(e) => setDraftReasoning(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="mq-label" htmlFor="mq-d-prompt">
                      Fellowship Discussion Prompt
                    </label>
                    <input
                      id="mq-d-prompt"
                      className="mq-input"
                      value={draftPrompt}
                      onChange={(e) => setDraftPrompt(e.target.value)}
                    />
                  </div>
                  <div className="mq-actions-wrap">
                    <button type="submit" className="mq-btn mq-btn-gold" disabled={busy}>
                      <span>Validate & Save Draft</span>
                    </button>
                  </div>
                </form>
              )}

              {/* Library Cards */}
              <div className="mq-leader-grid">
                {filteredLibrary.map((mystery) => {
                  const check = validateMysteryDefinition(mystery, { existingMysteries: library })
                  return (
                    <article key={mystery.id} className="mq-card">
                      <div className="mq-list-item-header">
                        <h4 className="mq-card-title" style={{ fontSize: '0.98rem' }}>
                          S{mystery.seasonNumber} · W{mystery.weekSuggestion}: {mystery.title}
                        </h4>
                        <span className="mq-item-meta">
                          v{mystery.version} · {mystery.status.toUpperCase()}
                        </span>
                      </div>
                      <p className="mq-card-sub">
                        {MYSTERY_CATEGORY_LABELS[mystery.category]} ·{' '}
                        {MYSTERY_DIFFICULTY_LABELS[mystery.difficulty]} · {mystery.estimatedMinutes}{' '}
                        min · {mystery.clues.length} clues · {mystery.answer.mode}
                      </p>
                      <p className="mq-prose">{mystery.subtitle}</p>
                      <p className="mq-item-meta">
                        <ShieldCheck
                          size={14}
                          style={{ display: 'inline', verticalAlign: '-2px', marginRight: 5 }}
                        />
                        {check.valid
                          ? 'Validation passed (0 errors)'
                          : `${check.issues.length} validation issue(s)`}
                      </p>
                      <div className="mq-actions-wrap">
                        <button
                          type="button"
                          className="mq-btn mq-btn-outline mq-btn-sm"
                          onClick={() => setPreviewMystery(mystery)}
                          data-testid={`mq-preview-${mystery.id}`}
                        >
                          <Eye size={15} aria-hidden="true" />
                          <span>Preview as Member</span>
                        </button>
                        {mystery.status === 'draft' && (
                          <button
                            type="button"
                            className="mq-btn mq-btn-navy mq-btn-sm"
                            disabled={busy || !check.valid}
                            onClick={() =>
                              void runLeaderAction(
                                () => onUpdateMysteryStatus(mystery.id, 'approved'),
                                `Approved "${mystery.title}".`,
                              )
                            }
                          >
                            <span>Approve</span>
                          </button>
                        )}
                        {(mystery.status === 'approved' || mystery.status === 'validated') && (
                          <button
                            type="button"
                            className="mq-btn mq-btn-sage mq-btn-sm"
                            disabled={busy || !check.valid}
                            onClick={() =>
                              void runLeaderAction(
                                () => onUpdateMysteryStatus(mystery.id, 'published'),
                                `Published "${mystery.title}".`,
                              )
                            }
                          >
                            <span>Publish</span>
                          </button>
                        )}
                        {mystery.status === 'published' && (
                          <button
                            type="button"
                            className="mq-btn mq-btn-outline mq-btn-sm"
                            disabled={busy}
                            onClick={() =>
                              void runLeaderAction(
                                () => onUpdateMysteryStatus(mystery.id, 'archived'),
                                `Archived "${mystery.title}".`,
                              )
                            }
                          >
                            <Archive size={15} aria-hidden="true" />
                            <span>Archive</span>
                          </button>
                        )}
                      </div>
                    </article>
                  )
                })}
              </div>
            </div>
          )}

          {/* ================= TAB 4: SEASONS & FAMILY COMPLETION OVERVIEW ================= */}
          {subTab === 'seasons' && (
            <div className="mq-grid-2">
              <section className="mq-card">
                <h3 className="mq-card-title">
                  <Layers size={18} aria-hidden="true" />
                  <span>Configured Seasons ({seasons.length})</span>
                </h3>
                <ul className="mq-list">
                  {seasons.map((s) => {
                    const count = library.filter((m) => m.seasonNumber === s.seasonNumber).length
                    return (
                      <li key={s.id} className="mq-list-item">
                        <div className="mq-list-item-header">
                          <span className="mq-item-title">
                            Season {s.seasonNumber}: {s.name}
                          </span>
                          <span className="mq-item-meta">
                            {s.status.toUpperCase()} · {count}/{s.totalWeeks} mysteries
                          </span>
                        </div>
                        <p className="mq-card-sub">{s.description}</p>
                      </li>
                    )
                  })}
                </ul>

                <hr className="mq-divider" />

                <form
                  style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
                  onSubmit={(e) => {
                    e.preventDefault()
                    if (!newSeasonName.trim()) return
                    void runLeaderAction(async () => {
                      await onCreateSeason({
                        seasonNumber: newSeasonNumber,
                        name: newSeasonName.trim(),
                        description:
                          newSeasonDesc.trim() ||
                          `Season ${newSeasonNumber} weekly cooperative mysteries.`,
                        totalWeeks: newSeasonWeeks,
                        startDate: newSeasonStart,
                      })
                      setNewSeasonName('')
                      setNewSeasonDesc('')
                      setNewSeasonNumber((n) => n + 1)
                    }, `Created Season ${newSeasonNumber}.`)
                  }}
                >
                  <h4 className="mq-card-title" style={{ fontSize: '0.96rem' }}>
                    Create Future Season (e.g., Season 2)
                  </h4>
                  <div className="mq-form-row">
                    <div>
                      <label className="mq-label" htmlFor="mq-ns-num">
                        Season Number
                      </label>
                      <input
                        id="mq-ns-num"
                        type="number"
                        min={2}
                        className="mq-input"
                        value={newSeasonNumber}
                        onChange={(e) => setNewSeasonNumber(Math.max(2, Number(e.target.value) || 2))}
                      />
                    </div>
                    <div>
                      <label className="mq-label" htmlFor="mq-ns-weeks">
                        Total Weeks
                      </label>
                      <input
                        id="mq-ns-weeks"
                        type="number"
                        min={1}
                        max={52}
                        className="mq-input"
                        value={newSeasonWeeks}
                        onChange={(e) => setNewSeasonWeeks(Math.max(1, Number(e.target.value) || 52))}
                      />
                    </div>
                  </div>
                  <div>
                    <label className="mq-label" htmlFor="mq-ns-name">
                      Season Title
                    </label>
                    <input
                      id="mq-ns-name"
                      className="mq-input"
                      placeholder="Season 2: Paths of Wisdom"
                      value={newSeasonName}
                      onChange={(e) => setNewSeasonName(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="mq-label" htmlFor="mq-ns-start">
                      Target Start Date
                    </label>
                    <input
                      id="mq-ns-start"
                      type="date"
                      className="mq-input"
                      value={newSeasonStart}
                      onChange={(e) => setNewSeasonStart(e.target.value)}
                    />
                  </div>
                  <div>
                    <button
                      type="submit"
                      className="mq-btn mq-btn-navy"
                      disabled={busy || !newSeasonName.trim()}
                    >
                      <Plus size={16} aria-hidden="true" />
                      <span>Create Season {newSeasonNumber}</span>
                    </button>
                  </div>
                </form>
              </section>

              <aside className="mq-card mq-card-navy">
                <h3 className="mq-card-title">
                  <Users size={18} aria-hidden="true" />
                  <span>Family Completion & Unused Content ({activeSeason.name})</span>
                </h3>
                <ul className="mq-list">
                  {families.map((fam) => {
                    const used = getUsedMysteryIdsForFamilySeason({
                      familyId: fam.id,
                      seasonId: activeSeason.id,
                      sessions,
                      history,
                    })
                    const completedCount = history.filter(
                      (h) => h.familyId === fam.id && h.seasonId === activeSeason.id,
                    ).length
                    const seasonTotal = library.filter(
                      (m) =>
                        m.seasonNumber === activeSeason.seasonNumber &&
                        (m.status === 'approved' || m.status === 'published'),
                    ).length
                    const unused = Math.max(0, seasonTotal - used.size)
                    return (
                      <li key={fam.id} className="mq-list-item">
                        <div className="mq-list-item-header">
                          <span className="mq-item-title">{fam.name}</span>
                          <span className="mq-item-meta">
                            {completedCount} completed · {unused} unused remaining
                          </span>
                        </div>
                      </li>
                    )
                  })}
                </ul>
              </aside>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
