import type {
  MysteryCategory,
  MysteryDifficulty,
  MysterySolutionDoc,
  SupportRoleId,
} from './types'

export type GameSceneTheme = 'campus' | 'biblical' | 'buna'

export type GameViewMode = 'intro' | 'solo-prep' | 'table-ceremony' | 'truth-reveal' | 'history'

export type HotspotCoord = {
  xPct: number
  yPct: number
}

export type HeartDeckCard = {
  id: string
  kind: 'scripture' | 'conversation' | 'prayer'
  badge: string
  title: string
  body: string
  subtext?: string
}

export const NATURAL_CATEGORY_LABELS: Record<MysteryCategory, string> = {
  'biblical-historical': 'የመጽሐፍ ቅዱስ ታሪክ',
  'scripture-discovery': 'የቃሉ ሚስጥር',
  'character-decisions': 'የልብ ውሳኔ',
  'logic-deduction': 'የአመክንዮ ሚስጥር',
  'timeline-reconstruction': 'የሰዓት ሚስጥር',
  'pattern-discovery': 'የተደበቀ ምልክት',
  'historical-investigation': 'ታሪካዊ ፍለጋ',
  'ethical-dilemma': 'የሕሊና ምርጫ',
  'everyday-christian-values': 'የጊቢና የሕይወት ሕብረት',
  'general-reasoning': 'ብልሃትና ፍለጋ',
  'information-sharing': 'የጋራ ፍንጭ',
  'creative-narrative': 'አዝናኝ ታሪክ',
}

export const NATURAL_DIFFICULTY_LABELS: Record<MysteryDifficulty, string> = {
  accessible: 'ቀላል',
  moderate: 'መካከለኛ',
  challenging: 'ጠለቅ ያለ',
}

export const NATURAL_ROLE_LABELS: Record<SupportRoleId, string> = {
  'lead-clue-holder': 'ዋና ፍንጭ ያዥ',
  'evidence-investigator': 'ፍንጭ አጣሪ',
  'timeline-investigator': 'ሰዓት ተከታታይ',
  'scripture-researcher': 'ቃል አገናዛቢ',
  'pattern-analyst': 'ልዩነት አዳኝ',
  'alternative-theory-reviewer': 'ጥያቄ ጠያቂ',
  'final-reasoning-presenter': 'ሃሳብ ሰብሳቢ',
}

/**
 * Curated, warm, locally natural Amharic heart-to-heart questions for Ethiopian university
 * Christian fellowship families so members genuinely get to know one another beyond academics.
 */
export const BONUS_FELLOWSHIP_QUESTIONS: readonly string[] = [
  'በዚህ ሳምንት ውስጥ እግዚአብሔር በትንሽ ነገር ያስደሰተህ ወይም ያበረታህ አጋጣሚ ምን ነበር?',
  'በጊቢ ሕይወት ውስጥ “ይህን ቀን መቼም አልረሳውም” የምትለው ደስ የሚል ወይም ያስተማረህ ገጠመኝ ምንድን ነው?',
  'በአስቸጋሪ ወይም በድካም ጊዜ ከጓደኞችህ ወይም ከቤተሰብህ ምን ዓይነት ድጋፍ ብታገኝ ልብህ ይረካል?',
  'ከክርስቶስ ጋር ባለህ ጉዞ ውስጥ ዛሬ ቤተሰብህ እንዲጸልይልህ የምትፈልገው አንድ ነገር ምንድን ነው?',
  'ከዚህ ቤተሰብ አባላት ውስጥ ዛሬ አጠገብህ የተቀመጠውን ሰው በአንድ ጥሩ ባሕርይው ብታመሰግነው ምን ትለዋለህ?',
  'ከምትወዳቸው የመጽሐፍ ቅዱስ ጥቅሶች ውስጥ በፈተና ወይም በጭንቀት ጊዜ ሁልጊዜ የሚያጽናናህ የትኛው ነው?',
]

