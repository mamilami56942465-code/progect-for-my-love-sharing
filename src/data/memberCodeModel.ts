import type {
  ActivityCategory,
  ActivityRecord,
  CompetitionPolicy,
  ExtendedParticipationStatus,
  LedgerPointTransaction,
  ParticipationEntry,
} from './competitionPolicy'
import {
  calculateFairFamilyScores,
  DEFAULT_MEMBER_STARTING_POINTS,
  getPointsForParticipationStatus,
  isPolicyConfigured,
} from './competitionPolicy'
import { LOVE_SHARE_2019_GROUPS } from './loveShare2019Directory'

export type PortalParentSummary = {
  name: string
  role: 'mother' | 'father'
}

export type PortalFamilyMemberSummary = {
  memberId: string
  fullName: string
}

export type PortalActivitySummary = {
  activityId: string
  name: string
  category: ActivityCategory
  date: string
  time: string
  status: ExtendedParticipationStatus
  points: number
}

export type MemberCodePortalSnapshot = {
  code: string
  memberId: string
  fullName: string
  status: 'active' | 'inactive'
  photoDataUrl: string | null
  familyId: string | null
  familyName: string | null
  parents: PortalParentSummary[]
  familyMembers: PortalFamilyMemberSummary[]
  individualPoints: number
  familyPoints: number
  evaluationLabel: string
  attendanceRate: number
  activities: PortalActivitySummary[]
  updatedAt: string
}

export function normalizeMemberCode(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, 3)
}

export function isValidMemberCode(code: string | null | undefined): code is string {
  return typeof code === 'string' && /^\d{3}$/.test(code)
}

/**
 * Deterministic 3-digit codes for every member in the Love Share 2019 directory:
 * - Original 78 members keep stable codes 101–178
 * - Newly added members (Clev + 18 parents) receive sequential codes 179–197 by addedOrder
 */
export function getLoveShare2019CodeMap(): Record<string, string> {
  const map: Record<string, string> = {}
  let nextNum = 101
  const newlyAdded: Array<{ id: string; addedOrder: number }> = []

  for (const group of LOVE_SHARE_2019_GROUPS) {
    for (const member of group.members) {
      if (typeof member.addedOrder === 'number') {
        newlyAdded.push({ id: member.id, addedOrder: member.addedOrder })
      } else {
        map[member.id] = String(nextNum).padStart(3, '0')
        nextNum += 1
      }
    }
  }

  newlyAdded.sort((a, b) => a.addedOrder - b.addedOrder)
  for (const entry of newlyAdded) {
    map[entry.id] = String(nextNum).padStart(3, '0')
    nextNum += 1
  }

  return map
}

export const LOVE_SHARE_2019_CODE_MAP: Record<string, string> = getLoveShare2019CodeMap()

/**
 * Allocates the smallest unused 3-digit code in the range 101..999 (falling back to 100).
 */
export function allocateNextMemberCode(existingCodes: Iterable<string | null | undefined>): string {
  const used = new Set<string>()
  for (const code of existingCodes) {
    if (isValidMemberCode(code)) {
      used.add(code)
    }
  }
  for (let n = 101; n <= 999; n += 1) {
    const candidate = String(n).padStart(3, '0')
    if (!used.has(candidate)) return candidate
  }
  if (!used.has('100')) return '100'
  throw new Error('All 3-digit member codes (100–999) are assigned.')
}

export function resolveMemberCode(
  memberId: string,
  storedCode: string | null | undefined,
): string | null {
  if (isValidMemberCode(storedCode)) return storedCode
  return LOVE_SHARE_2019_CODE_MAP[memberId] ?? null
}

const PARTICIPATED_STATUSES = new Set<ExtendedParticipationStatus>([
  'participated',
  'participated-on-time',
  'participated-late',
])

export function computeEvaluationFromRate(
  recordedCount: number,
  attendanceRate: number,
): string {
  if (recordedCount === 0) return 'Pending'
  if (attendanceRate >= 85) return 'Strong'
  if (attendanceRate >= 60) return 'Steady'
  return 'Needs Focus'
}

