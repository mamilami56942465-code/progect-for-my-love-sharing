import { describe, expect, it } from 'vitest'
import { getLoveShare2019Summary, LOVE_SHARE_2019_GROUPS } from './loveShare2019Directory'

const SAFE_ID = /^[a-zA-Z0-9_-]+$/
const ETHIOPIAN_PHONE_PART = /^(?:0[79]\d{8}|\+251[79]\d{8})$/

describe('Love Share 2019 Family Directory dataset', () => {
  it('contains all 9 family groups, 18 parents-as-members, Clev, 97 total members, and 96 recorded phone numbers', () => {
    const summary = getLoveShare2019Summary()
    expect(summary.familyCount).toBe(9)
    expect(summary.parentCount).toBe(18)
    expect(summary.memberCount).toBe(97)
    expect(summary.phoneCount).toBe(96)
  })

  it('uses unique Firestore-safe document IDs and links every parent to their own member record', () => {
    const seenIds = new Set<string>()
    for (const group of LOVE_SHARE_2019_GROUPS) {
      expect(SAFE_ID.test(group.id)).toBe(true)
      expect(seenIds.has(group.id)).toBe(false)
      seenIds.add(group.id)

      const memberIdsInGroup = new Set(group.members.map((m) => m.id))

      for (const parent of group.parents) {
        expect(SAFE_ID.test(parent.id)).toBe(true)
        expect(parent.familyId).toBe(group.id)
        expect(memberIdsInGroup.has(parent.memberId)).toBe(true)
        expect(seenIds.has(parent.id)).toBe(false)
        seenIds.add(parent.id)
      }

      for (const member of group.members) {
        expect(SAFE_ID.test(member.id)).toBe(true)
        expect(member.familyId).toBe(group.id)
        expect(member.fullName.trim().length).toBeGreaterThan(0)
        expect(member.fullName.length).toBeLessThanOrEqual(160)
        expect(seenIds.has(member.id)).toBe(false)
        seenIds.add(member.id)
        if (member.phoneNumber !== null) {
          expect(member.phoneNumber.length).toBeLessThanOrEqual(40)
          const parts = member.phoneNumber.split('/').map((p) => p.trim())
          expect(parts.length).toBeGreaterThanOrEqual(1)
          for (const part of parts) {
            expect(part).toMatch(ETHIOPIAN_PHONE_PART)
          }
        }
      }
    }
  })

  it('keeps all Love Share 2019 IDs strictly distinct from synthetic seed prefixes', () => {
    for (const group of LOVE_SHARE_2019_GROUPS) {
      expect(group.id.startsWith('ls2019-')).toBe(true)
      expect(group.id.startsWith('syn-')).toBe(false)
      for (const parent of group.parents) {
        expect(parent.id.startsWith('ls2019-')).toBe(true)
        expect(parent.id.startsWith('syn-')).toBe(false)
      }
      for (const member of group.members) {
        expect(member.id.startsWith('ls2019-')).toBe(true)
        expect(member.id.startsWith('syn-')).toBe(false)
      }
    }
  })
})
