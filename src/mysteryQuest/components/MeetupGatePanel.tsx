import { memo, useState, type RefObject } from 'react'
import { ArrowRight, Compass, KeyRound, Unlock, Users } from 'lucide-react'
import { verifyTableHandshakeCodes } from '../engine'

type MeetupGatePanelProps = {
  sessionId: string
  familyName: string
  isTableUnlocked: boolean
  canFacilitate: boolean
  hasStageAdvancer: boolean
  viewerMemberId: string | null
  myTableCode: string | null
  participantMemberIds: string[]
  busyAction: string | null
  showGatePanel: boolean
  onToggleGatePanel: () => void
  onEnterTable: () => void
  onUnlockAsFacilitator: () => Promise<void>
  onUnlockWithHandshake: () => Promise<void>
  onPing: () => void
  gateSectionRef?: RefObject<HTMLElement | null>
}

export const MeetupGatePanel = memo(function MeetupGatePanel({
  sessionId,
  familyName,
  isTableUnlocked,
  canFacilitate,
  hasStageAdvancer,
  viewerMemberId,
  myTableCode,
  participantMemberIds,
  busyAction,
  showGatePanel,
  onToggleGatePanel,
  onEnterTable,
  onUnlockAsFacilitator,
  onUnlockWithHandshake,
  onPing,
  gateSectionRef,
}: MeetupGatePanelProps) {
  const [codeOneInput, setCodeOneInput] = useState<string | null>(null)
  const [codeTwo, setCodeTwo] = useState('')
  const [gateError, setGateError] = useState<string | null>(null)

  const effectiveCodeOne = codeOneInput ?? myTableCode ?? ''

  const handleHandshakeSubmit = async () => {
    setGateError(null)
    const verified = verifyTableHandshakeCodes({
      sessionId,
      participantMemberIds,
      enteredCodes: [effectiveCodeOne, codeTwo],
      viewerMemberId,
    })
    if (!verified.valid) {
      setGateError(
        verified.reason ??
          'ሁለት የተለያዩ የቤተሰብ አባላት ባለ 2 አሃዝ ኮዶችን ያስገቡ (በአካል ጎን ለጎን ስትቀመጡ)።',
      )
      return
    }
    try {
      await onUnlockWithHandshake()
    } catch (err) {
      setGateError(err instanceof Error ? err.message : 'ጠረጴዛውን መክፈት አልተቻለም።')
    }
  }

  const handleFacilitatorClick = async () => {
    setGateError(null)
    try {
      await onUnlockAsFacilitator()
    } catch (err) {
      setGateError(err instanceof Error ? err.message : 'ጠረጴዛውን መክፈት አልተቻለም።')
    }
  }

  return (
    <section className="mq-meetup-door" ref={gateSectionRef} data-testid="mq-meetup-door">
      {isTableUnlocked ? (
        <div className="mq-meetup-open-row">
          <div>
            <p className="mq-meetup-kicker">
              <Unlock size={14} /> ጠረጴዛው ተከፍቷል
            </p>
            <h3 className="mq-meetup-title">አሁን ከ{familyName} ጋር ፍንጮችን አገናኙ!</h3>
          </div>
          <button
            type="button"
            className="mq-game-btn mq-game-btn-gold"
            onClick={() => {
              onPing()
              onEnterTable()
            }}
            data-testid="mq-enter-table-btn"
          >
            <span>ወደ የቤተሰብ ጠረጴዛ ቀጥል</span>
            <ArrowRight size={17} aria-hidden="true" />
          </button>
        </div>
      ) : (
        <>
          <div className="mq-meetup-open-row">
            <div>
              <p className="mq-meetup-kicker">
                <Compass size={14} /> ደረጃ 2 · ቡና ላይ መገናኘት
              </p>
              <h3 className="mq-meetup-title">ቡና ላይ ተሰባስባችኋል? ጠረጴዛውን ክፈቱ</h3>
              <p className="mq-meetup-desc">
                ጨዋታው ሕያው የሚሆነው ሰዎች በአካል አንድ ላይ ሲቀመጡ ብቻ ነው። የአባል ኮዶችን ወይም የወላጅ ንኪ ተጠቀሙ።
              </p>
            </div>
            <button
              type="button"
              className="mq-game-btn mq-game-btn-gold"
              onClick={() => {
                onPing()
                setGateError(null)
                onToggleGatePanel()
              }}
              data-testid="mq-open-gate-btn"
            >
              <Unlock size={17} aria-hidden="true" />
              <span>{showGatePanel ? 'በሩን ዝጋ' : 'ጠረጴዛውን ክፈት'}</span>
            </button>
          </div>

          {showGatePanel && (
            <div className="mq-gate-panel" data-testid="mq-gate-panel">
              {canFacilitate && hasStageAdvancer && (
                <div className="mq-gate-option">
                  <h4 className="mq-gate-option-title">
                    <Users size={15} /> በወላጅ ወይም መሪ አንድ ንኪ
                  </h4>
                  <p className="mq-gate-option-sub">
                    ሁላችሁም በአካል ከተሰባሰባችሁ በአንድ ንኪ የቤተሰብ ጠረጴዛውን ክፈቱ።
                  </p>
                  <div>
                    <button
                      type="button"
                      className="mq-game-btn mq-game-btn-gold"
                      disabled={busyAction !== null}
                      onClick={() => void handleFacilitatorClick()}
                      data-testid="mq-facilitator-unlock-btn"
                    >
                      <Unlock size={17} />
                      <span>
                        {busyAction === 'unlock-table' ? 'እየከፈተ ነው...' : 'አሁን ጠረጴዛውን ክፈት'}
                      </span>
                    </button>
                  </div>
                </div>
              )}

              {hasStageAdvancer && (
                <div className="mq-gate-option">
                  <h4 className="mq-gate-option-title">
                    <KeyRound size={15} /> ወይም በ2 ጓደኞች ኮድ ክፈቱ
                  </h4>
                  <div className="mq-handshake-inputs">
                    <label className="mq-code-field">
                      <span>የአንተ ኮድ</span>
                      <input
                        type="text"
                        className="mq-input"
                        inputMode="numeric"
                        maxLength={4}
                        value={effectiveCodeOne}
                        onChange={(e) => setCodeOneInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                        placeholder="12"
                        data-testid="mq-code-one-input"
                      />
                    </label>
                    <span className="mq-plus-sign">+</span>
                    <label className="mq-code-field">
                      <span>የጓደኛህ ኮድ</span>
                      <input
                        type="text"
                        className="mq-input"
                        inputMode="numeric"
                        maxLength={4}
                        value={codeTwo}
                        onChange={(e) => setCodeTwo(e.target.value.replace(/\D/g, '').slice(0, 4))}
                        placeholder="45"
                        data-testid="mq-code-two-input"
                      />
                    </label>
                  </div>

                  {gateError && (
                    <p className="mq-gate-error" role="alert">
                      {gateError}
                    </p>
                  )}

                  <div>
                    <button
                      type="button"
                      className="mq-game-btn mq-game-btn-emerald"
                      disabled={busyAction !== null}
                      onClick={() => void handleHandshakeSubmit()}
                      data-testid="mq-handshake-submit-btn"
                    >
                      <KeyRound size={17} />
                      <span>{busyAction === 'unlock-handshake' ? 'እያረጋገጠ...' : 'በኮድ ክፈት'}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </section>
  )
})
