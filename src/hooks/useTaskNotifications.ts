import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { PortalActivitySummary } from '../data/memberCodeModel'
import { formatAddisDate, todayAddisIsoDate } from '../data/dateUtils'
import { findNewTaskNotifications } from '../data/taskFeed'

const SEEN_KEY_PREFIX = 'ls_seen_activities_v1_'

export type TaskNotificationPermission = NotificationPermission | 'unsupported'

function getNotificationPermission(): TaskNotificationPermission {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported'
  }
  return Notification.permission
}

function readSeenIds(memberKey: string): Set<string> | null {
  try {
    const raw = localStorage.getItem(`${SEEN_KEY_PREFIX}${memberKey}`)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return null
    return new Set(parsed.filter((item): item is string => typeof item === 'string'))
  } catch {
    return null
  }
}

function writeSeenIds(memberKey: string, ids: ReadonlySet<string>) {
  try {
    localStorage.setItem(`${SEEN_KEY_PREFIX}${memberKey}`, JSON.stringify(Array.from(ids).slice(-200)))
  } catch {
    // Ignore storage access restrictions
  }
}

async function triggerPhoneNotification(task: PortalActivitySummary): Promise<void> {
  if (typeof window === 'undefined' || !('Notification' in window)) return
  if (Notification.permission !== 'granted') return

  const dateLine = `${formatAddisDate(task.date)}${task.time ? ` · ${task.time}` : ''}`
  const snippet = task.description ? ` — ${task.description.slice(0, 120)}` : ''
  const title = `New task: ${task.name}`
  const options: NotificationOptions = {
    body: `${dateLine}${snippet}`,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: `ls-task-${task.activityId}`,
  }

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration()
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, options)
        return
      }
    }
    new Notification(title, options)
  } catch {
    // Fallback silently if the browser blocks background notifications
  }
}

export function useTaskNotifications(
  memberKey: string,
  activities: PortalActivitySummary[],
) {
  const [permission, setPermission] = useState<TaskNotificationPermission>(() =>
    getNotificationPermission(),
  )
  const [state, setState] = useState<{
    key: string
    seenIds: Set<string> | null
    dismissedBannerIds: Set<string>
  }>(() => ({
    key: memberKey,
    seenIds: readSeenIds(memberKey),
    dismissedBannerIds: new Set(),
  }))
  const notifiedIdsRef = useRef<Set<string>>(new Set())

  const seenIds = state.key === memberKey ? state.seenIds : readSeenIds(memberKey)
  const dismissedBannerIds = useMemo(
    () => (state.key === memberKey ? state.dismissedBannerIds : new Set<string>()),
    [state.key, state.dismissedBannerIds, memberKey],
  )

  const todayIso = todayAddisIsoDate()

  const newTasks = useMemo(
    () => findNewTaskNotifications({ activities, seenIds, todayIso }),
    [activities, seenIds, todayIso],
  )

  const unseenIds = useMemo(
    () => new Set(newTasks.map((t) => t.activityId)),
    [newTasks],
  )

  const activeBannerTask = useMemo(
    () => newTasks.find((t) => !dismissedBannerIds.has(t.activityId)) ?? null,
    [newTasks, dismissedBannerIds],
  )

  // Fire native phone/browser notification whenever a new unseen task arrives
  useEffect(() => {
    if (permission !== 'granted') return
    for (const task of newTasks) {
      const sessionKey = `${memberKey}:${task.activityId}`
      if (notifiedIdsRef.current.has(sessionKey)) continue
      notifiedIdsRef.current.add(sessionKey)
      void triggerPhoneNotification(task)
    }
  }, [memberKey, newTasks, permission])

  const markSeen = useCallback(
    (activityId: string) => {
      setState((prev) => {
        const baseSeen = prev.key === memberKey ? prev.seenIds : readSeenIds(memberKey)
        const baseDismissed =
          prev.key === memberKey ? prev.dismissedBannerIds : new Set<string>()
        const nextSeen = new Set(baseSeen ?? [])
        if (baseSeen === null) {
          for (const act of activities) {
            if (!unseenIds.has(act.activityId)) {
              nextSeen.add(act.activityId)
            }
          }
        }
        nextSeen.add(activityId)
        writeSeenIds(memberKey, nextSeen)

        const nextDismissed = new Set(baseDismissed)
        nextDismissed.add(activityId)
        return {
          key: memberKey,
          seenIds: nextSeen,
          dismissedBannerIds: nextDismissed,
        }
      })
    },
    [activities, memberKey, unseenIds],
  )

  const dismissBanner = useCallback(() => {
    if (!activeBannerTask) return
    markSeen(activeBannerTask.activityId)
  }, [activeBannerTask, markSeen])

  const requestPermission = useCallback(async (): Promise<TaskNotificationPermission> => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setPermission('unsupported')
      return 'unsupported'
    }
    try {
      const result = await Notification.requestPermission()
      setPermission(result)
      return result
    } catch {
      return getNotificationPermission()
    }
  }, [])

  return {
    permission,
    requestPermission,
    unseenIds,
    unseenCount: newTasks.length,
    activeBannerTask,
    markSeen,
    dismissBanner,
  }
}
