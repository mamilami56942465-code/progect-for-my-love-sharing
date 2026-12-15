import { describe, expect, it, vi } from 'vitest'
import { commitBatchResilient, isOfflineOrUnavailableError } from './offlineUtils'

describe('isOfflineOrUnavailableError', () => {
  it('detects Firestore offline getDoc errors and unavailable error codes', () => {
    expect(
      isOfflineOrUnavailableError(new Error('Failed to get document because the client is offline.')),
    ).toBe(true)

    const unavailableErr = Object.assign(new Error('The operation could not be completed'), {
      code: 'unavailable',
    })
    expect(isOfflineOrUnavailableError(unavailableErr)).toBe(true)

    expect(
      isOfflineOrUnavailableError(
        new Error('Could not reach Cloud Firestore backend. Connection failed 1 times.'),
      ),
    ).toBe(true)
  })

  it('does not misclassify permission or non-offline errors', () => {
    const permErr = Object.assign(new Error('Missing or insufficient permissions.'), {
      code: 'permission-denied',
    })
    expect(isOfflineOrUnavailableError(permErr)).toBe(false)
    expect(isOfflineOrUnavailableError(new Error('Document not found'))).toBe(false)
    expect(isOfflineOrUnavailableError('offline')).toBe(false)
    expect(isOfflineOrUnavailableError(null)).toBe(false)
  })
})

describe('commitBatchResilient', () => {
  it('awaits server commit directly when online and propagates errors', async () => {
    const ok = await commitBatchResilient(async () => undefined, { isOfflineHint: false })
    expect(ok).toEqual({ queuedOffline: false })

    await expect(
      commitBatchResilient(
        async () => {
          throw new Error('permission-denied')
        },
        { isOfflineHint: false },
      ),
    ).rejects.toThrow('permission-denied')
  })

  it('resolves queuedOffline=false if commit finishes before timeout when offline hint is set', async () => {
    const res = await commitBatchResilient(
      () => new Promise<void>((resolve) => setTimeout(resolve, 10)),
      { isOfflineHint: true, timeoutMs: 200 },
    )
    expect(res).toEqual({ queuedOffline: false })
  })

  it('returns queuedOffline=true without hanging when offline commit stays pending, and reports deferred errors', async () => {
    let rejectDeferred!: (err: Error) => void
    const pendingCommit = () =>
      new Promise<void>((_, reject) => {
        rejectDeferred = reject
      })
    const onBackgroundError = vi.fn()

    const res = await commitBatchResilient(pendingCommit, {
      isOfflineHint: true,
      timeoutMs: 25,
      onBackgroundError,
    })
    expect(res).toEqual({ queuedOffline: true })

    rejectDeferred(new Error('late-permission-error'))
    await new Promise((resolve) => setTimeout(resolve, 10))
    expect(onBackgroundError).toHaveBeenCalledTimes(1)
  })
})
