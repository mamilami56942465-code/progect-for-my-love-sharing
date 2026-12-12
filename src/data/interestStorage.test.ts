import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  loadInterestedActivityIds,
  saveInterestedActivityIds,
} from './interestStorage'

const storageKey = 'amuecsf-love-sharing-interest-v1'
const validActivityIds = ['demo-meal', 'demo-service']

beforeEach(() => {
  window.localStorage.clear()
  vi.restoreAllMocks()
})

describe('device-local interest storage', () => {
  it('returns an empty list when there are no saved choices', () => {
    expect(loadInterestedActivityIds(validActivityIds)).toEqual({ activityIds: [] })
  })

  it('saves unique activity IDs and loads only IDs available in the current demo data', () => {
    expect(saveInterestedActivityIds(['demo-meal', 'demo-meal']).saved).toBe(true)
    expect(loadInterestedActivityIds(validActivityIds)).toEqual({ activityIds: ['demo-meal'] })
  })

  it('clears malformed JSON and reports that the saved data was ignored', () => {
    window.localStorage.setItem(storageKey, '{not json')

    const result = loadInterestedActivityIds(validActivityIds)

    expect(result.activityIds).toEqual([])
    expect(result.notice).toMatch(/invalid and have been ignored/i)
    expect(window.localStorage.getItem(storageKey)).toBeNull()
  })

  it('ignores invalid and unavailable references without treating duplicates as invalid', () => {
    window.localStorage.setItem(storageKey, JSON.stringify({
      version: 1,
      activityIds: ['demo-meal', 'demo-meal', 'missing-activity', null],
    }))

    const result = loadInterestedActivityIds(validActivityIds)

    expect(result.activityIds).toEqual(['demo-meal'])
    expect(result.notice).toMatch(/unavailable demo activities/i)
    expect(JSON.parse(window.localStorage.getItem(storageKey) ?? '{}')).toEqual({
      version: 1,
      activityIds: ['demo-meal'],
    })
  })

  it('reports when local storage cannot be read or saved', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('Storage unavailable')
    })
    expect(loadInterestedActivityIds(validActivityIds)).toMatchObject({
      activityIds: [],
      notice: expect.stringMatching(/could not be read/i),
    })

    vi.restoreAllMocks()
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('Storage unavailable')
    })
    expect(saveInterestedActivityIds(['demo-meal'])).toMatchObject({
      saved: false,
      notice: expect.stringMatching(/could not save your choice/i),
    })
  })
})
