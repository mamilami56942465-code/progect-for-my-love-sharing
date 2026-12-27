import { memo } from 'react'
import type { MysteryHistoryDoc } from '../types'

type MysteryHistoryViewProps = {
  familyName: string
  history: readonly MysteryHistoryDoc[]
  streak: {
    badgeEmoji: string
    badgeLabel: string
  }
  hasSession: boolean
  onReturnToGame: () => void
}

export const MysteryHistoryView = memo(function MysteryHistoryView({
  familyName,
  history,
  streak,
  hasSession,
  onReturnToGame,
}: MysteryHistoryViewProps) {
  return (
    <div className="mq-view-stack" data-testid="mq-history-view">
      <section className="mq-history-panel">
        <div className="mq-history-head">
          <div>
            <h3>
              {streak.badgeEmoji} የ{familyName} የተፈቱ ሚስጥሮች ({history.length})
            </h3>
            <p>{streak.badgeLabel}</p>
          </div>
          {hasSession && (
            <button
              type="button"
              className="mq-game-btn mq-game-btn-gold"
              onClick={onReturnToGame}
            >
              ወደ ጨዋታው ተመለስ
            </button>
          )}
        </div>

        {history.length === 0 ? (
          <div className="mq-empty-state">
            <p>ገና የተጠናቀቀ ሚስጥር የለም — የመጀመሪያውን ሚስጥር ዛሬ አብራችሁ ፍቱ!</p>
          </div>
        ) : (
          <div className="mq-history-list">
            {history.map((item) => (
              <article key={item.id} className="mq-history-card">
                <span className="mq-history-week">ሳምንት {item.weekNumber}</span>
                <h4>{item.mysteryTitle}</h4>
                <p>{item.correctAnswerDisplay}</p>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  )
})
