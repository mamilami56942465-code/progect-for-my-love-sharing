import { memo, useMemo, useState } from 'react'
import { Compass, MapPin, Package, Sparkles, User, X } from 'lucide-react'
import campusNightImg from '../../assets/images/mq_scene_campus_night_1797235715553.jpg'
import biblicalLanternImg from '../../assets/images/mq_scene_biblical_lantern_1797235717295.jpg'
import bunaFellowshipImg from '../../assets/images/mq_scene_buna_fellowship_1797235719273.jpg'
import { playHotspotPing } from '../gameAudio'
import {
  computeHotspotPositions,
  pickSceneTheme,
  type GameSceneTheme,
} from '../gameFlow'
import type { MysteryCategory, MysteryInvestigationLead } from '../types'

const SCENE_ASSETS: Record<GameSceneTheme, { src: string; alt: string }> = {
  campus: {
    src: campusNightImg,
    alt: 'የጊቢ የምሽት ሕብረት ክፍልና የፋኖስ መብራት',
  },
  biblical: {
    src: biblicalLanternImg,
    alt: 'የጥንት የድንጋይ ቅጥርና የመብራት ጥቅልል',
  },
  buna: {
    src: bunaFellowshipImg,
    alt: 'የኢትዮጵያ የቡና ሕብረት ጠረጴዛ',
  },
}

const LEAD_KIND_AM: Record<MysteryInvestigationLead['kind'], string> = {
  suspect: 'ተጠርጣሪ',
  location: 'ቦታ',
  object: 'ዕቃ',
  event: 'ክስተት',
}

type MysteryVisualStageProps = {
  category: MysteryCategory
  title: string
  setting: string
  briefing: string
  centralQuestion: string
  leads: MysteryInvestigationLead[]
  soundEnabled: boolean
  overrideTheme?: GameSceneTheme
  initialInspectedIds?: string[]
  onInspectLead?: (leadId: string) => void
}

export function getSceneImageForCategory(category?: MysteryCategory | null): string {
  return SCENE_ASSETS[pickSceneTheme(category)].src
}

export const MysteryVisualStage = memo(function MysteryVisualStage({
  category,
  title,
  setting,
  briefing,
  centralQuestion,
  leads,
  soundEnabled,
  overrideTheme,
  initialInspectedIds = [],
  onInspectLead,
}: MysteryVisualStageProps) {
  const theme = overrideTheme ?? pickSceneTheme(category)
  const asset = SCENE_ASSETS[theme]
  const [imgFailed, setImgFailed] = useState(false)
  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(null)
  const [inspectedIds, setInspectedIds] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(initialInspectedIds.map((id) => [id, true])),
  )

  const hotspots = useMemo(() => computeHotspotPositions(leads.length), [leads.length])
  const selectedLead = leads.find((l) => l.id === selectedLeadId) ?? null
  const inspectedCount = leads.filter((l) => Boolean(inspectedIds[l.id])).length

  const handleTapHotspot = (lead: MysteryInvestigationLead) => {
    playHotspotPing(soundEnabled)
    setSelectedLeadId((prev) => (prev === lead.id ? null : lead.id))
    setInspectedIds((prev) => ({ ...prev, [lead.id]: true }))
    onInspectLead?.(lead.id)
  }

  return (
    <section
      className="mq-stage-shell"
      data-testid="mq-visual-stage"
      aria-label="የሚስጥሩ ምስል እና ፍንጮች"
    >
      <div className="mq-stage-viewport">
        {!imgFailed ? (
          <img
            src={asset.src}
            alt={asset.alt}
            referrerPolicy="no-referrer"
            className="mq-stage-img"
            onError={() => setImgFailed(true)}
          />
        ) : (
          <div className="mq-stage-fallback" aria-hidden="true" />
        )}
        <div className="mq-stage-scrim" aria-hidden="true" />

        {leads.length > 0 && (
          <div className="mq-hotspots-layer" aria-label="ምስሉ ላይ ያሉ ፍንጮች">
            {leads.map((lead, idx) => {
              const pos = hotspots[idx] ?? { xPct: 50, yPct: 36 }
              const isSelected = selectedLeadId === lead.id
              const isSeen = Boolean(inspectedIds[lead.id])
              return (
                <button
                  key={lead.id}
                  type="button"
                  className={`mq-hotspot ${isSelected ? 'mq-hotspot-active' : ''} ${
                    isSeen ? 'mq-hotspot-seen' : ''
                  }`}
                  style={{ left: `${pos.xPct}%`, top: `${pos.yPct}%` }}
                  aria-label={`መርምር፡ ${lead.name}`}
                  aria-pressed={isSelected}
                  data-testid={`mq-hotspot-${idx}`}
                  onClick={() => handleTapHotspot(lead)}
                >
                  <span className="mq-hotspot-ring" aria-hidden="true" />
                  <span className="mq-hotspot-core">
                    {lead.kind === 'suspect' ? (
                      <User size={15} aria-hidden="true" />
                    ) : lead.kind === 'location' ? (
                      <MapPin size={15} aria-hidden="true" />
                    ) : lead.kind === 'object' ? (
                      <Package size={15} aria-hidden="true" />
                    ) : (
                      <Sparkles size={15} aria-hidden="true" />
                    )}
                  </span>
                </button>
              )
            })}
          </div>
        )}

        <div className="mq-stage-caption">
          <p className="mq-stage-setting">
            <Compass size={13} aria-hidden="true" />
            <span>{setting}</span>
          </p>
          <h2 className="mq-stage-title">{title}</h2>
          {leads.length > 0 && (
            <p className="mq-stage-tip">
              <span>
                ምስሉ ላይ የሚያበሩትን ነጥቦች ንካ ({inspectedCount}/{leads.length})
              </span>
            </p>
          )}
        </div>
      </div>

      {selectedLead && (
        <div
          className="mq-inspect-card"
          role="region"
          aria-live="polite"
          data-testid="mq-inspect-card"
        >
          <div className="mq-inspect-head">
            <div>
              <span className="mq-inspect-kind">{LEAD_KIND_AM[selectedLead.kind]}</span>
              <h3 className="mq-inspect-name">{selectedLead.name}</h3>
            </div>
            <button
              type="button"
              className="mq-icon-close"
              aria-label="ዝጋ"
              onClick={() => setSelectedLeadId(null)}
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
          <p className="mq-inspect-body">{selectedLead.summary}</p>
        </div>
      )}

      <div className="mq-story-panel" data-testid="mq-story-card">
        <p className="mq-story-prose">{briefing}</p>
        <div className="mq-central-question">
          <span className="mq-central-q-label">ዋናው ጥያቄ</span>
          <p className="mq-central-q-text">{centralQuestion}</p>
        </div>
      </div>
    </section>
  )
})
