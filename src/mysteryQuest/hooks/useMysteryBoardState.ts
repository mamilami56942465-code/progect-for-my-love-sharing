import { useCallback, useEffect, useRef, useState } from 'react'
import {
  playCardFlipSound,
  playHotspotPing,
  playPieceLockSound,
  readSoundEnabled,
  saveSoundEnabled,
} from '../gameAudio'
import { cycleSuspectStatus, type SuspectTokenStatus } from '../gamePsychology'
import {
  createDefaultBoardState,
  loadPersistedBoardState,
  savePersistedBoardState,
  type PersistedMysteryBoardState,
} from '../questGuide'

const TIMER_DEFAULT_SECONDS = 5 * 60

export function formatTimerClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds))
  const m = Math.floor(safe / 60)
  const s = safe % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

export function useMysteryBoardState(
  sessionId: string | null | undefined,
  viewerMemberId: string | null,
) {
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => readSoundEnabled())
  const [boardState, setBoardState] = useState<PersistedMysteryBoardState>(() =>
    loadPersistedBoardState(sessionId, viewerMemberId),
  )
  const [timerSeconds, setTimerSeconds] = useState<number>(TIMER_DEFAULT_SECONDS)
  const [timerRunning, setTimerRunning] = useState<boolean>(false)

  const activeKeyRef = useRef<string>(`${sessionId ?? ''}:${viewerMemberId ?? 'guest'}`)

  useEffect(() => {
    const nextKey = `${sessionId ?? ''}:${viewerMemberId ?? 'guest'}`
    if (activeKeyRef.current !== nextKey) {
      activeKeyRef.current = nextKey
      setBoardState(sessionId ? loadPersistedBoardState(sessionId, viewerMemberId) : createDefaultBoardState())
      setTimerRunning(false)
      setTimerSeconds(TIMER_DEFAULT_SECONDS)
    }
  }, [sessionId, viewerMemberId])

  useEffect(() => {
    if (!sessionId) return
    savePersistedBoardState(sessionId, viewerMemberId, boardState)
  }, [boardState, sessionId, viewerMemberId])

  useEffect(() => {
    if (!timerRunning) return
    const id = window.setInterval(() => {
      setTimerSeconds((prev) => {
        if (prev <= 1) {
          setTimerRunning(false)
          return 0
        }
        return prev - 1
      })
    }, 1000)
    return () => window.clearInterval(id)
  }, [timerRunning])

  const toggleSound = useCallback(() => {
    setSoundEnabled((prev) => {
      const next = !prev
      saveSoundEnabled(next)
      if (next) playHotspotPing(true)
      return next
    })
  }, [])

  const markClueUnsealed = useCallback(() => {
    setBoardState((prev) => (prev.hasUnsealedClue ? prev : { ...prev, hasUnsealedClue: true }))
  }, [])

  const recordInspectedLead = useCallback((leadId: string) => {
    setBoardState((prev) => {
      if (prev.inspectedLeadIds.includes(leadId)) return prev
      return { ...prev, inspectedLeadIds: [...prev.inspectedLeadIds, leadId] }
    })
  }, [])

  const togglePiece = useCallback(
    (memberId: string) => {
      setBoardState((prev) => {
        const nextVal = !prev.assembledPieces[memberId]
        if (nextVal) playPieceLockSound(soundEnabled)
        else playCardFlipSound(soundEnabled)
        return {
          ...prev,
          assembledPieces: { ...prev.assembledPieces, [memberId]: nextVal },
        }
      })
    },
    [soundEnabled],
  )

  const toggleSuspect = useCallback(
    (leadId: string) => {
      playHotspotPing(soundEnabled)
      setBoardState((prev) => ({
        ...prev,
        suspectMarks: {
          ...prev.suspectMarks,
          [leadId]: cycleSuspectStatus(prev.suspectMarks[leadId] ?? 'unknown'),
        },
      }))
    },
    [soundEnabled],
  )

  const toggleRescuedClue = useCallback(
    (clueId: string) => {
      playCardFlipSound(soundEnabled)
      setBoardState((prev) => ({
        ...prev,
        rescuedClueIds: {
          ...prev.rescuedClueIds,
          [clueId]: !prev.rescuedClueIds[clueId],
        },
      }))
    },
    [soundEnabled],
  )

  const toggleHeartCard = useCallback(
    (cardId: string) => {
      playCardFlipSound(soundEnabled)
      setBoardState((prev) => ({
        ...prev,
        flippedCards: {
          ...prev.flippedCards,
          [cardId]: !prev.flippedCards[cardId],
        },
      }))
    },
    [soundEnabled],
  )

  const toggleGuideMinimized = useCallback(() => {
    setBoardState((prev) => ({ ...prev, guideMinimized: !prev.guideMinimized }))
  }, [])

  const completeTutorial = useCallback(() => {
    setBoardState((prev) => (prev.completedTutorial ? prev : { ...prev, completedTutorial: true }))
  }, [])

  const restartTutorial = useCallback(() => {
    setBoardState((prev) => ({ ...prev, completedTutorial: false }))
  }, [])

  const resetTimer = useCallback(() => {
    setTimerRunning(false)
    setTimerSeconds(TIMER_DEFAULT_SECONDS)
  }, [])

  const suspectMarks: Record<string, SuspectTokenStatus> = boardState.suspectMarks

  return {
    soundEnabled,
    toggleSound,
    boardState,
    suspectMarks,
    timerSeconds,
    timerRunning,
    setTimerRunning,
    resetTimer,
    markClueUnsealed,
    recordInspectedLead,
    togglePiece,
    toggleSuspect,
    toggleRescuedClue,
    toggleHeartCard,
    toggleGuideMinimized,
    completeTutorial,
    restartTutorial,
  }
}
