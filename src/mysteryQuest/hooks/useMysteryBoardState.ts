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

export function useMysteryBoardState(
  sessionId: string | null | undefined,
  viewerMemberId: string | null,
) {
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => readSoundEnabled())
  const soundEnabledRef = useRef(soundEnabled)

  const [boardState, setBoardState] = useState<PersistedMysteryBoardState>(() =>
    loadPersistedBoardState(sessionId, viewerMemberId),
  )

  const activeKeyRef = useRef<string>(`${sessionId ?? ''}:${viewerMemberId ?? 'guest'}`)

  useEffect(() => {
    const nextKey = `${sessionId ?? ''}:${viewerMemberId ?? 'guest'}`
    if (activeKeyRef.current !== nextKey) {
      activeKeyRef.current = nextKey
      setBoardState(
        sessionId ? loadPersistedBoardState(sessionId, viewerMemberId) : createDefaultBoardState(),
      )
    }
  }, [sessionId, viewerMemberId])

  useEffect(() => {
    if (!sessionId) return
    savePersistedBoardState(sessionId, viewerMemberId, boardState)
  }, [boardState, sessionId, viewerMemberId])

  const toggleSound = useCallback(() => {
    setSoundEnabled((prev) => {
      const next = !prev
      soundEnabledRef.current = next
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

  const markPieceAssembled = useCallback((memberId: string) => {
    setBoardState((prev) => {
      if (prev.assembledPieces[memberId]) return prev
      return {
        ...prev,
        assembledPieces: { ...prev.assembledPieces, [memberId]: true },
      }
    })
  }, [])

  const togglePiece = useCallback((memberId: string) => {
    setBoardState((prev) => {
      const nextVal = !prev.assembledPieces[memberId]
      if (nextVal) playPieceLockSound(soundEnabledRef.current)
      else playCardFlipSound(soundEnabledRef.current)
      return {
        ...prev,
        assembledPieces: { ...prev.assembledPieces, [memberId]: nextVal },
      }
    })
  }, [])

  const toggleSuspect = useCallback((leadId: string) => {
    playHotspotPing(soundEnabledRef.current)
    setBoardState((prev) => ({
      ...prev,
      suspectMarks: {
        ...prev.suspectMarks,
        [leadId]: cycleSuspectStatus(prev.suspectMarks[leadId] ?? 'unknown'),
      },
    }))
  }, [])

  const toggleRescuedClue = useCallback((clueId: string) => {
    playCardFlipSound(soundEnabledRef.current)
    setBoardState((prev) => ({
      ...prev,
      rescuedClueIds: {
        ...prev.rescuedClueIds,
        [clueId]: !prev.rescuedClueIds[clueId],
      },
    }))
  }, [])

  const toggleHeartCard = useCallback((cardId: string) => {
    playCardFlipSound(soundEnabledRef.current)
    setBoardState((prev) => ({
      ...prev,
      flippedCards: {
        ...prev.flippedCards,
        [cardId]: !prev.flippedCards[cardId],
      },
    }))
  }, [])

  const toggleGuideMinimized = useCallback(() => {
    setBoardState((prev) => ({ ...prev, guideMinimized: !prev.guideMinimized }))
  }, [])

  const completeTutorial = useCallback(() => {
    setBoardState((prev) => (prev.completedTutorial ? prev : { ...prev, completedTutorial: true }))
  }, [])

  const restartTutorial = useCallback(() => {
    setBoardState((prev) => ({ ...prev, completedTutorial: false }))
  }, [])

  const suspectMarks: Record<string, SuspectTokenStatus> = boardState.suspectMarks

  return {
    soundEnabled,
    toggleSound,
    boardState,
    suspectMarks,
    markClueUnsealed,
    recordInspectedLead,
    markPieceAssembled,
    togglePiece,
    toggleSuspect,
    toggleRescuedClue,
    toggleHeartCard,
    toggleGuideMinimized,
    completeTutorial,
    restartTutorial,
  }
}
