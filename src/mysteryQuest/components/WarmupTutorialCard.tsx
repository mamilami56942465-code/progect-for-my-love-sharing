import { memo, useState } from 'react'
import { Check, Coffee, RotateCcw, Sparkles, X } from 'lucide-react'
import { playCardFlipSound, playHotspotPing, playTruthRevealChime } from '../gameAudio'
import {
  createInitialWarmupState,
  flipWarmupClue,
  guessWarmupCulprit,
  markWarmupSeen,
  toggleWarmupClearSuspect,
  WARMUP_CLUES,
  WARMUP_STORY,
  WARMUP_SUSPECTS,
  type WarmupClueId,
  type WarmupGameState,
  type WarmupSuspectId,
} from '../warmupMystery'

export type WarmupTutorialCardProps = {
  soundEnabled: boolean
  onClose?: () => void
  onCompleteAndStart: () => void
}

export const WarmupTutorialCard = memo(function WarmupTutorialCard({
  soundEnabled,
  onClose,
  onCompleteAndStart,
}: WarmupTutorialCardProps) {
  const [state, setState] = useState<WarmupGameState>(() => createInitialWarmupState())

  const isSolved = state.feedbackKind === 'solved'
  const flippedCount = state.flippedClueIds.length
  const totalClues = WARMUP_CLUES.length
  const clearedCount = state.clearedSuspectIds.length

  const handleFlipClue = (clueId: WarmupClueId) => {
    if (state.flippedClueIds.includes(clueId)) return
    const next = flipWarmupClue(state, clueId)
    setState(next)
    playCardFlipSound(soundEnabled)
  }

  const handleToggleClear = (suspectId: WarmupSuspectId) => {
    const next = toggleWarmupClearSuspect(state, suspectId)
    setState(next)
    playHotspotPing(soundEnabled)
  }

  const handleGuess = (suspectId: WarmupSuspectId) => {
    const next = guessWarmupCulprit(state, suspectId)
    setState(next)
    if (next.feedbackKind === 'solved') {
      playTruthRevealChime(soundEnabled)
    } else {
      playHotspotPing(soundEnabled)
    }
  }

  const handleReset = () => {
    setState(createInitialWarmupState())
    playCardFlipSound(soundEnabled)
  }

  const handleFinish = () => {
    markWarmupSeen()
    playHotspotPing(soundEnabled)
    onCompleteAndStart()
  }

  return (
    <section
      className="mq-warmup-card"
      aria-label="የ30 ሰከንድ የሙከራ ጨዋታ"
      data-testid="mq-warmup-card"
    >
      <div className="mq-warmup-head">
        <div className="mq-warmup-title-group">
          <div className="mq-warmup-kicker">
            <Coffee size={14} aria-hidden="true" />
            <span>{WARMUP_STORY.setting}</span>
          </div>
          <h2>{WARMUP_STORY.title}</h2>
          <p className="mq-warmup-hook">{WARMUP_STORY.hook}</p>
        </div>
        {onClose && (
          <button
            type="button"
            className="mq-warmup-close-btn"
            onClick={onClose}
            aria-label="የሙከራ ጨዋታውን ዝጋ"
            data-testid="mq-warmup-close-btn"
          >
            <X size={18} aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Compact 3-beat progress ribbon */}
      <div className="mq-warmup-beats" aria-label="የሙከራ ጨዋታው እርምጃዎች">
        <span className={`mq-warmup-beat ${flippedCount >= totalClues ? 'is-done' : 'is-active'}`}>
          1 · ፍንጭ ግለጥ ({flippedCount}/{totalClues})
        </span>
        <span
          className={`mq-warmup-beat ${
            clearedCount >= 2 ? 'is-done' : flippedCount >= totalClues ? 'is-active' : ''
          }`}
        >
          2 · ንጹሑን “ነፃ” በል ({clearedCount}/2)
        </span>
        <span className={`mq-warmup-beat ${isSolved ? 'is-done' : ''}`}>
          3 · መልሱን ምረጥ
        </span>
      </div>

      {/* Step 1: Flip 3 clue cards */}
      <div className="mq-warmup-clues" role="group" aria-label="የሙከራ ፍንጮች">
        {WARMUP_CLUES.map((clue) => {
          const isFlipped = state.flippedClueIds.includes(clue.id)
          return (
            <button
              key={clue.id}
              type="button"
              className={`mq-warmup-clue ${isFlipped ? 'is-flipped' : ''}`}
              onClick={() => handleFlipClue(clue.id)}
              aria-pressed={isFlipped}
              data-testid={`mq-warmup-clue-${clue.id}`}
            >
              {isFlipped ? (
                <>
                  <span className="mq-warmup-clue-meta">
                    #{clue.number} · {clue.ownerName} · {clue.tag}
                  </span>
                  <span className="mq-warmup-clue-text">{clue.text}</span>
                </>
              ) : (
                <span className="mq-warmup-clue-cover">
                  <span className="mq-warmup-clue-num">ፍንጭ #{clue.number}</span>
                  <span className="mq-warmup-clue-owner">{clue.ownerName}</span>
                  <span className="mq-warmup-clue-tap">ንካና ግለጥ</span>
                </span>
              )}
            </button>
          )
        })}
      </div>

      {/* Live non-punishing coaching bar */}
      <div
        className={`mq-warmup-feedback is-${state.feedbackKind}`}
        role="status"
        aria-live="polite"
        data-testid="mq-warmup-feedback"
      >
        <Sparkles size={16} aria-hidden="true" />
        <span>{state.feedbackMessage}</span>
      </div>

      {/* Step 2 & 3: Suspects or Solved AHA reveal */}
      {!isSolved ? (
        <div className="mq-warmup-suspect-section">
          <p className="mq-warmup-question">{WARMUP_STORY.question}</p>
          <div className="mq-warmup-suspects" role="group" aria-label="ተጠርጣሪዎች">
            {WARMUP_SUSPECTS.map((suspect) => {
              const isCleared = state.clearedSuspectIds.includes(suspect.id)
              const isLastGuess =
                state.feedbackKind === 'wrong' && state.selectedSuspectId === suspect.id
              return (
                <article
                  key={suspect.id}
                  className={`mq-warmup-suspect ${isCleared ? 'is-cleared' : ''} ${
                    isLastGuess ? 'is-nudged' : ''
                  }`}
                >
                  <div className="mq-warmup-suspect-top">
                    <div>
                      <h3>{suspect.name}</h3>
                      <span className="mq-warmup-suspect-role">{suspect.role}</span>
                    </div>
                    {isCleared && (
                      <span className="mq-warmup-cleared-tag">
                        <Check size={13} aria-hidden="true" />
                        ነፃ
                      </span>
                    )}
                  </div>
                  <p className="mq-warmup-suspect-summary">{suspect.summary}</p>
                  <div className="mq-warmup-suspect-actions">
                    <button
                      type="button"
                      className={`mq-warmup-btn-clear ${isCleared ? 'is-active' : ''}`}
                      onClick={() => handleToggleClear(suspect.id)}
                      aria-pressed={isCleared}
                      data-testid={`mq-warmup-clear-${suspect.id}`}
                    >
                      {isCleared ? 'ነፃ ✓' : 'ነፃ'}
                    </button>
                    <button
                      type="button"
                      className="mq-warmup-btn-guess"
                      onClick={() => handleGuess(suspect.id)}
                      disabled={isCleared}
                      data-testid={`mq-warmup-guess-${suspect.id}`}
                    >
                      የጠጣው ይህ ነው
                    </button>
                  </div>
                </article>
              )
            })}
          </div>
        </div>
      ) : (
        <div className="mq-warmup-solved" data-testid="mq-warmup-solved">
          <div className="mq-warmup-solved-head">
            <span className="mq-warmup-solved-kicker">አሃ! መልሱ ዮናስ ነው!</span>
            <p>{WARMUP_STORY.solutionExplanation}</p>
          </div>

          <div className="mq-warmup-rules">
            {WARMUP_STORY.goldenRules.map((rule) => (
              <div key={rule.step} className="mq-warmup-rule">
                <span className="mq-warmup-rule-num">{rule.step}</span>
                <div>
                  <strong>{rule.title}</strong>
                  <p>{rule.body}</p>
                </div>
              </div>
            ))}
          </div>

          <div className="mq-warmup-solved-actions">
            <button
              type="button"
              className="mq-warmup-finish-btn"
              onClick={handleFinish}
              data-testid="mq-warmup-finish-btn"
            >
              ወደ ዋናው ሚስጥር ግባ!
            </button>
            <button
              type="button"
              className="mq-warmup-replay-btn"
              onClick={handleReset}
              data-testid="mq-warmup-replay-btn"
            >
              <RotateCcw size={15} aria-hidden="true" />
              <span>እንደገና ተጫወት</span>
            </button>
          </div>
        </div>
      )}
    </section>
  )
})
