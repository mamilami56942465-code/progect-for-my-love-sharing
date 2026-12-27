import { useEffect, useMemo, useRef, useState } from 'react'
import type { LeaderWorkspaceData, MemberCodePortalDoc } from '../firebase/types'
import { todayAddisIsoDate } from '../data/dateUtils'
import { LOVE_SHARE_2019_GROUPS } from '../data/loveShare2019Directory'
import {
  allocateNextMemberCode,
  computeMemberPortalSnapshot,
  LOVE_SHARE_2019_CODE_MAP,
  resolveMemberCode,
} from '../data/memberCodeModel'
import { buildWorkspaceMemberIdGroups } from '../data/memberIdDocument'
import { LeaderShell, type LeaderTab } from './LeaderShell'
import { LeaderOverviewView } from './LeaderOverviewView'
import { LeaderMembersView } from './LeaderMembersView'
import { LeaderFamiliesView } from './LeaderFamiliesView'
import { LeaderActivitiesView } from './LeaderActivitiesView'
import { LeaderContinuityView } from './LeaderContinuityView'
import { CodeMemberProfileView } from './MemberPortalView'
import { AccessPendingScreen } from './AuthScreen'
import { FIREBASE_DATABASE_ID, FIREBASE_PROJECT_ID } from '../firebase/config'
import { DEFAULT_SEASON_1_SEED, SEASON_1_MYSTERIES } from '../mysteryQuest/catalog'
import {
  buildFrozenBriefingSnapshot,
  buildLateEntryClueAssignment,
  distributeCluesAndRoles,
  normalizeMysteryAnswer,
  reassignAbsentMemberClue,
  selectNextUnusedMysteryForFamily,
} from '../mysteryQuest/engine'
import { MysteryQuestEntryCard } from '../mysteryQuest/components/MysteryQuestEntryCard'
import { MysteryQuestLeaderView } from '../mysteryQuest/components/MysteryQuestLeaderView'
import { MysteryQuestMemberHub, type HubTab } from '../mysteryQuest/components/MysteryQuestMemberHub'
import type {
  MysteryCampusCheerDoc,
  MysteryCampusFamilyCardDoc,
  MysteryClueAssignmentDoc,
  MysteryContributionDoc,
  MysteryDefinition,
  MysteryHistoryDoc,
  MysteryOfficialSubmissionDoc,
  MysterySeasonDoc,
  MysterySessionDoc,
  MysterySolutionDoc,
} from '../mysteryQuest/types'

export type PreviewRole = 'leader' | 'parent' | 'member-parent' | 'member' | 'unassigned' | 'pending'

function buildLoveSharePreviewWorkspace(): LeaderWorkspaceData {
  const now = '2026-10-12T08:00:00.000Z'
  const families = LOVE_SHARE_2019_GROUPS.map((g) => ({
    id: g.id,
    name: g.name,
    status: 'active' as const,
    version: 1,
    createdAt: now,
    updatedAt: now,
    updatedBy: 'preview-leader',
  }))
  const parentAssignments = LOVE_SHARE_2019_GROUPS.flatMap((g) =>
    g.parents.map((p) => ({
      id: p.id,
      familyId: g.id,
      memberId: p.memberId,
      parentUserId: null,
      parentName: p.parentName,
      role: p.role,
      status: 'current' as const,
      assignedAt: now,
      assignedBy: 'preview-leader',
      endedAt: null,
      endedBy: null,
    })),
  )
  const members = LOVE_SHARE_2019_GROUPS.flatMap((g) =>
    g.members.map((m) => ({
      id: m.id,
      fullName: m.fullName,
      status: 'active' as const,
      familyId: g.id,
      memberCode: LOVE_SHARE_2019_CODE_MAP[m.id] ?? null,
      photoDataUrl: null,
      version: 1,
      createdAt: now,
      updatedAt: now,
      updatedBy: 'preview-leader',
    })),
  )
  const memberPrivateMap: Record<string, string> = {}
  for (const g of LOVE_SHARE_2019_GROUPS) {
    for (const m of g.members) {
      if (m.phoneNumber) memberPrivateMap[m.id] = m.phoneNumber
    }
  }

  const g1 = LOVE_SHARE_2019_GROUPS[0]
  const todayIso = todayAddisIsoDate()
  const addDays = (days: number): string => {
    const [y, m, d] = todayIso.split('-').map(Number)
    const dt = new Date(Date.UTC(y, m - 1, d + days))
    return dt.toISOString().slice(0, 10)
  }

  return {
    members,
    memberPrivateMap,
    families,
    parentAssignments,
    memberAssignmentHistory: [],
    parentAssignmentHistory: [],
    competitionPolicies: [],
    semesters: [
      {
        id: 'sem-love-share-2019',
        name: 'Love Share 2019',
        startDate: '2026-09-14',
        endDate: null,
        status: 'active',
        policyId: null,
        policyVersion: null,
        policySnapshot: null,
        startedAt: now,
        closedAt: null,
        finalFamilySnapshots: null,
        recognitionRecords: [],
        createdBy: 'preview-leader',
      },
    ],
    activities: [
      {
        id: 'act-weekly-1',
        name: 'Weekly Fellowship & Worship',
        description:
          'Main Hall B at 4:00 PM. We will share weekly updates, pray for upcoming exams, and review our family outreach teams.',
        category: 'department-program',
        date: addDays(2),
        time: '16:00',
        semesterId: 'sem-love-share-2019',
        familyId: null,
        participationRequirement: 'expected',
        createdAt: now,
        createdBy: 'preview-leader',
      },
      {
        id: 'act-g1-meet',
        name: 'Group 1 Prayer & Sharing',
        description:
          'Meet near the green lawn behind Block 4. Bring one encouragement note to exchange with a family member.',
        category: 'family-meeting',
        date: addDays(4),
        time: '17:30',
        semesterId: 'sem-love-share-2019',
        familyId: g1.id,
        participationRequirement: 'expected',
        createdAt: now,
        createdBy: 'preview-leader',
      },
      {
        id: 'act-care-visit',
        name: 'Campus Hospitality Visit',
        description:
          'Welcome freshmen dorms together as teams. Meet at the main gate 15 minutes early.',
        category: 'service-teamwork',
        date: addDays(-3),
        time: '15:00',
        semesterId: 'sem-love-share-2019',
        familyId: null,
        participationRequirement: 'optional',
        createdAt: now,
        createdBy: 'preview-leader',
      },
    ],
    participationRecords: [
      {
        id: 'part-1',
        activityId: 'act-care-visit',
        semesterId: 'sem-love-share-2019',
        memberId: g1.members[1].id,
        memberName: g1.members[1].fullName,
        familyIdAtTime: g1.id,
        status: 'participated-on-time',
        recordedAt: now,
        recordedBy: 'preview-leader',
        recordedByName: 'Admin',
        revisions: [],
      },
    ],
    pointTransactions: [],
    users: [
      {
        uid: 'preview-leader',
        email: 'admin@preview.local',
        displayName: 'Department Admin',
        status: 'active',
        isLeader: true,
        memberId: null,
        memberFamilyId: null,
        parentFamilyIds: [],
        claimedInvitationId: null,
        createdAt: now,
        updatedAt: now,
      },
    ],
    invitations: [],
    auditLogs: [
      {
        id: 'log-1',
        actorUid: 'preview-leader',
        actorEmail: 'admin@preview.local',
        action: 'directory.synced',
        targetCollection: 'families',
        targetId: 'love-share-2019',
        summary: `Synced ${members.length} members across ${families.length} families`,
        createdAt: now,
      },
    ],
  }
}

