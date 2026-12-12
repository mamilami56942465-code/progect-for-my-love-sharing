import type {
  ActivityRecord,
  CompetitionPolicy,
  LedgerPointTransaction,
  ParticipationEntry,
} from './competitionPolicy'

export type SyntheticMemberDoc = {
  id: string
  fullName: string
  status: 'active' | 'inactive'
  familyId: string | null
  version: number
  createdAt: string
  updatedAt: string
  updatedBy: string
}

export type SyntheticMemberPrivateDoc = {
  memberId: string
  phoneNumber: string
  updatedAt: string
  updatedBy: string
}

export type SyntheticFamilyDoc = {
  id: string
  name: string
  status: 'active' | 'archived'
  version: number
  createdAt: string
  updatedAt: string
  updatedBy: string
}

export type SyntheticParentAssignmentDoc = {
  id: string
  familyId: string
  memberId: string | null
  parentUserId: string | null
  parentName: string
  role: 'mother' | 'father'
  status: 'current' | 'ended'
  assignedAt: string
  assignedBy: string
  endedAt: string | null
  endedBy: string | null
}

export type SyntheticSemesterDoc = {
  id: string
  name: string
  startDate: string
  endDate: string | null
  status: 'active' | 'closed'
  policyId: string | null
  policyVersion: number | null
  policySnapshot: Record<string, unknown> | null
  startedAt: string
  closedAt: string | null
  finalFamilySnapshots: Record<string, unknown> | null
  recognitionRecords: Array<{ familyId: string; familyName: string; note: string }>
  createdBy: string
}

export type SyntheticAuditLogDoc = {
  id: string
  actorUid: string
  actorEmail: string
  action: string
  targetCollection: string
  targetId: string
  summary: string
  createdAt: string
}

export type SyntheticMemberHistoryDoc = {
  id: string
  memberId: string
  previousFamilyId: string | null
  newFamilyId: string | null
  previousFamilyName: string | null
  newFamilyName: string | null
  changedAt: string
  changedBy: string
  changedByName: string
}

export type SyntheticParentHistoryDoc = {
  id: string
  assignmentId: string
  familyId: string
  familyName: string
  memberId: string | null
  parentName: string
  action: 'assigned' | 'ended'
  role: 'mother' | 'father'
  changedAt: string
  changedBy: string
  changedByName: string
}

export type SyntheticDepartmentDataset = {
  members: SyntheticMemberDoc[]
  memberPrivate: SyntheticMemberPrivateDoc[]
  families: SyntheticFamilyDoc[]
  familyParentAssignments: SyntheticParentAssignmentDoc[]
  memberAssignmentHistory: SyntheticMemberHistoryDoc[]
  parentAssignmentHistory: SyntheticParentHistoryDoc[]
  competitionPolicies: CompetitionPolicy[]
  semesters: SyntheticSemesterDoc[]
  activities: ActivityRecord[]
  participationRecords: ParticipationEntry[]
  pointTransactions: LedgerPointTransaction[]
  auditLogs: SyntheticAuditLogDoc[]
}

const GIVEN_NAMES = [
  'Abel', 'Abigail', 'Berekhet', 'Bethelhem', 'Caleb', 'Chaltu', 'Daniel', 'Dawit',
  'Eden', 'Elias', 'Eyerusalem', 'Fikirte', 'Girma', 'Hanna', 'Henok', 'Kalkidan',
  'Lidia', 'Mahlet', 'Martha', 'Mekdes', 'Meron', 'Nahom', 'Naomi', 'Natnael',
  'Rahel', 'Robel', 'Ruth', 'Samuel', 'Sara', 'Selamawit', 'Simeon', 'Tadesse',
  'Tewodros', 'Tigist', 'Yared', 'Yohannes', 'Yonas', 'Zelalem', 'Blen', 'Dagmawi',
]

const PATRONYMICS = [
  'Tesfaye', 'Bekele', 'Alemu', 'Kebede', 'Tadesse', 'Mulugeta', 'Girma', 'Hailu',
  'Woldemariam', 'Assefa', 'Desta', 'Getachew', 'Mekonnen', 'Negash', 'Solomon',
  'Worku', 'Zewde', 'Abebe', 'Ayalew', 'Demissie',
]

