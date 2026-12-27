import { describe, expect, it } from 'vitest'
import {
  buildClueSharePayload,
  buildMysteryPieces,
  canShareOwnClue,
  computePieceSharingSnapshot,
  isPieceReadableForViewer,
} from './clueSharing'
import type { MysteryClueAssignmentDoc } from './types'

function makeClue(overrides: Partial<MysteryClueAssignmentDoc> = {}): MysteryClueAssignmentDoc {
  return {
    id: 'clue_1',
    sessionId: 'sess_1',
    familyId: 'fam_1',
    clueId: 'c1',
    title: 'የተሰበረ ቁልፍ',
    evidenceType: 'artifact',
    stage: 1,
    whyItMatters: 'ሰዓቱን ያሳያል',
    content: 'በ10:25 አካባቢ በር ተከፍቶ ነበር።',
    assignedMemberId: 'm1',
    assignedMemberName: 'Abeni',
    assignedRole: 'lead-clue-holder',
    isFallbackClue: false,
    isSharedWithFamily: false,
    discussed: false,
    sharedNote: '',
    updatedAt: '2026-12-17T10:00:00.000Z',
    ...overrides,
  }
}

describe('clueSharing — connected family session sync & clue sharing', () => {
  it('builds deterministic ordered pieces across clues and unassigned peers', () => {
    const clues = [
      makeClue({ id: 'c1', assignedMemberId: 'm1', assignedMemberName: 'Abeni' }),
      makeClue({ id: 'c2', assignedMemberId: 'm2', assignedMemberName: 'Etsub' }),
      // Second clue for same member should not duplicate member tile
      makeClue({ id: 'c3', assignedMemberId: 'm1', assignedMemberName: 'Abeni' }),
    ]
    const peers = [
      { memberId: 'm1', fullName: 'Abeni' },
      { memberId: 'm2', fullName: 'Etsub' },
      { memberId: 'm3', fullName: 'Habte' },
    ]

    const pieces = buildMysteryPieces(clues, peers)
    expect(pieces.map((p) => [p.pieceNumber, p.memberId, Boolean(p.clue)])).toEqual([
      [1, 'm1', true],
      [2, 'm2', true],
      [3, 'm3', false],
    ])
  })

  it('automatically marks teammate pieces active across connected sessions when shared remotely', () => {
    const clues = [
      makeClue({
        id: 'c1',
        assignedMemberId: 'm1',
        assignedMemberName: 'Abeni',
        isSharedWithFamily: true,
        sharedNote: 'ቡና ላይ ተናግሬያለሁ',
      }),
      makeClue({
        id: 'c2',
        assignedMemberId: 'm2',
        assignedMemberName: 'Etsub',
        isSharedWithFamily: false,
      }),
      makeClue({
        id: 'c3',
        assignedMemberId: 'm3',
        assignedMemberName: 'Habte',
        isSharedWithFamily: false,
      }),
    ]
    const pieces = buildMysteryPieces(clues, [])

    // Viewer is Habte (m3); localStorage is completely empty ({}).
    // Abeni (m1) shared via Firestore -> automatically active & readable on Habte's device.
    // Etsub (m2) has NOT shared and is NOT rescued -> locked & cannot be falsely counted.
    const snap = computePieceSharingSnapshot({
      pieces,
      clues,
      assembledPieces: { m2: true }, // stale local tap must NOT count locked clue
      rescuedClueIds: {},
      viewerMemberId: 'm3',
    })

    expect(snap.totalPieces).toBe(3)
    expect(snap.sharedCount).toBe(1)
    expect(snap.assembledCount).toBe(1)
    expect(snap.activeByMemberId['m1']).toBe(true)
    expect(snap.activeByMemberId['m2']).toBe(false)
    expect(snap.readableByMemberId['m1']).toBe(true)
    expect(snap.readableByMemberId['m2']).toBe(false)
    expect(snap.readableByMemberId['m3']).toBe(true)
    expect(snap.unsharedOwnClues.map((c) => c.id)).toEqual(['c3'])
    expect(snap.teammateSharedPieces.map((p) => p.memberId)).toEqual(['m1'])
  })

  it('unlocks absent teammate clue only when rescued in drawer', () => {
    const clue = makeClue({ id: 'c2', assignedMemberId: 'm2', isSharedWithFamily: false })
    const piece = { pieceNumber: 1, memberId: 'm2', name: 'Etsub', clue }

    expect(isPieceReadableForViewer(piece, 'm1', {})).toBe(false)
    expect(isPieceReadableForViewer(piece, 'm1', { c2: true })).toBe(true)
  })

  it('enforces single-flight & tabletop-only clue share guards and trims note to 400 chars', () => {
    const ownClue = makeClue({ id: 'c1', assignedMemberId: 'm1', isSharedWithFamily: false })
    const teammateClue = makeClue({ id: 'c2', assignedMemberId: 'm2', isSharedWithFamily: false })

    // Locked before physical table opens
    expect(
      canShareOwnClue({
        clue: ownClue,
        viewerMemberId: 'm1',
        isTableUnlocked: false,
        pendingClueIds: {},
      }),
    ).toBe(false)

    // Allowed at table for own unshared clue
    expect(
      canShareOwnClue({
        clue: ownClue,
        viewerMemberId: 'm1',
        isTableUnlocked: true,
        pendingClueIds: {},
      }),
    ).toBe(true)

    // Blocked while share request is already in flight
    expect(
      canShareOwnClue({
        clue: ownClue,
        viewerMemberId: 'm1',
        isTableUnlocked: true,
        pendingClueIds: { c1: true },
      }),
    ).toBe(false)

    // Blocked if already shared or belongs to another member
    expect(
      canShareOwnClue({
        clue: { ...ownClue, isSharedWithFamily: true },
        viewerMemberId: 'm1',
        isTableUnlocked: true,
        pendingClueIds: {},
      }),
    ).toBe(false)
    expect(
      canShareOwnClue({
        clue: teammateClue,
        viewerMemberId: 'm1',
        isTableUnlocked: true,
        pendingClueIds: {},
      }),
    ).toBe(false)

    const longNote = '  ' + 'ሀ'.repeat(450) + '  '
    const payload = buildClueSharePayload({ clueId: 'c1', note: longNote })
    expect(payload.clueId).toBe('c1')
    expect(payload.discussed).toBe(true)
    expect(payload.sharedNote.length).toBe(400)
  })
})
