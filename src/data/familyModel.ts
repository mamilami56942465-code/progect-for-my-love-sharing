import { updateMember } from './memberModel.js'
import type { Member, MemberEditDraft, NewMemberDraft } from './memberModel.js'
import { createMember } from './memberModel.js'

export type FamilyStatus = 'active' | 'archived'
export type FamilyParentRole = 'mother' | 'father'

export type Family = {
  id: string
  name: string
  status: FamilyStatus
}

export type FamilyParentAssignment = {
  id: string
  familyId: string
  memberId: string
  status: 'current' | 'ended'
  role?: FamilyParentRole
  assignedAt?: string
  endedAt?: string | null
  assignedBy?: string | null
  endedBy?: string | null
}

export type FamilyAssignmentHistoryEntry = {
  id: string
  memberId: string
  previousFamilyId: string | null
  newFamilyId: string | null
  changedAt: string
  changedBy: string | null
}

export type DepartmentState = {
  members: Member[]
  families: Family[]
  parentAssignments: FamilyParentAssignment[]
  familyAssignmentHistory?: FamilyAssignmentHistoryEntry[]
}

export type ModelResult = {
  ok: boolean
  state: DepartmentState
  error?: string
  warning?: string
  affectedFamilyIds?: string[]
}

export type FamilyMemberCounts = {
  members: number
  parents: number
  needsParentReview: boolean
}

export function createFamilyId(): string {
  return `family-${globalThis.crypto.randomUUID()}`
}

export function createParentAssignmentId(): string {
  return `parent-${globalThis.crypto.randomUUID()}`
}

function unchanged(state: DepartmentState, error: string): ModelResult {
  return { ok: false, state, error }
}

function recordFamilyAssignment(
  state: DepartmentState,
  memberId: string,
  previousFamilyId: string | null,
  newFamilyId: string | null,
  changedAt: string,
  changedBy: string | null,
): DepartmentState {
  if (previousFamilyId === newFamilyId) return state
  return {
    ...state,
    familyAssignmentHistory: [
      ...(state.familyAssignmentHistory ?? []),
      {
        id: `family-assignment-${globalThis.crypto.randomUUID()}`,
        memberId,
        previousFamilyId,
        newFamilyId,
        changedAt,
        changedBy,
      },
    ],
  }
}

function duplicateNameWarning(
  families: readonly Family[],
  name: string,
  excludingFamilyId?: string,
): string | undefined {
  const normalized = name.trim().toLocaleLowerCase()
  return families.some(
    (family) =>
      family.id !== excludingFamilyId &&
      family.name.trim().toLocaleLowerCase() === normalized,
  )
    ? 'Another family has a similar name. You can still save this family.'
    : undefined
}

export function validateDepartmentState(state: DepartmentState): string[] {
  const errors: string[] = []
  const memberIds = new Set<string>()
  const familyIds = new Set<string>()
  const assignmentIds = new Set<string>()
  const membersById = new Map<string, Member>()
  const familiesById = new Map<string, Family>()

  for (const member of state.members) {
    if (memberIds.has(member.id)) errors.push(`Duplicate member ID: ${member.id}`)
    memberIds.add(member.id)
    membersById.set(member.id, member)
  }
  for (const family of state.families) {
    if (familyIds.has(family.id)) errors.push(`Duplicate family ID: ${family.id}`)
    familyIds.add(family.id)
    familiesById.set(family.id, family)
  }
  for (const assignment of state.parentAssignments) {
    if (assignmentIds.has(assignment.id)) {
      errors.push(`Duplicate parent assignment ID: ${assignment.id}`)
    }
    assignmentIds.add(assignment.id)
    if (assignment.role !== undefined &&
        assignment.role !== 'mother' && assignment.role !== 'father') {
      errors.push(`Parent assignment ${assignment.id} has an invalid responsibility.`)
    }
  }
  const familyAssignmentIds = new Set<string>()
  for (const assignment of state.familyAssignmentHistory ?? []) {
    if (familyAssignmentIds.has(assignment.id)) {
      errors.push(`Duplicate family assignment history ID: ${assignment.id}`)
    }
    familyAssignmentIds.add(assignment.id)
    if (!membersById.has(assignment.memberId)) {
      errors.push(`Family assignment history ${assignment.id} references a missing member.`)
    }
  }

  for (const member of state.members) {
    if (member.familyId === null) continue
    const family = familiesById.get(member.familyId)
    if (!family) errors.push(`${member.fullName} references a missing family.`)
    else if (family.status !== 'active') {
      errors.push(`${member.fullName} references an archived family.`)
    }
    if (member.status !== 'active') {
      errors.push(`${member.fullName} is inactive but still has a family assignment.`)
    }
  }

  const currentParentPairs = new Set<string>()
  for (const assignment of state.parentAssignments) {
    if (assignment.status !== 'current') continue
    const member = membersById.get(assignment.memberId)
    const family = familiesById.get(assignment.familyId)
    if (!member) errors.push(`Parent assignment ${assignment.id} references a missing member.`)
    else if (member.status !== 'active') {
      errors.push(`Inactive member ${member.fullName} has a current parent assignment.`)
    }
    if (!family) errors.push(`Parent assignment ${assignment.id} references a missing family.`)
    else if (family.status !== 'active') {
      errors.push(`Parent assignment ${assignment.id} references an archived family.`)
    }
    const pair = `${assignment.familyId}\u0000${assignment.memberId}`
    if (currentParentPairs.has(pair)) {
      errors.push(`Duplicate current parent relationship for ${assignment.memberId}.`)
    }
    currentParentPairs.add(pair)
  }
  return errors
}

