import { useMemo, useState, type FormEvent } from 'react'
import { Archive, Edit3, Phone, Plus, Upload, UserPlus } from 'lucide-react'
import type { FamilyDoc, LeaderWorkspaceData, ParentAssignmentDoc } from '../firebase/types'
import {
  canArchiveFamily,
  computeMemberPointsBalance,
  DEFAULT_MEMBER_STARTING_POINTS,
  isPolicyConfigured,
} from '../data/competitionPolicy'
import { LOVE_SHARE_2019_GROUPS } from '../data/loveShare2019Directory'
import { resolveMemberCode } from '../data/memberCodeModel'
import { AccessibleDialog } from './AccessibleDialog'

type LeaderFamiliesViewProps = {
  workspace: LeaderWorkspaceData
  onCreateFamily: (name: string) => Promise<void>
  onRenameFamily: (family: FamilyDoc, name: string) => Promise<void>
  onArchiveFamily: (familyId: string) => Promise<void>
  onAssignMember: (memberId: string, familyId: string | null) => Promise<void>
  onAssignParent: (input: {
    familyId: string
    memberId: string
    role: 'mother' | 'father'
  }) => Promise<void>
  onEndParent: (assignmentId: string) => Promise<void>
  onImportLoveShare2019?: () => Promise<void>
  importBusy?: boolean
}

