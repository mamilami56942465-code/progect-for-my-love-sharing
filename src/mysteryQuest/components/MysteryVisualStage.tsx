import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { Compass, Eye, MapPin, Package, Sparkles, User, X } from 'lucide-react'
import campusNightImg from '../../assets/images/mq_scene_campus_night_1797235715553.jpg'
import biblicalLanternImg from '../../assets/images/mq_scene_biblical_lantern_1797235717295.jpg'
import bunaFellowshipImg from '../../assets/images/mq_scene_buna_fellowship_1797235719273.jpg'
import {
  computeHotspotPositions,
  pickSceneTheme,
  type GameSceneTheme,
} from '../gameFlow'
import { playHotspotPing } from '../gameAudio'
import type { SpotlightStep } from '../questGuide'
import type { MysteryCategory, MysteryInvestigationLead } from '../types'
import { SpotlightBeacon } from './SpotlightBeacon'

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
  suspect: 'ሰው',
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
  spotlightStep?: SpotlightStep | null
  onDismissSpotlight?: () => void
  hotspotSpotlightRef?: RefObject<HTMLButtonElement | null>
}

type Ember = {
  x: number
  y: number
  r: number
  vx: number
  vy: number
  alpha: number
  phase: number
}

export function getSceneImageForCategory(category?: MysteryCategory | null): string {
  return SCENE_ASSETS[pickSceneTheme(category)].src
}

