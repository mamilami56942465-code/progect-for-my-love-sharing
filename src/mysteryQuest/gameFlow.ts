import type {
  MysteryCategory,
  MysteryDifficulty,
  MysterySolutionDoc,
  SupportRoleId,
} from './types'

export type GameSceneTheme = 'campus' | 'biblical' | 'buna'

/**
 * Complete 5-Act face-to-face mystery journey:
 *   intro -> discovery -> clue -> table -> revelation -> lesson (+ history)
 */
export type GameViewMode =
  | 'intro'
  | 'discovery'
  | 'clue'
  | 'table'
  | 'revelation'
  | 'lesson'
  | 'history'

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

export type MeaningfulLessonCard = {
  id: string
  kind: 'truth' | 'scripture' | 'life' | 'prayer'
  badge: string
  title: string
  body: string
  highlight?: string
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

/**
 * Category-grounded Ethiopian university Christian life reflections & weekly action steps,
 * ensuring every single mystery across all 52 weeks concludes with real practical depth.
 */
const CATEGORY_CAMPUS_WISDOM: Record<
  MysteryCategory,
  { campusAngle: string; weeklyAction: string }
> = {
  'logic-deduction': {
    campusAngle:
      'በዶርም፣ በክፍልና በሕብረት ሕይወት ውስጥ ከፊል ወሬ ሰምቶ በቸኮላ መፍረድ ንጹሕ ጓደኛን ይጎዳል። እውነቱን በትዕግሥት ማጣራት የክርስቶስን ፍቅር ያሳያል።',
    weeklyAction:
      'በዚህ ሳምንት ስለ አንድ ሰው ወሬ ስትሰማ ከማመንህ በፊት “ሙሉ ታሪኩን አውቃለሁን?” ብለህ ራስህን ጠይቅ፤ በፍቅርም አጣራ።',
  },
  'biblical-historical': {
    campusAngle:
      'በመጽሐፍ ቅዱስ ዘመን የነበሩ የእግዚአብሔር ሰዎች ዛሬ እኛ በጊቢ የምናልፍበትን ዓይነት የኃላፊነት፣ የመተማመንና የታማኝነት ፈተና አልፈዋል።',
    weeklyAction:
      'በዚህ ሳምንት በቤተሰብ ወይም በአገልግሎት የተሰጠህን አንድ ትንሽ ኃላፊነት በግልጽ መረጃና በታማኝነት ፈጽም።',
  },
  'scripture-discovery': {
    campusAngle:
      'የእግዚአብሔር ቃል በብቸኝነት ብቻ ሳይሆን እንደ ቤተሰብ ቁጭ ብለን ስንጠይቅና ስንማማር ወደ ልባችን ጠልቆ ይገባል።',
    weeklyAction:
      'በዚህ ሳምንት አንድ የቤተሰብህን አባል ጠርተህ ዛሬ የተማራችሁትን የመጽሐፍ ቅዱስ ክፍል ለ5 ደቂቃ አብራችሁ አንብቡ።',
  },
  'timeline-reconstruction': {
    campusAngle:
      'አንዳንድ ጊዜ የምናየው የመጨረሻው ውጤት ብቻ ስለሆነ እንቸኩላለን፤ ቀድሞ የሆነውን ታሪክና የሌላውን ድካም ስናስተውል ግን ልባችን በምሕረት ይሞላል።',
    weeklyAction:
      'በዚህ ሳምንት ጓደኛህ ሲዘገይ ወይም ሲደክም ከመቆጣትህ በፊት “ዛሬ ምን አጋጥሞት ይሆን?” ብለህ በርኅራኄ ጠይቀው።',
  },
  'ethical-dilemma': {
    campusAngle:
      'በዩኒቨርሲቲ ፈተና፣ በጓደኛ ግፊትና በውሳኔ ጊዜ ትክክለኛውን ማድረግ ቀላል አይደለም፤ ግን ንጹሕ ሕሊና ከፈጣን ጥቅም ሁሉ ይበልጣል።',
    weeklyAction:
      'በዚህ ሳምንት በትምህርትህ ወይም በቃልህ ላይ “ማንም ባያየኝም እግዚአብሔር ያያል” ብለህ በታማኝነት ምረጥ።',
  },
  'character-decisions': {
    campusAngle:
      'እውነተኛ የክርስቲያን ባሕርይ የሚታየው ሁሉም ነገር ሲመች ሳይሆን ጫናና አለመግባባት ሲመጣ በምናሳየው ትሕትናና ይቅርታ ነው።',
    weeklyAction:
      'በዚህ ሳምንት ልብህ ትንሽ የከበደው ሰው ካለ ቀድመህ ሰላምታና መልካም ቃል በመላክ የይቅርታ በር ክፈት።',
  },
  'everyday-christian-values': {
    campusAngle:
      'የክርስቶስ ፍቅር የሚታየው በትልልቅ ንግግሮች ብቻ ሳይሆን በትንሽ የጊቢ አሳቢነት — ጓደኛን በመጠየቅ፣ ምሳ በመካፈልና ሸክም በመጋራት ነው።',
    weeklyAction:
      'በዚህ ሳምንት ዝም ያለ ወይም የደከመ የሚመስል አንድ የቤተሰብ አባልን በግል አግኝተህ “እንዴት ነህ?” ብለህ አበረታታው።',
  },
  'pattern-discovery': {
    campusAngle:
      'በተጨናነቀ የጊቢ ፕሮግራም መካከል የእግዚአብሔርን መሪነትና የጓደኞቻችንን ፍላጎት ለማስተዋል ትንሽ ረጋ ብሎ ማየት ያስፈልጋል።',
    weeklyAction:
      'በዚህ ሳምንት በቀን 10 ደቂቃ ስልክህን አስቀምጠህ የእግዚአብሔርን ጸጥ ያለ ምሪት በጸሎት አድምጥ።',
  },
  'historical-investigation': {
    campusAngle:
      'ቀድመውን ያለፉ የእምነት ምስክሮች ታሪክ ዛሬ በጊቢ ሕይወት ውስጥ በጽናትና በተስፋ እንድንቆም ብርታት ይሰጠናል።',
    weeklyAction:
      'በዚህ ሳምንት ከቤተሰብህ ወላጆች ወይም ታላላቆች አንዱን ስለ እምነት ልምዱ ጠይቀህ ተማር።',
  },
  'general-reasoning': {
    campusAngle:
      'እግዚአብሔር የሰጠንን አእምሮና ማስተዋል ከፍቅር ጋር ስናጣምረው በትምህርታችንም በሕብረታችንም ብርሃን እንሆናለን።',
    weeklyAction:
      'በዚህ ሳምንት ከአንድ የቤተሰብ አባል ጋር በትምህርት ወይም በዕቅድ ላይ እርስ በርስ ተጋገዙ።',
  },
  'information-sharing': {
    campusAngle:
      'አንድ ሰው ብቻውን ሁሉን አያውቅም — በክርስቶስ አካል ውስጥ የእያንዳንዳችን ድምፅና ስጦታ ሲገናኝ ነው ሙሉው ሥዕል የሚታየው።',
    weeklyAction:
      'በዚህ ሳምንት በውይይት ጊዜ ዝም ያለን ወንድም ወይም እህት “የአንተ ሃሳብ ምንድን ነው?” ብለህ አሳትፍ።',
  },
  'creative-narrative': {
    campusAngle:
      'በሕብረታችን ውስጥ ሳቅ፣ ደስታና መልካም ትዝታ መፍጠር ልብን ያቀራርባል፤ አስቸጋሪ ቀን ሲመጣም አብረን እንድንቆም ያጠነክረናል።',
    weeklyAction:
      'በዚህ ሳምንት ከቤተሰብህ አባላት ጋር አጭር ሻይ ወይም የእግር ጉዞ አድርጋችሁ ደስታችሁን ተካፈሉ።',
  },
}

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
 * Deterministic, balanced 2D coordinates inside the 16:9 visual scene.
 * Kept strictly in the upper-middle band (yPct 22%..48%) so hotspots NEVER
 * overlap the bottom gradient caption on narrow 360px–390px mobile viewports.
 */
const PRESET_HOTSPOTS: readonly HotspotCoord[] = [
  { xPct: 22, yPct: 38 },
  { xPct: 50, yPct: 26 },
  { xPct: 78, yPct: 36 },
  { xPct: 36, yPct: 47 },
  { xPct: 66, yPct: 46 },
  { xPct: 50, yPct: 40 },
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
  if (params.isRevealed) return 'revelation'
  if (!params.hasSeenIntro) return 'intro'
  if (params.isTableUnlocked) return 'table'
  return 'discovery'
}

/**
 * Builds the 4-card Meaningful Lesson Deck for Act 5 (Meaningful Lesson),
 * weaving together the mystery's actual discovery, Scripture, Ethiopian campus life,
 * and a concrete weekly challenge + face-to-face prayer.
 */
export function buildMeaningfulLessonDeck(params: {
  solution: MysterySolutionDoc | null
  category: MysteryCategory
  weekNumber: number
  bonusQuestionIndex: number
}): MeaningfulLessonCard[] {
  const wisdom =
    CATEGORY_CAMPUS_WISDOM[params.category] ?? CATEGORY_CAMPUS_WISDOM['everyday-christian-values']

  const lessons = params.solution?.solution.keyLessons ?? []
  const primaryLesson =
    lessons[0] ??
    'ሁላችንም የያዝነውን እውነት በትሕትና ስናገናኝ ጨለማው ይገፈፋል፤ በፍቅርም መተማመናችን ይጠነክራል።'
  const secondaryLesson = lessons[1]

  const scriptures = params.solution?.solution.scriptureReferences ?? []
  const primaryScripture = scriptures[0]
  const secondaryScripture = scriptures[1]

  const storyPrompts = params.solution?.solution.discussionPrompts ?? []
  const allPrompts = [...storyPrompts, ...BONUS_FELLOWSHIP_QUESTIONS]
  const activePrompt =
    allPrompts[Math.abs(params.bonusQuestionIndex) % Math.max(1, allPrompts.length)] ??
    BONUS_FELLOWSHIP_QUESTIONS[0]

  const prayerText =
    TABLE_PRAYER_PROMPTS[Math.abs(params.weekNumber) % TABLE_PRAYER_PROMPTS.length]

  return [
    {
      id: 'truth',
      kind: 'truth',
      badge: '1 · የታሪኩ ቁም ነገር',
      title: 'ከዚህ ሚስጥር ምን እንማራለን?',
      body: primaryLesson,
      highlight: secondaryLesson,
      subtext: 'አንድ አባል ጮክ ብሎ ያንብበው — ታሪኩ ከሕይወታችን ጋር እንዴት ይገናኛል?',
    },
    {
      id: 'scripture',
      kind: 'scripture',
      badge: '2 · የእግዚአብሔር ቃል',
      title: primaryScripture?.reference ?? 'ምሳሌ 18:13',
      body:
        primaryScripture?.relevance ??
        'ሳንቸኩል በፍቅር ስንደማመጥ የእግዚአብሔር ጥበብና ሰላም በመካከላችን ይገለጣል።',
      highlight: secondaryScripture
        ? `${secondaryScripture.reference} — ${secondaryScripture.relevance}`
        : undefined,
      subtext: 'ቃሉን ከመጽሐፍ ቅዱስ ከፍታችሁ አብራችሁ አንብቡት',
    },
    {
      id: 'life',
      kind: 'life',
      badge: '3 · በጊቢና በሕይወታችን',
      title: 'የልብ ውይይት ጥያቄ',
      body: activePrompt,
      highlight: wisdom.campusAngle,
      subtext: 'ሁሉም በተራ ቢያንስ አንድ ዓረፍተ ነገር ከልቡ ይናገር',
    },
    {
      id: 'prayer',
      kind: 'prayer',
      badge: '4 · የሳምንቱ ተግባርና ጸሎት',
      title: 'ይዘነው የምንወጣው እርምጃ',
      body: wisdom.weeklyAction,
      highlight: `ጸሎት፦ ${prayerText}`,
      subtext: 'ስልኮችን አስቀምጠን በአንድ ልብ እንጸልይ',
    },
  ]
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
