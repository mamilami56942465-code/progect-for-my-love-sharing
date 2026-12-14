import type {
  ActivityCategory,
  ActivityRecord,
  CompetitionPolicy,
  ExtendedParticipationStatus,
  LedgerPointTransaction,
  ParticipationEntry,
  ParticipationRequirement,
} from './competitionPolicy'
import {
  computeFamilyAveragePoints,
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

export type PortalChildContact = {
  memberId: string
  fullName: string
  memberCode: string | null
  phoneNumber: string
  isCoParent: boolean
  parentRole: 'mother' | 'father' | null
}

export type PortalActivitySummary = {
  activityId: string
  name: string
  description?: string
  category: ActivityCategory
  date: string
  time: string
  participationRequirement?: ParticipationRequirement
  scopeLabel?: string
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
  isFamilyParent?: boolean
  parentRole?: 'mother' | 'father' | null
  parents: PortalParentSummary[]
  familyMembers: PortalFamilyMemberSummary[]
  childrenContacts?: PortalChildContact[]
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
 * Parses single or dual phone strings (e.g. "+251707197595 / 0908093897") into
 * clean dialable numbers so tel:/sms: links never concatenate two numbers into one broken dial string.
 */
export function parsePhoneNumbers(rawPhone: string): Array<{ display: string; href: string }> {
  if (!rawPhone || !rawPhone.trim()) return []
  const segments = rawPhone
    .split(/[/,;|]+/)
    .map((part) => part.trim())
    .filter(Boolean)

  const parsed: Array<{ display: string; href: string }> = []
  const seenHref = new Set<string>()
  for (const segment of segments) {
    const cleaned = segment.replace(/[^\d+]/g, '')
    if (!cleaned) continue
    // Keep only a leading '+' if present
    const normalizedHref = cleaned.startsWith('+')
      ? `+${cleaned.slice(1).replace(/\+/g, '')}`
      : cleaned.replace(/\+/g, '')
    if (normalizedHref.replace(/\D/g, '').length < 6) continue
    if (seenHref.has(normalizedHref)) continue
    seenHref.add(normalizedHref)
    parsed.push({ display: segment, href: normalizedHref })
  }
  return parsed
}

/**
 * Extracts the primary dialable phone number for tel: and sms: links.
 */
export function extractPrimaryPhoneForDial(rawPhone: string): string {
  const parsed = parsePhoneNumbers(rawPhone)
  if (parsed.length > 0) return parsed[0].href
  const fallback = rawPhone.replace(/[^\d+]/g, '')
  return fallback.startsWith('+')
    ? `+${fallback.slice(1).replace(/\+/g, '')}`
    : fallback.replace(/\+/g, '')
}

function stableSerialize(value: unknown): string {
  if (value === null || value === undefined) return 'null'
  if (typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableSerialize(item)).join(',')}]`
  }
  const obj = value as Record<string, unknown>
  const keys = Object.keys(obj).sort()
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableSerialize(obj[k])}`).join(',')}}`
}

/**
 * Compares an existing Firestore memberPortals/{code} document against a newly computed
 * snapshot (ignoring updatedAt) so bulk syncs skip unchanged portal documents.
 */
export function hasPortalSnapshotChanged(
  existingRaw: Record<string, unknown> | undefined,
  next: MemberCodePortalSnapshot,
): boolean {
  if (!existingRaw) return true

  const existingComparable = {
    code: existingRaw.code ?? null,
    memberId: existingRaw.memberId ?? null,
    fullName: existingRaw.fullName ?? null,
    status: existingRaw.status ?? null,
    photoDataUrl: existingRaw.photoDataUrl ?? null,
    familyId: existingRaw.familyId ?? null,
    familyName: existingRaw.familyName ?? null,
    isFamilyParent: existingRaw.isFamilyParent === true,
    parentRole: existingRaw.parentRole ?? null,
    parents: Array.isArray(existingRaw.parents) ? existingRaw.parents : [],
    familyMembers: Array.isArray(existingRaw.familyMembers) ? existingRaw.familyMembers : [],
    childrenContacts: Array.isArray(existingRaw.childrenContacts) ? existingRaw.childrenContacts : [],
    individualPoints: existingRaw.individualPoints ?? 0,
    familyPoints: existingRaw.familyPoints ?? 0,
    evaluationLabel: existingRaw.evaluationLabel ?? '',
    attendanceRate: existingRaw.attendanceRate ?? 0,
    activities: Array.isArray(existingRaw.activities) ? existingRaw.activities : [],
  }

  const nextComparable = {
    code: next.code,
    memberId: next.memberId,
    fullName: next.fullName,
    status: next.status,
    photoDataUrl: next.photoDataUrl ?? null,
    familyId: next.familyId ?? null,
    familyName: next.familyName ?? null,
    isFamilyParent: next.isFamilyParent === true,
    parentRole: next.parentRole ?? null,
    parents: next.parents,
    familyMembers: next.familyMembers,
    childrenContacts: next.isFamilyParent === true ? (next.childrenContacts ?? []) : [],
    individualPoints: next.individualPoints,
    familyPoints: next.familyPoints,
    evaluationLabel: next.evaluationLabel,
    attendanceRate: next.attendanceRate,
    activities: next.activities,
  }

  return stableSerialize(existingComparable) !== stableSerialize(nextComparable)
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
  members: Array<{
    id: string
    fullName: string
    status: 'active' | 'inactive'
    familyId: string | null
    memberCode?: string | null
  }>
  parentAssignments: Array<{
    familyId: string
    memberId?: string | null
    parentName: string
    role: 'mother' | 'father'
    status: 'current' | 'ended'
  }>
  memberPrivateMap?: Record<string, string>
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
    memberPrivateMap,
    activities,
    participationRecords,
    pointTransactions,
    activeSemesterId,
    approvedPolicy,
    updatedAt = new Date().toISOString(),
  } = params

  const matchingParentAssignments = parentAssignments.filter(
    (p) =>
      p.status === 'current' &&
      ((p.memberId && p.memberId === member.id) ||
        (!p.memberId &&
          member.familyId &&
          p.familyId === member.familyId &&
          p.parentName.trim().toLowerCase() === member.fullName.trim().toLowerCase())),
  )
  const isFamilyParent = matchingParentAssignments.length > 0
  const primaryParentAssignment =
    matchingParentAssignments.find((p) => p.familyId === member.familyId) ??
    matchingParentAssignments[0] ??
    null
  const parentRole: 'mother' | 'father' | null = primaryParentAssignment?.role ?? null
  const effectiveFamilyId = member.familyId ?? primaryParentAssignment?.familyId ?? null

  const ownFamily = effectiveFamilyId
    ? families.find((f) => f.id === effectiveFamilyId) ?? null
    : null

  const currentFamilyParents = ownFamily
    ? parentAssignments.filter((p) => p.familyId === ownFamily.id && p.status === 'current')
    : []

  const parents: PortalParentSummary[] = currentFamilyParents
    .slice()
    .sort((a, b) =>
      a.role === 'father' ? -1 : b.role === 'father' ? 1 : a.parentName.localeCompare(b.parentName),
    )
    .slice(0, 10)
    .map((p) => ({ name: p.parentName, role: p.role }))

  const familyMembers: PortalFamilyMemberSummary[] = ownFamily
    ? members
        .filter((m) => m.status === 'active' && m.familyId === ownFamily.id)
        .sort((a, b) => a.fullName.localeCompare(b.fullName))
        .slice(0, 60)
        .map((m) => ({ memberId: m.id, fullName: m.fullName }))
    : []

  const parentRoleByMemberId = new Map<string, 'mother' | 'father'>()
  const parentRoleByName = new Map<string, 'mother' | 'father'>()
  for (const p of currentFamilyParents) {
    if (p.memberId) parentRoleByMemberId.set(p.memberId, p.role)
    parentRoleByName.set(p.parentName.trim().toLowerCase(), p.role)
  }

  // Strictly populate childrenContacts ONLY for verified current family parents.
  // Regular members ALWAYS receive an empty array (zero phone exposure).
  const childrenContacts: PortalChildContact[] =
    isFamilyParent && ownFamily
      ? members
          .filter(
            (m) =>
              m.status === 'active' &&
              m.familyId === ownFamily.id &&
              m.id !== member.id,
          )
          .map((m) => {
            const coParentRole =
              parentRoleByMemberId.get(m.id) ??
              parentRoleByName.get(m.fullName.trim().toLowerCase()) ??
              null
            const rawPhone = memberPrivateMap?.[m.id] ?? ''
            return {
              memberId: m.id,
              fullName: m.fullName,
              memberCode: resolveMemberCode(m.id, m.memberCode),
              phoneNumber: rawPhone.trim().slice(0, 40),
              isCoParent: coParentRole !== null,
              parentRole: coParentRole,
            }
          })
          .sort((a, b) => {
            if (a.isCoParent !== b.isCoParent) return a.isCoParent ? 1 : -1
            return a.fullName.localeCompare(b.fullName)
          })
          .slice(0, 60)
      : []

  const relevantActivities = activities
    .filter(
      (a) =>
        (!activeSemesterId || a.semesterId === activeSemesterId) &&
        (a.familyId === null || a.familyId === effectiveFamilyId),
    )
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 60)

  const participationByActivity = new Map<string, ParticipationEntry>()
  for (const rec of participationRecords) {
    if (rec.memberId !== member.id) continue
    if (activeSemesterId && rec.semesterId !== activeSemesterId) continue
    participationByActivity.set(rec.activityId, rec)
  }

  const configuredPolicy = isPolicyConfigured(approvedPolicy) ? approvedPolicy : null
  const familyNameById = new Map(families.map((f) => [f.id, f.name]))

  const activitySummaries: PortalActivitySummary[] = relevantActivities.map((act) => {
    const rec = participationByActivity.get(act.id)
    const status: ExtendedParticipationStatus = rec?.status ?? 'not-recorded'
    const points = configuredPolicy ? getPointsForParticipationStatus(configuredPolicy, status) : 0
    return {
      activityId: act.id,
      name: act.name,
      description: (act.description ?? '').trim().slice(0, 600),
      category: act.category,
      date: act.date,
      time: act.time,
      participationRequirement: act.participationRequirement,
      scopeLabel: act.familyId ? (familyNameById.get(act.familyId) ?? 'Family') : 'All members',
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

  const familyPoints = ownFamily
    ? computeFamilyAveragePoints({
        familyId: ownFamily.id,
        members,
        transactions: pointTransactions,
        activeSemesterId,
        startingPoints: startingPts,
      })
    : 0

  return {
    code,
    memberId: member.id,
    fullName: member.fullName,
    status: member.status,
    photoDataUrl: existingPhotoDataUrl ?? member.photoDataUrl ?? null,
    familyId: ownFamily?.id ?? null,
    familyName: ownFamily?.name ?? null,
    isFamilyParent,
    parentRole,
    parents,
    familyMembers,
    childrenContacts,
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
