import { isSafeMediaUrl } from './mediaUtils'
import type { ClassicalTrack } from './classicalLibrary'

type SynthTimbre = 'piano' | 'krar-pad' | 'begena-flute' | 'bati-pulse' | 'worship-pad'

interface SynthScore {
  bpm: number
  waveform: OscillatorType
  cutoffHz: number
  /** Optional Ethiopian instrument voicing */
  style?: SynthTimbre
  /** Chord progression: bass root + upper arpeggio MIDI notes */
  chords: Array<{ bass: number; notes: number[] }>
  /** Optional singing melody MIDI notes aligned 2 beats per step (0 = rest) */
  melody?: number[]
  beatsPerChord: number
  /** Optional soft kebero-style percussion hit beats within each chord */
  pulseBeats?: number[]
}

const SCORES: Record<string, SynthScore> = {
  'canon-in-d': {
    bpm: 68,
    waveform: 'triangle',
    cutoffHz: 1450,
    beatsPerChord: 4,
    chords: [
      { bass: 50, notes: [62, 66, 69, 74] }, // D
      { bass: 45, notes: [61, 64, 69, 73] }, // A
      { bass: 47, notes: [59, 62, 66, 71] }, // Bm
      { bass: 42, notes: [57, 61, 66, 69] }, // F#m
      { bass: 43, notes: [59, 62, 67, 71] }, // G
      { bass: 38, notes: [57, 62, 66, 69] }, // D
      { bass: 43, notes: [59, 62, 67, 74] }, // G
      { bass: 45, notes: [61, 64, 69, 73] }, // A
    ],
    melody: [78, 76, 74, 73, 71, 69, 71, 73, 74, 73, 71, 69, 67, 66, 67, 69],
  },
  'clair-de-lune': {
    bpm: 56,
    waveform: 'sine',
    cutoffHz: 1200,
    beatsPerChord: 4,
    chords: [
      { bass: 49, notes: [61, 65, 68, 73] }, // Db maj7
      { bass: 44, notes: [60, 63, 68, 72] }, // Ab
      { bass: 46, notes: [61, 65, 68, 73] }, // Bbm7
      { bass: 42, notes: [61, 66, 70, 73] }, // Gb
      { bass: 41, notes: [60, 65, 68, 72] }, // Fm7
      { bass: 44, notes: [58, 63, 67, 70] }, // Eb / Ab
    ],
    melody: [77, 73, 75, 72, 73, 70, 73, 68, 72, 70, 68, 65],
  },
  'prelude-in-c': {
    bpm: 74,
    waveform: 'triangle',
    cutoffHz: 1600,
    beatsPerChord: 4,
    chords: [
      { bass: 48, notes: [60, 64, 67, 72] }, // C
      { bass: 48, notes: [62, 65, 69, 74] }, // Dm/C
      { bass: 47, notes: [62, 67, 71, 74] }, // G/B
      { bass: 48, notes: [60, 64, 67, 72] }, // C
      { bass: 45, notes: [60, 64, 69, 72] }, // Am
      { bass: 43, notes: [59, 62, 67, 71] }, // G
    ],
  },
  gymnopedie: {
    bpm: 54,
    waveform: 'sine',
    cutoffHz: 1100,
    beatsPerChord: 3,
    chords: [
      { bass: 43, notes: [59, 62, 66, 71] }, // Gmaj7
      { bass: 38, notes: [57, 61, 64, 69] }, // Dmaj7
      { bass: 43, notes: [59, 62, 66, 71] },
      { bass: 38, notes: [57, 61, 64, 69] },
      { bass: 40, notes: [59, 62, 67, 71] }, // Em7
      { bass: 45, notes: [61, 64, 69, 73] }, // A7
    ],
    melody: [78, 76, 74, 71, 73, 71, 69, 66, 71, 73, 74, 76],
  },
  'ode-to-joy': {
    bpm: 82,
    waveform: 'triangle',
    cutoffHz: 1350,
    beatsPerChord: 4,
    chords: [
      { bass: 48, notes: [60, 64, 67, 72] }, // C
      { bass: 43, notes: [59, 62, 67, 71] }, // G
      { bass: 48, notes: [60, 64, 67, 72] }, // C
      { bass: 41, notes: [60, 65, 69, 72] }, // F
      { bass: 48, notes: [60, 64, 67, 72] }, // C
      { bass: 43, notes: [59, 62, 67, 71] }, // G
    ],
    melody: [64, 64, 65, 67, 67, 65, 64, 62, 60, 60, 62, 64, 64, 62, 62, 0],
  },
  'adagio-grace': {
    bpm: 52,
    waveform: 'sine',
    cutoffHz: 1050,
    beatsPerChord: 4,
    chords: [
      { bass: 41, notes: [57, 60, 65, 69] }, // F
      { bass: 45, notes: [57, 60, 64, 69] }, // Am
      { bass: 46, notes: [58, 62, 65, 70] }, // Bb
      { bass: 48, notes: [60, 64, 67, 72] }, // C
      { bass: 46, notes: [58, 62, 65, 70] }, // Bb
      { bass: 41, notes: [57, 60, 65, 69] }, // F
    ],
    melody: [69, 72, 74, 72, 70, 69, 67, 65, 69, 70, 72, 69],
  },
  // Authentic Ethiopian Qenet (ቅኝት) original spiritual instrumentals
  'eth-tizita-worship': {
    // Tizita Major in D: D - E - F# - A - B
    bpm: 64,
    waveform: 'triangle',
    cutoffHz: 1550,
    style: 'krar-pad',
    beatsPerChord: 4,
    chords: [
      { bass: 50, notes: [62, 64, 66, 69] }, // D
      { bass: 47, notes: [59, 62, 66, 71] }, // Bm
      { bass: 45, notes: [57, 62, 64, 69] }, // A sus / D
      { bass: 43, notes: [59, 62, 66, 69] }, // G maj7 feel
      { bass: 50, notes: [62, 66, 69, 74] }, // D
      { bass: 45, notes: [62, 64, 69, 71] }, // A
    ],
    melody: [74, 71, 69, 66, 64, 66, 69, 71, 74, 76, 74, 71, 69, 66, 64, 62],
  },
  'eth-ambassel-prayer': {
    // Ambassel in C: C - Db - F - G - Ab
    bpm: 54,
    waveform: 'sine',
    cutoffHz: 1220,
    style: 'begena-flute',
    beatsPerChord: 4,
    chords: [
      { bass: 48, notes: [60, 65, 67, 72] }, // C drone
      { bass: 41, notes: [60, 61, 65, 68] }, // F / Db color
      { bass: 43, notes: [60, 65, 67, 68] }, // G sus
      { bass: 44, notes: [60, 61, 65, 68] }, // Ab
      { bass: 41, notes: [60, 65, 67, 72] }, // F
      { bass: 48, notes: [60, 65, 67, 72] }, // C home
    ],
    melody: [72, 68, 67, 65, 61, 60, 65, 67, 68, 67, 65, 61, 60, 0, 65, 67],
  },
  'eth-bati-praise': {
    // Bati Major in C: C - E - F - G - B
    bpm: 88,
    waveform: 'triangle',
    cutoffHz: 1750,
    style: 'bati-pulse',
    beatsPerChord: 4,
    pulseBeats: [0, 2],
    chords: [
      { bass: 48, notes: [60, 64, 67, 71] }, // C maj7
      { bass: 41, notes: [60, 65, 69, 72] }, // F
      { bass: 43, notes: [59, 64, 67, 71] }, // G / Em
      { bass: 48, notes: [60, 64, 67, 72] }, // C
      { bass: 45, notes: [60, 64, 67, 71] }, // Am
      { bass: 43, notes: [59, 65, 67, 71] }, // G
    ],
    melody: [67, 71, 72, 71, 67, 65, 64, 67, 71, 72, 76, 72, 71, 67, 65, 64],
  },
  'eth-anchihoye-hymn': {
    // Anchihoye in C: C - Db - F - F# - A
    bpm: 56,
    waveform: 'sine',
    cutoffHz: 1180,
    style: 'begena-flute',
    beatsPerChord: 4,
    chords: [
      { bass: 48, notes: [60, 61, 65, 69] },
      { bass: 41, notes: [60, 65, 66, 69] },
      { bass: 45, notes: [60, 61, 66, 69] },
      { bass: 48, notes: [60, 65, 69, 72] },
    ],
    melody: [69, 66, 65, 61, 60, 61, 65, 66, 69, 66, 65, 61],
  },
  'eth-morning-grace': {
    // Tizita Minor in D: D - E - F - A - Bb
    bpm: 60,
    waveform: 'sine',
    cutoffHz: 1320,
    style: 'begena-flute',
    beatsPerChord: 4,
    chords: [
      { bass: 50, notes: [62, 65, 69, 74] }, // Dm
      { bass: 46, notes: [62, 65, 69, 70] }, // Bb maj7
      { bass: 45, notes: [62, 64, 69, 72] }, // A/D
      { bass: 41, notes: [60, 65, 69, 72] }, // F
      { bass: 46, notes: [62, 65, 69, 70] }, // Bb
      { bass: 50, notes: [62, 64, 65, 69] }, // Dm
    ],
    melody: [74, 70, 69, 65, 64, 65, 69, 70, 74, 72, 70, 69, 65, 64, 62, 0],
  },
  'eth-fellowship-pad': {
    // Warm modern worship pad in G major
    bpm: 52,
    waveform: 'sine',
    cutoffHz: 1120,
    style: 'worship-pad',
    beatsPerChord: 4,
    chords: [
      { bass: 43, notes: [59, 62, 67, 71] }, // G
      { bass: 40, notes: [59, 62, 67, 71] }, // Em7
      { bass: 48, notes: [60, 64, 67, 71] }, // Cmaj7
      { bass: 50, notes: [62, 66, 69, 74] }, // D
    ],
    melody: [74, 71, 69, 67, 71, 69, 67, 66],
  },
}

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12)
}