export function createFamily(
  state: DepartmentState,
  name: string,
  id = createFamilyId(),
): ModelResult {
  const trimmedName = name.trim()
  if (!trimmedName) return unchanged(state, 'Enter a family name.')
  if (state.families.some((family) => family.id === id)) {
    return unchanged(state, 'That family identifier already exists.')
  }
  const warning = duplicateNameWarning(state.families, trimmedName)
  return {
    ok: true,
    state: {
      ...state,
      families: [...state.families, { id, name: trimmedName, status: 'active' }],
    },
    ...(warning ? { warning } : {}),
  }
}

export function addMemberToDepartment(
  state: DepartmentState,
  draft: NewMemberDraft,
  id?: string,
): ModelResult {
  const member = createMember(draft, id)
  if (!member.fullName) return unchanged(state, 'Enter a member name.')
  if (state.members.some((item) => item.id === member.id)) {
    return unchanged(state, 'That member identifier already exists.')
  }
  return { ok: true, state: { ...state, members: [member, ...state.members] } }
}

export function renameFamily(
  state: DepartmentState,
  familyId: string,
  name: string,
): ModelResult {
  const family = state.families.find((item) => item.id === familyId)
  if (!family || family.status !== 'active') return unchanged(state, 'Active family not found.')
  const trimmedName = name.trim()
  if (!trimmedName) return unchanged(state, 'Enter a family name.')
  const warning = duplicateNameWarning(state.families, trimmedName, familyId)
  return {
    ok: true,
    state: {
      ...state,
      families: state.families.map((item) =>
        item.id === familyId ? { ...item, name: trimmedName } : item,
      ),
    },
    ...(warning ? { warning } : {}),
  }
}

export function assignMemberToFamily(
  state: DepartmentState,
  memberId: string,
  familyId: string,
  changedAt = new Date().toISOString(),
  changedBy: string | null = null,
): ModelResult {
  const member = state.members.find((item) => item.id === memberId)
  const family = state.families.find((item) => item.id === familyId)
  if (!member) return unchanged(state, 'Member not found.')
  if (member.status !== 'active') return unchanged(state, 'Only active members can be assigned.')
  if (!family || family.status !== 'active') {
    return unchanged(state, 'Choose an active family.')
  }
  if (member.familyId === familyId) {
    return unchanged(state, 'This member is already assigned to that family.')
  }
  if (member.familyId !== null) {
    const currentFamily = state.families.find((item) => item.id === member.familyId)
    if (!currentFamily || currentFamily.status !== 'active') {
      return unchanged(state, 'The current family assignment is invalid and needs review.')
    }
  }
  const updatedState = recordFamilyAssignment(
    {
      ...state,
      members: state.members.map((item) =>
        item.id === memberId ? { ...item, familyId } : item,
      ),
    },
    memberId,
    member.familyId,
    familyId,
    changedAt,
    changedBy,
  )
  return { ok: true, state: updatedState }
}

export function unassignMemberFromFamily(
  state: DepartmentState,
  memberId: string,
  changedAt = new Date().toISOString(),
  changedBy: string | null = null,
): ModelResult {
  const member = state.members.find((item) => item.id === memberId)
  if (!member) return unchanged(state, 'Member not found.')
  if (member.familyId === null) return unchanged(state, 'This member is already unassigned.')
  const updatedState = recordFamilyAssignment(
    {
      ...state,
      members: state.members.map((item) =>
        item.id === memberId ? { ...item, familyId: null } : item,
      ),
    },
    memberId,
    member.familyId,
    null,
    changedAt,
    changedBy,
  )
  return { ok: true, state: updatedState }
}

export function assignFamilyParent(
  state: DepartmentState,
  familyId: string,
  memberId: string,
  role: FamilyParentRole,
  id = createParentAssignmentId(),
  assignedAt = new Date().toISOString(),
  assignedBy: string | null = null,
): ModelResult {
  const family = state.families.find((item) => item.id === familyId)
  const member = state.members.find((item) => item.id === memberId)
  if (!family || family.status !== 'active') return unchanged(state, 'Choose an active family.')
  if (!member) return unchanged(state, 'Member not found.')
  if (member.status !== 'active') return unchanged(state, 'Only active members can be parents.')
  if (role !== 'mother' && role !== 'father') {
    return unchanged(state, 'Choose a valid parent responsibility.')
  }
  if (state.parentAssignments.some(
    (item) =>
      item.status === 'current' &&
      item.familyId === familyId &&
      item.memberId === memberId,
  )) {
    return unchanged(state, 'This member is already a current parent of this family.')
  }
  if (state.parentAssignments.some((item) => item.id === id)) {
    return unchanged(state, 'That parent assignment identifier already exists.')
  }
  return {
    ok: true,
    state: {
      ...state,
      parentAssignments: [
        ...state.parentAssignments,
        { id, familyId, memberId, status: 'current', role, assignedAt, assignedBy },
      ],
    },
  }
}

