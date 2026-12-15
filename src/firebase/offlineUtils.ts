export function isOfflineOrUnavailableError(error: unknown): boolean {
  if (!(error instanceof Error)) return false
  const code = 'code' in error ? String((error as { code?: unknown }).code ?? '').toLowerCase() : ''
  const msg = error.message.toLowerCase()
  return (
    code === 'unavailable' ||
    code === 'failed-precondition' && msg.includes('offline') ||
    msg.includes('the client is offline') ||
    msg.includes('client is offline') ||
    msg.includes('could not reach cloud firestore backend')
  )
}

export function isNavigatorOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false
}

export async function commitBatchResilient(
  commitFn: () => Promise<void>,
  options: {
    isOfflineHint: boolean
    timeoutMs?: number
    onBackgroundError?: (error: unknown) => void
  },
): Promise<{ queuedOffline: boolean }> {
  const { isOfflineHint, timeoutMs = 3500, onBackgroundError } = options

  if (!isOfflineHint) {
    await commitFn()
    return { queuedOffline: false }
  }

  let settled = false
  let timerId: ReturnType<typeof setTimeout> | undefined

  const commitPromise = commitFn().then(
    () => {
      settled = true
      return { queuedOffline: false as const }
    },
    (err) => {
      if (settled) {
        onBackgroundError?.(err)
        return { queuedOffline: true as const }
      }
      settled = true
      throw err
    },
  )

  const timeoutPromise = new Promise<{ queuedOffline: true }>((resolve) => {
    timerId = setTimeout(() => {
      settled = true
      resolve({ queuedOffline: true })
    }, timeoutMs)
  })

  try {
    return await Promise.race([commitPromise, timeoutPromise])
  } finally {
    if (timerId !== undefined) clearTimeout(timerId)
  }
}