interface PlayerStateListener {
  onTrackEnd?: () => void
  onError?: (msg: string) => void
}

/**
 * Lightweight singleton classical audio engine.
 * - Plays built-in warm piano/strings synth compositions with 0 KB bandwidth.
 * - Plays safe https:// uploaded audio files via a single HTMLAudioElement.
 */
class ClassicalAudioEngine {
  private ctx: AudioContext | null = null
  private masterGain: GainNode | null = null
  private filter: BiquadFilterNode | null = null
  private schedulerTimer: number | null = null
  private activeAudio: HTMLAudioElement | null = null
  private activeTrack: ClassicalTrack | null = null
  private playing = false
  private volume = 0.65
  private muted = false
  private step = 0
  private fadeTimer: number | null = null
  private clipStopTimer: number | null = null
  private listeners: PlayerStateListener = {}

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!AudioCtx) return null
      this.ctx = new AudioCtx()
      this.filter = this.ctx.createBiquadFilter()
      this.filter.type = 'lowpass'
      this.filter.frequency.value = 1400
      this.filter.Q.value = 0.6

      this.masterGain = this.ctx.createGain()
      this.masterGain.gain.value = this.getTargetGain()
      this.filter.connect(this.masterGain)
      this.masterGain.connect(this.ctx.destination)
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {})
    }
    return this.ctx
  }

  private getTargetGain(): number {
    if (this.muted) return 0
    return Math.max(0, Math.min(0.24, this.volume * 0.22))
  }

  setListeners(listeners: PlayerStateListener): void {
    this.listeners = listeners
  }

  setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol))
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.getTargetGain(), this.ctx.currentTime, 0.08)
    }
    if (this.activeAudio) {
      this.activeAudio.volume = this.muted ? 0 : this.volume
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.getTargetGain(), this.ctx.currentTime, 0.06)
    }
    if (this.activeAudio) {
      this.activeAudio.muted = muted
    }
  }

  private triggerNote(
    midi: number,
    durationSec: number,
    peakGain: number,
    waveform: OscillatorType,
    attackSec = 0.06,
  ): void {
    const ctx = this.ctx
    const target = this.filter
    if (!ctx || !target || midi <= 0) return

    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    const env = ctx.createGain()
    osc.type = waveform
    osc.frequency.setValueAtTime(midiToFreq(midi), now)

    env.gain.setValueAtTime(0.0001, now)
    env.gain.linearRampToValueAtTime(peakGain, now + attackSec)
    env.gain.exponentialRampToValueAtTime(0.0001, now + Math.max(attackSec + 0.15, durationSec))

    osc.connect(env)
    env.connect(target)
    osc.start(now)
    osc.stop(now + durationSec + 0.08)
  }

  /** Warm plucked krar / begena note with gentle octave shimmer */
  private triggerPluckedString(midi: number, durationSec: number, peakGain: number): void {
    const ctx = this.ctx
    const target = this.filter
    if (!ctx || !target || midi <= 0) return

    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    const overtone = ctx.createOscillator()
    const env = ctx.createGain()
    const overGain = ctx.createGain()

    const freq = midiToFreq(midi)
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(freq, now)
    overtone.type = 'sine'
    overtone.frequency.setValueAtTime(freq * 2, now)

    overGain.gain.setValueAtTime(0.22, now)
    overGain.gain.exponentialRampToValueAtTime(0.0001, now + Math.min(0.65, durationSec * 0.55))

    env.gain.setValueAtTime(0.0001, now)
    env.gain.linearRampToValueAtTime(peakGain, now + 0.015)
    env.gain.exponentialRampToValueAtTime(0.0001, now + Math.max(0.22, durationSec))

    osc.connect(env)
    overtone.connect(overGain)
    overGain.connect(env)
    env.connect(target)
    osc.start(now)
    overtone.start(now)
    osc.stop(now + durationSec + 0.08)
    overtone.stop(now + durationSec + 0.08)
  }

  /** Gentle washint-inspired flute melody with subtle natural vibrato */
  private triggerFluteNote(midi: number, durationSec: number, peakGain: number): void {
    const ctx = this.ctx
    const target = this.filter
    if (!ctx || !target || midi <= 0) return

    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    const lfo = ctx.createOscillator()
    const lfoGain = ctx.createGain()
    const env = ctx.createGain()

    osc.type = 'sine'
    osc.frequency.setValueAtTime(midiToFreq(midi), now)
    lfo.type = 'sine'
    lfo.frequency.setValueAtTime(4.8, now)
    lfoGain.gain.setValueAtTime(2.6, now)

    lfo.connect(lfoGain)
    lfoGain.connect(osc.frequency)

    env.gain.setValueAtTime(0.0001, now)
    env.gain.linearRampToValueAtTime(peakGain, now + 0.14)
    env.gain.exponentialRampToValueAtTime(0.0001, now + Math.max(0.35, durationSec))

    osc.connect(env)
    env.connect(target)
    osc.start(now)
    lfo.start(now)
    osc.stop(now + durationSec + 0.1)
    lfo.stop(now + durationSec + 0.1)
  }

  /** Soft muted kebero-style warm low worship drum pulse */
  private triggerSoftPulse(peakGain = 0.24): void {
    const ctx = this.ctx
    const target = this.filter
    if (!ctx || !target) return

    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    const env = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(118, now)
    osc.frequency.exponentialRampToValueAtTime(54, now + 0.16)

    env.gain.setValueAtTime(0.0001, now)
    env.gain.linearRampToValueAtTime(peakGain, now + 0.012)
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.26)

    osc.connect(env)
    env.connect(target)
    osc.start(now)
    osc.stop(now + 0.28)
  }

  private clearFadeTimer(): void {
    if (this.fadeTimer !== null) {
      window.clearInterval(this.fadeTimer)
      this.fadeTimer = null
    }
  }

  private clearClipTimer(): void {
    if (this.clipStopTimer !== null) {
      window.clearTimeout(this.clipStopTimer)
      this.clipStopTimer = null
    }
  }

  private fadeHtmlAudio(audio: HTMLAudioElement, targetVol: number, durationMs = 180): void {
    this.clearFadeTimer()
    const startVol = audio.volume
    const steps = 6
    const stepMs = Math.max(16, Math.round(durationMs / steps))
    let i = 0
    this.fadeTimer = window.setInterval(() => {
      i += 1
      const ratio = Math.min(1, i / steps)
      audio.volume = Math.max(0, Math.min(1, startVol + (targetVol - startVol) * ratio))
      if (i >= steps) {
        this.clearFadeTimer()
      }
    }, stepMs)
  }

  private stopInternal(): void {
    this.clearFadeTimer()
    this.clearClipTimer()
    if (this.schedulerTimer !== null) {
      window.clearInterval(this.schedulerTimer)
      this.schedulerTimer = null
    }
    if (this.activeAudio) {
      this.activeAudio.pause()
      this.activeAudio.onended = null
      this.activeAudio.onerror = null
      this.activeAudio.onloadedmetadata = null
      this.activeAudio = null
    }
    this.playing = false
  }

  play(
    track: ClassicalTrack,
    clip?: { startSec?: number | null; durationSec?: number | null; loop?: boolean },
  ): boolean {
    this.stopInternal()
    this.activeTrack = track
    const startSec =
      typeof clip?.startSec === 'number' && Number.isFinite(clip.startSec) && clip.startSec > 0
        ? Math.floor(clip.startSec)
        : 0
    const durationSec =
      typeof clip?.durationSec === 'number' &&
      Number.isFinite(clip.durationSec) &&
      clip.durationSec > 0
        ? Math.floor(clip.durationSec)
        : 0
    const shouldLoop = Boolean(clip?.loop)

    const scheduleClipBoundary = (restartFn: () => void) => {
      this.clearClipTimer()
      if (durationSec <= 0) return
      this.clipStopTimer = window.setTimeout(() => {
        if (!this.playing || this.activeTrack?.id !== track.id) return
        if (shouldLoop) {
          restartFn()
          scheduleClipBoundary(restartFn)
        } else {
          this.pause()
          this.listeners.onTrackEnd?.()
        }
      }, durationSec * 1000)
    }

    this.step = 0

    if (track.source === 'audio') {
      if (!track.audioUrl || !isSafeMediaUrl(track.audioUrl)) {
        this.listeners.onError?.('This song link is unavailable or not HTTPS.')
        return false
      }
      const audio = new Audio(track.audioUrl)
      const targetVol = this.muted ? 0 : this.volume
      audio.volume = 0
      audio.muted = this.muted
      const seekToStart = () => {
        if (startSec > 0) {
          try {
            const maxStart = Number.isFinite(audio.duration) && audio.duration > 1 ? audio.duration - 1 : startSec
            audio.currentTime = Math.min(startSec, maxStart)
          } catch {
            // Ignore seek failure before metadata is ready
          }
        }
      }
      audio.onloadedmetadata = seekToStart
      audio.onended = () => {
        if (shouldLoop) {
          seekToStart()
          void audio.play().catch(() => {})
          return
        }
        this.playing = false
        this.listeners.onTrackEnd?.()
      }
      audio.onerror = () => {
        this.playing = false
        this.listeners.onError?.('Could not play this audio file.')
      }
      this.activeAudio = audio
      this.playing = true
      void audio
        .play()
        .then(() => {
          seekToStart()
          this.fadeHtmlAudio(audio, targetVol, 220)
          scheduleClipBoundary(() => {
            seekToStart()
            void audio.play().catch(() => {})
          })
        })
        .catch(() => {
          this.playing = false
          this.listeners.onError?.('Tap play again to enable sound on your browser.')
        })
      return true
    }

    const ctx = this.ensureContext()
    if (!ctx) {
      this.listeners.onError?.('Audio playback is unavailable in this browser.')
      return false
    }
    const score = SCORES[track.id] ?? SCORES['canon-in-d']
    if (this.filter) {
      this.filter.frequency.setTargetAtTime(score.cutoffHz, ctx.currentTime, 0.1)
    }
    if (this.masterGain) {
      this.masterGain.gain.cancelScheduledValues(ctx.currentTime)
      this.masterGain.gain.setValueAtTime(0.0001, ctx.currentTime)
      this.masterGain.gain.linearRampToValueAtTime(this.getTargetGain(), ctx.currentTime + 0.22)
    }
    const beatMs = Math.round((60 / score.bpm) * 1000)
    const tickSec = beatMs / 1000
    const startStepOffset = startSec > 0 ? Math.floor((startSec * 1000) / beatMs) : 0
    this.step = startStepOffset

    const playStep = () => {
      if (!this.playing) return
      const chordIdx = Math.floor(this.step / score.beatsPerChord) % score.chords.length
      const beatInChord = this.step % score.beatsPerChord
      const chord = score.chords[chordIdx]

      const style = score.style ?? 'piano'

      if (beatInChord === 0) {
        if (style === 'begena-flute') {
          this.triggerPluckedString(chord.bass, tickSec * score.beatsPerChord * 1.15, 0.36)
        } else if (style === 'worship-pad') {
          this.triggerNote(chord.bass, tickSec * score.beatsPerChord * 1.35, 0.32, 'sine', 0.45)
        } else {
          this.triggerNote(chord.bass, tickSec * score.beatsPerChord * 1.1, 0.34, 'sine', 0.14)
        }
      }

      if (score.pulseBeats?.includes(beatInChord)) {
        this.triggerSoftPulse(0.22)
      }

      const arpNote = chord.notes[beatInChord % chord.notes.length]
      if (style === 'krar-pad' || style === 'bati-pulse') {
        this.triggerPluckedString(arpNote, tickSec * 2.1, 0.22)
        if (beatInChord === 0) {
          for (const padNote of chord.notes.slice(0, 3)) {
            this.triggerNote(padNote, tickSec * score.beatsPerChord * 1.15, 0.08, 'sine', 0.32)
          }
        }
      } else if (style === 'begena-flute') {
        this.triggerPluckedString(arpNote, tickSec * 2.4, 0.17)
      } else if (style === 'worship-pad') {
        if (beatInChord === 0 || beatInChord === 2) {
          for (const padNote of chord.notes) {
            this.triggerNote(padNote, tickSec * 3.6, 0.1, 'sine', 0.55)
          }
        }
      } else {
        this.triggerNote(arpNote, tickSec * 2.2, 0.22, score.waveform, 0.05)
      }

      if (score.melody && this.step % 2 === 0) {
        const melNote = score.melody[Math.floor(this.step / 2) % score.melody.length]
        if (melNote > 0) {
          if (style === 'begena-flute') {
            this.triggerFluteNote(melNote, tickSec * 2.8, 0.24)
          } else if (style === 'krar-pad' || style === 'bati-pulse') {
            this.triggerPluckedString(melNote, tickSec * 2.5, 0.23)
          } else {
            this.triggerNote(melNote, tickSec * 2.8, 0.26, 'sine', 0.09)
          }
        }
      }

      this.step += 1
      if (durationSec <= 0) {
        const totalSteps = score.chords.length * score.beatsPerChord * 2
        if (this.step - startStepOffset >= totalSteps) {
          this.step = startStepOffset
          if (this.listeners.onTrackEnd) {
            this.listeners.onTrackEnd()
          }
        }
      }
    }

    this.playing = true
    playStep()
    this.schedulerTimer = window.setInterval(playStep, beatMs)
    scheduleClipBoundary(() => {
      this.step = startStepOffset
    })
    return true
  }

  pause(): void {
    this.clearFadeTimer()
    if (this.schedulerTimer !== null) {
      window.clearInterval(this.schedulerTimer)
      this.schedulerTimer = null
    }
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.05)
    }
    if (this.activeAudio) {
      this.activeAudio.pause()
    }
    this.playing = false
  }

  stop(): void {
    this.stopInternal()
    this.activeTrack = null
  }

  getActiveTrack(): ClassicalTrack | null {
    return this.activeTrack
  }

  isPlaying(): boolean {
    return this.playing
  }
}

export const classicalPlayer = new ClassicalAudioEngine()
