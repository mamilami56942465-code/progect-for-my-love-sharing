import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Camera,
  Archive,
  Bookmark,
  ChevronDown,
  ChevronUp,
  Clapperboard,
  Compass,
  Flag,
  Heart,
  HeartHandshake,
  Home,
  Layers,
  Loader2,
  MessageCircle,
  MoreHorizontal,
  Music2,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  SkipForward,
  ThumbsDown,
  UploadCloud,
  UserCircle,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import { auth } from '../../firebase/config'
import { extractUserFacingError } from '../../firebase/errorHandler'
import {
  hasFlushedMomentMetric,
  loadLocalSavedMoments,
  loadLocalTasteProfile,
  markMomentMetricFlushed,
  removeLocalMoment,
  resetLocalTastePreferences,
  saveLocalTasteProfile,
} from '../localStore'
import {
  releaseCachedObjectUrls,
  resolveCachedVideoUrl,
  warmVideoIntoDeviceCache,
} from '../localMediaCache'
import { formatDurationLabel } from '../mediaUtils'
import { buildYouTubeEmbedUrl, extractYouTubeVideoId, isYouTubeEmbedUrl } from '../videoHost'
import {
  buildStoriesTray,
  formatRelativeMomentTime,
  getSavedMoments,
  rankExploreGrid,
  rankFeedWithMMRAndFairness,
  rankLatestFeed,
  rerankUpcomingQueue,
  updateLocalAffinity,
} from '../ranking'
import {
  BUILT_IN_CLASSICAL_TRACKS,
  loadLocalCustomTracks,
  loadLocalTodaysPlaylistIds,
  resolveTrackById,
  saveLocalCustomTracks,
  saveLocalTodaysPlaylistIds,
  type ClassicalTrack,
} from '../classicalLibrary'
import { classicalPlayer } from '../classicalPlayer'
import {
  deleteClassicalTrackByLeader,
  deleteMomentByLeader,
  flushMomentWatchMetrics,
  loadClassicalTracksFromCloud,
  loadMomentCandidatePool,
  loadSinglePublishedMoment,
  loadUserSavedMomentIdsFromCloud,
  publishLocalDraftToFirebase,
  setMomentStatusByLeader,
  submitMomentReport,
  subscribeToPublishedMoments,
  toggleMomentBookmarkInCloud,
  toggleMomentReactionInCloud,
  wipeAllMomentsAndStoriesByLeader,
} from '../repository'
import { groupStoriesByAuthor, loadActiveStories } from '../storiesRepository'
import {
  MOMENT_CATEGORIES,
  MOMENT_CATEGORY_MAP,
  type FeedSurface,
  type LocalTasteProfile,
  type MomentAuthorKind,
  type MomentCategory,
  type MomentReactionKind,
  type MomentRecord,
  type RankedMomentEntry,
  type StoryRecord,
} from '../types'
import { AudioPageSheet } from './AudioPageSheet'
import { KoinoniaMark, KoinoniaWordmark } from './KoinoniaWordmark'
import { ClassicalPlaylistSheet } from './ClassicalPlaylistSheet'
import { CommentsSheet } from './CommentsSheet'
import { InstagramPostCard, InstagramPostSkeleton } from './InstagramPostCard'
import { LiveStoryViewerModal } from './LiveStoryViewerModal'
import { MomentComposerSheet } from './MomentComposerSheet'
import { PostDetailModal } from './PostDetailModal'
import { ProfileView } from './ProfileView'
import { ReplaceMomentPhotosDialog } from './ReplaceMomentPhotosDialog'
import { StoryArchiveSheet } from './StoryArchiveSheet'
import { StoryComposerModal } from './StoryComposerModal'
import { StoryViewerModal } from './StoryViewerModal'

export interface MomentsFeedViewProps {
  onOpenPortal: () => void
  onRequestGoogleSignIn?: () => void
  portalLabel?: string
  canPublishToCloud: boolean
  isLeader?: boolean
  viewerDisplayName?: string
  viewerFamilyLabel?: string | null
  viewerMemberCode?: string | null
  viewerMemberId?: string | null
  authorKind?: MomentAuthorKind
  familyOptions?: string[]
  authError?: string
  onClearAuthError?: () => void
}

const SLIDESHOW_INTERVAL_MS = 4500
const FAST_SKIP_THRESHOLD_MS = 1500
const COMPLETE_DWELL_THRESHOLD_MS = 4000

function compactCount(num: number): string {
  if (num >= 1000) return `${(num / 1000).toFixed(1).replace(/\.0$/, '')}k`
  return String(Math.max(0, num))
}

interface MediaStageProps {
  moment: MomentRecord
  isActive: boolean
  muted: boolean
  paused: boolean
  slideIndex: number
  onSlideChange: (idx: number) => void
  onSlideComplete: () => void
  onRewatch: () => void
  onDoubleTapLove: () => void
  onTogglePause: () => void
}

function MomentMediaStage({
  moment,
  isActive,
  muted,
  paused,
  slideIndex,
  onSlideChange,
  onSlideComplete,
  onRewatch,
  onDoubleTapLove,
  onTogglePause,
}: MediaStageProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const lastTapRef = useRef<number>(0)
  const [imgFailed, setImgFailed] = useState<Record<number, boolean>>({})
  const [cachedVideoSrc, setCachedVideoSrc] = useState<string | null>(null)
  const slides = moment.mediaItems
  const safeSlideIdx = Math.min(Math.max(0, slideIndex), Math.max(0, slides.length - 1))
  const current = slides[safeSlideIdx]

  useEffect(() => {
    if (
      !current ||
      current.kind !== 'video' ||
      !current.url.startsWith('https://') ||
      isYouTubeEmbedUrl(current.url)
    ) {
      return
    }
    let cancelled = false
    void resolveCachedVideoUrl(current.url).then((resolved) => {
      if (!cancelled && resolved !== current.url) {
        setCachedVideoSrc(resolved)
      }
    })
    return () => {
      cancelled = true
    }
  }, [current?.url, current?.kind]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const v = videoRef.current
    if (!v) return
    v.muted = muted
    if (isActive && !paused) {
      void v.play().catch(() => {})
    } else {
      v.pause()
    }
  }, [isActive, paused, muted])

  useEffect(() => {
    if (!isActive || paused || !current || current.kind === 'video' || slides.length <= 1) return
    const timer = window.setTimeout(() => {
      if (safeSlideIdx < slides.length - 1) {
        onSlideChange(safeSlideIdx + 1)
      } else {
        onSlideComplete()
        onRewatch()
        onSlideChange(0)
      }
    }, SLIDESHOW_INTERVAL_MS)
    return () => window.clearTimeout(timer)
  }, [isActive, paused, current, safeSlideIdx, slides.length, onSlideChange, onSlideComplete, onRewatch])

  const handleStageTap = (e: React.MouseEvent<HTMLDivElement>) => {
    const now = Date.now()
    if (now - lastTapRef.current < 280) {
      lastTapRef.current = 0
      onDoubleTapLove()
      return
    }
    lastTapRef.current = now

    if (current?.kind === 'video') {
      if (isYouTubeEmbedUrl(current.url)) return
      onTogglePause()
      return
    }

    if (slides.length > 1) {
      const rect = e.currentTarget.getBoundingClientRect()
      const relX = (e.clientX - rect.left) / Math.max(1, rect.width)
      if (relX < 0.34) {
        onSlideChange(safeSlideIdx > 0 ? safeSlideIdx - 1 : slides.length - 1)
      } else if (relX > 0.66) {
        if (safeSlideIdx < slides.length - 1) {
          onSlideChange(safeSlideIdx + 1)
        } else {
          onSlideComplete()
          onSlideChange(0)
        }
      } else {
        onTogglePause()
      }
    } else {
      onTogglePause()
    }
  }

  if (!current) return null

  const currentYtId = current.kind === 'video' ? extractYouTubeVideoId(current.url) : null

  return (
    <div className="mm-media-surface" onClick={handleStageTap}>
      {current.kind === 'video' ? (
        currentYtId ? (
          <iframe
            src={buildYouTubeEmbedUrl(currentYtId)}
            title={current.alt || moment.title}
            className="ls-video-embed"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
          />
        ) : (
          <video
            ref={videoRef}
            src={cachedVideoSrc ?? current.url}
            poster={current.posterUrl ?? undefined}
            muted={muted}
            playsInline
            loop
            preload={isActive ? 'metadata' : 'none'}
            className="mm-media-el"
            onPlay={() => {
              if (current.url.startsWith('https://')) {
                void warmVideoIntoDeviceCache(current.url)
              }
            }}
            onEnded={() => {
              onSlideComplete()
              onRewatch()
            }}
          />
        )
      ) : imgFailed[safeSlideIdx] ? (
        <div className="mm-media-fallback">
          <p className="mm-kicker-text">{MOMENT_CATEGORY_MAP[moment.category].label}</p>
          <strong>{moment.title}</strong>
          <span>{moment.familyLabel}</span>
        </div>
      ) : (
        <img
          key={`${moment.id}-${safeSlideIdx}`}
          src={current.url}
          alt={current.alt}
          referrerPolicy="no-referrer"
          className={`mm-media-el mm-ken-burns ${isActive && !paused ? 'is-active' : ''}`}
          style={{ objectPosition: current.focalPosition ?? 'center center' }}
          onError={() => setImgFailed((prev) => ({ ...prev, [safeSlideIdx]: true }))}
        />
      )}

      {slides.length > 1 ? (
        <div className="mm-slide-bars" aria-label={`Slide ${safeSlideIdx + 1} of ${slides.length}`}>
          {slides.map((_, idx) => (
            <div key={idx} className="mm-slide-bar-track">
              <div
                className={`mm-slide-bar-fill ${
                  idx < safeSlideIdx
                    ? 'is-done'
                    : idx === safeSlideIdx && isActive && !paused
                      ? 'is-running'
                      : idx === safeSlideIdx
                        ? 'is-paused'
                        : ''
                }`}
              />
            </div>
          ))}
        </div>
      ) : null}
    </div>
  )
}

