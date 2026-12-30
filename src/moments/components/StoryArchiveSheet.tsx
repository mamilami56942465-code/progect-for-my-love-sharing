import { useEffect, useState } from 'react'
import { Archive, ArchiveRestore, Eye, Heart, Loader2, MessageCircle, Trash2, X } from 'lucide-react'
import {
  archiveStoryByOwner,
  deleteStoryByOwnerOrLeader,
  loadMyArchivedAndExpiredStories,
} from '../storiesRepository'
import { formatRelativeMomentTime } from '../ranking'
import type { StoryRecord } from '../types'

interface StoryArchiveSheetProps {
  open: boolean
  authorUid?: string | null
  onClose: () => void
  onChanged: () => void
}

export function StoryArchiveSheet({
  open,
  authorUid,
  onClose,
  onChanged,
}: StoryArchiveSheetProps) {
  const [stories, setStories] = useState<StoryRecord[]>([])
  const [loadedKey, setLoadedKey] = useState<string | null>(null)
  const [renderedAtMs, setRenderedAtMs] = useState(0)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const currentKey = open && authorUid ? authorUid : null
  const loading = Boolean(currentKey && loadedKey !== currentKey)

  useEffect(() => {
    if (!currentKey) return
    let active = true
    void loadMyArchivedAndExpiredStories(currentKey)
      .then((items) => {
        if (!active) return
        setError(null)
        setRenderedAtMs(Date.now())
        setStories(items)
        setLoadedKey(currentKey)
      })
      .catch((err) => {
        if (!active) return
        setError(err instanceof Error ? err.message : 'Could not load stories.')
        setLoadedKey(currentKey)
      })
    return () => {
      active = false
    }
  }, [currentKey])

  if (!open) return null

  const now = renderedAtMs

  const handleToggleArchive = async (story: StoryRecord) => {
    setBusyId(story.id)
    setError(null)
    const nextStatus = story.status === 'archived' ? 'active' : 'archived'
    try {
      await archiveStoryByOwner(story.id, nextStatus)
      setStories((prev) =>
        prev.map((s) => (s.id === story.id ? { ...s, status: nextStatus } : s)),
      )
      onChanged()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update story.')
    } finally {
      setBusyId(null)
    }
  }

  const handleDelete = async (story: StoryRecord) => {
    setBusyId(story.id)
    setError(null)
    try {
      await deleteStoryByOwnerOrLeader(story.id)
      setStories((prev) => prev.filter((s) => s.id !== story.id))
      onChanged()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete story.')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div
      className="ls-sheet-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Your Story Archive"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="ls-bottom-sheet ls-archive-sheet">
        <div className="ls-sheet-handle" aria-hidden="true" />
        <div className="ls-sheet-header">
          <div className="ls-sheet-title-wrap">
            <Archive size={18} />
            <h3>Your Stories Archive</h3>
          </div>
          <button
            type="button"
            className="ls-icon-close"
            onClick={onClose}
            aria-label="Close archive"
          >
            <X size={20} />
          </button>
        </div>

        {error && (
          <div className="ls-sheet-error" role="alert">
            {error}
          </div>
        )}

        <div className="ls-archive-content">
          {loading ? (
            <div className="ls-sheet-empty">
              <Loader2 size={20} className="spin" />
              <span>Loading your stories…</span>
            </div>
          ) : stories.length === 0 ? (
            <div className="ls-sheet-empty">
              <Archive size={28} />
              <strong>No stories yet</strong>
              <span>Stories you post stay live for 24 hours and are saved here afterward.</span>
            </div>
          ) : (
            <div className="ls-archive-grid">
              {stories.map((story) => {
                const expired = story.expiresAtMs <= now
                const isBusy = busyId === story.id
                return (
                  <div key={story.id} className="ls-archive-card">
                    <div className="ls-archive-thumb-wrap">
                      <img src={story.mediaUrl} alt={story.textOverlay || 'Story'} />
                      <span className="ls-archive-badge">
                        {story.status === 'archived'
                          ? 'Archived'
                          : expired
                            ? 'Expired'
                            : 'Live'}
                      </span>
                    </div>
                    <div className="ls-archive-meta">
                      <span className="ls-archive-time">{formatRelativeMomentTime(story.createdAtMs)}</span>
                      <div className="ls-archive-stats">
                        <span><Eye size={12} /> {story.viewCount}</span>
                        <span><Heart size={12} /> {story.reactionCount}</span>
                        <span><MessageCircle size={12} /> {story.replyCount}</span>
                      </div>
                    </div>
                    <div className="ls-archive-actions">
                      {!expired && (
                        <button
                          type="button"
                          className="ls-mini-btn"
                          disabled={isBusy}
                          onClick={() => void handleToggleArchive(story)}
                          title={story.status === 'archived' ? 'Restore to tray' : 'Archive'}
                        >
                          {story.status === 'archived' ? (
                            <ArchiveRestore size={14} />
                          ) : (
                            <Archive size={14} />
                          )}
                          <span>{story.status === 'archived' ? 'Restore' : 'Archive'}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        className="ls-mini-btn is-danger"
                        disabled={isBusy}
                        onClick={() => void handleDelete(story)}
                        aria-label="Delete story"
                      >
                        <Trash2 size={14} />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
