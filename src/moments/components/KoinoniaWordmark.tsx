import { type CSSProperties, type PointerEvent, useCallback, useId, useRef, useState } from 'react'

export type KoinoniaVariant = 'light' | 'dark'
export type KoinoniaSize = 'sm' | 'md' | 'lg'

interface KoinoniaMarkProps {
  variant?: KoinoniaVariant
  size?: number
  /** Renders the layered emerald-enamel seal rim trace when placed inside a badge. */
  framed?: boolean
  className?: string
}

/**
 * Sculptural single-letter monogram seal for Koinonia.
 * Features a variable-axis Fraunces italic "K" paired with a continuous
 * hairline gold perimeter trace hugging the rounded-square bevel.
 */
export function KoinoniaMark({
  variant = 'dark',
  size = 24,
  framed = false,
  className = '',
}: KoinoniaMarkProps) {
  const uid = useId().replace(/:/g, '')
  const rimId = `kn3-rim-${uid}`

  return (
    <span
      className={`kn3-seal-inner is-${variant} ${framed ? 'is-framed' : ''} ${className}`.trim()}
      aria-hidden="true"
    >
      {framed ? (
        <svg
          className="kn3-seal-rim"
          viewBox="0 0 44 44"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={rimId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#fff3cf" stopOpacity="0.95" />
              <stop offset="45%" stopColor="#e5a648" stopOpacity="0.9" />
              <stop offset="100%" stopColor="#c76e18" stopOpacity="0.2" />
            </linearGradient>
          </defs>
          {/* Quiet static hairline bezel */}
          <rect
            x="1.25"
            y="1.25"
            width="41.5"
            height="41.5"
            rx="11"
            stroke="rgba(243, 201, 124, 0.2)"
            strokeWidth="1"
          />
          {/* Traveling champagne-gold light trace */}
          <rect
            className="kn3-seal-trace"
            x="1.25"
            y="1.25"
            width="41.5"
            height="41.5"
            rx="11"
            pathLength="100"
            stroke={`url(#${rimId})`}
            strokeWidth="1.35"
            strokeLinecap="round"
          />
        </svg>
      ) : null}

      <span
        className={`kn3-monogram-glyph is-${variant}`}
        style={{ fontSize: `${Math.round(size * 1.12)}px` }}
      >
        K
      </span>
    </span>
  )
}

const LETTERS = Array.from('Koinonia')

/** Outer tapered variable-width calligrapher's brush body */
const STROKE_BODY =
  'M3 11.4C46 5.0 112 2.8 166 4.4C185 4.9 199 3.7 207 1.4C196 7.0 176 8.8 150 7.9C105 6.3 48 8.3 4 13.0C2.2 13.2 1.8 11.7 3 11.4Z'

/** Centerline Bézier guide for the traveling fountain-pen nib glint */
const STROKE_GUIDE =
  'M3 12.1C47 6.5 113 4.5 166 5.9C185 6.4 198 5.2 206.5 1.8'

interface KoinoniaWordmarkProps {
  variant?: KoinoniaVariant
  size?: KoinoniaSize
  showFlourish?: boolean
  showMark?: boolean
  subtitle?: string
  /** Plays the full variable-axis calligraphic entrance on mount. */
  animate?: boolean
  /** Enables the ambient variable-axis gold ink wave and foil sheen. */
  shimmer?: boolean
  /** Enables subtle cursor-tracking 3D perspective tilt on fine pointers. */
  interactive?: boolean
  /** Optional click pulse key to trigger an ink ripple without unmounting. */
  pulseKey?: number
  className?: string
}

/**
 * Koinonia Kinetic Identity — Apex Studio Craft:
 * 1. Live Fraunces variable-axis morphing (wght, SOFT, WONK) + optical blur-to-sharp
 *    focus pull dipped in molten copper-gold curing into deep forest / ivory ink.
 * 2. Tapered SVG calligrapher brush stroke with a synchronous traveling fountain-pen
 *    nib spark riding the exact Bézier centerline via SVG animateMotion.
 * 3. SVG-clipped champagne-gold foil ribbon gliding across the cured stroke.
 * 4. Optional fine-pointer 3D tilt field + cursor-reactive golden horizon hairline.
 */
export function KoinoniaWordmark({
  variant = 'light',
  size = 'md',
  showFlourish = true,
  subtitle,
  animate = true,
  shimmer = true,
  interactive = false,
  className = '',
}: KoinoniaWordmarkProps) {
  const uid = useId().replace(/:/g, '')
  const gradId = `kn3-ink-${uid}`
  const clipId = `kn3-clip-${uid}`
  const sheenId = `kn3-sheen-${uid}`
  const nibId = `kn3-nib-${uid}`
  const guideId = `kn3-guide-${uid}`

  const rootRef = useRef<HTMLSpanElement | null>(null)
  const [tilt, setTilt] = useState<{ rx: number; ry: number; lx: number; active: boolean }>({
    rx: 0,
    ry: 0,
    lx: 50,
    active: false,
  })

  const handlePointerMove = useCallback(
    (e: PointerEvent<HTMLSpanElement>) => {
      if (!interactive || e.pointerType === 'touch') return
      const el = rootRef.current
      if (!el) return
      const r = el.getBoundingClientRect()
      if (r.width === 0 || r.height === 0) return
      const nx = (e.clientX - r.left) / r.width // 0..1
      const ny = (e.clientY - r.top) / r.height // 0..1
      const ry = (nx - 0.5) * 11 // -5.5..+5.5 deg
      const rx = (0.5 - ny) * 9 // -4.5..+4.5 deg
      setTilt({ rx, ry, lx: Math.max(0, Math.min(100, nx * 100)), active: true })
    },
    [interactive],
  )

  const handlePointerLeave = useCallback(() => {
    if (!interactive) return
    setTilt({ rx: 0, ry: 0, lx: 50, active: false })
  }, [interactive])

  const tiltStyle: CSSProperties | undefined = interactive
    ? ({
        '--kn3-rx': `${tilt.rx.toFixed(2)}deg`,
        '--kn3-ry': `${tilt.ry.toFixed(2)}deg`,
        '--kn3-lx': `${tilt.lx.toFixed(1)}%`,
      } as CSSProperties)
    : undefined

  return (
    <span
      ref={rootRef}
      className={`kn3-wordmark is-${variant} is-${size} ${animate ? 'is-animated' : ''} ${shimmer ? 'has-shimmer' : ''} ${interactive ? 'is-interactive' : ''} ${tilt.active ? 'is-tilted' : ''} ${className}`.trim()}
      style={tiltStyle}
      aria-label="Koinonia"
      onPointerMove={interactive ? handlePointerMove : undefined}
      onPointerLeave={interactive ? handlePointerLeave : undefined}
    >
      <span className="kn3-stage" aria-hidden="true">
        <span className="kn3-script">
          {LETTERS.map((ch, idx) => (
            <span
              key={idx}
              className={`kn3-char ${idx === 0 ? 'kn3-lead' : ''}`.trim()}
              style={{ '--i': idx } as CSSProperties}
            >
              <span className="kn3-char-morph">{ch}</span>
            </span>
          ))}
        </span>

        {showFlourish ? (
          <span className="kn3-stroke-wrap">
            <svg
              className="kn3-stroke"
              viewBox="0 0 214 16"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              preserveAspectRatio="none"
            >
              <defs>
                <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="0%">
                  {variant === 'dark' ? (
                    <>
                      <stop offset="0%" stopColor="#d9933c" />
                      <stop offset="50%" stopColor="#f8d892" />
                      <stop offset="100%" stopColor="#e2a148" />
                    </>
                  ) : (
                    <>
                      <stop offset="0%" stopColor="#9d4d0e" />
                      <stop offset="46%" stopColor="#e28322" />
                      <stop offset="76%" stopColor="#f0ad4d" />
                      <stop offset="100%" stopColor="#b15611" />
                    </>
                  )}
                </linearGradient>

                <clipPath id={clipId}>
                  <path d={STROKE_BODY} />
                </clipPath>

                <linearGradient id={sheenId} x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#fffbf0" stopOpacity="0" />
                  <stop offset="50%" stopColor="#fffbf0" stopOpacity="0.96" />
                  <stop offset="100%" stopColor="#fffbf0" stopOpacity="0" />
                </linearGradient>

                <radialGradient id={nibId} cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#fffaf0" stopOpacity="1" />
                  <stop offset="38%" stopColor={variant === 'dark' ? '#f7d17e' : '#f1a942'} stopOpacity="0.95" />
                  <stop offset="100%" stopColor="#c86d1a" stopOpacity="0" />
                </radialGradient>

                <path id={guideId} d={STROKE_GUIDE} />
              </defs>

              <g clipPath={`url(#${clipId})`}>
                <rect x="0" y="0" width="214" height="16" fill={`url(#${gradId})`} />
                {shimmer ? (
                  <rect
                    className="kn3-stroke-sheen-bar"
                    x="0"
                    y="-4"
                    width="58"
                    height="24"
                    fill={`url(#${sheenId})`}
                  />
                ) : null}
              </g>

              {/* Delicate traveling fountain-pen nib spark synchronized with ink draw */}
              {animate ? (
                <g className="kn3-nib-group">
                  <circle r="5.5" fill={`url(#${nibId})`}>
                    <animateMotion
                      dur="0.62s"
                      begin="0.24s"
                      fill="freeze"
                      calcMode="spline"
                      keySplines="0.22 1 0.36 1"
                      keyTimes="0;1"
                    >
                      <mpath href={`#${guideId}`} />
                    </animateMotion>
                    <animate
                      attributeName="opacity"
                      values="0;1;1;0"
                      keyTimes="0;0.14;0.84;1"
                      dur="0.68s"
                      begin="0.22s"
                      fill="freeze"
                    />
                    <animate
                      attributeName="r"
                      values="2.5;6.2;4.8;0.5"
                      keyTimes="0;0.2;0.82;1"
                      dur="0.68s"
                      begin="0.22s"
                      fill="freeze"
                    />
                  </circle>
                </g>
              ) : null}
            </svg>

            {/* Quiet expanding calligraphic ink ripple triggered on tap/click replay */}
            {animate ? <span className="kn3-ripple-line" /> : null}
          </span>
        ) : null}

        {subtitle ? (
          <span className="kn3-sub-row">
            <span className="kn3-sub">{subtitle}</span>
            {interactive ? <span className="kn3-horizon" /> : null}
          </span>
        ) : null}
      </span>
    </span>
  )
}
