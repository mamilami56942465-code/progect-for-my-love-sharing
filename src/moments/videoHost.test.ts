import { describe, expect, it, vi } from 'vitest'
import {
  buildCloudinaryOptimizedVideoUrl,
  buildCloudinaryPosterUrl,
  buildCloudinaryUploadUrl,
  extractYouTubeVideoId,
  isYouTubeEmbedUrl,
  normalizeSmartVideoUrl,
  testCloudinaryPreset,
  validateCloudinaryConfig,
} from './videoHost'

describe('validateCloudinaryConfig', () => {
  it('accepts valid lowercase cloud name, preset, and normalized folder', () => {
    const res = validateCloudinaryConfig({
      cloudName: '  Demo-Cloud_1 ',
      uploadPreset: 'koinonia_videos',
      folder: '/koinonia-videos/',
    })
    expect(res.valid).toBe(true)
    if (res.valid) {
      expect(res.config).toEqual({
        provider: 'cloudinary',
        cloudName: 'demo-cloud_1',
        uploadPreset: 'koinonia_videos',
        folder: 'koinonia-videos',
      })
    }
  })

  it('rejects invalid cloud names, presets, or traversal folders', () => {
    expect(validateCloudinaryConfig({ cloudName: 'x', uploadPreset: 'ok_preset' }).valid).toBe(false)
    expect(validateCloudinaryConfig({ cloudName: 'demo', uploadPreset: 'bad preset!' }).valid).toBe(false)
    expect(
      validateCloudinaryConfig({
        cloudName: 'demo',
        uploadPreset: 'ok_preset',
        folder: 'bad folder?',
      }).valid,
    ).toBe(false)
  })
})

describe('Cloudinary URL helpers', () => {
  const sample = 'https://res.cloudinary.com/demo/video/upload/v1718000000/koinonia/clip.mov'

  it('builds the unsigned upload endpoint safely', () => {
    expect(buildCloudinaryUploadUrl('DemoCloud')).toBe(
      'https://api.cloudinary.com/v1_1/democloud/video/upload',
    )
  })

  it('optimizes Cloudinary video playback URLs to MP4 without double-transforming', () => {
    const opt = buildCloudinaryOptimizedVideoUrl(sample)
    expect(opt).toBe(
      'https://res.cloudinary.com/demo/video/upload/f_mp4,vc_auto,q_auto:good/v1718000000/koinonia/clip.mp4',
    )
    expect(buildCloudinaryOptimizedVideoUrl(opt)).toBe(opt)
  })

  it('derives an automatic JPG cover poster URL from a Cloudinary video URL', () => {
    expect(buildCloudinaryPosterUrl(sample)).toBe(
      'https://res.cloudinary.com/demo/video/upload/so_1,f_jpg,q_auto,w_720/v1718000000/koinonia/clip.jpg',
    )
    expect(buildCloudinaryPosterUrl('https://cdn.example.com/video.mp4')).toBeNull()
  })
})

describe('normalizeSmartVideoUrl', () => {
  it('auto-optimizes Cloudinary video links and attaches poster URL', () => {
    const res = normalizeSmartVideoUrl(
      'https://res.cloudinary.com/demo/video/upload/v123/fellowship.mp4',
    )
    expect(res.valid).toBe(true)
    expect(res.providerLabel).toBe('Cloudinary')
    expect(res.url).toContain('/f_mp4,vc_auto,q_auto:good/')
    expect(res.posterUrl).toContain('/so_1,f_jpg,q_auto,w_720/')
  })

  it('auto-converts Dropbox share links to raw playback', () => {
    const res = normalizeSmartVideoUrl('https://www.dropbox.com/s/abc123/worship.mp4?dl=0')
    expect(res.valid).toBe(true)
    expect(res.providerLabel).toBe('Dropbox')
    expect(res.url).toBe('https://www.dropbox.com/s/abc123/worship.mp4?raw=1')
  })

  it('converts YouTube watch, youtu.be, Shorts, and Live links to privacy-enhanced embeds with HQ poster', () => {
    const id = 'dQw4w9WgXcQ'
    const variants = [
      `https://youtu.be/${id}`,
      `https://www.youtube.com/watch?v=${id}&t=12s`,
      `https://m.youtube.com/shorts/${id}`,
      `https://youtube.com/live/${id}`,
      `https://www.youtube-nocookie.com/embed/${id}`,
    ]
    for (const link of variants) {
      expect(extractYouTubeVideoId(link)).toBe(id)
      const res = normalizeSmartVideoUrl(link)
      expect(res.valid).toBe(true)
      expect(res.providerLabel).toBe('YouTube')
      expect(res.url).toBe(`https://www.youtube-nocookie.com/embed/${id}`)
      expect(res.posterUrl).toBe(`https://i.ytimg.com/vi/${id}/hqdefault.jpg`)
      expect(isYouTubeEmbedUrl(res.url ?? '')).toBe(true)
    }
  })

  it('rejects YouTube channel/playlist URLs, Google Drive, TikTok, and Archive.org details pages', () => {
    expect(extractYouTubeVideoId('https://www.youtube.com/@koinonia')).toBeNull()
    expect(normalizeSmartVideoUrl('https://www.youtube.com/@koinonia').valid).toBe(false)
    expect(normalizeSmartVideoUrl('https://www.youtube.com/playlist?list=PL12345').valid).toBe(false)
    expect(normalizeSmartVideoUrl('https://drive.google.com/file/d/123/view').valid).toBe(false)
    expect(normalizeSmartVideoUrl('https://www.tiktok.com/@user/video/123').valid).toBe(false)
    expect(normalizeSmartVideoUrl('https://archive.org/details/my-clip').valid).toBe(false)
  })

  it('accepts Archive.org direct download and Cloudflare R2 HTTPS links', () => {
    const arch = normalizeSmartVideoUrl('https://archive.org/download/my-clip/worship.mp4')
    expect(arch.valid).toBe(true)
    expect(arch.providerLabel).toBe('Archive.org')

    const r2 = normalizeSmartVideoUrl('https://pub-123.r2.dev/sunday-recap.mp4')
    expect(r2.valid).toBe(true)
    expect(r2.providerLabel).toBe('Cloudflare R2')
  })
})

describe('testCloudinaryPreset', () => {
  const cfg = { provider: 'cloudinary' as const, cloudName: 'demo', uploadPreset: 'unsigned_vid' }

  it('reports verified when Cloudinary rejects the 1-byte dummy payload as invalid video', async () => {
    const mockFetch = vi.fn(async () =>
      new Response(JSON.stringify({ error: { message: 'Invalid video file' } }), { status: 400 }),
    )
    const res = await testCloudinaryPreset(cfg, mockFetch as typeof fetch)
    expect(res.ok).toBe(true)
  })

  it('catches missing upload preset clearly', async () => {
    const mockFetch = vi.fn(async () =>
      new Response(JSON.stringify({ error: { message: 'Upload preset not found' } }), { status: 400 }),
    )
    const res = await testCloudinaryPreset(cfg, mockFetch as typeof fetch)
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error).toMatch(/Could not find preset/i)
  })

  it('catches signed preset mistake clearly', async () => {
    const mockFetch = vi.fn(async () =>
      new Response(JSON.stringify({ error: { message: 'Upload preset must be unsigned' } }), { status: 400 }),
    )
    const res = await testCloudinaryPreset(cfg, mockFetch as typeof fetch)
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error).toMatch(/Unsigned/i)
  })
})
