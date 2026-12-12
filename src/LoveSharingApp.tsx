import { useEffect, useRef, useState } from 'react'
import { AuthProvider, useAuth } from './firebase/authContext'
import { extractUserFacingError } from './firebase/errorHandler'
import {
  addMemberRecord,
  approveOrUpdateUserAccess,
  archiveFamilyRecord,
  assignFamilyParentRecord,
  assignMemberFamilyRecord,
  buildBackupPayloadFromWorkspace,
  closeSemesterRecord,
  createAccountInvitation,
  createActivityRecord,
  createFamilyRecord,
  deleteActivityRecord,
  endFamilyParentRecord,
  ensureOnlyLoveShare2019Directory,
  importLoveShare2019DirectoryIntoFirestore,
  loadMemberPortalByCode,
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
import { AccessPendingScreen, AuthScreen } from './components/AuthScreen'
import { LeaderShell, type LeaderTab } from './components/LeaderShell'
import { LeaderOverviewView } from './components/LeaderOverviewView'
import { LeaderMembersView } from './components/LeaderMembersView'
import { LeaderFamiliesView } from './components/LeaderFamiliesView'
import { LeaderActivitiesView } from './components/LeaderActivitiesView'
import { LeaderContinuityView } from './components/LeaderContinuityView'
import { CodeMemberProfileView, MemberPortalView } from './components/MemberPortalView'
import { OfflineIndicator } from './components/PWAInstallButton'
import { PreviewWorkbench, type PreviewRole } from './components/PreviewWorkbench'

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
    canInitializeFirstLeader,
    signInWithGoogle,
    signInWithGoogleRedirect,
    initializeAsFirstLeader,
    claimInvitationCode,
    signOut,
  } = useAuth()

  const [activeTab, setActiveTab] = useState<LeaderTab>('overview')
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
        if (docData) {
          setCodePortal(docData)
        } else {
          clearSavedMemberCode()
          setActiveMemberCode(null)
          setCodePortal(null)
        }
      },
      () => {
        setCodeBusy(false)
      },
    )
    return unsub
  }, [firebaseUser, activeMemberCode])

  useEffect(() => {
    if (!isLeaderActive) {
      setWorkspace(null)
      autoSyncedUidRef.current = null
      return
    }
    setDataError('')
    const unsub = subscribeLeaderWorkspace(
      (data) => setWorkspace(data),
      (err) => setDataError(extractUserFacingError(err)),
    )
    return unsub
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
    ensureOnlyLoveShare2019Directory(leaderActor)
      .then((res) => {
        if (cancelled || !res) return
        if (res.familiesAdded > 0 || res.membersAdded > 0) {
          setFeedback(`Synced ${res.membersAdded} members across ${res.familiesAdded} families.`)
        }
      })
      .catch((err) => {
        if (!cancelled) setDataError(extractUserFacingError(err))
      })
      .finally(() => {
        if (!cancelled) setSeedBusy(false)
      })

    return () => {
      cancelled = true
    }
  }, [isLeaderActive, firebaseUser, profile])

  useEffect(() => {
    if (!isMemberOrParentActive || !profile) {
      return
    }
    const unsub = subscribeScopedMemberOrParentPortal(
      profile,
      (data) => {
        setDataError('')
        setPortal(data)
      },
      (err) => setDataError(extractUserFacingError(err)),
    )
    return unsub
  }, [isMemberOrParentActive, profile])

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

  if (loading) {
    return (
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
    )
  }

  if (!firebaseUser && codePortal) {
    return (
      <CodeMemberProfileView
        portal={codePortal}
        onUpdatePhoto={async (photoDataUrl) => {
          await updateMemberPortalPhoto(codePortal.code, photoDataUrl)
          setCodePortal((prev) => (prev ? { ...prev, photoDataUrl } : prev))
        }}
        onSignOut={handleCodeSignOut}
      />
    )
  }

  if (!firebaseUser) {
    return (
      <AuthScreen
        authError={authError}
        codeError={codeError}
        codeBusy={codeBusy}
        onMemberCodeSubmit={handleMemberCodeSubmit}
        onGoogleSignIn={signInWithGoogle}
        onGoogleRedirectSignIn={signInWithGoogleRedirect}
      />
    )
  }

  if (!firebaseUser.emailVerified || !profile || profile.status !== 'active') {
    return (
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
    )
  }

  if (isMemberOrParentActive) {
    if (!portal) {
      return (
        <main className="ls-auth-shell" aria-busy="true">
          <section className="ls-auth-card">
            <div className="ls-auth-brand">
              <img src="/pwa-192x192.png" alt="Love Sharing" className="ls-brand-icon" />
              <div>
                <h1 className="ls-auth-title">Love Sharing</h1>
                <p className="ls-auth-sub">Loading profile…</p>
              </div>
            </div>
            {dataError ? <p className="ls-error-line">{dataError}</p> : null}
          </section>
        </main>
      )
    }

    return <MemberPortalView profile={profile} portal={portal} onSignOut={signOut} />
  }

  const actor: ActorInfo = {
    uid: firebaseUser.uid,
    email: profile.email,
    displayName: profile.displayName,
  }

  const runAction = async <T,>(
    fn: () => Promise<T>,
    successMsg?: string,
    refreshPortals = false,
  ): Promise<T> => {
    setDataError('')
    try {
      const result = await fn()
      if (refreshPortals) {
        await syncMemberPortalsFromFirestore(actor)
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
                  .map((m) => m.memberCode)
                  .filter((c): c is string => Boolean(c))
                const created = await runAction(() =>
                  addMemberRecord(actor, input, existingCodes),
                )
                setFeedback(`Added ${input.fullName.trim()} (#${created.memberCode}).`)
              }}
              onUpdateMember={async (input) => {
                await runAction(
                  () => updateMemberRecord(actor, workspace, input),
                  `Saved ${input.fullName.trim()}.`,
                  true,
                )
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
                  true,
                )
              }}
              onArchiveFamily={async (familyId) => {
                await runAction(
                  () => archiveFamilyRecord(actor, workspace, familyId),
                  'Family archived.',
                )
              }}
              onAssignMember={async (memberId, familyId) => {
                await runAction(
                  () => assignMemberFamilyRecord(actor, workspace, memberId, familyId),
                  familyId ? 'Assigned.' : 'Unassigned.',
                  true,
                )
              }}
              onAssignParent={async (input) => {
                await runAction(
                  () => assignFamilyParentRecord(actor, workspace, input),
                  'Parent assigned.',
                  true,
                )
              }}
              onEndParent={async (assignmentId) => {
                await runAction(
                  () => endFamilyParentRecord(actor, workspace, assignmentId),
                  'Parent ended.',
                  true,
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
                  true,
                )
              }}
              onDeleteActivity={async (activity) => {
                await runAction(
                  () => deleteActivityRecord(actor, activity),
                  `Removed ${activity.name}.`,
                  true,
                )
              }}
              onRecordParticipation={async (input) => {
                await runAction(
                  () => recordMemberParticipation(actor, workspace, input),
                  undefined,
                  true,
                )
              }}
              onRecordPointTx={async (input) => {
                await runAction(
                  () => recordManualPointTransaction(actor, input),
                  'Points recorded.',
                  true,
                )
              }}
              onReverseTx={async (tx, reason) => {
                await runAction(
                  () => reversePointTransactionRecord(actor, tx, reason),
                  'Reversed.',
                  true,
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
              onBuildBackupPayload={() => buildBackupPayloadFromWorkspace(actor, workspace)}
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
      <>
        <OfflineIndicator />
        <PreviewWorkbench role={previewRole} />
      </>
    )
  }

  return (
    <AuthProvider>
      <OfflineIndicator />
      <AuthenticatedWorkspace />
    </AuthProvider>
  )
}
