export type Activity = {
  id: string
  categoryLabel: string
  title: string
  startsAt: string
  place: string
  summary: string
  details: string
  familyId?: string
}

export type DepartmentUpdate = {
  id: string
  category: string
  postedAt: string
  title: string
  summary: string
  details: string
  activityId?: string
}

type FamilyMember = {
  id: string
  name: string
  color: string
  familyRole?: string
  isSampleMember?: boolean
}

const eventDateFormatter = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  timeZone: 'Africa/Addis_Ababa',
})

const eventTimeFormatter = new Intl.DateTimeFormat('en-US', {
  hour: 'numeric',
  minute: '2-digit',
  timeZone: 'Africa/Addis_Ababa',
})

const updateDateFormatter = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  timeZone: 'Africa/Addis_Ababa',
})

export function formatActivitySchedule(startsAt: string) {
  const date = new Date(startsAt)
  const dateParts = Object.fromEntries(
    eventDateFormatter.formatToParts(date).map(({ type, value }) => [type, value]),
  )

  return {
    weekday: dateParts.weekday,
    day: dateParts.day,
    month: dateParts.month.toUpperCase(),
    date: updateDateFormatter.format(date),
    time: eventTimeFormatter.format(date),
  }
}

export function formatUpdateDate(postedAt: string) {
  return updateDateFormatter.format(new Date(postedAt))
}

export const demoFamily = {
  id: 'olive-grove',
  name: 'Olive Grove',
  welcomeNote: 'There is a place for you at the table.',
  description:
    'A fictional fellowship family for sharing meals, prayer, encouragement, and ordinary life together.',
  members: [
    {
      id: 'member-mika',
      name: 'Mika',
      color: 'avatar-green',
      familyRole: 'Family mom',
    },
    {
      id: 'member-dawit',
      name: 'Dawit',
      color: 'avatar-gold',
      familyRole: 'Family dad',
    },
    { id: 'member-nuru', name: 'Nuru', color: 'avatar-purple' },
    { id: 'member-eden', name: 'Eden', color: 'avatar-rose' },
    { id: 'member-tala', name: 'Tala', color: 'avatar-gold' },
    { id: 'member-sami', name: 'Sami', color: 'avatar-green' },
    { id: 'member-lina', name: 'Lina', color: 'avatar-purple' },
    {
      id: 'member-sample',
      name: 'You',
      color: 'avatar-you',
      isSampleMember: true,
    },
  ] satisfies FamilyMember[],
}

export const activities: Activity[] = [
  {
    id: 'family-table',
    categoryLabel: 'Family fellowship',
    title: 'A shared table, no rush',
    startsAt: '2026-10-17T12:30:00+03:00',
    place: 'Olive Grove family gathering point',
    summary:
      'Bring a simple dish if you can; sharing a meal and conversation is enough.',
    details:
      'The Olive Grove family is making time to eat together and catch up. Bring something small to share only if it is easy for you. Come for the whole time or drop by when you can.',
    familyId: demoFamily.id,
  },
  {
    id: 'sunday-fellowship',
    categoryLabel: 'Fellowship',
    title: 'Sunday fellowship',
    startsAt: '2026-10-18T16:00:00+03:00',
    place: 'Main campus, student gathering space',
    summary:
      'Worship, a short reflection, and time to share a meal together.',
    details:
      'Come as you are for worship, a short reflection, conversation, and a simple shared meal. New friends are warmly welcome. Participation is voluntary; you are welcome to listen and be present.',
  },
  {
    id: 'family-walk',
    categoryLabel: 'Family care',
    title: 'Walk and check in',
    startsAt: '2026-10-21T17:00:00+03:00',
    place: 'Meet by the campus library entrance',
    summary:
      'A relaxed walk together, with space to listen and encourage one another.',
    details:
      'A few family members plan to take a gentle walk after classes. Conversation is welcome, and no one is expected to share anything personal. Join for the walk or just say hello.',
    familyId: demoFamily.id,
  },
  {
    id: 'service-morning',
    categoryLabel: 'Service',
    title: 'Plan a morning of practical care',
    startsAt: '2026-10-24T09:00:00+03:00',
    place: 'Meet at the fellowship gathering point',
    summary:
      'Listen together, then choose a practical way to serve our community.',
    details:
      'We will begin by listening to what may be useful, then agree together on a practical act of care. The plan is still being shaped with the people involved; there is no assigned task or pressure to attend.',
  },
  {
    id: 'quiet-prayer',
    categoryLabel: 'Prayer',
    title: 'A quiet prayer gathering',
    startsAt: '2026-10-28T17:30:00+03:00',
    place: 'Campus meeting room',
    summary:
      'A peaceful time for prayer, reflection, and encouragement.',
    details:
      'A gentle midweek pause for prayer and reflection. Sharing is always optional; you are welcome to simply listen and be present.',
  },
]

export const departmentUpdates: DepartmentUpdate[] = [
  {
    id: 'welcome-new-friends',
    category: 'Fellowship note',
    postedAt: '2026-10-12T09:00:00+03:00',
    title: 'There is room at the table',
    summary:
      'Students who are new to the fellowship are welcome at Sunday gathering and family activities.',
    details:
      'Please help new friends feel welcomed by introducing yourself, sharing the practical details, and making space for them to join in at their own pace. A personal invitation matters more than a perfect program.',
    activityId: 'sunday-fellowship',
  },
  {
    id: 'family-meal-note',
    category: 'Family plan',
    postedAt: '2026-10-12T09:00:00+03:00',
    title: 'Olive Grove is sharing lunch',
    summary:
      'A relaxed family meal is planned for Saturday. Bringing food is optional.',
    details:
      'This is a simple chance to spend time together outside Sunday program. Bring a dish only if it is convenient; the most important thing is making room for one another.',
    activityId: 'family-table',
  },
  {
    id: 'service-planning-note',
    category: 'Service plan',
    postedAt: '2026-10-12T09:00:00+03:00',
    title: 'Help shape a practical service morning',
    summary:
      'The department plans to listen first and decide together what kind of service would be useful.',
    details:
      'No service activity or need has been assumed in advance. This gathering is a chance to listen, consider practical possibilities together, and make a respectful plan.',
    activityId: 'service-morning',
  },
]
