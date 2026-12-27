import worshipNightImg from '../assets/images/moments_worship_night_1798365617586.jpg'
import familyFellowshipImg from '../assets/images/moments_family_fellowship_1798365618366.jpg'
import outreachCareImg from '../assets/images/moments_outreach_care_1798365620146.jpg'
import testimonyShareImg from '../assets/images/moments_testimony_share_1798365620016.jpg'
import campusSunriseImg from '../assets/images/moments_campus_sunrise_1798365624278.jpg'
import recapCelebrationImg from '../assets/images/moments_recap_celebration_1798365620124.jpg'
import type { MomentRecord } from './types'

const DAY = 24 * 60 * 60 * 1000
// Fixed historic anchor so starter previews never slide forward past real team uploads.
const PREVIEW_ANCHOR_MS = Date.UTC(2026, 0, 15, 18, 0, 0)

/**
 * Curated Love Sharing starter preview moments using locally bundled artwork.
 * Displayed strictly when no live cloud moments exist yet so visitors see how
 * the team feed works. As soon as the first real moment is uploaded, live team
 * media replaces these previews completely.
 */
export function buildShowcaseMoments(_nowMs = Date.now()): MomentRecord[] {
  return [
    {
      id: 'showcase-worship-friday',
      title: 'Friday Evening Worship',
      caption:
        'Sample preview: Voices lifted together in gratitude inside the fellowship hall. Upload your own worship photos to replace these previews.',
      category: 'worship',
      eventDate: '2026-01-15',
      familyLabel: 'All Families',
      authorDisplayName: 'Preview · Worship',
      authorKind: 'leader',
      mediaType: 'photos',
      mediaItems: [
        {
          url: worshipNightImg,
          alt: 'Students lifting hands during an evening campus worship gathering under warm stage lights',
          kind: 'image',
          focalPosition: 'center 35%',
        },
        {
          url: recapCelebrationImg,
          alt: 'Fellowship members smiling warmly together after the evening service under string lights',
          kind: 'image',
          focalPosition: 'center 42%',
        },
      ],
      status: 'published',
      isShowcase: true,
      bgTrackId: 'canon-in-d',
      bgTrackTitle: 'Canon in D',
      viewCount: 0,
      completeCount: 0,
      rewatchCount: 0,
      skipCount: 0,
      amenCount: 0,
      loveCount: 0,
      saveCount: 0,
      reportCount: 0,
      createdAtMs: PREVIEW_ANCHOR_MS,
      updatedAtMs: PREVIEW_ANCHOR_MS,
    },
    {
      id: 'showcase-family-coffee',
      title: 'Afternoon Word & Coffee',
      caption:
        'Sample preview: Small group gatherings around Scripture and coffee. Real uploads from your families will always appear first.',
      category: 'family',
      eventDate: '2026-01-14',
      familyLabel: 'Family 1',
      authorDisplayName: 'Preview · Family 1',
      authorKind: 'parent',
      mediaType: 'photos',
      mediaItems: [
        {
          url: familyFellowshipImg,
          alt: 'University students reading Bibles together around a coffee tray under green acacia trees',
          kind: 'image',
          focalPosition: 'center 45%',
        },
        {
          url: testimonyShareImg,
          alt: 'Small fellowship circle sharing encouragement overlooking the hills and lake',
          kind: 'image',
          focalPosition: 'center 60%',
        },
      ],
      status: 'published',
      isShowcase: true,
      bgTrackId: 'clair-de-lune',
      bgTrackTitle: 'Clair de Lune',
      viewCount: 0,
      completeCount: 0,
      rewatchCount: 0,
      skipCount: 0,
      amenCount: 0,
      loveCount: 0,
      saveCount: 0,
      reportCount: 0,
      createdAtMs: PREVIEW_ANCHOR_MS - 1 * DAY,
      updatedAtMs: PREVIEW_ANCHOR_MS - 1 * DAY,
    },
    {
      id: 'showcase-outreach-baskets',
      title: 'Saturday Care Baskets',
      caption:
        'Sample preview: Outreach and care days serving neighbors together. Share real service moments using Create.',
      category: 'outreach',
      eventDate: '2026-01-13',
      familyLabel: 'Family 3',
      authorDisplayName: 'Preview · Service',
      authorKind: 'leader',
      mediaType: 'photos',
      mediaItems: [
        {
          url: outreachCareImg,
          alt: 'Student volunteers smiling while packing woven baskets with school notebooks and fresh fruit',
          kind: 'image',
          focalPosition: 'center 40%',
        },
      ],
      status: 'published',
      isShowcase: true,
      bgTrackId: 'prelude-in-c',
      bgTrackTitle: 'Morning Prelude in C',
      viewCount: 0,
      completeCount: 0,
      rewatchCount: 0,
      skipCount: 0,
      amenCount: 0,
      loveCount: 0,
      saveCount: 0,
      reportCount: 0,
      createdAtMs: PREVIEW_ANCHOR_MS - 2 * DAY,
      updatedAtMs: PREVIEW_ANCHOR_MS - 2 * DAY,
    },
    {
      id: 'showcase-campus-sunrise',
      title: 'Dawn Prayer Walk',
      caption:
        'Sample preview: Quiet morning walks lifting up exams, freshmen, and families across campus.',
      category: 'campus',
      eventDate: '2026-01-12',
      familyLabel: 'Family 2',
      authorDisplayName: 'Preview · Campus',
      authorKind: 'member',
      mediaType: 'photos',
      mediaItems: [
        {
          url: campusSunriseImg,
          alt: 'Three students walking with journals along a sunlit misty eucalyptus campus pathway',
          kind: 'image',
          focalPosition: 'center 55%',
        },
      ],
      status: 'published',
      isShowcase: true,
      bgTrackId: 'gymnopedie',
      bgTrackTitle: 'Quiet Reflection',
      viewCount: 0,
      completeCount: 0,
      rewatchCount: 0,
      skipCount: 0,
      amenCount: 0,
      loveCount: 0,
      saveCount: 0,
      reportCount: 0,
      createdAtMs: PREVIEW_ANCHOR_MS - 3 * DAY,
      updatedAtMs: PREVIEW_ANCHOR_MS - 3 * DAY,
    },
    {
      id: 'showcase-testimony-lake',
      title: 'Grace Overlooking the Lake',
      caption:
        'Sample preview: Encouragements and testimonies shared across our fellowship families.',
      category: 'testimony',
      eventDate: '2026-01-10',
      familyLabel: 'Family 4',
      authorDisplayName: 'Preview · Testimony',
      authorKind: 'member',
      mediaType: 'photos',
      mediaItems: [
        {
          url: testimonyShareImg,
          alt: 'Small student circle talking warmly on grass benches overlooking green hills and a lake at sunset',
          kind: 'image',
          focalPosition: 'center 52%',
        },
      ],
      status: 'published',
      isShowcase: true,
      bgTrackId: 'adagio-grace',
      bgTrackTitle: 'Still Waters Adagio',
      viewCount: 0,
      completeCount: 0,
      rewatchCount: 0,
      skipCount: 0,
      amenCount: 0,
      loveCount: 0,
      saveCount: 0,
      reportCount: 0,
      createdAtMs: PREVIEW_ANCHOR_MS - 5 * DAY,
      updatedAtMs: PREVIEW_ANCHOR_MS - 5 * DAY,
    },
    {
      id: 'showcase-recap-semester',
      title: 'Last Semester Evening Recap',
      caption:
        'Sample preview: Throwback gallery layout showing how multi-photo carousels look on phones and laptops.',
      category: 'recap',
      eventDate: '2025-12-20',
      familyLabel: 'All Families',
      authorDisplayName: 'Preview · Archive',
      authorKind: 'leader',
      mediaType: 'photos',
      mediaItems: [
        {
          url: recapCelebrationImg,
          alt: 'Joyful students laughing and clapping outdoors at dusk under warm string lights',
          kind: 'image',
          focalPosition: 'center 48%',
        },
        {
          url: worshipNightImg,
          alt: 'Evening worship hall illuminated with warm amber lights',
          kind: 'image',
          focalPosition: 'center 40%',
        },
        {
          url: familyFellowshipImg,
          alt: 'Outdoor coffee and Scripture circle under acacia shade',
          kind: 'image',
          focalPosition: 'center 45%',
        },
      ],
      status: 'published',
      isShowcase: true,
      bgTrackId: 'ode-to-joy',
      bgTrackTitle: 'Evening Hymn of Joy',
      viewCount: 0,
      completeCount: 0,
      rewatchCount: 0,
      skipCount: 0,
      amenCount: 0,
      loveCount: 0,
      saveCount: 0,
      reportCount: 0,
      createdAtMs: PREVIEW_ANCHOR_MS - 26 * DAY,
      updatedAtMs: PREVIEW_ANCHOR_MS - 26 * DAY,
    },
  ]
}
