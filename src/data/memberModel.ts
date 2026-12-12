export type MemberStatus = 'active' | 'inactive'
export type MemberFilter = 'all' | MemberStatus | 'unassigned'

export type Member = {
  id: string
  fullName: string
  phoneNumber?: string
  status: MemberStatus
  familyId: string | null
}

export type NewMemberDraft = {
  fullName: string
  phoneNumber: string
}

export type MemberEditDraft = NewMemberDraft & {
  status: MemberStatus
}

const givenNames = [
  'Abebe',
  'Abel',
  'Bethlehem',
  'Daniel',
  'Dawit',
  'Eden',
  'Elias',
  'Hana',
  'Lensa',
  'Meron',
  'Mikael',
  'Nuru',
  'Rahel',
  'Selam',
  'Yonas',
]

const surnames = [
  'Alemu',
  'Bekele',
  'Girma',
  'Kebede',
  'Mekonnen',
  'Tadesse',
  'Tesfaye',
  'Worku',
]

export function createMemberId(): string {
  return `member-${globalThis.crypto.randomUUID()}`
}

export const demoMembers: Member[] = givenNames.flatMap((givenName, givenIndex) =>
  surnames.map((surname, surnameIndex) => {
    const seedNumber = givenIndex * surnames.length + surnameIndex + 1
    return {
      id: createMemberId(),
      fullName: `${givenName} ${surname}`,
      status: seedNumber % 10 === 0 ? 'inactive' : 'active',
      familyId: null,
    }
  }),
)

export function validateMemberName(fullName: string): string | null {
  return fullName.trim() ? null : 'Enter a member name.'
}

export function getPhoneNumberWarning(phoneNumber: string): string | null {
  const value = phoneNumber.trim()
  if (!value) return null
  if (!/\d/.test(value) || !/^[\d+\s().-]+$/.test(value)) {
    return 'Review the phone number format. It will be saved as entered.'
  }
  return null
}

export function createMember(draft: NewMemberDraft, id = createMemberId()): Member {
  const phoneNumber = draft.phoneNumber.trim()
  return {
    id,
    fullName: draft.fullName.trim(),
    ...(phoneNumber ? { phoneNumber } : {}),
    status: 'active',
    familyId: null,
  }
}

export function updateMember(member: Member, draft: MemberEditDraft): Member {
  const phoneNumber = draft.phoneNumber.trim()
  return {
    ...member,
    fullName: draft.fullName.trim(),
    ...(phoneNumber ? { phoneNumber } : { phoneNumber: undefined }),
    status: draft.status,
    familyId: draft.status === 'inactive' ? null : member.familyId,
  }
}

export function filterMembers(
  members: readonly Member[],
  search: string,
  filter: MemberFilter,
): Member[] {
  const query = search.trim().toLowerCase()

  return members.filter((member) => {
    const matchesSearch = !query || member.fullName.toLowerCase().includes(query)
    const matchesFilter =
      filter === 'all' ||
      member.status === filter ||
      (filter === 'unassigned' && member.status === 'active' && member.familyId === null)
    return matchesSearch && matchesFilter
  })
}

export function getMemberCounts(members: readonly Member[]) {
  return members.reduce(
    (counts, member) => {
      if (member.status === 'active') {
        counts.active += 1
        if (member.familyId === null) counts.unassignedActive += 1
      } else {
        counts.inactive += 1
      }
      return counts
    },
    { active: 0, inactive: 0, unassignedActive: 0 },
  )
}

function normalizePhoneForDuplicate(phoneNumber: string | undefined): string {
  return (phoneNumber ?? '').trim().replace(/[\s()-]/g, '')
}

export function findPotentialDuplicates(
  members: readonly Member[],
  draft: NewMemberDraft,
  excludingMemberId?: string,
): Member[] {
  const normalizedName = draft.fullName.trim().toLowerCase()
  const normalizedPhone = normalizePhoneForDuplicate(draft.phoneNumber)

  if (!normalizedName && !normalizedPhone) return []

  return members.filter((member) => {
    if (member.id === excludingMemberId) return false
    const sameName =
      normalizedName.length > 0 && member.fullName.trim().toLowerCase() === normalizedName
    const existingPhone = normalizePhoneForDuplicate(member.phoneNumber)
    const samePhone = normalizedPhone.length > 0 && existingPhone === normalizedPhone
    return sameName || samePhone
  })
}