export function LeaderFamiliesView({
  workspace,
  onCreateFamily,
  onRenameFamily,
  onArchiveFamily,
  onAssignMember,
  onAssignParent,
  onEndParent,
  onImportLoveShare2019,
  importBusy = false,
}: LeaderFamiliesViewProps) {
  const activeFamilies = workspace.families.filter((f) => f.status === 'active')
  const archivedFamilies = workspace.families.filter((f) => f.status === 'archived')
  const [selectedFamilyId, setSelectedFamilyId] = useState<string>(
    () => activeFamilies[0]?.id ?? workspace.families[0]?.id ?? '',
  )
  const effectiveSelectedId = workspace.families.some((f) => f.id === selectedFamilyId)
    ? selectedFamilyId
    : activeFamilies[0]?.id ?? workspace.families[0]?.id ?? ''
  const selectedFamily = workspace.families.find((f) => f.id === effectiveSelectedId) ?? null

  const [createOpen, setCreateOpen] = useState(false)
  const [renameOpen, setRenameOpen] = useState(false)
  const [assignMemberOpen, setAssignMemberOpen] = useState(false)
  const [assignParentOpen, setAssignParentOpen] = useState(false)
  const [archiveConfirm, setArchiveConfirm] = useState<FamilyDoc | null>(null)
  const [endParentConfirm, setEndParentConfirm] = useState<ParentAssignmentDoc | null>(null)
  const hasFullLoveShare2019 = LOVE_SHARE_2019_GROUPS.every(
    (group) =>
      workspace.families.some((family) => family.id === group.id) &&
      group.members.every((m) => workspace.members.some((wm) => wm.id === m.id)),
  )
  const [reassignConfirm, setReassignConfirm] = useState<{
    memberId: string
    memberName: string
    fromFamilyName: string
    toFamilyId: string
  } | null>(null)

  const [familyNameInput, setFamilyNameInput] = useState('')
  const [selectedMemberId, setSelectedMemberId] = useState('')
  const [selectedParentMemberId, setSelectedParentMemberId] = useState('')
  const [selectedParentRole, setSelectedParentRole] = useState<'mother' | 'father'>('mother')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const familyNameById = useMemo(
    () => new Map(workspace.families.map((f) => [f.id, f.name])),
    [workspace.families],
  )

  const activeMembers = useMemo(
    () => workspace.members.filter((m) => m.status === 'active'),
    [workspace.members],
  )

  const selectedFamilyMembers = selectedFamily
    ? activeMembers.filter((m) => m.familyId === selectedFamily.id)
    : []

  const selectedFamilyParents = selectedFamily
    ? workspace.parentAssignments.filter(
        (p) => p.familyId === selectedFamily.id && p.status === 'current',
      )
    : []

  const activeSemesterId =
    workspace.semesters.find((s) => s.status === 'active')?.id ??
    workspace.semesters[0]?.id ??
    null
  const startingPoints =
    workspace.competitionPolicies.find((p) => isPolicyConfigured(p))?.startingPoints ??
    DEFAULT_MEMBER_STARTING_POINTS

  const selectedFamilyPoints = useMemo(() => {
    if (!selectedFamily) return 0
    const base = selectedFamilyMembers.length * startingPoints
    const delta = workspace.pointTransactions
      .filter(
        (tx) =>
          tx.familyIdAtTime === selectedFamily.id &&
          (!activeSemesterId || tx.semesterId === activeSemesterId),
      )
      .reduce((sum, tx) => sum + tx.amount, 0)
    return Math.round(base + delta)
  }, [selectedFamily, selectedFamilyMembers.length, startingPoints, workspace.pointTransactions, activeSemesterId])

  const archiveCheck = selectedFamily
    ? canArchiveFamily({
        familyId: selectedFamily.id,
        members: workspace.members,
        parentAssignments: workspace.parentAssignments,
      })
    : { allowed: false as const, reason: '' }

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      await onCreateFamily(familyNameInput)
      setFamilyNameInput('')
      setCreateOpen(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Create failed.')
    } finally {
      setBusy(false)
    }
  }

  const handleRename = async (e: FormEvent) => {
    e.preventDefault()
    if (!selectedFamily) return
    setError('')
    setBusy(true)
    try {
      await onRenameFamily(selectedFamily, familyNameInput)
      setRenameOpen(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Rename failed.')
    } finally {
      setBusy(false)
    }
  }

  const handleAssignMemberSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!selectedFamily || !selectedMemberId) return
    const member = activeMembers.find((m) => m.id === selectedMemberId)
    if (!member) return

    if (member.familyId && member.familyId !== selectedFamily.id) {
      setReassignConfirm({
        memberId: member.id,
        memberName: member.fullName,
        fromFamilyName: familyNameById.get(member.familyId) ?? 'previous family',
        toFamilyId: selectedFamily.id,
      })
      return
    }

    setBusy(true)
    setError('')
    try {
      await onAssignMember(member.id, selectedFamily.id)
      setAssignMemberOpen(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Assign failed.')
    } finally {
      setBusy(false)
    }
  }

  const handleAssignParentSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!selectedFamily || !selectedParentMemberId) return
    setBusy(true)
    setError('')
    try {
      await onAssignParent({
        familyId: selectedFamily.id,
        memberId: selectedParentMemberId,
        role: selectedParentRole,
      })
      setAssignParentOpen(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Assign failed.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="ls-view-stack">
      <div className="ls-toolbar">
        <span className="ls-muted-sm ls-mono">
          {activeFamilies.length} active{archivedFamilies.length > 0 ? ` · ${archivedFamilies.length} archived` : ''}
        </span>
        <div className="ls-inline-actions">
          {!hasFullLoveShare2019 && onImportLoveShare2019 ? (
            <button
              type="button"
              className="ls-btn ls-btn-ghost ls-btn-sm"
              disabled={importBusy}
              onClick={onImportLoveShare2019}
            >
              <Upload size={15} aria-hidden="true" />
              <span>{importBusy ? 'Syncing…' : 'Sync'}</span>
            </button>
          ) : null}
          <button
            type="button"
            className="ls-btn ls-btn-primary ls-btn-sm"
            onClick={() => {
              setFamilyNameInput('')
              setError('')
              setCreateOpen(true)
            }}
          >
            <Plus size={15} aria-hidden="true" />
            <span>New family</span>
          </button>
        </div>
      </div>

      <div className="ls-split-layout">
        <aside className="ls-sheet ls-list-col" aria-label="Families">
          <div className="ls-mobile-select-wrap">
            <label htmlFor="mobile-family-select" className="ls-sr-only">
              Select family
            </label>
            <select
              id="mobile-family-select"
              className="ls-mobile-select"
              value={effectiveSelectedId}
              onChange={(e) => setSelectedFamilyId(e.target.value)}
            >
              {workspace.families.map((fam) => (
                <option key={fam.id} value={fam.id}>
                  {fam.name}
                </option>
              ))}
            </select>
          </div>

          <ul className="ls-selectable-list ls-desktop-only-list">
            {activeFamilies.map((fam) => {
              const memCount = activeMembers.filter((m) => m.familyId === fam.id).length
              return (
                <li key={fam.id}>
                  <button
                    type="button"
                    className={`ls-selectable-item ${fam.id === selectedFamily?.id ? 'ls-selectable-active' : ''}`}
                    onClick={() => setSelectedFamilyId(fam.id)}
                  >
                    <span className="ls-row-title">{fam.name}</span>
                    <span className="ls-muted-sm ls-mono">{memCount}</span>
                  </button>
                </li>
              )
            })}
            {archivedFamilies.map((fam) => (
              <li key={fam.id}>
                <button
                  type="button"
                  className={`ls-selectable-item ${fam.id === selectedFamily?.id ? 'ls-selectable-active' : ''}`}
                  onClick={() => setSelectedFamilyId(fam.id)}
                >
                  <span className="ls-row-title">{fam.name}</span>
                  <span className="ls-muted-sm">Archived</span>
                </button>
              </li>
            ))}
          </ul>
        </aside>

        <section className="ls-sheet" aria-label="Family details">
          {!selectedFamily ? (
            <p className="ls-muted-sm">No family selected</p>
          ) : (
            <div className="ls-view-stack">
              <div className="ls-sheet-head">
                <div>
                  <h2 className="ls-sheet-title">{selectedFamily.name}</h2>
                  <p className="ls-muted-sm ls-mono">
                    {selectedFamilyMembers.length} members · {selectedFamilyParents.length} parents · {selectedFamilyPoints} pts
                  </p>
                </div>

                {selectedFamily.status === 'active' ? (
                  <div className="ls-inline-actions">
                    <button
                      type="button"
                      className="ls-btn ls-btn-ghost ls-btn-sm"
                      onClick={() => {
                        setFamilyNameInput(selectedFamily.name)
                        setError('')
                        setRenameOpen(true)
                      }}
                    >
                      <Edit3 size={14} aria-hidden="true" />
                      <span>Rename</span>
                    </button>
                    <button
                      type="button"
                      className="ls-btn ls-btn-ghost ls-btn-sm"
                      onClick={() => {
                        setError('')
                        setArchiveConfirm(selectedFamily)
                      }}
                    >
                      <Archive size={14} aria-hidden="true" />
                      <span>Archive</span>
                    </button>
                  </div>
                ) : null}
              </div>

              <div className="ls-subblock">
                <div className="ls-sheet-head">
                  <h3 className="ls-sublabel">Parents</h3>
                  {selectedFamily.status === 'active' ? (
                    <button
                      type="button"
                      className="ls-btn ls-btn-ghost ls-btn-sm"
                      onClick={() => {
                        setSelectedParentMemberId(activeMembers[0]?.id ?? '')
                        setSelectedParentRole('mother')
                        setError('')
                        setAssignParentOpen(true)
                      }}
                    >
                      <UserPlus size={14} aria-hidden="true" />
                      <span>Assign</span>
                    </button>
                  ) : null}
                </div>

                {selectedFamilyParents.length === 0 ? (
                  <p className="ls-muted-sm">None</p>
                ) : (
                  <ul className="ls-clean-list">
                    {selectedFamilyParents.map((par) => {
                      const linkedMember = par.memberId
                        ? workspace.members.find((m) => m.id === par.memberId) ?? null
                        : null
                      const code = linkedMember
                        ? resolveMemberCode(linkedMember.id, linkedMember.memberCode)
                        : null
                      const phone = par.memberId ? workspace.memberPrivateMap[par.memberId] : undefined
                      return (
                        <li key={par.id} className="ls-list-row">
                          <div>
                            <p className="ls-row-title">
                              {code ? <span className="ls-mono ls-id-inline">#{code}</span> : null}
                              {par.parentName}
                            </p>
                            <p className="ls-muted-sm">
                              {par.role === 'mother' ? 'Mother' : 'Father'}
                            </p>
                            {phone ? (
                              <a
                                href={`tel:${phone.split('/')[0].trim()}`}
                                className="ls-phone-link ls-mono"
                              >
                                <Phone size={12} aria-hidden="true" />
                                <span>{phone}</span>
                              </a>
                            ) : null}
                          </div>
                          {selectedFamily.status === 'active' ? (
                            <button
                              type="button"
                              className="ls-text-btn"
                              onClick={() => setEndParentConfirm(par)}
                            >
                              End
                            </button>
                          ) : null}
                        </li>
                      )
                    })}
                  </ul>
                )}
              </div>

              <div className="ls-subblock">
                <div className="ls-sheet-head">
                  <h3 className="ls-sublabel">Members</h3>
                  {selectedFamily.status === 'active' ? (
                    <button
                      type="button"
                      className="ls-btn ls-btn-primary ls-btn-sm"
                      onClick={() => {
                        const firstCandidate =
                          activeMembers.find((m) => m.familyId !== selectedFamily.id)?.id ??
                          activeMembers[0]?.id ??
                          ''
                        setSelectedMemberId(firstCandidate)
                        setError('')
                        setAssignMemberOpen(true)
                      }}
                    >
                      <UserPlus size={14} aria-hidden="true" />
                      <span>Assign</span>
                    </button>
                  ) : null}
                </div>

                {selectedFamilyMembers.length === 0 ? (
                  <p className="ls-muted-sm">None</p>
                ) : (
                  <ul className="ls-clean-list">
                    {selectedFamilyMembers.map((member) => {
                      const phone = workspace.memberPrivateMap[member.id]
                      const code = resolveMemberCode(member.id, member.memberCode) ?? '---'
                      const pts = computeMemberPointsBalance({
                        memberId: member.id,
                        transactions: workspace.pointTransactions,
                        activeSemesterId,
                        startingPoints,
                      })
                      return (
                        <li key={member.id} className="ls-list-row">
                          <div>
                            <p className="ls-row-title">
                              <span className="ls-mono ls-id-inline">#{code}</span> {member.fullName}
                            </p>
                            {phone ? (
                              <a
                                href={`tel:${phone.split('/')[0].trim()}`}
                                className="ls-phone-link ls-mono"
                              >
                                <Phone size={12} aria-hidden="true" />
                                <span>{phone}</span>
                              </a>
                            ) : null}
                          </div>
                          <div className="ls-inline-actions">
                            <span className="ls-mono ls-score-accent ls-pts-tag">
                              {pts} pts
                            </span>
                            {selectedFamily.status === 'active' ? (
                              <button
                                type="button"
                                className="ls-text-btn"
                                onClick={() => onAssignMember(member.id, null)}
                              >
                                Remove
                              </button>
                            ) : null}
                          </div>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </div>
            </div>
          )}
        </section>
      </div>

      <AccessibleDialog open={createOpen} title="New family" onClose={() => setCreateOpen(false)}>
        <form className="ls-form" onSubmit={handleCreate}>
          <div className="ls-field">
            <label htmlFor="new-family-name">Name</label>
            <input
              id="new-family-name"
              type="text"
              placeholder="Group 10"
              value={familyNameInput}
              onChange={(e) => setFamilyNameInput(e.target.value)}
              required
            />
          </div>
          {error ? <p className="ls-error-line">{error}</p> : null}
          <div className="ls-actions-end">
            <button type="button" className="ls-btn ls-btn-ghost" onClick={() => setCreateOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="ls-btn ls-btn-primary" disabled={busy}>
              Create
            </button>
          </div>
        </form>
      </AccessibleDialog>

      <AccessibleDialog open={renameOpen} title="Rename family" onClose={() => setRenameOpen(false)}>
        <form className="ls-form" onSubmit={handleRename}>
          <div className="ls-field">
            <label htmlFor="rename-family-name">Name</label>
            <input
              id="rename-family-name"
              type="text"
              value={familyNameInput}
              onChange={(e) => setFamilyNameInput(e.target.value)}
              required
            />
          </div>
          {error ? <p className="ls-error-line">{error}</p> : null}
          <div className="ls-actions-end">
            <button type="button" className="ls-btn ls-btn-ghost" onClick={() => setRenameOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="ls-btn ls-btn-primary" disabled={busy}>
              Save
            </button>
          </div>
        </form>
      </AccessibleDialog>

      <AccessibleDialog
        open={assignMemberOpen}
        title="Assign member"
        onClose={() => setAssignMemberOpen(false)}
      >
        <form className="ls-form" onSubmit={handleAssignMemberSubmit}>
          <div className="ls-field">
            <label htmlFor="assign-member-select">Member</label>
            <select
              id="assign-member-select"
              value={selectedMemberId}
              onChange={(e) => setSelectedMemberId(e.target.value)}
            >
              {activeMembers
                .filter((m) => m.familyId !== selectedFamily?.id)
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.fullName}
                  </option>
                ))}
            </select>
          </div>
          {error ? <p className="ls-error-line">{error}</p> : null}
          <div className="ls-actions-end">
            <button
              type="button"
              className="ls-btn ls-btn-ghost"
              onClick={() => setAssignMemberOpen(false)}
            >
              Cancel
            </button>
            <button type="submit" className="ls-btn ls-btn-primary" disabled={busy || !selectedMemberId}>
              Assign
            </button>
          </div>
        </form>
      </AccessibleDialog>

      <AccessibleDialog
        open={reassignConfirm !== null}
        title="Transfer member"
        onClose={() => setReassignConfirm(null)}
      >
        <p className="ls-row-title">
          {reassignConfirm?.memberName}: {reassignConfirm?.fromFamilyName} → {selectedFamily?.name}
        </p>
        <div className="ls-actions-end ls-mt-md">
          <button
            type="button"
            className="ls-btn ls-btn-ghost"
            onClick={() => setReassignConfirm(null)}
          >
            Cancel
          </button>
          <button
            type="button"
            className="ls-btn ls-btn-primary"
            disabled={busy}
            onClick={async () => {
              if (!reassignConfirm) return
              setBusy(true)
              try {
                await onAssignMember(reassignConfirm.memberId, reassignConfirm.toFamilyId)
                setReassignConfirm(null)
                setAssignMemberOpen(false)
              } finally {
                setBusy(false)
              }
            }}
          >
            Transfer
          </button>
        </div>
      </AccessibleDialog>

      <AccessibleDialog
        open={assignParentOpen}
        title="Assign parent"
        onClose={() => setAssignParentOpen(false)}
      >
        <form className="ls-form" onSubmit={handleAssignParentSubmit}>
          <div className="ls-field">
            <label htmlFor="assign-parent-member">Member</label>
            <select
              id="assign-parent-member"
              value={selectedParentMemberId}
              onChange={(e) => setSelectedParentMemberId(e.target.value)}
            >
              {activeMembers.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.fullName}
                </option>
              ))}
            </select>
          </div>
          <div className="ls-field">
            <label htmlFor="assign-parent-role">Role</label>
            <select
              id="assign-parent-role"
              value={selectedParentRole}
              onChange={(e) => setSelectedParentRole(e.target.value as 'mother' | 'father')}
            >
              <option value="mother">Mother</option>
              <option value="father">Father</option>
            </select>
          </div>
          {error ? <p className="ls-error-line">{error}</p> : null}
          <div className="ls-actions-end">
            <button
              type="button"
              className="ls-btn ls-btn-ghost"
              onClick={() => setAssignParentOpen(false)}
            >
              Cancel
            </button>
            <button type="submit" className="ls-btn ls-btn-primary" disabled={busy}>
              Assign
            </button>
          </div>
        </form>
      </AccessibleDialog>

      <AccessibleDialog
        open={endParentConfirm !== null}
        title="End parent role"
        onClose={() => setEndParentConfirm(null)}
      >
        <p className="ls-row-title">
          {endParentConfirm?.parentName} · {selectedFamily?.name}
        </p>
        <div className="ls-actions-end ls-mt-md">
          <button
            type="button"
            className="ls-btn ls-btn-ghost"
            onClick={() => setEndParentConfirm(null)}
          >
            Cancel
          </button>
          <button
            type="button"
            className="ls-btn ls-btn-danger"
            disabled={busy}
            onClick={async () => {
              if (!endParentConfirm) return
              setBusy(true)
              try {
                await onEndParent(endParentConfirm.id)
                setEndParentConfirm(null)
              } finally {
                setBusy(false)
              }
            }}
          >
            End
          </button>
        </div>
      </AccessibleDialog>

      <AccessibleDialog
        open={archiveConfirm !== null}
        title={`Archive ${archiveConfirm?.name ?? ''}`}
        onClose={() => setArchiveConfirm(null)}
      >
        {!archiveCheck.allowed ? (
          <>
            <p className="ls-error-line">{archiveCheck.reason}</p>
            <div className="ls-actions-end ls-mt-md">
              <button
                type="button"
                className="ls-btn ls-btn-primary"
                onClick={() => setArchiveConfirm(null)}
              >
                OK
              </button>
            </div>
          </>
        ) : (
          <div className="ls-actions-end">
            <button
              type="button"
              className="ls-btn ls-btn-ghost"
              onClick={() => setArchiveConfirm(null)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="ls-btn ls-btn-danger"
              disabled={busy}
              onClick={async () => {
                if (!archiveConfirm) return
                setBusy(true)
                try {
                  await onArchiveFamily(archiveConfirm.id)
                  setArchiveConfirm(null)
                } finally {
                  setBusy(false)
                }
              }}
            >
              Archive
            </button>
          </div>
        )}
      </AccessibleDialog>
    </div>
  )
}
