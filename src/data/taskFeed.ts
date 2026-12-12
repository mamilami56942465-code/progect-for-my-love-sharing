import type { ExtendedParticipationStatus } from './competitionPolicy'
import type { PortalActivitySummary } from './memberCodeModel'

const DONE_STATUSES = new Set<ExtendedParticipationStatus>([
  'participated',
  'participated-on-time',
  'participated-late',
])

function isoDateToUtcMs(isoDate: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return null
  const [y, m, d] = isoDate.split('-').map(Number)
  const ms = Date.UTC(y, m - 1, d)
  return Number.isNaN(ms) ? null : ms
}

export function diffDaysFromToday(activityDate: string, todayIso: string): number | null {
  const actMs = isoDateToUtcMs(activityDate)
  const todayMs = isoDateToUtcMs(todayIso)
  if (actMs === null || todayMs === null) return null
  return Math.round((actMs - todayMs) / 86_400_000)
}

export function isActivityThisWeek(activityDate: string, todayIso: string): boolean {
  const diff = diffDaysFromToday(activityDate, todayIso)
  return diff !== null && diff >= 0 && diff <= 7
}

export function isActivityUpcoming(activityDate: string, todayIso: string): boolean {
  const diff = diffDaysFromToday(activityDate, todayIso)
  return diff !== null && diff >= 0
}

export function getActivityTimingLabel(activityDate: string, todayIso: string): string | null {
  const diff = diffDaysFromToday(activityDate, todayIso)
  if (diff === null || diff < 0) return null
  if (diff === 0) return 'Today'
  if (diff === 1) return 'Tomorrow'
  if (diff <= 7) return 'This week'
  return 'Upcoming'
}

/**
 * Splits activities into:
 * - `weeklyAndUpcoming`: upcoming tasks (date >= today, or not-recorded tasks in the next week) ordered soonest first
 * - `past`: past activities ordered most recent first
 */
export function partitionMemberFeedActivities(
  activities: PortalActivitySummary[],
  todayIso: string,
): {
  weeklyAndUpcoming: PortalActivitySummary[]
  past: PortalActivitySummary[]
} {
  const weeklyAndUpcoming: PortalActivitySummary[] = []
  const past: PortalActivitySummary[] = []

  for (const act of activities) {
    if (isActivityUpcoming(act.date, todayIso)) {
      weeklyAndUpcoming.push(act)
    } else {
      past.push(act)
    }
  }

  // Soonest upcoming first so members immediately see what's next this week
  weeklyAndUpcoming.sort((a, b) => {
    const dateCmp = a.date.localeCompare(b.date)
    if (dateCmp !== 0) return dateCmp
    return (a.time || '').localeCompare(b.time || '')
  })

  // Most recent past first
  past.sort((a, b) => {
    const dateCmp = b.date.localeCompare(a.date)
    if (dateCmp !== 0) return dateCmp
    return (b.time || '').localeCompare(a.time || '')
  })

  return { weeklyAndUpcoming, past }
}

/**
 * Determines which tasks should pop up as newly assigned notifications for a member:
 * - If the member has visited before (`seenIds !== null`), ANY activity ID not yet in `seenIds`
 *   triggers a notification (most recent / upcoming first).
 * - If this is the member's first visit on this device (`seenIds === null`), upcoming
 *   uncompleted tasks (`date >= today` and not yet done) are surfaced as unread alerts so
 *   newly assigned tasks aren't missed.
 */
export function findNewTaskNotifications(params: {
  activities: PortalActivitySummary[]
  seenIds: ReadonlySet<string> | null
  todayIso: string
}): PortalActivitySummary[] {
  const { activities, seenIds, todayIso } = params
  const { weeklyAndUpcoming } = partitionMemberFeedActivities(activities, todayIso)

  if (seenIds === null) {
    return weeklyAndUpcoming.filter((act) => !DONE_STATUSES.has(act.status))
  }

  const unseenUpcoming = weeklyAndUpcoming.filter((act) => !seenIds.has(act.activityId))
  const unseenOther = activities.filter(
    (act) => !seenIds.has(act.activityId) && !isActivityUpcoming(act.date, todayIso),
  )
  return [...unseenUpcoming, ...unseenOther]
}
