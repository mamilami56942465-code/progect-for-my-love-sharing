import { useState, type RefObject } from 'react'
import {
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Flame,
  HeartHandshake,
  Lock,
  Puzzle,
  RefreshCw,
  Sparkles,
} from 'lucide-react'
import type { AiHeartReflectionResponse } from '../aiMysteryClient'
import type { MeaningfulLessonCard } from '../gameFlow'
import type { SpotlightStep } from '../questGuide'
import type { MysterySessionDoc, MysterySolutionDoc } from '../types'
import { SpotlightBeacon } from './SpotlightBeacon'

export type MysteryTruthDeckProps = {
  familyName: string
  session: MysterySessionDoc
  solution: MysterySolutionDoc | null
  heartCards: MeaningfulLessonCard[]
  flippedCards: Record<string, boolean>
  streak: {
    solvedCount: number
    badgeEmoji: string
    badgeLabel: string
  }
  nextWeekTeaser: {
    weekNumber: number
    title: string
    subtitle: string
  } | null
  aiReflection: AiHeartReflectionResponse | null
  aiReflectionLoading: boolean
  aiReflectionError: string | null
  busyAction: string | null
  spotlightStep?: SpotlightStep | null
  onDismissSpotlight?: () => void
  onToggleCard: (cardId: string) => void
  onNextQuestion: () => void
  onRequestAiReflection: () => void
  onCompleteSession?: () => Promise<void>
  heartDeckRef?: RefObject<HTMLElement | null>
}