export const TABLE_PRAYER_PROMPTS: readonly string[] = [
  'በቀኝህ ለተቀመጠው የቤተሰብህ አባል አጭር የፍቅርና የብርታት ጸሎት ጸልይለት።',
  'እጅ ለእጅ ተያይዛችሁ ጌታ ኢየሱስ በዚህ ሳምንት ለቤተሰባችሁ ሰላም፣ ትምህርትና ፍቅር እንዲሰጥ አመስግኑ።',
  'ሁላችሁም በአጭሩ “ጌታ ሆይ ስለዚህ ቤተሰብ አመሰግንሃለሁ” እያላችሁ በተራ የምስጋና ጸሎት አቅርቡ።',
  'በዚህ ሳምንት ፈተና፣ ድካም ወይም ጭንቀት ላለበት የቤተሰብ አባል በአንድ ልብ እግዚአብሔርን ለምኑ።',
]

export function pickSceneTheme(category?: MysteryCategory | null): GameSceneTheme {
  switch (category) {
    case 'biblical-historical':
    case 'scripture-discovery':
    case 'historical-investigation':
    case 'ethical-dilemma':
    case 'character-decisions':
      return 'biblical'
    case 'everyday-christian-values':
    case 'information-sharing':
    case 'creative-narrative':
      return 'buna'
    case 'logic-deduction':
    case 'timeline-reconstruction':
    case 'pattern-discovery':
    case 'general-reasoning':
    default:
      return 'campus'
  }
}

/**
 * Deterministic, balanced 2D coordinates inside the 16:9 visual scene so hotspots
 * never overlap each other or clip against edges on 360px mobile viewports.
 */
const PRESET_HOTSPOTS: readonly HotspotCoord[] = [
  { xPct: 24, yPct: 62 },
  { xPct: 52, yPct: 48 },
  { xPct: 76, yPct: 64 },
  { xPct: 37, yPct: 34 },
  { xPct: 67, yPct: 34 },
  { xPct: 50, yPct: 72 },
]

export function computeHotspotPositions(count: number): HotspotCoord[] {
  if (count <= 0) return []
  const coords: HotspotCoord[] = []
  for (let i = 0; i < count; i += 1) {
    coords.push(PRESET_HOTSPOTS[i % PRESET_HOTSPOTS.length])
  }
  return coords
}

export function resolveInitialGameView(params: {
  hasSession: boolean
  hasSeenIntro: boolean
  isRevealed: boolean
  isTableUnlocked: boolean
}): GameViewMode {
  if (!params.hasSession) return 'intro'
  if (params.isRevealed) return 'truth-reveal'
  if (!params.hasSeenIntro) return 'intro'
  if (params.isTableUnlocked) return 'table-ceremony'
  return 'solo-prep'
}

export function buildHeartConversationDeck(params: {
  solution: MysterySolutionDoc | null
  weekNumber: number
  bonusQuestionIndex: number
}): HeartDeckCard[] {
  const scriptureItem = params.solution?.solution.scriptureReferences[0]
  const primaryPrompt = params.solution?.solution.discussionPrompts[0]
  const bonusPrompt =
    BONUS_FELLOWSHIP_QUESTIONS[
      Math.abs(params.weekNumber + params.bonusQuestionIndex) % BONUS_FELLOWSHIP_QUESTIONS.length
    ]
  const questionText =
    params.bonusQuestionIndex === 0 && primaryPrompt ? primaryPrompt : bonusPrompt

  const prayerText =
    TABLE_PRAYER_PROMPTS[Math.abs(params.weekNumber) % TABLE_PRAYER_PROMPTS.length]

  return [
    {
      id: 'scripture',
      kind: 'scripture',
      badge: '1 · የእግዚአብሔር ቃል',
      title: scriptureItem?.reference ?? 'ምሳሌ 18:13',
      body:
        scriptureItem?.relevance ??
        'ሳንቸኩል በፍቅር ስንደማመጥ የእግዚአብሔር ጥበብና ሰላም በመካከላችን ይገለጣል።',
      subtext: 'ቃሉን አንድ ሰው ጮክ ብሎ ያንብበው',
    },
    {
      id: 'conversation',
      kind: 'conversation',
      badge: '2 · የልብ ወግ',
      title: 'እርስ በርስ እንተዋወቅ',
      body: questionText,
      subtext: 'ሁሉም በተራ ቢያንስ አንድ ዓረፍተ ነገር ይናገር',
    },
    {
      id: 'prayer',
      kind: 'prayer',
      badge: '3 · የጠረጴዛ ጸሎት',
      title: 'አብረን እንጸልይ',
      body: prayerText,
      subtext: 'ስልኮችን አስቀምጠን በአንድ ልብ እንጸልይ',
    },
  ]
}
