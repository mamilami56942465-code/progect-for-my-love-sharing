import { useState } from 'react'
import { ArrowRight, Coffee, Compass, History, Sparkles } from 'lucide-react'
import { NATURAL_CATEGORY_LABELS, NATURAL_DIFFICULTY_LABELS } from '../gameFlow'
import type {
  MysteryCampusCheerDoc,
  MysteryCampusFamilyCardDoc,
  MysterySessionDoc,
} from '../types'
import { getSceneImageForCategory } from './MysteryVisualStage'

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
  onOpenQuest,
}: MysteryQuestEntryCardProps) {
  const [imgFailed, setImgFailed] = useState(false)
  const backdropSrc = getSceneImageForCategory(
    activeSession?.briefingSnapshot.category ?? 'everyday-christian-values',
  )

  const isDone =
    activeSession?.status === 'revealed' ||
    activeSession?.status === 'completed' ||
    activeSession?.status === 'submitted'

  const isTableOpen = Boolean(activeSession && (activeSession.currentStage >= 2 || isDone))

  return (
    <section
      className="mq-root"
      aria-label="የቤተሰብ ሚስጥር ጨዋታ"
      data-testid="mystery-quest-entry-card"
    >
      <div className="mq-entry-visual">
        {!imgFailed ? (
          <img
            src={backdropSrc}
            alt="የሳምንቱ የቤተሰብ ሚስጥር ጨዋታ ምስል"
            referrerPolicy="no-referrer"
            className="mq-entry-bg-img"
            onError={() => setImgFailed(true)}
          />
        ) : (
          <div className="mq-stage-fallback" aria-hidden="true" />
        )}
        <div className="mq-entry-scrim" aria-hidden="true" />

        <div className="mq-entry-content">
          <div className="mq-entry-eyebrow">
            <Compass size={15} aria-hidden="true" />
            <span>
              የሳምንቱ ሚስጥር
              {activeSession
                ? ` · ሳምንት ${activeSession.weekNumber} · ${NATURAL_CATEGORY_LABELS[activeSession.briefingSnapshot.category]} · ${NATURAL_DIFFICULTY_LABELS[activeSession.briefingSnapshot.difficulty]}`
                : completedCount > 0
                  ? ` · ${completedCount} ሚስጥሮች ተፈተዋል`
                  : ''}
            </span>
          </div>

          {activeSession ? (
            <>
              <h3 className="mq-entry-title">{activeSession.briefingSnapshot.title}</h3>
              <p className="mq-entry-piece-line">
                <span>
                  {activeSession.totalCluesCount} ልዩ ቁራጮች · ሁሉም አባል አስፈላጊ ነው · 5 ደረጃዎች
                </span>
              </p>
              <p className="mq-entry-desc">
                {isDone
                  ? 'እውነቱ ተገልጧል! የመጽሐፍ ቅዱስ መርሑንና የሕይወት ትምህርት ካርዶቹን ከቤተሰብህ ጋር ክፈቱ።'
                  : isTableOpen
                    ? 'የቤተሰብ የምርመራ ሰሌዳ ተከፍቷል — ሁሉም ቁራጩን እያጋራ ካርዶቹን ገልብጡ!'
                    : 'የታሸገው ቁራጭህ ደርሷል! ማኅተሙን ስበርና ቡና ወይም ስብሰባ ላይ ፊት ለፊት ከቤተሰብህ ጋር አገናኙ።'}
              </p>

              <div className="mq-entry-footer">
                <button
                  type="button"
                  className="mq-game-btn mq-game-btn-gold"
                  onClick={onOpenQuest}
                  data-testid="open-mystery-quest-btn"
                >
                  {isDone ? (
                    <Sparkles size={16} aria-hidden="true" />
                  ) : isTableOpen ? (
                    <Coffee size={16} aria-hidden="true" />
                  ) : (
                    <Sparkles size={16} aria-hidden="true" />
                  )}
                  <span>
                    {isDone
                      ? 'እውነቱንና ትምህርቱን ክፈት'
                      : isTableOpen
                        ? 'ወደ ምርመራ ሰሌዳ ግባ'
                        : 'የታሸገውን ሚስጥር ክፈት'}
                  </span>
                  <ArrowRight size={16} aria-hidden="true" />
                </button>
              </div>
            </>
          ) : (
            <>
              <h3 className="mq-entry-title">የ{familyName || 'ቤተሰባችሁ'} ሳምንታዊ ሚስጥር</h3>
              <p className="mq-entry-desc">
                አንድ ሚስጥር፣ የተለያዩ ፍንጮች — ቡና ወይም ስብሰባ ላይ ፊት ለፊት ተገናኝተን የምንፈታው የሕብረት ጨዋታ።
              </p>

              <div className="mq-entry-footer">
                <button
                  type="button"
                  className="mq-game-btn mq-game-btn-gold"
                  onClick={onOpenQuest}
                  data-testid="open-mystery-quest-btn"
                >
                  <History size={16} aria-hidden="true" />
                  <span>አጨዋወቱን እይ</span>
                  <ArrowRight size={16} aria-hidden="true" />
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  )
}