export function PreviewWorkbench({ role }: { role: PreviewRole }) {
  const initialData = useMemo<LeaderWorkspaceData>(() => buildLoveSharePreviewWorkspace(), [])
  const [workspace, setWorkspace] = useState<LeaderWorkspaceData>(initialData)
  const workspaceRef = useRef(workspace)
  useEffect(() => {
    workspaceRef.current = workspace
  }, [workspace])
  const [activeTab, setActiveTab] = useState<LeaderTab>('overview')
  const [feedback, setFeedback] = useState('')
  const [previewPhoto, setPreviewPhoto] = useState<string | null>(null)
  const [memberQuestOpen, setMemberQuestOpen] = useState(false)
  const [memberQuestInitialTab, setMemberQuestInitialTab] = useState<HubTab | undefined>(undefined)

  // Deterministic preview state for Family Mystery Quest (all 52 Season 1 mysteries)
  const [mqSeasons, setMqSeasons] = useState<MysterySeasonDoc[]>([DEFAULT_SEASON_1_SEED])
  const [mqLibrary, setMqLibrary] = useState<MysteryDefinition[]>(() => [...SEASON_1_MYSTERIES])

  const initialMqBundle = useMemo(() => {
    const fam = initialData.families[0]
    const famMembers = initialData.members.filter((m) => m.familyId === fam.id)
    const week1 = SEASON_1_MYSTERIES[0]
    const activeWeekNumber = 2
    const activeMystery =
      SEASON_1_MYSTERIES.find((m) => m.weekSuggestion === activeWeekNumber) ?? SEASON_1_MYSTERIES[0]
    const nowIso = '2026-10-19T08:00:00.000Z'
    const plan = distributeCluesAndRoles({
      clues: activeMystery.clues,
      participants: famMembers.map((m) => ({ memberId: m.id, fullName: m.fullName })),
      weekNumber: activeWeekNumber,
      extraContext: {
        fallbackClue: activeMystery.fallbackClue,
        investigationLeads: activeMystery.investigationLeads,
        stageNotes: activeMystery.stageNotes,
        setting: activeMystery.setting,
        centralQuestion: activeMystery.centralQuestion,
      },
    })
    const viewerMember = initialData.members[1]
    const session: MysterySessionDoc = {
      id: 'mqs_preview_w2',
      seasonId: DEFAULT_SEASON_1_SEED.id,
      seasonNumber: 1,
      weekNumber: activeWeekNumber,
      mysteryId: activeMystery.id,
      contentVersion: activeMystery.version,
      familyId: fam.id,
      familyName: fam.name,
      meetingDate: todayAddisIsoDate(),
      status: 'active',
      currentStage: 1,
      unlockedHintLevel: 0,
      representativeMemberId: viewerMember.id,
      representativeName: viewerMember.fullName,
      participantMemberIds: famMembers.map((m) => m.id),
      totalCluesCount: plan.assignments.length,
      sharedCluesCount: 0,
      answerSalt: 'preview-salt',
      acceptedAnswerHashes: [],
      briefingSnapshot: buildFrozenBriefingSnapshot(activeMystery),
      submittedAt: null,
      submittedByUid: null,
      submittedByName: null,
      submittedAnswerDisplay: null,
      submittedExplanation: null,
      isCorrect: null,
      revealedAt: null,
      completedAt: null,
      createdAt: nowIso,
      createdBy: 'preview-leader',
      updatedAt: nowIso,
    }
    const clues: MysteryClueAssignmentDoc[] = plan.assignments.map((item, idx) => ({
      id: `clue_${idx + 1}`,
      sessionId: session.id,
      familyId: fam.id,
      clueId: item.clue.id,
      title: item.clue.title,
      evidenceType: item.clue.evidenceType,
      stage: item.clue.stage,
      whyItMatters: item.clue.whyItMatters,
      content: item.clue.content,
      assignedMemberId: item.assignedMemberId,
      assignedMemberName: item.assignedMemberName,
      assignedRole: item.assignedRole,
      isFallbackClue: false,
      isSharedWithFamily: false,
      discussed: false,
      sharedNote: '',
      updatedAt: nowIso,
    }))
    const solution: MysterySolutionDoc = {
      sessionId: session.id,
      familyId: fam.id,
      mysteryId: activeMystery.id,
      contentVersion: activeMystery.version,
      solution: activeMystery.solution,
      createdAt: nowIso,
    }
    const priorHistory: MysteryHistoryDoc[] = [
      {
        id: 'mqh_preview_w1',
        sessionId: 'mqs_preview_w1',
        seasonId: DEFAULT_SEASON_1_SEED.id,
        seasonNumber: 1,
        weekNumber: 1,
        mysteryId: week1.id,
        mysteryTitle: week1.title,
        category: week1.category,
        contentVersion: week1.version,
        familyId: fam.id,
        familyName: fam.name,
        meetingDate: '2026-10-12',
        isCorrect: true,
        hintsUsed: 1,
        participantCount: famMembers.length,
        cluesSharedCount: famMembers.length,
        submittedAnswerDisplay: week1.answer.correctAnswer,
        correctAnswerDisplay: week1.answer.correctAnswer,
        completedAt: '2026-10-12T18:30:00.000Z',
      },
      {
        id: 'mqh_preview_pilot',
        sessionId: 'mqs_preview_pilot',
        seasonId: 'season-0',
        seasonNumber: 0,
        weekNumber: 1,
        mysteryId: 'pilot-welcome',
        mysteryTitle: 'የሙከራ ጨዋታ፡ የተጋራው ፋኖስ',
        category: 'everyday-christian-values',
        contentVersion: 1,
        familyId: fam.id,
        familyName: fam.name,
        meetingDate: '2026-10-05',
        isCorrect: true,
        hintsUsed: 1,
        participantCount: famMembers.length,
        cluesSharedCount: 4,
        submittedAnswerDisplay: 'በሦስቱም የዶርም ጠረጴዛዎች ላይ የተጋራ እንግዳ ተቀባይነት',
        correctAnswerDisplay: 'በሦስቱም የዶርም ጠረጴዛዎች ላይ የተጋራ እንግዳ ተቀባይነት',
        completedAt: '2026-10-05T18:30:00.000Z',
      },
    ]
    const campusBoard: MysteryCampusFamilyCardDoc[] = initialData.families.map((f, idx) => {
      const mForFam = idx === 0 ? activeMystery : (SEASON_1_MYSTERIES[idx % 3] ?? activeMystery)
      const isGroup1 = idx === 0
      const isSolvedDemo = idx === 1
      return {
        id: f.id,
        familyId: f.id,
        familyName: f.name,
        activeSessionId: isGroup1 ? session.id : `mqs_preview_f${idx + 1}`,
        activeWeekNumber: activeWeekNumber,
        activeMysteryTitle: mForFam.title,
        activeCategory: mForFam.category,
        status: isSolvedDemo ? 'completed' : 'active',
        currentStage: isSolvedDemo ? 4 : isGroup1 ? 1 : ((idx % 3) + 1 as 1 | 2 | 3),
        sharedCluesCount: isSolvedDemo ? 4 : isGroup1 ? 0 : Math.min(4, idx + 1),
        totalCluesCount: 4,
        solvedCount: isSolvedDemo ? 2 : isGroup1 ? 1 : idx % 2,
        lastSolvedTitle: isSolvedDemo ? mForFam.title : isGroup1 ? week1.title : null,
        cheerCount: 3 + (idx % 4),
        updatedAt: nowIso,
      }
    })
    const campusCheers: MysteryCampusCheerDoc[] = [
      {
        id: 'cheer_preview_1',
        fromFamilyId: initialData.families[1]?.id ?? 'group-2',
        fromFamilyName: initialData.families[1]?.name ?? 'Group 2',
        fromMemberId: null,
        fromMemberName: 'የቡድን 2 ቤተሰብ',
        toFamilyId: 'all',
        toFamilyName: 'ለሁሉም የፍቅር ማካፈል ቤተሰቦች',
        kind: 'celebration',
        message: 'ቡድን 2 የሳምንት 1 ሚስጥርን ከእራት በኋላ አብረን ፈታነው (መልሱን ሳንናገር 😉)! ለሳምንት 2 ዝግጁ ነን!',
        createdAt: '2026-10-12T17:15:00.000Z',
      },
      {
        id: 'cheer_preview_2',
        fromFamilyId: 'department',
        fromFamilyName: 'ፍቅር ማካፈል ዲፓርትመንት',
        fromMemberId: null,
        fromMemberName: 'የዲፓርትመንት መሪ',
        toFamilyId: 'all',
        toFamilyName: 'ለሁሉም የፍቅር ማካፈል ቤተሰቦች',
        kind: 'prayer',
        message: 'እግዚአብሔር የሳምንቱን የቤተሰብ ሕብረታችንን በሳቅ፣ በመደማመጥ እና በጥልቅ ፍቅር ይባርክ!',
        createdAt: '2026-10-12T15:00:00.000Z',
      },
    ]
    return {
      session,
      clues,
      solution,
      priorHistory,
      campusBoard,
      campusCheers,
      canonicalAnswer: activeMystery.answer.correctAnswer,
    }
  }, [initialData])

  const [mqSessions, setMqSessions] = useState<MysterySessionDoc[]>([initialMqBundle.session])
  const [mqCluesBySession, setMqCluesBySession] = useState<Record<string, MysteryClueAssignmentDoc[]>>({
    [initialMqBundle.session.id]: initialMqBundle.clues,
  })
  const [mqContributions, setMqContributions] = useState<MysteryContributionDoc[]>([])
  const [mqSubmission, setMqSubmission] = useState<MysteryOfficialSubmissionDoc | null>(null)
  const [mqSolutionsBySession, setMqSolutionsBySession] = useState<Record<string, MysterySolutionDoc>>({
    [initialMqBundle.session.id]: initialMqBundle.solution,
  })
  const [mqHistory, setMqHistory] = useState<MysteryHistoryDoc[]>(initialMqBundle.priorHistory)
  const [mqCampusBoard, setMqCampusBoard] = useState<MysteryCampusFamilyCardDoc[]>(
    initialMqBundle.campusBoard,
  )
  const [mqCampusCheers, setMqCampusCheers] = useState<MysteryCampusCheerDoc[]>(
    initialMqBundle.campusCheers,
  )

  if (role === 'pending') {
    return (
      <AccessPendingScreen
        email="new-admin@preview.local"
        emailVerified={true}
        profile={null}
        onClaimInvitation={async () => {}}
        onSignOut={async () => {}}
      />
    )
  }

  if (role !== 'leader') {
    const isParentPreview = role === 'parent' || role === 'member-parent'
    const member = isParentPreview
      ? workspace.members.find((m) => m.id === 'ls2019-mem-p1-1') ?? workspace.members[0]
      : workspace.members[1]
    const portalSnapshot: MemberCodePortalDoc = computeMemberPortalSnapshot({
      member,
      code: member.memberCode ?? (isParentPreview ? '180' : '102'),
      existingPhotoDataUrl: previewPhoto,
      families: workspace.families,
      members: workspace.members,
      parentAssignments: workspace.parentAssignments,
      memberPrivateMap: workspace.memberPrivateMap,
      activities: workspace.activities,
      participationRecords: workspace.participationRecords,
      pointTransactions: workspace.pointTransactions,
      activeSemesterId: workspace.semesters[0]?.id ?? null,
      approvedPolicy: null,
    })
    const activeSession = mqSessions[0] ?? null
    const activeClues = activeSession ? mqCluesBySession[activeSession.id] ?? [] : []
    const activeSolution =
      activeSession &&
      (activeSession.status === 'submitted' ||
        activeSession.status === 'revealed' ||
        activeSession.status === 'completed')
        ? mqSolutionsBySession[activeSession.id] ?? null
        : null

    return (
      <CodeMemberProfileView
        portal={portalSnapshot}
        onUpdatePhoto={async (url) => setPreviewPhoto(url)}
        onSignOut={() => {}}
        mysteryEntrySlot={
          <MysteryQuestEntryCard
            familyName={portalSnapshot.familyName ?? 'Group 1'}
            activeSession={activeSession}
            completedCount={mqHistory.length}
            campusBoard={mqCampusBoard}
            campusCheers={mqCampusCheers}
            onOpenQuest={() => {
              setMemberQuestInitialTab(undefined)
              setMemberQuestOpen(true)
            }}
            onOpenCampusHall={() => {
              setMemberQuestInitialTab('campus')
              setMemberQuestOpen(true)
            }}
          />
        }
        mysteryFullView={
          memberQuestOpen ? (
            <MysteryQuestMemberHub
              familyId={portalSnapshot.familyId ?? 'group-1'}
              familyName={portalSnapshot.familyName ?? 'Group 1'}
              viewerMemberId={member.id}
              viewerMemberCode={portalSnapshot.code}
              viewerName={member.fullName}
              viewerIsFamilyParent={portalSnapshot.isFamilyParent === true}
              viewerIsLeader={false}
              familyMembers={portalSnapshot.familyMembers}
              initialTab={memberQuestInitialTab}
              session={activeSession}
              clues={activeClues}
              contributions={mqContributions}
              submission={mqSubmission}
              solution={activeSolution}
              history={mqHistory}
              campusBoard={mqCampusBoard}
              campusCheers={mqCampusCheers}
              onBack={() => setMemberQuestOpen(false)}
              onShareClue={async (clueId, sharedNote, discussed) => {
                if (!activeSession) return
                setMqCluesBySession((prev) => {
                  const list = prev[activeSession.id] ?? []
                  const target = list.find((c) => c.id === clueId)
                  const newlyShared = target && !target.isSharedWithFamily
                  if (newlyShared) {
                    setMqSessions((sPrev) =>
                      sPrev.map((s) =>
                        s.id === activeSession.id
                          ? { ...s, sharedCluesCount: s.sharedCluesCount + 1 }
                          : s,
                      ),
                    )
                  }
                  return {
                    ...prev,
                    [activeSession.id]: list.map((c) =>
                      c.id === clueId
                        ? { ...c, isSharedWithFamily: true, discussed, sharedNote }
                        : c,
                    ),
                  }
                })
              }}
              onAddContribution={async (payload) => {
                if (!activeSession) return
                setMqContributions((prev) => [
                  ...prev,
                  {
                    id: `contrib_${Date.now()}`,
                    sessionId: activeSession.id,
                    familyId: activeSession.familyId,
                    authorUid: 'preview-member',
                    authorMemberId: member.id,
                    authorName: member.fullName,
                    ...payload,
                    createdAt: new Date().toISOString(),
                  },
                ])
              }}
              onAdvanceStage={async (nextStage) => {
                if (!activeSession) return
                setMqSessions((prev) =>
                  prev.map((s) =>
                    s.id === activeSession.id ? { ...s, currentStage: nextStage } : s,
                  ),
                )
              }}
              onUnlockHint={async (nextLevel) => {
                if (!activeSession) return
                setMqSessions((prev) =>
                  prev.map((s) =>
                    s.id === activeSession.id ? { ...s, unlockedHintLevel: nextLevel } : s,
                  ),
                )
              }}
              onSubmitOfficialAnswer={async ({ rawAnswer, displayAnswer, reasoningNote }) => {
                if (!activeSession || mqSubmission) return
                const matchedMystery = mqLibrary.find((m) => m.id === activeSession.mysteryId)
                const accepted = [
                  matchedMystery?.answer.correctAnswer ?? initialMqBundle.canonicalAnswer,
                  ...(matchedMystery?.answer.acceptedAlternatives ?? []),
                ].map(normalizeMysteryAnswer)
                const isCorrect = accepted.includes(normalizeMysteryAnswer(rawAnswer))
                const nowIso = new Date().toISOString()
                setMqSubmission({
                  id: 'official',
                  sessionId: activeSession.id,
                  familyId: activeSession.familyId,
                  seasonId: activeSession.seasonId,
                  mysteryId: activeSession.mysteryId,
                  contentVersion: activeSession.contentVersion,
                  submittedByUid: 'preview-member',
                  submittedByMemberId: member.id,
                  submittedByName: member.fullName,
                  answerNormalized: normalizeMysteryAnswer(rawAnswer),
                  answerDisplay: displayAnswer,
                  reasoningNote,
                  hintsUsed: activeSession.unlockedHintLevel,
                  isCorrect,
                  submittedAt: nowIso,
                })
                setMqSessions((prev) =>
                  prev.map((s) =>
                    s.id === activeSession.id
                      ? {
                          ...s,
                          status: 'revealed',
                          submittedAt: nowIso,
                          revealedAt: nowIso,
                          submittedByName: member.fullName,
                          submittedAnswerDisplay: displayAnswer,
                          submittedExplanation: reasoningNote,
                          isCorrect,
                        }
                      : s,
                  ),
                )
              }}
              onCompleteSession={async () => {
                if (!activeSession) return
                const nowIso = new Date().toISOString()
                const sol = mqSolutionsBySession[activeSession.id]
                setMqHistory((prev) => [
                  {
                    id: activeSession.id,
                    sessionId: activeSession.id,
                    seasonId: activeSession.seasonId,
                    seasonNumber: activeSession.seasonNumber,
                    weekNumber: activeSession.weekNumber,
                    mysteryId: activeSession.mysteryId,
                    mysteryTitle: activeSession.briefingSnapshot.title,
                    category: activeSession.briefingSnapshot.category,
                    contentVersion: activeSession.contentVersion,
                    familyId: activeSession.familyId,
                    familyName: activeSession.familyName,
                    meetingDate: activeSession.meetingDate,
                    isCorrect: Boolean(activeSession.isCorrect),
                    hintsUsed: activeSession.unlockedHintLevel,
                    participantCount: activeSession.participantMemberIds.length,
                    cluesSharedCount: activeSession.sharedCluesCount,
                    submittedAnswerDisplay: activeSession.submittedAnswerDisplay ?? 'Completed',
                    correctAnswerDisplay: sol?.solution.correctAnswerDisplay ?? 'Official Solution',
                    completedAt: nowIso,
                  },
                  ...prev,
                ])
                setMqSessions((prev) =>
                  prev.map((s) =>
                    s.id === activeSession.id
                      ? { ...s, status: 'completed', completedAt: nowIso }
                      : s,
                  ),
                )
              }}
              onSendCampusCheer={async ({ toFamilyId, toFamilyName, kind, message }) => {
                const nowIso = new Date().toISOString()
                setMqCampusCheers((prev) => [
                  {
                    id: `cheer_${Date.now()}`,
                    fromFamilyId: portalSnapshot.familyId ?? 'group-1',
                    fromFamilyName: portalSnapshot.familyName ?? 'Group 1',
                    fromMemberId: member.id,
                    fromMemberCode: portalSnapshot.code,
                    fromMemberName: member.fullName,
                    toFamilyId,
                    toFamilyName,
                    kind,
                    message,
                    createdAt: nowIso,
                  },
                  ...prev,
                ])
                if (toFamilyId !== 'all') {
                  setMqCampusBoard((prev) =>
                    prev.map((c) =>
                      c.familyId === toFamilyId ? { ...c, cheerCount: c.cheerCount + 1 } : c,
                    ),
                  )
                }
              }}
            />
          ) : null
        }
      />
    )
  }

  return (
    <LeaderShell
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      leaderName="Department Admin"
      leaderEmail="admin@preview.local"
      feedback={feedback}
      onDismissFeedback={() => setFeedback('')}
      onSignOut={async () => {}}
    >
      {activeTab === 'overview' ? (
        <LeaderOverviewView workspace={workspace} onNavigate={setActiveTab} />
      ) : null}
      {activeTab === 'members' ? (
        <LeaderMembersView
          workspace={workspace}
          onAddMember={async ({ fullName, phoneNumber }) => {
            const id = `mem-${Date.now()}`
            const nextCode = allocateNextMemberCode(workspace.members.map((m) => m.memberCode))
            setWorkspace((prev) => ({
              ...prev,
              members: [
                {
                  id,
                  fullName: fullName.trim(),
                  status: 'active',
                  familyId: null,
                  memberCode: nextCode,
                  photoDataUrl: null,
                  version: 1,
                  createdAt: new Date().toISOString(),
                  updatedAt: new Date().toISOString(),
                  updatedBy: 'preview-leader',
                },
                ...prev.members,
              ],
              memberPrivateMap: phoneNumber.trim()
                ? { ...prev.memberPrivateMap, [id]: phoneNumber.trim() }
                : prev.memberPrivateMap,
            }))
            setFeedback(`Added ${fullName.trim()} (#${nextCode}).`)
          }}
          onUpdateMember={async ({ memberId, fullName, phoneNumber, status }) => {
            const trimmedName = fullName.trim()
            setWorkspace((prev) => ({
              ...prev,
              members: prev.members.map((m) =>
                m.id === memberId
                  ? {
                      ...m,
                      fullName: trimmedName,
                      status,
                      familyId: status === 'inactive' ? null : m.familyId,
                    }
                  : m,
              ),
              parentAssignments: prev.parentAssignments.map((p) =>
                p.memberId === memberId && p.status === 'current'
                  ? status === 'inactive'
                    ? { ...p, status: 'ended', parentName: trimmedName }
                    : { ...p, parentName: trimmedName }
                  : p,
              ),
              memberPrivateMap: {
                ...prev.memberPrivateMap,
                [memberId]: phoneNumber.trim(),
              },
            }))
            setFeedback(`Saved ${trimmedName}.`)
          }}
          onFetchLatestDirectory={async () => {
            const current = workspaceRef.current
            const semesterLabel =
              current.semesters.find((s) => s.status === 'active')?.name ??
              current.semesters[0]?.name ??
              'Love Share 2019'
            return {
              groups: buildWorkspaceMemberIdGroups({
                families: current.families,
                members: current.members,
                parentAssignments: current.parentAssignments,
                resolveCode: resolveMemberCode,
              }),
              semesterLabel,
            }
          }}
        />
      ) : null}
      {activeTab === 'families' ? (
        <LeaderFamiliesView
          workspace={workspace}
          onCreateFamily={async (name) => {
            setWorkspace((prev) => ({
              ...prev,
              families: [
                ...prev.families,
                {
                  id: `fam-${Date.now()}`,
                  name: name.trim(),
                  status: 'active',
                  version: 1,
                  createdAt: new Date().toISOString(),
                  updatedAt: new Date().toISOString(),
                  updatedBy: 'preview-leader',
                },
              ],
            }))
            setFeedback(`Created ${name.trim()}.`)
          }}
          onRenameFamily={async (family, name) => {
            setWorkspace((prev) => ({
              ...prev,
              families: prev.families.map((f) =>
                f.id === family.id ? { ...f, name: name.trim() } : f,
              ),
            }))
            setFeedback(`Renamed to ${name.trim()}.`)
          }}
          onArchiveFamily={async (familyId) => {
            setWorkspace((prev) => ({
              ...prev,
              families: prev.families.map((f) =>
                f.id === familyId ? { ...f, status: 'archived' } : f,
              ),
            }))
            setFeedback('Family archived.')
          }}
          onAssignMember={async (memberId, familyId) => {
            setWorkspace((prev) => ({
              ...prev,
              members: prev.members.map((m) => (m.id === memberId ? { ...m, familyId } : m)),
            }))
            setFeedback('Updated.')
          }}
          onAssignParent={async ({ familyId, memberId, role: parentRole }) => {
            const member = workspace.members.find((m) => m.id === memberId)
            if (!member) return
            setWorkspace((prev) => ({
              ...prev,
              parentAssignments: [
                ...prev.parentAssignments,
                {
                  id: `par-${Date.now()}`,
                  familyId,
                  memberId,
                  parentUserId: null,
                  parentName: member.fullName,
                  role: parentRole,
                  status: 'current',
                  assignedAt: new Date().toISOString(),
                  assignedBy: 'preview-leader',
                  endedAt: null,
                  endedBy: null,
                },
              ],
            }))
            setFeedback('Parent assigned.')
          }}
          onEndParent={async (assignmentId) => {
            setWorkspace((prev) => ({
              ...prev,
              parentAssignments: prev.parentAssignments.map((p) =>
                p.id === assignmentId ? { ...p, status: 'ended' } : p,
              ),
            }))
            setFeedback('Parent ended.')
          }}
        />
      ) : null}
      {activeTab === 'activities' ? (
        <LeaderActivitiesView
          workspace={workspace}
          onStartSemester={async ({ name, startDate }) => {
            setWorkspace((prev) => ({
              ...prev,
              semesters: [
                {
                  id: `sem-${Date.now()}`,
                  name,
                  startDate,
                  endDate: null,
                  status: 'active',
                  policyId: null,
                  policyVersion: null,
                  policySnapshot: null,
                  startedAt: new Date().toISOString(),
                  closedAt: null,
                  finalFamilySnapshots: null,
                  recognitionRecords: [],
                  createdBy: 'preview-leader',
                },
                ...prev.semesters,
              ],
            }))
            setFeedback(`Started ${name}.`)
          }}
          onCloseSemester={async (sem, endDate) => {
            setWorkspace((prev) => ({
              ...prev,
              semesters: prev.semesters.map((s) =>
                s.id === sem.id ? { ...s, status: 'closed', endDate } : s,
              ),
            }))
            setFeedback(`Closed ${sem.name}.`)
          }}
          onSavePolicy={async (pol) => {
            const nextVer = workspace.competitionPolicies.length + 1
            setWorkspace((prev) => ({
              ...prev,
              competitionPolicies: [
                {
                  id: `pol-${Date.now()}`,
                  version: nextVer,
                  name: pol.name,
                  status: pol.approveImmediately ? 'approved' : 'draft',
                  startingPoints: pol.startingPoints,
                  comparisonMethod: pol.comparisonMethod,
                  pointsByStatus: pol.pointsByStatus,
                  allowManualAdjustments: pol.allowManualAdjustments,
                  notes: pol.notes,
                  approvedBy: pol.approveImmediately ? 'preview-leader' : null,
                  approvedAt: pol.approveImmediately ? new Date().toISOString() : null,
                  createdAt: new Date().toISOString(),
                  updatedAt: new Date().toISOString(),
                },
                ...prev.competitionPolicies,
              ],
            }))
            setFeedback('Policy saved.')
          }}
          onCreateActivity={async (act) => {
            const newId = `act-${Date.now()}`
            setWorkspace((prev) => ({
              ...prev,
              activities: [
                {
                  id: newId,
                  ...act,
                  semesterId: act.semesterId || prev.semesters[0]?.id || 'sem-love-share-2019',
                  createdAt: new Date().toISOString(),
                  createdBy: 'preview-leader',
                },
                ...prev.activities,
              ],
            }))
            setFeedback(`Assigned ${act.name}.`)
            return newId
          }}
          onDeleteActivity={async (activity) => {
            setWorkspace((prev) => ({
              ...prev,
              activities: prev.activities.filter((a) => a.id !== activity.id),
              participationRecords: prev.participationRecords.filter(
                (r) => r.activityId !== activity.id,
              ),
            }))
            setFeedback(`Removed ${activity.name}.`)
          }}
          onRecordParticipation={async ({ activity, member, status }) => {
            setWorkspace((prev) => {
              const idx = prev.participationRecords.findIndex(
                (r) => r.activityId === activity.id && r.memberId === member.id,
              )
              if (idx >= 0) {
                const updated = [...prev.participationRecords]
                updated[idx] = { ...updated[idx], status }
                return { ...prev, participationRecords: updated }
              }
              return {
                ...prev,
                participationRecords: [
                  ...prev.participationRecords,
                  {
                    id: `part-${Date.now()}-${member.id}`,
                    activityId: activity.id,
                    semesterId: activity.semesterId,
                    memberId: member.id,
                    memberName: member.fullName,
                    familyIdAtTime: member.familyId,
                    status,
                    recordedAt: new Date().toISOString(),
                    recordedBy: 'preview-leader',
                    recordedByName: 'Admin',
                    revisions: [],
                  },
                ],
              }
            })
          }}
          onRecordPointTx={async (tx) => {
            setWorkspace((prev) => ({
              ...prev,
              pointTransactions: [
                {
                  id: `tx-${Date.now()}`,
                  policyVersion: null,
                  activityId: null,
                  participationId: null,
                  reversesTransactionId: null,
                  recordedAt: new Date().toISOString(),
                  recordedBy: 'preview-leader',
                  recordedByName: 'Admin',
                  ...tx,
                },
                ...prev.pointTransactions,
              ],
            }))
            setFeedback('Points recorded.')
          }}
          onReverseTx={async (original, reason) => {
            setWorkspace((prev) => ({
              ...prev,
              pointTransactions: [
                {
                  ...original,
                  id: `txrev-${Date.now()}`,
                  amount: -original.amount,
                  source: 'reversal',
                  reversesTransactionId: original.id,
                  reason,
                  recordedAt: new Date().toISOString(),
                },
                ...prev.pointTransactions,
              ],
            }))
            setFeedback('Reversed.')
          }}
          onResetAllPointsTo50={async () => {
            setWorkspace((prev) => ({
              ...prev,
              pointTransactions: [],
            }))
            setFeedback('All members set to 50 pts.')
          }}
        />
      ) : null}
      {activeTab === 'mystery' ? (
        <MysteryQuestLeaderView
          families={workspace.families}
          members={workspace.members}
          seasons={mqSeasons}
          library={mqLibrary}
          sessions={mqSessions}
          cluesBySessionId={mqCluesBySession}
          history={mqHistory}
          campusBoard={mqCampusBoard}
          campusCheers={mqCampusCheers}
          onSeedSeason1Catalog={async () => {
            setMqLibrary([...SEASON_1_MYSTERIES])
            setFeedback('Season 1 52-week catalog ready.')
          }}
          onCreateSeason={async (payload) => {
            setMqSeasons((prev) => [
              ...prev,
              {
                id: `season-${payload.seasonNumber}`,
                seasonNumber: payload.seasonNumber,
                name: payload.name,
                description: payload.description,
                status: 'draft',
                totalWeeks: payload.totalWeeks,
                startDate: payload.startDate,
                createdAt: new Date().toISOString(),
                createdBy: 'preview-leader',
              },
            ])
            setFeedback(`Created Season ${payload.seasonNumber}.`)
          }}
          onSaveMystery={async (mystery) => {
            setMqLibrary((prev) => [mystery, ...prev.filter((m) => m.id !== mystery.id)])
            setFeedback(`Saved "${mystery.title}".`)
          }}
          onUpdateMysteryStatus={async (mysteryId, status) => {
            setMqLibrary((prev) =>
              prev.map((m) => (m.id === mysteryId ? { ...m, status } : m)),
            )
          }}
          onScheduleSession={async ({
            season,
            family,
            mystery,
            weekNumber,
            meetingDate,
            startImmediately,
            participants,
          }) => {
            const nowIso = new Date().toISOString()
            const sessionId = `mqs_preview_${Date.now()}`
            const plan = distributeCluesAndRoles({
              clues: mystery.clues,
              participants,
              weekNumber,
              extraContext: {
                fallbackClue: mystery.fallbackClue,
                investigationLeads: mystery.investigationLeads,
                stageNotes: mystery.stageNotes,
                setting: mystery.setting,
                centralQuestion: mystery.centralQuestion,
              },
            })
            const newSession: MysterySessionDoc = {
              id: sessionId,
              seasonId: season.id,
              seasonNumber: season.seasonNumber,
              weekNumber,
              mysteryId: mystery.id,
              contentVersion: mystery.version,
              familyId: family.id,
              familyName: family.name,
              meetingDate,
              status: startImmediately ? 'active' : 'scheduled',
              currentStage: 1,
              unlockedHintLevel: 0,
              representativeMemberId: plan.representativeMemberId,
              representativeName: plan.representativeName,
              participantMemberIds: participants.map((p) => p.memberId),
              totalCluesCount: plan.assignments.length,
              sharedCluesCount: 0,
              answerSalt: 'preview',
              acceptedAnswerHashes: [],
              briefingSnapshot: buildFrozenBriefingSnapshot(mystery),
              submittedAt: null,
              submittedByUid: null,
              submittedByName: null,
              submittedAnswerDisplay: null,
              submittedExplanation: null,
              isCorrect: null,
              revealedAt: null,
              completedAt: null,
              createdAt: nowIso,
              createdBy: 'preview-leader',
              updatedAt: nowIso,
            }
            setMqSessions((prev) => [newSession, ...prev])
            setMqCluesBySession((prev) => ({
              ...prev,
              [sessionId]: plan.assignments.map((item, idx) => ({
                id: `clue_${idx + 1}`,
                sessionId,
                familyId: family.id,
                clueId: item.clue.id,
                title: item.clue.title,
                evidenceType: item.clue.evidenceType,
                stage: item.clue.stage,
                whyItMatters: item.clue.whyItMatters,
                content: item.clue.content,
                assignedMemberId: item.assignedMemberId,
                assignedMemberName: item.assignedMemberName,
                assignedRole: item.assignedRole,
                isFallbackClue: false,
                isSharedWithFamily: false,
                discussed: false,
                sharedNote: '',
                updatedAt: nowIso,
              })),
            }))
            setMqSolutionsBySession((prev) => ({
              ...prev,
              [sessionId]: {
                sessionId,
                familyId: family.id,
                mysteryId: mystery.id,
                contentVersion: mystery.version,
                solution: mystery.solution,
                createdAt: nowIso,
              },
            }))
            setFeedback(`Assigned "${mystery.title}" to ${family.name}.`)
          }}
          onUpdateSessionStatus={async (sessionId, status) => {
            setMqSessions((prev) =>
              prev.map((s) => (s.id === sessionId ? { ...s, status } : s)),
            )
          }}
          onAdvanceSessionStage={async (sessionId, nextStage) => {
            setMqSessions((prev) =>
              prev.map((s) => (s.id === sessionId ? { ...s, currentStage: nextStage } : s)),
            )
          }}
          onUnlockSessionHint={async (sessionId, nextLevel) => {
            setMqSessions((prev) =>
              prev.map((s) => (s.id === sessionId ? { ...s, unlockedHintLevel: nextLevel } : s)),
            )
          }}
          onReleaseOrReassignClue={async ({
            sessionId,
            clueId,
            targetMember,
            releaseToFamilyBoard,
          }) => {
            setMqCluesBySession((prev) => ({
              ...prev,
              [sessionId]: (prev[sessionId] ?? []).map((c) =>
                c.id === clueId
                  ? reassignAbsentMemberClue({
                      clue: c,
                      targetMember,
                      releaseToFamilyBoard,
                      nowIso: new Date().toISOString(),
                    })
                  : c,
              ),
            }))
          }}
          onAddLateMember={async ({ session, member }) => {
            const lateDoc = buildLateEntryClueAssignment({
              sessionId: session.id,
              familyId: session.familyId,
              member,
              existingAssignments: mqCluesBySession[session.id] ?? [],
              fallbackClue: session.briefingSnapshot.fallbackClue,
              weekNumber: session.weekNumber,
              nowIso: new Date().toISOString(),
            })
            setMqCluesBySession((prev) => ({
              ...prev,
              [session.id]: [
                ...(prev[session.id] ?? []).filter((c) => c.id !== lateDoc.id),
                lateDoc,
              ],
            }))
          }}
          onAuthorizeReveal={async (sessionId) => {
            setMqSessions((prev) =>
              prev.map((s) =>
                s.id === sessionId
                  ? { ...s, status: 'revealed', revealedAt: new Date().toISOString() }
                  : s,
              ),
            )
          }}
          onLaunchAllFamilies={async ({
            season,
            weekNumber,
            meetingDate,
            mode,
            sameMysteryId,
            startImmediately,
          }) => {
            const activeFams = workspace.families.filter((f) => f.status === 'active')
            const pool = mqLibrary
              .filter((m) => m.seasonNumber === season.seasonNumber && m.status === 'published')
              .sort((a, b) => a.weekSuggestion - b.weekSuggestion)
            const sameM = sameMysteryId
              ? pool.find((m) => m.id === sameMysteryId) ?? pool[0]
              : pool.find((m) => m.weekSuggestion === weekNumber) ?? pool[0]
            const picked = new Set<string>()
            const created: MysterySessionDoc[] = []
            const nowIso = new Date().toISOString()

            for (const fam of activeFams) {
              const chosen =
                mode === 'same-for-all'
                  ? sameM
                  : selectNextUnusedMysteryForFamily({
                      familyId: fam.id,
                      seasonId: season.id,
                      seasonNumber: season.seasonNumber,
                      catalog: pool.filter((m) => !picked.has(m.id)),
                      sessions: [...mqSessions, ...created],
                      history: mqHistory,
                    }) ?? pool[0]
              if (!chosen) continue
              picked.add(chosen.id)
              const famMembers = workspace.members.filter(
                (m) => m.status === 'active' && m.familyId === fam.id,
              )
              const plan = distributeCluesAndRoles({
                clues: chosen.clues,
                participants: famMembers.map((m) => ({ memberId: m.id, fullName: m.fullName })),
                weekNumber,
                extraContext: {
                  fallbackClue: chosen.fallbackClue,
                  investigationLeads: chosen.investigationLeads,
                  stageNotes: chosen.stageNotes,
                  setting: chosen.setting,
                  centralQuestion: chosen.centralQuestion,
                },
              })
              const sid = `mqs_batch_w${weekNumber}_${fam.id}`
              created.push({
                id: sid,
                seasonId: season.id,
                seasonNumber: season.seasonNumber,
                weekNumber,
                mysteryId: chosen.id,
                contentVersion: chosen.version,
                familyId: fam.id,
                familyName: fam.name,
                meetingDate,
                status: startImmediately ? 'active' : 'scheduled',
                currentStage: 1,
                unlockedHintLevel: 0,
                representativeMemberId: plan.representativeMemberId,
                representativeName: plan.representativeName,
                participantMemberIds: famMembers.map((m) => m.id),
                totalCluesCount: plan.assignments.length,
                sharedCluesCount: 0,
                answerSalt: 'preview',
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
                createdAt: nowIso,
                createdBy: 'preview-leader',
                updatedAt: nowIso,
              })
            }
            setMqSessions((prev) => [...created, ...prev])
            setMqCampusBoard((prev) =>
              prev.map((card) => {
                const match = created.find((s) => s.familyId === card.familyId)
                return match
                  ? {
                      ...card,
                      activeSessionId: match.id,
                      activeWeekNumber: match.weekNumber,
                      activeMysteryTitle: match.briefingSnapshot.title,
                      activeCategory: match.briefingSnapshot.category,
                      status: match.status,
                      currentStage: 1,
                      sharedCluesCount: 0,
                      totalCluesCount: match.totalCluesCount,
                    }
                  : card
              }),
            )
            setFeedback(`Launched Week ${weekNumber} for ${created.length} families!`)
            return { launchedCount: created.length, skippedFamilies: [] }
          }}
          onSendCampusCheer={async ({ toFamilyId, toFamilyName, kind, message }) => {
            setMqCampusCheers((prev) => [
              {
                id: `cheer_leader_${Date.now()}`,
                fromFamilyId: 'department',
                fromFamilyName: 'Love Sharing Department',
                fromMemberId: null,
                fromMemberName: 'Department Admin',
                toFamilyId,
                toFamilyName,
                kind,
                message,
                createdAt: new Date().toISOString(),
              },
              ...prev,
            ])
          }}
          onCompleteSession={async (sessionId) => {
            const target = mqSessions.find((s) => s.id === sessionId)
            if (!target) return
            const nowIso = new Date().toISOString()
            const sol = mqSolutionsBySession[sessionId]
            setMqHistory((prev) => [
              {
                id: sessionId,
                sessionId,
                seasonId: target.seasonId,
                seasonNumber: target.seasonNumber,
                weekNumber: target.weekNumber,
                mysteryId: target.mysteryId,
                mysteryTitle: target.briefingSnapshot.title,
                category: target.briefingSnapshot.category,
                contentVersion: target.contentVersion,
                familyId: target.familyId,
                familyName: target.familyName,
                meetingDate: target.meetingDate,
                isCorrect: Boolean(target.isCorrect),
                hintsUsed: target.unlockedHintLevel,
                participantCount: target.participantMemberIds.length,
                cluesSharedCount: target.sharedCluesCount,
                submittedAnswerDisplay: target.submittedAnswerDisplay ?? 'Leader reveal',
                correctAnswerDisplay: sol?.solution.correctAnswerDisplay ?? 'Official Solution',
                completedAt: nowIso,
              },
              ...prev,
            ])
            setMqSessions((prev) =>
              prev.map((s) =>
                s.id === sessionId ? { ...s, status: 'completed', completedAt: nowIso } : s,
              ),
            )
          }}
        />
      ) : null}
      {activeTab === 'continuity' ? (
        <LeaderContinuityView
          workspace={workspace}
          currentUid="preview-leader"
          onCreateInvitation={async () => ({
            rawCode: 'LS-DEMO01-DEMO02',
            codeHash: 'preview-hash',
            expiresAt: new Date(Date.now() + 86400_000).toISOString(),
          })}
          onUpdateUserAccess={async ({ targetUser, status, isLeader, memberId }) => {
            setWorkspace((prev) => ({
              ...prev,
              users: prev.users.map((u) =>
                u.uid === targetUser.uid ? { ...u, status, isLeader, memberId } : u,
              ),
            }))
            setFeedback('Updated.')
          }}
          onBuildBackupPayload={() => ({
            schemaVersion: 1,
            exportedAt: new Date().toISOString(),
            exportedBy: 'admin@preview.local',
            projectId: FIREBASE_PROJECT_ID,
            databaseId: FIREBASE_DATABASE_ID,
            collections: {
              members: workspace.members,
              memberPrivate: Object.entries(workspace.memberPrivateMap).map(
                ([memberId, phoneNumber]) => ({ memberId, phoneNumber }),
              ),
              families: workspace.families,
              familyParentAssignments: workspace.parentAssignments,
              memberAssignmentHistory: workspace.memberAssignmentHistory,
              parentAssignmentHistory: workspace.parentAssignmentHistory,
              competitionPolicies: workspace.competitionPolicies,
              semesters: workspace.semesters,
              activities: workspace.activities,
              participationRecords: workspace.participationRecords,
              pointTransactions: workspace.pointTransactions,
              users: workspace.users,
              auditLogs: workspace.auditLogs,
            },
          })}
        />
      ) : null}
    </LeaderShell>
  )
}
