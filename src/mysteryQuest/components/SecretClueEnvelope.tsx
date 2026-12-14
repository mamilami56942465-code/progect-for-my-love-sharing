import { useState } from 'react'
import { EyeOff, KeyRound, Lock, Users } from 'lucide-react'
import waxSealImg from '../../assets/images/mq_wax_seal_emblem_1797235724782.jpg'
import { NATURAL_ROLE_LABELS } from '../gameFlow'
import { playCardFlipSound, playWaxSealSound } from '../gameAudio'
import type { MysteryClueAssignmentDoc } from '../types'

type SecretClueEnvelopeProps = {
  viewerName: string
  familyName: string
  clues: MysteryClueAssignmentDoc[]
  tableCode: string | null
  soundEnabled: boolean
}

export function SecretClueEnvelope({
  viewerName,
  familyName,
  clues,
  tableCode,
  soundEnabled,
}: SecretClueEnvelopeProps) {
  const [unsealed, setUnsealed] = useState(false)
  const [sealImgFailed, setSealImgFailed] = useState(false)

  const handleBreakSeal = () => {
    playWaxSealSound(soundEnabled)
    setUnsealed(true)
  }

  const handleHideAgain = () => {
    playCardFlipSound(soundEnabled)
    setUnsealed(false)
  }

  // Members who listen & weave clues together without a dedicated private slip
  if (clues.length === 0) {
    return (
      <section className="mq-envelope-stage" data-testid="mq-personal-clue-card">
        <div className="mq-parchment-letter">
          <div className="mq-letter-top">
            <span className="mq-letter-kicker">
              <Users size={15} aria-hidden="true" />
              <span>የአንተ ሚና · የጠረጴዛ መርማሪ</span>
            </span>
          </div>
          <h3 className="mq-letter-title">የቤተሰቡን ፍንጮች አገናኝ!</h3>
          <p className="mq-letter-body">
            የዚህ ሳምንት ሚስጥራዊ ፍንጮች በ{familyName} ጓደኞችህ እጅ ናቸው። ቡና ወይም ስብሰባ ላይ ስትገናኙ
            የእያንዳንዳቸውን ቃል በጥንቃቄ አድምጥ፣ የሚጋጩትን ነጥቦች ጠይቅና አብራችሁ ሚስጥሩን ፍቱ!
          </p>
          {tableCode && (
            <div className="mq-brass-token" data-testid="mq-my-table-code">
              <div>
                <p className="mq-brass-label">የአንተ የጠረጴዛ ኮድ</p>
                <p className="mq-brass-hint">በአካል ስትገናኙ ጠረጴዛውን ለመክፈት ይጠቅማል</p>
              </div>
              <span className="mq-brass-digits">{tableCode}</span>
            </div>
          )}
        </div>
      </section>
    )
  }

  if (!unsealed) {
    const primaryRole = NATURAL_ROLE_LABELS[clues[0].assignedRole]
    return (
      <section className="mq-envelope-stage" data-testid="mq-sealed-envelope">
        <div className="mq-sealed-card">
          <p className="mq-sealed-kicker">ለ {viewerName} ብቻ የታሸገ ሚስጥር · {primaryRole}</p>

          <button
            type="button"
            className="mq-wax-seal-btn"
            aria-label="ማኅተሙን ክፈት"
            data-testid="mq-unseal-clue-btn"
            onClick={handleBreakSeal}
          >
            {!sealImgFailed ? (
              <img
                src={waxSealImg}
                alt="የወርቅና ቀይ ሰም ማኅተም"
                referrerPolicy="no-referrer"
                className="mq-wax-seal-img"
                onError={() => setSealImgFailed(true)}
              />
            ) : (
              <span className="mq-wax-seal-fallback" aria-hidden="true">
                <Lock size={28} />
              </span>
            )}
          </button>

          <h3 className="mq-sealed-title">ሚስጥራዊ ፍንጭህ ደርሷል!</h3>
          <p className="mq-sealed-sub">
            ይህን ፍንጭ የምታውቀው አንተ ብቻ ነህ። ከፍተህ አንብበው — ግን <strong>በስልክ አትላከው!</strong>
          </p>

          <button
            type="button"
            className="mq-game-btn mq-game-btn-gold"
            onClick={handleBreakSeal}
          >
            <KeyRound size={17} aria-hidden="true" />
            <span>ማኅተሙን ክፈት</span>
          </button>
        </div>
      </section>
    )
  }

  return (
    <section className="mq-envelope-stage" data-testid="mq-personal-clue-card">
      <div className="mq-parchment-letter mq-letter-unsealed">
        <div className="mq-letter-top">
          <span className="mq-letter-kicker">
            <KeyRound size={15} aria-hidden="true" />
            <span>የአንተ ሚስጥራዊ ፍንጭ · {NATURAL_ROLE_LABELS[clues[0].assignedRole]}</span>
          </span>
          <button
            type="button"
            className="mq-hide-btn"
            onClick={handleHideAgain}
            data-testid="mq-hide-clue-btn"
          >
            <EyeOff size={15} aria-hidden="true" />
            <span>ደብቀው</span>
          </button>
        </div>

        <div className="mq-clue-slips">
          {clues.map((clue) => (
            <div key={clue.id} className="mq-clue-slip">
              <h3 className="mq-letter-title">{clue.title}</h3>
              <p className="mq-letter-body">{clue.content}</p>
              <p className="mq-letter-why">{clue.whyItMatters}</p>
            </div>
          ))}
        </div>

        <div className="mq-inperson-whisper">
          በስልክ አትላከው — ቡና፣ ምሳ ወይም ስብሰባ ላይ ከ«{familyName}» ጋር ስትገናኝ በድምፅህ አንብብላቸው!
        </div>

        {tableCode && (
          <div className="mq-brass-token" data-testid="mq-my-table-code">
            <div>
              <p className="mq-brass-label">የአንተ የጠረጴዛ ኮድ</p>
              <p className="mq-brass-hint">በአካል ስትገናኙ ከአንድ ጓደኛህ ጋር ጠረጴዛውን ለመክፈት</p>
            </div>
            <span className="mq-brass-digits">{tableCode}</span>
          </div>
        )}
      </div>
    </section>
  )
}