export function MysteryVisualStage({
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
  spotlightStep = null,
  onDismissSpotlight,
  hotspotSpotlightRef,
}: MysteryVisualStageProps) {
  const theme = overrideTheme ?? pickSceneTheme(category)
  const asset = SCENE_ASSETS[theme]
  const [imgFailed, setImgFailed] = useState(false)
  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(null)
  const [inspectedIds, setInspectedIds] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(initialInspectedIds.map((id) => [id, true])),
  )
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  const hotspots = useMemo(() => computeHotspotPositions(leads.length), [leads.length])
  const selectedLead = useMemo(
    () => leads.find((l) => l.id === selectedLeadId) ?? null,
    [leads, selectedLeadId],
  )
  const inspectedCount = Object.keys(inspectedIds).length
  const isHotspotTourActive = spotlightStep?.targetId === 'hotspot-0'

  // Lightweight 2D animated floating lantern embers (pauses for prefers-reduced-motion)
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || typeof window === 'undefined') return
    const reduced =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduced) return

    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let rafId = 0
    let width = 640
    let height = 360

    const syncSize = () => {
      const rect = canvas.getBoundingClientRect()
      if (rect.width > 0 && rect.height > 0) {
        width = Math.round(rect.width)
        height = Math.round(rect.height)
        canvas.width = width
        canvas.height = height
      }
    }
    syncSize()

    const embers: Ember[] = Array.from({ length: 18 }, (_, i) => ({
      x: ((i * 97) % 100) / 100 * width,
      y: ((i * 53) % 100) / 100 * height,
      r: 1.4 + (i % 3) * 0.9,
      vx: ((i % 5) - 2) * 0.08,
      vy: -(0.16 + (i % 4) * 0.07),
      alpha: 0.25 + (i % 4) * 0.14,
      phase: i * 0.9,
    }))

    let tick = 0
    const render = () => {
      tick += 0.025
      ctx.clearRect(0, 0, width, height)

      // Subtle warm lantern glow breath near center
      const glowR = Math.min(width, height) * (0.34 + Math.sin(tick * 1.4) * 0.02)
      const grad = ctx.createRadialGradient(
        width * 0.52,
        height * 0.58,
        4,
        width * 0.52,
        height * 0.58,
        glowR,
      )
      grad.addColorStop(0, 'rgba(244, 198, 99, 0.16)')
      grad.addColorStop(1, 'rgba(244, 198, 99, 0)')
      ctx.fillStyle = grad
      ctx.fillRect(0, 0, width, height)

      for (const e of embers) {
        e.x += e.vx + Math.sin(tick + e.phase) * 0.14
        e.y += e.vy
        if (e.y < -8) {
          e.y = height + 8
          e.x = (e.x + width * 0.37) % width
        }
        if (e.x < -8) e.x = width + 8
        if (e.x > width + 8) e.x = -8

        const twinkle = Math.max(0.12, e.alpha + Math.sin(tick * 2.1 + e.phase) * 0.18)
        ctx.beginPath()
        ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2)
        ctx.fillStyle = `rgba(255, 224, 146, ${twinkle.toFixed(2)})`
        ctx.fill()
      }

      rafId = window.requestAnimationFrame(render)
    }

    rafId = window.requestAnimationFrame(render)
    window.addEventListener('resize', syncSize)
    return () => {
      window.cancelAnimationFrame(rafId)
      window.removeEventListener('resize', syncSize)
    }
  }, [theme])

  const handleInspectLead = (lead: MysteryInvestigationLead) => {
    playHotspotPing(soundEnabled)
    setSelectedLeadId((prev) => (prev === lead.id ? null : lead.id))
    setInspectedIds((prev) => ({ ...prev, [lead.id]: true }))
    onInspectLead?.(lead.id)
  }

  return (
    <section className="mq-stage-shell" data-testid="mq-visual-stage" aria-label="የሚስጥሩ ታሪክና ምስል">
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

        <canvas ref={canvasRef} className="mq-stage-canvas" aria-hidden="true" />
        <div className="mq-stage-scrim" aria-hidden="true" />

        {/* Interactive glowing story hotspots pinned onto the 2D scene */}
        {leads.length > 0 && (
          <div className="mq-hotspots-layer" aria-label="ምስሉ ላይ ያሉ ፍንጮች">
            {leads.map((lead, idx) => {
              const pos = hotspots[idx] ?? { xPct: 50, yPct: 50 }
              const isSelected = selectedLeadId === lead.id
              const isSeen = Boolean(inspectedIds[lead.id])
              const isTourTarget = isHotspotTourActive && idx === 0
              return (
                <button
                  key={lead.id}
                  ref={idx === 0 ? hotspotSpotlightRef : undefined}
                  type="button"
                  className={`mq-hotspot ${isSelected ? 'mq-hotspot-active' : ''} ${
                    isSeen ? 'mq-hotspot-seen' : ''
                  } ${isTourTarget ? 'mq-tour-target-active' : ''}`}
                  style={{ left: `${pos.xPct}%`, top: `${pos.yPct}%` }}
                  aria-label={`መርምር፡ ${lead.name}`}
                  aria-pressed={isSelected}
                  data-testid={`mq-hotspot-${idx}`}
                  onClick={() => handleInspectLead(lead)}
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

        {/* Bottom title & scene hint bar anchored inside the 2D frame */}
        <div className="mq-stage-caption">
          <p className="mq-stage-setting">
            <Compass size={14} aria-hidden="true" />
            <span>{setting}</span>
          </p>
          <h2 className="mq-stage-title">{title}</h2>
          {leads.length > 0 && (
            <p className="mq-stage-tip">
              <Eye size={14} aria-hidden="true" />
              <span>ነጥቦቹን ንካ ({inspectedCount}/{leads.length})</span>
            </p>
          )}
        </div>
      </div>

      {onDismissSpotlight && (
        <SpotlightBeacon
          step={spotlightStep}
          targetId="hotspot-0"
          direction="up"
          onDismiss={onDismissSpotlight}
        />
      )}

      {/* Magnifying-glass popup when a hotspot is tapped */}
      {selectedLead && (
        <div className="mq-inspect-card" role="region" aria-live="polite" data-testid="mq-inspect-card">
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

      {/* Concise Story Hook + Central Question */}
      <div className="mq-story-panel" data-testid="mq-story-card">
        <p className="mq-story-prose">{briefing}</p>
        <div className="mq-central-question">
          <span className="mq-central-q-label">ዋናው ጥያቄ</span>
          <p className="mq-central-q-text">{centralQuestion}</p>
        </div>
      </div>
    </section>
  )
}
