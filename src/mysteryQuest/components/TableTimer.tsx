import { memo, useCallback, useEffect, useState } from 'react'
import { Pause, Play, RotateCcw } from 'lucide-react'

const TIMER_DEFAULT_SECONDS = 5 * 60

function formatTimerClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds))
  const m = Math.floor(safe / 60)
  const s = safe % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

type TableTimerProps = {
  sessionId: string
}

export const TableTimer = memo(function TableTimer({ sessionId }: TableTimerProps) {
  const [seconds, setSeconds] = useState(TIMER_DEFAULT_SECONDS)
  const [running, setRunning] = useState(false)

  useEffect(() => {
    setRunning(false)
    setSeconds(TIMER_DEFAULT_SECONDS)
  }, [sessionId])

  useEffect(() => {
    if (!running) return
    const id = window.setInterval(() => {
      setSeconds((prev) => {
        if (prev <= 1) {
          setRunning(false)
          return 0
        }
        return prev - 1
      })
    }, 1000)
    return () => window.clearInterval(id)
  }, [running])

  const handleToggle = useCallback(() => {
    setRunning((prev) => !prev)
  }, [])

  const handleReset = useCallback(() => {
    setRunning(false)
    setSeconds(TIMER_DEFAULT_SECONDS)
  }, [])

  return (
    <div className="mq-mini-timer" data-testid="mq-timer-clock">
      <span>{formatTimerClock(seconds)}</span>
      <button
        type="button"
        className="mq-mini-btn"
        onClick={handleToggle}
        aria-label={running ? 'አቁም' : 'ጀምር'}
        data-testid="mq-timer-toggle"
      >
        {running ? <Pause size={14} /> : <Play size={14} />}
      </button>
      <button
        type="button"
        className="mq-mini-btn"
        onClick={handleReset}
        aria-label="ዳግም አስጀምር"
      >
        <RotateCcw size={13} />
      </button>
    </div>
  )
})
