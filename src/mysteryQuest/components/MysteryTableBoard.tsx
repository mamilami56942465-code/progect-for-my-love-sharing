import { useState, type RefObject } from 'react'
import {
  ArrowRight,
  CheckCircle2,
  Compass,
  Eye,
  Lightbulb,
  Pause,
  Play,
  Puzzle,
  RotateCcw,
  Sparkles,
  Users,
} from 'lucide-react'
import type { AiNudgeResponse } from '../aiMysteryClient'
import { SUSPECT_STATUS_META, type SuspectTokenStatus } from '../gamePsychology'
import { formatTimerClock } from '../hooks/useMysteryBoardState'
import type { EvidenceReadiness, SpotlightStep } from '../questGuide'
import { SUPPORT_ROLE_META, type MysteryClueAssignmentDoc, type MysterySessionDoc } from '../types'
import { SpotlightBeacon } from './SpotlightBeacon'

export type MysteryPieceEntry = {
  pieceNumber: number
  memberId: string
  name: string
  clue: MysteryClueAssignmentDoc | null
}

export type MysteryTableBoardProps = {
  session: MysterySessionDoc
  myClues: MysteryClueAssignmentDoc[]
  mysteryPieces: MysteryPieceEntry[]
  viewerMemberId: string | null
  assembledPieces: Record<string, boolean>
  suspectMarks: Record<string, SuspectTokenStatus>
  rescuedClueIds: Record<string, boolean>
  readiness: EvidenceReadiness
  timerSeconds: number
  timerRunning: boolean
  isRevealed: boolean
  unlockedHints: number
  busyAction: string | null
  aiNudge: AiNudgeResponse | null
  aiNudgeLoading: boolean
  aiNudgeError: string | null
  showStandardHints: boolean
  setShowStandardHints: (next: boolean | ((prev: boolean) => boolean)) => void
  onToggleTimer: () => void
  onResetTimer: () => void
  onTogglePiece: (memberId: string) => void
  onToggleSuspect: (leadId: string) => void
  onToggleRescuedClue: (clueId: string) => void
  onRequestAiNudge: () => void
  onUnlockHint?: (level: 1 | 2 | 3) => Promise<void>
  onRevealHint: (level: 1 | 2 | 3) => void
  onRevealTruthTogether: () => void
  onGoToTruth: () => void
  onPlayPing: () => void
  spotlightStep?: SpotlightStep | null
  onDismissSpotlight?: () => void
  piecesSectionRef?: RefObject<HTMLElement | null>
  suspectsSectionRef?: RefObject<HTMLElement | null>
  hintsSectionRef?: RefObject<HTMLElement | null>
  truthSealRef?: RefObject<HTMLElement | null>
  firstPieceRef?: RefObject<HTMLButtonElement | null>
  firstSuspectRef?: RefObject<HTMLButtonElement | null>
  truthSealBtnRef?: RefObject<HTMLButtonElement | null>
}

