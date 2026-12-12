import type { DepartmentState, Family } from './data/familyModel'
import type { Member } from './data/memberModel'
import { getMemberPointBalance } from './data/participationModel'
import type { ParticipationState, Semester } from './data/participationModel'

type Props = {
  department: DepartmentState
  participation: ParticipationState
  scoreSemester?: Semester
  selectedMemberId: string
  onSelectMember: (memberId: string) => void
}

function formatRecordedDate(value: string): string {
  const timestamp = Date.parse(value)
  return Number.isFinite(timestamp)
    ? new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' })
        .format(new Date(timestamp))
    : 'Date not recorded'
}

function getMemberFamily(
  department: DepartmentState,
  member: Member,
): Family | undefined {
  return member.familyId
    ? department.families.find((family) => family.id === member.familyId && family.status === 'active')
    : undefined
}

export function MemberPreviewView({
  department,
  participation,
  scoreSemester,
  selectedMemberId,
  onSelectMember,
}: Props) {
  const activeMembers = department.members.filter((member) => member.status === 'active')
  const selectedMember = activeMembers.find((member) => member.id === selectedMemberId)
  const family = selectedMember ? getMemberFamily(department, selectedMember) : undefined
  const familyPeers = family && selectedMember
    ? activeMembers.filter((member) => member.familyId === family.id && member.id !== selectedMember.id)
    : []
  const memberTransactions = selectedMember
    ? participation.pointTransactions
        .filter((transaction) => transaction.memberId === selectedMember.id)
        .sort((left, right) => right.recordedAt.localeCompare(left.recordedAt))
    : []
  const pointBalance = selectedMember
    ? getMemberPointBalance(participation, selectedMember.id, scoreSemester?.id)
    : null
  const scoreLabel = scoreSemester
    ? scoreSemester.status === 'active'
      ? `Current points · ${scoreSemester.name}`
      : `Final-period points · ${scoreSemester.name}`
    : 'All recorded points'

  return (
    <section aria-labelledby="member-preview-title" className="page-section member-preview-page">
      <header className="page-heading">
        <div>
          <p className="eyebrow">Synthetic member experience</p>
          <h1 id="member-preview-title">My view</h1>
          <p className="section-intro">A preview of the profile and family information intended for an ordinary member.</p>
        </div>
      </header>

      <aside className="member-preview-warning" role="note">
        <strong>Demo preview only — not sign-in or privacy protection.</strong>
        <span>
          Anyone using this browser can select a synthetic profile and return to leader screens.
          Do not enter real information or treat this as a secured member portal.
        </span>
      </aside>

      {activeMembers.length > 0 ? (
        <>
          <div className="member-preview-selector">
            <label htmlFor="member-preview-select">Preview as synthetic member</label>
            <select
              id="member-preview-select"
              onChange={(event) => onSelectMember(event.target.value)}
              value={selectedMember?.id ?? ''}
            >
              {activeMembers.map((member) => (
                <option key={member.id} value={member.id}>{member.fullName}</option>
              ))}
            </select>
          </div>

          {selectedMember ? (
            <>
              <section aria-label="Your profile" className="member-preview-profile">
                <div>
                  <p className="eyebrow">Your profile</p>
                  <h2>{selectedMember.fullName}</h2>
                  <span>{family?.name ?? (selectedMember.familyId ? 'Family assignment needs leader review' : 'Not assigned to a family')}</span>
                </div>
                <div className="member-preview-score" aria-label="Your points">
                  <span>{scoreLabel}</span>
                  <strong>{pointBalance}</strong>
                  <small>Points are a prototype participation record, not a spiritual ranking.</small>
                </div>
              </section>

              <section aria-labelledby="member-preview-family-title" className="member-preview-panel">
                <div className="member-preview-panel-heading">
                  <div>
                    <p className="eyebrow">Your fellowship circle</p>
                    <h2 id="member-preview-family-title">{family ? family.name : 'Your family'}</h2>
                  </div>
                  <span>{familyPeers.length} fellow member{familyPeers.length === 1 ? '' : 's'}</span>
                </div>
                {family ? (
                  familyPeers.length > 0 ? (
                    <ul className="member-preview-peers">
                      {familyPeers.map((peer) => <li key={peer.id}>{peer.fullName}</li>)}
                    </ul>
                  ) : (
                    <p className="member-preview-empty">No other active members are assigned to this family yet.</p>
                  )
                ) : (
                  <p className="member-preview-empty">
                    This profile is not currently assigned to an active family. A department leader manages family assignments.
                  </p>
                )}
                <p className="field-help">This preview shows fellow members’ names only—no contact details, profiles, or points.</p>
              </section>

              <section aria-labelledby="member-preview-points-title" className="member-preview-panel">
                <div className="member-preview-panel-heading">
                  <div>
                    <p className="eyebrow">Your record</p>
                    <h2 id="member-preview-points-title">My points history</h2>
                  </div>
                  <span>{memberTransactions.length} entr{memberTransactions.length === 1 ? 'y' : 'ies'}</span>
                </div>
                {memberTransactions.length > 0 ? (
                  <ol className="member-preview-history">
                    {memberTransactions.map((transaction) => {
                      const semesterName = participation.semesters.find(
                        (semester) => semester.id === transaction.semesterId,
                      )?.name
                      return (
                        <li key={transaction.id}>
                          <span>{transaction.reason}</span>
                          <strong className={transaction.amount < 0 ? 'point-negative' : 'point-positive'}>
                            {transaction.amount > 0 ? '+' : ''}{transaction.amount}
                          </strong>
                          <small>
                            {formatRecordedDate(transaction.recordedAt)}
                            {semesterName ? ` · ${semesterName}` : ''}
                          </small>
                        </li>
                      )
                    })}
                  </ol>
                ) : (
                  <p className="member-preview-empty">No point transactions are recorded for this profile yet.</p>
                )}
              </section>
            </>
          ) : (
            <p className="member-preview-empty">Choose an active synthetic profile to preview.</p>
          )}
        </>
      ) : (
        <div className="member-preview-empty-state">
          <h2>No active synthetic member profiles</h2>
          <p>Add a synthetic member in the leader view before previewing this screen.</p>
        </div>
      )}
    </section>
  )
}
