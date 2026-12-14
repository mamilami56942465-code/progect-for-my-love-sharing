import { ArrowRight, Compass, Globe2, History, Sparkles } from 'lucide-react'
import {
  MYSTERY_CATEGORY_LABELS,
  MYSTERY_DIFFICULTY_LABELS,
  type MysteryCampusCheerDoc,
  type MysteryCampusFamilyCardDoc,
  type MysterySessionDoc,
} from '../types'

export type MysteryQuestEntryCardProps = {
  familyName: string
  activeSession: MysterySessionDoc | null
  completedCount: number
  campusBoard?: MysteryCampusFamilyCardDoc[]
  campusCheers?: MysteryCampusCheerDoc[]
  onOpenQuest: () => void
  onOpenCampusHall?: () => void
}

export function MysteryQuestEntryCard({
  familyName,
  activeSession,
  completedCount,
  campusBoard = [],
  campusCheers = [],
  onOpenQuest,
  onOpenCampusHall,
}: MysteryQuestEntryCardProps) {
  const investigatingCount = campusBoard.filter((c) => c.status === 'active').length
  const solvedFamiliesCount = campusBoard.filter(
    (c) => c.status === 'revealed' || c.status === 'completed' || c.solvedCount > 0,
  ).length

  const cluePct =
    activeSession && activeSession.totalCluesCount > 0
      ? Math.min(
          100,
          Math.round((activeSession.sharedCluesCount / activeSession.totalCluesCount) * 100),
        )
      : 0

  const isDone =
    activeSession?.status === 'revealed' ||
    activeSession?.status === 'completed' ||
    activeSession?.status === 'submitted'

  return (
    <section
      className="mq-root"
      aria-label="የቤተሰብ ሚስጥር ጨዋታ"
      data-testid="mystery-quest-entry-card"
    >
      <div className="mq-entry-card">
        <div className="mq-entry-eyebrow">
          <Compass size={16} aria-hidden="true" />
          <span>የቤተሰብ ሚስጥር ጨዋታ · ሳምንታዊ የጋራ ጨዋታ</span>
        </div>

        {activeSession ? (
          <>
            <h3 className="mq-entry-title">{activeSession.briefingSnapshot.title}</h3>
            <p className="mq-entry-meta">
              ሳምንት {activeSession.weekNumber} ·{' '}
              {MYSTERY_CATEGORY_LABELS[activeSession.briefingSnapshot.category]} ·{' '}
              {MYSTERY_DIFFICULTY_LABELS[activeSession.briefingSnapshot.difficulty]} ·{' '}
              {activeSession.briefingSnapshot.estimatedMinutes} ደቂቃ
            </p>
            <p className="mq-entry-desc">{activeSession.briefingSnapshot.subtitle}</p>

            <div>
              <div
                className="mq-entry-progress-row"
                style={{ borderTop: 'none', paddingTop: 0, marginBottom: 6 }}
              >
                <span>{isDone ? 'መልሱ ተገልጧል!' : 'ፍንጭህን ክፈትና አብረን እንፍታው'}</span>
                <span>
                  {activeSession.sharedCluesCount}/{activeSession.totalCluesCount} ፍንጮች ተጋርተዋል
                  {completedCount > 0 ? ` · ${completedCount} የተፈቱ` : ''}
                </span>
              </div>
              <div className="mq-progress-track" aria-hidden="true">
                <div className="mq-progress-fill" style={{ width: `${Math.max(12, cluePct)}%` }} />
              </div>
            </div>

            {campusBoard.length > 0 && (
              <div className="mq-pulse-strip">
                <span>
                  <Globe2
                    size={14}
                    aria-hidden="true"
                    style={{ display: 'inline', verticalAlign: '-2px', marginRight: 6 }}
                  />
                  ካምፓስ አዳራሽ፡ <strong>{investigatingCount}</strong> በጨዋታ ላይ ·{' '}
                  <strong>{solvedFamiliesCount}</strong> ጨርሰዋል ·{' '}
                  <strong>{campusCheers.length}</strong> የማበረታቻ መልእክቶች
                </span>
              </div>
            )}

            <div className="mq-entry-actions">
              <button
                type="button"
                className="mq-btn mq-btn-gold"
                onClick={onOpenQuest}
                data-testid="open-mystery-quest-btn"
              >
                <Sparkles size={16} aria-hidden="true" />
                <span>{isDone ? 'መልሱንና ውይይቱን እይ' : 'ጨዋታውን ጀምር'}</span>
                <ArrowRight size={16} aria-hidden="true" />
              </button>
              {onOpenCampusHall && (
                <button
                  type="button"
                  className="mq-btn mq-btn-ghost-dark"
                  onClick={onOpenCampusHall}
                  data-testid="open-campus-hall-btn"
                >
                  <Globe2 size={16} aria-hidden="true" />
                  <span>ካምፓስ አዳራሽ</span>
                </button>
              )}
            </div>
          </>
        ) : (
          <>
            <h3 className="mq-entry-title">
              የ{familyName || 'ቤተሰባችሁ'} ሳምንታዊ ሚስጥር ጨዋታ
            </h3>
            <p className="mq-entry-desc">
              እያንዳንዱ አባል የተለየ ሚስጥራዊ ፍንጭ ያገኛል። ፍንጫችሁን አጋርታችሁ አብራችሁ መልሱን ድረሱበት!
            </p>
            <div className="mq-entry-progress-row">
              <span>{completedCount} ጨዋታዎች ተፈተዋል</span>
              {campusBoard.length > 0 && <span>{campusBoard.length} ቤተሰቦች በካምፓስ አዳራሽ</span>}
            </div>
            <div className="mq-entry-actions">
              <button
                type="button"
                className="mq-btn mq-btn-gold"
                onClick={onOpenQuest}
                data-testid="open-mystery-quest-btn"
              >
                <History size={16} aria-hidden="true" />
                <span>ጨዋታውንና ካምፓስ አዳራሹን ክፈት</span>
                <ArrowRight size={16} aria-hidden="true" />
              </button>
            </div>
          </>
        )}
      </div>
    </section>
  )
}
