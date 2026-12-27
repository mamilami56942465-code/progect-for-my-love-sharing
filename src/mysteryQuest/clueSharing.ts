import type { MysteryClueAssignmentDoc } from './types'

export type MysteryPieceEntry = {
  pieceNumber: number
  memberId: string
  name: string
  clue: MysteryClueAssignmentDoc | null
}

export type PieceSharingSnapshot = {
  totalPieces: number
  assembledCount: number
  sharedCount: number
  readableByMemberId: Record<string, boolean>
  activeByMemberId: Record<string, boolean>
  unsharedOwnClues: MysteryClueAssignmentDoc[]
  sharedOwnClues: MysteryClueAssignmentDoc[]
  teammateSharedPieces: MysteryPieceEntry[]
}

export function buildMysteryPieces(
  clues: readonly MysteryClueAssignmentDoc[],
  familyMembers: ReadonlyArray<{ memberId: string; fullName: string }>,
): MysteryPieceEntry[] {
  const byMember = new Map<string, MysteryPieceEntry>()
  let idx = 1

  for (const c of clues) {
    if (!c.assignedMemberId || byMember.has(c.assignedMemberId)) continue
    byMember.set(c.assignedMemberId, {
      pieceNumber: idx,
      memberId: c.assignedMemberId,
      name: c.assignedMemberName,
      clue: c,
    })
    idx += 1
  }

  for (const m of familyMembers) {
    if (!m.memberId || byMember.has(m.memberId)) continue
    byMember.set(m.memberId, {
      pieceNumber: idx,
      memberId: m.memberId,
      name: m.fullName,
      clue: null,
    })
    idx += 1
  }

  return Array.from(byMember.values())
}

export function isPieceReadableForViewer(
  piece: MysteryPieceEntry,
  viewerMemberId: string | null,
  rescuedClueIds: Readonly<Record<string, boolean>>,
): boolean {
  if (!piece.clue) return true
  if (viewerMemberId && piece.memberId === viewerMemberId) return true
  if (piece.clue.isSharedWithFamily) return true
  return Boolean(rescuedClueIds[piece.clue.id])
}

export function computePieceSharingSnapshot(params: {
  pieces: readonly MysteryPieceEntry[]
  clues: readonly MysteryClueAssignmentDoc[]
  assembledPieces: Readonly<Record<string, boolean>>
  rescuedClueIds: Readonly<Record<string, boolean>>
  viewerMemberId: string | null
}): PieceSharingSnapshot {
  const readableByMemberId: Record<string, boolean> = {}
  const activeByMemberId: Record<string, boolean> = {}
  const teammateSharedPieces: MysteryPieceEntry[] = []

  let assembledCount = 0
  let sharedCount = 0

  for (const piece of params.pieces) {
    const readable = isPieceReadableForViewer(
      piece,
      params.viewerMemberId,
      params.rescuedClueIds,
    )
    readableByMemberId[piece.memberId] = readable

    const sharedRemotely = Boolean(piece.clue?.isSharedWithFamily)
    if (sharedRemotely) {
      sharedCount += 1
      if (piece.memberId !== params.viewerMemberId) {
        teammateSharedPieces.push(piece)
      }
    }

    // A clue shared on the family board (either locally or from another connected client)
    // automatically counts as assembled/active across all connected sessions.
    const active = sharedRemotely || (readable && Boolean(params.assembledPieces[piece.memberId]))
    activeByMemberId[piece.memberId] = active
    if (active) {
      assembledCount += 1
    }
  }

  const unsharedOwnClues: MysteryClueAssignmentDoc[] = []
  const sharedOwnClues: MysteryClueAssignmentDoc[] = []

  if (params.viewerMemberId) {
    for (const clue of params.clues) {
      if (clue.assignedMemberId !== params.viewerMemberId) continue
      if (clue.isSharedWithFamily) {
        sharedOwnClues.push(clue)
      } else {
        unsharedOwnClues.push(clue)
      }
    }
  }

  return {
    totalPieces: params.pieces.length,
    assembledCount,
    sharedCount,
    readableByMemberId,
    activeByMemberId,
    unsharedOwnClues,
    sharedOwnClues,
    teammateSharedPieces,
  }
}

export function buildClueSharePayload(params: {
  clueId: string
  note?: string
  discussed?: boolean
}): { clueId: string; sharedNote: string; discussed: boolean } {
  return {
    clueId: params.clueId,
    sharedNote: (params.note ?? '').trim().slice(0, 400),
    discussed: params.discussed ?? true,
  }
}

export function canShareOwnClue(params: {
  clue: Pick<MysteryClueAssignmentDoc, 'id' | 'assignedMemberId' | 'isSharedWithFamily'> | null
  viewerMemberId: string | null
  isTableUnlocked: boolean
  pendingClueIds: Readonly<Record<string, boolean>>
}): boolean {
  if (!params.clue || !params.viewerMemberId || !params.isTableUnlocked) return false
  if (params.clue.assignedMemberId !== params.viewerMemberId) return false
  if (params.clue.isSharedWithFamily) return false
  return !params.pendingClueIds[params.clue.id]
}
