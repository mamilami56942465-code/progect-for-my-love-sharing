import { useMemo, useState, type FormEvent } from 'react'
import { Download, FileText, Phone, Plus, Printer, Search } from 'lucide-react'
import type { LeaderWorkspaceData, MemberDoc } from '../firebase/types'
import { AccessibleDialog } from './AccessibleDialog'
import { formatAddisDateTime, todayAddisIsoDate } from '../data/dateUtils'
import {
  computeMemberPointsBalance,
  DEFAULT_MEMBER_STARTING_POINTS,
  isPolicyConfigured,
  PARTICIPATION_STATUS_LABELS,
} from '../data/competitionPolicy'
import { buildPrintableIdDocumentHtml, resolveMemberCode } from '../data/memberCodeModel'

type MemberFilterTab = 'all' | 'active' | 'inactive' | 'unassigned'

type LeaderMembersViewProps = {
  workspace: LeaderWorkspaceData
  onAddMember: (input: { fullName: string; phoneNumber: string }) => Promise<void>
  onUpdateMember: (input: {
    memberId: string
    fullName: string
    phoneNumber: string
    status: 'active' | 'inactive'
  }) => Promise<void>
}

export function LeaderMembersView({
  workspace,
  onAddMember,
  onUpdateMember,
}: LeaderMembersViewProps) {
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<MemberFilterTab>('all')
  const [addOpen, setAddOpen] = useState(false)
  const [idSheetOpen, setIdSheetOpen] = useState(false)
  const [detailMemberId, setDetailMemberId] = useState<string | null>(null)
  const [editMember, setEditMember] = useState<MemberDoc | null>(null)
  const [confirmInactivate, setConfirmInactivate] = useState<{
    member: MemberDoc
    fullName: string
    phoneNumber: string
  } | null>(null)

  const [fullName, setFullName] = useState('')
  const [phoneNumber, setPhoneNumber] = useState('')
  const [status, setStatus] = useState<'active' | 'inactive'>('active')
  const [formError, setFormError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const familyNameById = useMemo(
    () => new Map(workspace.families.map((f) => [f.id, f.name])),
    [workspace.families],
  )

  const memberCodeById = useMemo(() => {
    const map = new Map<string, string>()
    for (const m of workspace.members) {
      const code = resolveMemberCode(m.id, m.memberCode)
      if (code) map.set(m.id, code)
    }
    return map
  }, [workspace.members])

  const activeSemesterId =
    workspace.semesters.find((s) => s.status === 'active')?.id ??
    workspace.semesters[0]?.id ??
    null
  const startingPoints =
    workspace.competitionPolicies.find((p) => isPolicyConfigured(p))?.startingPoints ??
    DEFAULT_MEMBER_STARTING_POINTS

  const memberPointsById = useMemo(() => {
    const map = new Map<string, number>()
    for (const m of workspace.members) {
      map.set(
        m.id,
        computeMemberPointsBalance({
          memberId: m.id,
          transactions: workspace.pointTransactions,
          activeSemesterId,
          startingPoints,
        }),
      )
    }
    return map
  }, [workspace.members, workspace.pointTransactions, activeSemesterId, startingPoints])

  const filteredMembers = useMemo(() => {
    const q = search.trim().toLowerCase()
    return workspace.members
      .filter((m) => {
        if (filter === 'active' && m.status !== 'active') return false
        if (filter === 'inactive' && m.status !== 'inactive') return false
        if (filter === 'unassigned' && (m.status !== 'active' || m.familyId !== null)) return false
        if (!q) return true
        const fam = m.familyId ? (familyNameById.get(m.familyId) ?? '').toLowerCase() : ''
        const phone = (workspace.memberPrivateMap[m.id] ?? '').toLowerCase()
        const code = (memberCodeById.get(m.id) ?? '').toLowerCase()
        return (
          m.fullName.toLowerCase().includes(q) ||
          fam.includes(q) ||
          phone.includes(q) ||
          code.includes(q)
        )
      })
      .sort((a, b) => {
        const ca = memberCodeById.get(a.id) ?? '999'
        const cb = memberCodeById.get(b.id) ?? '999'
        return ca.localeCompare(cb)
      })
  }, [workspace.members, workspace.memberPrivateMap, familyNameById, memberCodeById, search, filter])

  const idSheetGroups = useMemo(() => {
    const groups: Array<{
      familyName: string
      parentsLabel: string
      members: Array<{ code: string; fullName: string }>
    }> = []

    const activeFamilies = workspace.families
      .filter((f) => f.status === 'active')
      .sort((a, b) => a.name.localeCompare(b.name))

    for (const fam of activeFamilies) {
      const famMembers = workspace.members
        .filter((m) => m.status === 'active' && m.familyId === fam.id)
        .map((m) => ({
          code: memberCodeById.get(m.id) ?? '---',
          fullName: m.fullName,
        }))
        .sort((a, b) => a.code.localeCompare(b.code))

      if (famMembers.length === 0) continue

      const parentsLabel = workspace.parentAssignments
        .filter((p) => p.familyId === fam.id && p.status === 'current')
        .map((p) => p.parentName)
        .join(' & ')

      groups.push({ familyName: fam.name, parentsLabel, members: famMembers })
    }

    const unassigned = workspace.members
      .filter((m) => m.status === 'active' && !m.familyId)
      .map((m) => ({
        code: memberCodeById.get(m.id) ?? '---',
        fullName: m.fullName,
      }))
      .sort((a, b) => a.code.localeCompare(b.code))

    if (unassigned.length > 0) {
      groups.push({ familyName: 'Unassigned', parentsLabel: '', members: unassigned })
    }

    return groups
  }, [workspace.families, workspace.members, workspace.parentAssignments, memberCodeById])

  const handleDownloadIdHtml = () => {
    const today = todayAddisIsoDate()
    const html = buildPrintableIdDocumentHtml({
      title: 'Love Sharing — Member IDs',
      generatedDate: today,
      groups: idSheetGroups,
    })
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `love-sharing-member-ids-${today}.html`
    a.click()
    URL.revokeObjectURL(url)
  }

  const handleDownloadIdCsv = () => {
    const today = todayAddisIsoDate()
    const rows = ['ID,Member,Family']
    for (const g of idSheetGroups) {
      for (const m of g.members) {
        const safeName = `"${m.fullName.replace(/"/g, '""')}"`
        const safeFam = `"${g.familyName.replace(/"/g, '""')}"`
        rows.push(`${m.code},${safeName},${safeFam}`)
      }
    }
    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `love-sharing-member-ids-${today}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const openAddDialog = () => {
    setFullName('')
    setPhoneNumber('')
    setStatus('active')
    setFormError('')
    setAddOpen(true)
  }

  const openEditDialog = (member: MemberDoc) => {
    setEditMember(member)
    setFullName(member.fullName)
    setPhoneNumber(workspace.memberPrivateMap[member.id] ?? '')
    setStatus(member.status)
    setFormError('')
  }

  const handleAddSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!fullName.trim()) {
      setFormError('Name required.')
      return
    }
    setSubmitting(true)
    setFormError('')
    try {
      await onAddMember({ fullName, phoneNumber })
      setAddOpen(false)
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Save failed.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleEditSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!editMember) return
    if (!fullName.trim()) {
      setFormError('Name required.')
      return
    }

    if (editMember.status === 'active' && status === 'inactive') {
      setConfirmInactivate({ member: editMember, fullName, phoneNumber })
      return
    }

    setSubmitting(true)
    setFormError('')
    try {
      await onUpdateMember({
        memberId: editMember.id,
        fullName,
        phoneNumber,
        status,
      })
      setEditMember(null)
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Update failed.')
    } finally {
      setSubmitting(false)
    }
  }

  const executeInactivation = async () => {
    if (!confirmInactivate) return
    setSubmitting(true)
    try {
      await onUpdateMember({
        memberId: confirmInactivate.member.id,
        fullName: confirmInactivate.fullName,
        phoneNumber: confirmInactivate.phoneNumber,
        status: 'inactive',
      })
      setConfirmInactivate(null)
      setEditMember(null)
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Update failed.')
    } finally {
      setSubmitting(false)
    }
  }

  const detailMember = detailMemberId
    ? workspace.members.find((m) => m.id === detailMemberId) ?? null
    : null

  return (
    <div className="ls-view-stack">
      <div className="ls-toolbar">
        <div className="ls-search-wrap">
          <Search size={16} aria-hidden="true" className="ls-search-icon" />
          <input
            type="search"
            className="ls-search-input"
            aria-label="Search members"
            placeholder="ID, name, family, phone"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <div className="ls-inline-actions">
          <button
            type="button"
            className="ls-btn ls-btn-ghost ls-btn-sm"
            onClick={() => setIdSheetOpen(true)}
          >
            <FileText size={15} aria-hidden="true" />
            <span>ID Sheet</span>
          </button>
          <button type="button" className="ls-btn ls-btn-primary ls-btn-sm" onClick={openAddDialog}>
            <Plus size={15} aria-hidden="true" />
            <span>Add</span>
          </button>
        </div>
      </div>

      <div className="ls-filter-tabs" role="tablist" aria-label="Filter members">
        {(
          [
            ['all', `All (${workspace.members.length})`],
            ['active', `Active (${workspace.members.filter((m) => m.status === 'active').length})`],
            [
              'unassigned',
              `Unassigned (${workspace.members.filter((m) => m.status === 'active' && !m.familyId).length})`,
            ],
            ['inactive', `Inactive (${workspace.members.filter((m) => m.status === 'inactive').length})`],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={filter === id}
            className={`ls-tab-btn ${filter === id ? 'ls-tab-btn-active' : ''}`}
            onClick={() => setFilter(id)}
          >
            {label}
          </button>
        ))}
      </div>

      <section className="ls-sheet ls-sheet-flush" aria-label="Members">
        {filteredMembers.length === 0 ? (
          <p className="ls-empty-state">No members</p>
        ) : (
          <>
            <div className="ls-desktop-table">
              <table className="ls-table">
                <thead>
                  <tr>
                    <th className="ls-col-id">ID</th>
                    <th>Name</th>
                    <th>Family</th>
                    <th className="ls-col-pts">Points</th>
                    <th>Phone</th>
                    <th className="ls-col-actions">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredMembers.map((member) => {
                    const code = memberCodeById.get(member.id) ?? '---'
                    const famName = member.familyId
                      ? familyNameById.get(member.familyId) ?? 'Assigned'
                      : 'Unassigned'
                    const phone = workspace.memberPrivateMap[member.id]
                    const pts = memberPointsById.get(member.id) ?? startingPoints

                    return (
                      <tr key={member.id}>
                        <td className="ls-mono ls-id-cell">{code}</td>
                        <td>
                          <button
                            type="button"
                            className="ls-row-link"
                            onClick={() => setDetailMemberId(member.id)}
                          >
                            {member.fullName}
                          </button>
                        </td>
                        <td className="ls-muted-sm">
                          {famName}
                          {member.status === 'inactive' ? ' · Inactive' : ''}
                        </td>
                        <td className="ls-mono ls-score-accent">
                          <strong>{pts} pts</strong>
                        </td>
                        <td className="ls-mono">
                          {phone ? (
                            <a href={`tel:${phone.split('/')[0].trim()}`} className="ls-phone-link">
                              <Phone size={12} aria-hidden="true" />
                              <span>{phone}</span>
                            </a>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="ls-col-actions">
                          <button
                            type="button"
                            className="ls-text-btn"
                            onClick={() => openEditDialog(member)}
                          >
                            Edit
                          </button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            <ul className="ls-mobile-cards">
              {filteredMembers.map((member) => {
                const code = memberCodeById.get(member.id) ?? '---'
                const famName = member.familyId
                  ? familyNameById.get(member.familyId) ?? 'Assigned'
                  : 'Unassigned'
                const phone = workspace.memberPrivateMap[member.id]
                const pts = memberPointsById.get(member.id) ?? startingPoints

                return (
                  <li key={member.id} className="ls-member-card">
                    <div className="ls-member-card-top">
                      <button
                        type="button"
                        className="ls-member-card-title"
                        onClick={() => setDetailMemberId(member.id)}
                      >
                        <span className="ls-code-tag ls-mono">{code}</span>
                        <span className="ls-row-title">{member.fullName}</span>
                      </button>
                      <div className="ls-inline-actions">
                        <span className="ls-mono ls-score-accent ls-pts-tag">
                          {pts} pts
                        </span>
                        <button
                          type="button"
                          className="ls-text-btn"
                          onClick={() => openEditDialog(member)}
                        >
                          Edit
                        </button>
                      </div>
                    </div>
                    <div className="ls-member-card-meta">
                      <span className="ls-muted-sm">{famName}</span>
                      {phone ? (
                        <a href={`tel:${phone.split('/')[0].trim()}`} className="ls-phone-link ls-mono">
                          <Phone size={12} aria-hidden="true" />
                          <span>{phone}</span>
                        </a>
                      ) : null}
                    </div>
                  </li>
                )
              })}
            </ul>
          </>
        )}
      </section>

      <AccessibleDialog
        open={idSheetOpen}
        title="3-Digit ID Document"
        size="wide"
        onClose={() => setIdSheetOpen(false)}
      >
        <div className="ls-view-stack">
          <div className="ls-inline-actions">
            <button
              type="button"
              className="ls-btn ls-btn-primary ls-btn-sm"
              onClick={handleDownloadIdHtml}
            >
              <Download size={15} aria-hidden="true" />
              <span>HTML Sheet</span>
            </button>
            <button
              type="button"
              className="ls-btn ls-btn-ghost ls-btn-sm"
              onClick={handleDownloadIdCsv}
            >
              <Download size={15} aria-hidden="true" />
              <span>CSV</span>
            </button>
            <button
              type="button"
              className="ls-btn ls-btn-ghost ls-btn-sm"
              onClick={() => window.print()}
            >
              <Printer size={15} aria-hidden="true" />
              <span>Print</span>
            </button>
          </div>

          <div className="ls-id-sheet-scroll">
            {idSheetGroups.map((group) => (
              <div key={group.familyName} className="ls-id-group">
                <div className="ls-id-group-head">
                  <h3 className="ls-sublabel">{group.familyName}</h3>
                  {group.parentsLabel ? (
                    <span className="ls-muted-sm">{group.parentsLabel}</span>
                  ) : null}
                </div>
                <ul className="ls-id-rows">
                  {group.members.map((m) => (
                    <li key={`${group.familyName}-${m.code}-${m.fullName}`} className="ls-id-row">
                      <span className="ls-mono ls-id-cell">{m.code}</span>
                      <span className="ls-row-title">{m.fullName}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </AccessibleDialog>

      <AccessibleDialog open={addOpen} title="Add member" onClose={() => setAddOpen(false)}>
        <form className="ls-form" onSubmit={handleAddSubmit}>
          <div className="ls-field">
            <label htmlFor="add-member-name">Full name</label>
            <input
              id="add-member-name"
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
            />
          </div>
          <div className="ls-field">
            <label htmlFor="add-member-phone">Phone</label>
            <input
              id="add-member-phone"
              type="tel"
              placeholder="09XXXXXXXX"
              value={phoneNumber}
              onChange={(e) => setPhoneNumber(e.target.value)}
            />
          </div>
          {formError ? (
            <p className="ls-error-line" role="alert">
              {formError}
            </p>
          ) : null}
          <div className="ls-actions-end">
            <button type="button" className="ls-btn ls-btn-ghost" onClick={() => setAddOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="ls-btn ls-btn-primary" disabled={submitting}>
              {submitting ? 'Saving…' : 'Save'}
            </button>
          </div>
        </form>
      </AccessibleDialog>

      <AccessibleDialog
        open={editMember !== null}
        title={editMember ? `Edit #${memberCodeById.get(editMember.id) ?? '---'}` : 'Edit member'}
        onClose={() => setEditMember(null)}
      >
        <form className="ls-form" onSubmit={handleEditSubmit}>
          <div className="ls-field">
            <label htmlFor="edit-member-name">Full name</label>
            <input
              id="edit-member-name"
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
            />
          </div>
          <div className="ls-field">
            <label htmlFor="edit-member-phone">Phone</label>
            <input
              id="edit-member-phone"
              type="tel"
              value={phoneNumber}
              onChange={(e) => setPhoneNumber(e.target.value)}
            />
          </div>
          <div className="ls-field">
            <label htmlFor="edit-member-status">Status</label>
            <select
              id="edit-member-status"
              value={status}
              onChange={(e) => setStatus(e.target.value as 'active' | 'inactive')}
            >
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </div>
          {formError ? (
            <p className="ls-error-line" role="alert">
              {formError}
            </p>
          ) : null}
          <div className="ls-actions-end">
            <button type="button" className="ls-btn ls-btn-ghost" onClick={() => setEditMember(null)}>
              Cancel
            </button>
            <button type="submit" className="ls-btn ls-btn-primary" disabled={submitting}>
              {submitting ? 'Saving…' : 'Save'}
            </button>
          </div>
        </form>
      </AccessibleDialog>

      <AccessibleDialog
        open={confirmInactivate !== null}
        title="Mark inactive"
        onClose={() => setConfirmInactivate(null)}
      >
        <p className="ls-row-title">{confirmInactivate?.member.fullName}</p>
        <div className="ls-actions-end ls-mt-md">
          <button
            type="button"
            className="ls-btn ls-btn-ghost"
            onClick={() => setConfirmInactivate(null)}
          >
            Cancel
          </button>
          <button
            type="button"
            className="ls-btn ls-btn-danger"
            onClick={executeInactivation}
            disabled={submitting}
          >
            Confirm
          </button>
        </div>
      </AccessibleDialog>

      <AccessibleDialog
        open={detailMember !== null}
        title={detailMember?.fullName ?? 'Member'}
        size="wide"
        onClose={() => setDetailMemberId(null)}
      >
        {detailMember ? (
          <div className="ls-view-stack">
            <div className="ls-pair-list">
              <div className="ls-pair-row">
                <span className="ls-muted-sm">ID</span>
                <span className="ls-mono ls-id-cell">
                  #{memberCodeById.get(detailMember.id) ?? '---'}
                </span>
              </div>
              <div className="ls-pair-row">
                <span className="ls-muted-sm">Family</span>
                <span className="ls-row-title">
                  {detailMember.familyId
                    ? familyNameById.get(detailMember.familyId) ?? detailMember.familyId
                    : 'Unassigned'}
                </span>
              </div>
              <div className="ls-pair-row">
                <span className="ls-muted-sm">Points</span>
                <span className="ls-mono ls-id-cell">
                  {computeMemberPointsBalance({
                    memberId: detailMember.id,
                    transactions: workspace.pointTransactions,
                    activeSemesterId:
                      workspace.semesters.find((s) => s.status === 'active')?.id ??
                      workspace.semesters[0]?.id ??
                      null,
                    startingPoints:
                      workspace.competitionPolicies.find((p) => isPolicyConfigured(p))
                        ?.startingPoints ?? DEFAULT_MEMBER_STARTING_POINTS,
                  })}{' '}
                  pts
                </span>
              </div>
              <div className="ls-pair-row">
                <span className="ls-muted-sm">Phone</span>
                <span className="ls-mono">
                  {workspace.memberPrivateMap[detailMember.id] ? (
                    <a
                      href={`tel:${workspace.memberPrivateMap[detailMember.id].split('/')[0].trim()}`}
                      className="ls-phone-link"
                    >
                      {workspace.memberPrivateMap[detailMember.id]}
                    </a>
                  ) : (
                    '—'
                  )}
                </span>
              </div>
            </div>

            <div>
              <h3 className="ls-sublabel">Activities</h3>
              {workspace.participationRecords.filter((p) => p.memberId === detailMember.id)
                .length === 0 ? (
                <p className="ls-muted-sm">None</p>
              ) : (
                <ul className="ls-clean-list">
                  {workspace.participationRecords
                    .filter((p) => p.memberId === detailMember.id)
                    .slice(0, 10)
                    .map((p) => {
                      const act = workspace.activities.find((a) => a.id === p.activityId)
                      return (
                        <li key={p.id} className="ls-audit-row">
                          <p className="ls-row-title">
                            {act?.name ?? p.activityId} · {PARTICIPATION_STATUS_LABELS[p.status]}
                          </p>
                          <p className="ls-muted-sm ls-mono">{formatAddisDateTime(p.recordedAt)}</p>
                        </li>
                      )
                    })}
                </ul>
              )}
            </div>
          </div>
        ) : null}
      </AccessibleDialog>
    </div>
  )
}
