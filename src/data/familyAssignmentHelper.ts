import { LOVE_SHARE_2019_GROUPS } from './loveShare2019Directory'

export type AssignableFamily = {
  id: string
  name: string
  status: 'active' | 'archived'
}

export type AssignableMember = {
  id: string
  fullName: string
  status: 'active' | 'inactive'
  familyId: string | null
}

export type PlannedFamilyAssignment = {
  memberId: string
  memberName: string
  previousFamilyId: string | null
  familyId: string
  familyName: string
  reason: 'canonical' | 'random-balanced' | 'requested-transfer'
}

export const BEKI_TARGET_FAMILY_ID = 'ls2019-fam-7'

/**
 * Normalizes an Ethiopian phone number (e.g. "+251 941-792-058", "251941792058", "0941792058")
 * into canonical local digits ("0941792058") for reliable duplicate checking.
 */
export function normalizeEthiopianPhone(raw: string | null | undefined): string {
  if (!raw || typeof raw !== 'string') return ''
  const digits = raw.replace(/\D/g, '')
  if (!digits) return ''
  if (digits.startsWith('251') && digits.length === 12) {
    return `0${digits.slice(3)}`
  }
  if (digits.startsWith('00251') && digits.length === 14) {
    return `0${digits.slice(5)}`
  }
  if ((digits.startsWith('9') || digits.startsWith('7')) && digits.length === 9) {
    return `0${digits}`
  }
  return digits
}

/**
 * Splits multi-phone strings (e.g. "+251707197595 / 0908093897") into normalized keys.
 */
export function extractNormalizedPhoneKeys(raw: string | null | undefined): string[] {
  if (!raw || typeof raw !== 'string') return []
  const keys = new Set<string>()
  for (const part of raw.split(/[/,;|]+/)) {
    const normalized = normalizeEthiopianPhone(part)
    if (normalized.length >= 9) {
      keys.add(normalized)
    }
  }
  return Array.from(keys)
}

/**
 * Identifies active member records named Beki / Becky / Beky for the requested family transfer.
 */
export function isBekiTransferCandidate(fullName: string | null | undefined): boolean {
  if (!fullName || typeof fullName !== 'string') return false
  return /^\s*(beki|becky|beky)\b/i.test(fullName)
}

const CANONICAL_FAMILY_BY_MEMBER_ID: Record<string, string> = (() => {
  const map: Record<string, string> = {}
  for (const group of LOVE_SHARE_2019_GROUPS) {
    for (const member of group.members) {
      map[member.id] = group.id
    }
  }
  return map
})()

/**
 * Picks a random active family from among the active families that currently
 * have the fewest active members, keeping all family groups balanced.
 */
export function pickBalancedRandomFamily(
  families: AssignableFamily[],
  memberCountByFamilyId: ReadonlyMap<string, number>,
  rng: () => number = Math.random,
): AssignableFamily | null {
  const activeFamilies = families.filter((f) => f.status === 'active')
  if (activeFamilies.length === 0) return null

  let minCount = Infinity
  for (const fam of activeFamilies) {
    const count = memberCountByFamilyId.get(fam.id) ?? 0
    if (count < minCount) minCount = count
  }

  const smallestFamilies = activeFamilies.filter(
    (fam) => (memberCountByFamilyId.get(fam.id) ?? 0) === minCount,
  )
  const raw = rng()
  const clamped = Number.isFinite(raw) ? Math.min(0.999999, Math.max(0, raw)) : 0
  const index = Math.floor(clamped * smallestFamilies.length)
  return smallestFamilies[index] ?? smallestFamilies[0] ?? null
}

/**
 * Builds an assignment plan for every active member who currently has no valid
 * active family assignment (`familyId === null` or pointing to a missing/archived family).
 *
 * - If the member belongs to the canonical Love Share 2019 roster and that family is active,
 *   restores their canonical family.
 * - Otherwise assigns them to a balanced random active family, updating live counts
 *   after each assignment so groups stay evenly sized.
 */
