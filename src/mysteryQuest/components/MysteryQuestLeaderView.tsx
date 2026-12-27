import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Archive,
  BookOpen,
  CalendarPlus,
  CheckCircle2,
  Compass,
  Database,
  Eye,
  Globe2,
  HeartHandshake,
  Layers,
  Lightbulb,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Rocket,
  Send,
  ShieldCheck,
  Sparkles,
  UserPlus,
} from 'lucide-react'
import type { FamilyDoc, MemberDoc } from '../../firebase/types'
import {
  requestAiGeneratedMystery,
  requestAiMysteryAudit,
  type AiAuditResponse,
} from '../aiMysteryClient'
import {
  buildFrozenBriefingSnapshot,
  canAssignMysteryToFamily,
  distributeCluesAndRoles,
  getUsedMysteryIdsForFamilySeason,
  selectNextUnusedMysteryForFamily,
  validateMysteryDefinition,
} from '../engine'
import { auditMysteryBalance, buildDefinitionFromAiPayload } from '../gamePsychology'
import { computeNextUnlaunchedWeek } from '../warmupMystery'
import {
  MYSTERY_CATEGORY_LABELS,
  MYSTERY_DIFFICULTY_LABELS,
  SUPPORT_ROLE_META,
  type InvestigationStage,
  type MysteryAnswerMode,
  type MysteryCampusCheerDoc,
  type MysteryCampusCheerKind,
  type MysteryCampusFamilyCardDoc,
  type MysteryCategory,
  type MysteryClueAssignmentDoc,
  type MysteryContentStatus,
  type MysteryDefinition,
  type MysteryDifficulty,
  type MysteryDistributionMode,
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
  campusBoard?: MysteryCampusFamilyCardDoc[]
  campusCheers?: MysteryCampusCheerDoc[]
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
    participants: Array<{ memberId: string; fullName: string; memberCode?: string | null }>
  }) => Promise<void>
  onLaunchAllFamilies?: (payload: {
    season: MysterySeasonDoc
    weekNumber: number
    meetingDate: string
    mode: MysteryDistributionMode
    sameMysteryId?: string
    startImmediately: boolean
  }) => Promise<{ launchedCount: number; skippedFamilies: string[] }>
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
    member: { memberId: string; fullName: string; memberCode?: string | null }
  }) => Promise<void>
  onAuthorizeReveal: (sessionId: string) => Promise<void>
  onCompleteSession: (sessionId: string) => Promise<void>
  onSendCampusCheer?: (payload: {
    toFamilyId: string
    toFamilyName: string
    kind: MysteryCampusCheerKind
    message: string
  }) => Promise<void>
}

type LeaderSubTab = 'sessions' | 'schedule' | 'campus' | 'library' | 'seasons'

const ALL_CATEGORIES = Object.keys(MYSTERY_CATEGORY_LABELS) as MysteryCategory[]

const STATUS_LABELS: Record<MysterySessionDoc['status'], string> = {
  scheduled: 'ተዘጋጅቷል',
  active: 'በጨዋታ ላይ',
  paused: 'ቆሟል',
  submitted: 'መልስ ቀርቧል',
  revealed: 'መልሱ ተገልጧል',
  completed: 'ተጠናቋል',
}

const CONTENT_STATUS_LABELS: Record<MysteryContentStatus, string> = {
  draft: 'ረቂቅ',
  validated: 'የተረጋገጠ',
  approved: 'የጸደቀ',
  published: 'ለጨዋታ ዝግጁ',
  archived: 'የተቀመጠ',
}

function hasAmharicText(value: string): boolean {
  return /[\u1200-\u137F]/.test(value)
}

