import { memo, useState } from 'react'
import { ArrowRight, HelpCircle, Sparkles } from 'lucide-react'
import type { QuestGuideActionKind, QuestGuideSnapshot } from '../questGuide'

export type QuestCoachStripProps = {
  guide: QuestGuideSnapshot
  onAction: (actionKind: QuestGuideActionKind) => void
}

export const QuestCoachStrip = memo(function QuestCoachStrip({
  guide,
  onAction,
}: QuestCoachStripProps) {
  const [showWhy, setShowWhy] = useState(false)

  return (
    <aside
      className={`mq-coach-strip ${guide.isCelebration ? 'is-ready' : ''}`}
      aria-label="ቀጣዩ እርምጃ መመሪያ"
      data-testid="mq-coach-strip"
    >
      <div className="mq-coach-progress-track" aria-hidden="true">
        <div
          className="mq-coach-progress-fill"
          style={{ width: `${Math.max(8, Math.min(100, guide.progressPct))}%` }}
        />
      </div>

      <div className="mq-coach-body">
        <div className="mq-coach-text">
          <div className="mq-coach-meta">
            <Sparkles size={13} aria-hidden="true" />
            <span>{guide.badgeLabel}</span>
            <button
              type="button"
              className="mq-coach-why-toggle"
              onClick={() => setShowWhy((v) => !v)}
              aria-expanded={showWhy}
              data-testid="mq-coach-why-btn"
            >
              <HelpCircle size={13} aria-hidden="true" />
              <span>ለምን?</span>
            </button>
          </div>
          <h2 className="mq-coach-headline">{guide.headline}</h2>
          <p className="mq-coach-instruction">{guide.instruction}</p>
          {showWhy && <p className="mq-coach-why-note">{guide.whyTip}</p>}
        </div>

        {guide.actionLabel && guide.actionKind !== 'none' && (
          <button
            type="button"
            className="mq-coach-action-btn"
            onClick={() => onAction(guide.actionKind)}
            data-testid="mq-coach-action-btn"
          >
            <span>{guide.actionLabel}</span>
            <ArrowRight size={15} aria-hidden="true" />
          </button>
        )}
      </div>
    </aside>
  )
})
