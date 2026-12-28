import { isSafeMediaUrl } from './mediaUtils'
import type { ClassicalTrack } from './classicalLibrary'

interface SynthScore {
  bpm: number
  waveform: OscillatorType
  cutoffHz: number
  /** Chord progression: bass root + upper arpeggio MIDI notes */
  chords: Array<{ bass: number; notes: number[] }>
  /** Optional singing melody MIDI notes aligned 2 beats per step (0 = rest) */
  melody?: number[]
  beatsPerChord: number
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

  private clearFadeTimer(): void {
    if (this.fadeTimer !== null) {
      window.clearInterval(this.fadeTimer)
      this.fadeTimer = null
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
    if (this.schedulerTimer !== null) {
      window.clearInterval(this.schedulerTimer)
      this.schedulerTimer = null
    }
    if (this.activeAudio) {
      this.activeAudio.pause()
      this.activeAudio.onended = null
      this.activeAudio.onerror = null
      this.activeAudio = null
    }
    this.playing = false
  }

  play(track: ClassicalTrack): boolean {
    this.stopInternal()
    this.activeTrack = track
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
      audio.onended = () => {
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
          this.fadeHtmlAudio(audio, targetVol, 220)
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
    const playStep = () => {
      if (!this.playing) return
      const chordIdx = Math.floor(this.step / score.beatsPerChord) % score.chords.length
      const beatInChord = this.step % score.beatsPerChord
      const chord = score.chords[chordIdx]

      if (beatInChord === 0) {
        this.triggerNote(chord.bass, tickSec * score.beatsPerChord * 1.1, 0.34, 'sine', 0.14)
      }
      const arpNote = chord.notes[beatInChord % chord.notes.length]
      this.triggerNote(arpNote, tickSec * 2.2, 0.22, score.waveform, 0.05)

      if (score.melody && this.step % 2 === 0) {
        const melNote = score.melody[Math.floor(this.step / 2) % score.melody.length]
        if (melNote > 0) {
          this.triggerNote(melNote, tickSec * 2.8, 0.26, 'sine', 0.09)
        }
      }

      this.step += 1
      // Soft loop end callback after ~4 full cycles so Today's Song List advances naturally
      const totalSteps = score.chords.length * score.beatsPerChord * 2
      if (this.step >= totalSteps) {
        this.step = 0
        if (this.listeners.onTrackEnd) {
          this.listeners.onTrackEnd()
        }
      }
    }

    this.playing = true
    playStep()
    this.schedulerTimer = window.setInterval(playStep, beatMs)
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