export function MomentsFeedView({
  onOpenPortal,
  onRequestGoogleSignIn,
  portalLabel = 'Portal',
  canPublishToCloud,
  isLeader = false,
  viewerDisplayName = '',
  viewerFamilyLabel = null,
  viewerMemberCode = null,
  viewerMemberId = null,
  authorKind = 'member',
  familyOptions,
  authError = '',
  onClearAuthError,
}: MomentsFeedViewProps) {
  const [surface, setSurface] = useState<FeedSurface>('home')
  const [brandReplayKey, setBrandReplayKey] = useState(0)
  const [homeOrder, setHomeOrder] = useState<'for-you' | 'latest'>('for-you')
  const [familyFilter, setFamilyFilter] = useState<string>('all')
  const [exploreCategory, setExploreCategory] = useState<MomentCategory | 'all'>('all')
  const [exploreSearch, setExploreSearch] = useState('')
  const [highlightedMomentId, setHighlightedMomentId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null
    return new URLSearchParams(window.location.search).get('moment')
  })
  const [cloudMoments, setCloudMoments] = useState<MomentRecord[]>([])
  const [localDrafts, setLocalDrafts] = useState<MomentRecord[]>(() => loadLocalSavedMoments())
  const [loadingCloud, setLoadingCloud] = useState(true)
  const [refreshingCloud, setRefreshingCloud] = useState(false)
  const [cloudLoadError, setCloudLoadError] = useState<string | null>(null)
  const [publishError, setPublishError] = useState<string | null>(null)
  const [uploadingDraftId, setUploadingDraftId] = useState<string | null>(null)
  const [bulkPublishProgress, setBulkPublishProgress] = useState<{
    done: number
    total: number
  } | null>(null)
  const [taste, setTaste] = useState<LocalTasteProfile>(() => loadLocalTasteProfile())
  const [mountNowMs] = useState(() => Date.now())
  const [queue, setQueue] = useState<RankedMomentEntry[]>(() =>
    rankFeedWithMMRAndFairness(localDrafts, taste, { viewerFamilyLabel, nowMs: mountNowMs }),
  )
  const [activeIndex, setActiveIndex] = useState(0)
  const [slideMap, setSlideMap] = useState<Record<string, number>>({})
  const [muted, setMuted] = useState(true)
  const [paused, setPaused] = useState(false)
  const [loveBurstId, setLoveBurstId] = useState<string | null>(null)
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null)
  const [reportTarget, setReportTarget] = useState<MomentRecord | null>(null)
  const [reportReason, setReportReason] = useState('')
  const [deleteTarget, setDeleteTarget] = useState<MomentRecord | null>(null)
  const [replacePhotosTarget, setReplacePhotosTarget] = useState<MomentRecord | null>(null)
  const [deletingMoment, setDeletingMoment] = useState(false)
  const [resetDialogOpen, setResetDialogOpen] = useState(false)
  const [resetConfirmText, setResetConfirmText] = useState('')
  const [resettingFeed, setResettingFeed] = useState(false)
  const [resetProgressLabel, setResetProgressLabel] = useState('')
  const [composerOpen, setComposerOpen] = useState(false)
  const [composerInitialTrackId, setComposerInitialTrackId] = useState<string | null>(null)
  const [storyViewerIndex, setStoryViewerIndex] = useState<number | null>(null)
  const [liveStories, setLiveStories] = useState<StoryRecord[]>([])
  const [storyComposerOpen, setStoryComposerOpen] = useState(false)
  const [storyComposerInitialTrackId, setStoryComposerInitialTrackId] = useState<string | null>(null)
  const [liveStoryViewerGroupIdx, setLiveStoryViewerGroupIdx] = useState<number | null>(null)
  const [storyArchiveOpen, setStoryArchiveOpen] = useState(false)
  const [commentsTarget, setCommentsTarget] = useState<MomentRecord | null>(null)
  const [detailTarget, setDetailTarget] = useState<MomentRecord | null>(null)
  const [viewingProfile, setViewingProfile] = useState<{
    authorName: string
    familyLabel: string
  } | null>(null)
  const [audioPageTrackId, setAudioPageTrackId] = useState<string | null>(null)
  const [toast, setToast] = useState('')

  // Classical & gospel background music state
  const [customTracks, setCustomTracks] = useState<ClassicalTrack[]>(() => loadLocalCustomTracks())
  const [todaysPlaylistIds, setTodaysPlaylistIds] = useState<string[]>(() =>
    loadLocalTodaysPlaylistIds(),
  )
  const [activeTrackId, setActiveTrackId] = useState<string | null>(null)
  const [isMusicPlaying, setIsMusicPlaying] = useState(false)
  const [musicVolume, setMusicVolume] = useState(0.65)
  const [musicMuted, setMusicMuted] = useState(false)
  const [musicDrawerOpen, setMusicDrawerOpen] = useState(false)

  const reelRef = useRef<HTMLDivElement | null>(null)
  const dwellStartRef = useRef<{ id: string; startedMs: number; completed: boolean; rewatched: boolean } | null>(null)
  const tasteRef = useRef(taste)
  const queueRef = useRef(queue)
  const activeIndexRef = useRef(activeIndex)
  const customTracksRef = useRef(customTracks)
  const todaysPlaylistIdsRef = useRef(todaysPlaylistIds)
  const activeTrackIdRef = useRef(activeTrackId)

  useEffect(() => {
    customTracksRef.current = customTracks
  }, [customTracks])
  useEffect(() => {
    todaysPlaylistIdsRef.current = todaysPlaylistIds
  }, [todaysPlaylistIds])
  useEffect(() => {
    activeTrackIdRef.current = activeTrackId
  }, [activeTrackId])

  useEffect(() => {
    tasteRef.current = taste
  }, [taste])
  useEffect(() => {
    queueRef.current = queue
  }, [queue])
  useEffect(() => {
    activeIndexRef.current = activeIndex
  }, [activeIndex])

  const showToast = useCallback((msg: string) => {
    setToast(msg)
  }, [])

  useEffect(() => {
    if (!toast) return
    const t = window.setTimeout(() => setToast(''), 2800)
    return () => window.clearTimeout(t)
  }, [toast])

  // Reusable bounded refresh for evergreen pool, saved IDs, and shared classical songs
  const refreshCloudData = useCallback(async (showSpinner = false) => {
    if (showSpinner) setRefreshingCloud(true)
    try {
      const [pool, cloudSavedIds, cloudTracks] = await Promise.all([
        loadMomentCandidatePool(),
        loadUserSavedMomentIdsFromCloud(),
        loadClassicalTracksFromCloud(),
      ])
      setCloudMoments(
        [...pool].sort((a, b) => b.createdAtMs - a.createdAtMs),
      )
      setCloudLoadError(null)
      if (cloudTracks.length > 0) {
        setCustomTracks((prev) => {
          const localOnly = prev.filter((t) => t.id.startsWith('localtrk-'))
          return [...cloudTracks, ...localOnly]
        })
      }
      if (cloudSavedIds.length > 0) {
        setTaste((prev) => {
          const merged = Array.from(new Set([...prev.savedIds, ...cloudSavedIds]))
          const next = { ...prev, savedIds: merged }
          saveLocalTasteProfile(next)
          return next
        })
      }
    } catch {
      setCloudLoadError('Could not load the latest team feed right now. Check your connection and retry.')
    } finally {
      setLoadingCloud(false)
      if (showSpinner) setRefreshingCloud(false)
    }
  }, [])

  // Live cross-device feed sync + bounded initial pool fetch + reconnect/tab-focus refresh
  useEffect(() => {
    const initialFetchTimer = window.setTimeout(() => {
      void refreshCloudData(false)
    }, 0)

    const unsubscribe = subscribeToPublishedMoments(
      (liveMoments) => {
        // Trust the live snapshot so deletions and clean-slate resets reflect immediately on every device
        setCloudMoments(liveMoments)
        setCloudLoadError(null)
        setLoadingCloud(false)
      },
      () => {
        setCloudLoadError('Live updates paused. Tap Refresh to check for new team posts.')
        setLoadingCloud(false)
      },
    )

    const handleOnline = () => {
      void refreshCloudData(false)
    }
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void refreshCloudData(false)
      }
    }
    window.addEventListener('online', handleOnline)
    document.addEventListener('visibilitychange', handleVisibility)

    return () => {
      window.clearTimeout(initialFetchTimer)
      unsubscribe()
      window.removeEventListener('online', handleOnline)
      document.removeEventListener('visibilitychange', handleVisibility)
    }
  }, [refreshCloudData])

  const availableTracks = useMemo<ClassicalTrack[]>(
    () => [...BUILT_IN_CLASSICAL_TRACKS, ...customTracks],
    [customTracks],
  )

  const activeTrack = useMemo(
    () => (activeTrackId ? resolveTrackById(activeTrackId, customTracks) : null),
    [activeTrackId, customTracks],
  )

  const currentCardTrack = useMemo(() => {
    if (activeTrack) return activeTrack
    const firstId = todaysPlaylistIds[0] ?? BUILT_IN_CLASSICAL_TRACKS[0].id
    return resolveTrackById(firstId, customTracks) ?? BUILT_IN_CLASSICAL_TRACKS[0]
  }, [activeTrack, todaysPlaylistIds, customTracks])

  const currentUid = auth.currentUser?.uid ?? null

  const refreshLiveStories = useCallback(async () => {
    const items = await loadActiveStories()
    setLiveStories(items)
  }, [])

  useEffect(() => {
    let active = true
    void loadActiveStories().then((items) => {
      if (active) setLiveStories(items)
    })
    return () => {
      active = false
    }
  }, [])

  const liveStoryGroups = useMemo(
    () => groupStoriesByAuthor(liveStories, taste.seenStoryIds, currentUid),
    [liveStories, taste.seenStoryIds, currentUid],
  )

  const handleCommentCountChange = useCallback((momentId: string, delta: number) => {
    setCloudMoments((prev) =>
      prev.map((m) =>
        m.id === momentId
          ? { ...m, commentCount: Math.max(0, (m.commentCount ?? 0) + delta) }
          : m,
      ),
    )
    setCommentsTarget((curr) =>
      curr && curr.id === momentId
        ? { ...curr, commentCount: Math.max(0, (curr.commentCount ?? 0) + delta) }
        : curr,
    )
    setDetailTarget((curr) =>
      curr && curr.id === momentId
        ? { ...curr, commentCount: Math.max(0, (curr.commentCount ?? 0) + delta) }
        : curr,
    )
  }, [])

  const audioPageTrack = useMemo(
    () => (audioPageTrackId ? resolveTrackById(audioPageTrackId, customTracks) : null),
    [audioPageTrackId, customTracks],
  )

  const playTrackById = useCallback(
    (trackId: string, startSec?: number | null, durationSec?: number | null) => {
      const target = resolveTrackById(trackId, customTracksRef.current)
      if (!target) {
        showToast('That song is currently unavailable.')
        return
      }
      const hasClip = (startSec ?? 0) > 0 || (durationSec ?? 0) > 0
      const ok = classicalPlayer.play(
        target,
        hasClip ? { startSec, durationSec, loop: true } : undefined,
      )
      if (ok) {
        setActiveTrackId(target.id)
        setIsMusicPlaying(true)
      }
    },
    [showToast],
  )

  const handleToggleTrack = useCallback(
    (trackId: string, startSec?: number | null, durationSec?: number | null) => {
      if (activeTrackIdRef.current === trackId && classicalPlayer.isPlaying()) {
        classicalPlayer.pause()
        setIsMusicPlaying(false)
        return
      }
      playTrackById(trackId, startSec, durationSec)
    },
    [playTrackById],
  )

  const handleNextTrack = useCallback(() => {
    const list = todaysPlaylistIdsRef.current
    if (list.length === 0) return
    const currentIdx = activeTrackIdRef.current ? list.indexOf(activeTrackIdRef.current) : -1
    const nextId = list[(currentIdx + 1) % list.length]
    playTrackById(nextId)
  }, [playTrackById])

  const handleStopMusic = useCallback(() => {
    classicalPlayer.stop()
    setIsMusicPlaying(false)
    setActiveTrackId(null)
  }, [])

  useEffect(() => {
    classicalPlayer.setListeners({
      onTrackEnd: () => {
        const list = todaysPlaylistIdsRef.current
        if (list.length === 0) {
          setIsMusicPlaying(false)
          return
        }
        const currentIdx = activeTrackIdRef.current ? list.indexOf(activeTrackIdRef.current) : -1
        const nextId = list[(currentIdx + 1) % list.length]
        const nextTrack = resolveTrackById(nextId, customTracksRef.current)
        if (nextTrack && classicalPlayer.play(nextTrack)) {
          setActiveTrackId(nextTrack.id)
          setIsMusicPlaying(true)
        } else {
          setIsMusicPlaying(false)
        }
      },
      onError: (msg) => {
        setIsMusicPlaying(false)
        showToast(msg)
      },
    })
    return () => {
      classicalPlayer.pause()
      releaseCachedObjectUrls()
    }
  }, [showToast])

  useEffect(() => {
    classicalPlayer.setVolume(musicVolume)
  }, [musicVolume])

  useEffect(() => {
    classicalPlayer.setMuted(musicMuted)
  }, [musicMuted])

  const handleUpdatePlaylist = useCallback((nextIds: string[]) => {
    setTodaysPlaylistIds(nextIds)
    saveLocalTodaysPlaylistIds(nextIds)
  }, [])

  const handleAddCustomTrack = useCallback((track: ClassicalTrack, persistedInCloud: boolean) => {
    setCustomTracks((prev) => {
      const next = [track, ...prev.filter((t) => t.id !== track.id)]
      if (!persistedInCloud) {
        saveLocalCustomTracks(next.filter((t) => t.id.startsWith('localtrk-')))
      }
      return next
    })
    setTodaysPlaylistIds((prev) => {
      if (prev.includes(track.id)) return prev
      const next = [...prev, track.id]
      saveLocalTodaysPlaylistIds(next)
      return next
    })
  }, [])

  const handleDeleteCustomTrack = useCallback(
    async (track: ClassicalTrack) => {
      if (activeTrackIdRef.current === track.id) {
        handleStopMusic()
      }
      if (!track.id.startsWith('localtrk-')) {
        try {
          await deleteClassicalTrackByLeader(track)
        } catch {
          showToast(
            isLeader
              ? 'Could not remove that song right now.'
              : 'Only leaders can remove shared songs.',
          )
          return
        }
      }
      setCustomTracks((prev) => {
        const next = prev.filter((t) => t.id !== track.id)
        saveLocalCustomTracks(next.filter((t) => t.id.startsWith('localtrk-')))
        return next
      })
      setTodaysPlaylistIds((prev) => {
        const next = prev.filter((id) => id !== track.id)
        saveLocalTodaysPlaylistIds(next)
        return next
      })
      showToast('Removed song.')
    },
    [handleStopMusic, isLeader, showToast],
  )

  const allCandidates = useMemo(() => {
    const byId = new Map<string, MomentRecord>()
    for (const m of cloudMoments) byId.set(m.id, m)
    for (const m of localDrafts) {
      if (!byId.has(m.id)) byId.set(m.id, m)
    }
    return Array.from(byId.values())
  }, [cloudMoments, localDrafts])

  const viewerContext = useMemo(
    () => ({ viewerFamilyLabel, nowMs: mountNowMs }),
    [viewerFamilyLabel, mountNowMs],
  )

  const isReelSurface = surface === 'reels' || surface === 'for-you' || surface === 'latest'

  // Rebuild queue when surface/order changes or candidate pool loads (skipping redundant mount pass)
  const hasMountedQueueRef = useRef(false)
  useEffect(() => {
    if (!hasMountedQueueRef.current) {
      hasMountedQueueRef.current = true
      if (reelRef.current) reelRef.current.scrollTop = 0
      return
    }
    if (surface === 'latest') {
      setQueue(rankLatestFeed(allCandidates, tasteRef.current))
    } else if (surface === 'home' && homeOrder === 'latest') {
      setQueue(rankLatestFeed(allCandidates, tasteRef.current))
    } else {
      setQueue(rankFeedWithMMRAndFairness(allCandidates, tasteRef.current, viewerContext))
    }
    if (reelRef.current) {
      reelRef.current.scrollTop = 0
    }
  }, [allCandidates, surface, homeOrder, viewerContext])

  // Deep-link support (?moment=<id>): wait for cloud load, fetch single doc if outside top 25, then scroll.
  const fetchedDeepLinkRef = useRef<string | null>(null)
  useEffect(() => {
    if (!highlightedMomentId || surface !== 'home' || loadingCloud) return
    const existsInPool = allCandidates.some((m) => m.id === highlightedMomentId)
    if (!existsInPool && fetchedDeepLinkRef.current !== highlightedMomentId) {
      fetchedDeepLinkRef.current = highlightedMomentId
      void loadSinglePublishedMoment(highlightedMomentId).then((fetched) => {
        if (fetched) {
          setCloudMoments((prev) =>
            prev.some((m) => m.id === fetched.id) ? prev : [fetched, ...prev],
          )
        }
      })
      return
    }
    const timer = window.setTimeout(() => {
      const node = document.getElementById(`ig-post-${highlightedMomentId}`)
      if (node) node.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }, 180)
    const clear = window.setTimeout(() => setHighlightedMomentId(null), 4000)
    return () => {
      window.clearTimeout(timer)
      window.clearTimeout(clear)
    }
  }, [highlightedMomentId, surface, loadingCloud, allCandidates])

  const stories = useMemo(
    () => buildStoriesTray(allCandidates, taste, viewerContext),
    [allCandidates, taste, viewerContext],
  )

  const familyBreakdown = useMemo(() => {
    const counts = new Map<string, number>()
    for (const m of allCandidates) {
      if (m.status !== 'published') continue
      const fam = m.familyLabel.trim() || 'All Families'
      counts.set(fam, (counts.get(fam) ?? 0) + 1)
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  }, [allCandidates])

  const homeFeedEntries = useMemo(() => {
    const base =
      homeOrder === 'latest'
        ? rankLatestFeed(allCandidates, taste)
        : rankFeedWithMMRAndFairness(allCandidates, taste, viewerContext)
    if (familyFilter === 'all') return base
    return base.filter((e) => e.moment.familyLabel.trim() === familyFilter)
  }, [allCandidates, taste, viewerContext, homeOrder, familyFilter])

  const exploreItems = useMemo(() => {
    const base = rankExploreGrid(allCandidates, taste, exploreCategory)
    const q = exploreSearch.trim().toLowerCase()
    if (!q) return base
    return base.filter(({ moment: m }) => {
      const haystack = `${m.title} ${m.caption} ${m.authorDisplayName} ${m.familyLabel} ${MOMENT_CATEGORY_MAP[m.category].label}`.toLowerCase()
      return haystack.includes(q)
    })
  }, [allCandidates, taste, exploreCategory, exploreSearch])

  const savedMoments = useMemo(
    () => getSavedMoments(allCandidates, taste.savedIds),
    [allCandidates, taste.savedIds],
  )

  const commitTasteUpdate = useCallback(
    (updater: (prev: LocalTasteProfile) => LocalTasteProfile, shouldRerankTail = false) => {
      setTaste((prev) => {
        const next = updater(prev)
        saveLocalTasteProfile(next)
        if (shouldRerankTail && (surface === 'reels' || surface === 'for-you')) {
          setQueue((curr) =>
            rerankUpcomingQueue(curr, activeIndexRef.current, next, {
              viewerFamilyLabel,
              nowMs: Date.now(),
            }),
          )
        }
        return next
      })
    },
    [surface, viewerFamilyLabel],
  )

  // Flush dwell/skip/complete/rewatch signals for the card the viewer just left
  const flushLeavingCard = useCallback(
    (leavingMoment: MomentRecord | undefined) => {
      const state = dwellStartRef.current
      if (!leavingMoment || !state || state.id !== leavingMoment.id) return

      const dwellMs = Date.now() - state.startedMs
      // Ignore synthetic sub-250ms unmounts (React StrictMode remounts, rapid tab switches)
      if (dwellMs < 250) {
        dwellStartRef.current = null
        return
      }
      const fastSkipped = dwellMs < FAST_SKIP_THRESHOLD_MS && !state.completed
      const completed = state.completed || dwellMs >= COMPLETE_DWELL_THRESHOLD_MS

      if (fastSkipped) {
        commitTasteUpdate((prev) => updateLocalAffinity(prev, leavingMoment, 'skip'), true)
      } else if (completed) {
        commitTasteUpdate((prev) => updateLocalAffinity(prev, leavingMoment, 'complete'), true)
      }
      if (state.rewatched) {
        commitTasteUpdate((prev) => updateLocalAffinity(prev, leavingMoment, 'rewatch'), true)
      }

      if (!hasFlushedMomentMetric(leavingMoment.id)) {
        markMomentMetricFlushed(leavingMoment.id)
        void flushMomentWatchMetrics(leavingMoment.id, {
          viewed: true,
          completed,
          rewatched: state.rewatched,
          skipped: fastSkipped,
        })
        commitTasteUpdate((prev) =>
          prev.seenIds.includes(leavingMoment.id)
            ? prev
            : { ...prev, seenIds: [...prev.seenIds.slice(-299), leavingMoment.id] },
        )
      }
      dwellStartRef.current = null
    },
    [commitTasteUpdate],
  )

  const activeEntry = queue[activeIndex] ?? null
  const activeMoment = activeEntry?.moment ?? null

  useEffect(() => {
    if (!isReelSurface || !activeMoment) return
    dwellStartRef.current = {
      id: activeMoment.id,
      startedMs: Date.now(),
      completed: false,
      rewatched: false,
    }
    return () => {
      flushLeavingCard(activeMoment)
    }
  }, [activeMoment?.id, isReelSurface]) // eslint-disable-line react-hooks/exhaustive-deps

  const scrollToIndex = useCallback((idx: number) => {
    const container = reelRef.current
    if (!container) return
    const maxIdx = queueRef.current.length // includes "All Caught Up" interlude
    const bounded = Math.max(0, Math.min(maxIdx, idx))
    const target = container.querySelector<HTMLElement>(`[data-reel-index="${bounded}"]`)
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
    setActiveIndex(bounded)
  }, [])

  // Keep activeIndex tightly synchronized with both IntersectionObserver and scroll snaps
  useEffect(() => {
    if (!isReelSurface) return
    const container = reelRef.current
    if (!container) return
    const cards = Array.from(container.querySelectorAll<HTMLElement>('[data-reel-index]'))
    if (cards.length === 0) return

    const syncFromScroll = () => {
      const h = container.clientHeight
      if (h <= 0) return
      const idx = Math.max(0, Math.min(queueRef.current.length, Math.round(container.scrollTop / h)))
      setActiveIndex(idx)
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.6) {
            const idx = Number((entry.target as HTMLElement).dataset.reelIndex)
            if (Number.isFinite(idx)) setActiveIndex(idx)
          }
        }
      },
      { root: container, threshold: [0.6] },
    )
    cards.forEach((card) => observer.observe(card))
    container.addEventListener('scroll', syncFromScroll, { passive: true })
    return () => {
      observer.disconnect()
      container.removeEventListener('scroll', syncFromScroll)
    }
  }, [queue.length, surface, isReelSurface])

  const patchMomentCount = (momentId: string, field: 'amenCount' | 'loveCount' | 'saveCount', delta: number) => {
    const updater = (m: MomentRecord) =>
      m.id === momentId ? { ...m, [field]: Math.max(0, m[field] + delta) } : m
    setCloudMoments((prev) => prev.map(updater))
    setLocalDrafts((prev) => prev.map(updater))
    setDetailTarget((curr) => (curr && curr.id === momentId ? updater(curr) : curr))
    setQueue((prev) =>
      prev.map((e) => (e.moment.id === momentId ? { ...e, moment: updater(e.moment) } : e)),
    )
  }

  const handleReaction = useCallback(
    (moment: MomentRecord, kind: MomentReactionKind, forceOn = false) => {
      const listKey = kind === 'amen' ? 'reactedAmenIds' : 'reactedLoveIds'
      const otherKey = kind === 'amen' ? 'reactedLoveIds' : 'reactedAmenIds'
      const prevTaste = tasteRef.current
      const already = prevTaste[listKey].includes(moment.id)
      const nextActive = forceOn ? true : !already
      const otherActive = prevTaste[otherKey].includes(moment.id)

      if (kind === 'love' && nextActive) {
        setLoveBurstId(moment.id)
        window.setTimeout(() => setLoveBurstId((curr) => (curr === moment.id ? null : curr)), 420)
      }

      if (already === nextActive) return

      // Synchronously update tasteRef so rapid Amen+Love taps never send a stale otherActive flag.
      const nextList = nextActive
        ? [...prevTaste[listKey].slice(-399), moment.id]
        : prevTaste[listKey].filter((id) => id !== moment.id)
      const optimisticBase = { ...prevTaste, [listKey]: nextList }
      tasteRef.current = nextActive ? updateLocalAffinity(optimisticBase, moment, kind) : optimisticBase

      patchMomentCount(moment.id, kind === 'amen' ? 'amenCount' : 'loveCount', nextActive ? 1 : -1)
      commitTasteUpdate((prev) => {
        const syncedList = nextActive
          ? [...prev[listKey].filter((id) => id !== moment.id).slice(-399), moment.id]
          : prev[listKey].filter((id) => id !== moment.id)
        const withList = { ...prev, [listKey]: syncedList }
        return nextActive ? updateLocalAffinity(withList, moment, kind) : withList
      }, nextActive)

      if (canPublishToCloud && !moment.isShowcase && !moment.id.startsWith('local-')) {
        void toggleMomentReactionInCloud({
          momentId: moment.id,
          kind,
          nextActive,
          otherActive,
        }).then((ok) => {
          if (!ok) {
            patchMomentCount(moment.id, kind === 'amen' ? 'amenCount' : 'loveCount', nextActive ? -1 : 1)
            showToast('Could not sync that reaction right now. Check your connection.')
          }
        })
      } else if (nextActive && !moment.isShowcase && !moment.id.startsWith('local-')) {
        showToast('Saved on this device — sign in with Google to sync counts.')
      }
    },
    [canPublishToCloud, commitTasteUpdate, showToast],
  )

  const handleReactionRef = useRef(handleReaction)
  const activeMomentRef = useRef(activeMoment)
  const modalOpenRef = useRef(false)
  useEffect(() => {
    handleReactionRef.current = handleReaction
  }, [handleReaction])
  useEffect(() => {
    activeMomentRef.current = activeMoment
  }, [activeMoment])
  useEffect(() => {
    modalOpenRef.current =
      composerOpen ||
      storyViewerIndex !== null ||
      storyComposerOpen ||
      liveStoryViewerGroupIdx !== null ||
      storyArchiveOpen ||
      commentsTarget !== null ||
      detailTarget !== null ||
      audioPageTrackId !== null ||
      resetDialogOpen ||
      reportTarget !== null ||
      deleteTarget !== null ||
      replacePhotosTarget !== null ||
      musicDrawerOpen
  }, [
    composerOpen,
    storyViewerIndex,
    storyComposerOpen,
    liveStoryViewerGroupIdx,
    storyArchiveOpen,
    commentsTarget,
    detailTarget,
    audioPageTrackId,
    resetDialogOpen,
    reportTarget,
    deleteTarget,
    replacePhotosTarget,
    musicDrawerOpen,
  ])

  // Keyboard shortcuts on desktop inside dark Reels theater (ArrowUp/ArrowDown/Space/M/L)
  useEffect(() => {
    if (!isReelSurface) return
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      if (
        modalOpenRef.current ||
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT'
      ) {
        return
      }
      if (e.key === 'ArrowDown' || e.key === 'j') {
        e.preventDefault()
        scrollToIndex(activeIndexRef.current + 1)
      } else if (e.key === 'ArrowUp' || e.key === 'k') {
        e.preventDefault()
        scrollToIndex(activeIndexRef.current - 1)
      } else if (e.key === ' ') {
        e.preventDefault()
        setPaused((p) => !p)
      } else if (e.key.toLowerCase() === 'm') {
        setMuted((m) => !m)
      } else if (e.key.toLowerCase() === 'l' && activeMomentRef.current) {
        handleReactionRef.current(activeMomentRef.current, 'love', true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [isReelSurface, scrollToIndex])

  const handleToggleBookmark = (moment: MomentRecord) => {
    const already = tasteRef.current.savedIds.includes(moment.id)
    const nextSaved = !already
    patchMomentCount(moment.id, 'saveCount', nextSaved ? 1 : -1)
    commitTasteUpdate((prev) => {
      const nextIds = nextSaved
        ? [...prev.savedIds.slice(-299), moment.id]
        : prev.savedIds.filter((id) => id !== moment.id)
      const updated = { ...prev, savedIds: nextIds }
      return nextSaved ? updateLocalAffinity(updated, moment, 'save') : updated
    }, nextSaved)
    showToast(nextSaved ? 'Saved in KOINONIA.' : 'Removed from Saved.')
    void toggleMomentBookmarkInCloud({ momentId: moment.id, nextSaved })
  }

  const handleShowLess = (moment: MomentRecord) => {
    setMenuOpenId(null)
    commitTasteUpdate((prev) => updateLocalAffinity(prev, moment, 'show-less'), true)
    setQueue((prev) => prev.filter((e) => e.moment.id !== moment.id))
    showToast(`Got it — showing fewer ${MOMENT_CATEGORY_MAP[moment.category].label} moments.`)
  }

  const handleLeaderHide = async (moment: MomentRecord) => {
    setMenuOpenId(null)
    if (moment.isShowcase || moment.id.startsWith('local-')) {
      handleShowLess(moment)
      return
    }
    try {
      await setMomentStatusByLeader(moment.id, 'hidden')
      setCloudMoments((prev) => prev.filter((m) => m.id !== moment.id))
      showToast(`Hidden "${moment.title}".`)
    } catch {
      showToast('Could not hide moment right now.')
    }
  }

  const handleConfirmLeaderDelete = async () => {
    if (!deleteTarget || deletingMoment) return
    const target = deleteTarget
    if (!isLeader || target.id.startsWith('local-')) {
      setDeleteTarget(null)
      return
    }
    setDeletingMoment(true)
    try {
      await deleteMomentByLeader(target)
      setCloudMoments((prev) => prev.filter((m) => m.id !== target.id))
      setQueue((prev) => prev.filter((e) => e.moment.id !== target.id))
      setDetailTarget((curr) => (curr?.id === target.id ? null : curr))
      setDeleteTarget(null)
      showToast('Post permanently deleted.')
    } catch (err) {
      showToast(extractUserFacingError(err))
    } finally {
      setDeletingMoment(false)
    }
  }

  const handleConfirmCleanSlateReset = async () => {
    if (!isLeader || resettingFeed || resetConfirmText.trim().toUpperCase() !== 'RESET') return
    setResettingFeed(true)
    setResetProgressLabel('Starting clean-slate reset…')
    try {
      const summary = await wipeAllMomentsAndStoriesByLeader((lbl) => setResetProgressLabel(lbl))
      setCloudMoments([])
      setLocalDrafts([])
      setLiveStories([])
      setQueue([])
      setDetailTarget(null)
      setResetDialogOpen(false)
      setResetConfirmText('')
      setResetProgressLabel('')
      showToast(
        `Reset complete: cleared ${summary.momentsDeleted} post${summary.momentsDeleted === 1 ? '' : 's'} & ${summary.storiesDeleted} stor${summary.storiesDeleted === 1 ? 'y' : 'ies'}.`,
      )
    } catch (err) {
      showToast(extractUserFacingError(err))
    } finally {
      setResettingFeed(false)
      setResetProgressLabel('')
    }
  }

  const handleOpenAuthorProfile = useCallback((authorName: string, familyLabel: string) => {
    setViewingProfile({ authorName, familyLabel })
    setSurface('profile')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [])

  const handleResetFeedPreferences = () => {
    setMenuOpenId(null)
    const next = resetLocalTastePreferences(tasteRef.current)
    setTaste(next)
    setQueue(rankFeedWithMMRAndFairness(allCandidates, next, viewerContext))
    setActiveIndex(0)
    showToast('Feed preferences reset.')
  }

  const handleCopyMomentLink = async (moment: MomentRecord) => {
    if (moment.id.startsWith('local-')) {
      showToast('This draft is only on your device — publish to team first to share a link.')
      return
    }
    try {
      const shareUrl = `${window.location.origin}${window.location.pathname}?moment=${encodeURIComponent(moment.id)}`
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(shareUrl)
      }
      showToast('Link copied — share with your team.')
    } catch {
      showToast('Copy the URL to share with your team.')
    }
  }

  const handleDeleteLocalDraft = (draftId: string) => {
    removeLocalMoment(draftId)
    setLocalDrafts((prev) => prev.filter((m) => m.id !== draftId))
    showToast('Removed device draft.')
  }

  const handlePublishLocalDraft = async (draft: MomentRecord) => {
    setPublishError(null)
    if (!canPublishToCloud) {
      showToast('Sign in with the leader Google account to publish saved posters to everyone.')
      ;(onRequestGoogleSignIn ?? onOpenPortal)()
      return
    }
    if (!isLeader) {
      const msg = 'Only the Love Sharing leader can publish saved posters from before to KOINONIA.'
      setPublishError(msg)
      showToast(msg)
      return
    }
    setUploadingDraftId(draft.id)
    try {
      const created = await publishLocalDraftToFirebase(draft)
      removeLocalMoment(draft.id)
      setLocalDrafts((prev) => prev.filter((m) => m.id !== draft.id))
      setCloudMoments((prev) => [created, ...prev.filter((m) => m.id !== created.id)])
      setPublishError(null)
      showToast('Published to the shared team feed!')
    } catch (err) {
      const readable = extractUserFacingError(err)
      setPublishError(readable)
      showToast(readable)
    } finally {
      setUploadingDraftId(null)
    }
  }

  const uploadableLocalDrafts = useMemo(
    () =>
      localDrafts.filter(
        (m) =>
          m.id.startsWith('local-') &&
          m.mediaType === 'photos' &&
          m.mediaItems.some((item) => item.url.startsWith('data:image/')),
      ),
    [localDrafts],
  )

  const handlePublishAllLocalDrafts = async () => {
    if (uploadableLocalDrafts.length === 0 || bulkPublishProgress) return
    setPublishError(null)
    if (!canPublishToCloud) {
      showToast('Sign in with the leader Google account first — your saved photos stay safe on this phone.')
      ;(onRequestGoogleSignIn ?? onOpenPortal)()
      return
    }
    if (!isLeader) {
      const msg = 'Only the Love Sharing leader can publish saved posters from before to KOINONIA.'
      setPublishError(msg)
      showToast(msg)
      return
    }

    const batch = [...uploadableLocalDrafts]
    setBulkPublishProgress({ done: 0, total: batch.length })
    let publishedCount = 0
    let failedCount = 0
    let firstError = ''

    for (let i = 0; i < batch.length; i++) {
      const draft = batch[i]
      setUploadingDraftId(draft.id)
      try {
        const created = await publishLocalDraftToFirebase(draft)
        removeLocalMoment(draft.id)
        setLocalDrafts((prev) => prev.filter((m) => m.id !== draft.id))
        setCloudMoments((prev) => [created, ...prev.filter((m) => m.id !== created.id)])
        publishedCount += 1
      } catch (err) {
        failedCount += 1
        if (!firstError) firstError = extractUserFacingError(err)
      } finally {
        setBulkPublishProgress({ done: i + 1, total: batch.length })
      }
    }

    setUploadingDraftId(null)
    setBulkPublishProgress(null)

    if (failedCount === 0) {
      setPublishError(null)
      showToast(
        `Shared all ${publishedCount} photo post${publishedCount === 1 ? '' : 's'} with everyone!`,
      )
    } else if (publishedCount > 0) {
      const detail = firstError ? ` (${firstError})` : ''
      setPublishError(
        `Shared ${publishedCount} post${publishedCount === 1 ? '' : 's'}, but ${failedCount} stayed on this device${detail}`,
      )
      showToast(
        `Shared ${publishedCount} post${publishedCount === 1 ? '' : 's'}. ${failedCount} stayed on this device.`,
      )
    } else {
      const msg = firstError
        ? `Could not publish yet: ${firstError}`
        : 'Could not upload right now. All your photos stayed safely on this device.'
      setPublishError(msg)
      showToast(msg)
    }
  }

  const handleOpenMomentInReel = (momentId: string) => {
    setSurface('reels')
    const baseQueue = rankFeedWithMMRAndFairness(allCandidates, tasteRef.current, viewerContext)
    const foundIdx = baseQueue.findIndex((e) => e.moment.id === momentId)
    if (foundIdx >= 0) {
      setQueue(baseQueue)
      setActiveIndex(foundIdx)
      window.setTimeout(() => scrollToIndex(foundIdx), 40)
    } else {
      const target = allCandidates.find((m) => m.id === momentId)
      if (target) {
        const nextQueue = [
          {
            moment: target,
            score: 1,
            reason: `Saved · ${target.familyLabel}`,
            isThrowback: false,
            isColdStart: false,
          },
          ...baseQueue,
        ]
        setQueue(nextQueue)
        setActiveIndex(0)
        window.setTimeout(() => scrollToIndex(0), 40)
      }
    }
  }

  const handlePublished = (created: MomentRecord, savedLocallyOnly: boolean) => {
    if (savedLocallyOnly) {
      setLocalDrafts((prev) => [created, ...prev])
      showToast('Saved only on this device. Sign in with Google to share with everyone.')
    } else {
      setCloudMoments((prev) => [created, ...prev.filter((m) => m.id !== created.id)])
      showToast('Published to KOINONIA!')
    }
    setSurface('home')
    setFamilyFilter('all')
    setQueue((prev) => [
      {
        moment: created,
        score: 2,
        reason: `New · ${created.familyLabel}`,
        isThrowback: false,
        isColdStart: true,
      },
      ...prev.filter((e) => e.moment.id !== created.id),
    ])
    setActiveIndex(0)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!reportTarget) return
    try {
      await submitMomentReport({
        momentId: reportTarget.id,
        momentTitle: reportTarget.title,
        reason: reportReason,
        reporterMemberCode: viewerMemberCode,
        reporterMemberId: viewerMemberId,
      })
      showToast('Thank you — sent to leaders for review.')
      setReportTarget(null)
      setReportReason('')
    } catch (err) {
      showToast(extractUserFacingError(err))
    }
  }

  const upNextEntries = queue.slice(activeIndex + 1, activeIndex + 4)

  const handleSelectFamilyShortcut = (familyName: string) => {
    setFamilyFilter((curr) => (curr === familyName ? 'all' : familyName))
    setSurface('home')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  return (
    <div className={`mm-shell ${isReelSurface ? 'mm-shell-cinema' : 'ig-shell-light'}`}>
      {/* Top Bar Contract: 3 clean single-line zones */}
      <header className={`mm-topbar ${isReelSurface ? 'mm-topbar-dark' : 'ig-topbar-mobile'}`}>
        <button
          type="button"
          className="mm-brand-btn kn-brand-trigger"
          aria-label="KOINONIA home"
          onClick={() => {
            setSurface('home')
            setFamilyFilter('all')
            setBrandReplayKey((prev) => prev + 1)
            window.scrollTo({ top: 0, behavior: 'smooth' })
          }}
        >
          <KoinoniaWordmark
            key={`mobile-brand-${brandReplayKey}-${isReelSurface ? 'dark' : 'light'}`}
            variant={isReelSurface ? 'dark' : 'light'}
            size="sm"
            showFlourish
          />
        </button>

        {/* Desktop 4-link nav (only visible inside dark Reels theater) */}
        <nav className="mm-desktop-nav" aria-label="KOINONIA views">
          {(
            [
              { id: 'home', label: 'Home' },
              { id: 'explore', label: 'Explore' },
              { id: 'reels', label: 'Reels' },
              { id: 'saved', label: 'Saved' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={`mm-nav-link ${surface === tab.id || (tab.id === 'reels' && isReelSurface) ? 'is-active' : ''}`}
              aria-current={surface === tab.id ? 'page' : undefined}
              onClick={() => {
                setSurface(tab.id)
                setActiveIndex(0)
              }}
            >
              {tab.label}
            </button>
          ))}
        </nav>

        {/* Mobile quick header actions */}
        <div className="ig-mobile-header-actions">
          <button
            type="button"
            className={`ig-mobile-music-btn ${isMusicPlaying ? 'is-playing' : ''}`}
            onClick={() => setMusicDrawerOpen(true)}
            aria-label="Open Today's Classicals"
          >
            <Music2 size={18} strokeWidth={2} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="mm-portal-btn"
            onClick={onOpenPortal}
          >
            <UserCircle size={15} aria-hidden="true" />
            <span>{portalLabel}</span>
          </button>
        </div>
      </header>

      {/* Persistent Web Left Sidebar (desktop >= 1024px across all surfaces including Reels) */}
      <aside
        className={`ig-left-rail ${isReelSurface ? 'ig-left-rail-dark' : ''}`}
        aria-label="Primary navigation"
      >
        <button
          type="button"
          className="ig-brand-block kn-brand-trigger"
          aria-label="KOINONIA — Love Sharing home"
          onClick={() => {
            setSurface('home')
            setFamilyFilter('all')
            setBrandReplayKey((prev) => prev + 1)
            window.scrollTo({ top: 0, behavior: 'smooth' })
          }}
        >
          <KoinoniaWordmark
            key={`desktop-brand-${brandReplayKey}-${isReelSurface ? 'dark' : 'light'}`}
            variant={isReelSurface ? 'dark' : 'light'}
            size="lg"
            showFlourish
            interactive
            subtitle="by Love Sharing"
          />
        </button>

          <nav className="ig-rail-nav">
            <button
              type="button"
              className={`ig-rail-link ${surface === 'home' ? 'is-active' : ''}`}
              aria-current={surface === 'home' ? 'page' : undefined}
              onClick={() => setSurface('home')}
            >
              <Home size={22} strokeWidth={surface === 'home' ? 2.3 : 1.85} aria-hidden="true" />
              <span>Home</span>
            </button>
            <button
              type="button"
              className={`ig-rail-link ${surface === 'explore' ? 'is-active' : ''}`}
              aria-current={surface === 'explore' ? 'page' : undefined}
              onClick={() => setSurface('explore')}
            >
              <Search size={22} strokeWidth={surface === 'explore' ? 2.3 : 1.85} aria-hidden="true" />
              <span>Explore</span>
            </button>
            <button
              type="button"
              className={`ig-rail-link ${isReelSurface ? 'is-active' : ''}`}
              aria-current={isReelSurface ? 'page' : undefined}
              onClick={() => {
                setSurface('reels')
                setActiveIndex(0)
              }}
            >
              <Clapperboard size={22} strokeWidth={isReelSurface ? 2.3 : 1.85} aria-hidden="true" />
              <span>Reels</span>
            </button>
            <button
              type="button"
              className={`ig-rail-link ${surface === 'saved' ? 'is-active' : ''}`}
              aria-current={surface === 'saved' ? 'page' : undefined}
              onClick={() => setSurface('saved')}
            >
              <Bookmark size={22} strokeWidth={surface === 'saved' ? 2.3 : 1.85} aria-hidden="true" />
              <span>Saved</span>
            </button>
            <button
              type="button"
              className="ig-rail-link"
              onClick={() => setComposerOpen(true)}
            >
              <Plus size={22} strokeWidth={2} aria-hidden="true" />
              <span>Create</span>
            </button>
            <button
              type="button"
              className={`ig-rail-link ${isMusicPlaying ? 'is-active' : ''}`}
              onClick={() => setMusicDrawerOpen(true)}
            >
              <Music2 size={22} strokeWidth={isMusicPlaying ? 2.3 : 1.85} aria-hidden="true" />
              <span>Songs</span>
            </button>
            <button
              type="button"
              className={`ig-rail-link ${surface === 'profile' ? 'is-active' : ''}`}
              aria-current={surface === 'profile' ? 'page' : undefined}
              onClick={() => {
                setViewingProfile(null)
                setSurface('profile')
              }}
            >
              <UserCircle size={22} strokeWidth={surface === 'profile' ? 2.3 : 1.85} aria-hidden="true" />
              <span>Profile</span>
            </button>
          </nav>

          <div className="ig-rail-bottom">
            <button
              type="button"
              className="ig-portal-rail-btn"
              onClick={onOpenPortal}
            >
              <UserCircle size={20} strokeWidth={1.9} aria-hidden="true" />
              <span>{portalLabel}</span>
            </button>
            <p className="ig-rail-note">
              {canPublishToCloud
                ? viewerDisplayName
                  ? `Signed in · ${viewerDisplayName}`
                  : 'Signed in · Ready to share'
                : 'Sign in with Google to post, like, and sync'}
            </p>
          </div>
      </aside>

      {toast ? (
        <div className="mm-toast" role="status" aria-live="polite">
          {toast}
        </div>
      ) : null}

      {surface === 'home' ? (
        <div className="ig-home-layout">
          <main className="ig-feed-col" aria-label="Love Sharing team feed">
            <h1 className="sr-only">KOINONIA — Love Sharing Community Feed</h1>
            {/* Instagram-style 24-Hour Stories Tray */}
            <section className="ig-stories-card" aria-label="Stories">
              <div className="ig-stories-strip">
                {/* + Your Story circle */}
                <button
                  type="button"
                  className="ig-story-chip ls-your-story-chip"
                  onClick={() => {
                    setStoryComposerInitialTrackId(null)
                    setStoryComposerOpen(true)
                  }}
                >
                  <span className="ig-story-ring ls-add-story-ring">
                    <span className="ls-add-story-inner">
                      <Plus size={22} strokeWidth={2.2} aria-hidden="true" />
                    </span>
                  </span>
                  <span className="ig-story-label">Your story</span>
                </button>

                {/* Live 24-hour Stories grouped by member */}
                {liveStoryGroups.map((grp, idx) => {
                  const first = grp.stories[0]
                  const label =
                    currentUid && grp.authorUid === currentUid
                      ? 'Your live'
                      : grp.authorDisplayName.split(' ')[0]
                  return (
                    <button
                      key={grp.authorUid}
                      type="button"
                      className={`ig-story-chip ${grp.hasUnviewed ? 'is-unseen' : 'is-seen'}`}
                      onClick={() => setLiveStoryViewerGroupIdx(idx)}
                    >
                      <span className="ig-story-ring">
                        <img
                          src={first.mediaUrl}
                          alt={grp.authorDisplayName}
                          referrerPolicy="no-referrer"
                        />
                      </span>
                      <span className="ig-story-label">{label}</span>
                    </button>
                  )
                })}

                {/* Existing highlight stories */}
                {stories.slice(0, 6).map((story, idx) => {
                  const cover = story.moment.mediaItems[0]
                  const famLower = story.moment.familyLabel.trim().toLowerCase()
                  const shortLabel =
                    famLower === 'all fellowship' || famLower === 'all families' || !famLower
                      ? story.moment.authorDisplayName.trim().split(/\s+/)[0] ||
                        story.moment.title.trim().split(/\s+/)[0] ||
                        'Highlight'
                      : story.moment.familyLabel
                  return (
                    <button
                      key={story.moment.id}
                      type="button"
                      className={`ig-story-chip ${story.seen ? 'is-seen' : 'is-unseen'}`}
                      onClick={() => setStoryViewerIndex(idx)}
                    >
                      <span className="ig-story-ring">
                        <img
                          src={cover?.posterUrl || cover?.url}
                          alt={story.moment.title}
                          referrerPolicy="no-referrer"
                        />
                      </span>
                      <span className="ig-story-label">{shortLabel}</span>
                    </button>
                  )
                })}

                {/* Archive shortcut for signed-in members */}
                {canPublishToCloud ? (
                  <button
                    type="button"
                    className="ig-story-chip ls-archive-story-chip"
                    onClick={() => setStoryArchiveOpen(true)}
                  >
                    <span className="ig-story-ring ls-archive-ring">
                      <span className="ls-archive-inner">
                        <Archive size={18} strokeWidth={1.9} aria-hidden="true" />
                      </span>
                    </span>
                    <span className="ig-story-label">Archive</span>
                  </button>
                ) : null}
              </div>
            </section>

            {/* Clean Team Feed Order & Family Filter Bar */}
            <div className="ig-filter-bar">
              <div className="ig-order-switch" role="tablist" aria-label="Feed order">
                <button
                  type="button"
                  role="tab"
                  aria-selected={homeOrder === 'for-you'}
                  className={`ig-order-btn ${homeOrder === 'for-you' ? 'is-active' : ''}`}
                  onClick={() => setHomeOrder('for-you')}
                >
                  For You
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={homeOrder === 'latest'}
                  className={`ig-order-btn ${homeOrder === 'latest' ? 'is-active' : ''}`}
                  onClick={() => setHomeOrder('latest')}
                >
                  Latest
                </button>
              </div>

              <div className="ig-family-strip" aria-label="Filter by family">
                <button
                  type="button"
                  className={`ig-fam-btn ${familyFilter === 'all' ? 'is-active' : ''}`}
                  onClick={() => setFamilyFilter('all')}
                >
                  All Team
                </button>
                {familyBreakdown
                  .filter(([famName]) => {
                    const lower = famName.trim().toLowerCase()
                    return lower !== 'all fellowship' && lower !== 'all families'
                  })
                  .map(([famName]) => (
                    <button
                      key={famName}
                      type="button"
                      className={`ig-fam-btn ${familyFilter === famName ? 'is-active' : ''}`}
                      onClick={() => setFamilyFilter(famName)}
                    >
                      {famName}
                    </button>
                  ))}
              </div>
              <button
                type="button"
                className={`ig-refresh-btn ${refreshingCloud ? 'is-spinning' : ''}`}
                onClick={() => void refreshCloudData(true)}
                aria-label="Refresh team feed"
                title="Refresh team feed"
                disabled={refreshingCloud}
              >
                <RefreshCw size={15} aria-hidden="true" />
              </button>
            </div>

            {authError ? (
              <div className="ig-sync-error" role="alert">
                <span>{authError}</span>
                {onClearAuthError ? (
                  <button type="button" onClick={onClearAuthError}>
                    Dismiss
                  </button>
                ) : null}
              </div>
            ) : null}

            {publishError ? (
              <div className="ig-sync-error" role="alert">
                <span>{publishError}</span>
                <button type="button" onClick={() => setPublishError(null)}>
                  Dismiss
                </button>
              </div>
            ) : null}

            {cloudLoadError ? (
              <div className="ig-sync-error" role="alert">
                <span>{cloudLoadError}</span>
                <button
                  type="button"
                  onClick={() => void refreshCloudData(true)}
                  disabled={refreshingCloud}
                >
                  Retry
                </button>
              </div>
            ) : null}

            {uploadableLocalDrafts.length > 0 && (isLeader || !canPublishToCloud) ? (
              <div className="ig-bulk-sync-banner" role="status">
                <div className="ig-bulk-sync-copy">
                  <strong>
                    {uploadableLocalDrafts.length} photo post
                    {uploadableLocalDrafts.length === 1 ? '' : 's'} saved only on this phone
                  </strong>
                  <span>
                    {bulkPublishProgress
                      ? `Uploading ${Math.min(bulkPublishProgress.done + 1, bulkPublishProgress.total)} of ${bulkPublishProgress.total} to the shared feed…`
                      : isLeader
                        ? 'Leader action: push them to everyone now without re-posting.'
                        : 'Leader privilege: sign in with the leader Google account to publish them all.'}
                  </span>
                </div>
                <button
                  type="button"
                  className="ig-local-upload-btn"
                  disabled={Boolean(bulkPublishProgress) || Boolean(uploadingDraftId)}
                  onClick={() => void handlePublishAllLocalDrafts()}
                >
                  <UploadCloud size={15} aria-hidden="true" />
                  <span>
                    {bulkPublishProgress
                      ? `${bulkPublishProgress.done}/${bulkPublishProgress.total}`
                      : isLeader
                        ? uploadableLocalDrafts.length === 1
                          ? 'Publish to Team'
                          : `Publish All (${uploadableLocalDrafts.length})`
                        : 'Leader Sign In'}
                  </span>
                </button>
              </div>
            ) : null}

            {!canPublishToCloud && uploadableLocalDrafts.length === 0 ? (
              <div className="ig-mobile-signin-strip" role="status">
                <span>Sign in with Google to post, like, and sync with the team.</span>
                <button
                  type="button"
                  className="mm-btn-primary ig-mobile-signin-btn"
                  onClick={onRequestGoogleSignIn ?? onOpenPortal}
                >
                  Sign in with Google
                </button>
              </div>
            ) : null}

            {loadingCloud && homeFeedEntries.length === 0 ? (
              <div className="ig-post-list" aria-busy="true" aria-label="Loading posts">
                <InstagramPostSkeleton />
                <InstagramPostSkeleton />
              </div>
            ) : homeFeedEntries.length === 0 ? (
              <div className="ig-empty-state">
                <div className="ig-empty-icon-ring" aria-hidden="true">
                  <Camera size={32} strokeWidth={1.5} />
                </div>
                <h2>{familyFilter === 'all' ? 'No posts yet' : `No posts for ${familyFilter}`}</h2>
                <p>
                  {familyFilter === 'all'
                    ? 'When you share a photo or multi-photo post on KOINONIA, it will appear here for everyone in real time.'
                    : 'Try viewing all families or share the first post for this group.'}
                </p>
                <div className="ig-empty-actions">
                  <button
                    type="button"
                    className="mm-btn-primary"
                    onClick={() => setComposerOpen(true)}
                  >
                    <Plus size={16} aria-hidden="true" />
                    <span>{familyFilter === 'all' ? 'Create first post' : 'Create post'}</span>
                  </button>
                  {familyFilter !== 'all' ? (
                    <button
                      type="button"
                      className="mm-btn-secondary"
                      onClick={() => setFamilyFilter('all')}
                    >
                      Show all team
                    </button>
                  ) : null}
                </div>
              </div>
            ) : (
              <div className="ig-post-list">
                {homeFeedEntries.map((entry) => {
                  const m = entry.moment
                  return (
                    <InstagramPostCard
                      key={m.id}
                      moment={m}
                      reason={entry.reason}
                      amenActive={taste.reactedAmenIds.includes(m.id)}
                      loveActive={taste.reactedLoveIds.includes(m.id)}
                      savedActive={taste.savedIds.includes(m.id)}
                      isLeader={isLeader}
                      highlighted={highlightedMomentId === m.id}
                      onReaction={handleReaction}
                      onToggleBookmark={handleToggleBookmark}
                      onCopyLink={(target) => void handleCopyMomentLink(target)}
                      onOpenInReels={handleOpenMomentInReel}
                      onSelectFamily={handleSelectFamilyShortcut}
                      onOpenAuthorProfile={handleOpenAuthorProfile}
                      onShowLess={handleShowLess}
                      onReport={(target) => {
                        setReportTarget(target)
                        setReportReason('')
                      }}
                      onLeaderHide={(target) => void handleLeaderHide(target)}
                      onLeaderReplacePhotos={(target) => setReplacePhotosTarget(target)}
                      onLeaderDelete={(target) => setDeleteTarget(target)}
                      activeTrackId={activeTrackId}
                      isMusicPlaying={isMusicPlaying}
                      onToggleTrack={handleToggleTrack}
                      onOpenComments={(target) => setCommentsTarget(target)}
                      onOpenAudioPage={(tid) => setAudioPageTrackId(tid)}
                      onPublishLocalDraft={
                        isLeader || !canPublishToCloud
                          ? (target) => void handlePublishLocalDraft(target)
                          : undefined
                      }
                      onDeleteLocalDraft={handleDeleteLocalDraft}
                      uploadingDraft={uploadingDraftId === m.id}
                    />
                  )
                })}

                <section className="ig-caught-up" aria-label="You are all caught up">
                  <div className="kn-caught-up-mark">
                    <KoinoniaWordmark
                      variant="light"
                      size="md"
                      showFlourish
                      subtitle="by Love Sharing"
                    />
                  </div>
                  <h2>You’re all caught up</h2>
                  <p>
                    You’ve seen every recent post on KOINONIA. Watch in Reels or
                    share a new photo moment.
                  </p>
                  <div className="ig-empty-actions">
                    <button
                      type="button"
                      className="mm-btn-primary"
                      onClick={() => setComposerOpen(true)}
                    >
                      Create post
                    </button>
                    <button
                      type="button"
                      className="mm-btn-secondary"
                      onClick={() => {
                        setSurface('reels')
                        setActiveIndex(0)
                      }}
                    >
                      Open Reels
                    </button>
                  </div>
                </section>
              </div>
            )}
          </main>

          {/* Calm Right Team Sidebar (desktop >= 1240px) */}
          <aside className="ig-right-rail" aria-label="Team access and families">
            <div className="ig-team-panel">
              <div className="ig-team-badge-row">
                <span className="ig-team-monogram kn-monogram-badge" aria-hidden="true">
                  <KoinoniaMark variant="dark" size={24} framed />
                </span>
                <div>
                  <strong className="ig-team-title">
                    <KoinoniaWordmark variant="light" size="sm" showFlourish={false} />
                  </strong>
                  <p className="ig-team-sub">
                    {canPublishToCloud
                      ? viewerFamilyLabel || 'Love Sharing · Verified'
                      : 'Love Sharing community feed'}
                  </p>
                </div>
              </div>
              <p className="ig-team-copy">
                {canPublishToCloud
                  ? 'You’re signed in and ready to post photos, like, save, and share moments with everyone.'
                  : 'Sign in directly with Google to post, like, save, and share photos with everyone — no invite code needed.'}
              </p>
              <div className="ig-team-actions">
                <button
                  type="button"
                  className="mm-btn-primary"
                  onClick={() => setComposerOpen(true)}
                >
                  <Plus size={15} aria-hidden="true" />
                  <span>Share Moment</span>
                </button>
                {canPublishToCloud ? (
                  <button
                    type="button"
                    className="mm-btn-secondary"
                    onClick={onOpenPortal}
                  >
                    {portalLabel}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="mm-btn-secondary"
                    onClick={onRequestGoogleSignIn ?? onOpenPortal}
                  >
                    Sign in with Google
                  </button>
                )}
              </div>
              {!canPublishToCloud ? (
                <button
                  type="button"
                  className="ig-clear-link ig-team-portal-link"
                  onClick={onOpenPortal}
                >
                  {portalLabel === 'Portal' ? 'Enter 3-digit code / Open Portal' : portalLabel}
                </button>
              ) : null}
            </div>

            <div className="ig-music-card" aria-label="Today's Worship">
              <div className="ig-music-card-head">
                <h2>
                  <Music2 size={15} aria-hidden="true" />
                  <span>Today&apos;s Worship</span>
                </h2>
                <button
                  type="button"
                  className="ig-clear-link"
                  onClick={() => setMusicDrawerOpen(true)}
                >
                  Manage
                </button>
              </div>
              <div className="ig-music-card-row">
                <button
                  type="button"
                  className={`mm-music-play-circle ${isMusicPlaying ? 'is-active' : ''}`}
                  onClick={() => handleToggleTrack(currentCardTrack.id)}
                  aria-label={
                    isMusicPlaying
                      ? `Pause ${currentCardTrack.title}`
                      : `Play ${currentCardTrack.title}`
                  }
                >
                  {isMusicPlaying ? (
                    <Pause size={14} strokeWidth={2.2} aria-hidden="true" />
                  ) : (
                    <Play size={14} strokeWidth={2.2} aria-hidden="true" />
                  )}
                </button>
                <div className="ig-music-card-copy">
                  <strong>{currentCardTrack.title}</strong>
                  <span>{currentCardTrack.composer}</span>
                </div>
                <div className="ig-music-card-actions">
                  <button
                    type="button"
                    className="mm-music-icon-btn"
                    onClick={handleNextTrack}
                    aria-label="Next classical song"
                  >
                    <SkipForward size={15} aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>

            <div className="ig-families-panel">
              <div className="ig-families-head">
                <h2>
                  <Users size={15} aria-hidden="true" />
                  <span>Our Families</span>
                </h2>
                {familyFilter !== 'all' ? (
                  <button
                    type="button"
                    className="ig-clear-link"
                    onClick={() => setFamilyFilter('all')}
                  >
                    Show all
                  </button>
                ) : null}
              </div>
              <div className="ig-family-list">
                {familyBreakdown.map(([famName, count]) => (
                  <button
                    key={famName}
                    type="button"
                    className={`ig-family-row ${familyFilter === famName ? 'is-active' : ''}`}
                    onClick={() => handleSelectFamilyShortcut(famName)}
                  >
                    <span className="ig-family-row-name">{famName}</span>
                    <span className="ig-family-row-count ls-mono">{count}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="ig-rail-footer">
              <span>KOINONIA · Love Sharing</span>
              <button
                type="button"
                className="ig-clear-link"
                onClick={handleResetFeedPreferences}
              >
                Reset preferences
              </button>
            </div>
          </aside>
        </div>
      ) : isReelSurface ? (
        <main className="mm-theater">
          {/* Primary Vertical Reel Column */}
          <div className="mm-reel-column">
            {/* Compact Mobile Stories Tray tucked cleanly inside scroll stage */}
            <div className="mm-stories-mobile" aria-label="Recent highlights">
              {stories.slice(0, 8).map((story, idx) => {
                const cover = story.moment.mediaItems[0]
                return (
                  <button
                    key={story.moment.id}
                    type="button"
                    className={`mm-story-chip ${story.seen ? 'is-seen' : 'is-unseen'}`}
                    onClick={() => setStoryViewerIndex(idx)}
                  >
                    <span className="mm-story-ring">
                      <img
                        src={cover?.posterUrl || cover?.url}
                        alt={story.moment.title}
                        referrerPolicy="no-referrer"
                      />
                    </span>
                    <span className="mm-story-label">
                      {(() => {
                        const famLower = story.moment.familyLabel.trim().toLowerCase()
                        return famLower === 'all fellowship' || famLower === 'all families' || !famLower
                          ? story.moment.authorDisplayName.trim().split(/\s+/)[0] ||
                              story.moment.title.trim().split(/\s+/)[0] ||
                              'Highlight'
                          : story.moment.familyLabel
                      })()}
                    </span>
                  </button>
                )
              })}
            </div>

            <div className="mm-reel-scroller" ref={reelRef} aria-label="Moments vertical feed">
              {queue.map((entry, idx) => {
                const m = entry.moment
                const isActive = idx === activeIndex
                const amenActive = taste.reactedAmenIds.includes(m.id)
                const loveActive = taste.reactedLoveIds.includes(m.id)
                const savedActive = taste.savedIds.includes(m.id)
                const hasVideo = m.mediaItems[0]?.kind === 'video'

                return (
                  <section
                    key={m.id}
                    data-reel-index={idx}
                    className="mm-reel-slide"
                    aria-label={`${m.title} by ${m.authorDisplayName}`}
                  >
                    <div className="mm-stage-frame">
                      <MomentMediaStage
                        moment={m}
                        isActive={isActive}
                        muted={muted}
                        paused={paused}
                        slideIndex={slideMap[m.id] ?? 0}
                        onSlideChange={(nextSlide) =>
                          setSlideMap((prev) => ({ ...prev, [m.id]: nextSlide }))
                        }
                        onSlideComplete={() => {
                          if (dwellStartRef.current?.id === m.id) {
                            dwellStartRef.current.completed = true
                          }
                        }}
                        onRewatch={() => {
                          if (dwellStartRef.current?.id === m.id) {
                            dwellStartRef.current.rewatched = true
                          }
                        }}
                        onDoubleTapLove={() => handleReaction(m, 'love', true)}
                        onTogglePause={() => setPaused((p) => !p)}
                      />

                      <div className="mm-scrim-top" aria-hidden="true" />
                      <div className="mm-scrim-bottom" aria-hidden="true" />

                      {loveBurstId === m.id ? (
                        <div className="mm-love-burst" aria-hidden="true">
                          <Heart size={82} fill="currentColor" strokeWidth={0} />
                        </div>
                      ) : null}

                      {/* Right-Edge Thumb Action Rail */}
                      <div className="mm-thumb-rail">
                        <button
                          type="button"
                          className={`mm-rail-btn ${amenActive ? 'is-amen' : ''}`}
                          onClick={() => handleReaction(m, 'amen')}
                          aria-label={amenActive ? `Remove Amen on ${m.title}` : `Say Amen to ${m.title}`}
                          aria-pressed={amenActive}
                        >
                          <HeartHandshake size={23} strokeWidth={1.9} aria-hidden="true" />
                          <span className="ls-mono">{compactCount(m.amenCount)}</span>
                        </button>

                        <button
                          type="button"
                          className={`mm-rail-btn ${loveActive ? 'is-love' : ''}`}
                          onClick={() => handleReaction(m, 'love')}
                          aria-label={loveActive ? `Remove Love on ${m.title}` : `Love ${m.title}`}
                          aria-pressed={loveActive}
                        >
                          <Heart
                            size={23}
                            strokeWidth={1.9}
                            fill={loveActive ? 'currentColor' : 'none'}
                            aria-hidden="true"
                          />
                          <span className="ls-mono">{compactCount(m.loveCount)}</span>
                        </button>

                        <button
                          type="button"
                          className="mm-rail-btn"
                          onClick={() => setCommentsTarget(m)}
                          aria-label={`Comments on ${m.title}`}
                        >
                          <MessageCircle size={22} strokeWidth={1.9} aria-hidden="true" />
                          <span className="ls-mono">{compactCount(m.commentCount ?? 0)}</span>
                        </button>

                        <button
                          type="button"
                          className="mm-rail-btn"
                          onClick={() => void handleCopyMomentLink(m)}
                          aria-label={`Share ${m.title}`}
                        >
                          <Send size={20} strokeWidth={1.9} aria-hidden="true" />
                          <span>Share</span>
                        </button>

                        <button
                          type="button"
                          className={`mm-rail-btn ${savedActive ? 'is-saved' : ''}`}
                          onClick={() => handleToggleBookmark(m)}
                          aria-label={savedActive ? `Remove bookmark for ${m.title}` : `Bookmark ${m.title}`}
                          aria-pressed={savedActive}
                        >
                          <Bookmark
                            size={22}
                            strokeWidth={1.9}
                            fill={savedActive ? 'currentColor' : 'none'}
                            aria-hidden="true"
                          />
                          <span className="ls-mono">{compactCount(m.saveCount)}</span>
                        </button>

                        <button
                          type="button"
                          className="mm-rail-btn"
                          onClick={() => (hasVideo ? setMuted((v) => !v) : setPaused((p) => !p))}
                          aria-label={
                            hasVideo
                              ? muted
                                ? 'Unmute video'
                                : 'Mute video'
                              : paused
                                ? 'Resume slideshow'
                                : 'Pause slideshow'
                          }
                        >
                          {hasVideo ? (
                            muted ? (
                              <VolumeX size={21} aria-hidden="true" />
                            ) : (
                              <Volume2 size={21} aria-hidden="true" />
                            )
                          ) : paused ? (
                            <Play size={20} aria-hidden="true" />
                          ) : (
                            <Pause size={20} aria-hidden="true" />
                          )}
                          <span>{hasVideo ? (muted ? 'Muted' : 'Sound') : paused ? 'Play' : 'Pause'}</span>
                        </button>

                        <div className="mm-more-anchor">
                          <button
                            type="button"
                            className="mm-rail-btn"
                            onClick={() => setMenuOpenId((curr) => (curr === m.id ? null : m.id))}
                            aria-label={`More options for ${m.title}`}
                            aria-expanded={menuOpenId === m.id}
                          >
                            <MoreHorizontal size={22} aria-hidden="true" />
                          </button>

                          {menuOpenId === m.id ? (
                            <div className="mm-more-menu" role="menu">
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => handleShowLess(m)}
                              >
                                <ThumbsDown size={15} aria-hidden="true" />
                                <span>Show less like this</span>
                              </button>
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setMenuOpenId(null)
                                  setReportTarget(m)
                                }}
                              >
                                <Flag size={15} aria-hidden="true" />
                                <span>Report moment</span>
                              </button>
                              {isLeader ? (
                                <button
                                  type="button"
                                  role="menuitem"
                                  onClick={() => void handleLeaderHide(m)}
                                >
                                  <X size={15} aria-hidden="true" />
                                  <span>Hide from feed</span>
                                </button>
                              ) : null}
                              <button
                                type="button"
                                role="menuitem"
                                onClick={handleResetFeedPreferences}
                              >
                                <RotateCcw size={15} aria-hidden="true" />
                                <span>Reset feed preferences</span>
                              </button>
                            </div>
                          ) : null}
                        </div>
                      </div>

                      {/* Overlay Caption (Mobile-first, concise, high-contrast over scrim) */}
                      <div className="mm-stage-caption">
                        <p className="mm-meta-line">
                          <span>{entry.reason}</span>
                          <span aria-hidden="true">·</span>
                          <span>{formatRelativeMomentTime(m.createdAtMs)}</span>
                          {hasVideo && m.mediaItems[0]?.durationSec ? (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="ls-mono">
                                {formatDurationLabel(m.mediaItems[0].durationSec)}
                              </span>
                            </>
                          ) : null}
                        </p>
                        <h2 className="mm-caption-title">{m.title}</h2>
                        <p className="mm-caption-body">{m.caption}</p>
                        <p className="mm-author-line">
                          {m.authorDisplayName} · {MOMENT_CATEGORY_MAP[m.category].label}
                          {m.mediaItems.length > 1
                            ? ` · ${(slideMap[m.id] ?? 0) + 1}/${m.mediaItems.length}`
                            : ''}
                        </p>
                        {m.bgTrackId && m.bgTrackTitle ? (
                          <div
                            className={`ig-audio-overlay-pill is-reel ${activeTrackId === m.bgTrackId && isMusicPlaying ? 'is-playing' : ''}`}
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              className="ls-pill-play-trigger"
                              onClick={() =>
                                handleToggleTrack(
                                  m.bgTrackId!,
                                  m.bgTrackStartSec,
                                  m.bgTrackDurationSec,
                                )
                              }
                              aria-label={
                                activeTrackId === m.bgTrackId && isMusicPlaying
                                  ? `Pause ${m.bgTrackTitle}`
                                  : `Play ${m.bgTrackTitle}`
                              }
                            >
                              {activeTrackId === m.bgTrackId && isMusicPlaying ? (
                                <span className="ig-eq-bars" aria-hidden="true">
                                  <i />
                                  <i />
                                  <i />
                                </span>
                              ) : (
                                <Music2 size={13} strokeWidth={2.2} aria-hidden="true" />
                              )}
                            </button>
                            <button
                              type="button"
                              className="ls-pill-title-trigger"
                              onClick={() => setAudioPageTrackId(m.bgTrackId!)}
                            >
                              <span>
                                {m.bgTrackTitle}
                                {m.bgTrackArtist ? ` · ${m.bgTrackArtist}` : ''}
                              </span>
                            </button>
                          </div>
                        ) : null}
                      </div>
                    </div>
                  </section>
                )
              })}

              {/* Anti-Doomscroll Unity Interlude */}
              {queue.length > 0 ? (
              <section
                data-reel-index={queue.length}
                className="mm-reel-slide"
                aria-label="You are all caught up"
              >
                <div className="mm-caught-up-card">
                  <div className="kn-caught-up-mark">
                    <KoinoniaWordmark
                      variant="dark"
                      size="md"
                      showFlourish
                      subtitle="by Love Sharing"
                    />
                  </div>
                  <h2 className="mm-caught-up-title">You’re all caught up</h2>
                  <p className="mm-caught-up-body">
                    Take a quiet moment to thank God for your family, check in on a friend, or add
                    a memory from this week’s gathering.
                  </p>
                  <div className="mm-caught-up-actions">
                    <button
                      type="button"
                      className="mm-btn-primary"
                      onClick={() => setComposerOpen(true)}
                    >
                      <Plus size={16} aria-hidden="true" />
                      <span>Post a Moment</span>
                    </button>
                    <button
                      type="button"
                      className="mm-btn-glass"
                      onClick={() => setSurface('explore')}
                    >
                      Explore past recaps
                    </button>
                    <button
                      type="button"
                      className="mm-btn-text-light"
                      onClick={() => scrollToIndex(0)}
                    >
                      Watch again from top
                    </button>
                  </div>
                </div>
              </section>
              ) : null}
            </div>

            {/* Desktop Stage Step Controls */}
            <div className="mm-step-controls" aria-label="Step through moments">
              <button
                type="button"
                className="mm-step-btn"
                disabled={activeIndex <= 0}
                onClick={() => scrollToIndex(activeIndex - 1)}
                aria-label="Previous moment"
              >
                <ChevronUp size={20} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="mm-step-btn"
                disabled={activeIndex >= queue.length}
                onClick={() => scrollToIndex(activeIndex + 1)}
                aria-label="Next moment"
              >
                <ChevronDown size={20} aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Calm Desktop Theater Right Rail */}
          <aside className="mm-right-rail" aria-label="Moment details and stories">
            <div className="mm-rail-section">
              <div className="mm-rail-section-head">
                <h2 className="mm-rail-heading">Highlights</h2>
                <button
                  type="button"
                  className="mm-btn-post-inline"
                  onClick={() => setComposerOpen(true)}
                >
                  <Plus size={15} aria-hidden="true" />
                  <span>Post</span>
                </button>
              </div>
              <div className="mm-stories-desktop">
                {stories.slice(0, 6).map((story, idx) => {
                  const cover = story.moment.mediaItems[0]
                  return (
                    <button
                      key={story.moment.id}
                      type="button"
                      className={`mm-story-chip ${story.seen ? 'is-seen' : 'is-unseen'}`}
                      onClick={() => setStoryViewerIndex(idx)}
                    >
                      <span className="mm-story-ring">
                        <img
                          src={cover?.posterUrl || cover?.url}
                          alt={story.moment.title}
                          referrerPolicy="no-referrer"
                        />
                      </span>
                      <span className="mm-story-label">
                        {story.moment.familyLabel.trim().toLowerCase() === 'all fellowship' ||
                        story.moment.familyLabel.trim().toLowerCase() === 'all families'
                          ? story.moment.authorDisplayName.trim().split(/\s+/)[0] ||
                            story.moment.title.trim().split(/\s+/)[0] ||
                            'Highlight'
                          : story.moment.familyLabel}
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>

            {activeMoment ? (
              <div className="mm-rail-section mm-detail-card">
                <p className="mm-detail-meta">
                  <span>{activeEntry?.reason}</span>
                  <span aria-hidden="true">·</span>
                  <span>{activeMoment.eventDate}</span>
                </p>
                <h3 className="mm-detail-title">{activeMoment.title}</h3>
                <p className="mm-detail-body">{activeMoment.caption}</p>
                <p className="mm-detail-author">
                  Shared by {activeMoment.authorDisplayName} ·{' '}
                  {MOMENT_CATEGORY_MAP[activeMoment.category].label}
                </p>

                <div className="mm-detail-stats ls-mono">
                  <span>{compactCount(activeMoment.viewCount)} views</span>
                  <span>{compactCount(activeMoment.amenCount)} Amen</span>
                  <span>{compactCount(activeMoment.loveCount)} Love</span>
                  <span>{compactCount(activeMoment.saveCount)} saved</span>
                </div>
              </div>
            ) : (
              <div className="mm-rail-section mm-detail-card">
                <p className="mm-detail-meta">All Caught Up</p>
                <h3 className="mm-detail-title">Fellowship comes first</h3>
                <p className="mm-detail-body">
                  {loadingCloud
                    ? 'Checking for fresh moments…'
                    : 'Every recent highlight has been shown. Browse Explore for evergreen testimonies and event recaps.'}
                </p>
              </div>
            )}

            {upNextEntries.length > 0 ? (
              <div className="mm-rail-section">
                <h2 className="mm-rail-heading">Up Next</h2>
                <div className="mm-upnext-list">
                  {upNextEntries.map((item, offset) => {
                    const targetIdx = activeIndex + 1 + offset
                    const cover = item.moment.mediaItems[0]
                    return (
                      <button
                        key={item.moment.id}
                        type="button"
                        className="mm-upnext-row"
                        onClick={() => scrollToIndex(targetIdx)}
                      >
                        <img
                          src={cover?.posterUrl || cover?.url}
                          alt={item.moment.title}
                          referrerPolicy="no-referrer"
                          className="mm-upnext-thumb"
                        />
                        <div className="mm-upnext-text">
                          <strong>{item.moment.title}</strong>
                          <span>
                            {item.isThrowback ? 'Past recap' : MOMENT_CATEGORY_MAP[item.moment.category].label} ·{' '}
                            {item.moment.familyLabel}
                          </span>
                        </div>
                      </button>
                    )
                  })}
                </div>
              </div>
            ) : null}

            <div className="mm-rail-footer">
              <span>Keys: ↑ ↓ swipe · Space pause · L love</span>
              <button
                type="button"
                className="mm-reset-link"
                onClick={handleResetFeedPreferences}
              >
                Reset feed preferences
              </button>
            </div>
          </aside>
        </main>
      ) : surface === 'explore' ? (
        <main className="mm-grid-page ig-surface-page">
          <div className="mm-grid-head">
            <div>
              <h1 className="mm-grid-title">Explore Team Recaps</h1>
              <p className="mm-grid-sub">
                Search fellowship photos and videos by title, family, or member.
              </p>
            </div>
            <button
              type="button"
              className="mm-btn-primary"
              onClick={() => setComposerOpen(true)}
            >
              <Plus size={16} aria-hidden="true" />
              <span>Share Moment</span>
            </button>
          </div>

          <div className="ig-search-box">
            <Search size={17} aria-hidden="true" />
            <input
              type="search"
              value={exploreSearch}
              onChange={(e) => setExploreSearch(e.target.value)}
              placeholder="Search moments, families, or people…"
              aria-label="Search moments"
            />
            {exploreSearch ? (
              <button
                type="button"
                className="ig-search-clear"
                onClick={() => setExploreSearch('')}
                aria-label="Clear search"
              >
                <X size={15} aria-hidden="true" />
              </button>
            ) : null}
          </div>

          <div className="mm-category-tabs" role="tablist" aria-label="Filter by category">
            <button
              type="button"
              role="tab"
              aria-selected={exploreCategory === 'all'}
              className={`mm-cat-btn ${exploreCategory === 'all' ? 'is-active' : ''}`}
              onClick={() => setExploreCategory('all')}
            >
              All
            </button>
            {MOMENT_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                role="tab"
                aria-selected={exploreCategory === cat.id}
                className={`mm-cat-btn ${exploreCategory === cat.id ? 'is-active' : ''}`}
                onClick={() => setExploreCategory(cat.id)}
              >
                {cat.label}
              </button>
            ))}
          </div>

          {exploreItems.length === 0 ? (
            <div className="mm-empty-card">
              <p>No matching moments found. Try another search or share one now.</p>
              <button
                type="button"
                className="mm-btn-primary"
                onClick={() => {
                  if (exploreSearch) setExploreSearch('')
                  else setComposerOpen(true)
                }}
              >
                {exploreSearch ? 'Clear search' : 'Share Moment'}
              </button>
            </div>
          ) : (
            <div className="mm-explore-grid">
              {exploreItems.map(({ moment: m }) => {
                const cover = m.mediaItems[0]
                return (
                  <button
                    key={m.id}
                    type="button"
                    className="mm-grid-card"
                    onClick={() => handleOpenMomentInReel(m.id)}
                  >
                    <div className="mm-grid-media">
                      <img
                        src={cover?.posterUrl || cover?.url}
                        alt={m.title}
                        referrerPolicy="no-referrer"
                        style={{ objectPosition: cover?.focalPosition ?? 'center center' }}
                      />
                      <div className="mm-grid-scrim" aria-hidden="true" />
                      <div className="mm-grid-overlay">
                        <p className="mm-grid-kicker">
                          {MOMENT_CATEGORY_MAP[m.category].label} · {m.familyLabel}
                        </p>
                        <strong>{m.title}</strong>
                        <span className="ls-mono">
                          {compactCount(m.amenCount)} Amen · {compactCount(m.loveCount)} Love ·{' '}
                          {compactCount(m.saveCount)} saved
                        </span>
                      </div>
                    </div>
                  </button>
                )
              })}
            </div>
          )}
        </main>
      ) : surface === 'profile' ? (
        <ProfileView
          profileName={viewingProfile ? viewingProfile.authorName : viewerDisplayName || 'KOINONIA'}
          profileSublabel={
            viewingProfile
              ? viewingProfile.familyLabel
              : viewerFamilyLabel || (isLeader ? 'Team Leader' : canPublishToCloud ? 'Verified Member' : 'Community Feed')
          }
          isOwnProfile={!viewingProfile}
          isSignedIn={canPublishToCloud}
          isLeader={isLeader}
          posts={
            viewingProfile
              ? allCandidates.filter(
                  (m) =>
                    m.status === 'published' &&
                    m.authorDisplayName.trim().toLowerCase() === viewingProfile.authorName.trim().toLowerCase(),
                )
              : currentUid
                ? allCandidates.filter((m) => m.status === 'published' && (m.authorUid === currentUid || m.id.startsWith('local-')))
                : allCandidates.filter((m) => m.status === 'published')
          }
          savedPosts={savedMoments}
          onBack={() => {
            setViewingProfile(null)
            setSurface('home')
          }}
          onSelectPost={(m) => setDetailTarget(m)}
          onCreatePost={() => setComposerOpen(true)}
          onOpenPortal={onOpenPortal}
          onOpenLeaderReset={
            isLeader
              ? () => {
                  setResetConfirmText('')
                  setResetDialogOpen(true)
                }
              : undefined
          }
        />
      ) : (
        <main className="mm-grid-page ig-surface-page">
          <div className="mm-grid-head">
            <div>
              <h1 className="mm-grid-title">Saved Posts</h1>
              <p className="mm-grid-sub">
                Photos and moments you bookmarked to revisit anytime.
              </p>
            </div>
            <button
              type="button"
              className="mm-btn-secondary"
              onClick={() => setSurface('explore')}
            >
              Browse Explore
            </button>
          </div>

          {savedMoments.length === 0 ? (
            <div className="ig-empty-state">
              <div className="ig-empty-icon-ring" aria-hidden="true">
                <Bookmark size={28} strokeWidth={1.5} />
              </div>
              <h2>No saved posts yet</h2>
              <p>Tap the bookmark icon on any post to keep it here.</p>
              <button
                type="button"
                className="mm-btn-primary"
                onClick={() => setSurface('home')}
              >
                Browse Feed
              </button>
            </div>
          ) : (
            <div className="ig-square-grid">
              {savedMoments.map((m) => {
                const cover = m.mediaItems[0]
                return (
                  <button
                    key={m.id}
                    type="button"
                    className="ig-square-tile"
                    onClick={() => setDetailTarget(m)}
                    aria-label={`Open ${m.title}`}
                  >
                    <img
                      src={cover?.posterUrl || cover?.url}
                      alt={m.title}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                    />
                    {m.mediaItems.length > 1 ? (
                      <span className="ig-tile-badge" aria-label={`${m.mediaItems.length} photos`}>
                        <Layers size={15} strokeWidth={2.2} aria-hidden="true" />
                      </span>
                    ) : null}
                    <div className="ig-tile-hover-overlay" aria-hidden="true">
                      <span className="ls-mono">♥ {m.loveCount}</span>
                      <span className="ls-mono">· {m.commentCount ?? 0}</span>
                    </div>
                  </button>
                )
              })}
            </div>
          )}
        </main>
      )}

      {/* Mobile Bottom Thumb Navigation (<= 56px, 5 crisp Instagram hitboxes >= 44px) */}
      <nav
        className={`mm-bottom-nav ig-bnav-5 ${isReelSurface ? 'is-dark' : 'is-light'}`}
        aria-label="KOINONIA navigation"
      >
        <button
          type="button"
          className={`mm-bnav-btn ${surface === 'home' ? 'is-active' : ''}`}
          aria-current={surface === 'home' ? 'page' : undefined}
          onClick={() => {
            setSurface('home')
            window.scrollTo({ top: 0, behavior: 'smooth' })
          }}
        >
          <Home size={21} strokeWidth={surface === 'home' ? 2.3 : 1.9} aria-hidden="true" />
          <span>Home</span>
        </button>

        <button
          type="button"
          className={`mm-bnav-btn ${surface === 'explore' ? 'is-active' : ''}`}
          aria-current={surface === 'explore' ? 'page' : undefined}
          onClick={() => setSurface('explore')}
        >
          <Compass size={21} strokeWidth={surface === 'explore' ? 2.3 : 1.9} aria-hidden="true" />
          <span>Explore</span>
        </button>

        <button
          type="button"
          className="mm-bnav-btn mm-bnav-post"
          onClick={() => setComposerOpen(true)}
          aria-label="Create a new post"
        >
          <span className="mm-bnav-plus">
            <Plus size={19} strokeWidth={2.4} aria-hidden="true" />
          </span>
          <span>Create</span>
        </button>

        <button
          type="button"
          className={`mm-bnav-btn ${isReelSurface ? 'is-active' : ''}`}
          aria-current={isReelSurface ? 'page' : undefined}
          onClick={() => {
            setSurface('reels')
            setActiveIndex(0)
          }}
        >
          <Clapperboard size={21} strokeWidth={isReelSurface ? 2.3 : 1.9} aria-hidden="true" />
          <span>Reels</span>
        </button>

        <button
          type="button"
          className={`mm-bnav-btn ${surface === 'profile' ? 'is-active' : ''}`}
          aria-current={surface === 'profile' ? 'page' : undefined}
          onClick={() => {
            setViewingProfile(null)
            setSurface('profile')
          }}
        >
          <UserCircle size={21} strokeWidth={surface === 'profile' ? 2.3 : 1.9} aria-hidden="true" />
          <span>Profile</span>
        </button>
      </nav>

      {/* Story Lightbox Viewer */}
      {storyViewerIndex !== null ? (
        <StoryViewerModal
          key={storyViewerIndex}
          stories={stories.map((s) => s.moment)}
          initialIndex={storyViewerIndex}
          onClose={() => setStoryViewerIndex(null)}
          onMarkSeen={(momentId) => {
            commitTasteUpdate((prev) =>
              prev.seenStoryIds.includes(momentId)
                ? prev
                : { ...prev, seenStoryIds: [...prev.seenStoryIds.slice(-199), momentId] },
            )
          }}
          onOpenInReel={handleOpenMomentInReel}
          activeTrackId={activeTrackId}
          isMusicPlaying={isMusicPlaying}
          onToggleTrack={handleToggleTrack}
        />
      ) : null}

      {/* Compact Floating Now-Playing Bar (visible only when playing or track selected & drawer closed) */}
      {activeTrack && isMusicPlaying && !musicDrawerOpen && !composerOpen ? (
        <div className="ig-mini-player" role="region" aria-label="Now playing classical music">
          <button
            type="button"
            className="ig-mini-icon-btn"
            onClick={() => handleToggleTrack(activeTrack.id)}
            aria-label={`Pause ${activeTrack.title}`}
          >
            <Pause size={14} strokeWidth={2.2} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="ig-mini-player-copy"
            onClick={() => setMusicDrawerOpen(true)}
          >
            <strong>{activeTrack.title}</strong>
            <span>Today&apos;s Classicals · {activeTrack.composer}</span>
          </button>
          <button
            type="button"
            className="ig-mini-icon-btn"
            onClick={handleNextTrack}
            aria-label="Play next song"
          >
            <SkipForward size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="ig-mini-icon-btn"
            onClick={handleStopMusic}
            aria-label="Stop music"
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {/* Today's Classicals Playlist & Song Uploader Sheet */}
      <ClassicalPlaylistSheet
        open={musicDrawerOpen}
        onClose={() => setMusicDrawerOpen(false)}
        customTracks={customTracks}
        todaysPlaylistIds={todaysPlaylistIds}
        activeTrackId={activeTrackId}
        isPlaying={isMusicPlaying}
        volume={musicVolume}
        muted={musicMuted}
        isVerifiedGoogle={canPublishToCloud}
        isLeader={isLeader}
        defaultAuthorName={viewerDisplayName}
        onToggleTrack={handleToggleTrack}
        onStop={handleStopMusic}
        onVolumeChange={(v) => {
          setMusicVolume(v)
          if (v > 0 && musicMuted) setMusicMuted(false)
        }}
        onToggleMute={() => setMusicMuted((m) => !m)}
        onUpdatePlaylist={handleUpdatePlaylist}
        onAddCustomTrack={handleAddCustomTrack}
        onDeleteCustomTrack={(track) => void handleDeleteCustomTrack(track)}
        onOpenAudioPage={(tid) => {
          setMusicDrawerOpen(false)
          setAudioPageTrackId(tid)
        }}
        onToast={showToast}
      />

      {/* Post Composer Sheet */}
      <MomentComposerSheet
        open={composerOpen}
        onClose={() => {
          setComposerOpen(false)
          setComposerInitialTrackId(null)
        }}
        onPublished={handlePublished}
        canPublishToCloud={canPublishToCloud}
        defaultAuthorName={viewerDisplayName}
        defaultFamilyLabel={viewerFamilyLabel ?? 'All Families'}
        authorKind={authorKind}
        authorMemberCode={viewerMemberCode}
        familyOptions={familyOptions}
        classicalTracks={availableTracks}
        initialTrackId={composerInitialTrackId}
        onOpenMusicLibrary={() => {
          setComposerOpen(false)
          setMusicDrawerOpen(true)
        }}
        onRequestGoogleSignIn={onRequestGoogleSignIn ?? onOpenPortal}
        authError={authError}
        isLeader={isLeader}
      />

      {/* Live 24-Hour Story Viewer */}
      {liveStoryViewerGroupIdx !== null && liveStoryGroups.length > 0 ? (
        <LiveStoryViewerModal
          groups={liveStoryGroups}
          initialGroupIndex={liveStoryViewerGroupIdx}
          currentUid={currentUid}
          currentDisplayName={viewerDisplayName}
          isLeader={isLeader}
          isSignedIn={canPublishToCloud}
          onClose={() => setLiveStoryViewerGroupIdx(null)}
          onMarkSeen={(storyId) => {
            commitTasteUpdate((prev) =>
              prev.seenStoryIds.includes(storyId)
                ? prev
                : { ...prev, seenStoryIds: [...prev.seenStoryIds.slice(-199), storyId] },
            )
          }}
          onOpenAudioPage={(tid) => setAudioPageTrackId(tid)}
          onStoryChanged={() => void refreshLiveStories()}
          onToggleTrack={handleToggleTrack}
          activeTrackId={activeTrackId}
          isMusicPlaying={isMusicPlaying}
          onRequestGoogleSignIn={onRequestGoogleSignIn ?? onOpenPortal}
        />
      ) : null}

      {/* Story Composer Modal */}
      <StoryComposerModal
        open={storyComposerOpen}
        onClose={() => {
          setStoryComposerOpen(false)
          setStoryComposerInitialTrackId(null)
        }}
        availableTracks={availableTracks}
        authorDisplayName={viewerDisplayName}
        familyLabel={viewerFamilyLabel ?? 'All Families'}
        isSignedIn={canPublishToCloud}
        onRequestGoogleSignIn={onRequestGoogleSignIn ?? onOpenPortal}
        initialTrackId={storyComposerInitialTrackId}
        onPublished={(created) => {
          setLiveStories((prev) => [created, ...prev])
          showToast('Your Story is live for 24 hours!')
        }}
      />

      {/* Story Archive Sheet */}
      <StoryArchiveSheet
        open={storyArchiveOpen}
        authorUid={currentUid}
        onClose={() => setStoryArchiveOpen(false)}
        onChanged={() => void refreshLiveStories()}
      />

      {/* Persistent Comments Sheet (Feed Posts & Reels) */}
      <CommentsSheet
        moment={commentsTarget}
        open={commentsTarget !== null}
        onClose={() => setCommentsTarget(null)}
        isSignedIn={canPublishToCloud}
        currentUid={currentUid}
        isLeader={isLeader}
        authorDisplayName={viewerDisplayName}
        familyLabel={viewerFamilyLabel ?? 'All Families'}
        onRequestGoogleSignIn={onRequestGoogleSignIn ?? onOpenPortal}
        onCommentCountChange={handleCommentCountChange}
      />

      {/* Instagram-style Audio Discovery Page */}
      <AudioPageSheet
        open={audioPageTrack !== null}
        track={audioPageTrack}
        moments={allCandidates}
        stories={liveStories}
        isPlaying={Boolean(audioPageTrack && activeTrackId === audioPageTrack.id && isMusicPlaying)}
        onTogglePlay={(tr) => handleToggleTrack(tr.id)}
        onUseAudio={(tr) => {
          setAudioPageTrackId(null)
          setComposerInitialTrackId(tr.id)
          setComposerOpen(true)
        }}
        onOpenMoment={(m) => {
          setAudioPageTrackId(null)
          handleOpenMomentInReel(m.id)
        }}
        onOpenStory={(st) => {
          setAudioPageTrackId(null)
          const idx = liveStoryGroups.findIndex((g) => g.authorUid === st.authorUid)
          if (idx >= 0) setLiveStoryViewerGroupIdx(idx)
        }}
        onClose={() => setAudioPageTrackId(null)}
      />

      {/* Lightweight Report Dialog */}
      {reportTarget ? (
        <div
          className="mm-sheet-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="mm-report-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setReportTarget(null)
          }}
        >
          <form className="mm-sheet mm-sheet-compact" onSubmit={(e) => void handleSubmitReport(e)}>
            <div className="mm-sheet-handle" aria-hidden="true" />
            <header className="mm-sheet-header">
              <div>
                <h2 id="mm-report-title" className="mm-sheet-title">
                  Report moment
                </h2>
                <p className="mm-sheet-sub">{reportTarget.title}</p>
              </div>
              <button
                type="button"
                className="mm-icon-btn-light"
                onClick={() => setReportTarget(null)}
                aria-label="Cancel report"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </header>
            <div className="mm-sheet-body">
              <label className="mm-field">
                <span>Why should leaders review this moment?</span>
                <textarea
                  value={reportReason}
                  onChange={(e) => setReportReason(e.target.value)}
                  rows={3}
                  maxLength={280}
                  placeholder="Share a brief note…"
                  required
                />
              </label>
            </div>
            <footer className="mm-sheet-footer">
              <button
                type="button"
                className="mm-btn-secondary"
                onClick={() => setReportTarget(null)}
              >
                Cancel
              </button>
              <button type="submit" className="mm-btn-primary">
                Send report
              </button>
            </footer>
          </form>
        </div>
      ) : null}

      {/* Leader-Only Permanent Delete Confirmation Dialog */}
      {deleteTarget && isLeader ? (
        <div
          className="mm-sheet-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="mm-delete-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !deletingMoment) setDeleteTarget(null)
          }}
        >
          <div className="mm-sheet mm-sheet-compact">
            <div className="mm-sheet-handle" aria-hidden="true" />
            <header className="mm-sheet-header">
              <div>
                <h2 id="mm-delete-title" className="mm-sheet-title">
                  Delete this post?
                </h2>
                <p className="mm-sheet-sub">{deleteTarget.title}</p>
              </div>
              <button
                type="button"
                className="mm-icon-btn-light"
                onClick={() => setDeleteTarget(null)}
                aria-label="Cancel delete"
                disabled={deletingMoment}
              >
                <X size={18} aria-hidden="true" />
              </button>
            </header>
            <div className="mm-sheet-body">
              <p className="mm-confirm-copy">
                This will permanently remove this post and its photos from the shared feed for
                everyone. Only leaders have permission to delete posts.
              </p>
            </div>
            <footer className="mm-sheet-footer">
              <button
                type="button"
                className="mm-btn-secondary"
                onClick={() => setDeleteTarget(null)}
                disabled={deletingMoment}
              >
                Cancel
              </button>
              <button
                type="button"
                className="mm-btn-danger"
                onClick={() => void handleConfirmLeaderDelete()}
                disabled={deletingMoment}
              >
                {deletingMoment ? 'Deleting…' : 'Delete Permanently'}
              </button>
            </footer>
          </div>
        </div>
      ) : null}

      {/* Post Detail Modal (opened from Profile or Saved square grids) */}
      <PostDetailModal
        moment={detailTarget}
        loveActive={Boolean(detailTarget && taste.reactedLoveIds.includes(detailTarget.id))}
        amenActive={Boolean(detailTarget && taste.reactedAmenIds.includes(detailTarget.id))}
        savedActive={Boolean(detailTarget && taste.savedIds.includes(detailTarget.id))}
        isLeader={isLeader}
        onClose={() => setDetailTarget(null)}
        onReaction={handleReaction}
        onToggleBookmark={handleToggleBookmark}
        onCopyLink={(target) => void handleCopyMomentLink(target)}
        onOpenComments={(target) => setCommentsTarget(target)}
        onOpenInReels={handleOpenMomentInReel}
        onLeaderReplacePhotos={(target) => setReplacePhotosTarget(target)}
        onLeaderDelete={(target) => setDeleteTarget(target)}
      />

      {/* Leader-Only In-Place High-Resolution Photo Replacement Dialog */}
      <ReplaceMomentPhotosDialog
        moment={isLeader ? replacePhotosTarget : null}
        open={Boolean(isLeader && replacePhotosTarget)}
        onClose={() => setReplacePhotosTarget(null)}
        onReplaced={(updated) => {
          setCloudMoments((prev) => prev.map((m) => (m.id === updated.id ? updated : m)))
          setQueue((prev) =>
            prev.map((entry) =>
              entry.moment.id === updated.id ? { ...entry, moment: updated } : entry,
            ),
          )
          setDetailTarget((curr) => (curr?.id === updated.id ? updated : curr))
          setCommentsTarget((curr) => (curr?.id === updated.id ? updated : curr))
          setReplacePhotosTarget(null)
          showToast('Photos replaced in high quality — caption, time, and comments preserved.')
        }}
      />

      {/* Leader-Only Clean-Slate Reset Confirmation Dialog */}
      {resetDialogOpen && isLeader ? (
        <div
          className="mm-sheet-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="mm-feed-reset-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !resettingFeed) setResetDialogOpen(false)
          }}
        >
          <div className="mm-sheet mm-sheet-compact">
            <div className="mm-sheet-handle" aria-hidden="true" />
            <header className="mm-sheet-header">
              <div>
                <h2 id="mm-feed-reset-title" className="mm-sheet-title">
                  Clean-slate feed reset
                </h2>
                <p className="mm-sheet-sub">Leader-only permanent wipe</p>
              </div>
              <button
                type="button"
                className="mm-icon-btn-light"
                onClick={() => setResetDialogOpen(false)}
                aria-label="Cancel reset"
                disabled={resettingFeed}
              >
                <X size={18} aria-hidden="true" />
              </button>
            </header>
            <div className="mm-sheet-body">
              <p className="mm-confirm-copy">
                This permanently deletes all cloud posts, photos, comments, reactions, 24-hour
                stories, and reports, and clears cached local drafts on this device.
              </p>
              <label className="mm-field">
                <span>Type RESET to confirm</span>
                <input
                  type="text"
                  value={resetConfirmText}
                  onChange={(e) => setResetConfirmText(e.target.value)}
                  placeholder="RESET"
                  disabled={resettingFeed}
                  autoComplete="off"
                />
              </label>
              {resetProgressLabel ? (
                <p className="ls-muted-sm">
                  <Loader2 size={14} className="mm-spin" aria-hidden="true" /> {resetProgressLabel}
                </p>
              ) : null}
            </div>
            <footer className="mm-sheet-footer">
              <button
                type="button"
                className="mm-btn-secondary"
                onClick={() => setResetDialogOpen(false)}
                disabled={resettingFeed}
              >
                Cancel
              </button>
              <button
                type="button"
                className="mm-btn-danger"
                onClick={() => void handleConfirmCleanSlateReset()}
                disabled={resettingFeed || resetConfirmText.trim().toUpperCase() !== 'RESET'}
              >
                {resettingFeed ? 'Resetting…' : 'Wipe All Posts & Stories'}
              </button>
            </footer>
          </div>
        </div>
      ) : null}
    </div>
  )
}
