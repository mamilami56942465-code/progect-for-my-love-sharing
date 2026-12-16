import { useEffect, useRef, useState } from 'react'
import { ArrowRight, EyeOff, KeyRound, Lock, Puzzle, Sparkles } from 'lucide-react'
import waxSealImg from '../../assets/images/mq_wax_seal_emblem_1797235724782.jpg'
import { playCardFlipSound, playSuspenseBuild, playWaxSealSound } from '../gameAudio'
import type { MemberPlayfulSpark } from '../gamePsychology'
import type { MysteryClueAssignmentDoc } from '../types'

type SecretClueEnvelopeProps = {
  viewerName: string
  familyName: string
  clues: MysteryClueAssignmentDoc[]
  tableCode: string | null
  soundEnabled: boolean
  pieceIndex?: number | null
  totalPieces?: number
  spark?: MemberPlayfulSpark | null
  persistedUnsealed?: boolean
  onOpened?: () => void
  onProceedToTable?: () => void
}

type SealPhase = 'sealed' | 'cracking' | 'revealed'

export function SecretClueEnvelope({
  viewerName,
  familyName,
  clues,
  tableCode,
  soundEnabled,
  pieceIndex,
  totalPieces,
  spark,
  persistedUnsealed = false,
  onOpened,
  onProceedToTable,
}: SecretClueEnvelopeProps) {
  const [phase, setPhase] = useState<SealPhase>(persistedUnsealed ? 'revealed' : 'sealed')
  const [sealImgFailed, setSealImgFailed] = useState(false)
  const timerRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current)
      }
    }
  }, [])

  const effectivePhase: SealPhase = persistedUnsealed && phase === 'sealed' ? 'revealed' : phase

  const handleBreakSeal = () => {
    if (effectivePhase !== 'sealed') return
    playSuspenseBuild(soundEnabled)
    setPhase('cracking')
    timerRef.current = window.setTimeout(() => {
      playWaxSealSound(soundEnabled)
      setPhase('revealed')
      onOpened?.()
    }, 440)
  }

  const handleHideAgain = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
    playCardFlipSound(soundEnabled)
    setPhase('sealed')
  }

  const resolvedTotal = totalPieces && totalPieces > 0 ? totalPieces : Math.max(1, clues.length)
  const pieceLabel =
    pieceIndex && pieceIndex > 0 ? `ቁራጭ #${pieceIndex}/${resolvedTotal}` : 'ልዩ ቁራጭህ'

  if (clues.length === 0) {
    return (
      <section className="mq-envelope-stage" data-testid="mq-personal-clue-card">
        <div className="mq-parchment-letter">
          <div className="mq-letter-top">
            <span className="mq-letter-kicker">
              <Puzzle size={15} aria-hidden="true" />
              <span>{spark ? `${spark.emoji} ${spark.label}` : 'የጠረጴዛ መርማሪ'}</span>
            </span>
          </div>
          <h3 className="mq-letter-title">የቤተሰቡን ፍንጮች አገናኝ!</h3>
          <p className="mq-letter-body">
            ከ{familyName} ጋር ስትቀመጡ የሚጋጩ ፍንጮችን ጠይቅ — {spark?.microTip ?? 'አብራችሁ ፍቱ!'}
          </p>
          {tableCode && (
            <div className="mq-brass-token" data-testid="mq-my-table-code">
              <div>
                <p className="mq-brass-label">የጠረጴዛ ኮድህ</p>
                <p className="mq-brass-hint">ከአንድ ጓደኛህ ጋር ጠረጴዛውን ለመክፈት</p>
              </div>
              <span className="mq-brass-digits">{tableCode}</span>
            </div>
          )}
        </div>
      </section>
    )
  }

  const isFlipped = effectivePhase === 'revealed'
  const isCracking = effectivePhase === 'cracking'

  return (
    <section
      className="mq-envelope-stage"
      data-testid={isFlipped ? 'mq-personal-clue-card' : 'mq-sealed-envelope'}
    >
      <div className={`mq-envelope-3d-scene ${isFlipped ? 'is-flipped' : ''}`}>
        <div className="mq-envelope-3d-inner">
          {/* FRONT FACE — Tactile Wax-Sealed Card */}
          <div
            className={`mq-envelope-face mq-envelope-front mq-sealed-card ${
              isCracking ? 'is-cracking' : ''
            }`}
            aria-hidden={isFlipped}
          >
            <div className="mq-piece-counter-row">
              <span className="mq-piece-counter-badge" data-testid="mq-piece-badge">
                <Puzzle size={14} aria-hidden="true" />
                <span>{pieceLabel}</span>
              </span>
              {spark && (
                <span className="mq-sealed-role-tag" title={spark.microTip}>
                  {spark.emoji} {spark.label}
                </span>
              )}
            </div>

            <p className="mq-sealed-kicker">ለ {viewerName} ብቻ</p>

            <button
              type="button"
              className={`mq-wax-seal-btn ${isCracking ? 'is-cracking' : ''}`}
              aria-label="ማኅተሙን ክፈት"
              data-testid="mq-unseal-clue-btn"
              onClick={handleBreakSeal}
              disabled={isCracking || isFlipped}
            >
              <span className="mq-wax-halo" aria-hidden="true" />
              <span className="mq-wax-burst" aria-hidden="true" />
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

            <h3 className="mq-sealed-title">
              {isCracking ? 'እየተከፈተ ነው...' : 'ማኅተሙን ንካና ፍንጭህን እይ!'}
            </h3>
            <p className="mq-sealed-sub">
              ይህ ቁራጭ ያለው በአንተ እጅ ብቻ ነው — <strong>በስልክ አትላከው!</strong>
            </p>

            <button
              type="button"
              className="mq-game-btn mq-game-btn-gold"
              onClick={handleBreakSeal}
              disabled={isCracking || isFlipped}
            >
              <Sparkles size={17} aria-hidden="true" />
              <span>{isCracking ? 'በመክፈት ላይ...' : 'ማኅተሙን ስበር'}</span>
            </button>
          </div>

          {/* BACK FACE — Unsealed Parchment Clue */}
          <div
            className="mq-envelope-face mq-envelope-back mq-parchment-letter"
            aria-hidden={!isFlipped}
          >
            <div className="mq-letter-top">
              <span className="mq-letter-kicker">
                <KeyRound size={15} aria-hidden="true" />
                <span>
                  {pieceLabel}
                  {spark ? ` · ${spark.emoji} ${spark.label}` : ''}
                </span>
              </span>
              <button
                type="button"
                className="mq-hide-btn"
                onClick={handleHideAgain}
                data-testid="mq-hide-clue-btn"
              >
                <EyeOff size={15} aria-hidden="true" />
                <span>ደብቅ</span>
              </button>
            </div>

            <div className="mq-clue-slips">
              {clues.map((clue) => (
                <div key={clue.id} className="mq-clue-slip">
                  <h3 className="mq-letter-title">{clue.title}</h3>
                  <p className="mq-letter-body">{clue.content}</p>
                  {clue.whyItMatters && (
                    <p className="mq-letter-why" data-testid={`mq-clue-why-${clue.id}`}>
                      <strong>🧭 ቡና ላይ ለምን ይጠቅማል?</strong> {clue.whyItMatters}
                    </p>
                  )}
                </div>
              ))}
            </div>

            <div className="mq-inperson-whisper">
              🤫 በስልክ አትላከው — ቡና ወይም ስብሰባ ላይ ፊት ለፊት አንብብላቸው!
              {spark ? ` (${spark.emoji} ${spark.microTip})` : ''}
            </div>

            {tableCode && (
              <div className="mq-brass-token" data-testid="mq-my-table-code">
                <div>
                  <p className="mq-brass-label">የጠረጴዛ ኮድህ</p>
                  <p className="mq-brass-hint">በአካል ስትገናኙ ከጓደኛህ ጋር ጠረጴዛውን ክፈቱ</p>
                </div>
                <span className="mq-brass-digits">{tableCode}</span>
              </div>
            )}

            {onProceedToTable && (
              <button
                type="button"
                className="mq-game-btn mq-game-btn-gold mq-letter-next-btn"
                onClick={onProceedToTable}
                data-testid="mq-proceed-to-table-btn"
              >
                <span>ወደ የቤተሰብ ጠረጴዛ ሂድ</span>
                <ArrowRight size={17} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}
