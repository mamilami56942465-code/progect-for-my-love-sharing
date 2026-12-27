import { memo, useMemo, useState } from 'react'
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Compass,
  Eye,
  Lightbulb,
  Puzzle,
  Send,
  Sparkles,
  Users,
  X,
} from 'lucide-react'
import type { AiNudgeResponse } from '../aiMysteryClient'
import {
  computePieceSharingSnapshot,
  type MysteryPieceEntry,
  type PieceSharingSnapshot,
} from '../clueSharing'
import { NATURAL_ROLE_LABELS } from '../gameFlow'
import { SUSPECT_STATUS_META, type SuspectTokenStatus } from '../gamePsychology'
import type { EvidenceReadiness } from '../questGuide'
import type {
  MysteryClueAssignmentDoc,
  MysterySessionDoc,
  SupportRoleId,
} from '../types'
import { TableTimer } from './TableTimer'

export type { MysteryPieceEntry }

const SUPPORT_ROLE_META: Record<SupportRoleId, { label: string }> = {
  'lead-clue-holder': { label: NATURAL_ROLE_LABELS['lead-clue-holder'] },
  'evidence-investigator': { label: NATURAL_ROLE_LABELS['evidence-investigator'] },
  'timeline-investigator': { label: NATURAL_ROLE_LABELS['timeline-investigator'] },
  'scripture-researcher': { label: NATURAL_ROLE_LABELS['scripture-researcher'] },
  'pattern-analyst': { label: NATURAL_ROLE_LABELS['pattern-analyst'] },
  'alternative-theory-reviewer': { label: NATURAL_ROLE_LABELS['alternative-theory-reviewer'] },
  'final-reasoning-presenter': { label: NATURAL_ROLE_LABELS['final-reasoning-presenter'] },
}

export type MysteryTableBoardProps = {
  session: MysterySessionDoc
  myClues: MysteryClueAssignmentDoc[]
  mysteryPieces: MysteryPieceEntry[]
  viewerMemberId: string | null
  assembledPieces: Record<string, boolean>
  suspectMarks: Record<string, SuspectTokenStatus>
  rescuedClueIds: Record<string, boolean>
  sharingSnapshot?: PieceSharingSnapshot
  pendingShareClueIds?: Record<string, boolean>
  canShareWithFamily?: boolean
  readiness: EvidenceReadiness
  isRevealed: boolean
  unlockedHints: number
  busyAction: string | null
  aiNudge: AiNudgeResponse | null
  aiNudgeLoading: boolean
  aiNudgeError: string | null
  showStandardHints: boolean
  setShowStandardHints: (fn: (v: boolean) => boolean) => void
  onTogglePiece: (memberId: string) => void
  onShareOwnClue?: (clueId: string, sharedNote?: string) => Promise<void>
  onToggleSuspect: (leadId: string) => void
  onToggleRescuedClue: (clueId: string) => void
  onRequestAiNudge: () => void
  onUnlockHint?: (nextLevel: 1 | 2 | 3) => Promise<void>
  onRevealHint: (lvl: 1 | 2 | 3) => void
  onRevealTruthTogether: () => void
  onGoToTruth: () => void
  onPlayPing: () => void
}

