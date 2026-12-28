import { describe, expect, it } from 'vitest'
import {
  BUILT_IN_CLASSICAL_TRACKS,
  DEFAULT_TODAYS_PLAYLIST_IDS,
  isAcceptedAudioFile,
  resolveTrackById,
  type ClassicalTrack,
} from './classicalLibrary'
import { buildShowcaseMoments } from './seedShowcase'
import { formatBytesLabel } from './mediaUtils'
import { isCacheableRemoteVideo } from './localMediaCache'
import { MOMENT_LIMITS } from './types'

describe('Classical background music library', () => {
  it('provides 6 built-in zero-bandwidth classical tracks with unique IDs', () => {
    expect(BUILT_IN_CLASSICAL_TRACKS.length).toBe(6)
    const ids = new Set(BUILT_IN_CLASSICAL_TRACKS.map((t) => t.id))
    expect(ids.size).toBe(6)
    for (const id of DEFAULT_TODAYS_PLAYLIST_IDS) {
      expect(ids.has(id)).toBe(true)
    }
  })

  it('pairs every starter showcase moment with a valid built-in classical track', () => {
    const showcases = buildShowcaseMoments()
    expect(showcases.length).toBe(6)
    for (const m of showcases) {
      expect(m.bgTrackId).toBeTruthy()
      const track = resolveTrackById(m.bgTrackId)
      expect(track).not.toBeNull()
      expect(track?.title).toBe(m.bgTrackTitle)
    }
  })

  it('blocks unsafe javascript: and http: URLs when resolving custom tracks', () => {
    const unsafe: ClassicalTrack[] = [
      {
        id: 'trk-js',
        title: 'Bad JS',
        composer: 'Unknown',
        mood: 'Bad',
        source: 'audio',
        audioUrl: 'javascript:alert(1)',
        createdAtMs: 0,
      },
      {
        id: 'trk-http',
        title: 'Insecure HTTP',
        composer: 'Unknown',
        mood: 'Bad',
        source: 'audio',
        audioUrl: 'http://example.com/song.mp3',
        createdAtMs: 0,
      },
      {
        id: 'trk-safe',
        title: 'Safe HTTPS',
        composer: 'Bach',
        mood: 'Calm',
        source: 'audio',
        audioUrl: 'https://example.com/bach-prelude.mp3',
        createdAtMs: 0,
      },
    ]
    expect(resolveTrackById('trk-js', unsafe)).toBeNull()
    expect(resolveTrackById('trk-http', unsafe)).toBeNull()
    expect(resolveTrackById('trk-safe', unsafe)?.title).toBe('Safe HTTPS')
    expect(resolveTrackById('canon-in-d', unsafe)?.id).toBe('canon-in-d')
    expect(resolveTrackById(null, unsafe)).toBeNull()
  })

  it('validates accepted audio MIME types', () => {
    expect(isAcceptedAudioFile({ type: 'audio/mpeg' } as File)).toBe(true)
    expect(isAcceptedAudioFile({ type: 'audio/mp4' } as File)).toBe(true)
    expect(isAcceptedAudioFile({ type: 'audio/wav' } as File)).toBe(true)
    expect(isAcceptedAudioFile({ type: 'audio/ogg' } as File)).toBe(true)
    expect(isAcceptedAudioFile({ type: 'audio/webm' } as File)).toBe(true)
    expect(isAcceptedAudioFile({ type: 'text/html' } as File)).toBe(false)
    expect(isAcceptedAudioFile({ type: 'application/javascript' } as File)).toBe(false)
  })
})

describe('Free-tier video compression & device cache helpers', () => {
  it('formats byte labels cleanly in KB and MB', () => {
    expect(formatBytesLabel(0)).toBe('0 KB')
    expect(formatBytesLabel(-100)).toBe('0 KB')
    expect(formatBytesLabel(500)).toBe('1 KB')
    expect(formatBytesLabel(512 * 1024)).toBe('512 KB')
    expect(formatBytesLabel(1024 * 1024)).toBe('1.0 MB')
    expect(formatBytesLabel(25 * 1024 * 1024)).toBe('25.0 MB')
    expect(formatBytesLabel(100 * 1024 * 1024)).toBe('100.0 MB')
  })

  it('allows only https:// URLs in the on-device video cache', () => {
    expect(isCacheableRemoteVideo('https://firebasestorage.googleapis.com/v0/b/demo/clip.mp4')).toBe(true)
    expect(isCacheableRemoteVideo('http://example.com/clip.mp4')).toBe(false)
    expect(isCacheableRemoteVideo('blob:https://example.com/123')).toBe(false)
    expect(isCacheableRemoteVideo('data:video/mp4;base64,AAA')).toBe(false)
    expect(isCacheableRemoteVideo('')).toBe(false)
  })

  it('accepts larger raw video clips while keeping Firebase upload cap at 25 MB', () => {
    expect(MOMENT_LIMITS.maxRawVideoFileBytes).toBe(100 * 1024 * 1024)
    expect(MOMENT_LIMITS.maxVideoFileBytes).toBe(25 * 1024 * 1024)
    expect(MOMENT_LIMITS.maxRawVideoFileBytes).toBeGreaterThan(MOMENT_LIMITS.maxVideoFileBytes)
  })
})
