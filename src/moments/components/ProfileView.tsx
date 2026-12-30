import { useState } from 'react'
import { ArrowLeft, Bookmark, Camera, Grid3X3, Layers, Play, Plus, RotateCcw, Settings } from 'lucide-react'
import type { MomentRecord } from '../types'

interface ProfileViewProps {
  profileName: string
  profileSublabel: string
  isOwnProfile: boolean
  isSignedIn: boolean
  isLeader: boolean
  posts: MomentRecord[]
  savedPosts: MomentRecord[]
  totalMembersCount?: number
  onBack?: () => void
  onSelectPost: (moment: MomentRecord) => void
  onCreatePost: () => void
  onOpenPortal: () => void
  onOpenLeaderReset?: () => void
}

const BIO_STORAGE_KEY = 'ls_ig_profile_bio_v1'

function loadLocalBio(): string {
  try {
    return localStorage.getItem(BIO_STORAGE_KEY) ?? ''
  } catch {
    return ''
  }
}

function saveLocalBio(bio: string): void {
  try {
    localStorage.setItem(BIO_STORAGE_KEY, bio.slice(0, 160))
  } catch {
    // Ignore storage errors
  }
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return 'KN'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
}

export function ProfileView({
  profileName,
  profileSublabel,
  isOwnProfile,
  isSignedIn,
  isLeader,
  posts,
  savedPosts,
  totalMembersCount,
  onBack,
  onSelectPost,
  onCreatePost,
  onOpenPortal,
  onOpenLeaderReset,
}: ProfileViewProps) {
  const [tab, setTab] = useState<'posts' | 'saved'>('posts')
  const [bio, setBio] = useState<string>(() => (isOwnProfile ? loadLocalBio() : ''))
  const [editingBio, setEditingBio] = useState(false)
  const [bioDraft, setBioDraft] = useState(bio)

  const displayName = profileName.trim() || (isSignedIn ? 'Fellowship Member' : 'KOINONIA')
  const handle = displayName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/^\.+|\.+$/g, '') || 'koinonia'

  const totalLikes = posts.reduce((acc, m) => acc + Math.max(0, m.loveCount), 0)
  const totalAmens = posts.reduce((acc, m) => acc + Math.max(0, m.amenCount), 0)
  const displayedGrid = tab === 'saved' && isOwnProfile ? savedPosts : posts

  const handleSaveBio = () => {
    const clean = bioDraft.trim().slice(0, 160)
    setBio(clean)
    saveLocalBio(clean)
    setEditingBio(false)
  }

  return (
    <main className="ig-profile-page" aria-label={`${displayName} profile`}>
      {!isOwnProfile && onBack ? (
        <button type="button" className="ig-profile-back" onClick={onBack}>
          <ArrowLeft size={16} aria-hidden="true" />
          <span>Back to feed</span>
        </button>
      ) : null}

      <header className="ig-profile-header">
        <div className="ig-profile-avatar-wrap">
          <div className="ig-profile-avatar" aria-hidden="true">
            {getInitials(displayName)}
          </div>
        </div>

        <div className="ig-profile-info">
          <div className="ig-profile-top-row">
            <h1 className="ig-profile-handle">@{handle}</h1>
            <div className="ig-profile-actions">
              {isOwnProfile ? (
                <>
                  <button
                    type="button"
                    className="ig-profile-btn"
                    onClick={() => {
                      setBioDraft(bio)
                      setEditingBio((curr) => !curr)
                    }}
                  >
                    {editingBio ? 'Cancel' : 'Edit bio'}
                  </button>
                  <button
                    type="button"
                    className="ig-profile-btn"
                    onClick={onOpenPortal}
                  >
                    <Settings size={15} aria-hidden="true" />
                    <span>{isSignedIn ? 'Portal' : 'Sign in'}</span>
                  </button>
                </>
              ) : null}
            </div>
          </div>

          <div className="ig-profile-stats" aria-label="Profile statistics">
            <span>
              <strong className="ls-mono">{posts.length}</strong>{' '}
              {posts.length === 1 ? 'post' : 'posts'}
            </span>
            <span>
              <strong className="ls-mono">{totalLikes}</strong>{' '}
              {totalLikes === 1 ? 'like' : 'likes'}
            </span>
            <span>
              <strong className="ls-mono">
                {totalMembersCount ?? totalAmens}
              </strong>{' '}
              {totalMembersCount !== undefined ? 'members' : totalAmens === 1 ? 'amen' : 'amens'}
            </span>
          </div>

          <div className="ig-profile-bio-block">
            <strong className="ig-profile-realname">{displayName}</strong>
            <span className="ig-profile-sublabel">{profileSublabel}</span>
            {editingBio && isOwnProfile ? (
              <div className="ig-bio-editor">
                <textarea
                  value={bioDraft}
                  onChange={(e) => setBioDraft(e.target.value)}
                  maxLength={160}
                  rows={2}
                  placeholder="Write a short bio for your team profile…"
                  aria-label="Edit profile bio"
                />
                <div className="ig-bio-editor-actions">
                  <button type="button" className="mm-btn-primary" onClick={handleSaveBio}>
                    Save bio
                  </button>
                </div>
              </div>
            ) : bio ? (
              <p className="ig-profile-bio-text">{bio}</p>
            ) : isOwnProfile ? (
              <p className="ig-profile-bio-text is-muted">
                KOINONIA · AMUECSF Love Sharing community member.
              </p>
            ) : null}
          </div>

          {isOwnProfile && isLeader && onOpenLeaderReset ? (
            <button
              type="button"
              className="ig-profile-reset-link"
              onClick={onOpenLeaderReset}
            >
              <RotateCcw size={13} aria-hidden="true" />
              <span>Manage or reset feed (Leader)</span>
            </button>
          ) : null}
        </div>
      </header>

      <div className="ig-profile-tabs" role="tablist" aria-label="Profile media">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'posts'}
          className={`ig-profile-tab ${tab === 'posts' ? 'is-active' : ''}`}
          onClick={() => setTab('posts')}
        >
          <Grid3X3 size={14} aria-hidden="true" />
          <span>Posts</span>
        </button>
        {isOwnProfile ? (
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'saved'}
            className={`ig-profile-tab ${tab === 'saved' ? 'is-active' : ''}`}
            onClick={() => setTab('saved')}
          >
            <Bookmark size={14} aria-hidden="true" />
            <span>Saved</span>
          </button>
        ) : null}
      </div>

      {displayedGrid.length === 0 ? (
        <div className="ig-empty-state">
          <div className="ig-empty-icon-ring" aria-hidden="true">
            {tab === 'saved' ? <Bookmark size={28} strokeWidth={1.5} /> : <Camera size={28} strokeWidth={1.5} />}
          </div>
          <h2>{tab === 'saved' ? 'No saved posts yet' : 'No posts yet'}</h2>
          <p>
            {tab === 'saved'
              ? 'Tap the bookmark icon on any post to keep it in your Saved grid.'
              : isOwnProfile
                ? 'When you share photos, they will appear on your profile grid.'
                : `${displayName} hasn’t shared any posts yet.`}
          </p>
          {isOwnProfile && tab === 'posts' ? (
            <button type="button" className="mm-btn-primary" onClick={onCreatePost}>
              <Plus size={16} aria-hidden="true" />
              <span>Share first photo</span>
            </button>
          ) : null}
        </div>
      ) : (
        <div className="ig-square-grid">
          {displayedGrid.map((m) => {
            const cover = m.mediaItems[0]
            const isMulti = m.mediaItems.length > 1
            const isVideo = cover?.kind === 'video'
            return (
              <button
                key={m.id}
                type="button"
                className="ig-square-tile"
                onClick={() => onSelectPost(m)}
                aria-label={`Open ${m.title}`}
              >
                <img
                  src={cover?.posterUrl || cover?.url}
                  alt={m.title}
                  loading="lazy"
                  referrerPolicy="no-referrer"
                />
                {isMulti ? (
                  <span className="ig-tile-badge" aria-label={`${m.mediaItems.length} photos`}>
                    <Layers size={15} strokeWidth={2.2} aria-hidden="true" />
                  </span>
                ) : isVideo ? (
                  <span className="ig-tile-badge" aria-label="Video post">
                    <Play size={14} fill="currentColor" strokeWidth={0} aria-hidden="true" />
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
  )
}