export function computeMemberPortalSnapshot(params: {
  member: {
    id: string
    fullName: string
    status: 'active' | 'inactive'
    familyId: string | null
    memberCode?: string | null
    photoDataUrl?: string | null
  }
  code: string
  existingPhotoDataUrl?: string | null
  families: Array<{ id: string; name: string; status: 'active' | 'archived' }>
  members: Array<{ id: string; fullName: string; status: 'active' | 'inactive'; familyId: string | null }>
  parentAssignments: Array<{
    familyId: string
    parentName: string
    role: 'mother' | 'father'
    status: 'current' | 'ended'
  }>
  activities: ActivityRecord[]
  participationRecords: ParticipationEntry[]
  pointTransactions: LedgerPointTransaction[]
  activeSemesterId: string | null
  approvedPolicy: CompetitionPolicy | null
  updatedAt?: string
}): MemberCodePortalSnapshot {
  const {
    member,
    code,
    existingPhotoDataUrl = null,
    families,
    members,
    parentAssignments,
    activities,
    participationRecords,
    pointTransactions,
    activeSemesterId,
    approvedPolicy,
    updatedAt = new Date().toISOString(),
  } = params

  const ownFamily = member.familyId
    ? families.find((f) => f.id === member.familyId) ?? null
    : null

  const parents: PortalParentSummary[] = ownFamily
    ? parentAssignments
        .filter((p) => p.familyId === ownFamily.id && p.status === 'current')
        .sort((a, b) => (a.role === 'father' ? -1 : b.role === 'father' ? 1 : a.parentName.localeCompare(b.parentName)))
        .slice(0, 10)
        .map((p) => ({ name: p.parentName, role: p.role }))
    : []

  const familyMembers: PortalFamilyMemberSummary[] = ownFamily
    ? members
        .filter((m) => m.status === 'active' && m.familyId === ownFamily.id)
        .sort((a, b) => a.fullName.localeCompare(b.fullName))
        .slice(0, 60)
        .map((m) => ({ memberId: m.id, fullName: m.fullName }))
    : []

  const relevantActivities = activities
    .filter((a) => (!activeSemesterId || a.semesterId === activeSemesterId) && (a.familyId === null || a.familyId === member.familyId))
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 60)

  const participationByActivity = new Map<string, ParticipationEntry>()
  for (const rec of participationRecords) {
    if (rec.memberId !== member.id) continue
    if (activeSemesterId && rec.semesterId !== activeSemesterId) continue
    participationByActivity.set(rec.activityId, rec)
  }

  const configuredPolicy = isPolicyConfigured(approvedPolicy) ? approvedPolicy : null

  const activitySummaries: PortalActivitySummary[] = relevantActivities.map((act) => {
    const rec = participationByActivity.get(act.id)
    const status: ExtendedParticipationStatus = rec?.status ?? 'not-recorded'
    const points = configuredPolicy ? getPointsForParticipationStatus(configuredPolicy, status) : 0
    return {
      activityId: act.id,
      name: act.name,
      category: act.category,
      date: act.date,
      time: act.time,
      status,
      points,
    }
  })

  const memberParticipations = participationRecords.filter(
    (r) =>
      r.memberId === member.id &&
      (!activeSemesterId || r.semesterId === activeSemesterId) &&
      r.status !== 'not-recorded' &&
      r.status !== 'excused',
  )
  const attendedCount = memberParticipations.filter((r) => PARTICIPATED_STATUSES.has(r.status)).length
  const attendanceRate =
    memberParticipations.length > 0
      ? Math.round((attendedCount / memberParticipations.length) * 100)
      : 0
  const evaluationLabel = computeEvaluationFromRate(memberParticipations.length, attendanceRate)

  const memberTxSum = pointTransactions
    .filter(
      (tx) =>
        tx.memberId === member.id &&
        (!activeSemesterId || tx.semesterId === activeSemesterId),
    )
    .reduce((sum, tx) => sum + tx.amount, 0)

  const startingPts = configuredPolicy
    ? configuredPolicy.startingPoints
    : DEFAULT_MEMBER_STARTING_POINTS
  const individualPoints = startingPts + memberTxSum

  let familyPoints = 0
  if (ownFamily) {
    if (configuredPolicy && activeSemesterId) {
      const report = calculateFairFamilyScores({
        policy: configuredPolicy,
        semesterId: activeSemesterId,
        families,
        members,
        participationRecords,
        transactions: pointTransactions,
      })
      const famRow = report.configured
        ? report.families.find((f) => f.familyId === ownFamily.id)
        : null
      familyPoints = famRow ? famRow.rawPoints : 0
    } else {
      const familyActiveCount = members.filter(
        (m) => m.status === 'active' && m.familyId === ownFamily.id,
      ).length
      const familyTxSum = pointTransactions
        .filter(
          (tx) =>
            tx.familyIdAtTime === ownFamily.id &&
            (!activeSemesterId || tx.semesterId === activeSemesterId),
        )
        .reduce((sum, tx) => sum + tx.amount, 0)
      familyPoints = familyActiveCount * startingPts + familyTxSum
    }
  }

  return {
    code,
    memberId: member.id,
    fullName: member.fullName,
    status: member.status,
    photoDataUrl: existingPhotoDataUrl ?? member.photoDataUrl ?? null,
    familyId: ownFamily?.id ?? null,
    familyName: ownFamily?.name ?? null,
    parents,
    familyMembers,
    individualPoints: Math.round(individualPoints),
    familyPoints: Math.round(familyPoints),
    evaluationLabel,
    attendanceRate,
    activities: activitySummaries,
    updatedAt,
  }
}

