import { ArrowRight, Compass, History, Lock, Sparkles } from 'lucide-react'
import {
  INVESTIGATION_STAGE_LABELS,
  MYSTERY_CATEGORY_LABELS,
  MYSTERY_DIFFICULTY_LABELS,
  type MysterySessionDoc,
} from '../types'

export type MysteryQuestEntryCardProps = {
  familyName: string
  activeSession: MysterySessionDoc | null
  completedCount: number
  requiresGoogleSignIn?: boolean
  onOpenQuest: () => void
  onRequestGoogleSignIn?: () => void
}

export function MysteryQuestEntryCard({
  familyName,
  activeSession,
  completedCount,
  requiresGoogleSignIn = false,
  onOpenQuest,
  onRequestGoogleSignIn,
}: MysteryQuestEntryCardProps) {
  return (
    <section
      className="mq-root"
      aria-label="Family Mystery Quest weekly challenge"
      data-testid="mystery-quest-entry-card"
    >
      <div className="mq-entry-card">
        <div className="mq-entry-eyebrow">
          <Compass size={16} aria-hidden="true" />
          <span>Family Mystery Quest · Cooperative Weekly Challenge</span>
        </div>

        {requiresGoogleSignIn ? (
          <>
            <h3 className="mq-entry-title">Solve This Week’s Family Mystery Together</h3>
            <p className="mq-entry-desc">
              Every member receives a different private clue. Share evidence, think together, and
              reach one collective solution during your {familyName || 'family'} weekly meeting.
            </p>
            <p className="mq-entry-meta">
              <Lock size={14} style={{ display: 'inline', verticalAlign: '-2px', marginRight: 6 }} />
              Private clues require your verified Love Sharing Google account so no clue is exposed
              to unauthorized viewers.
            </p>
            <div className="mq-entry-actions">
              {onRequestGoogleSignIn && (
                <button
                  type="button"
                  className="mq-btn mq-btn-gold"
                  onClick={onRequestGoogleSignIn}
                >
                  <span>Sign In with Google to Join</span>
                  <ArrowRight size={16} aria-hidden="true" />
                </button>
              )}
            </div>
          </>
        ) : activeSession ? (
          <>
            <h3 className="mq-entry-title">{activeSession.briefingSnapshot.title}</h3>
            <p className="mq-entry-meta">
              Week {activeSession.weekNumber} ·{' '}
              {MYSTERY_CATEGORY_LABELS[activeSession.briefingSnapshot.category]} ·{' '}
              {MYSTERY_DIFFICULTY_LABELS[activeSession.briefingSnapshot.difficulty]} ·{' '}
              {activeSession.briefingSnapshot.estimatedMinutes} min · Meeting{' '}
              {activeSession.meetingDate}
            </p>
            <p className="mq-entry-desc">{activeSession.briefingSnapshot.subtitle}</p>
            <div className="mq-entry-progress-row">
              <span>
                Stage {activeSession.currentStage}/4:{' '}
                {INVESTIGATION_STAGE_LABELS[activeSession.currentStage]}
              </span>
              <span>
                {activeSession.sharedCluesCount}/{activeSession.totalCluesCount} clues shared ·{' '}
                {completedCount} completed
              </span>
            </div>
            <div className="mq-entry-actions">
              <button
                type="button"
                className="mq-btn mq-btn-gold"
                onClick={onOpenQuest}
                data-testid="open-mystery-quest-btn"
              >
                <Sparkles size={16} aria-hidden="true" />
                <span>
                  {activeSession.status === 'revealed' || activeSession.status === 'completed'
                    ? 'View Solution & Reflection'
                    : 'Open Weekly Mystery'}
                </span>
                <ArrowRight size={16} aria-hidden="true" />
              </button>
            </div>
          </>
        ) : (
          <>
            <h3 className="mq-entry-title">Weekly Mystery Quest for {familyName || 'Your Family'}</h3>
            <p className="mq-entry-desc">
              No active mystery is open right now. When your department leader releases this week’s
              mystery, your private clue and family investigation board will appear here.
            </p>
            <div className="mq-entry-progress-row">
              <span>{completedCount} past mysteries completed by your family</span>
            </div>
            <div className="mq-entry-actions">
              <button
                type="button"
                className="mq-btn mq-btn-ghost-dark"
                onClick={onOpenQuest}
                data-testid="open-mystery-quest-btn"
              >
                <History size={16} aria-hidden="true" />
                <span>View Intro & Past Mysteries</span>
              </button>
            </div>
          </>
        )}
      </div>
    </section>
  )
}
