import { CheckCircle2, Compass } from 'lucide-react'
import type { QuestGuideActionKind, QuestGuideSnapshot } from '../questGuide'

export type QuestCoachBarProps = {
  guide: QuestGuideSnapshot
  tutorialCompleted: boolean
  onTriggerAction: (actionKind: QuestGuideActionKind) => void
  onRestartTutorial: () => void
}

/**
 * Slim single-row live quest HUD strip (~44px tall).
 * Replaces long instructional paragraphs so 85%+ of the viewport stays pure gameplay.
 */
export function QuestCoachBar({
  guide,
  tutorialCompleted,
  onTriggerAction,
  onRestartTutorial,
}: QuestCoachBarProps) {
  const showDirectCta =
    guide.actionLabel &&
    (guide.actionKind === 'complete-session' || guide.actionKind === 'enter-table')

  return (
    <section
      className={`mq-hud-strip ${guide.isCelebration ? 'is-celebration' : ''}`}
      aria-label="የቀጥታ መመሪያ"
      data-testid="mq-quest-coach"
    >
      <div className="mq-hud-left">
        <span className="mq-hud-badge" data-testid="mq-coach-step-badge">
          {guide.isCelebration ? <CheckCircle2 size={14} /> : <Compass size={14} />}
          <span>{guide.badgeLabel}</span>
        </span>
        <span className="mq-hud-headline" data-testid="mq-coach-headline">
          {guide.headline}
        </span>
      </div>

      <div className="mq-hud-right">
        <div className="mq-hud-meter" aria-hidden="true">
          <div className="mq-hud-meter-fill" style={{ width: `${guide.progressPct}%` }} />
        </div>
        <span className="mq-hud-pct">{guide.progressPct}%</span>

        {showDirectCta ? (
          <button
            type="button"
            className="mq-hud-btn is-gold"
            onClick={() => onTriggerAction(guide.actionKind)}
            data-testid="mq-coach-action-btn"
          >
            {guide.actionLabel}
          </button>
        ) : (
          <button
            type="button"
            className="mq-hud-btn"
            onClick={() => {
              if (tutorialCompleted) {
                onRestartTutorial()
              } else {
                onTriggerAction(guide.actionKind)
              }
            }}
            data-testid="mq-coach-action-btn"
          >
            {tutorialCompleted ? 'መመሪያ አሳይ' : 'ወደ ቁልፉ'}
          </button>
        )}
      </div>
    </section>
  )
}