export type PrintableIdEntry = {
  code: string
  fullName: string
  familyName: string
  parentsLabel: string
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/**
 * Generates a clean, printable HTML document listing each member's unique 3-digit login ID,
 * full name, and family group. Strictly excludes phone numbers or private fields.
 */
export function buildPrintableIdDocumentHtml(params: {
  title: string
  generatedDate: string
  groups: Array<{
    familyName: string
    parentsLabel: string
    members: Array<{ code: string; fullName: string }>
  }>
}): string {
  const sections = params.groups
    .map((group) => {
      const rows = group.members
        .map(
          (m) => `
            <tr>
              <td class="code">${escapeHtml(m.code)}</td>
              <td class="name">${escapeHtml(m.fullName)}</td>
              <td class="family">${escapeHtml(group.familyName)}</td>
            </tr>`,
        )
        .join('')
      return `
        <section class="group">
          <div class="group-head">
            <h2>${escapeHtml(group.familyName)}</h2>
            ${group.parentsLabel ? `<span class="parents">${escapeHtml(group.parentsLabel)}</span>` : ''}
          </div>
          <table>
            <thead>
              <tr>
                <th style="width:92px">ID</th>
                <th>Member</th>
                <th style="width:36%">Family</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </section>`
    })
    .join('')

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(params.title)}</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 28px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      color: #111815;
      background: #ffffff;
    }
    header {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      border-bottom: 2px solid #143a2f;
      padding-bottom: 12px;
      margin-bottom: 24px;
    }
    h1 { margin: 0; font-size: 20px; letter-spacing: -0.02em; }
    .date { font-size: 12px; color: #52615b; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .group { break-inside: avoid; margin-bottom: 22px; }
    .group-head {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      margin-bottom: 8px;
    }
    .group-head h2 { margin: 0; font-size: 14px; color: #143a2f; }
    .parents { font-size: 12px; color: #52615b; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th, td { text-align: left; padding: 7px 10px; border-bottom: 1px solid #e2e7e4; }
    th { font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; color: #52615b; background: #f6f7f6; }
    .code {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-weight: 700;
      font-size: 14px;
      letter-spacing: 0.08em;
      color: #143a2f;
    }
    @media print {
      body { padding: 12px; }
    }
  </style>
</head>
<body>
  <header>
    <h1>${escapeHtml(params.title)}</h1>
    <span class="date">${escapeHtml(params.generatedDate)}</span>
  </header>
  ${sections}
</body>
</html>`
}
