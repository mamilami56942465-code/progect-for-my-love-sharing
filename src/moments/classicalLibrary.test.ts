import { describe, expect, it } from 'vitest'
import {
  BUILT_IN_CLASSICAL_TRACKS,
  DEFAULT_TODAYS_PLAYLIST_IDS,
  isAcceptedAudioFile,
  resolveTrackById,
  type ClassicalTrack,
} from './classicalLibrary'
import { buildShowcaseMoments } from './seedShowcase'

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
