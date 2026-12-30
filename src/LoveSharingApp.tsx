import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft } from 'lucide-react'
import { AuthProvider, useAuth } from './firebase/authContext'
import { extractUserFacingError } from './firebase/errorHandler'
import { MomentsFeedView } from './moments/components/MomentsFeedView'
import {
  addMemberRecord,
  approveOrUpdateUserAccess,
  archiveFamilyRecord,
  assignFamilyParentRecord,
  assignMemberFamilyRecord,
  closeSemesterRecord,
  createAccountInvitation,
  createActivityRecord,
  createFamilyRecord,
  deleteActivityRecord,
  endFamilyParentRecord,
  ensureOnlyLoveShare2019Directory,
  importLoveShare2019DirectoryIntoFirestore,
  loadCompleteBackupPayloadFromFirestore,
  loadLatestDirectorySnapshotFromFirestore,
  loadMemberPortalByCode,
  recordBulkMemberParticipation,
  recordManualPointTransaction,
  recordMemberParticipation,
  renameFamilyRecord,
  resetAllMembersToStartingPoints,
  reversePointTransactionRecord,
  saveCompetitionPolicyRecord,
  startSemesterRecord,
  subscribeLeaderWorkspace,
  subscribeMemberPortalByCode,
  subscribeScopedMemberOrParentPortal,
  syncMemberPortalsFromFirestore,
  updateMemberPortalPhoto,
  updateMemberRecord,
  type ActorInfo,
} from './firebase/repository'
import type { LeaderWorkspaceData, MemberCodePortalDoc, MemberPortalData } from './firebase/types'
import { LeaderShell, type LeaderTab } from './components/LeaderShell'
import { PWAInstallBanner } from './components/PWAInstallBanner'
import { OfflineIndicator } from './components/PWAInstallButton'
import type { PreviewRole } from './components/PreviewWorkbench'
import { resolveMemberCode } from './data/memberCodeModel'
import { buildWorkspaceMemberIdGroups } from './data/memberIdDocument'
import type { HubTab } from './mysteryQuest/components/MysteryQuestMemberHub'
import {
  applyLocalCampusCheer,
  applyLocalContribution,
  applyLocalStageOrHint,
  applyLocalSubmission,
  loadOrCreateInstantLocalBundle,
  saveInstantLocalBundle,
  type LocalInstantBundle,
} from './mysteryQuest/localInstantSession'
import {
  addLateMemberToSessionRecord,
  addMysteryContributionRecord,
  advanceMysterySessionStageRecord,
  authorizeMysteryRevealRecord,
  completeMysterySessionRecord,
  createMysterySeasonRecord,
  ensureSeason1MysteryQuestReady,
  launchWeeklyMysteryForAllFamilies,
  releaseOrReassignClueRecord,
  saveMysteryDefinitionRecord,
  scheduleMysterySessionRecord,
  seedSeason1CatalogToFirestore,
  sendCampusCheerRecord,
  shareOwnClueRecord,
  submitOfficialMysteryAnswerRecord,
  subscribeCodeMemberMysteryPortal,
  subscribeLeaderMysteryWorkspace,
  subscribeMemberMysteryPortal,
  unlockMysterySessionHintRecord,
  updateMysterySessionStatusRecord,
  updateMysteryStatusRecord,
  type LeaderMysteryWorkspaceData,
  type MemberMysteryPortalData,
} from './mysteryQuest/repository'

const AuthScreen = lazy(() =>
  import('./components/AuthScreen').then((m) => ({ default: m.AuthScreen })),
)
const AccessPendingScreen = lazy(() =>
  import('./components/AuthScreen').then((m) => ({ default: m.AccessPendingScreen })),
)
const LeaderOverviewView = lazy(() =>
  import('./components/LeaderOverviewView').then((m) => ({ default: m.LeaderOverviewView })),
)
const LeaderMembersView = lazy(() =>
  import('./components/LeaderMembersView').then((m) => ({ default: m.LeaderMembersView })),
)
const LeaderFamiliesView = lazy(() =>
  import('./components/LeaderFamiliesView').then((m) => ({ default: m.LeaderFamiliesView })),
)
const LeaderActivitiesView = lazy(() =>
  import('./components/LeaderActivitiesView').then((m) => ({ default: m.LeaderActivitiesView })),
)
const LeaderContinuityView = lazy(() =>
  import('./components/LeaderContinuityView').then((m) => ({ default: m.LeaderContinuityView })),
)
const LeaderMomentsView = lazy(() =>
  import('./moments/components/LeaderMomentsView').then((m) => ({ default: m.LeaderMomentsView })),
)
const CodeMemberProfileView = lazy(() =>
  import('./components/MemberPortalView').then((m) => ({ default: m.CodeMemberProfileView })),
)
const MemberPortalView = lazy(() =>
  import('./components/MemberPortalView').then((m) => ({ default: m.MemberPortalView })),
)
const PreviewWorkbench = lazy(() =>
  import('./components/PreviewWorkbench').then((m) => ({ default: m.PreviewWorkbench })),
)
const MysteryQuestEntryCard = lazy(() =>
  import('./mysteryQuest/components/MysteryQuestEntryCard').then((m) => ({
    default: m.MysteryQuestEntryCard,
  })),
)
const MysteryQuestLeaderView = lazy(() =>
  import('./mysteryQuest/components/MysteryQuestLeaderView').then((m) => ({
    default: m.MysteryQuestLeaderView,
  })),
)
const MysteryQuestMemberHub = lazy(() =>
  import('./mysteryQuest/components/MysteryQuestMemberHub').then((m) => ({
    default: m.MysteryQuestMemberHub,
  })),
)

function ViewSuspenseFallback() {
  return (
    <main className="ls-auth-shell" aria-busy="true">
      <section className="ls-auth-card">
        <div className="ls-auth-brand">
          <img src="/pwa-192x192.png" alt="Love Sharing" className="ls-brand-icon" />
          <div>
            <h1 className="ls-auth-title">Love Sharing</h1>
            <p className="ls-auth-sub">Loading view…</p>
          </div>
        </div>
      </section>
    </main>
  )
}

const MEMBER_CODE_STORAGE_KEY = 'ls_member_code_v1'

function readSavedMemberCode(): string | null {
  try {
    const persisted = localStorage.getItem(MEMBER_CODE_STORAGE_KEY)
    if (persisted) return persisted
    const legacy = sessionStorage.getItem(MEMBER_CODE_STORAGE_KEY)
    if (legacy) {
      localStorage.setItem(MEMBER_CODE_STORAGE_KEY, legacy)
      sessionStorage.removeItem(MEMBER_CODE_STORAGE_KEY)
      return legacy
    }
  } catch {
    // Ignore storage access restrictions
  }
  return null
}