const FAMILY_DEFS: Array<{ id: string; name: string; status: 'active' | 'archived' }> = [
  { id: 'fam-grace', name: 'Grace Family', status: 'active' },
  { id: 'fam-hope', name: 'Hope Family', status: 'active' },
  { id: 'fam-peace', name: 'Peace Family', status: 'active' },
  { id: 'fam-joy', name: 'Joy Family', status: 'active' },
  { id: 'fam-mercy', name: 'Mercy Family', status: 'active' },
  { id: 'fam-faith', name: 'Faith Family', status: 'active' },
  { id: 'fam-unity', name: 'Unity Family', status: 'active' },
  { id: 'fam-compassion', name: 'Compassion Family', status: 'active' },
  { id: 'fam-archive-2024', name: 'Archived 2024 Cohort', status: 'archived' },
]

/**
 * Generates a realistic, strictly synthetic AMUECSF Love Sharing dataset (~100 members, 8 active families).
 * Contains ZERO real student names or phone numbers.
 */
export function buildSyntheticDepartmentDataset(actorUid = 'synthetic-leader', actorEmail = 'leader@synthetic.local'): SyntheticDepartmentDataset {
  const baseDate = '2026-09-14T08:00:00.000Z'

  const families: SyntheticFamilyDoc[] = FAMILY_DEFS.map((f) => ({
    id: f.id,
    name: f.name,
    status: f.status,
    version: 1,
    createdAt: baseDate,
    updatedAt: baseDate,
    updatedBy: actorUid,
  }))

  const activeFamilies = families.filter((f) => f.status === 'active')
  const members: SyntheticMemberDoc[] = []
  const memberPrivate: SyntheticMemberPrivateDoc[] = []
  const memberAssignmentHistory: SyntheticMemberHistoryDoc[] = []

  // 100 synthetic members:
  // 1..84 assigned across 8 active families (10-11 each)
  // 85..92 active but unassigned (8 unassigned)
  // 93..100 inactive (graduated / left campus, no familyId)
  for (let index = 0; index < 100; index += 1) {
    const num = index + 1
    const id = `syn-mem-${String(num).padStart(3, '0')}`
    const given = GIVEN_NAMES[index % GIVEN_NAMES.length]
    const father = PATRONYMICS[Math.floor(index / 5) % PATRONYMICS.length]
    const fullName = `${given} ${father}${index >= 80 ? ' (Synthetic)' : ''}`

    let status: 'active' | 'inactive' = 'active'
    let familyId: string | null = null

    if (num <= 84) {
      familyId = activeFamilies[index % activeFamilies.length].id
    } else if (num <= 92) {
      familyId = null
    } else {
      status = 'inactive'
      familyId = null
    }

    members.push({
      id,
      fullName,
      status,
      familyId,
      version: 1,
      createdAt: baseDate,
      updatedAt: baseDate,
      updatedBy: actorUid,
    })

    // Clearly synthetic 555-prefix phone numbers (never real phone numbers)
    if (num % 3 !== 0) {
      memberPrivate.push({
        memberId: id,
        phoneNumber: `+251-555-01${String(num).padStart(2, '0')}`,
        updatedAt: baseDate,
        updatedBy: actorUid,
      })
    }

    if (familyId) {
      const fam = families.find((f) => f.id === familyId)
      memberAssignmentHistory.push({
        id: `syn-mah-${String(num).padStart(3, '0')}`,
        memberId: id,
        previousFamilyId: null,
        newFamilyId: familyId,
        previousFamilyName: null,
        newFamilyName: fam?.name ?? null,
        changedAt: baseDate,
        changedBy: actorUid,
        changedByName: 'Department Leadership',
      })
    }
  }

  // Parent assignments:
  // Deliberately include cross-family parents (parent member belongs to one family while guiding another!)
  // and leave Unity Family with only 1 parent & Compassion Family with 0 parents so "needs parent review" surfaces naturally.
  const parentDefinitions: Array<{
    id: string
    familyId: string
    memberIndex: number // 0-based
    role: 'mother' | 'father'
  }> = [
    { id: 'syn-par-01', familyId: 'fam-grace', memberIndex: 0, role: 'father' },
    { id: 'syn-par-02', familyId: 'fam-grace', memberIndex: 1, role: 'mother' },
    // Cross-family parent: member 0 (in Grace Family) ALSO guides Hope Family as Father!
    { id: 'syn-par-03', familyId: 'fam-hope', memberIndex: 0, role: 'father' },
    { id: 'syn-par-04', familyId: 'fam-hope', memberIndex: 13, role: 'mother' },
    { id: 'syn-par-05', familyId: 'fam-peace', memberIndex: 2, role: 'father' },
    { id: 'syn-par-06', familyId: 'fam-peace', memberIndex: 3, role: 'mother' },
    // Unassigned active senior student (index 85: Chaltu) guides Joy Family as Mother!
    { id: 'syn-par-07', familyId: 'fam-joy', memberIndex: 85, role: 'mother' },
    { id: 'syn-par-08', familyId: 'fam-joy', memberIndex: 12, role: 'father' },
    { id: 'syn-par-09', familyId: 'fam-mercy', memberIndex: 4, role: 'father' },
    { id: 'syn-par-10', familyId: 'fam-mercy', memberIndex: 15, role: 'mother' },
    { id: 'syn-par-11', familyId: 'fam-faith', memberIndex: 5, role: 'mother' },
    { id: 'syn-par-12', familyId: 'fam-faith', memberIndex: 14, role: 'father' },
    // Unity Family has only 1 parent (flags parent coverage check)
    { id: 'syn-par-13', familyId: 'fam-unity', memberIndex: 6, role: 'father' },
    // Compassion Family has 0 parents (flags parent coverage check)
  ]

  const familyParentAssignments: SyntheticParentAssignmentDoc[] = parentDefinitions.map((def) => {
    const member = members[def.memberIndex]
    return {
      id: def.id,
      familyId: def.familyId,
      memberId: member.id,
      parentUserId: null,
      parentName: member.fullName,
      role: def.role,
      status: 'current',
      assignedAt: baseDate,
      assignedBy: actorUid,
      endedAt: null,
      endedBy: null,
    }
  })

  const parentAssignmentHistory: SyntheticParentHistoryDoc[] = familyParentAssignments.map((p, idx) => {
    const fam = families.find((f) => f.id === p.familyId)
    return {
      id: `syn-pah-${String(idx + 1).padStart(3, '0')}`,
      assignmentId: p.id,
      familyId: p.familyId,
      familyName: fam?.name ?? p.familyId,
      memberId: p.memberId,
      parentName: p.parentName,
      action: 'assigned',
      role: p.role,
      changedAt: baseDate,
      changedBy: actorUid,
      changedByName: 'Department Leadership',
    }
  })

  // Competition Policy: Draft only by default so competition standings honestly display "Not configured"
  // until department leadership reviews and explicitly approves a policy.
  const competitionPolicies: CompetitionPolicy[] = [
    {
      id: 'pol-draft-2026-s1',
      version: 1,
      name: '2026 Semester 1 Draft Proposal',
      status: 'draft',
      startingPoints: 0,
      comparisonMethod: 'unconfigured',
      pointsByStatus: {
        'not-recorded': 0,
        participated: 0,
        'participated-on-time': 0,
        'participated-late': 0,
        excused: 0,
        'did-not-participate': 0,
      },
      allowManualAdjustments: true,
      notes: 'Awaiting Love Sharing leadership approval before enabling family standings.',
      approvedBy: null,
      approvedAt: null,
      createdAt: baseDate,
      updatedAt: baseDate,
    },
  ]

  const semesters: SyntheticSemesterDoc[] = [
    {
      id: 'sem-2026-s1',
      name: '2026 Semester 1',
      startDate: '2026-09-14',
      endDate: null,
      status: 'active',
      policyId: null,
      policyVersion: null,
      policySnapshot: null,
      startedAt: baseDate,
      closedAt: null,
      finalFamilySnapshots: null,
      recognitionRecords: [],
      createdBy: actorUid,
    },
  ]

  const activities: ActivityRecord[] = [
    {
      id: 'act-welcome-gathering',
      name: 'Semester Opening Fellowship & Family Welcome',
      category: 'department-program',
      date: '2026-09-20',
      time: '15:30',
      semesterId: 'sem-2026-s1',
      familyId: null,
      participationRequirement: 'expected',
      createdAt: '2026-09-16T09:00:00.000Z',
      createdBy: actorUid,
    },
    {
      id: 'act-grace-meeting-1',
      name: 'Grace Family Care & Check-In',
      category: 'family-meeting',
      date: '2026-09-26',
      time: '17:00',
      semesterId: 'sem-2026-s1',
      familyId: 'fam-grace',
      participationRequirement: 'expected',
      createdAt: '2026-09-21T10:00:00.000Z',
      createdBy: actorUid,
    },
    {
      id: 'act-campus-care',
      name: 'Freshman Dorm Hospitality & Campus Service',
      category: 'service-teamwork',
      date: '2026-10-04',
      time: '09:00',
      semesterId: 'sem-2026-s1',
      familyId: null,
      participationRequirement: 'optional',
      createdAt: '2026-09-28T11:30:00.000Z',
      createdBy: actorUid,
    },
  ]

  // Sample participation entries for the first activity across the first 24 active members
  const sampleStatuses: Array<ParticipationEntry['status']> = [
    'participated-on-time',
    'participated',
    'participated-late',
    'excused',
    'did-not-participate',
    'participated-on-time',
  ]

  const participationRecords: ParticipationEntry[] = members.slice(0, 24).map((member, idx) => ({
    id: `syn-part-welcome-${member.id}`,
    activityId: 'act-welcome-gathering',
    semesterId: 'sem-2026-s1',
    memberId: member.id,
    memberName: member.fullName,
    familyIdAtTime: member.familyId,
    status: sampleStatuses[idx % sampleStatuses.length],
    recordedAt: '2026-09-20T18:10:00.000Z',
    recordedBy: actorUid,
    recordedByName: 'Department Leadership',
    revisions:
      idx === 2
        ? [
            {
              previousStatus: 'did-not-participate',
              newStatus: 'participated-late',
              changedAt: '2026-09-20T18:45:00.000Z',
              changedBy: actorUid,
              changedByName: 'Department Leadership',
              note: 'Arrived after lab session',
            },
          ]
        : [],
  }))

  const pointTransactions: LedgerPointTransaction[] = [
    {
      id: 'syn-tx-001',
      semesterId: 'sem-2026-s1',
      policyVersion: null,
      activityId: 'act-campus-care',
      participationId: null,
      category: 'service-teamwork',
      memberId: 'syn-mem-001',
      familyIdAtTime: 'fam-grace',
      amount: 5,
      source: 'service-contribution',
      reversesTransactionId: null,
      reason: 'Coordinated freshman welcome hospitality tables (synthetic pilot record)',
      recordedAt: '2026-10-04T14:00:00.000Z',
      recordedBy: actorUid,
      recordedByName: 'Department Leadership',
    },
  ]

  const auditLogs: SyntheticAuditLogDoc[] = [
    {
      id: 'syn-log-001',
      actorUid,
      actorEmail,
      action: 'seed.synthetic_loaded',
      targetCollection: 'semesters',
      targetId: 'sem-2026-s1',
      summary: 'Loaded synthetic fellowship pilot dataset (100 synthetic members, 8 active families, unconfigured draft policy).',
      createdAt: baseDate,
    },
  ]

  return {
    members,
    memberPrivate,
    families,
    familyParentAssignments,
    memberAssignmentHistory,
    parentAssignmentHistory,
    competitionPolicies,
    semesters,
    activities,
    participationRecords,
    pointTransactions,
    auditLogs,
  }
}