export function planBalancedRandomAssignments(params: {
  families: AssignableFamily[]
  members: AssignableMember[]
  rng?: () => number
}): PlannedFamilyAssignment[] {
  const activeFamilies = params.families.filter((f) => f.status === 'active')
  if (activeFamilies.length === 0) return []

  const activeFamilyById = new Map(activeFamilies.map((f) => [f.id, f]))
  const memberCountByFamilyId = new Map<string, number>()
  for (const fam of activeFamilies) {
    memberCountByFamilyId.set(fam.id, 0)
  }

  const unassignedActive: AssignableMember[] = []
  for (const member of params.members) {
    if (member.status !== 'active') continue
    if (member.familyId && activeFamilyById.has(member.familyId)) {
      memberCountByFamilyId.set(
        member.familyId,
        (memberCountByFamilyId.get(member.familyId) ?? 0) + 1,
      )
    } else {
      unassignedActive.push(member)
    }
  }

  const plan: PlannedFamilyAssignment[] = []
  const rng = params.rng ?? Math.random

  for (const member of unassignedActive) {
    const canonicalFamilyId = CANONICAL_FAMILY_BY_MEMBER_ID[member.id]
    const canonicalFamily = canonicalFamilyId ? activeFamilyById.get(canonicalFamilyId) : undefined

    if (canonicalFamily) {
      memberCountByFamilyId.set(
        canonicalFamily.id,
        (memberCountByFamilyId.get(canonicalFamily.id) ?? 0) + 1,
      )
      plan.push({
        memberId: member.id,
        memberName: member.fullName,
        previousFamilyId: member.familyId,
        familyId: canonicalFamily.id,
        familyName: canonicalFamily.name,
        reason: 'canonical',
      })
      continue
    }

    const picked = pickBalancedRandomFamily(activeFamilies, memberCountByFamilyId, rng)
    if (!picked) break

    memberCountByFamilyId.set(picked.id, (memberCountByFamilyId.get(picked.id) ?? 0) + 1)
    plan.push({
      memberId: member.id,
      memberName: member.fullName,
      previousFamilyId: member.familyId,
      familyId: picked.id,
      familyName: picked.name,
      reason: 'random-balanced',
    })
  }

  return plan
}

/**
 * Plans the one-time requested transfer of active Beki/Becky into Group 7 (Dave & Sisay)
 * and then assigns any remaining unassigned active members into balanced active families,
 * accounting for updated family counts after the transfer.
 */
export function planBekiTransferAndUnassigned(params: {
  families: AssignableFamily[]
  members: AssignableMember[]
  targetFamilyId?: string
  rng?: () => number
}): PlannedFamilyAssignment[] {
  const activeFamilies = params.families.filter((f) => f.status === 'active')
  if (activeFamilies.length === 0) return []

  const activeFamilyById = new Map(activeFamilies.map((f) => [f.id, f]))
  const targetFamily = activeFamilyById.get(params.targetFamilyId ?? BEKI_TARGET_FAMILY_ID) ?? null

  const transfers: PlannedFamilyAssignment[] = []
  const updatedMembers: AssignableMember[] = params.members.map((member) => {
    if (
      targetFamily &&
      member.status === 'active' &&
      isBekiTransferCandidate(member.fullName) &&
      member.familyId !== targetFamily.id
    ) {
      transfers.push({
        memberId: member.id,
        memberName: member.fullName,
        previousFamilyId: member.familyId,
        familyId: targetFamily.id,
        familyName: targetFamily.name,
        reason: 'requested-transfer',
      })
      return { ...member, familyId: targetFamily.id }
    }
    return member
  })

  const balanced = planBalancedRandomAssignments({
    families: activeFamilies,
    members: updatedMembers,
    rng: params.rng,
  })

  return [...transfers, ...balanced]
}

export const FENU_CANONICAL_MEMBER_ID = 'ls2019-mem-g2-10'
export const FENU_CANONICAL_NAME = 'Fenu (Batch 17)'
export const FENU_CANONICAL_PHONE = '0941792058'

/**
 * Matches member records named Fenu (e.g. "Fenu", "Fenu (Batch 17)").
 */
export function isFenuMemberName(fullName: string | null | undefined): boolean {
  if (!fullName || typeof fullName !== 'string') return false
  return /^\s*fenu\b/i.test(fullName)
}

/**
 * Deterministically picks the active family with the fewest active members.
 * Breaks ties by family ID order so canonical groups stay evenly balanced.
 */
export function pickLeastPopulatedActiveFamily(
  families: AssignableFamily[],
  memberCountByFamilyId: ReadonlyMap<string, number>,
): AssignableFamily | null {
  const activeFamilies = families.filter((f) => f.status === 'active')
  if (activeFamilies.length === 0) return null

  return (
    activeFamilies
      .slice()
      .sort((a, b) => {
        const diff = (memberCountByFamilyId.get(a.id) ?? 0) - (memberCountByFamilyId.get(b.id) ?? 0)
        if (diff !== 0) return diff
        return a.id.localeCompare(b.id)
      })[0] ?? null
  )
}

export type FenuLeastFamilyPlan = {
  action: 'create' | 'assign-existing' | 'phone-only' | 'noop'
  targetMemberId: string
  memberName: string
  previousFamilyId: string | null
  targetFamilyId: string | null
  targetFamilyName: string | null
  setFenuPhone: string | null
  clearDuplicatePhoneMemberIds: string[]
  affectedFamilyIds: string[]
}

/**
 * Plans live Firestore placement for Fenu (Batch 17, 0941792058):
 * - Reuses an existing active Fenu member record if present (never creating a duplicate).
 * - If Fenu does not exist yet or has no valid active family, assigns her to the active
 *   family that currently has the strictly fewest active members.
 * - Ensures Fenu has phone 0941792058 and clears 0941792058 from any other member
 *   (such as Temu (Batch 17)) so there are zero repeated phone numbers.
 */