export function endFamilyParentAssignment(
  state: DepartmentState,
  assignmentId: string,
  endedAt = new Date().toISOString(),
  endedBy: string | null = null,
): ModelResult {
  const assignment = state.parentAssignments.find(
    (item) => item.id === assignmentId && item.status === 'current',
  )
  if (!assignment) return unchanged(state, 'Current parent assignment not found.')
  return {
    ok: true,
    state: {
      ...state,
      parentAssignments: state.parentAssignments.map((item) =>
        item.id === assignmentId ? { ...item, status: 'ended', endedAt, endedBy } : item,
      ),
    },
    affectedFamilyIds: [assignment.familyId],
  }
}

export function archiveFamily(state: DepartmentState, familyId: string): ModelResult {
  const family = state.families.find((item) => item.id === familyId)
  if (!family || family.status !== 'active') return unchanged(state, 'Active family not found.')
  if (state.members.some((member) => member.familyId === familyId)) {
    return unchanged(state, 'Reassign or unassign current members before archiving this family.')
  }
  if (state.parentAssignments.some(
    (item) => item.familyId === familyId && item.status === 'current',
  )) {
    return unchanged(state, 'End current parent responsibilities before archiving this family.')
  }
  return {
    ok: true,
    state: {
      ...state,
      families: state.families.map((item) =>
        item.id === familyId ? { ...item, status: 'archived' } : item,
      ),
    },
  }
}

export function updateMemberRecordByLeader(
  state: DepartmentState,
  memberId: string,
  draft: MemberEditDraft,
  changedAt = new Date().toISOString(),
  changedBy: string | null = null,
): ModelResult {
  const member = state.members.find((item) => item.id === memberId)
  if (!member) return unchanged(state, 'Member not found.')
  if (!draft.fullName.trim()) return unchanged(state, 'Enter a member name.')
  if (member.status === 'inactive' && draft.status === 'inactive') {
    const updated = updateMember(member, draft)
    return {
      ok: true,
      state: {
        ...state,
        members: state.members.map((item) => item.id === memberId ? updated : item),
      },
    }
  }

  if (draft.status === 'inactive') {
    const updated = updateMember(member, { ...draft, status: 'active' })
    const affectedFamilyIds = state.parentAssignments
      .filter((item) => item.status === 'current' && item.memberId === memberId)
      .map((item) => item.familyId)
    const updatedState = recordFamilyAssignment(
      {
        ...state,
        members: state.members.map((item) =>
          item.id === memberId
            ? { ...updated, status: 'inactive', familyId: null }
            : item,
        ),
        parentAssignments: state.parentAssignments.map((item) =>
          item.status === 'current' && item.memberId === memberId
            ? { ...item, status: 'ended', endedAt: changedAt, endedBy: changedBy }
            : item,
        ),
      },
      memberId,
      member.familyId,
      null,
      changedAt,
      changedBy,
    )
    return {
      ok: true,
      state: updatedState,
      affectedFamilyIds: [...new Set(affectedFamilyIds)],
    }
  }

  const updated = updateMember(member, { ...draft, status: 'active' })
  return {
    ok: true,
    state: {
      ...state,
      members: state.members.map((item) => item.id === memberId ? updated : item),
    },
  }
}

export function getFamilyMembers(
  state: DepartmentState,
  familyId: string,
): Member[] {
  return state.members.filter((member) => member.familyId === familyId)
}

export function getCurrentFamilyParents(
  state: DepartmentState,
  familyId: string,
): { assignment: FamilyParentAssignment; member: Member | undefined }[] {
  return state.parentAssignments
    .filter((item) => item.familyId === familyId && item.status === 'current')
    .map((assignment) => ({
      assignment,
      member: state.members.find((member) => member.id === assignment.memberId),
    }))
}

export function getFamilyMemberCounts(state: DepartmentState): Map<string, FamilyMemberCounts> {
  return new Map(state.families.map((family) => {
    const members = getFamilyMembers(state, family.id).length
    const parents = getCurrentFamilyParents(state, family.id).length
    return [family.id, { members, parents, needsParentReview: parents === 0 }]
  }))
}

export function getFamilyAssignmentLabel(
  state: DepartmentState,
  member: Member,
): string {
  if (member.familyId === null) return 'Unassigned'
  return state.families.find((family) => family.id === member.familyId)?.name
    ?? 'Invalid family assignment · needs review'
}
