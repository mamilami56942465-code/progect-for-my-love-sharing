import { ArrowDown, ArrowUp, Compass, X } from 'lucide-react'
import type { SpotlightStep } from '../questGuide'

export type SpotlightBeaconProps = {
  step: SpotlightStep | null
  targetId: SpotlightStep['targetId']
  direction?: 'up' | 'down'
  onDismiss: () => void
}

export function SpotlightBeacon({
  step,
  targetId,
  direction = 'down',
  onDismiss,
}: SpotlightBeaconProps) {
  if (!step || step.targetId !== targetId) return null

  return (
    <aside
      className={`mq-spotlight-bubble is-dir-${direction}`}
      role="status"
      aria-live="polite"
      data-testid={`mq-spotlight-${targetId}`}
    >
      <div className="mq-spotlight-head">
        <span className="mq-spotlight-step">
          <Compass size={13} aria-hidden="true" />
          <span>
            መመሪያ {step.stepNumber}/{step.totalSteps}
          </span>
        </span>
        <button
          type="button"
          className="mq-spotlight-skip"
          onClick={onDismiss}
          data-testid="mq-spotlight-skip-btn"
        >
          <span>ዝለል</span>
          <X size={13} aria-hidden="true" />
        </button>
      </div>

      <p className="mq-spotlight-title">{step.title}</p>
      <p className="mq-spotlight-body">{step.whatItDoes}</p>

      <div className="mq-spotlight-pointer">
        {direction === 'up' ? (
          <ArrowUp size={14} className="mq-spotlight-arrow" aria-hidden="true" />
        ) : (
          <ArrowDown size={14} className="mq-spotlight-arrow" aria-hidden="true" />
        )}
        <span>{step.tapHint}</span>
      </div>
    </aside>
  )
}