export function planFenuLeastFamilyAssignment(params: {
  families: AssignableFamily[]
  members: AssignableMember[]
  memberPrivateById: Readonly<Record<string, string | null | undefined>>
}): FenuLeastFamilyPlan {
  const activeFamilies = params.families.filter((f) => f.status === 'active')
  const activeFamilyById = new Map(activeFamilies.map((f) => [f.id, f]))

  const memberCountByFamilyId = new Map<string, number>()
  for (const fam of activeFamilies) {
    memberCountByFamilyId.set(fam.id, 0)
  }
  for (const member of params.members) {
    if (member.status === 'active' && member.familyId && activeFamilyById.has(member.familyId)) {
      memberCountByFamilyId.set(
        member.familyId,
        (memberCountByFamilyId.get(member.familyId) ?? 0) + 1,
      )
    }
  }

  const existingFenu =
    params.members.find((m) => m.id === FENU_CANONICAL_MEMBER_ID) ??
    params.members.find((m) => m.status === 'active' && isFenuMemberName(m.fullName)) ??
    params.members.find((m) => isFenuMemberName(m.fullName)) ??
    null

  const targetMemberId = existingFenu?.id ?? FENU_CANONICAL_MEMBER_ID
  const memberName = existingFenu?.fullName ?? FENU_CANONICAL_NAME

  const clearDuplicatePhoneMemberIds: string[] = []
  const affectedFamilyIds = new Set<string>()

  for (const member of params.members) {
    if (member.id === targetMemberId) continue
    const rawPhone = params.memberPrivateById[member.id]
    if (extractNormalizedPhoneKeys(rawPhone).includes(FENU_CANONICAL_PHONE)) {
      clearDuplicatePhoneMemberIds.push(member.id)
      if (member.familyId) affectedFamilyIds.add(member.familyId)
    }
  }

  const existingFenuPhone = existingFenu ? params.memberPrivateById[existingFenu.id] : null
  const alreadyHasPhone = extractNormalizedPhoneKeys(existingFenuPhone).includes(FENU_CANONICAL_PHONE)
  const setFenuPhone = alreadyHasPhone ? null : FENU_CANONICAL_PHONE

  if (!existingFenu) {
    const smallest = pickLeastPopulatedActiveFamily(activeFamilies, memberCountByFamilyId)
    if (!smallest) {
      return {
        action: 'noop',
        targetMemberId,
        memberName,
        previousFamilyId: null,
        targetFamilyId: null,
        targetFamilyName: null,
        setFenuPhone: null,
        clearDuplicatePhoneMemberIds: [],
        affectedFamilyIds: [],
      }
    }
    affectedFamilyIds.add(smallest.id)
    return {
      action: 'create',
      targetMemberId,
      memberName,
      previousFamilyId: null,
      targetFamilyId: smallest.id,
      targetFamilyName: smallest.name,
      setFenuPhone: FENU_CANONICAL_PHONE,
      clearDuplicatePhoneMemberIds,
      affectedFamilyIds: Array.from(affectedFamilyIds),
    }
  }

  const hasValidActiveFamily =
    existingFenu.status === 'active' &&
    Boolean(existingFenu.familyId) &&
    activeFamilyById.has(existingFenu.familyId!)

  if (!hasValidActiveFamily) {
    const smallest = pickLeastPopulatedActiveFamily(activeFamilies, memberCountByFamilyId)
    if (smallest) {
      if (existingFenu.familyId) affectedFamilyIds.add(existingFenu.familyId)
      affectedFamilyIds.add(smallest.id)
      return {
        action: 'assign-existing',
        targetMemberId: existingFenu.id,
        memberName: existingFenu.fullName,
        previousFamilyId: existingFenu.familyId,
        targetFamilyId: smallest.id,
        targetFamilyName: smallest.name,
        setFenuPhone,
        clearDuplicatePhoneMemberIds,
        affectedFamilyIds: Array.from(affectedFamilyIds),
      }
    }
  }

  if (setFenuPhone || clearDuplicatePhoneMemberIds.length > 0) {
    if (existingFenu.familyId) affectedFamilyIds.add(existingFenu.familyId)
    return {
      action: 'phone-only',
      targetMemberId: existingFenu.id,
      memberName: existingFenu.fullName,
      previousFamilyId: existingFenu.familyId,
      targetFamilyId: existingFenu.familyId,
      targetFamilyName: existingFenu.familyId
        ? activeFamilyById.get(existingFenu.familyId)?.name ?? null
        : null,
      setFenuPhone,
      clearDuplicatePhoneMemberIds,
      affectedFamilyIds: Array.from(affectedFamilyIds),
    }
  }

  return {
    action: 'noop',
    targetMemberId: existingFenu.id,
    memberName: existingFenu.fullName,
    previousFamilyId: existingFenu.familyId,
    targetFamilyId: existingFenu.familyId,
    targetFamilyName: existingFenu.familyId
      ? activeFamilyById.get(existingFenu.familyId)?.name ?? null
      : null,
    setFenuPhone: null,
    clearDuplicatePhoneMemberIds: [],
    affectedFamilyIds: [],
  }
}