export function MysteryTruthDeck({
  familyName,
  session,
  solution,
  heartCards,
  flippedCards,
  streak,
  nextWeekTeaser,
  aiReflection,
  aiReflectionLoading,
  aiReflectionError,
  busyAction,
  spotlightStep = null,
  onDismissSpotlight,
  onToggleCard,
  onNextQuestion,
  onRequestAiReflection,
  onCompleteSession,
  heartDeckRef,
}: MysteryTruthDeckProps) {
  const [showClueConnections, setShowClueConnections] = useState(false)
  const openedCount = heartCards.filter((c) => Boolean(flippedCards[c.id])).length
  const firstUnopenedId = heartCards.find((c) => !flippedCards[c.id])?.id ?? null
  const isCompleted = session.status === 'completed'
  const dismiss = onDismissSpotlight ?? (() => {})

  return (
    <div className="mq-view-stack" data-testid="mq-revelation-view">
      <section className="mq-reveal-banner mq-reveal-dramatic">
        <span className="mq-reveal-kicker">
          <Sparkles size={15} />
          <span>ሚስጥሩ ተፈታ!</span>
        </span>
        <h2 className="mq-reveal-answer" data-testid="mq-revealed-answer">
          {solution?.solution.correctAnswerDisplay ?? 'እውነቱ ተገልጧል!'}
        </h2>
        {solution?.solution.fullReasoning && (
          <p className="mq-reveal-story">{solution.solution.fullReasoning}</p>
        )}

        {solution && solution.solution.clueConnections.length > 0 && (
          <div className="mq-connections-wrap">
            <button
              type="button"
              className="mq-text-toggle"
              onClick={() => setShowClueConnections((v) => !v)}
              data-testid="mq-connections-toggle"
            >
              <Puzzle size={15} />
              <span>ፍንጮቹ እንዴት ተገጣጠሙ? ({solution.solution.clueConnections.length})</span>
              {showClueConnections ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
            </button>

            {showClueConnections && (
              <ul className="mq-connections-list">
                {solution.solution.clueConnections.map((conn, idx) => (
                  <li key={conn.clueId}>
                    <span className="mq-conn-num">{idx + 1}</span>
                    <div>
                      <strong>{conn.clueTitle}</strong>
                      <span>{conn.howItConnects}</span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      {/* Compact 3-Card Heart Deck (Scripture · Campus Life · Prayer) */}
      <section className="mq-heart-deck" ref={heartDeckRef} data-testid="mq-lesson-deck">
        <div className="mq-heart-deck-head">
          <div>
            <h3>
              <HeartHandshake size={18} /> የልብ ውይይት ({openedCount}/{heartCards.length})
            </h3>
            <p className="mq-heart-sub">
              ካርዶቹን እየከፈታችሁ በቃሉና በጸሎት ተወያዩ።
            </p>
          </div>
          <div className="mq-deck-actions">
            <button
              type="button"
              className="mq-shuffle-btn"
              onClick={onNextQuestion}
              data-testid="mq-next-question-btn"
            >
              <RefreshCw size={14} />
              <span>ቀጣይ ጥያቄ</span>
            </button>
            <button
              type="button"
              className="mq-shuffle-btn mq-shuffle-btn-ai"
              disabled={aiReflectionLoading}
              onClick={onRequestAiReflection}
              data-testid="mq-ai-reflection-btn"
            >
              <Sparkles size={14} />
              <span>{aiReflectionLoading ? 'እየፈጠረ...' : 'አዲስ የAI ጥያቄ'}</span>
            </button>
          </div>
        </div>

        {aiReflectionError && (
          <p className="mq-ai-error" role="alert">
            {aiReflectionError}
          </p>
        )}

        {aiReflection && (
          <div className="mq-ai-reflection-card" data-testid="mq-ai-reflection-result">
            <span className="mq-ai-badge">✨ ለ{familyName} የተዘጋጀ የAI ውይይት</span>
            <p className="mq-ai-question">«{aiReflection.reflectionQuestion}»</p>
            <p className="mq-ai-tip">🎯 የሳምንቱ እርምጃ፦ {aiReflection.dailyChallenge}</p>
            <p className="mq-ai-prayer">🙏 ጸሎት፦ {aiReflection.prayerPrompt}</p>
          </div>
        )}

        <SpotlightBeacon
          step={spotlightStep}
          targetId="heart-card"
          direction="down"
          onDismiss={dismiss}
        />

        <div className="mq-lesson-grid">
          {heartCards.map((card) => {
            const isOpen = Boolean(flippedCards[card.id])
            const isTourTarget =
              spotlightStep?.targetId === 'heart-card' &&
              !isOpen &&
              firstUnopenedId === card.id
            return (
              <button
                key={card.id}
                type="button"
                className={`mq-lesson-card mq-lesson-${card.kind} ${isOpen ? 'is-open' : ''} ${
                  isTourTarget ? 'mq-tour-target-active' : ''
                }`}
                onClick={() => onToggleCard(card.id)}
                aria-expanded={isOpen}
                data-testid={`mq-lesson-card-${card.id}`}
              >
                <div className="mq-lesson-card-top">
                  <span className="mq-lesson-badge">{card.badge}</span>
                  <span className="mq-lesson-flip-hint">{isOpen ? 'ተከፍቷል' : 'ንካና ክፈት'}</span>
                </div>

                {isOpen ? (
                  <div className="mq-lesson-card-body">
                    <h4>
                      {card.kind === 'scripture' && <BookOpen size={15} />}
                      {card.kind === 'life' && <HeartHandshake size={15} />}
                      {card.kind === 'prayer' && <Flame size={15} />}
                      <span>{card.title}</span>
                    </h4>
                    <p className="mq-lesson-main">{card.body}</p>
                    {card.highlight && <p className="mq-lesson-extra">{card.highlight}</p>}
                  </div>
                ) : (
                  <div className="mq-lesson-card-closed">
                    <span className="mq-lesson-closed-title">{card.title}</span>
                    <span className="mq-lesson-closed-sub">ካርዱን ለመገልበጥ ንካ</span>
                  </div>
                )}
              </button>
            )
          })}
        </div>

        {!isCompleted && onCompleteSession && (
          <div className="mq-complete-wrap">
            <button
              type="button"
              className="mq-game-btn mq-game-btn-gold"
              disabled={busyAction !== null}
              onClick={() => void onCompleteSession()}
              data-testid="mq-complete-session-btn"
            >
              <CheckCircle2 size={17} />
              <span>{busyAction === 'complete-session' ? 'እየመዘገበ...' : 'ሚስጥሩን አጠናቅቅና መዝግብ'}</span>
            </button>
          </div>
        )}
      </section>

      {/* Zeigarnik Cliffhanger: Next Week Locked Teaser + Family Streak */}
      {nextWeekTeaser && (
        <section className="mq-next-teaser" data-testid="mq-next-week-teaser">
          <div className="mq-next-teaser-top">
            <span className="mq-next-lock">
              <Lock size={14} /> የሚቀጥለው ሳምንት ሚስጥር · ሳምንት {nextWeekTeaser.weekNumber}
            </span>
            <span className="mq-streak-pill">
              {streak.badgeEmoji} {streak.badgeLabel} ({streak.solvedCount})
            </span>
          </div>
          <h4>{nextWeekTeaser.title}</h4>
          <p>{nextWeekTeaser.subtitle}</p>
        </section>
      )}
    </div>
  )
}
