import { ArrowRight, CheckCircle2, ChevronDown, ChevronUp, Compass } from 'lucide-react'
import type { QuestGuideActionKind, QuestGuideSnapshot } from '../questGuide'

export type QuestCoachBarProps = {
  guide: QuestGuideSnapshot
  minimized: boolean
  onToggleMinimize: () => void
  onTriggerAction: (actionKind: QuestGuideActionKind) => void
}

export function QuestCoachBar({
  guide,
  minimized,
  onToggleMinimize,
  onTriggerAction,
}: QuestCoachBarProps) {
  return (
    <section
      className={`mq-coach-bar ${guide.isCelebration ? 'is-celebration' : ''} ${
        minimized ? 'is-minimized' : ''
      }`}
      aria-label="የቀጥታ መመሪያ"
      data-testid="mq-quest-coach"
    >
      <div className="mq-coach-top">
        <div className="mq-coach-badge-row">
          <span className="mq-coach-tag" data-testid="mq-coach-step-badge">
            {guide.isCelebration ? <CheckCircle2 size={14} /> : <Compass size={14} />}
            <span>{guide.badgeLabel}</span>
          </span>
          <span className="mq-coach-pct">{guide.progressPct}%</span>
        </div>

        <button
          type="button"
          className="mq-coach-min-btn"
          onClick={onToggleMinimize}
          aria-expanded={!minimized}
          data-testid="mq-coach-toggle-btn"
        >
          <span>{minimized ? 'መመሪያ ክፈት' : 'አሳጥር'}</span>
          {minimized ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
        </button>
      </div>

      <div className="mq-coach-progress-track" aria-hidden="true">
        <div className="mq-coach-progress-fill" style={{ width: `${guide.progressPct}%` }} />
      </div>

      <h3 className="mq-coach-headline" data-testid="mq-coach-headline">
        {guide.headline}
      </h3>

      {!minimized && (
        <div className="mq-coach-body">
          <p className="mq-coach-instruction">{guide.instruction}</p>
          <p className="mq-coach-tip">💡 {guide.whyTip}</p>

          {guide.actionLabel && guide.actionKind !== 'none' && (
            <div className="mq-coach-actions">
              <button
                type="button"
                className="mq-game-btn mq-game-btn-gold mq-game-btn-sm"
                onClick={() => onTriggerAction(guide.actionKind)}
                data-testid="mq-coach-action-btn"
              >
                <span>{guide.actionLabel}</span>
                <ArrowRight size={15} />
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  )
}