export const MysteryTableBoard = memo(function MysteryTableBoard({
  session,
  myClues,
  mysteryPieces,
  viewerMemberId,
  assembledPieces,
  suspectMarks,
  rescuedClueIds,
  sharingSnapshot,
  pendingShareClueIds = {},
  canShareWithFamily = false,
  readiness,
  isRevealed,
  unlockedHints,
  busyAction,
  aiNudge,
  aiNudgeLoading,
  aiNudgeError,
  showStandardHints,
  setShowStandardHints,
  onTogglePiece,
  onShareOwnClue,
  onToggleSuspect,
  onToggleRescuedClue,
  onRequestAiNudge,
  onUnlockHint,
  onRevealHint,
  onRevealTruthTogether,
  onGoToTruth,
  onPlayPing,
}: MysteryTableBoardProps) {
  const [showMyClueAtTable, setShowMyClueAtTable] = useState(false)
  const [showAbsentDrawer, setShowAbsentDrawer] = useState(false)
  const [confirmTruthSeal, setConfirmTruthSeal] = useState(false)
  const [focusedMemberId, setFocusedMemberId] = useState<string | null>(null)
  const [shareNoteDraft, setShareNoteDraft] = useState('')

  const suspects = session.briefingSnapshot.investigationLeads ?? []
  const absentClues = useMemo(
    () => mysteryPieces.filter((p) => p.clue && !p.clue.isSharedWithFamily),
    [mysteryPieces],
  )

  const resolvedSnapshot = useMemo(
    () =>
      sharingSnapshot ??
      computePieceSharingSnapshot({
        pieces: mysteryPieces,
        clues: myClues,
        assembledPieces,
        rescuedClueIds,
        viewerMemberId,
      }),
    [sharingSnapshot, mysteryPieces, myClues, assembledPieces, rescuedClueIds, viewerMemberId],
  )

  const {
    totalPieces,
    assembledCount,
    sharedCount,
    readableByMemberId,
    activeByMemberId,
    unsharedOwnClues,
  } = resolvedSnapshot

  const allAssembled = totalPieces > 0 && assembledCount >= totalPieces
  const focusedPiece = useMemo(
    () => mysteryPieces.find((p) => p.memberId === focusedMemberId) ?? null,
    [mysteryPieces, focusedMemberId],
  )
  const hasAnyUnsharedOwnClue = unsharedOwnClues.length > 0
  const isOwnClueSharing = myClues.some((c) => Boolean(pendingShareClueIds[c.id]))

  const handleShareAllOwnClues = async () => {
    if (!onShareOwnClue || unsharedOwnClues.length === 0) return
    const trimmedNote = shareNoteDraft.trim()
    for (let i = 0; i < unsharedOwnClues.length; i += 1) {
      await onShareOwnClue(unsharedOwnClues[i].id, i === 0 ? trimmedNote : '')
    }
    setShareNoteDraft('')
  }

  return (
    <div className="mq-view-stack" data-testid="mq-table-view">
      {/* Compact Table Header: Question + Isolated Timer + Pocket Clue & 1-Tap Family Share */}
      <section className="mq-table-compact-head">
        <div className="mq-table-q-block">
          <span className="mq-table-live-pill">☕ የቤተሰብ ጠረጴዛ</span>
          <h2>{session.briefingSnapshot.centralQuestion}</h2>
        </div>

        <div className="mq-table-tools-row">
          <TableTimer sessionId={session.id} />

          <div className="mq-table-tool-actions">
            {canShareWithFamily && myClues.length > 0 && (
              hasAnyUnsharedOwnClue ? (
                <button
                  type="button"
                  className="mq-mini-share-btn"
                  disabled={isOwnClueSharing}
                  onClick={() => void handleShareAllOwnClues()}
                  data-testid="mq-share-own-clue-btn"
                >
                  <Send size={13} aria-hidden="true" />
                  <span>
                    {isOwnClueSharing ? 'እየተጋራ ነው...' : 'ፍንጭህን ለጠረጴዛው አጋራ'}
                  </span>
                </button>
              ) : (
                <span className="mq-shared-done-pill" data-testid="mq-own-clue-shared-badge">
                  <CheckCircle2 size={13} aria-hidden="true" />
                  <span>ፍንጭህ ተጋርቷል</span>
                </span>
              )
            )}

            {myClues.length > 0 && (
              <button
                type="button"
                className="mq-mini-pill-btn"
                onClick={() => setShowMyClueAtTable((v) => !v)}
                data-testid="mq-pocket-clue-toggle"
              >
                <Eye size={14} />
                <span>{showMyClueAtTable ? 'ፍንጬን ደብቅ' : 'ፍንጬን እይ'}</span>
              </button>
            )}
          </div>
        </div>

        {showMyClueAtTable && myClues.length > 0 && (
          <div className="mq-pocket-clue-body mq-pocket-inline" data-testid="mq-pocket-clue-panel">
            {myClues.map((c) => (
              <div key={c.id} className="mq-pocket-item">
                <div className="mq-pocket-item-head">
                  <strong>{c.title}</strong>
                  {c.isSharedWithFamily && (
                    <span className="mq-shared-chip">✓ ለቤተሰብ ተጋርቷል</span>
                  )}
                </div>
                <p>{c.content}</p>
                {c.whyItMatters && (
                  <p className="mq-pocket-why">
                    <Compass size={13} /> <span>ለውይይቱ አጋዥ፦ {c.whyItMatters}</span>
                  </p>
                )}
              </div>
            ))}

            {canShareWithFamily && hasAnyUnsharedOwnClue && onShareOwnClue && (
              <div className="mq-pocket-share-row">
                <input
                  type="text"
                  className="mq-pocket-note-input"
                  maxLength={240}
                  value={shareNoteDraft}
                  onChange={(e) => setShareNoteDraft(e.target.value)}
                  placeholder="አጭር ማስታወሻ (አማራጭ)..."
                  data-testid="mq-share-note-input"
                />
                <button
                  type="button"
                  className="mq-game-btn mq-game-btn-gold mq-share-inline-btn"
                  disabled={isOwnClueSharing}
                  onClick={() => void handleShareAllOwnClues()}
                  data-testid="mq-pocket-share-submit-btn"
                >
                  <Send size={14} aria-hidden="true" />
                  <span>{isOwnClueSharing ? 'እየተጋራ...' : 'አጋራ'}</span>
                </button>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Cluedo-Style Tactile Suspect Deduction Board */}
      {suspects.length > 0 && (
        <section className="mq-suspect-board" data-testid="mq-suspect-board">
          <div className="mq-section-mini-head">
            <h3>🎯 ተጠርጣሪዎችን አጣሩ</h3>
            <span>ንካ: ገና → ተጠርጣሪ → ነፃ</span>
          </div>

          <div className="mq-suspect-grid">
            {suspects.map((lead, idx) => {
              const status = suspectMarks[lead.id] ?? 'unknown'
              const meta = SUSPECT_STATUS_META[status]
              return (
                <button
                  key={lead.id}
                  type="button"
                  className={`mq-suspect-chip is-${status}`}
                  onClick={() => onToggleSuspect(lead.id)}
                  data-testid={`mq-suspect-chip-${idx}`}
                >
                  <div className="mq-suspect-top">
                    <span className="mq-suspect-name">{lead.name}</span>
                    <span className="mq-suspect-stamp">
                      {meta.icon} {meta.label}
                    </span>
                  </div>
                  <p className="mq-suspect-summary">{lead.summary}</p>
                </button>
              )
            })}
          </div>
        </section>
      )}

      {/* Clue Pieces Flip Grid */}
      <section className="mq-board-card" data-testid="mq-pieces-board">
        <div className="mq-board-head">
          <div className="mq-board-head-text">
            <h3>
              <Puzzle size={17} aria-hidden="true" />
              <span>ፍንጮችን አገናኙ</span>
            </h3>
            <p>
              እያንዳንዱ ሰው ፍንጩን ሲያጋራ ወይም በድምፅ ሲናገር ካርዱን ይገለበጣል
              {sharedCount > 0 ? ` · ${sharedCount} በቀጥታ ተጋርቷል` : '።'}
            </p>
          </div>
          <span className={`mq-board-counter ${allAssembled ? 'is-complete' : ''}`}>
            {assembledCount}/{totalPieces}
          </span>
        </div>

        <div className="mq-progress-track" aria-hidden="true">
          <div
            className="mq-progress-fill"
            style={{
              width: `${totalPieces > 0 ? Math.round((assembledCount / totalPieces) * 100) : 0}%`,
            }}
          />
        </div>

        <div className="mq-piece-grid-compact">
          {mysteryPieces.map((piece) => {
            const readable = readableByMemberId[piece.memberId] ?? false
            const isShared = Boolean(piece.clue?.isSharedWithFamily)
            const isFlipped = activeByMemberId[piece.memberId] ?? false
            const isSelected = focusedMemberId === piece.memberId
            const firstName = piece.name.trim().split(/\s+/)[0] || piece.name
            const isOwnUnshared =
              canShareWithFamily &&
              Boolean(viewerMemberId) &&
              piece.memberId === viewerMemberId &&
              Boolean(piece.clue) &&
              !isShared

            return (
              <button
                key={piece.memberId}
                type="button"
                className={`mq-piece-tile-compact ${isFlipped ? 'is-flipped' : ''} ${
                  isSelected ? 'is-selected' : ''
                }`}
                onClick={() => {
                  if (!readable) {
                    onPlayPing()
                    setShowAbsentDrawer(true)
                    return
                  }
                  if (isShared) {
                    onPlayPing()
                    setFocusedMemberId((prev) => (prev === piece.memberId ? null : piece.memberId))
                    return
                  }
                  if (isOwnUnshared && piece.clue && onShareOwnClue && !assembledPieces[piece.memberId]) {
                    onTogglePiece(piece.memberId)
                    setFocusedMemberId(piece.memberId)
                    void onShareOwnClue(piece.clue.id, '')
                    return
                  }
                  onTogglePiece(piece.memberId)
                  setFocusedMemberId((prev) => (prev === piece.memberId ? null : piece.memberId))
                }}
                aria-pressed={isFlipped}
                data-testid={`mq-piece-tile-${piece.pieceNumber}`}
              >
                <span className="mq-piece-tile-inner">
                  <span className="mq-piece-face mq-piece-front">
                    <span className="mq-piece-num">#{piece.pieceNumber}</span>
                    <span className="mq-piece-name">{firstName}</span>
                    <span className="mq-piece-state">
                      {!readable
                        ? 'ከስር ክፈት'
                        : isOwnUnshared
                          ? 'ንካና አጋራ'
                          : 'ንካና አረጋግጥ'}
                    </span>
                  </span>
                  <span className="mq-piece-face mq-piece-back">
                    <span className="mq-piece-num">
                      <CheckCircle2 size={13} /> #{piece.pieceNumber}
                    </span>
                    <span className="mq-piece-name">{firstName}</span>
                    <span className="mq-piece-state">
                      {piece.clue?.title ??
                        (piece.clue === null
                          ? 'ተሳትፏል'
                          : SUPPORT_ROLE_META['lead-clue-holder'].label)}
                    </span>
                  </span>
                </span>
              </button>
            )
          })}
        </div>

        {/* Focused Shared / Readable Clue Card */}
        {focusedPiece && readableByMemberId[focusedPiece.memberId] && (
          <div className="mq-piece-focus" data-testid="mq-piece-focus">
            <div className="mq-piece-focus-head">
              <strong>
                #{focusedPiece.pieceNumber} · {focusedPiece.name}
              </strong>
              <div className="mq-piece-focus-meta">
                <span className="mq-piece-role">
                  {focusedPiece.clue?.isSharedWithFamily
                    ? '✓ በቀጥታ ተጋርቷል'
                    : SUPPORT_ROLE_META[focusedPiece.clue?.assignedRole ?? 'lead-clue-holder'].label}
                </span>
                <button
                  type="button"
                  className="mq-icon-close"
                  aria-label="ዝጋ"
                  onClick={() => setFocusedMemberId(null)}
                >
                  <X size={14} />
                </button>
              </div>
            </div>
            {focusedPiece.clue ? (
              <>
                <h4 className="mq-piece-focus-title">{focusedPiece.clue.title}</h4>
                <p className="mq-piece-focus-body">{focusedPiece.clue.content}</p>
                {focusedPiece.clue.sharedNote && (
                  <p className="mq-piece-focus-why">
                    💬 የአባሉ ማስታወሻ፦ {focusedPiece.clue.sharedNote}
                  </p>
                )}
              </>
            ) : (
              <p className="mq-piece-focus-hint">
                በጠረጴዛው ውይይት ላይ በንቃት እየተሳተፈ ነው።
              </p>
            )}
          </div>
        )}

        {/* Absent-Member Clue Rescue Drawer */}
        {absentClues.length > 0 && (
          <div className="mq-absent-rescue">
            <button
              type="button"
              className="mq-absent-toggle"
              onClick={() => setShowAbsentDrawer((v) => !v)}
              data-testid="mq-absent-rescue-toggle"
            >
              <Users size={15} />
              <span>ያልመጣ አባል አለ? የጎደለ ፍንጭ ክፈት ({absentClues.length})</span>
              {showAbsentDrawer ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
            </button>

            {showAbsentDrawer && (
              <div className="mq-absent-list" data-testid="mq-absent-rescue-drawer">
                <p className="mq-absent-note">
                  ዛሬ በአካል ካልመጡ አባላት ፍንጭ ውስጥ የሚያስፈልገውን እዚህ ክፈቱና ከላይ ቁራጩን ገልብጡ፦
                </p>
                <div className="mq-absent-chips">
                  {absentClues.map((piece) => {
                    const clue = piece.clue!
                    const isRescued = Boolean(rescuedClueIds[clue.id])
                    return (
                      <div key={clue.id} className="mq-absent-item">
                        <button
                          type="button"
                          className={`mq-absent-chip ${isRescued ? 'is-open' : ''}`}
                          onClick={() => {
                            onToggleRescuedClue(clue.id)
                            if (!isRescued && !assembledPieces[piece.memberId]) {
                              onTogglePiece(piece.memberId)
                            }
                          }}
                          data-testid={`mq-rescue-clue-${piece.pieceNumber}`}
                        >
                          <span>
                            #{piece.pieceNumber} · {piece.name} ({clue.title})
                          </span>
                          <span>{isRescued ? 'ተከፍቷል' : 'ፍንጩን እይ'}</span>
                        </button>
                        {isRescued && (
                          <div className="mq-absent-revealed">
                            <strong>{clue.title}</strong>
                            <p>{clue.content}</p>
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* AI Game Master + Optional 3 Lantern Hints */}
      <section className="mq-ai-gm-card" data-testid="mq-ai-gm-card">
        <div className="mq-ai-gm-head">
          <div>
            <span className="mq-ai-badge">
              <Sparkles size={13} aria-hidden="true" />
              <span>AI ረዳት አስተባባሪ</span>
            </span>
            <h3>ተቸገራችሁ? ትንሽ ፍንጭ ይውሰዱ</h3>
            <p>መልሱን ሳይናገር ውይይቱን የሚያቀጣጥል ጥያቄ ይጠቁማል።</p>
          </div>
          <button
            type="button"
            className="mq-game-btn mq-game-btn-gold"
            onClick={onRequestAiNudge}
            disabled={aiNudgeLoading}
            data-testid="mq-ai-nudge-btn"
          >
            <Sparkles size={16} aria-hidden="true" />
            <span>
              {aiNudgeLoading ? 'እያሰበ ነው...' : aiNudge ? 'ሌላ AI ፍንጭ' : 'AI ፍንጭ ጠይቅ'}
            </span>
          </button>
        </div>

        {aiNudgeError && (
          <p className="mq-ai-error" role="alert" data-testid="mq-ai-nudge-error">
            {aiNudgeError}
          </p>
        )}

        {aiNudge && (
          <div className="mq-ai-nudge-result" data-testid="mq-ai-nudge-result">
            <span className="mq-ai-vibe">{aiNudge.vibeTag}</span>
            <p className="mq-ai-question">«{aiNudge.nudgeQuestion}»</p>
            {aiNudge.focusTip && <p className="mq-ai-tip">💡 {aiNudge.focusTip}</p>}
          </div>
        )}

        <div className="mq-standard-hints-wrap">
          <button
            type="button"
            className="mq-text-toggle"
            onClick={() => setShowStandardHints((v) => !v)}
            data-testid="mq-standard-hints-toggle"
          >
            <span>መደበኛ ፍንጮች ({unlockedHints}/3)</span>
            {showStandardHints ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </button>

          {showStandardHints && (
            <div className="mq-lantern-list">
              {session.briefingSnapshot.hints.map((hint) => {
                const isOpen = unlockedHints >= hint.level
                const canOpenNow = hint.level === unlockedHints + 1 && Boolean(onUnlockHint)
                return (
                  <div key={hint.level} className={`mq-lantern ${isOpen ? 'is-lit' : ''}`}>
                    {isOpen ? (
                      <div className="mq-lantern-open">
                        <span className="mq-lantern-num">ፍንጭ {hint.level}</span>
                        <p>{hint.text}</p>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="mq-lantern-locked"
                        disabled={!canOpenNow || busyAction !== null}
                        onClick={() => onRevealHint(hint.level)}
                        data-testid={`mq-unlock-hint-${hint.level}`}
                      >
                        <Lightbulb size={15} />
                        <span>
                          {canOpenNow ? `ፍንጭ ${hint.level} ክፈት` : `ፍንጭ ${hint.level} (ዝግ)`}
                        </span>
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </section>

      {/* Golden Truth Seal Card — Zero Quiz Form! */}
      <section className="mq-truth-seal" data-testid="mq-truth-seal">
        <div
          className={`mq-readiness-line is-${readiness.level}`}
          data-testid="mq-table-readiness"
        >
          <span>{readiness.summaryLabel}</span>
        </div>

        <h3>ሁላችሁም መልሱ ላይ ተስማማችሁ?</h3>
        <p>
          መልሱን ፊት ለፊት በድምፅ ከተነጋገራችሁ በኋላ ትክክለኛውን ታሪክና የልብ ውይይት ካርዶች ክፈቱ።
        </p>

        {isRevealed ? (
          <button
            type="button"
            className="mq-game-btn mq-game-btn-gold"
            onClick={onGoToTruth}
            data-testid="mq-go-revelation-btn"
          >
            <Sparkles size={17} />
            <span>እውነቱን እይ</span>
            <ArrowRight size={17} />
          </button>
        ) : !confirmTruthSeal ? (
          <button
            type="button"
            className="mq-game-btn mq-game-btn-gold"
            disabled={busyAction !== null}
            onClick={() => {
              onPlayPing()
              setConfirmTruthSeal(true)
            }}
            data-testid="mq-reveal-truth-prompt-btn"
          >
            <Sparkles size={17} />
            <span>እውነቱን ግለጥ!</span>
          </button>
        ) : (
          <div className="mq-confirm-box" data-testid="mq-confirm-reveal-box">
            <p>ሁላችሁም መልሱን በድምፅ ተስማምታችኋል?</p>
            <div className="mq-confirm-actions">
              <button
                type="button"
                className="mq-game-btn mq-game-btn-gold"
                disabled={busyAction !== null}
                onClick={onRevealTruthTogether}
                data-testid="mq-confirm-reveal-btn"
              >
                <CheckCircle2 size={17} />
                <span>{busyAction === 'reveal-truth' ? 'እየተገለጠ...' : 'አዎ — እውነቱን ግለጡ!'}</span>
              </button>
              <button
                type="button"
                className="mq-game-btn mq-game-btn-outline"
                onClick={() => setConfirmTruthSeal(false)}
              >
                ቆይ ትንሽ
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  )
})
