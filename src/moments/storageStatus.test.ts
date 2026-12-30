import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  checkFirebaseStorageAvailability,
  clearStorageAvailabilityCache,
  translateStorageUploadError,
  validateExternalVideoUrl,
} from './storageStatus'

beforeEach(() => {
  clearStorageAvailabilityCache()
})

describe('checkFirebaseStorageAvailability', () => {
  it('reports unavailable on HTTP 404 and caches the result', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ status: 404 })
    const first = await checkFirebaseStorageAvailability({ fetchImpl: fetchMock as unknown as typeof fetch })
    const second = await checkFirebaseStorageAvailability({ fetchImpl: fetchMock as unknown as typeof fetch })

    expect(first).toEqual({ available: false, reason: 'not-enabled' })
    expect(second).toEqual({ available: false, reason: 'not-enabled' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('reports available on HTTP 200 or 403 (bucket exists)', async () => {
    const fetch403 = vi.fn().mockResolvedValue({ status: 403 })
    expect(
      await checkFirebaseStorageAvailability({ fetchImpl: fetch403 as unknown as typeof fetch }),
    ).toEqual({ available: true })

    clearStorageAvailabilityCache()
    const fetch200 = vi.fn().mockResolvedValue({ status: 200 })
    expect(
      await checkFirebaseStorageAvailability({ fetchImpl: fetch200 as unknown as typeof fetch }),
    ).toEqual({ available: true })
  })

  it('fails open on transient network failures', async () => {
    const fetchErr = vi.fn().mockRejectedValue(new Error('Network down'))
    expect(
      await checkFirebaseStorageAvailability({ fetchImpl: fetchErr as unknown as typeof fetch }),
    ).toEqual({ available: true })
  })
})

describe('translateStorageUploadError', () => {
  it('translates storage/unknown with 404 serverResponse without leaking raw error payload text', () => {
    const err = Object.assign(
      new Error('Firebase Storage: An unknown error occurred, please check the error payload for server response. (storage/unknown)'),
      { code: 'storage/unknown', customData: { serverResponse: '{"error":{"code":404,"message":"Not Found."}}' } },
    )
    const msg = translateStorageUploadError(err, 'video')
    expect(msg).toMatch(/Firebase Cloud Storage is not enabled/i)
    expect(msg).toMatch(/https:\/\/ video link/i)
    expect(msg).not.toMatch(/error payload/i)
  })

  it('translates bare storage/unknown server-response errors cleanly', () => {
    const err = new Error('An unknown error occurred, please check the error payload for server response.')
    const msg = translateStorageUploadError(err, 'video')
    expect(msg).toMatch(/not enabled/i)
    expect(msg).not.toMatch(/error payload/i)
  })

  it('translates unauthorized, quota, and retry errors accurately', () => {
    expect(translateStorageUploadError({ code: 'storage/unauthorized' }, 'video')).toMatch(/Storage rules/i)
    expect(translateStorageUploadError({ code: 'storage/quota-exceeded' }, 'audio')).toMatch(/quota is full/i)
    expect(translateStorageUploadError({ code: 'storage/retry-limit-exceeded' }, 'video')).toMatch(/interrupted by the network/i)
  })

  it('returns null for non-storage errors', () => {
    expect(translateStorageUploadError({ code: 'permission-denied', message: 'Missing permissions' }, 'video')).toBeNull()
  })
})

describe('validateExternalVideoUrl', () => {
  it('accepts safe https video URLs', () => {
    expect(validateExternalVideoUrl(' https://cdn.example.com/reel.mp4 ')).toEqual({
      valid: true,
      url: 'https://cdn.example.com/reel.mp4',
    })
  })

  it('rejects non-https, malformed, credentialed, whitespace, and oversized URLs', () => {
    expect(validateExternalVideoUrl('')).toMatchObject({ valid: false })
    expect(validateExternalVideoUrl('http://cdn.example.com/reel.mp4')).toMatchObject({ valid: false })
    expect(validateExternalVideoUrl('javascript:alert(1)')).toMatchObject({ valid: false })
    expect(validateExternalVideoUrl('data:video/mp4;base64,AAAA')).toMatchObject({ valid: false })
    expect(validateExternalVideoUrl('https://user:pass@cdn.example.com/reel.mp4')).toMatchObject({ valid: false })
    expect(validateExternalVideoUrl('https://cdn.example.com/my video.mp4')).toMatchObject({ valid: false })
    expect(validateExternalVideoUrl(`https://cdn.example.com/${'a'.repeat(1200)}.mp4`)).toMatchObject({ valid: false })
  })
})
