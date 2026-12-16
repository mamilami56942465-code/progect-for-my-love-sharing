import { extractNormalizedPhoneKeys } from './familyAssignmentHelper'
import {
  LOVE_SHARE_2019_PHONE_CORRECTIONS,
  LOVE_SHARE_2019_RETIRED_DUPLICATE_MAP,
} from './loveShare2019Directory'

export type DedupMemberInput = {
  id: string
  fullName: string
  status: 'active' | 'inactive'
  familyId: string | null
  memberCode?: string | null
}

export type DedupPortalInput = {
  code: string
  memberId: string
}

export type PlannedMemberDeletion = {
  memberId: string
  memberName: string
  familyId: string | null
  survivingMemberId: string | null
  reason: string
}

export type PlannedPhoneUpdate = {
  memberId: string
  memberName: string
  familyId: string | null
  previousPhone: string | null
  nextPhone: string | null
  reason: string
}

export type RosterDeduplicationPlan = {
  membersToDelete: PlannedMemberDeletion[]
  portalCodesToDelete: string[]
  phoneUpdates: PlannedPhoneUpdate[]
  affectedFamilyIds: string[]
}

function normalizeBaseName(fullName: string): string {
  return fullName
    .replace(/\(.*?\)/g, ' ')
    .replace(/[^a-zA-Z0-9\u1200-\u137F\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
}

function areCompatibleNames(a: string, b: string): boolean {
  const baseA = normalizeBaseName(a)
  const baseB = normalizeBaseName(b)
  if (!baseA || !baseB) return false
  if (baseA === baseB) return true
  const firstA = baseA.split(' ')[0] ?? ''
  const firstB = baseB.split(' ')[0] ?? ''
  if (firstA.length >= 3 && firstA === firstB) return true
  return false
}

function memberPriority(member: DedupMemberInput, parentIds: ReadonlySet<string>): number {
  let score = 0
  if (parentIds.has(member.id)) score += 100
  if (member.id.startsWith('ls2019-')) score += 50
  if (member.status === 'active') score += 10
  if (member.familyId) score += 5
  return score
}

/**
 * Pure planner for one-time roster deduplication across both canonical directory
 * records and any manually added live Firestore member records:
 *
 * 1. Retires the 4 confirmed canonical duplicate member docs (never touching current parents).
 * 2. Applies canonical duplicate-phone fixes when a live record still holds the legacy duplicate phone.
 * 3. Removes confirmed custom duplicate docs (same phone + compatible name, or exact same name + family).
 * 4. Clears any remaining secondary duplicate phone numbers shared across distinct people so
 *    no two surviving members share the same normalized phone number.
 */
export function planLiveRosterDeduplication(params: {
  members: DedupMemberInput[]
  memberPrivateById: Readonly<Record<string, string | null | undefined>>
  currentParentMemberIds: Iterable<string>
  portals: DedupPortalInput[]
}): RosterDeduplicationPlan {
  const parentIds = new Set(params.currentParentMemberIds)
  const memberById = new Map(params.members.map((m) => [m.id, m]))
  const deletedIds = new Set<string>()
  const membersToDelete: PlannedMemberDeletion[] = []
  const phoneUpdates: PlannedPhoneUpdate[] = []
  const affectedFamilyIds = new Set<string>()

  // Working phone map updated as corrections are planned
  const effectivePhoneById = new Map<string, string | null>()
  for (const m of params.members) {
    const raw = params.memberPrivateById[m.id]
    effectivePhoneById.set(m.id, typeof raw === 'string' && raw.trim() ? raw.trim() : null)
  }

  // Step 1: Retire confirmed canonical duplicate IDs (if present and not currently a parent)
  for (const [dupId, meta] of Object.entries(LOVE_SHARE_2019_RETIRED_DUPLICATE_MAP)) {
    const dup = memberById.get(dupId)
    if (!dup || parentIds.has(dupId)) continue
    deletedIds.add(dupId)
    const surviving =
      meta.survivingMemberId && memberById.has(meta.survivingMemberId)
        ? meta.survivingMemberId
        : null
    membersToDelete.push({
      memberId: dup.id,
      memberName: dup.fullName,
      familyId: dup.familyId,
      survivingMemberId: surviving,
      reason: meta.reason,
    })
    if (dup.familyId) affectedFamilyIds.add(dup.familyId)
    if (surviving) {
      const survMember = memberById.get(surviving)
      if (survMember?.familyId) affectedFamilyIds.add(survMember.familyId)
    }
  }

  // Step 2: Apply canonical duplicate phone corrections (only if still holding the legacy duplicate phone,
  // or for Meron if her phone is missing/legacy so she gets 0966892167)
  for (const [memberId, fix] of Object.entries(LOVE_SHARE_2019_PHONE_CORRECTIONS)) {
    const member = memberById.get(memberId)
    if (!member || deletedIds.has(memberId)) continue
    const currentPhone = effectivePhoneById.get(memberId) ?? null
    const currentKeys = extractNormalizedPhoneKeys(currentPhone)
    const legacyKeys = extractNormalizedPhoneKeys(fix.legacyDuplicatePhone)
    const holdsLegacyDuplicate = legacyKeys.some((k) => currentKeys.includes(k))
    const needsFillCorrected = Boolean(fix.correctedPhone && !currentPhone)

    if (holdsLegacyDuplicate || needsFillCorrected) {
      if (currentPhone !== fix.correctedPhone) {
        effectivePhoneById.set(memberId, fix.correctedPhone)
        phoneUpdates.push({
          memberId: member.id,
          memberName: member.fullName,
          familyId: member.familyId,
          previousPhone: currentPhone,
          nextPhone: fix.correctedPhone,
          reason: fix.reason,
        })
        if (member.familyId) affectedFamilyIds.add(member.familyId)
      }
    }
  }

  // Step 3: Sort remaining members by priority so higher-priority records (parents > canonical > active) survive
  const remaining = params.members
    .filter((m) => !deletedIds.has(m.id))
    .sort((a, b) => {
      const diff = memberPriority(b, parentIds) - memberPriority(a, parentIds)
      if (diff !== 0) return diff
      return a.id.localeCompare(b.id)
    })

  const keptByPhone = new Map<string, DedupMemberInput>()
  const keptByExactNameAndFamily = new Map<string, DedupMemberInput>()

  for (const member of remaining) {
    const isCustomNonParent = !member.id.startsWith('ls2019-') && !parentIds.has(member.id)
    const phone = effectivePhoneById.get(member.id) ?? null
    const phoneKeys = extractNormalizedPhoneKeys(phone)
    const nameFamilyKey =
      member.status === 'active'
        ? `${member.fullName.trim().toLowerCase()}::${member.familyId ?? ''}`
        : null

    // 3a. Exact same fullName + same familyId on a custom non-parent member => duplicate entry
    if (isCustomNonParent && nameFamilyKey && keptByExactNameAndFamily.has(nameFamilyKey)) {
      const survivor = keptByExactNameAndFamily.get(nameFamilyKey)!
      deletedIds.add(member.id)
      membersToDelete.push({
        memberId: member.id,
        memberName: member.fullName,
        familyId: member.familyId,
        survivingMemberId: survivor.id,
        reason: `Duplicate custom record matching ${survivor.fullName}`,
      })
      if (member.familyId) affectedFamilyIds.add(member.familyId)
      continue
    }

    // 3b. Check phone collisions against already-kept members
    let matchedPhoneOwner: DedupMemberInput | null = null
    for (const key of phoneKeys) {
      const owner = keptByPhone.get(key)
      if (owner) {
        matchedPhoneOwner = owner
        break
      }
    }

    if (matchedPhoneOwner) {
      if (isCustomNonParent && areCompatibleNames(member.fullName, matchedPhoneOwner.fullName)) {
        // Same person entered manually in addition to surviving record => delete custom duplicate
        deletedIds.add(member.id)
        membersToDelete.push({
          memberId: member.id,
          memberName: member.fullName,
          familyId: member.familyId,
          survivingMemberId: matchedPhoneOwner.id,
          reason: `Duplicate custom record matching ${matchedPhoneOwner.fullName} phone`,
        })
        if (member.familyId) affectedFamilyIds.add(member.familyId)
        continue
      }

      // Different people sharing a phone number => clear the duplicate phone from the lower-priority member
      effectivePhoneById.set(member.id, null)
      phoneUpdates.push({
        memberId: member.id,
        memberName: member.fullName,
        familyId: member.familyId,
        previousPhone: phone,
        nextPhone: null,
        reason: `Cleared duplicate phone already registered to ${matchedPhoneOwner.fullName}`,
      })
      if (member.familyId) affectedFamilyIds.add(member.familyId)
    } else {
      for (const key of phoneKeys) {
        keptByPhone.set(key, member)
      }
    }

    if (nameFamilyKey && !keptByExactNameAndFamily.has(nameFamilyKey)) {
      keptByExactNameAndFamily.set(nameFamilyKey, member)
    }
  }

  // Step 4: Identify any stale memberPortals belonging to deleted members
  const portalCodesToDelete = Array.from(
    new Set(
      params.portals
        .filter((p) => deletedIds.has(p.memberId))
        .map((p) => p.code),
    ),
  )

  return {
    membersToDelete,
    portalCodesToDelete,
    phoneUpdates,
    affectedFamilyIds: Array.from(affectedFamilyIds),
  }
}

export const CLEV_CANONICAL_MEMBER_ID = 'ls2019-mem-g2-09'

export function isClevMemberName(fullName: string | null | undefined): boolean {
  if (!fullName || typeof fullName !== 'string') return false
  return /^\s*clev(e)?\b/i.test(fullName)
}

function isThooneMember(member: DedupMemberInput): boolean {
  return (
    member.id === 'ls2019-mem-g9-03' ||
    member.id === 'ls2019-mem-g1-01' ||
    /^\s*thoone\b/i.test(member.fullName)
  )
}

function isYalewBeleteMember(member: DedupMemberInput): boolean {
  return (
    member.id === 'ls2019-mem-g3-06' ||
    member.memberCode === '124' ||
    /^\s*yalew\s+belete\b/i.test(member.fullName)
  )
}

function isTargetClevRecord(member: DedupMemberInput): boolean {
  return (
    member.id === CLEV_CANONICAL_MEMBER_ID ||
    member.memberCode === '179' ||
    isClevMemberName(member.fullName)
  )
}

export type RemoveUnassignedThreePlan = {
  membersToDelete: PlannedMemberDeletion[]
  portalCodesToDelete: string[]
  affectedFamilyIds: string[]
}

/**
 * Pure planner for removing the 3 requested records:
 * 1. Thoone (Batch 18) — not present: always delete (non-parent) and retire portal.
 * 2. #124 Yalew Belete (Batch 17) — not present: always delete (non-parent) and retire portal.
 * 3. #179 Clev — Clev is already assigned elsewhere: delete any unassigned Clev record
 *    (or duplicate #179 / ls2019-mem-g2-09 when another Clev/Cleve is already assigned to
 *    an active family), while NEVER deleting an already-assigned Clev/Cleve record.
 */
export function planRemoveUnassignedThree(params: {
  activeFamilyIds: Iterable<string>
  members: DedupMemberInput[]
  currentParentMemberIds: Iterable<string>
  portals: DedupPortalInput[]
}): RemoveUnassignedThreePlan {
  const activeFamSet = new Set(params.activeFamilyIds)
  const parentIds = new Set(params.currentParentMemberIds)
  const membersToDelete: PlannedMemberDeletion[] = []
  const deletedIds = new Set<string>()
  const affectedFamilyIds = new Set<string>()

  const hasAnotherAssignedClev = params.members.some(
    (m) =>
      m.id !== CLEV_CANONICAL_MEMBER_ID &&
      m.memberCode !== '179' &&
      m.status === 'active' &&
      Boolean(m.familyId) &&
      activeFamSet.has(m.familyId!) &&
      isClevMemberName(m.fullName),
  )

  for (const member of params.members) {
    if (parentIds.has(member.id)) continue

    if (isThooneMember(member)) {
      deletedIds.add(member.id)
      membersToDelete.push({
        memberId: member.id,
        memberName: member.fullName,
        familyId: member.familyId,
        survivingMemberId: null,
        reason: 'Removed Thoone (Batch 18) (not present)',
      })
      if (member.familyId && activeFamSet.has(member.familyId)) {
        affectedFamilyIds.add(member.familyId)
      }
      continue
    }

    if (isYalewBeleteMember(member)) {
      deletedIds.add(member.id)
      membersToDelete.push({
        memberId: member.id,
        memberName: member.fullName,
        familyId: member.familyId,
        survivingMemberId: null,
        reason: 'Removed #124 Yalew Belete (Batch 17) (not present)',
      })
      if (member.familyId && activeFamSet.has(member.familyId)) {
        affectedFamilyIds.add(member.familyId)
      }
      continue
    }

    if (isTargetClevRecord(member)) {
      const isUnassigned = !member.familyId || !activeFamSet.has(member.familyId)
      const isDuplicate179 =
        (member.id === CLEV_CANONICAL_MEMBER_ID || member.memberCode === '179') &&
        hasAnotherAssignedClev

      if (isUnassigned || isDuplicate179) {
        deletedIds.add(member.id)
        membersToDelete.push({
          memberId: member.id,
          memberName: member.fullName,
          familyId: member.familyId,
          survivingMemberId: null,
          reason: isUnassigned
            ? 'Removed unassigned #179 Clev (Clev is already assigned)'
            : 'Removed duplicate #179 Clev (another Clev is already assigned)',
        })
        if (member.familyId && activeFamSet.has(member.familyId)) {
          affectedFamilyIds.add(member.familyId)
        }
      }
    }
  }

  const keptMemberIds = new Set(
    params.members.filter((m) => !deletedIds.has(m.id)).map((m) => m.id),
  )

  const portalCodes = new Set<string>()
  for (const portal of params.portals) {
    if (deletedIds.has(portal.memberId)) {
      portalCodes.add(portal.code)
    } else if (
      (portal.code === '124' || portal.code === '173' || portal.code === '101') &&
      !keptMemberIds.has(portal.memberId)
    ) {
      portalCodes.add(portal.code)
    }
  }

  return {
    membersToDelete,
    portalCodesToDelete: Array.from(portalCodes),
    affectedFamilyIds: Array.from(affectedFamilyIds),
  }
}

