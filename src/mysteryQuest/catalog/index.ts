import type { MysteryDefinition, MysterySeasonDoc } from '../types'
import { SEASON_1_Q1_MYSTERIES } from './season1Q1'
import { SEASON_1_Q2_MYSTERIES } from './season1Q2'
import { SEASON_1_Q3_MYSTERIES } from './season1Q3'
import { SEASON_1_Q4_MYSTERIES } from './season1Q4'

/**
 * Complete 52-week Season 1 cooperative mystery library.
 * Every week is an original, logically consistent mystery across 12 varied categories.
 */
export const SEASON_1_MYSTERIES: MysteryDefinition[] = [
  ...SEASON_1_Q1_MYSTERIES,
  ...SEASON_1_Q2_MYSTERIES,
  ...SEASON_1_Q3_MYSTERIES,
  ...SEASON_1_Q4_MYSTERIES,
]

export const DEFAULT_SEASON_1_SEED: MysterySeasonDoc = {
  id: 'season-1',
  seasonNumber: 1,
  name: 'Season 1: Fifty-Two Weeks of Discovery',
  description:
    'A full year of cooperative weekly mysteries designed to spark genuine conversation, critical thinking, friendship, and biblical reflection across every Love Sharing family.',
  status: 'active',
  totalWeeks: 52,
  startDate: '2026-01-04',
  createdAt: '2026-01-01T00:00:00.000Z',
  createdBy: 'system',
}

export function getCatalogMysteryById(id: string): MysteryDefinition | undefined {
  return SEASON_1_MYSTERIES.find((m) => m.id === id)
}
