import { describe, expect, it } from 'vitest'
import {
  AMHARIC_SUBMISSION_TEMPLATES,
  BUILT_IN_CLASSICAL_TRACKS,
  BUILT_IN_ETHIOPIAN_WORSHIP_TRACKS,
  DEFAULT_TODAYS_PLAYLIST_IDS,
  isAcceptedAudioFile,
  resolveTrackById,
  type ClassicalTrack,
} from './classicalLibrary'
import { buildShowcaseMoments } from './seedShowcase'
import { formatBytesLabel } from './mediaUtils'
import { isCacheableRemoteVideo } from './localMediaCache'
import { MOMENT_LIMITS } from './types'

describe('Classical & Ethiopian Qenet background music library', () => {
  it('provides 12 built-in zero-bandwidth tracks (6 Ethiopian Qenet + 6 classical) with unique IDs', () => {
    expect(BUILT_IN_ETHIOPIAN_WORSHIP_TRACKS.length).toBe(6)
    expect(BUILT_IN_CLASSICAL_TRACKS.length).toBe(12)
    const ids = new Set(BUILT_IN_CLASSICAL_TRACKS.map((t) => t.id))
    expect(ids.size).toBe(12)
    for (const id of DEFAULT_TODAYS_PLAYLIST_IDS) {
      expect(ids.has(id)).toBe(true)
    }
    for (const tr of BUILT_IN_ETHIOPIAN_WORSHIP_TRACKS) {
      expect(tr.language).toBe('amharic')
      expect(tr.isEthiopianQenet).toBe(true)
      expect(tr.rightsConfirmed).toBe(true)
    }
    expect(AMHARIC_SUBMISSION_TEMPLATES.length).toBeGreaterThanOrEqual(4)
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

import { filterMusicTracks, formatClipRange, formatTimeSec } from './classicalLibrary'
import { groupStoriesByAuthor } from './storiesRepository'
import type { StoryRecord } from './types'

describe('Ethiopian Christian music filtering & clip helpers', () => {
  it('accepts mobile audio MIME types and extension fallback', () => {
    expect(isAcceptedAudioFile({ type: 'audio/m4a', name: 'mezmur.m4a' } as File)).toBe(true)
    expect(isAcceptedAudioFile({ type: 'audio/aac', name: 'worship.aac' } as File)).toBe(true)
    expect(isAcceptedAudioFile({ type: '', name: 'choir.mp3' } as File)).toBe(true)
    expect(isAcceptedAudioFile({ type: 'application/octet-stream', name: 'track.m4a' } as File)).toBe(true)
    expect(isAcceptedAudioFile({ type: '', name: 'script.exe' } as File)).toBe(false)
  })

  it('filters tracks by search query, category, and language', () => {
    const tracks: ClassicalTrack[] = [
      ...BUILT_IN_CLASSICAL_TRACKS,
      {
        id: 'trk-eth-1',
        title: 'Campus Choir Praise',
        composer: 'Fellowship Choir',
        mood: 'Joyful',
        category: 'choir',
        language: 'amharic',
        licenseStatus: 'authorized-community',
        source: 'audio',
        audioUrl: 'https://example.org/choir.mp3',
        createdAtMs: Date.now(),
      },
    ]
    expect(filterMusicTracks(tracks, { language: 'amharic' }).map((t) => t.id)).toContain('trk-eth-1')
    expect(filterMusicTracks(tracks, { language: 'amharic' }).map((t) => t.id)).toContain('eth-tizita-worship')
    expect(filterMusicTracks(tracks, { category: 'choir' }).map((t) => t.id)).toEqual(['trk-eth-1'])
    expect(filterMusicTracks(tracks, { query: 'ትዝታ' }).map((t) => t.id)).toContain('eth-tizita-worship')
    expect(filterMusicTracks(tracks, { query: 'prelude' }).map((t) => t.id)).toEqual(['prelude-in-c'])
    expect(filterMusicTracks(tracks, { query: 'nonexistent-xyz' })).toEqual([])
  })

  it('formats clip ranges and timestamps cleanly', () => {
    expect(formatTimeSec(0)).toBe('0:00')
    expect(formatTimeSec(75)).toBe('1:15')
    expect(formatClipRange(0, 0)).toBeNull()
    expect(formatClipRange(12, 15)).toBe('0:12 – 0:27')
    expect(formatClipRange(20, 0)).toBe('from 0:20')
  })
})

describe('24-hour Stories grouping', () => {
  const makeStory = (id: string, authorUid: string, createdAtMs: number): StoryRecord => ({
    id,
    authorUid,
    authorDisplayName: `User ${authorUid}`,
    familyLabel: 'Family 1',
    mediaUrl: `https://example.org/${id}.jpg`,
    status: 'active',
    viewCount: 0,
    reactionCount: 0,
    replyCount: 0,
    createdAtMs,
    expiresAtMs: createdAtMs + 86_400_000,
    updatedAtMs: createdAtMs,
  })

  it('groups stories by author, puts current user first, and sorts unviewed before viewed', () => {
    const stories = [
      makeStory('s1', 'alice', 100),
      makeStory('s2', 'alice', 200),
      makeStory('s3', 'bob', 300),
      makeStory('s4', 'me', 50),
    ]
    const groups = groupStoriesByAuthor(stories, ['s3'], 'me')
    expect(groups.map((g) => g.authorUid)).toEqual(['me', 'alice', 'bob'])
    expect(groups[1].stories.map((s) => s.id)).toEqual(['s1', 's2'])
    expect(groups[1].hasUnviewed).toBe(true)
    expect(groups[2].hasUnviewed).toBe(false)
  })
})