export function MysteryTableBoard({
  session,
  myClues,
  mysteryPieces,
  viewerMemberId,
  assembledPieces,
  suspectMarks,
  rescuedClueIds,
  readiness,
  timerSeconds,
  timerRunning,
  isRevealed,
  unlockedHints,
  busyAction,
  aiNudge,
  aiNudgeLoading,
  aiNudgeError,
  showStandardHints,
  setShowStandardHints,
  onToggleTimer,
  onResetTimer,
  onTogglePiece,
  onToggleSuspect,
  onToggleRescuedClue,
  onRequestAiNudge,
  onUnlockHint,
  onRevealHint,
  onRevealTruthTogether,
  onGoToTruth,
  onPlayPing,
  spotlightStep = null,
  onDismissSpotlight,
  piecesSectionRef,
  suspectsSectionRef,
  hintsSectionRef,
  truthSealRef,
  firstPieceRef,
  firstSuspectRef,
  truthSealBtnRef,
}: MysteryTableBoardProps) {
  const [showMyClueAtTable, setShowMyClueAtTable] = useState(false)
  const [confirmTruthSeal, setConfirmTruthSeal] = useState(false)
  const [inspectedPieceMemberId, setInspectedPieceMemberId] = useState<string | null>(null)

  const suspects = session.briefingSnapshot.investigationLeads ?? []
  const assembledCount = readiness.assembledCount
  const totalPieces = readiness.totalPieces
  const allAssembled = totalPieces > 0 && assembledCount === totalPieces

  const inspectedPiece =
    mysteryPieces.find((p) => p.memberId === inspectedPieceMemberId) ?? null

  const canReadInspectedClue = Boolean(
    inspectedPiece?.clue &&
      (inspectedPiece.memberId === viewerMemberId ||
        inspectedPiece.clue.isSharedWithFamily ||
        rescuedClueIds[inspectedPiece.clue.id]),
  )

  const isInspectedRescued = Boolean(
    inspectedPiece?.clue && rescuedClueIds[inspectedPiece.clue.id],
  )

  const dismiss = onDismissSpotlight ?? (() => {})

  return (
    <div className="mq-view-stack" data-testid="mq-table-view">
      {/* Compact Question + Quick Controls Bar */}
      <section className="mq-table-compact-head">
        <div className="mq-table-q-block">
          <span className="mq-table-live-pill">☕ የቤተሰብ ጠረጴዛ</span>
          <h2>{session.briefingSnapshot.centralQuestion}</h2>
        </div>

        <div className="mq-table-tools-row">
          <div className="mq-mini-timer" data-testid="mq-timer-clock">
            <span>{formatTimerClock(timerSeconds)}</span>
            <button
              type="button"
              className="mq-mini-btn"
              onClick={onToggleTimer}
              aria-label={timerRunning ? 'አቁም' : 'ጀምር'}
              data-testid="mq-timer-toggle"
            >
              {timerRunning ? <Pause size={14} /> : <Play size={14} />}
            </button>
            <button
              type="button"
              className="mq-mini-btn"
              onClick={onResetTimer}
              aria-label="ዳግም አስጀምር"
            >
              <RotateCcw size={13} />
            </button>
          </div>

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

        {showMyClueAtTable && myClues.length > 0 && (
          <div className="mq-pocket-clue-body mq-pocket-inline">
            {myClues.map((c) => (
              <div key={c.id} className="mq-pocket-item">
                <strong>{c.title}</strong>
                <p>{c.content}</p>
                {c.whyItMatters && (
                  <p className="mq-pocket-why">
                    <Compass size={13} /> <span>ለውይይቱ አጋዥ፦ {c.whyItMatters}</span>
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Cluedo-Style Tactile Suspect / Lead Deduction Board */}
      {suspects.length > 0 && (
        <section
          className="mq-suspect-board"
          ref={suspectsSectionRef}
          data-testid="mq-suspect-board"
        >
          <div className="mq-section-mini-head">
            <h3>🎯 ተጠርጣሪዎችን አጣሩ</h3>
            <span>ንካ: ገና → ተጠርጣሪ → ነፃ</span>
          </div>

          <SpotlightBeacon
            step={spotlightStep}
            targetId="first-suspect"
            direction="down"
            onDismiss={dismiss}
          />

          <div className="mq-suspect-grid">
            {suspects.map((lead, idx) => {
              const status = suspectMarks[lead.id] ?? 'unknown'
              const meta = SUSPECT_STATUS_META[status]
              const isTourTarget =
                spotlightStep?.targetId === 'first-suspect' && idx === 0
              return (
                <button
                  key={lead.id}
                  ref={idx === 0 ? firstSuspectRef : undefined}
                  type="button"
                  className={`mq-suspect-chip is-${status} ${
                    isTourTarget ? 'mq-tour-target-active' : ''
                  }`}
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

      {/* Compact 3D Family Piece Flip Grid */}
      <section
        className="mq-board-card"
        ref={piecesSectionRef}
        data-testid="mq-assembly-board"
      >
        <div className="mq-board-head">
          <div className="mq-board-head-text">
            <h3>
              <Puzzle size={17} /> ፍንጮችን አገናኙ ({assembledCount}/{totalPieces})
            </h3>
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

        <SpotlightBeacon
          step={spotlightStep}
          targetId="first-piece"
          direction="down"
          onDismiss={dismiss}
        />

        <div className="mq-piece-grid mq-piece-grid-compact">
          {mysteryPieces.map((piece, idx) => {
            const isFlipped = Boolean(assembledPieces[piece.memberId])
            const firstName = piece.name.trim().split(/\s+/)[0] || piece.name
            const isSelected = inspectedPieceMemberId === piece.memberId
            const isTourTarget =
              spotlightStep?.targetId === 'first-piece' && idx === 0
            return (
              <button
                key={piece.memberId}
                ref={idx === 0 ? firstPieceRef : undefined}
                type="button"
                className={`mq-piece-tile mq-piece-tile-compact ${isFlipped ? 'is-flipped' : ''} ${
                  isSelected ? 'is-selected' : ''
                } ${isTourTarget ? 'mq-tour-target-active' : ''}`}
                onClick={() => {
                  onTogglePiece(piece.memberId)
                  setInspectedPieceMemberId(piece.memberId)
                }}
                aria-pressed={isFlipped}
                data-testid={`mq-piece-tile-${piece.pieceNumber}`}
              >
                <span className="mq-piece-tile-inner">
                  <span className="mq-piece-face mq-piece-front">
                    <span className="mq-piece-num">#{piece.pieceNumber}</span>
                    <span className="mq-piece-name">{firstName}</span>
                    <span className="mq-piece-state">🔒 ንካ</span>
                  </span>
                  <span className="mq-piece-face mq-piece-back">
                    <span className="mq-piece-num">
                      <CheckCircle2 size={13} /> #{piece.pieceNumber}
                    </span>
                    <span className="mq-piece-name">{firstName}</span>
                    <span className="mq-piece-state">
                      {piece.clue?.title ?? 'ተጋርቷል'}
                    </span>
                  </span>
                </span>
              </button>
            )
          })}
        </div>

        {/* Full Readable Piece Focus Card (Includes Absent-Member Rescue right in context!) */}
        {inspectedPiece && (
          <div className="mq-piece-focus" data-testid="mq-piece-focus-card">
            <div className="mq-piece-focus-head">
              <strong>
                #{inspectedPiece.pieceNumber} · {inspectedPiece.name}
              </strong>
              {inspectedPiece.clue && (
                <span className="mq-piece-role">
                  {SUPPORT_ROLE_META[inspectedPiece.clue.assignedRole].label}
                </span>
              )}
            </div>
            {inspectedPiece.clue ? (
              <>
                <p className="mq-piece-focus-title">{inspectedPiece.clue.title}</p>
                {canReadInspectedClue ? (
                  <>
                    <p className="mq-piece-focus-body">{inspectedPiece.clue.content}</p>
                    {inspectedPiece.clue.whyItMatters && (
                      <p className="mq-piece-focus-why">
                        🧭 {inspectedPiece.clue.whyItMatters}
                      </p>
                    )}
                    {isInspectedRescued && (
                      <button
                        type="button"
                        className="mq-focus-rescue-btn is-hide"
                        onClick={() => onToggleRescuedClue(inspectedPiece.clue!.id)}
                        data-testid="mq-focus-rescue-btn"
                      >
                        <Users size={14} />
                        <span>ፍንጩን መልሰህ ደብቅ</span>
                      </button>
                    )}
                  </>
                ) : (
                  <div className="mq-piece-focus-absent">
                    <p className="mq-piece-focus-hint">
                      ጓደኛህ በድምፅ እንዲያነብላችሁ ጠይቁት፤ ዛሬ ካልተገኘ/ች ግን እዚህ ክፈቱት፦
                    </p>
                    <button
                      type="button"
                      className="mq-focus-rescue-btn"
                      onClick={() => onToggleRescuedClue(inspectedPiece.clue!.id)}
                      data-testid="mq-focus-rescue-btn"
                    >
                      <Users size={14} />
                      <span>ዛሬ አልመጣም/ችም? ፍንጩን አሳይ</span>
                    </button>
                  </div>
                )}
              </>
            ) : (
              <p className="mq-piece-focus-hint">አባሉ በውይይቱ ተሳትፏል — ቀጣዩን አባል ስሙ!</p>
            )}
          </div>
        )}
      </section>

      {/* Sleek 1-Row Hints & AI Helper Bar (Expands only when tapped) */}
      <section
        className="mq-ai-gm-card mq-help-compact"
        ref={hintsSectionRef}
        data-testid="mq-ai-gm-card"
      >
        <div className="mq-help-compact-bar">
          <span className="mq-help-compact-label">
            <Sparkles size={15} aria-hidden="true" />
            <span>ተቸገራችሁ?</span>
          </span>

          <div className="mq-help-compact-actions">
            <button
              type="button"
              className="mq-compact-btn is-gold"
              onClick={onRequestAiNudge}
              disabled={aiNudgeLoading}
              data-testid="mq-ai-nudge-btn"
            >
              <Sparkles size={14} aria-hidden="true" />
              <span>
                {aiNudgeLoading ? 'እያሰበ...' : aiNudge ? 'ሌላ AI ፍንጭ' : 'AI ፍንጭ'}
              </span>
            </button>

            <button
              type="button"
              className={`mq-compact-btn ${showStandardHints ? 'is-active' : ''}`}
              onClick={() => setShowStandardHints((v) => !v)}
              data-testid="mq-standard-hints-toggle"
            >
              <Lightbulb size={14} aria-hidden="true" />
              <span>ፍንጭ ({unlockedHints}/3)</span>
            </button>
          </div>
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
      </section>

      {/* Dramatic Truth Seal with Readiness Check */}
      <section className="mq-truth-seal" ref={truthSealRef} data-testid="mq-truth-seal">
        <div
          className={`mq-readiness-line is-${readiness.level}`}
          data-testid="mq-table-readiness"
        >
          <span>{readiness.summaryLabel}</span>
        </div>

        <h3>ሁላችሁም በአንድ መልስ ተስማማችሁ?</h3>
        <p>መልሳችሁን በድምፅ ከተናገራችሁ በኋላ ማኅተሙን ስበሩ!</p>

        <SpotlightBeacon
          step={spotlightStep}
          targetId="truth-seal"
          direction="down"
          onDismiss={dismiss}
        />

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
            ref={truthSealBtnRef}
            type="button"
            className={`mq-game-btn mq-game-btn-gold ${
              spotlightStep?.targetId === 'truth-seal' ? 'mq-tour-target-active' : ''
            }`}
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
            <p>
              {readiness.readyToReveal
                ? 'ሁላችሁም ዝግጁ ናችሁ? አሁን መልሱ ይገለጣል!'
                : 'ገና ብዙ ፍንጮችን አልሰማችሁም — መልሱን ሳታበላሹ ፍንጮቹን መጨረስ ይሻላችኋል ወይስ አሁን ይገለጥ?'}
            </p>
            <div className="mq-confirm-actions">
              <button
                type="button"
                className="mq-game-btn mq-game-btn-gold"
                disabled={busyAction !== null}
                onClick={() => {
                  onRevealTruthTogether()
                }}
                data-testid="mq-confirm-reveal-btn"
              >
                <CheckCircle2 size={17} />
                <span>{busyAction === 'reveal-truth' ? 'እየተገለጠ...' : 'አዎ — ክፈቱት!'}</span>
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
}