export function MysteryQuestLeaderView({
  families,
  members,
  seasons,
  library,
  sessions,
  cluesBySessionId,
  history,
  campusBoard = [],
  campusCheers = [],
  onSeedSeason1Catalog,
  onCreateSeason,
  onSaveMystery,
  onUpdateMysteryStatus,
  onScheduleSession,
  onLaunchAllFamilies,
  onUpdateSessionStatus,
  onUnlockSessionHint,
  onReleaseOrReassignClue,
  onAddLateMember,
  onAuthorizeReveal,
  onCompleteSession,
  onSendCampusCheer,
}: MysteryQuestLeaderViewProps) {
  const [subTab, setSubTab] = useState<LeaderSubTab>('sessions')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(null)

  const scheduleSeasonId =
    seasons.find((s) => s.status === 'active')?.id ?? seasons[0]?.id ?? 'season-1'
  const [scheduleFamilyId, setScheduleFamilyId] = useState(families[0]?.id ?? '')
  const [scheduleWeek, setScheduleWeek] = useState(1)
  const [scheduleDate, setScheduleDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [scheduleMysteryId, setScheduleMysteryId] = useState('')
  const [startImmediately, setStartImmediately] = useState(true)

  // 1-Click All-Family Weekly Launcher state
  const [batchMode, setBatchMode] = useState<MysteryDistributionMode>('same-for-all')
  const [batchWeek, setBatchWeek] = useState(() => computeNextUnlaunchedWeek(sessions, 52))
  const batchWeekTouchedRef = useRef(false)
  const [batchDate, setBatchDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [batchMysteryId, setBatchMysteryId] = useState('')

  // Leader Campus Hall cheer state
  const [leaderCheerTarget, setLeaderCheerTarget] = useState('all')
  const [leaderCheerMessage, setLeaderCheerMessage] = useState('')

  // Library filters & preview/editor
  const [searchQuery, setSearchQuery] = useState('')
  const [categoryFilter, setCategoryFilter] = useState<string>('all')
  const [previewMystery, setPreviewMystery] = useState<MysteryDefinition | null>(null)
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
  const [draftDifficulty, setDraftDifficulty] = useState<MysteryDifficulty>('accessible')
  const [draftSetting, setDraftSetting] = useState('')
  const [draftBriefing, setDraftBriefing] = useState('')
  const [draftQuestion, setDraftQuestion] = useState('')
  const [draftAnswerMode] = useState<MysteryAnswerMode>('multiple-choice')
  const [draftOptionsRaw, setDraftOptionsRaw] = useState('አማራጭ 1\nአማራጭ 2\nአማራጭ 3\nአማራጭ 4')
  const [draftCorrectAnswer, setDraftCorrectAnswer] = useState('አማራጭ 1')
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

  const [confirmAction, setConfirmAction] = useState<{
    sessionId: string
    label: string
    run: () => Promise<void>
  } | null>(null)
  const [lateMemberBySession, setLateMemberBySession] = useState<Record<string, string>>({})

  // AI Mystery Studio state (server-side Gemini AI)
  const [aiTopic, setAiTopic] = useState('የፈተና ሳምንት ጭንቀትና እውነተኛ ጓደኝነት')
  const [aiCategory, setAiCategory] = useState<MysteryCategory>('everyday-christian-values')
  const [aiDifficulty, setAiDifficulty] = useState<MysteryDifficulty>('moderate')
  const [aiFamilySize, setAiFamilySize] = useState(10)
  const [aiForgeBusy, setAiForgeBusy] = useState(false)
  const [aiForgeError, setAiForgeError] = useState<string | null>(null)
  const [aiDraftPreview, setAiDraftPreview] = useState<MysteryDefinition | null>(null)
  const [aiAuditsById, setAiAuditsById] = useState<Record<string, AiAuditResponse>>({})
  const [aiAuditingId, setAiAuditingId] = useState<string | null>(null)

  const handleForgeAiMystery = async () => {
    setAiForgeBusy(true)
    setAiForgeError(null)
    setAiDraftPreview(null)
    try {
      const diffMap: Record<MysteryDifficulty, 'easy' | 'medium' | 'deep'> = {
        accessible: 'easy',
        moderate: 'medium',
        challenging: 'deep',
      }
      const generated = await requestAiGeneratedMystery({
        topic: aiTopic.trim() || 'የዶርም ጓደኝነትና ይቅርታ',
        category: MYSTERY_CATEGORY_LABELS[aiCategory],
        difficulty: diffMap[aiDifficulty],
        familySize: aiFamilySize,
      })
      const nextWeek = Math.max(53, ...library.map((m) => m.weekSuggestion + 1))
      const def = buildDefinitionFromAiPayload(generated, {
        category: aiCategory,
        difficulty: aiDifficulty,
        nextWeekNumber: nextWeek,
      })
      setAiDraftPreview(def)
    } catch (err) {
      setAiForgeError(err instanceof Error ? err.message : 'የAI ሚስጥር መፍጠር አልተቻለም።')
    } finally {
      setAiForgeBusy(false)
    }
  }

  const handleAuditMysteryWithAi = async (m: MysteryDefinition) => {
    setAiAuditingId(m.id)
    setNotice(null)
    try {
      const audit = await requestAiMysteryAudit({
        title: m.title,
        centralQuestion: m.centralQuestion,
        answer: m.answer.correctAnswer,
        clues: m.clues.map((c) => `${c.title}: ${c.content}`),
      })
      setAiAuditsById((prev) => ({ ...prev, [m.id]: audit }))
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'የAI ሚዛን ፍተሻ አልተሳካም።',
      })
    } finally {
      setAiAuditingId(null)
    }
  }

  const needsAmharicSync = useMemo(
    () => library.length < 52 || library.some((m) => m.seasonNumber === 1 && !hasAmharicText(m.title)),
    [library],
  )

  const activeFamiliesCount = useMemo(
    () => families.filter((f) => f.status === 'active').length,
    [families],
  )

  const activeSeason = useMemo(
    () =>
      seasons.find((s) => s.id === scheduleSeasonId) ??
      seasons[0] ?? {
        id: 'season-1',
        seasonNumber: 1,
        name: 'ምዕራፍ 1 — 52 ሳምንታት',
        description: '',
        status: 'active' as const,
        totalWeeks: 52,
        startDate: '2026-01-04',
        createdAt: '',
        createdBy: 'system',
      },
    [scheduleSeasonId, seasons],
  )

  useEffect(() => {
    if (batchWeekTouchedRef.current) return
    const nextWeek = computeNextUnlaunchedWeek(sessions, activeSeason.totalWeeks)
    setBatchWeek(nextWeek)
  }, [sessions, activeSeason.totalWeeks])

  const selectedBatchMystery = useMemo(() => {
    if (batchMysteryId) {
      const explicit = library.find((m) => m.id === batchMysteryId)
      if (explicit) return explicit
    }
    return library.find((m) => m.weekSuggestion === batchWeek) ?? library[0] ?? null
  }, [batchMysteryId, batchWeek, library])

  const selectedFamily = useMemo(
    () => families.find((f) => f.id === scheduleFamilyId) ?? families[0] ?? null,
    [families, scheduleFamilyId],
  )

  const activeMembersByFamily = useMemo(() => {
    const map: Record<string, MemberDoc[]> = {}
    for (const m of members) {
      if (m.status !== 'active' || !m.familyId) continue
      if (!map[m.familyId]) map[m.familyId] = []
      map[m.familyId].push(m)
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
      }) ??
      library[0] ??
      null
    )
  }, [activeSeason, history, library, scheduleMysteryId, selectedFamily, sessions])

  const scheduleAllocationCheck = useMemo(() => {
    if (!selectedFamily || !selectedMystery) {
      return { allowed: false, reason: 'መጀመሪያ ቤተሰብና ጨዋታ ምረጡ።' }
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
      extraContext: {
        fallbackClue: selectedMystery.fallbackClue,
        investigationLeads: selectedMystery.investigationLeads,
        stageNotes: selectedMystery.stageNotes,
        setting: selectedMystery.setting,
        centralQuestion: selectedMystery.centralQuestion,
      },
    })
  }, [scheduleWeek, selectedFamilyMembers, selectedMystery])

  const filteredLibrary = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return library
      .filter((m) => {
        if (categoryFilter !== 'all' && m.category !== categoryFilter) return false
        if (q) {
          return (
            m.title.toLowerCase().includes(q) ||
            m.subtitle.toLowerCase().includes(q) ||
            String(m.weekSuggestion).includes(q)
          )
        }
        return true
      })
      .sort((a, b) => a.seasonNumber - b.seasonNumber || a.weekSuggestion - b.weekSuggestion)
  }, [categoryFilter, library, searchQuery])

  const runLeaderAction = async (fn: () => Promise<void>, successMessage: string) => {
    setBusy(true)
    setNotice(null)
    try {
      await fn()
      setNotice({ kind: 'success', text: successMessage })
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'ተግባሩ አልተሳካም — እባክዎ ዳግም ይሞክሩ።',
      })
    } finally {
      setBusy(false)
    }
  }

  // Synthetic preview session when leader taps "እንደ አባል እይ"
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
      familyName: 'የሙከራ ቤተሰብ',
      meetingDate: nowIso.slice(0, 10),
      status: previewRevealed ? 'revealed' : 'active',
      currentStage: 1,
      unlockedHintLevel: previewHintLevel,
      representativeMemberId: 'preview-member-1',
      representativeName: 'የመሪ ሙከራ',
      participantMemberIds: ['preview-member-1'],
      totalCluesCount: previewMystery.clues.length,
      sharedCluesCount: previewShared ? previewMystery.clues.length : 1,
      answerSalt: 'preview',
      acceptedAnswerHashes: [],
      briefingSnapshot,
      submittedAt: previewRevealed ? nowIso : null,
      submittedByUid: previewRevealed ? 'preview' : null,
      submittedByName: previewRevealed ? 'የመሪ ሙከራ' : null,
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
      assignedMemberName: idx === 0 ? 'አንተ (የሙከራ አባል)' : `ጓደኛ ${idx + 1}`,
      assignedRole: idx === 0 ? 'lead-clue-holder' : 'evidence-investigator',
      isFallbackClue: false,
      isSharedWithFamily: previewShared || idx > 0,
      discussed: idx > 0,
      sharedNote: '',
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
  }, [previewHintLevel, previewMystery, previewRevealed, previewShared])

  if (previewMystery && previewBundle) {
    return (
      <div className="mq-root" data-testid="mq-leader-member-preview">
        <div
          className="mq-banner mq-banner-gold"
          style={{
            marginBottom: 14,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 10,
          }}
        >
          <span>
            <strong>የአባል እይታ ሙከራ፡</strong> “{previewMystery.title}” ለተማሪዎች እንዴት እንደሚታይ
            እየፈተሹ ነው።
          </span>
          <button
            type="button"
            className="mq-btn mq-btn-navy mq-btn-sm"
            onClick={() => {
              setPreviewMystery(null)
              setPreviewHintLevel(0)
              setPreviewRevealed(false)
              setPreviewShared(false)
            }}
          >
            <span>ከሙከራ ውጣ</span>
          </button>
        </div>

        <MysteryQuestMemberHub
          familyName="የሙከራ ቤተሰብ"
          viewerMemberId="preview-member-1"
          viewerName="የመሪ ሙከራ"
          viewerIsFamilyParent
          viewerIsLeader
          isPreviewMode
          session={previewBundle.session}
          clues={previewBundle.clues}
          contributions={[]}
          submission={null}
          solution={previewRevealed ? previewBundle.solution : null}
          history={[]}
          onShareClue={async () => setPreviewShared(true)}
          onUnlockHint={async (level) => setPreviewHintLevel(level)}
          onSubmitOfficialAnswer={async () => setPreviewRevealed(true)}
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
              <span>የመሪዎች መቆጣጠሪያ · የቤተሰብ ሚስጥር ጨዋታ</span>
            </div>
            <div className="mq-actions-wrap">
              {onLaunchAllFamilies && (
                <button
                  type="button"
                  className="mq-btn mq-btn-gold mq-btn-sm"
                  onClick={() => setSubTab('schedule')}
                  data-testid="mq-open-all-family-launcher"
                >
                  <Rocket size={16} aria-hidden="true" />
                  <span>ለሁሉም ቤተሰቦች ላክ</span>
                </button>
              )}
              <button
                type="button"
                className="mq-btn mq-btn-ghost-dark mq-btn-sm"
                disabled={busy}
                data-testid="mq-seed-catalog-btn"
                onClick={() =>
                  void runLeaderAction(
                    () => onSeedSeason1Catalog(),
                    'ሁሉም 52 የአማርኛ ጨዋታዎች በተሳካ ሁኔታ ተዘምነዋል!',
                  )
                }
              >
                <Database size={16} aria-hidden="true" />
                <span>
                  {needsAmharicSync ? '52 የአማርኛ ጨዋታዎችን አዘምን' : '52 ጨዋታዎችን አረጋግጥ'}
                </span>
              </button>
            </div>
          </div>
          <h2 className="mq-hero-title">የሳምንቱ ጨዋታዎችና የ52 ሳምንታት ዝግጅት</h2>
          <p className="mq-hero-subtitle">
            በአንድ ጠቅታ ለሁሉም ቤተሰቦች ሳምንታዊ ጨዋታ ይላኩ፣ ያልመጣ አባል ፍንጭ ይክፈቱ፣ ካምፓሱንም ያነቃቁ!
          </p>
        </header>

        {/* Summary Stats */}
        <div className="mq-body" style={{ paddingBottom: 0 }}>
          <div className="mq-stat-row">
            <div className="mq-stat-box">
              <div className="mq-stat-value">{activeFamiliesCount}</div>
              <div className="mq-stat-label">ንቁ ቤተሰቦች</div>
            </div>
            <div className="mq-stat-box">
              <div className="mq-stat-value">{library.length}</div>
              <div className="mq-stat-label">ዝግጁ ጨዋታዎች</div>
            </div>
            <div className="mq-stat-box">
              <div className="mq-stat-value">
                {sessions.filter((s) => s.status === 'active' || s.status === 'scheduled').length}
              </div>
              <div className="mq-stat-label">ቀጥታ ጨዋታዎች</div>
            </div>
            <div className="mq-stat-box">
              <div className="mq-stat-value">{history.length}</div>
              <div className="mq-stat-label">የተጠናቀቁ</div>
            </div>
          </div>
        </div>

        {/* Sub-Tabs */}
        <nav className="mq-tabs" aria-label="የመሪ ጨዋታ ክፍሎች" style={{ marginTop: 14 }}>
          <button
            type="button"
            className={`mq-tab ${subTab === 'sessions' ? 'mq-tab-active' : ''}`}
            onClick={() => setSubTab('sessions')}
            data-testid="mq-leader-tab-sessions"
          >
            <Play size={16} aria-hidden="true" />
            <span>ቀጥታ ጨዋታዎች ({sessions.length})</span>
          </button>
          <button
            type="button"
            className={`mq-tab ${subTab === 'schedule' ? 'mq-tab-active' : ''}`}
            onClick={() => setSubTab('schedule')}
            data-testid="mq-leader-tab-schedule"
          >
            <CalendarPlus size={16} aria-hidden="true" />
            <span>ለቤተሰቦች ላክ</span>
          </button>
          <button
            type="button"
            className={`mq-tab ${subTab === 'campus' ? 'mq-tab-active' : ''}`}
            onClick={() => setSubTab('campus')}
            data-testid="mq-leader-tab-campus"
          >
            <Globe2 size={16} aria-hidden="true" />
            <span>ካምፓስ አዳራሽ ({campusBoard.length})</span>
          </button>
          <button
            type="button"
            className={`mq-tab ${subTab === 'library' ? 'mq-tab-active' : ''}`}
            onClick={() => setSubTab('library')}
            data-testid="mq-leader-tab-library"
          >
            <BookOpen size={16} aria-hidden="true" />
            <span>52 ጨዋታዎች ({library.length})</span>
          </button>
          <button
            type="button"
            className={`mq-tab ${subTab === 'seasons' ? 'mq-tab-active' : ''}`}
            onClick={() => setSubTab('seasons')}
            data-testid="mq-leader-tab-seasons"
          >
            <Layers size={16} aria-hidden="true" />
            <span>ምዕራፎች ({seasons.length})</span>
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
            <div
              className="mq-banner mq-banner-gold"
              style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
            >
              <strong>እርግጠኛ ኖት?</strong> {confirmAction.label}
              <div className="mq-actions-wrap">
                <button
                  type="button"
                  className="mq-btn mq-btn-gold mq-btn-sm"
                  disabled={busy}
                  onClick={() => {
                    const action = confirmAction
                    setConfirmAction(null)
                    void runLeaderAction(action.run, `ተፈጽሟል፡ ${action.label}`)
                  }}
                >
                  <span>አዎ፣ ቀጥል</span>
                </button>
                <button
                  type="button"
                  className="mq-btn mq-btn-outline mq-btn-sm"
                  onClick={() => setConfirmAction(null)}
                >
                  <span>ተው</span>
                </button>
              </div>
            </div>
          )}

          {/* ================= TAB 1: LIVE SESSIONS ================= */}
          {subTab === 'sessions' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {sessions.length === 0 ? (
                <div className="mq-card">
                  <h3 className="mq-card-title">ገና የተለቀቀ ጨዋታ የለም</h3>
                  <p className="mq-prose">
                    “ለቤተሰቦች ላክ” የሚለውን ተጭነው በአንድ ጠቅታ ለሁሉም ቤተሰቦች የሳምንቱን ጨዋታ ይላኩ!
                  </p>
                  <div>
                    <button
                      type="button"
                      className="mq-btn mq-btn-gold"
                      onClick={() => setSubTab('schedule')}
                    >
                      <Rocket size={16} aria-hidden="true" />
                      <span>የመጀመሪያውን ሳምንት ላክ</span>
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
                    <article
                      key={session.id}
                      className="mq-card"
                      data-testid={`mq-session-card-${session.id}`}
                    >
                      <div className="mq-list-item-header">
                        <div>
                          <h3 className="mq-card-title">
                            {session.familyName} · ሳምንት {session.weekNumber}፡{' '}
                            {session.briefingSnapshot.title}
                          </h3>
                          <p className="mq-card-sub">
                            ሁኔታ፡ <strong>{STATUS_LABELS[session.status]}</strong> · የተጋሩ ፍንጮች፡{' '}
                            {session.sharedCluesCount}/{session.totalCluesCount} · የተከፈቱ ጠቋሚዎች፡{' '}
                            {session.unlockedHintLevel}/3 · ቀን {session.meetingDate}
                          </p>
                        </div>
                      </div>

                      <div className="mq-actions-wrap">
                        {(session.status === 'scheduled' || session.status === 'paused') && (
                          <button
                            type="button"
                            className="mq-btn mq-btn-sage mq-btn-sm"
                            disabled={busy}
                            onClick={() =>
                              void runLeaderAction(
                                () => onUpdateSessionStatus(session.id, 'active'),
                                `የ${session.familyName} ሳምንት ${session.weekNumber} ተከፍቷል!`,
                              )
                            }
                          >
                            <Play size={15} aria-hidden="true" />
                            <span>{session.status === 'paused' ? 'ቀጥል' : 'ጨዋታውን ክፈት'}</span>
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
                                  `የ${session.familyName} ጨዋታ ለጊዜው ቆሟል።`,
                                )
                              }
                            >
                              <Pause size={15} aria-hidden="true" />
                              <span>ለጊዜው አቁም</span>
                            </button>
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
                                    `ለ${session.familyName} ፍንጭ ${session.unlockedHintLevel + 1} ተከፍቷል።`,
                                  )
                                }
                              >
                                <Lightbulb size={15} aria-hidden="true" />
                                <span>ፍንጭ {session.unlockedHintLevel + 1} ክፈት</span>
                              </button>
                            )}
                            <button
                              type="button"
                              className="mq-btn mq-btn-danger-outline mq-btn-sm"
                              disabled={busy}
                              onClick={() =>
                                setConfirmAction({
                                  sessionId: session.id,
                                  label: `ለ${session.familyName} (ሳምንት ${session.weekNumber}) መልሱን አሁን መግለጥ`,
                                  run: () => onAuthorizeReveal(session.id),
                                })
                              }
                            >
                              <Sparkles size={15} aria-hidden="true" />
                              <span>መልሱን ግለጥ</span>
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
                                label: `የ${session.familyName} ሳምንት ${session.weekNumber}ን በታሪክ መመዝገብ`,
                                run: () => onCompleteSession(session.id),
                              })
                            }
                          >
                            <CheckCircle2 size={15} aria-hidden="true" />
                            <span>ጨርስና መዝግብ</span>
                          </button>
                        )}
                      </div>

                      {/* Absent-Member Clue Recovery */}
                      {sessionClues.length > 0 && session.status !== 'completed' && (
                        <>
                          <hr className="mq-divider" />
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                            <span className="mq-item-title">
                              የተሰጡ ፍንጮችና ያልመጣ አባል መፍትሔ ({sessionClues.length})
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
                                      {clue.isSharedWithFamily ? 'ተጋርቷል' : 'ገና አልተጋራም'}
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
                                            `“${clue.title}” ለ${session.familyName} ሰሌዳ ተከፍቷል!`,
                                          )
                                        }
                                      >
                                        <RefreshCw size={14} aria-hidden="true" />
                                        <span>ያልመጣ አባል ፍንጭ ክፈት</span>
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
                              ዘግይቶ የመጣ አባል፡
                            </label>
                            <select
                              id={`late-member-${session.id}`}
                              className="mq-select"
                              style={{ width: 'auto', minWidth: 180 }}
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
                                      member: {
                                        memberId: member.id,
                                        fullName: member.fullName,
                                        memberCode: member.memberCode ?? null,
                                      },
                                    }),
                                  `${member.fullName} ተጨማሪ ፍንጭ ይዞ ተቀላቅሏል!`,
                                )
                              }}
                            >
                              <UserPlus size={15} aria-hidden="true" />
                              <span>አባል ጨምር</span>
                            </button>
                          </div>
                        )}
                    </article>
                  )
                })
              )}
            </div>
          )}

          {/* ================= TAB 2: 1-CLICK ALL-FAMILY LAUNCHER & SINGLE ASSIGN ================= */}
          {subTab === 'schedule' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {onLaunchAllFamilies && (
                <section className="mq-card mq-card-gold" data-testid="mq-all-family-launcher">
                  <div className="mq-list-item-header">
                    <h3 className="mq-card-title">
                      <Rocket size={18} aria-hidden="true" />
                      <span>ለሁሉም ቤተሰቦች በአንድ ጠቅታ ላክ ({activeFamiliesCount} ቤተሰቦች)</span>
                    </h3>
                    <span className="mq-item-meta">በባለ 3 አሃዝ መታወቂያ ወዲያው ይከፈታል</span>
                  </div>
                  <p className="mq-card-sub">
                    ሁሉም ቤተሰቦች <strong>ተመሳሳይ ጨዋታ</strong> እንዲጫወቱ ወይም እያንዳንዱ ቤተሰብ{' '}
                    <strong>የራሱን የተለየ ጨዋታ</strong> ያለ ድግግሞሽ እንዲያገኝ ይምረጡ።
                  </p>

                  <div className="mq-mode-toggle" role="radiogroup" aria-label="የጨዋታ ስርጭት ዘዴ">
                    <button
                      type="button"
                      role="radio"
                      aria-checked={batchMode === 'same-for-all'}
                      className={`mq-mode-btn ${
                        batchMode === 'same-for-all' ? 'mq-mode-btn-active' : ''
                      }`}
                      data-testid="mq-mode-same"
                      onClick={() => setBatchMode('same-for-all')}
                    >
                      <span className="mq-mode-btn-title">ለሁሉም ተመሳሳይ ጨዋታ</span>
                      <span className="mq-mode-btn-sub">
                        ሁሉም {activeFamiliesCount} ቤተሰቦች አንድ ዓይነት የሳምንቱን ጨዋታ በአንድ ላይ ይጫወታሉ።
                      </span>
                    </button>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={batchMode === 'unique-per-family'}
                      className={`mq-mode-btn ${
                        batchMode === 'unique-per-family' ? 'mq-mode-btn-active' : ''
                      }`}
                      data-testid="mq-mode-unique"
                      onClick={() => setBatchMode('unique-per-family')}
                    >
                      <span className="mq-mode-btn-title">ለእያንዳንዱ ቤተሰብ የተለየ ጨዋታ</span>
                      <span className="mq-mode-btn-sub">
                        እያንዳንዱ ቤተሰብ ከ52ቱ ውስጥ ያልተጫወተውን የተለየ ጨዋታ በራስ-ሰር ያገኛል።
                      </span>
                    </button>
                  </div>

                  <div className="mq-form-row">
                    <div>
                      <label className="mq-label" htmlFor="mq-batch-week">
                        የሳምንት ቁጥር (1–{activeSeason.totalWeeks})
                      </label>
                      <input
                        id="mq-batch-week"
                        type="number"
                        min={1}
                        max={activeSeason.totalWeeks}
                        className="mq-input"
                        value={batchWeek}
                        onChange={(e) => {
                          batchWeekTouchedRef.current = true
                          const nextVal = Math.max(
                            1,
                            Math.min(activeSeason.totalWeeks, Number(e.target.value) || 1),
                          )
                          setBatchWeek(nextVal)
                          setBatchMysteryId('')
                        }}
                      />
                    </div>
                    <div>
                      <label className="mq-label" htmlFor="mq-batch-date">
                        የስብሰባ ቀን
                      </label>
                      <input
                        id="mq-batch-date"
                        type="date"
                        className="mq-input"
                        value={batchDate}
                        onChange={(e) => setBatchDate(e.target.value)}
                      />
                    </div>
                  </div>

                  {batchMode === 'same-for-all' && (
                    <div>
                      <label className="mq-label" htmlFor="mq-batch-mystery">
                        ለሁሉም ቤተሰቦች የሚላክ ጨዋታ
                      </label>
                      <select
                        id="mq-batch-mystery"
                        className="mq-select"
                        value={
                          batchMysteryId ||
                          library.find((m) => m.weekSuggestion === batchWeek)?.id ||
                          library[0]?.id ||
                          ''
                        }
                        onChange={(e) => setBatchMysteryId(e.target.value)}
                      >
                        {library
                          .filter(
                            (m) =>
                              m.seasonNumber === activeSeason.seasonNumber &&
                              (m.status === 'approved' || m.status === 'published'),
                          )
                          .sort((a, b) => a.weekSuggestion - b.weekSuggestion)
                          .map((m) => (
                            <option key={m.id} value={m.id}>
                              ሳምንት {m.weekSuggestion}፡ {m.title} ({MYSTERY_CATEGORY_LABELS[m.category]})
                            </option>
                          ))}
                      </select>
                    </div>
                  )}

                  {batchMode === 'same-for-all' && selectedBatchMystery && (
                    <div
                      className="mq-launch-preview"
                      data-testid="mq-batch-mystery-preview"
                    >
                      <div className="mq-launch-preview-meta">
                        <span>ሳምንት {batchWeek}</span>
                        <span>·</span>
                        <span>{MYSTERY_CATEGORY_LABELS[selectedBatchMystery.category]}</span>
                        <span>·</span>
                        <span>{MYSTERY_DIFFICULTY_LABELS[selectedBatchMystery.difficulty]}</span>
                        <span>·</span>
                        <span>{selectedBatchMystery.clues.length} ፍንጮች</span>
                      </div>
                      <strong>{selectedBatchMystery.title}</strong>
                      <p>{selectedBatchMystery.subtitle}</p>
                    </div>
                  )}

                  <div className="mq-actions-wrap">
                    <button
                      type="button"
                      className="mq-btn mq-btn-gold"
                      disabled={busy || activeFamiliesCount === 0}
                      data-testid="mq-launch-all-families-btn"
                      onClick={() => {
                        void runLeaderAction(async () => {
                          const res = await onLaunchAllFamilies({
                            season: activeSeason,
                            weekNumber: batchWeek,
                            meetingDate: batchDate,
                            mode: batchMode,
                            sameMysteryId:
                              batchMode === 'same-for-all'
                                ? batchMysteryId ||
                                  library.find((m) => m.weekSuggestion === batchWeek)?.id ||
                                  library[0]?.id
                                : undefined,
                            startImmediately: true,
                          })
                          if (res.launchedCount === 0) {
                            throw new Error(
                              `ለሳምንት ${batchWeek} አዲስ ጨዋታ አልተላከም (ቤተሰቦቹ ቀድመው አግኝተዋል) — ሳምንት ${batchWeek + 1}ን ይሞክሩ።`,
                            )
                          }
                          setBatchWeek((w) => Math.min(activeSeason.totalWeeks, w + 1))
                          setSubTab('sessions')
                        }, `ሳምንት ${batchWeek} ለሁሉም ቤተሰቦች ተልኳል!`)
                      }}
                    >
                      <Rocket size={16} aria-hidden="true" />
                      <span>
                        ሳምንት {batchWeek}ን ({batchMode === 'same-for-all' ? 'ተመሳሳይ ጨዋታ' : 'የተለያዩ ጨዋታዎች'})
                        ለሁሉም ላክ
                      </span>
                    </button>
                  </div>
                </section>
              )}

              {/* Single-Family Custom Override */}
              <div className="mq-grid-2">
                <section className="mq-card">
                  <h3 className="mq-card-title">
                    <CalendarPlus size={18} aria-hidden="true" />
                    <span>ለአንድ ቤተሰብ ብቻ መድብ</span>
                  </h3>

                  <div className="mq-form-row">
                    <div>
                      <label className="mq-label" htmlFor="mq-sched-family">
                        ቤተሰብ
                      </label>
                      <select
                        id="mq-sched-family"
                        className="mq-select"
                        value={selectedFamily?.id ?? ''}
                        onChange={(e) => setScheduleFamilyId(e.target.value)}
                      >
                        {families.map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.name} ({(activeMembersByFamily[f.id] ?? []).length} አባላት)
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mq-label" htmlFor="mq-sched-week">
                        ሳምንት (1–{activeSeason.totalWeeks})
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
                  </div>

                  <div className="mq-form-row">
                    <div>
                      <label className="mq-label" htmlFor="mq-sched-date">
                        ቀን
                      </label>
                      <input
                        id="mq-sched-date"
                        type="date"
                        className="mq-input"
                        value={scheduleDate}
                        onChange={(e) => setScheduleDate(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="mq-label" htmlFor="mq-sched-mystery">
                        ጨዋታ
                      </label>
                      <select
                        id="mq-sched-mystery"
                        className="mq-select"
                        value={selectedMystery?.id ?? ''}
                        onChange={(e) => setScheduleMysteryId(e.target.value)}
                      >
                        {library
                          .filter((m) => m.status === 'approved' || m.status === 'published')
                          .sort((a, b) => a.weekSuggestion - b.weekSuggestion)
                          .map((m) => {
                            const usedSet = selectedFamily
                              ? getUsedMysteryIdsForFamilySeason({
                                  familyId: selectedFamily.id,
                                  seasonId: activeSeason.id,
                                  sessions,
                                  history,
                                })
                              : new Set<string>()
                            return (
                              <option key={m.id} value={m.id}>
                                ሳምንት {m.weekSuggestion}፡ {m.title}
                                {usedSet.has(m.id) ? ' (ተጫውተዋል)' : ''}
                              </option>
                            )
                          })}
                      </select>
                    </div>
                  </div>

                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.9rem' }}>
                    <input
                      type="checkbox"
                      checked={startImmediately}
                      onChange={(e) => setStartImmediately(e.target.checked)}
                    />
                    <span>ወዲያውኑ ለተማሪዎች ክፈት</span>
                  </label>

                  {!scheduleAllocationCheck.allowed && (
                    <div className="mq-banner mq-banner-danger">
                      {scheduleAllocationCheck.reason}
                    </div>
                  )}

                  <button
                    type="button"
                    className="mq-btn mq-btn-navy"
                    disabled={busy || !scheduleAllocationCheck.allowed || !selectedFamily || !selectedMystery}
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
                            memberCode: m.memberCode ?? null,
                          })),
                        })
                        setSubTab('sessions')
                      }, `ለ${selectedFamily.name} ሳምንት ${scheduleWeek} ተመድቧል!`)
                    }}
                  >
                    <CalendarPlus size={16} aria-hidden="true" />
                    <span>ጨዋታውን መድብ</span>
                  </button>
                </section>

                {/* Live Distribution Preview */}
                <aside className="mq-card mq-card-navy">
                  <h3 className="mq-card-title">
                    <ShieldCheck size={18} aria-hidden="true" />
                    <span>የፍንጭ ስርጭት ቅድመ እይታ</span>
                  </h3>
                  {distributionPreview ? (
                    <>
                      {selectedFamilyMembers.length > 0 && (
                        <p className="mq-card-sub" style={{ marginBottom: 10, color: '#0f5132', fontWeight: 700 }}>
                          ሁሉም {selectedFamilyMembers.length} አባላት የራሳቸው ልዩ ቁራጭ አላቸው (0 ተመልካቾች)
                        </p>
                      )}
                      <ul className="mq-list">
                        {distributionPreview.assignments.map((a, idx) => (
                          <li key={`${a.clue.id}-${a.assignedMemberId ?? idx}`} className="mq-list-item">
                            <span className="mq-item-title">
                              ቁራጭ #{idx + 1} · {a.assignedMemberName}
                            </span>
                            <span className="mq-card-sub">
                              {a.clue.title} · {SUPPORT_ROLE_META[a.assignedRole].label}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </>
                  ) : (
                    <p className="mq-card-sub">ቤተሰብና ጨዋታ ሲመርጡ ስርጭቱ እዚህ ይታያል።</p>
                  )}
                </aside>
              </div>
            </div>
          )}

          {/* ================= TAB 3: CAMPUS HALL ================= */}
          {subTab === 'campus' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <section className="mq-card mq-card-gold">
                <h3 className="mq-card-title">
                  <HeartHandshake size={18} aria-hidden="true" />
                  <span>ለቤተሰቦች የመሪ ማበረታቻ ላክ</span>
                </h3>
                {onSendCampusCheer && (
                  <form
                    style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}
                    onSubmit={(e) => {
                      e.preventDefault()
                      if (!leaderCheerMessage.trim()) return
                      const targetName =
                        leaderCheerTarget === 'all'
                          ? 'ለሁሉም የፍቅር ማካፈል ቤተሰቦች'
                          : campusBoard.find((c) => c.familyId === leaderCheerTarget)?.familyName ??
                            'ቤተሰብ'
                      void runLeaderAction(async () => {
                        await onSendCampusCheer({
                          toFamilyId: leaderCheerTarget,
                          toFamilyName: targetName,
                          kind: 'cheer',
                          message: leaderCheerMessage.trim(),
                        })
                        setLeaderCheerMessage('')
                      }, 'የማበረታቻ መልእክቱ በካምፓስ አዳራሽ ተለጥፏል!')
                    }}
                  >
                    <select
                      className="mq-select"
                      style={{ width: 'auto', minWidth: 180 }}
                      value={leaderCheerTarget}
                      onChange={(e) => setLeaderCheerTarget(e.target.value)}
                    >
                      <option value="all">ለሁሉም ቤተሰቦች</option>
                      {campusBoard.map((c) => (
                        <option key={c.familyId} value={c.familyId}>
                          ለ{c.familyName}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      className="mq-input"
                      style={{ flex: '1 1 200px' }}
                      placeholder="ለቤተሰቦች የሚያበረታታ መልእክት ይጻፉ..."
                      value={leaderCheerMessage}
                      onChange={(e) => setLeaderCheerMessage(e.target.value)}
                    />
                    <button
                      type="submit"
                      className="mq-btn mq-btn-navy"
                      disabled={busy || !leaderCheerMessage.trim()}
                    >
                      <Send size={15} aria-hidden="true" />
                      <span>ላክ</span>
                    </button>
                  </form>
                )}
              </section>

              <div className="mq-campus-grid">
                {campusBoard.map((card) => (
                  <article key={card.id} className="mq-campus-card">
                    <div className="mq-list-item-header">
                      <span className="mq-item-title">{card.familyName}</span>
                      <span className="mq-item-meta">
                        {card.sharedCluesCount}/{card.totalCluesCount} ፍንጭ
                      </span>
                    </div>
                    <p className="mq-card-sub">
                      {card.activeMysteryTitle
                        ? `ሳምንት ${card.activeWeekNumber ?? 1}፡ ${card.activeMysteryTitle}`
                        : 'ገና ጨዋታ አልጀመሩም'}
                    </p>
                  </article>
                ))}
              </div>

              {campusCheers.length > 0 && (
                <section className="mq-card">
                  <h3 className="mq-card-title">የቅርብ ጊዜ የካምፓስ መልእክቶች</h3>
                  <ul className="mq-list">
                    {campusCheers.slice(0, 10).map((c) => (
                      <li key={c.id} className="mq-cheer-item">
                        <span className="mq-item-title">
                          {c.fromMemberName} ({c.fromFamilyName}) → {c.toFamilyName}
                        </span>
                        <span className="mq-prose">{c.message}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
          )}

          {/* ================= TAB 4: 52-WEEK AMHARIC LIBRARY + AI STUDIO ================= */}
          {subTab === 'library' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {/* AI Mystery Studio */}
              <section className="mq-ai-studio-card" data-testid="mq-ai-mystery-studio">
                <div>
                  <span className="mq-ai-badge">✨ AI ሚስጥር ፈጣሪ (Gemini)</span>
                  <h3>ለቤተሰባችሁ አዲስ ሚስጥር በ1 ንኪ ፍጠሩ</h3>
                  <p>
                    ርዕስና ከባድነት ይምረጡ — AI ለሁሉም አባላት የሚደርስ፣ መልሱን ሳያሾልክ የሚያጓጓ ሚስጥር ያዘጋጃል!
                  </p>
                </div>

                <div className="mq-ai-studio-grid">
                  <label className="mq-ai-studio-field">
                    <span>የሚስጥሩ ጭብጥ / ርዕስ</span>
                    <input
                      type="text"
                      value={aiTopic}
                      onChange={(e) => setAiTopic(e.target.value)}
                      placeholder="ለምሳሌ፡ የፈተና ሳምንት ጭንቀትና እውነተኛ ጓደኝነት"
                      data-testid="mq-ai-topic-input"
                    />
                  </label>
                  <label className="mq-ai-studio-field">
                    <span>ዓይነት</span>
                    <select
                      value={aiCategory}
                      onChange={(e) => setAiCategory(e.target.value as MysteryCategory)}
                    >
                      {ALL_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {MYSTERY_CATEGORY_LABELS[c]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="mq-ai-studio-field">
                    <span>የጨዋታው ከባድነት</span>
                    <select
                      value={aiDifficulty}
                      onChange={(e) => setAiDifficulty(e.target.value as MysteryDifficulty)}
                    >
                      <option value="accessible">ቀላል</option>
                      <option value="moderate">መካከለኛ (ሚዛናዊ)</option>
                      <option value="challenging">ጠለቅ ያለ</option>
                    </select>
                  </label>
                  <label className="mq-ai-studio-field">
                    <span>የአባላት ቁራጮች ብዛት ({aiFamilySize})</span>
                    <input
                      type="number"
                      min={8}
                      max={12}
                      value={aiFamilySize}
                      onChange={(e) => setAiFamilySize(Math.max(8, Math.min(12, Number(e.target.value) || 10)))}
                    />
                  </label>
                </div>

                <div className="mq-actions-wrap">
                  <button
                    type="button"
                    className="mq-btn mq-btn-gold"
                    disabled={aiForgeBusy || busy}
                    onClick={() => void handleForgeAiMystery()}
                    data-testid="mq-ai-forge-btn"
                  >
                    <Sparkles size={16} aria-hidden="true" />
                    <span>{aiForgeBusy ? 'AI ሚስጥሩን እየሠራ ነው...' : 'በAI አዲስ ሚስጥር ፍጠር'}</span>
                  </button>
                </div>

                {aiForgeError && (
                  <p className="mq-ai-error" role="alert" data-testid="mq-ai-forge-error">
                    {aiForgeError}
                  </p>
                )}

                {aiDraftPreview && (
                  <div className="mq-ai-nudge-result" data-testid="mq-ai-forge-preview">
                    <span className="mq-ai-vibe">
                      ✨ ተዘጋጅቷል · {aiDraftPreview.clues.length} ቁራጮች · ሚዛን {auditMysteryBalance(aiDraftPreview).score}/100
                    </span>
                    <p className="mq-ai-question">{aiDraftPreview.title}</p>
                    <p className="mq-ai-tip">{aiDraftPreview.briefing}</p>
                    <div className="mq-actions-wrap" style={{ marginTop: 6 }}>
                      <button
                        type="button"
                        className="mq-btn mq-btn-gold mq-btn-sm"
                        disabled={busy}
                        onClick={() =>
                          void runLeaderAction(async () => {
                            await onSaveMystery(aiDraftPreview)
                            setAiDraftPreview(null)
                          }, `“${aiDraftPreview.title}” ወደ ጨዋታዎች ቤተ-መጻሕፍት ተቀምጧል!`)
                        }
                        data-testid="mq-ai-save-btn"
                      >
                        <CheckCircle2 size={15} />
                        <span>ወደ ቤተ-መጻሕፍት አስቀምጥ</span>
                      </button>
                      <button
                        type="button"
                        className="mq-btn mq-btn-outline mq-btn-sm"
                        onClick={() => setPreviewMystery(aiDraftPreview)}
                      >
                        <Eye size={14} />
                        <span>ቅድመ እይታ</span>
                      </button>
                    </div>
                  </div>
                )}
              </section>

              <div className="mq-card">
                <div className="mq-actions-wrap" style={{ justifyContent: 'space-between' }}>
                  <div className="mq-actions-wrap" style={{ flex: '1 1 300px' }}>
                    <input
                      type="search"
                      className="mq-input"
                      style={{ flex: '1 1 200px' }}
                      placeholder="ጨዋታ ፈልግ (በርዕስ ወይም በሳምንት ቁጥር)..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                    />
                    <select
                      className="mq-select"
                      style={{ width: 'auto', minWidth: 180 }}
                      value={categoryFilter}
                      onChange={(e) => setCategoryFilter(e.target.value)}
                    >
                      <option value="all">ሁሉም ዓይነቶች</option>
                      {ALL_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {MYSTERY_CATEGORY_LABELS[cat]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <button
                    type="button"
                    className="mq-btn mq-btn-navy mq-btn-sm"
                    onClick={() => setDraftOpen((prev) => !prev)}
                  >
                    <Plus size={15} aria-hidden="true" />
                    <span>{draftOpen ? 'ዝጋ' : 'አዲስ ጨዋታ ፍጠር'}</span>
                  </button>
                </div>

                {draftOpen && (
                  <form
                    style={{ display: 'flex', flexDirection: 'column', gap: 10, paddingTop: 8 }}
                    onSubmit={(e) => {
                      e.preventDefault()
                      const options = draftOptionsRaw
                        .split('\n')
                        .map((s) => s.trim())
                        .filter(Boolean)
                      const id = `mq-s${draftSeasonNumber}-w${String(draftWeekSuggestion).padStart(2, '0')}-${Date.now().toString(36)}`
                      const candidate: MysteryDefinition = {
                        id,
                        seasonNumber: draftSeasonNumber,
                        weekSuggestion: draftWeekSuggestion,
                        version: 1,
                        status: 'published',
                        title: draftTitle.trim(),
                        subtitle: draftSubtitle.trim() || draftTitle.trim(),
                        category: draftCategory,
                        difficulty: draftDifficulty,
                        estimatedMinutes: 15,
                        setting: draftSetting.trim() || 'የጊቢ ቤተሰብ',
                        briefing: draftBriefing.trim(),
                        centralQuestion: draftQuestion.trim(),
                        clues: [
                          {
                            id: `${id}-c1`,
                            title: 'ፍንጭ 1',
                            evidenceType: 'testimony',
                            stage: 1,
                            whyItMatters: 'ለቤተሰቡ ውይይት ቁልፍ ፍንጭ ነው።',
                            content: draftClue1.trim(),
                            connectionHint: 'ከሌሎቹ ፍንጮች ጋር ይገናኛል።',
                          },
                          {
                            id: `${id}-c2`,
                            title: 'ፍንጭ 2',
                            evidenceType: 'document',
                            stage: 1,
                            whyItMatters: 'ተጠርጣሪዎችን ለመለየት ይረዳል።',
                            content: draftClue2.trim(),
                            connectionHint: 'ከፍንጭ 1 ጋር ይገናኛል።',
                          },
                          {
                            id: `${id}-c3`,
                            title: 'ፍንጭ 3',
                            evidenceType: 'observation',
                            stage: 2,
                            whyItMatters: 'ትክክለኛውን መልስ ያረጋግጣል።',
                            content: draftClue3.trim(),
                            connectionHint: 'መጨረሻ ላይ መልሱን ይቆርጣል።',
                          },
                        ],
                        fallbackClue: {
                          id: `${id}-fallback`,
                          title: 'ተጨማሪ ፍንጭ',
                          evidenceType: 'observation',
                          stage: 2,
                          whyItMatters: 'ዘግይቶ የመጣ አባልን ይረዳል።',
                          content: draftClue3.trim() || draftClue1.trim(),
                          connectionHint: 'ዋና ፍንጮችን ያረጋግጣል።',
                        },
                        investigationLeads: [
                          { id: `${id}-l1`, kind: 'event', name: 'ዋና ፍንጭ', summary: draftSubtitle.trim() || 'የጨዋታው ዋና ነጥብ', stage: 1 },
                        ],
                        stageNotes: ['ፍንጮችን ክፈቱ', 'ተወያዩ', 'አገናዝቡ', 'መልስ ላኩ'],
                        hints: [
                          { level: 1, label: 'ቀላል ጠቋሚ', text: 'ፍንጮቹን አነጻጽሩ።', disclosureNote: 'ነጥብ አይቀንስም።' },
                          { level: 2, label: 'ጠንከር ያለ ፍንጭ', text: 'ፍንጭ 1 እና 2ን አገናኙ።', disclosureNote: 'ነጥብ አይቀንስም።' },
                          { level: 3, label: 'ቁልፍ ፍንጭ', text: `መልሱ ${draftCorrectAnswer.trim()} አካባቢ ነው።`, disclosureNote: 'ነጥብ አይቀንስም።' },
                        ],
                        answer: {
                          mode: draftAnswerMode,
                          prompt: draftQuestion.trim(),
                          options,
                          correctAnswer: draftCorrectAnswer.trim(),
                          acceptedAlternatives: [],
                        },
                        solution: {
                          correctAnswerDisplay: draftCorrectAnswer.trim(),
                          fullReasoning: draftReasoning.trim(),
                          clueConnections: [
                            { clueId: `${id}-c1`, clueTitle: 'ፍንጭ 1', howItConnects: 'ዋናውን ፍንጭ ይሰጣል።' },
                            { clueId: `${id}-c2`, clueTitle: 'ፍንጭ 2', howItConnects: 'መልሱን ያረጋግጣል።' },
                          ],
                          scriptureReferences: [],
                          keyLessons: ['በአንድነት መወያየት መልካም ነው።'],
                          discussionPrompts: [draftPrompt.trim() || 'ከዛሬው ጨዋታ ምን ተማርን?'],
                        },
                      }
                      const validation = validateMysteryDefinition(candidate, { existingMysteries: library })
                      if (!validation.valid) {
                        setNotice({
                          kind: 'error',
                          text: validation.issues.map((i) => i.message).join(' '),
                        })
                        return
                      }
                      void runLeaderAction(async () => {
                        await onSaveMystery(candidate)
                        setDraftOpen(false)
                        setDraftTitle('')
                        setDraftBriefing('')
                        setDraftQuestion('')
                      }, 'አዲሱ ጨዋታ ተመዝግቧል!')
                    }}
                  >
                    <hr className="mq-divider" />
                    <div className="mq-form-row">
                      <input className="mq-input" placeholder="የጨዋታው ርዕስ" value={draftTitle} onChange={(e) => setDraftTitle(e.target.value)} required />
                      <input className="mq-input" placeholder="አጭር ንዑስ ርዕስ" value={draftSubtitle} onChange={(e) => setDraftSubtitle(e.target.value)} />
                    </div>
                    <div className="mq-form-row">
                      <select className="mq-select" value={draftCategory} onChange={(e) => setDraftCategory(e.target.value as MysteryCategory)}>
                        {ALL_CATEGORIES.map((c) => <option key={c} value={c}>{MYSTERY_CATEGORY_LABELS[c]}</option>)}
                      </select>
                      <select className="mq-select" value={draftDifficulty} onChange={(e) => setDraftDifficulty(e.target.value as MysteryDifficulty)}>
                        <option value="accessible">ቀላል</option>
                        <option value="moderate">መካከለኛ</option>
                        <option value="challenging">ፈታኝ</option>
                      </select>
                    </div>
                    <div className="mq-form-row">
                      <input type="number" className="mq-input" value={draftSeasonNumber} onChange={(e) => setDraftSeasonNumber(Number(e.target.value) || 2)} placeholder="ምዕራፍ" />
                      <input type="number" className="mq-input" value={draftWeekSuggestion} onChange={(e) => setDraftWeekSuggestion(Number(e.target.value) || 1)} placeholder="ሳምንት" />
                    </div>
                    <input className="mq-input" placeholder="ቦታ (ለምሳሌ፡ የጊቢ ካፌ)" value={draftSetting} onChange={(e) => setDraftSetting(e.target.value)} />
                    <textarea className="mq-textarea" placeholder="አጭር ታሪክ (ቢያንስ 40 ፊደላት)" value={draftBriefing} onChange={(e) => setDraftBriefing(e.target.value)} required />
                    <input className="mq-input" placeholder="ዋናው ጥያቄ" value={draftQuestion} onChange={(e) => setDraftQuestion(e.target.value)} required />
                    <input className="mq-input" placeholder="ፍንጭ 1 (ቢያንስ 20 ፊደላት)" value={draftClue1} onChange={(e) => setDraftClue1(e.target.value)} required />
                    <input className="mq-input" placeholder="ፍንጭ 2 (ቢያንስ 20 ፊደላት)" value={draftClue2} onChange={(e) => setDraftClue2(e.target.value)} required />
                    <input className="mq-input" placeholder="ፍንጭ 3 (ቢያንስ 20 ፊደላት)" value={draftClue3} onChange={(e) => setDraftClue3(e.target.value)} required />
                    <textarea className="mq-textarea" placeholder="አማራጮች (በየመስመሩ አንድ)" value={draftOptionsRaw} onChange={(e) => setDraftOptionsRaw(e.target.value)} />
                    <input className="mq-input" placeholder="ትክክለኛው መልስ (ከአማራጮቹ አንዱ)" value={draftCorrectAnswer} onChange={(e) => setDraftCorrectAnswer(e.target.value)} required />
                    <textarea className="mq-textarea" placeholder="የመልሱ አጭር ማብራሪያ (ቢያንስ 40 ፊደላት)" value={draftReasoning} onChange={(e) => setDraftReasoning(e.target.value)} required />
                    <input className="mq-input" placeholder="የውይይት ጥያቄ" value={draftPrompt} onChange={(e) => setDraftPrompt(e.target.value)} />
                    <button type="submit" className="mq-btn mq-btn-gold" disabled={busy}>
                      <span>ጨዋታውን አስቀምጥ</span>
                    </button>
                  </form>
                )}
              </div>

              <div className="mq-leader-grid">
                {filteredLibrary.map((m) => {
                  const balance = auditMysteryBalance(m)
                  const aiAudit = aiAuditsById[m.id]
                  return (
                    <article key={m.id} className="mq-card">
                      <div className="mq-list-item-header">
                        <span className="mq-item-title">
                          ሳምንት {m.weekSuggestion} · {m.title}
                        </span>
                        <span className={`mq-balance-pill mq-balance-${balance.zone}`}>
                          {balance.score}/100 · {balance.zoneLabel}
                        </span>
                      </div>
                      <p className="mq-card-sub">
                        {MYSTERY_CATEGORY_LABELS[m.category]} · {MYSTERY_DIFFICULTY_LABELS[m.difficulty]} ·{' '}
                        {m.clues.length} ቁራጮች · {CONTENT_STATUS_LABELS[m.status]}
                      </p>
                      <p className="mq-prose">{m.subtitle}</p>
                      {aiAudit && (
                        <div className="mq-ai-audit-box" data-testid={`mq-ai-audit-${m.id}`}>
                          <strong>
                            ✨ AI ፍተሻ፡ {aiAudit.score}/100 ({aiAudit.difficultyLabel})
                          </strong>
                          <span>{aiAudit.verdict}</span>
                          {aiAudit.spoilerWarnings.length > 0 && (
                            <span>⚠️ {aiAudit.spoilerWarnings.join(' · ')}</span>
                          )}
                        </div>
                      )}
                      <div className="mq-actions-wrap">
                        <button
                          type="button"
                          className="mq-btn mq-btn-outline mq-btn-sm"
                          onClick={() => setPreviewMystery(m)}
                          data-testid={`mq-preview-${m.id}`}
                        >
                          <Eye size={14} aria-hidden="true" />
                          <span>እንደ አባል እይ</span>
                        </button>
                        <button
                          type="button"
                          className="mq-btn mq-btn-outline mq-btn-sm"
                          disabled={aiAuditingId === m.id}
                          onClick={() => void handleAuditMysteryWithAi(m)}
                          data-testid={`mq-ai-audit-btn-${m.id}`}
                        >
                          <Sparkles size={14} aria-hidden="true" />
                          <span>{aiAuditingId === m.id ? 'እየፈተሸ...' : 'በAI ሚዛን ፈትሽ'}</span>
                        </button>
                        {m.status !== 'archived' && (
                          <button
                            type="button"
                            className="mq-btn mq-btn-outline mq-btn-sm"
                            disabled={busy}
                            onClick={() =>
                              void runLeaderAction(
                                () => onUpdateMysteryStatus(m.id, 'archived'),
                                `“${m.title}” በማህደር ተቀምጧል።`,
                              )
                            }
                          >
                            <Archive size={14} aria-hidden="true" />
                            <span>አስቀምጥ</span>
                          </button>
                        )}
                      </div>
                    </article>
                  )
                })}
              </div>
            </div>
          )}

          {/* ================= TAB 5: SEASONS & HISTORY ================= */}
          {subTab === 'seasons' && (
            <div className="mq-grid-2">
              <section className="mq-card">
                <h3 className="mq-card-title">
                  <Layers size={18} aria-hidden="true" />
                  <span>ምዕራፎች ({seasons.length})</span>
                </h3>
                <ul className="mq-list">
                  {seasons.map((s) => (
                    <li key={s.id} className="mq-list-item">
                      <span className="mq-item-title">{s.name}</span>
                      <span className="mq-card-sub">
                        {s.totalWeeks} ሳምንታት · ጅማሬ {s.startDate}
                      </span>
                    </li>
                  ))}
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
                        description: newSeasonDesc.trim(),
                        totalWeeks: newSeasonWeeks,
                        startDate: newSeasonStart,
                      })
                      setNewSeasonName('')
                      setNewSeasonDesc('')
                      setNewSeasonNumber((n) => n + 1)
                    }, 'አዲሱ ምዕራፍ ተፈጥሯል!')
                  }}
                >
                  <span className="mq-item-title">አዲስ ምዕራፍ ፍጠር</span>
                  <input
                    className="mq-input"
                    placeholder="የምዕራፉ ስም (ለምሳሌ፡ ምዕራፍ 2 — 2019 ዓ.ም.)"
                    value={newSeasonName}
                    onChange={(e) => setNewSeasonName(e.target.value)}
                    required
                  />
                  <div className="mq-form-row">
                    <input
                      type="number"
                      className="mq-input"
                      value={newSeasonWeeks}
                      onChange={(e) => setNewSeasonWeeks(Number(e.target.value) || 52)}
                      placeholder="ሳምንታት"
                    />
                    <input
                      type="date"
                      className="mq-input"
                      value={newSeasonStart}
                      onChange={(e) => setNewSeasonStart(e.target.value)}
                    />
                  </div>
                  <button type="submit" className="mq-btn mq-btn-navy" disabled={busy}>
                    <Plus size={15} aria-hidden="true" />
                    <span>ምዕራፍ ፍጠር</span>
                  </button>
                </form>
              </section>

              <section className="mq-card">
                <h3 className="mq-card-title">
                  <CheckCircle2 size={18} aria-hidden="true" />
                  <span>የተጠናቀቁ ጨዋታዎች ታሪክ ({history.length})</span>
                </h3>
                {history.length === 0 ? (
                  <p className="mq-card-sub">ገና የተመዘገበ ታሪክ የለም።</p>
                ) : (
                  <ul className="mq-list">
                    {history.map((h) => (
                      <li key={h.id} className="mq-list-item">
                        <span className="mq-item-title">
                          {h.familyName} · ሳምንት {h.weekNumber} · {h.mysteryTitle}
                        </span>
                        <span className="mq-card-sub">
                          {h.isCorrect ? '✓ በትክክል ተፈታ' : 'ተጠናቋል'} · {h.hintsUsed} ፍንጭ
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
