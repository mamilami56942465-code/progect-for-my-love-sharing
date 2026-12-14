/**
 * Lightweight, zero-dependency Web Audio API tabletop sound effects for Family Mystery Quest.
 * Safe in SSR/jsdom/headless browsers and respects user mute preference.
 */

const SOUND_PREF_KEY = 'mq_sound_enabled_v1'

let audioCtx: AudioContext | null = null

export function readSoundEnabled(): boolean {
  try {
    const raw = localStorage.getItem(SOUND_PREF_KEY)
    return raw === null ? true : raw === 'true'
  } catch {
    return true
  }
}

export function saveSoundEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(SOUND_PREF_KEY, String(enabled))
  } catch {
    // Ignore storage restriction
  }
}

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null
  try {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctor) return null
    if (!audioCtx) {
      audioCtx = new Ctor()
    }
    if (audioCtx.state === 'suspended') {
      void audioCtx.resume().catch(() => {})
    }
    return audioCtx
  } catch {
    return null
  }
}

function playTone(
  ctx: AudioContext,
  freq: number,
  startOffsetSec: number,
  durationSec: number,
  volume: number,
  type: OscillatorType = 'sine',
) {
  const now = ctx.currentTime + startOffsetSec
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(freq, now)
  gain.gain.setValueAtTime(0.0001, now)
  gain.gain.exponentialRampToValueAtTime(volume, now + 0.018)
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec)
  osc.connect(gain)
  gain.connect(ctx.destination)
  osc.start(now)
  osc.stop(now + durationSec + 0.02)
}

export function playHotspotPing(enabled: boolean): void {
  if (!enabled) return
  const ctx = getAudioContext()
  if (!ctx) return
  playTone(ctx, 587.33, 0, 0.16, 0.055, 'triangle')
  playTone(ctx, 880, 0.05, 0.2, 0.04, 'sine')
}

export function playCardFlipSound(enabled: boolean): void {
  if (!enabled) return
  const ctx = getAudioContext()
  if (!ctx) return
  playTone(ctx, 392, 0, 0.11, 0.045, 'triangle')
  playTone(ctx, 523.25, 0.04, 0.14, 0.035, 'sine')
}

export function playWaxSealSound(enabled: boolean): void {
  if (!enabled) return
  const ctx = getAudioContext()
  if (!ctx) return
  // Warm subtle seal crack followed by golden pentatonic chime
  playTone(ctx, 220, 0, 0.07, 0.07, 'triangle')
  playTone(ctx, 440, 0.06, 0.22, 0.055, 'sine')
  playTone(ctx, 554.37, 0.13, 0.26, 0.05, 'sine')
  playTone(ctx, 659.25, 0.21, 0.34, 0.045, 'sine')
}

export function playTableUnlockChord(enabled: boolean): void {
  if (!enabled) return
  const ctx = getAudioContext()
  if (!ctx) return
  // Warm fellowship chord (C - D - E - G - A pentatonic warmth)
  playTone(ctx, 293.66, 0, 0.36, 0.055, 'triangle')
  playTone(ctx, 369.99, 0.07, 0.36, 0.05, 'sine')
  playTone(ctx, 440, 0.14, 0.42, 0.055, 'sine')
  playTone(ctx, 587.33, 0.22, 0.5, 0.05, 'sine')
}

export function playTruthRevealChime(enabled: boolean): void {
  if (!enabled) return
  const ctx = getAudioContext()
  if (!ctx) return
  const notes = [329.63, 392.0, 493.88, 587.33, 659.25]
  notes.forEach((freq, idx) => {
    playTone(ctx, freq, idx * 0.085, 0.45, 0.055, idx === 0 ? 'triangle' : 'sine')
  })
}

export function playSuspenseBuild(enabled: boolean): void {
  if (!enabled) return
  const ctx = getAudioContext()
  if (!ctx) return
  // Low mysterious swell leading into a discovery or truth reveal
  playTone(ctx, 196.0, 0, 0.42, 0.04, 'sine')
  playTone(ctx, 246.94, 0.14, 0.4, 0.038, 'triangle')
  playTone(ctx, 293.66, 0.28, 0.44, 0.042, 'sine')
}

export function playPieceLockSound(enabled: boolean): void {
  if (!enabled) return
  const ctx = getAudioContext()
  if (!ctx) return
  // Tactile brass lock-in chime when a family member's mystery piece clicks onto the board
  playTone(ctx, 440.0, 0, 0.09, 0.05, 'triangle')
  playTone(ctx, 659.25, 0.055, 0.18, 0.048, 'sine')
}
