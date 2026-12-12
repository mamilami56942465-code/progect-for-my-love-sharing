const STORAGE_KEY = 'amuecsf-love-sharing-interest-v1'

type StoredInterestState = {
  version: 1
  activityIds: string[]
}

export type InterestLoadResult = {
  activityIds: string[]
  notice?: string
}

export type InterestSaveResult = {
  saved: boolean
  notice?: string
}

function isStoredInterestState(value: unknown): value is StoredInterestState {
  if (typeof value !== 'object' || value === null) return false

  const state = value as Record<string, unknown>
  return state.version === 1 && Array.isArray(state.activityIds)
}

export function loadInterestedActivityIds(
  validActivityIds: readonly string[],
): InterestLoadResult {
  let storedValue: string | null

  try {
    storedValue = window.localStorage.getItem(STORAGE_KEY)
  } catch {
    return {
      activityIds: [],
      notice: 'Saved interest choices could not be read. You can still use this page for now.',
    }
  }

  if (storedValue === null) return { activityIds: [] }

  let parsed: unknown
  try {
    parsed = JSON.parse(storedValue)
  } catch {
    return clearInvalidInterestState(
      'Saved interest choices were invalid and have been ignored.',
    )
  }

  if (!isStoredInterestState(parsed)) {
    return clearInvalidInterestState(
      'Saved interest choices were invalid and have been ignored.',
    )
  }

  const validIds = new Set(validActivityIds)
  const validActivityReferences = parsed.activityIds.filter(
    (activityId): activityId is string =>
      typeof activityId === 'string' && validIds.has(activityId),
  )
  const activityIds = [...new Set(validActivityReferences)]
  const hadInvalidIds = validActivityReferences.length !== parsed.activityIds.length

  if (hadInvalidIds) {
    const saved = saveInterestedActivityIds(activityIds)
    return {
      activityIds,
      notice: saved.saved
        ? 'Some saved choices referred to unavailable demo activities and were removed.'
        : saved.notice,
    }
  }

  return { activityIds }
}

function clearInvalidInterestState(notice: string): InterestLoadResult {
  try {
    window.localStorage.removeItem(STORAGE_KEY)
    return { activityIds: [], notice: `${notice} The invalid saved data was cleared.` }
  } catch {
    return {
      activityIds: [],
      notice: `${notice} This browser could not clear the saved data.`,
    }
  }
}

export function saveInterestedActivityIds(
  activityIds: readonly string[],
): InterestSaveResult {
  try {
    const state: StoredInterestState = {
      version: 1,
      activityIds: [...new Set(activityIds)],
    }
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
    return { saved: true }
  } catch {
    return {
      saved: false,
      notice: 'This browser could not save your choice. It will remain only until you leave or refresh this page.',
    }
  }
}
