import { useState } from 'react'
import type { FormEvent } from 'react'
import { getRecordedParticipation } from './data/participationModel'
import type {
  Activity,
  ActivityType,
  ParticipationState,
  ParticipationStatus,
} from './data/participationModel'
import type { Family } from './data/familyModel'
import type { Member } from './data/memberModel'

type Props = {
  state: ParticipationState
  members: readonly Member[]
  families: readonly Family[]
  selectedActivityId: string | null
  onSelectActivity: (id: string) => void
  onCreateActivity: () => void
  onRecord: (activityId: string, memberId: string, status: ParticipationStatus) => void
  onMarkAllPresent: (activity: Activity) => void
  onStartSemester: (name: string) => void
  onCloseSemester: () => void
}

const activityTypeLabels: Record<ActivityType, string> = {
  'department-program': 'Department program',
  'family-meeting': 'Family meeting',
  'service-teamwork': 'Service or teamwork',
}

function displayDate(date: string): string {
  return new Intl.DateTimeFormat('en', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${date}T12:00:00Z`))
}

export function ActivitiesView({
  state,
  members,
  families,
  selectedActivityId,
  onSelectActivity,
  onCreateActivity,
  onRecord,
  onMarkAllPresent,
  onStartSemester,
  onCloseSemester,
}: Props) {
  const [semesterName, setSemesterName] = useState('')
  const activeSemester = state.semesters.find(
    (semester) => semester.id === state.activeSemesterId && semester.status === 'active',
  )
  const selectedActivity = state.activities.find((activity) => activity.id === selectedActivityId)
  const sortedActivities = [...state.activities].sort((left, right) =>
    right.date.localeCompare(left.date),
  )
  const roster = selectedActivity
    ? members.filter((member) =>
        member.status === 'active' &&
        (selectedActivity.familyId === null || member.familyId === selectedActivity.familyId),
      )
    : []
  const recordedCount = selectedActivity
    ? roster.filter((member) => {
        const record = getRecordedParticipation(state, selectedActivity.id, member.id)
        return record && record.status !== 'not-recorded'
      }).length
    : 0
  const canEditSelected = Boolean(activeSemester && selectedActivity?.semesterId === activeSemester.id)

  const startSemester = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    onStartSemester(semesterName)
    setSemesterName('')
  }

  return (
    <section aria-labelledby="activities-title" className="page-section">
      <header className="page-heading">
        <div>
          <p className="eyebrow">Leader records</p>
          <h1 id="activities-title">Activities</h1>
          <p className="section-intro">Create an activity, then record who participated.</p>
        </div>
        <button
          className="button button-primary"
          disabled={!activeSemester}
          onClick={onCreateActivity}
          title={!activeSemester ? 'Start a semester before creating activities.' : undefined}
        >
          Create activity
        </button>
      </header>

      {activeSemester ? (
        <section aria-label="Current semester" className="semester-bar">
          <div>
            <span className="eyebrow">Active semester</span>
            <strong>{activeSemester.name}</strong>
          </div>
          <button className="button button-secondary" onClick={onCloseSemester}>Close semester</button>
        </section>
      ) : (
        <form className="semester-start-form" onSubmit={startSemester}>
          <label htmlFor="semester-name">Start a semester</label>
          <div className="semester-start-control">
            <input
              id="semester-name"
              onChange={(event) => setSemesterName(event.target.value)}
              placeholder="For example, Semester 1"
              required
              value={semesterName}
            />
            <button className="button button-primary" type="submit">Start semester</button>
          </div>
          <p className="field-help">Leaders decide when each semester starts and closes.</p>
        </form>
      )}

      <div className="activity-workspace">
        <section aria-label="Activity list" className="activity-list-panel">
          <h2>Activity records</h2>
          {sortedActivities.length ? (
            <ul className="activity-record-list">
              {sortedActivities.map((activity) => {
                const familyName = activity.familyId
                  ? families.find((family) => family.id === activity.familyId)?.name ?? 'Family unavailable'
                  : 'Department'
                return (
                  <li key={activity.id}>
                    <button
                      aria-current={selectedActivityId === activity.id ? 'true' : undefined}
                      className={`activity-record-item ${selectedActivityId === activity.id ? 'selected' : ''}`}
                      onClick={() => onSelectActivity(activity.id)}
                    >
                      <strong>{activity.name}</strong>
                      <span>{activityTypeLabels[activity.type]} · {displayDate(activity.date)}</span>
                      <span>{familyName}</span>
                      {activity.semesterId !== activeSemester?.id && (
                        <span className="activity-record-closed">Previous semester · read only</span>
                      )}
                    </button>
                  </li>
                )
              })}
            </ul>
          ) : (
            <div className="activity-list-empty">
              <p>No activity records yet.</p>
              <span>Start a semester, then create a real activity before recording participation.</span>
            </div>
          )}
        </section>

        {selectedActivity ? (
          <section aria-labelledby="activity-record-title" className="activity-record-panel">
            <header className="activity-record-heading">
              <div>
                <p className="eyebrow">{activityTypeLabels[selectedActivity.type]}</p>
                <h2 id="activity-record-title">{selectedActivity.name}</h2>
                <p>{displayDate(selectedActivity.date)}</p>
              </div>
              {canEditSelected && roster.length > 0 && (
                <button
                  className="button button-secondary"
                  onClick={() => onMarkAllPresent(selectedActivity)}
                >
                  Mark all present
                </button>
              )}
            </header>
            {roster.length ? (
              <>
                <p className="participation-progress" aria-live="polite">
                  {recordedCount} of {roster.length} marked · unmarked members remain unresolved
                </p>
                <ul className="participation-roster">
                  {roster.map((member) => {
                    const record = getRecordedParticipation(state, selectedActivity.id, member.id)
                    return (
                      <li key={member.id}>
                        <span>{member.fullName}</span>
                        {canEditSelected ? (
                          <select
                            aria-label={`Participation for ${member.fullName}`}
                            onChange={(event) => {
                              const status = event.target.value as ParticipationStatus
                              onRecord(selectedActivity.id, member.id, status)
                            }}
                            value={record?.status ?? 'not-recorded'}
                          >
                            <option value="not-recorded">Not recorded</option>
                            <option value="present">Present</option>
                            <option value="absent">Absent · 1 point deduction</option>
                            <option value="excused">Absent · excused</option>
                          </select>
                        ) : (
                          <span className={`participation-status participation-${record?.status ?? 'not-recorded'}`}>
                            {record?.status === 'absent'
                              ? 'Absent · −1'
                              : record?.status === 'excused'
                                ? 'Absent · excused'
                                : record?.status === 'present'
                                  ? 'Present'
                                  : 'Not recorded'}
                          </span>
                        )}
                      </li>
                    )
                  })}
                </ul>
              </>
            ) : (
              <div className="activity-list-empty">
                <p>No active members are in this activity’s scope.</p>
                <span>Check the family assignment or choose a department activity.</span>
              </div>
            )}
          </section>
        ) : (
          <section className="activity-record-empty">
            <h2>Select an activity</h2>
            <p>Participation is only recorded for an activity leaders have created.</p>
          </section>
        )}
      </div>
    </section>
  )
}
