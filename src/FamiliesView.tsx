import { useState } from 'react'
import type { DepartmentState, Family, FamilyParentRole } from './data/familyModel'
import {
  getCurrentFamilyParents,
  getFamilyMemberCounts,
  getFamilyMembers,
  validateDepartmentState,
} from './data/familyModel'
import type { Member } from './data/memberModel'
import {
  getFamilyPointHistory,
  getFamilyScore,
  getMemberPointBalance,
} from './data/participationModel'
import type { ParticipationState } from './data/participationModel'

type Props = {
  state: DepartmentState
  participationState: ParticipationState
  scoreSemesterId: string | null
  scoreIsActive: boolean
  selectedFamilyId: string | null
  onSelectFamily: (familyId: string | null) => void
  onCreate: () => void
  onRename: (family: Family) => void
  onArchive: (family: Family) => void
  onAssign: (familyId: string, memberId?: string) => void
  onAddParent: (familyId: string, memberId: string, role: FamilyParentRole) => void
  onUnassign: (member: Member) => void
  onEndParent: (assignmentId: string) => void
  onOpenMember: (member: Member, opener: HTMLElement) => void
  onAdjustFamilyPoints: (familyId: string) => void
  onAdjustMemberPoints: (memberId: string) => void
}

export function FamiliesView({
  state,
  participationState,
  scoreSemesterId,
  scoreIsActive,
  selectedFamilyId,
  onSelectFamily,
  onCreate,
  onRename,
  onArchive,
  onAssign,
  onAddParent,
  onUnassign,
  onEndParent,
  onOpenMember,
  onAdjustFamilyPoints,
  onAdjustMemberPoints,
}: Props) {
  const [showArchived, setShowArchived] = useState(false)
  const [parentCandidateId, setParentCandidateId] = useState('')
  const [parentRole, setParentRole] = useState<FamilyParentRole>('mother')
  const families = state.families.filter((family) =>
    showArchived ? family.status === 'archived' : family.status === 'active',
  )
  const selectedFamily = state.families.find((family) => family.id === selectedFamilyId)

  return (
    <section aria-labelledby="families-title" className="page-section">
      <header className="page-heading">
        <div>
          <p className="eyebrow">Department relationships</p>
          <h1 id="families-title">Families</h1>
          <p className="section-intro">Families are formed and led by deliberate leader decisions.</p>
        </div>
        <button className="button button-primary" onClick={onCreate}>Create family</button>
      </header>

      {validateDepartmentState(state).length > 0 && (
        <section aria-label="Data integrity warning" className="integrity-notice" role="alert">
          <strong>Some relationships need review</strong>
          <ul>
            {validateDepartmentState(state).map((error, index) => <li key={`${index}-${error}`}>{error}</li>)}
          </ul>
        </section>
      )}

      <div className="family-layout">
        <section aria-label="Family list" className="family-list-panel">
          <div className="family-list-heading">
            <h2>{showArchived ? 'Archived' : 'Active'} families</h2>
            <button
              aria-pressed={showArchived}
              className="text-button"
              onClick={() => {
                setShowArchived((current) => !current)
                onSelectFamily(null)
              }}
            >
              {showArchived ? 'Show active' : 'Show archived'}
            </button>
          </div>
          {families.length ? (
            <div className="family-list">
              {families.map((family) => {
                const counts = getFamilyMemberCounts(state).get(family.id)
                return (
                  <button
                    aria-current={selectedFamilyId === family.id ? 'true' : undefined}
                    className={`family-list-item ${selectedFamilyId === family.id ? 'selected' : ''}`}
                    key={family.id}
                    onClick={() => {
                      setParentCandidateId('')
                      setParentRole('mother')
                      onSelectFamily(family.id)
                    }}
                  >
                    <span className="family-list-name">{family.name}</span>
                    <span className="family-list-meta">
                      {counts?.members ?? 0} members · {counts?.parents ?? 0} parents
                    </span>
                    <span className={`family-status family-status-${family.status}`}>
                      {family.status === 'active' ? 'Active' : 'Archived'}
                    </span>
                  </button>
                )
              })}
            </div>
          ) : (
            <div className="family-empty-list">
              <p>{showArchived ? 'No archived families.' : 'No families yet.'}</p>
              {!showArchived && <button className="text-button" onClick={onCreate}>Create the first family</button>}
            </div>
          )}
        </section>

        {selectedFamily ? (
          <FamilyDetails
            family={selectedFamily}
            state={state}
            participationState={participationState}
            scoreSemesterId={scoreSemesterId}
            scoreIsActive={scoreIsActive}
            parentCandidateId={parentCandidateId}
            onParentCandidateChange={setParentCandidateId}
            parentRole={parentRole}
            onParentRoleChange={setParentRole}
            onRename={() => onRename(selectedFamily)}
            onArchive={() => onArchive(selectedFamily)}
            onAssign={(memberId) => onAssign(selectedFamily.id, memberId)}
            onAddParent={(memberId, role) => onAddParent(selectedFamily.id, memberId, role)}
            onUnassign={onUnassign}
            onEndParent={onEndParent}
            onOpenMember={onOpenMember}
            onAdjustFamilyPoints={() => onAdjustFamilyPoints(selectedFamily.id)}
            onAdjustMemberPoints={onAdjustMemberPoints}
          />
        ) : (
          <section className="family-detail-empty">
            <h2>{showArchived ? 'Choose an archived family' : 'Choose a family'}</h2>
            <p>
              {showArchived
                ? 'Archived records remain available for reference.'
                : 'Select a family to review its members and parent responsibilities.'}
            </p>
          </section>
        )}
      </div>
    </section>
  )
}