function saveMemberCode(code: string) {
  try {
    localStorage.setItem(MEMBER_CODE_STORAGE_KEY, code)
  } catch {
    // Ignore storage access restrictions
  }
}

function clearSavedMemberCode() {
  try {
    localStorage.removeItem(MEMBER_CODE_STORAGE_KEY)
    sessionStorage.removeItem(MEMBER_CODE_STORAGE_KEY)
  } catch {
    // Ignore storage access restrictions
  }
}

function getDevPreviewRole(): PreviewRole | null {
  if (!import.meta.env.DEV) return null
  const params = new URLSearchParams(window.location.search)
  const raw = params.get('preview')
  if (
    raw === 'leader' ||
    raw === 'parent' ||
    raw === 'member-parent' ||
    raw === 'member' ||
    raw === 'unassigned' ||
    raw === 'pending'
  ) {
    return raw
  }
  return null
}

function AuthenticatedWorkspace() {
  const {
    firebaseUser,
    profile,
    loading,
    authError,
    clearAuthError,
    canInitializeFirstLeader,
    signInWithGoogle,
    signInWithGoogleRedirect,
    initializeAsFirstLeader,
    claimInvitationCode,
    signOut,
  } = useAuth()

  const [activeTab, setActiveTab] = useState<LeaderTab>('overview')
  const [showMomentsFront, setShowMomentsFront] = useState(() => {
    if (typeof window === 'undefined') return true
    return new URLSearchParams(window.location.search).get('view') !== 'portal'
  })
  const [workspace, setWorkspace] = useState<LeaderWorkspaceData | null>(null)
  const [portal, setPortal] = useState<MemberPortalData | null>(null)
  const [activeMemberCode, setActiveMemberCode] = useState<string | null>(readSavedMemberCode)
  const [codePortal, setCodePortal] = useState<MemberCodePortalDoc | null>(null)
  const [codeBusy, setCodeBusy] = useState(false)
  const [codeError, setCodeError] = useState('')
  const [feedback, setFeedback] = useState('')
  const [dataError, setDataError] = useState('')
  const [seedBusy, setSeedBusy] = useState(false)
  const autoSyncedUidRef = useRef<string | null>(null)
  const autoSyncPromiseRef = useRef<Promise<unknown> | null>(null)
  const autoSeededMysteryUidRef = useRef<string | null>(null)
  const [leaderMystery, setLeaderMystery] = useState<LeaderMysteryWorkspaceData>({
    seasons: [],
    library: [],
    sessions: [],
    cluesBySessionId: {},
    history: [],
    campusBoard: [],
    campusCheers: [],
  })
  const [memberMystery, setMemberMystery] = useState<MemberMysteryPortalData>({
    activeSession: null,
    clues: [],
    contributions: [],
    submission: null,
    solution: null,
    history: [],
    campusBoard: [],
    campusCheers: [],
    loaded: false,
  })
  const [codeMystery, setCodeMystery] = useState<MemberMysteryPortalData>({
    activeSession: null,
    clues: [],
    contributions: [],
    submission: null,
    solution: null,
    history: [],
    campusBoard: [],
    campusCheers: [],
    loaded: false,
  })
  const [instantBundle, setInstantBundle] = useState<LocalInstantBundle | null>(null)
  const [memberMysteryOpen, setMemberMysteryOpen] = useState(false)
  const [memberMysteryInitialTab, setMemberMysteryInitialTab] = useState<HubTab | undefined>(
    undefined,
  )

  const isLeaderActive = Boolean(
    firebaseUser?.emailVerified && profile?.status === 'active' && profile.isLeader,
  )
  const isMemberOrParentActive = Boolean(
    firebaseUser?.emailVerified && profile?.status === 'active' && !profile.isLeader,
  )

  useEffect(() => {
    if (firebaseUser || !activeMemberCode) {
      return
    }
    const unsub = subscribeMemberPortalByCode(
      activeMemberCode,
      (docData) => {
        setCodeBusy(false)
        setCodeError('')
        if (docData) {
          setCodePortal(docData)
        } else {
          clearSavedMemberCode()
          setActiveMemberCode(null)
          setCodePortal(null)
        }
      },
      (err) => {
        setCodeBusy(false)
        setCodeError((prev) => prev || extractUserFacingError(err))
      },
    )
    return unsub
  }, [firebaseUser, activeMemberCode])

  useEffect(() => {
    if (!isLeaderActive) {
      autoSyncedUidRef.current = null
      return
    }
    const unsub = subscribeLeaderWorkspace(
      (data) => {
        setWorkspace(data)
        setDataError((prev) => (prev ? '' : prev))
      },
      (err) => setDataError(extractUserFacingError(err)),
    )
    return () => {
      unsub()
      setWorkspace(null)
    }
  }, [isLeaderActive])

  useEffect(() => {
    if (!isLeaderActive || !firebaseUser || !profile) return
    if (autoSyncedUidRef.current === firebaseUser.uid) return
    autoSyncedUidRef.current = firebaseUser.uid

    const leaderActor: ActorInfo = {
      uid: firebaseUser.uid,
      email: profile.email,
      displayName: profile.displayName,
    }

    let cancelled = false
    setSeedBusy(true)
    const syncTask = ensureOnlyLoveShare2019Directory(leaderActor)
    autoSyncPromiseRef.current = syncTask
    syncTask
      .then((res) => {
        if (cancelled || !res) return
        if (res.familiesAdded > 0) {
          setFeedback(`Synced ${res.membersAdded} members across ${res.familiesAdded} families.`)
        } else if (res.autoAssigned && res.autoAssigned.length > 0) {
          const summary = res.autoAssigned
            .map((a) => `${a.memberName} → ${a.familyName}`)
            .join(', ')
          setFeedback(`Assigned ${summary}.`)
        } else if (res.removedCount > 0) {
          setFeedback(`Removed ${res.removedCount} member record(s) from the directory.`)
        } else if (res.membersAdded > 0) {
          setFeedback(`Synced ${res.membersAdded} member(s) into the directory.`)
        }
      })
      .catch((err) => {
        if (!cancelled) setDataError(extractUserFacingError(err))
      })
      .finally(() => {
        if (autoSyncPromiseRef.current === syncTask) {
          autoSyncPromiseRef.current = null
        }
        if (!cancelled) setSeedBusy(false)
      })

    return () => {
      cancelled = true
    }
  }, [isLeaderActive, firebaseUser, profile])

  useEffect(() => {
    if (!isLeaderActive) return
    const unsub = subscribeLeaderMysteryWorkspace(
      (data) => setLeaderMystery(data),
      (err) => setDataError(extractUserFacingError(err)),
    )
    return unsub
  }, [isLeaderActive])

  // Auto-seed Season 1's 52 mysteries & auto-launch Week 1 across all active families once on leader sign-in
  useEffect(() => {
    if (!isLeaderActive || !firebaseUser || !profile || !workspace) return
    const activeFamilies = workspace.families.filter((f) => f.status === 'active')
    if (activeFamilies.length === 0) return
    if (autoSeededMysteryUidRef.current === firebaseUser.uid) return
    autoSeededMysteryUidRef.current = firebaseUser.uid

    const leaderActor: ActorInfo = {
      uid: firebaseUser.uid,
      email: profile.email,
      displayName: profile.displayName,
    }
    void ensureSeason1MysteryQuestReady(leaderActor, workspace.families, workspace.members)
      .then((res) => {
        if (res.launchedCount > 0) {
          setFeedback(
            `የቤተሰብ ሚስጥር ጨዋታ ተጀምሯል! ሳምንት 1 ለ${res.launchedCount} ቤተሰቦች ተልኳል።`,
          )
        }
      })
      .catch(() => {
        // Non-blocking background setup
      })
  }, [isLeaderActive, firebaseUser, profile, workspace])

  // Primitive keys so routine memberPortals/{code} updates (points/tasks) do NOT tear down
  // and re-subscribe all Mystery Quest listeners across 95+ connected phones simultaneously.
  const codePortalFamilyId = codePortal?.familyId ?? null
  const codePortalMemberId = codePortal?.memberId ?? null
  const codePortalCode = codePortal?.code ?? null
  const codePortalStatus = codePortal?.status ?? null
  const codePortalFamilyName = codePortal?.familyName ?? 'Your Family'
  const codePortalFullName = codePortal?.fullName ?? ''
  const codePortalFamilyMembersRef = useRef(codePortal?.familyMembers ?? [])
  useEffect(() => {
    codePortalFamilyMembersRef.current = codePortal?.familyMembers ?? []
  }, [codePortal?.familyMembers])

  // Real-time cloud Mystery Quest subscription for 3-digit Member Code portal players
  useEffect(() => {
    if (
      firebaseUser ||
      !codePortalFamilyId ||
      !codePortalMemberId ||
      !codePortalCode ||
      codePortalStatus === 'inactive'
    ) {
      return
    }
    const unsub = subscribeCodeMemberMysteryPortal(
      {
        familyId: codePortalFamilyId,
        memberId: codePortalMemberId,
        memberCode: codePortalCode,
      },
      (data) => setCodeMystery(data),
      () => {},
    )
    return unsub
  }, [firebaseUser, codePortalFamilyId, codePortalMemberId, codePortalCode, codePortalStatus])

  // Deterministic Instant-Play fallback if 3-digit member opens app before admin signs in once
  useEffect(() => {
    if (
      firebaseUser ||
      !codePortalFamilyId ||
      !codePortalMemberId ||
      !codePortalCode ||
      codePortalStatus === 'inactive'
    ) {
      return
    }
    if (!codeMystery.loaded || codeMystery.activeSession) {
      return
    }
    let cancelled = false
    void loadOrCreateInstantLocalBundle({
      familyId: codePortalFamilyId,
      familyName: codePortalFamilyName,
      viewerMemberId: codePortalMemberId,
      viewerMemberCode: codePortalCode,
      viewerName: codePortalFullName,
      familyMembers: codePortalFamilyMembersRef.current,
    }).then((bundle) => {
      if (!cancelled) setInstantBundle(bundle)
    })
    return () => {
      cancelled = true
    }
  }, [
    firebaseUser,
    codePortalFamilyId,
    codePortalMemberId,
    codePortalCode,
    codePortalStatus,
    codePortalFamilyName,
    codePortalFullName,
    codeMystery.loaded,
    codeMystery.activeSession,
  ])

  const profileUid = profile?.uid ?? null
  const profileMemberId = profile?.memberId ?? null
  const profileMemberFamilyId = profile?.memberFamilyId ?? null
  const profileParentFamiliesKey = (profile?.parentFamilyIds ?? []).join(',')
  const profileRef = useRef(profile)
  useEffect(() => {
    profileRef.current = profile
  }, [profile])

  useEffect(() => {
    if (!isMemberOrParentActive || !profileUid || !profileRef.current) {
      return
    }
    const unsub = subscribeScopedMemberOrParentPortal(
      profileRef.current,
      (data) => {
        setDataError('')
        setPortal(data)
      },
      (err) => setDataError(extractUserFacingError(err)),
    )
    return unsub
  }, [
    isMemberOrParentActive,
    profileUid,
    profileMemberId,
    profileMemberFamilyId,
    profileParentFamiliesKey,
  ])

  const memberMysteryFamilyId =
    profile?.memberFamilyId ?? portal?.ownFamily?.id ?? profile?.parentFamilyIds?.[0] ?? null

  const memberPortalFamilyMembers = useMemo(
    () => (portal?.familyPeers ?? []).map((m) => ({ memberId: m.id, fullName: m.fullName })),
    [portal?.familyPeers],
  )

  useEffect(() => {
    if (!isMemberOrParentActive || !profileUid || !memberMysteryFamilyId) return
    const unsub = subscribeMemberMysteryPortal(
      { familyId: memberMysteryFamilyId, memberId: profileMemberId },
      (data) => setMemberMystery(data),
      () => {},
    )
    return unsub
  }, [isMemberOrParentActive, memberMysteryFamilyId, profileUid, profileMemberId])

  const handleMemberCodeSubmit = async (code: string) => {
    setCodeError('')
    setCodeBusy(true)
    try {
      const found = await loadMemberPortalByCode(code)
      if (!found) {
        const msg = `ID #${code} not found.`
        setCodeError(msg)
        throw new Error(msg)
      }
      saveMemberCode(found.code)
      setActiveMemberCode(found.code)
      setCodePortal(found)
    } catch (err) {
      const msg = extractUserFacingError(err)
      setCodeError(msg)
      throw new Error(msg)
    } finally {
      setCodeBusy(false)
    }
  }

  const handleCodeSignOut = () => {
    clearSavedMemberCode()
    setActiveMemberCode(null)
    setCodePortal(null)
    setCodeError('')
  }

  const viewerDisplayName =
    profile?.displayName ??
    codePortal?.fullName ??
    firebaseUser?.displayName ??
    firebaseUser?.email?.split('@')[0] ??
    ''
  const viewerFamilyLabel = portal?.ownFamily?.name ?? codePortal?.familyName ?? null
  const viewerFamilyOptions = useMemo(() => {
    if (!workspace) return undefined
    const names = workspace.families.filter((f) => f.status === 'active').map((f) => f.name)
    return ['All Families', ...names]
  }, [workspace])

  if (showMomentsFront) {
    const portalLabel = isLeaderActive
      ? 'Leader'
      : (isMemberOrParentActive && profile) || codePortal
        ? 'My Portal'
        : 'Portal'
    const authorKind = isLeaderActive
      ? 'leader'
      : codePortal
        ? codePortal.isFamilyParent
          ? 'parent'
          : 'portal'
        : profile && profile.parentFamilyIds.length > 0
          ? 'parent'
          : 'member'

    return (
      <MomentsFeedView
        portalLabel={portalLabel}
        canPublishToCloud={Boolean(firebaseUser?.emailVerified)}
        isLeader={isLeaderActive}
        viewerDisplayName={viewerDisplayName}
        viewerFamilyLabel={viewerFamilyLabel}
        viewerMemberCode={codePortal?.code ?? null}
        viewerMemberId={profile?.memberId ?? codePortal?.memberId ?? null}
        authorKind={authorKind}
        familyOptions={viewerFamilyOptions}
        authError={authError}
        onClearAuthError={clearAuthError}
        onOpenPortal={() => setShowMomentsFront(false)}
        onRequestGoogleSignIn={() => {
          void signInWithGoogle()
        }}
      />
    )
  }

  const returnToMomentsBar = (
    <div className="mm-portal-return-bar">
      <button
        type="button"
        className="mm-portal-return-btn"
        onClick={() => setShowMomentsFront(true)}
      >
        <ArrowLeft size={16} aria-hidden="true" />
        <span>Back to KOINONIA</span>
      </button>
      <span className="mm-portal-return-hint">Love Sharing · Portal</span>
    </div>
  )

  if (loading) {
    return (
      <>
        {returnToMomentsBar}
        <main className="ls-auth-shell" aria-busy="true">
          <section className="ls-auth-card">
            <div className="ls-auth-brand">
              <img src="/pwa-192x192.png" alt="Love Sharing" className="ls-brand-icon" />
              <div>
                <h1 className="ls-auth-title">Love Sharing</h1>
                <p className="ls-auth-sub">Loading…</p>
              </div>
            </div>
          </section>
        </main>
      </>
    )
  }

  if (!firebaseUser && codePortal) {
    const useCloud = Boolean(codeMystery.activeSession)
    const activeSession = useCloud ? codeMystery.activeSession : instantBundle?.session ?? null
    const activeClues = useCloud ? codeMystery.clues : instantBundle?.clues ?? []
    const activeContribs = useCloud
      ? codeMystery.contributions
      : instantBundle?.contributions ?? []
    const activeSubmission = useCloud ? codeMystery.submission : instantBundle?.submission ?? null
    const activeSolution = useCloud
      ? codeMystery.solution
      : activeSession &&
          (activeSession.status === 'submitted' ||
            activeSession.status === 'revealed' ||
            activeSession.status === 'completed')
        ? instantBundle?.solution ?? null
        : null
    const activeHistory = useCloud ? codeMystery.history : instantBundle?.history ?? []
    const activeBoard =
      codeMystery.campusBoard.length > 0
        ? codeMystery.campusBoard
        : instantBundle?.campusBoard ?? []
    const activeCheers =
      codeMystery.campusCheers.length > 0
        ? codeMystery.campusCheers
        : instantBundle?.campusCheers ?? []
    const famId = codePortal.familyId ?? 'unassigned'
    const famName = codePortal.familyName ?? 'Your Family'
    const actorProof = { memberCode: codePortal.code, memberId: codePortal.memberId }

    return (
      <>
        {returnToMomentsBar}
        <CodeMemberProfileView
        portal={codePortal}
        onUpdatePhoto={async (photoDataUrl) => {
          await updateMemberPortalPhoto(codePortal.code, photoDataUrl)
          setCodePortal((prev) => (prev ? { ...prev, photoDataUrl } : prev))
        }}
        onSignOut={() => {
          setMemberMysteryOpen(false)
          handleCodeSignOut()
        }}
        mysteryEntrySlot={
          codePortal.familyId && codePortal.status === 'active' ? (
            <MysteryQuestEntryCard
              familyName={famName}
              activeSession={activeSession}
              completedCount={activeHistory.length}
              campusBoard={activeBoard}
              campusCheers={activeCheers}
              onOpenQuest={() => {
                setMemberMysteryInitialTab(undefined)
                setMemberMysteryOpen(true)
              }}
              onOpenCampusHall={() => {
                setMemberMysteryInitialTab('campus')
                setMemberMysteryOpen(true)
              }}
            />
          ) : null
        }
        mysteryFullView={
          memberMysteryOpen && codePortal.familyId && codePortal.status === 'active' ? (
            <MysteryQuestMemberHub
              familyId={famId}
              familyName={famName}
              viewerMemberId={codePortal.memberId}
              viewerMemberCode={codePortal.code}
              viewerName={codePortal.fullName}
              viewerIsFamilyParent={codePortal.isFamilyParent === true}
              viewerIsLeader={false}
              familyMembers={codePortal.familyMembers}
              isInstantLocalMode={!useCloud && Boolean(instantBundle)}
              initialTab={memberMysteryInitialTab}
              session={activeSession}
              clues={activeClues}
              contributions={activeContribs}
              submission={activeSubmission}
              solution={activeSolution}
              history={activeHistory}
              campusBoard={activeBoard}
              campusCheers={activeCheers}
              onBack={() => setMemberMysteryOpen(false)}
              onShareClue={async (clueId, sharedNote, discussed) => {
                if (!activeSession) return
                if (useCloud) {
                  await shareOwnClueRecord({
                    sessionId: activeSession.id,
                    familyId: famId,
                    clueId,
                    sharedNote,
                    discussed,
                    actorProof,
                  })
                  return
                }
                if (instantBundle) {
                  const target = instantBundle.clues.find((c) => c.id === clueId)
                  const newlyShared = target && !target.isSharedWithFamily
                  const nextShared = newlyShared
                    ? instantBundle.session.sharedCluesCount + 1
                    : instantBundle.session.sharedCluesCount
                  const nextBundle: LocalInstantBundle = {
                    ...instantBundle,
                    session: { ...instantBundle.session, sharedCluesCount: nextShared },
                    clues: instantBundle.clues.map((c) =>
                      c.id === clueId
                        ? { ...c, isSharedWithFamily: true, discussed, sharedNote }
                        : c,
                    ),
                    campusBoard: instantBundle.campusBoard.map((card) =>
                      card.familyId === famId ? { ...card, sharedCluesCount: nextShared } : card,
                    ),
                  }
                  saveInstantLocalBundle(famId, nextBundle)
                  setInstantBundle(nextBundle)
                }
              }}
              onAddContribution={async (payload) => {
                if (!activeSession) return
                if (useCloud) {
                  await addMysteryContributionRecord({
                    sessionId: activeSession.id,
                    familyId: famId,
                    authorUid: `portal_${codePortal.code}`,
                    authorMemberId: codePortal.memberId,
                    authorMemberCode: codePortal.code,
                    authorName: codePortal.fullName,
                    ...payload,
                  })
                  return
                }
                if (instantBundle) {
                  setInstantBundle(
                    applyLocalContribution(instantBundle, {
                      authorUid: `portal_${codePortal.code}`,
                      authorMemberId: codePortal.memberId,
                      authorName: codePortal.fullName,
                      ...payload,
                    }),
                  )
                }
              }}
              onAdvanceStage={async (nextStage) => {
                if (!activeSession) return
                if (useCloud) {
                  await advanceMysterySessionStageRecord(
                    activeSession.id,
                    nextStage,
                    famId,
                    actorProof,
                  )
                  return
                }
                if (instantBundle) {
                  setInstantBundle(applyLocalStageOrHint(instantBundle, { currentStage: nextStage }))
                }
              }}
              onUnlockHint={async (nextLevel) => {
                if (!activeSession) return
                if (useCloud) {
                  await unlockMysterySessionHintRecord(activeSession.id, nextLevel, actorProof)
                  return
                }
                if (instantBundle) {
                  setInstantBundle(
                    applyLocalStageOrHint(instantBundle, { unlockedHintLevel: nextLevel }),
                  )
                }
              }}
              onSubmitOfficialAnswer={async (payload) => {
                if (!activeSession) return
                if (useCloud) {
                  await submitOfficialMysteryAnswerRecord({
                    session: activeSession,
                    actorUid: `portal_${codePortal.code}`,
                    actorMemberId: codePortal.memberId,
                    actorMemberCode: codePortal.code,
                    actorName: codePortal.fullName,
                    ...payload,
                  })
                  return
                }
                if (instantBundle) {
                  const res = await applyLocalSubmission(instantBundle, {
                    actorUid: `portal_${codePortal.code}`,
                    actorMemberId: codePortal.memberId,
                    actorName: codePortal.fullName,
                    ...payload,
                  })
                  setInstantBundle(res.next)
                }
              }}
              onCompleteSession={async () => {
                if (!activeSession) return
                if (useCloud) {
                  await completeMysterySessionRecord(activeSession.id, actorProof)
                  return
                }
                if (instantBundle) {
                  const nowIso = new Date().toISOString()
                  const nextBundle: LocalInstantBundle = {
                    ...instantBundle,
                    session: {
                      ...instantBundle.session,
                      status: 'completed',
                      completedAt: nowIso,
                    },
                    history: [
                      {
                        id: instantBundle.session.id,
                        sessionId: instantBundle.session.id,
                        seasonId: instantBundle.session.seasonId,
                        seasonNumber: instantBundle.session.seasonNumber,
                        weekNumber: instantBundle.session.weekNumber,
                        mysteryId: instantBundle.session.mysteryId,
                        mysteryTitle: instantBundle.session.briefingSnapshot.title,
                        category: instantBundle.session.briefingSnapshot.category,
                        contentVersion: instantBundle.session.contentVersion,
                        familyId: famId,
                        familyName: famName,
                        meetingDate: instantBundle.session.meetingDate,
                        isCorrect: Boolean(instantBundle.session.isCorrect),
                        hintsUsed: instantBundle.session.unlockedHintLevel,
                        participantCount: instantBundle.session.participantMemberIds.length,
                        cluesSharedCount: instantBundle.session.sharedCluesCount,
                        submittedAnswerDisplay:
                          instantBundle.session.submittedAnswerDisplay ?? 'Submitted',
                        correctAnswerDisplay:
                          instantBundle.solution.solution.correctAnswerDisplay,
                        completedAt: nowIso,
                      },
                      ...instantBundle.history,
                    ],
                  }
                  saveInstantLocalBundle(famId, nextBundle)
                  setInstantBundle(nextBundle)
                }
              }}
              onSendCampusCheer={async (payload) => {
                if (useCloud || codeMystery.campusBoard.length > 0) {
                  await sendCampusCheerRecord({
                    fromFamilyId: famId,
                    fromFamilyName: famName,
                    fromMemberId: codePortal.memberId,
                    fromMemberCode: codePortal.code,
                    fromMemberName: codePortal.fullName,
                    ...payload,
                  })
                  return
                }
                if (instantBundle) {
                  setInstantBundle(
                    applyLocalCampusCheer(instantBundle, {
                      fromFamilyId: famId,
                      fromFamilyName: famName,
                      fromMemberId: codePortal.memberId,
                      fromMemberName: codePortal.fullName,
                      ...payload,
                    }),
                  )
                }
              }}
            />
          ) : null
        }
        />
      </>
    )
  }

  if (!firebaseUser) {
    return (
      <>
        {returnToMomentsBar}
        <AuthScreen
          authError={authError}
          codeError={codeError}
          codeBusy={codeBusy}
          onMemberCodeSubmit={handleMemberCodeSubmit}
          onGoogleSignIn={signInWithGoogle}
          onGoogleRedirectSignIn={signInWithGoogleRedirect}
        />
      </>
    )
  }

  if (!firebaseUser.emailVerified || !profile || profile.status !== 'active') {
    return (
      <>
        {returnToMomentsBar}
        <AccessPendingScreen
          email={firebaseUser.email ?? ''}
          emailVerified={firebaseUser.emailVerified}
          profile={profile}
          authError={authError}
          canInitializeFirstLeader={canInitializeFirstLeader}
          onInitializeFirstLeader={initializeAsFirstLeader}
          onClaimInvitation={claimInvitationCode}
          onSignOut={signOut}
        />
      </>
    )
  }

  if (isMemberOrParentActive) {
    if (!portal) {
      return (
        <>
          {returnToMomentsBar}
          <main className="ls-auth-shell" aria-busy="true">
            <section className="ls-auth-card">
              <div className="ls-auth-brand">
                <img src="/pwa-192x192.png" alt="Love Sharing" className="ls-brand-icon" />
                <div>
                  <h1 className="ls-auth-title">Love Sharing</h1>
                  <p className="ls-auth-sub">Loading profile…</p>
                </div>
              </div>
              {dataError ? (
                <p className="ls-error-line" role="alert">
                  {dataError}
                </p>
              ) : null}
              <button
                type="button"
                className="ls-btn ls-btn-ghost ls-btn-full"
                onClick={signOut}
              >
                Sign out
              </button>
            </section>
          </main>
        </>
      )
    }

    const familyName = portal.ownFamily?.name ?? 'Your Family'
    const viewerIsFamilyParent = Boolean(
      memberMysteryFamilyId && profile.parentFamilyIds.includes(memberMysteryFamilyId),
    )

    return (
      <>
        {returnToMomentsBar}
        <MemberPortalView
        profile={profile}
        portal={portal}
        onSignOut={signOut}
        mysteryEntrySlot={
          memberMysteryFamilyId ? (
            <MysteryQuestEntryCard
              familyName={familyName}
              activeSession={memberMystery.activeSession}
              completedCount={memberMystery.history.length}
              campusBoard={memberMystery.campusBoard}
              campusCheers={memberMystery.campusCheers}
              onOpenQuest={() => {
                setMemberMysteryInitialTab(undefined)
                setMemberMysteryOpen(true)
              }}
              onOpenCampusHall={() => {
                setMemberMysteryInitialTab('campus')
                setMemberMysteryOpen(true)
              }}
            />
          ) : null
        }
        mysteryFullView={
          memberMysteryOpen && memberMysteryFamilyId ? (
            <MysteryQuestMemberHub
              familyId={memberMysteryFamilyId}
              familyName={familyName}
              viewerMemberId={profile.memberId}
              viewerMemberCode={portal.ownMember?.memberCode ?? null}
              viewerName={portal.ownMember?.fullName ?? profile.displayName}
              viewerIsFamilyParent={viewerIsFamilyParent}
              viewerIsLeader={false}
              familyMembers={memberPortalFamilyMembers}
              initialTab={memberMysteryInitialTab}
              session={memberMystery.activeSession}
              clues={memberMystery.clues}
              contributions={memberMystery.contributions}
              submission={memberMystery.submission}
              solution={memberMystery.solution}
              history={memberMystery.history}
              campusBoard={memberMystery.campusBoard}
              campusCheers={memberMystery.campusCheers}
              onBack={() => setMemberMysteryOpen(false)}
              onShareClue={async (clueId, sharedNote, discussed) => {
                if (!memberMystery.activeSession) return
                await shareOwnClueRecord({
                  sessionId: memberMystery.activeSession.id,
                  familyId: memberMystery.activeSession.familyId,
                  clueId,
                  sharedNote,
                  discussed,
                })
              }}
              onAddContribution={async (payload) => {
                if (!memberMystery.activeSession) return
                await addMysteryContributionRecord({
                  sessionId: memberMystery.activeSession.id,
                  familyId: memberMystery.activeSession.familyId,
                  authorUid: firebaseUser.uid,
                  authorMemberId: profile.memberId,
                  authorName: portal.ownMember?.fullName ?? profile.displayName,
                  ...payload,
                })
              }}
              onAdvanceStage={async (nextStage) => {
                if (!memberMystery.activeSession) return
                await advanceMysterySessionStageRecord(
                  memberMystery.activeSession.id,
                  nextStage,
                  memberMystery.activeSession.familyId,
                )
              }}
              onUnlockHint={async (nextLevel) => {
                if (!memberMystery.activeSession) return
                await unlockMysterySessionHintRecord(memberMystery.activeSession.id, nextLevel)
              }}
              onSubmitOfficialAnswer={async (payload) => {
                if (!memberMystery.activeSession) return
                await submitOfficialMysteryAnswerRecord({
                  session: memberMystery.activeSession,
                  actorUid: firebaseUser.uid,
                  actorMemberId: profile.memberId,
                  actorName: portal.ownMember?.fullName ?? profile.displayName,
                  ...payload,
                })
              }}
              onCompleteSession={async () => {
                if (!memberMystery.activeSession) return
                await completeMysterySessionRecord(memberMystery.activeSession.id)
              }}
              onSendCampusCheer={async (payload) => {
                await sendCampusCheerRecord({
                  fromFamilyId: memberMysteryFamilyId,
                  fromFamilyName: familyName,
                  fromMemberId: profile.memberId,
                  fromMemberName: portal.ownMember?.fullName ?? profile.displayName,
                  ...payload,
                })
              }}
            />
          ) : null
        }
        />
      </>
    )
  }

  const actor: ActorInfo = {
    uid: firebaseUser.uid,
    email: profile.email,
    displayName: profile.displayName,
  }

  const runAction = async <T,>(
    fn: () => Promise<T>,
    successMsg?: string,
    refreshPortals:
      | boolean
      | {
          onlyFamilyIds?: Iterable<string | null | undefined>
          onlyMemberIds?: Iterable<string | null | undefined>
        } = false,
  ): Promise<T> => {
    setDataError('')
    try {
      const result = await fn()
      if (refreshPortals === true) {
        await syncMemberPortalsFromFirestore(actor)
      } else if (refreshPortals) {
        await syncMemberPortalsFromFirestore(actor, refreshPortals)
      }
      if (successMsg) setFeedback(successMsg)
      return result
    } catch (err) {
      const msg = extractUserFacingError(err)
      setDataError(msg)
      throw new Error(msg)
    }
  }

  return (
    <LeaderShell
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      leaderName={profile.displayName}
      leaderEmail={profile.email}
      feedback={dataError || feedback}
      onDismissFeedback={() => {
        setFeedback('')
        setDataError('')
      }}
      onSignOut={signOut}
      onBackToMoments={() => setShowMomentsFront(true)}
    >
      {!workspace ? (
        <section className="ls-sheet">
          <p className="ls-muted-sm">Loading…</p>
        </section>
      ) : (
        <>
          {activeTab === 'overview' ? (
            <LeaderOverviewView
              workspace={workspace}
              onNavigate={setActiveTab}
              busy={seedBusy}
              onImportLoveShare2019={async () => {
                setSeedBusy(true)
                try {
                  const res = await runAction(() =>
                    importLoveShare2019DirectoryIntoFirestore(actor),
                  )
                  setFeedback(
                    res.membersAdded > 0
                      ? `Synced ${res.membersAdded} members.`
                      : 'Directory synced.',
                  )
                } finally {
                  setSeedBusy(false)
                }
              }}
            />
          ) : null}

          {activeTab === 'members' ? (
            <LeaderMembersView
              workspace={workspace}
              onAddMember={async (input) => {
                const existingCodes = workspace.members
                  .map((m) => resolveMemberCode(m.id, m.memberCode))
                  .filter((c): c is string => Boolean(c))
                const created = await runAction(() =>
                  addMemberRecord(actor, input, existingCodes),
                )
                setFeedback(
                  created.queuedOffline
                    ? `Added ${input.fullName.trim()} (#${created.memberCode}) — saved offline and will sync automatically.`
                    : `Added ${input.fullName.trim()} (#${created.memberCode}).`,
                )
              }}
              onUpdateMember={async (input) => {
                const prevMember = workspace.members.find((m) => m.id === input.memberId)
                await runAction(
                  () => updateMemberRecord(actor, workspace, input),
                  `Saved ${input.fullName.trim()}.`,
                  {
                    onlyMemberIds: [input.memberId],
                    onlyFamilyIds: [prevMember?.familyId],
                  },
                )
              }}
              onFetchLatestDirectory={async () => {
                if (autoSyncPromiseRef.current) {
                  try {
                    await autoSyncPromiseRef.current
                  } catch {
                    // Proceed to read current Firestore state even if background sync errored
                  }
                }
                const live = await loadLatestDirectorySnapshotFromFirestore()
                setWorkspace((prev) =>
                  prev
                    ? {
                        ...prev,
                        families: live.families,
                        members: live.members,
                        parentAssignments: live.parentAssignments,
                        semesters: live.semesters,
                      }
                    : prev,
                )
                const semesterLabel =
                  live.semesters.find((s) => s.status === 'active')?.name ??
                  live.semesters[0]?.name ??
                  'Love Share 2019'
                return {
                  groups: buildWorkspaceMemberIdGroups({
                    families: live.families,
                    members: live.members,
                    parentAssignments: live.parentAssignments,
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
                await runAction(() => createFamilyRecord(actor, name), `Created ${name.trim()}.`)
              }}
              onRenameFamily={async (family, name) => {
                await runAction(
                  () => renameFamilyRecord(actor, family, name),
                  `Renamed to ${name.trim()}.`,
                  { onlyFamilyIds: [family.id] },
                )
              }}
              onArchiveFamily={async (familyId) => {
                await runAction(
                  () => archiveFamilyRecord(actor, workspace, familyId),
                  'Family archived.',
                )
              }}
              onAssignMember={async (memberId, familyId) => {
                const prevMember = workspace.members.find((m) => m.id === memberId)
                await runAction(
                  () => assignMemberFamilyRecord(actor, workspace, memberId, familyId),
                  familyId ? 'Assigned.' : 'Unassigned.',
                  {
                    onlyMemberIds: [memberId],
                    onlyFamilyIds: [prevMember?.familyId, familyId],
                  },
                )
              }}
              onAssignParent={async (input) => {
                await runAction(
                  () => assignFamilyParentRecord(actor, workspace, input),
                  'Parent assigned.',
                  { onlyFamilyIds: [input.familyId], onlyMemberIds: [input.memberId] },
                )
              }}
              onEndParent={async (assignmentId) => {
                const target = workspace.parentAssignments.find((p) => p.id === assignmentId)
                await runAction(
                  () => endFamilyParentRecord(actor, workspace, assignmentId),
                  'Parent ended.',
                  { onlyFamilyIds: [target?.familyId], onlyMemberIds: [target?.memberId] },
                )
              }}
              importBusy={seedBusy}
              onImportLoveShare2019={async () => {
                setSeedBusy(true)
                try {
                  await runAction(() => importLoveShare2019DirectoryIntoFirestore(actor), 'Synced.')
                } finally {
                  setSeedBusy(false)
                }
              }}
            />
          ) : null}

          {activeTab === 'activities' ? (
            <LeaderActivitiesView
              workspace={workspace}
              onStartSemester={async (input) => {
                await runAction(
                  () => startSemesterRecord(actor, workspace, input),
                  `Started ${input.name.trim()}.`,
                  true,
                )
              }}
              onCloseSemester={async (semester, endDate) => {
                await runAction(
                  () => closeSemesterRecord(actor, workspace, semester, endDate),
                  `Closed ${semester.name}.`,
                  true,
                )
              }}
              onSavePolicy={async (input) => {
                await runAction(
                  () => saveCompetitionPolicyRecord(actor, workspace, input),
                  'Policy saved.',
                  true,
                )
              }}
              onCreateActivity={async (input) => {
                return runAction(
                  () => createActivityRecord(actor, workspace, input),
                  `Assigned ${input.name.trim()}.`,
                  input.familyId ? { onlyFamilyIds: [input.familyId] } : true,
                )
              }}
              onDeleteActivity={async (activity) => {
                await runAction(
                  () => deleteActivityRecord(actor, activity),
                  `Removed ${activity.name}.`,
                  activity.familyId ? { onlyFamilyIds: [activity.familyId] } : true,
                )
              }}
              onRecordParticipation={async (input) => {
                await runAction(
                  () => recordMemberParticipation(actor, workspace, input),
                  undefined,
                  { onlyMemberIds: [input.member.id], onlyFamilyIds: [input.member.familyId] },
                )
              }}
              onBulkRecordParticipation={async (input) => {
                const res = await runAction(
                  () => recordBulkMemberParticipation(actor, workspace, input),
                  undefined,
                  false,
                )
                if (res.updatedCount > 0) {
                  setFeedback(`Marked ${res.updatedCount} members participated.`)
                }
              }}
              onRecordPointTx={async (input) => {
                await runAction(
                  () => recordManualPointTransaction(actor, input),
                  'Points recorded.',
                  input.memberId || input.familyIdAtTime
                    ? { onlyMemberIds: [input.memberId], onlyFamilyIds: [input.familyIdAtTime] }
                    : true,
                )
              }}
              onReverseTx={async (tx, reason) => {
                await runAction(
                  () => reversePointTransactionRecord(actor, tx, reason),
                  'Reversed.',
                  tx.memberId || tx.familyIdAtTime
                    ? { onlyMemberIds: [tx.memberId], onlyFamilyIds: [tx.familyIdAtTime] }
                    : true,
                )
              }}
              onResetAllPointsTo50={async () => {
                await runAction(
                  () => resetAllMembersToStartingPoints(actor, 50),
                  'All members set to 50 pts.',
                  false,
                )
              }}
            />
          ) : null}

          {activeTab === 'mystery' ? (
            <MysteryQuestLeaderView
              families={workspace.families}
              members={workspace.members}
              seasons={leaderMystery.seasons}
              library={leaderMystery.library}
              sessions={leaderMystery.sessions}
              cluesBySessionId={leaderMystery.cluesBySessionId}
              history={leaderMystery.history}
              campusBoard={leaderMystery.campusBoard}
              campusCheers={leaderMystery.campusCheers}
              onSeedSeason1Catalog={async () => {
                await runAction(
                  () => seedSeason1CatalogToFirestore(actor),
                  '52 የአማርኛ የቤተሰብ ሚስጥር ጨዋታዎች ተዘምነዋል።',
                )
              }}
              onCreateSeason={async (payload) => {
                await runAction(
                  () => createMysterySeasonRecord(actor, payload),
                  `ምዕራፍ ${payload.seasonNumber} ተፈጥሯል።`,
                )
              }}
              onSaveMystery={async (mystery) => {
                await runAction(
                  () => saveMysteryDefinitionRecord(actor, mystery, leaderMystery.library),
                  `«${mystery.title}» ተቀምጧል።`,
                )
              }}
              onUpdateMysteryStatus={async (mysteryId, status) => {
                await runAction(
                  () => updateMysteryStatusRecord(actor, mysteryId, status),
                  'የጨዋታው ሁኔታ ተዘምኗል።',
                )
              }}
              onScheduleSession={async (payload) => {
                await runAction(
                  () =>
                    scheduleMysterySessionRecord(actor, {
                      ...payload,
                      existingSessions: leaderMystery.sessions,
                      existingHistory: leaderMystery.history,
                    }),
                  `«${payload.mystery.title}» ለ${payload.family.name} ተመድቧል።`,
                )
              }}
              onLaunchAllFamilies={async (payload) => {
                return runAction(
                  () =>
                    launchWeeklyMysteryForAllFamilies(actor, {
                      ...payload,
                      families: workspace.families,
                      members: workspace.members,
                      library: leaderMystery.library,
                      existingSessions: leaderMystery.sessions,
                      existingHistory: leaderMystery.history,
                    }),
                  `ሳምንት ${payload.weekNumber} ለሁሉም ንቁ ቤተሰቦች ተልኳል!`,
                )
              }}
              onUpdateSessionStatus={async (sessionId, status) => {
                const famId = leaderMystery.sessions.find((s) => s.id === sessionId)?.familyId
                await runAction(
                  () => updateMysterySessionStatusRecord(sessionId, status, famId),
                  'የጨዋታው ሁኔታ ተቀይሯል።',
                )
              }}
              onAdvanceSessionStage={async (sessionId, nextStage) => {
                const famId = leaderMystery.sessions.find((s) => s.id === sessionId)?.familyId
                await runAction(
                  () => advanceMysterySessionStageRecord(sessionId, nextStage, famId),
                  `ጨዋታው ወደ ደረጃ ${nextStage} አልፏል።`,
                )
              }}
              onUnlockSessionHint={async (sessionId, nextLevel) => {
                await runAction(
                  () => unlockMysterySessionHintRecord(sessionId, nextLevel),
                  `ፍንጭ ${nextLevel} ተከፍቷል።`,
                )
              }}
              onReleaseOrReassignClue={async (payload) => {
                const existingClue = (leaderMystery.cluesBySessionId[payload.sessionId] ?? []).find(
                  (c) => c.id === payload.clueId,
                )
                if (!existingClue) return
                await runAction(
                  () => releaseOrReassignClueRecord({ ...payload, existingClue }),
                  'የፍንጩ ምደባ ተዘምኗል።',
                )
              }}
              onAddLateMember={async (payload) => {
                const existingClues = leaderMystery.cluesBySessionId[payload.session.id] ?? []
                await runAction(
                  () =>
                    addLateMemberToSessionRecord({
                      session: payload.session,
                      existingClues,
                      member: payload.member,
                    }),
                  `${payload.member.fullName} ወደ ጨዋታው ገብቷል።`,
                )
              }}
              onAuthorizeReveal={async (sessionId) => {
                const famId = leaderMystery.sessions.find((s) => s.id === sessionId)?.familyId
                await runAction(
                  () => authorizeMysteryRevealRecord(sessionId, famId),
                  'መልሱ ለቤተሰቡ ተገልጧል።',
                )
              }}
              onCompleteSession={async (sessionId) => {
                await runAction(
                  () => completeMysterySessionRecord(sessionId),
                  'ጨዋታው ተጠናቆ በታሪክ ተመዝግቧል።',
                )
              }}
              onSendCampusCheer={async (payload) => {
                await runAction(
                  () =>
                    sendCampusCheerRecord({
                      fromFamilyId: 'department',
                      fromFamilyName: 'ፍቅር ማካፈል ዲፓርትመንት',
                      fromMemberId: null,
                      fromMemberName: profile.displayName || 'የዲፓርትመንት መሪ',
                      ...payload,
                    }),
                  `ማበረታቻ ለ${payload.toFamilyName} ተልኳል።`,
                )
              }}
            />
          ) : null}

          {activeTab === 'moments' ? (
            <LeaderMomentsView
              leaderName={profile.displayName || 'Leadership Team'}
              familyNames={workspace.families.filter((f) => f.status === 'active').map((f) => f.name)}
              onBackToFeed={() => setShowMomentsFront(true)}
              onFeedback={(msg) => setFeedback(msg)}
            />
          ) : null}

          {activeTab === 'continuity' ? (
            <LeaderContinuityView
              workspace={workspace}
              currentUid={firebaseUser.uid}
              onCreateInvitation={(input) =>
                runAction(
                  () => createAccountInvitation(actor, workspace, input),
                  `Invite created for ${input.targetEmail.trim().toLowerCase()}.`,
                )
              }
              onUpdateUserAccess={async (input) => {
                await runAction(
                  () => approveOrUpdateUserAccess(actor, workspace, input),
                  `Updated ${input.targetUser.email}.`,
                )
              }}
              onBuildBackupPayload={() => loadCompleteBackupPayloadFromFirestore(actor)}
            />
          ) : null}
        </>
      )}
    </LeaderShell>
  )
}

export function LoveSharingApp() {
  const previewRole = getDevPreviewRole()
  if (previewRole) {
    return (
      <Suspense fallback={<ViewSuspenseFallback />}>
        <OfflineIndicator />
        <PWAInstallBanner />
        <PreviewWorkbench role={previewRole} />
      </Suspense>
    )
  }

  return (
    <AuthProvider>
      <OfflineIndicator />
      <PWAInstallBanner />
      <Suspense fallback={<ViewSuspenseFallback />}>
        <AuthenticatedWorkspace />
      </Suspense>
    </AuthProvider>
  )
}