function FamilyDetails({
  family,
  state,
  participationState,
  scoreSemesterId,
  scoreIsActive,
  parentCandidateId,
  onParentCandidateChange,
  parentRole,
  onParentRoleChange,
  onRename,
  onArchive,
  onAssign,
  onAddParent,
  onUnassign,
  onEndParent,
  onOpenMember,
  onAdjustFamilyPoints,
  onAdjustMemberPoints,
}: {
  family: Family
  state: DepartmentState
  participationState: ParticipationState
  scoreSemesterId: string | null
  scoreIsActive: boolean
  parentCandidateId: string
  onParentCandidateChange: (memberId: string) => void
  parentRole: FamilyParentRole
  onParentRoleChange: (role: FamilyParentRole) => void
  onRename: () => void
  onArchive: () => void
  onAssign: (memberId?: string) => void
  onAddParent: (memberId: string, role: FamilyParentRole) => void
  onUnassign: (member: Member) => void
  onEndParent: (assignmentId: string) => void
  onOpenMember: (member: Member, opener: HTMLElement) => void
  onAdjustFamilyPoints: () => void
  onAdjustMemberPoints: (memberId: string) => void
}) {
  const members = getFamilyMembers(state, family.id)
  const parents = getCurrentFamilyParents(state, family.id)
  const familyScore = getFamilyScore(participationState, family, state.members, scoreSemesterId ?? undefined)
  const pointHistory = getFamilyPointHistory(
    participationState,
    family,
    state.members,
    scoreSemesterId ?? undefined,
  )
  const hasUnattributedPointHistory = members.some((member) =>
    participationState.pointTransactions.some((transaction) =>
      transaction.memberId === member.id &&
      transaction.familyId === null &&
      (scoreSemesterId === null || transaction.semesterId === scoreSemesterId),
    ),
  )
  const eligibleParents = state.members.filter((member) => member.status === 'active')
  const archiveBlockedByMembers = members.length > 0
  const archiveBlockedByParents = parents.length > 0
  const archiveBlocked = archiveBlockedByMembers || archiveBlockedByParents

  return (
    <section aria-labelledby="family-detail-title" className="family-detail-panel">
      <header className="family-detail-heading">
        <div>
          <p className="eyebrow">{family.status === 'active' ? 'Active family' : 'Archived family'}</p>
          <h2 id="family-detail-title">{family.name}</h2>
          <p className="family-count-line">{members.length} members · {parents.length} parents</p>
        </div>
        {family.status === 'active' && (
          <div className="family-heading-actions">
            <button className="button button-secondary" onClick={onRename}>Rename</button>
            <button
              className="button button-secondary"
              disabled={archiveBlocked}
              onClick={onArchive}
              title={archiveBlocked
                ? archiveBlockedByMembers
                  ? 'Resolve current member assignments before archiving.'
                  : 'End current parent responsibilities before archiving.'
                : undefined}
            >
              Archive
            </button>
          </div>
        )}
      </header>

      <section aria-label="Family score" className="family-score-panel">
        <div>
          <p className="eyebrow">
            {scoreIsActive ? 'Current family average' : scoreSemesterId ? 'Final family average' : 'Family average'}
          </p>
          <strong>
            {familyScore.score === null ? 'Not available' : `${familyScore.score.toFixed(1)} points/member`}
          </strong>
          <span>
            {scoreSemesterId
              ? scoreIsActive
                ? `${familyScore.memberCount} active assigned member${familyScore.memberCount === 1 ? '' : 's'}`
                : `Final snapshot · ${participationState.semesters.find((semester) => semester.id === scoreSemesterId)?.name}`
              : 'Start a semester to calculate a score'}
          </span>
        </div>
        {family.status === 'active' && scoreIsActive && (
          <button className="button button-secondary" onClick={onAdjustFamilyPoints}>
            Record team points
          </button>
        )}
      </section>

      {parents.length === 0 ? (
        <div className="family-review-notice" role="status">
          <strong>Needs parent review</strong>
          <span>No parent is currently assigned. Leaders can add one below.</span>
        </div>
      ) : (
        <section aria-labelledby="parent-list-title" className="family-subsection">
          <div className="subsection-heading">
            <h3 id="parent-list-title">Parents</h3>
            <span>{parents.length}</span>
          </div>
          <ul className="relationship-list">
            {parents.map(({ assignment, member }) => (
              <li key={assignment.id}>
                <span>
                  {member?.fullName ?? 'Member record unavailable'}
                  {' · '}
                  {assignment.role === 'mother'
                    ? 'Mother'
                    : assignment.role === 'father'
                      ? 'Father'
                      : 'Responsibility not recorded'}
                </span>
                {family.status === 'active' && (
                  <button
                    className="text-button"
                    onClick={() => onEndParent(assignment.id)}
                  >
                    End responsibility
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {family.status === 'active' && (
        <section aria-label="Add a family parent" className="parent-assignment-control">
          <label htmlFor="parent-candidate">Select an active member</label>
          <div className="inline-control">
            <select
              id="parent-candidate"
              onChange={(event) => onParentCandidateChange(event.target.value)}
              value={parentCandidateId}
            >
              <option value="">Choose a person</option>
              {eligibleParents.map((member) => {
                const alreadyParent = parents.some((parent) => parent.member?.id === member.id)
                return (
                  <option disabled={alreadyParent} key={member.id} value={member.id}>
                    {member.fullName}{alreadyParent ? ' · already a parent' : ''}
                  </option>
                )
              })}
            </select>
            <label htmlFor="parent-role">Parent responsibility</label>
            <select
              id="parent-role"
              onChange={(event) => {
                if (event.target.value === 'mother' || event.target.value === 'father') {
                  onParentRoleChange(event.target.value)
                }
              }}
              value={parentRole}
            >
              <option value="mother">Mother</option>
              <option value="father">Father</option>
            </select>
            <button
              className="button button-secondary"
              disabled={!parentCandidateId}
              onClick={() => {
                onAddParent(parentCandidateId, parentRole)
                onParentCandidateChange('')
              }}
            >
              Add parent
            </button>
          </div>
          <p className="field-help">A parent may belong to another family or remain unassigned.</p>
        </section>
      )}

      <section aria-labelledby="family-members-title" className="family-subsection family-members-section">
        <div className="subsection-heading">
          <h3 id="family-members-title">Members</h3>
          {family.status === 'active' && (
            <button className="button button-secondary" onClick={() => onAssign()}>
              Assign member
            </button>
          )}
        </div>
        {members.length ? (
          <ul className="relationship-list">
            {members.map((member) => (
              <li key={member.id}>
                <div className="family-member-info">
                  <button
                    aria-label={`View details for ${member.fullName}`}
                    className="inline-name-button"
                    onClick={(event) => onOpenMember(member, event.currentTarget)}
                  >
                    {member.fullName}
                  </button>
                  {scoreSemesterId && (
                    <span className="member-point-balance">
                      {getMemberPointBalance(participationState, member.id, scoreSemesterId)} pts
                    </span>
                  )}
                  {member.status === 'inactive' && <span className="status-label status-inactive">Inactive · review</span>}
                </div>
                {family.status === 'active' && (
                  <div className="relationship-actions">
                    {scoreIsActive && (
                      <button className="text-button" onClick={() => onAdjustMemberPoints(member.id)}>
                        Adjust points
                      </button>
                    )}
                    <button className="text-button" onClick={() => onUnassign(member)}>Unassign</button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="family-empty-members">
            No members are currently assigned. The family can remain small or grow as leaders decide.
          </p>
        )}
      </section>

      <section aria-labelledby="family-score-history-title" className="family-subsection">
        <div className="subsection-heading">
          <h3 id="family-score-history-title">Point history</h3>
          <span>{pointHistory.length}</span>
        </div>
        {hasUnattributedPointHistory && (
          <p className="field-help" role="status">
            Some member transactions have no historical family attribution and are excluded from this family history.
          </p>
        )}
        {pointHistory.length ? (
          <ul className="point-history-list">
            {pointHistory.map((transaction) => {
              const timestamp = Date.parse(transaction.recordedAt)
              return (
                <li key={transaction.id}>
                  <span>{transaction.reason}</span>
                  <strong className={transaction.amount < 0 ? 'point-negative' : 'point-positive'}>
                    {transaction.amount > 0 ? '+' : ''}{transaction.amount}
                  </strong>
                  <small>
                    {Number.isFinite(timestamp)
                      ? new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' })
                          .format(new Date(timestamp))
                      : 'Date not recorded'}
                    {' · Recorded by (unverified): '}
                    {transaction.recordedBy.trim() || 'Not recorded'}
                  </small>
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="family-empty-members">No points recorded for this score period yet.</p>
        )}
      </section>

      {family.status === 'active' && (
        <p className="archive-hint">
          {archiveBlocked
            ? 'Resolve member and parent relationships before archiving this family.'
            : 'This family has no current relationships and can be archived.'}
        </p>
      )}
    </section>
  )
}
