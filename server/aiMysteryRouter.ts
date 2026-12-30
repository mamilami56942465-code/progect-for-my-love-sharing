import { GoogleGenAI } from '@google/genai'
import { Router, type Request, type Response } from 'express'

export const AI_MYSTERY_MODEL = 'gemini-4-hydrogen'

const MISSING_KEY_MESSAGE =
  'የAI አስተባባሪ በአሁኑ ሰዓት አልነቃም — በSettings > Secrets ውስጥ የGemini API ቁልፍ መጨመሩን ያረጋግጡ። እስከዚያ ከታች ያሉትን መደበኛ ፍንጮች መጠቀም ትችላላችሁ።'

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim()
  if (!apiKey) return null
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  })
}

export function stripMarkdownJsonFences(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed.startsWith('```')) return trimmed
  return trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim()
}

export function parseInteractionJson<T>(outputText: string | undefined): T | null {
  if (!outputText || !outputText.trim()) return null
  try {
    return JSON.parse(stripMarkdownJsonFences(outputText)) as T
  } catch {
    return null
  }
}

function isRetryableUpstreamError(error: unknown): boolean {
  if (!(error instanceof Error)) return false
  const lower = (error.message || '').toLowerCase()
  return (
    lower.includes('429') ||
    lower.includes('503') ||
    lower.includes('unavailable') ||
    lower.includes('timeout') ||
    lower.includes('econnreset') ||
    lower.includes('fetch failed')
  )
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms))
}

async function runWithBackoff<T>(fn: () => Promise<T>, maxAttempts = 2): Promise<T> {
  let lastError: unknown
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await fn()
    } catch (error) {
      lastError = error
      if (attempt >= maxAttempts || !isRetryableUpstreamError(error)) {
        throw error
      }
      await sleep(350 * 2 ** (attempt - 1))
    }
  }
  throw lastError
}

export function getUpstreamErrorMessage(error: unknown): { status: number; message: string } {
  if (error instanceof Error) {
    const raw = error.message || 'AI service error'
    const lower = raw.toLowerCase()
    if (
      lower.includes('api_key_invalid') ||
      lower.includes('api key') ||
      lower.includes('permission_denied') ||
      lower.includes('401') ||
      lower.includes('403')
    ) {
      return {
        status: 503,
        message:
          'የAI አገልግሎት ቁልፍ ትክክል አይደለም ወይም ፍቃድ የለውም። በSettings > Secrets ውስጥ ቁልፉን ያረጋግጡ።',
      }
    }
    if (lower.includes('resource_exhausted') || lower.includes('429') || lower.includes('quota') || lower.includes('rate')) {
      return {
        status: 429,
        message:
          'የAI ጥያቄዎች ገደብ ላይ ደርሰዋል። ከጥቂት ሰከንዶች በኋላ ደግመው ይሞክሩ ወይም በSettings > Secrets ውስጥ የAPI ቁልፉን ያሻሽሉ።',
      }
    }
    if (lower.includes('not_found') || lower.includes('404')) {
      return {
        status: 502,
        message: 'የተመረጠው የAI ሞዴል በአሁኑ ሰዓት አልተገኘም። እባክዎ ትንሽ ቆይተው ደግመው ይሞክሩ።',
      }
    }
    console.error('[aiMysteryRouter] Upstream AI error:', raw)
    return {
      status: 502,
      message: 'የAI አገልግሎት ምላሽ መስጠት አልቻለም። እባክዎ ትንሽ ቆይተው ደግመው ይሞክሩ።',
    }
  }
  return {
    status: 502,
    message: 'የAI አገልግሎት ጊዜያዊ ችግር አጋጥሞታል።',
  }
}

function cleanString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return ''
  return value.trim().slice(0, maxLen)
}

const AI_RATE_LIMIT_WINDOW_MS = 60_000
const AI_RATE_LIMIT_MAX_REQUESTS = 12
const AI_RATE_LIMIT_MAX_BUCKETS = 2000

function createIpRateLimiter(
  windowMs = AI_RATE_LIMIT_WINDOW_MS,
  maxRequests = AI_RATE_LIMIT_MAX_REQUESTS,
) {
  const buckets = new Map<string, number[]>()

  return (req: Request, res: Response, next: () => void) => {
    const now = Date.now()
    const rawKey =
      (typeof req.ip === 'string' && req.ip) ||
      (typeof req.socket?.remoteAddress === 'string' && req.socket.remoteAddress) ||
      'unknown'
    const key = rawKey.slice(0, 128)
    const cutoff = now - windowMs

    if (buckets.size > AI_RATE_LIMIT_MAX_BUCKETS) {
      for (const [entryKey, times] of buckets.entries()) {
        if (times.length === 0 || times[times.length - 1] <= cutoff) {
          buckets.delete(entryKey)
        }
      }
    }

    const recent = (buckets.get(key) ?? []).filter((ts) => ts > cutoff)
    if (recent.length >= maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((recent[0] + windowMs - now) / 1000))
      res.setHeader('Retry-After', String(retryAfterSec))
      res.status(429).json({
        error: 'በጣም ብዙ የAI ጥያቄዎች ተልከዋል። እባክዎ ትንሽ ቆይተው ደግመው ይሞክሩ።',
      })
      return
    }

    recent.push(now)
    buckets.set(key, recent)
    next()
  }
}

export function createAiMysteryRouter(): Router {
  const router = Router()
  const aiRateLimiter = createIpRateLimiter()

  router.get('/status', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store')
    res.json({
      configured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      model: AI_MYSTERY_MODEL,
    })
  })

  router.use(aiRateLimiter)

  // 1. Live Tabletop Socratic Nudge (NEVER reveals the answer)
  router.post('/mystery-nudge', async (req: Request, res: Response) => {
    const ai = getGeminiClient()
    if (!ai) {
      res.status(503).json({ error: MISSING_KEY_MESSAGE })
      return
    }

    const body = (req.body ?? {}) as Record<string, unknown>
    const mysteryTitle = cleanString(body.mysteryTitle, 140)
    const setting = cleanString(body.setting, 140)
    const centralQuestion = cleanString(body.centralQuestion, 260)
    const revealedClues = Array.isArray(body.revealedClues)
      ? body.revealedClues
          .slice(0, 16)
          .map((item) => {
            if (typeof item === 'object' && item !== null) {
              const obj = item as Record<string, unknown>
              return `${cleanString(obj.label, 80)}: ${cleanString(obj.text, 220)}`
            }
            return cleanString(item, 220)
          })
          .filter(Boolean)
      : []
    const suspects = Array.isArray(body.suspects)
      ? body.suspects.slice(0, 8).map((s) => cleanString(s, 80)).filter(Boolean)
      : []
    const previousQuestions = Array.isArray(body.previousQuestions)
      ? body.previousQuestions.slice(-5).map((q) => cleanString(q, 180)).filter(Boolean)
      : []
    const nudgeNumber = Math.max(1, Math.min(5, Number(body.nudgeNumber ?? 1) || 1))

    if (!mysteryTitle || !centralQuestion) {
      res.status(400).json({ error: 'የሚስጥሩ ርዕስ እና ዋናው ጥያቄ ያስፈልጋሉ።' })
      return
    }

    try {
      const systemInstruction = [
        'You are the live tabletop Mystery Game Master for Ethiopian university Christian students (Arba Minch University, AMUECSF) sitting together around buna playing a face-to-face mystery game.',
        'Speak in natural, warm, conversational everyday Amharic (NOT formal/robotic textbook Amharic).',
        'CRITICAL RULE: NEVER reveal or hint directly at the final culprit or solution. Your ONLY job is to spark a sharp "aha!" face-to-face debate by pointing at a subtle contradiction or connection between the clues already on the table.',
        'Return concise JSON with nudgeQuestion (1 short punchy Amharic question max 22 words), focusTip (1 short Amharic action tip max 16 words telling two players what to compare), and vibeTag (2-3 word playful Amharic tag like "🔍 የሰዓት ግጭት").',
      ].join('\n')

      const prompt = [
        `Mystery Title: ${mysteryTitle}`,
        setting ? `Setting: ${setting}` : '',
        `Central Question: ${centralQuestion}`,
        `Nudge Level: ${nudgeNumber} of 3 (1 = gentle spark, 2 = sharper contradiction, 3 = direct comparison prompt without naming the answer)`,
        suspects.length > 0 ? `Suspects/Leads still on table: ${suspects.join(', ')}` : '',
        revealedClues.length > 0
          ? `Clues currently flipped on the table:\n- ${revealedClues.join('\n- ')}`
          : 'No clues flipped yet — encourage them to share 2-3 pieces aloud and compare times/details first.',
        previousQuestions.length > 0
          ? `Already asked questions (DO NOT repeat these, pick a fresh angle):\n- ${previousQuestions.join('\n- ')}`
          : '',
      ]
        .filter(Boolean)
        .join('\n')

      const interaction = await runWithBackoff(() =>
        ai.interactions.create({
          model: AI_MYSTERY_MODEL,
          input: prompt,
          system_instruction: systemInstruction,
          store: false,
          generation_config: { thinking_level: 'low' },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                nudgeQuestion: { type: 'string' },
                focusTip: { type: 'string' },
                vibeTag: { type: 'string' },
              },
              required: ['nudgeQuestion', 'focusTip', 'vibeTag'],
            },
          },
        }),
      )

      const parsed = parseInteractionJson<{
        nudgeQuestion?: string
        focusTip?: string
        vibeTag?: string
      }>(interaction.output_text)

      if (!parsed?.nudgeQuestion?.trim()) {
        res.status(502).json({ error: 'የAI ምላሽ ባዶ ነበር። ደግመው ይሞክሩ።' })
        return
      }

      res.json({
        nudgeQuestion: parsed.nudgeQuestion.trim(),
        focusTip: parsed.focusTip?.trim() ?? '',
        vibeTag: parsed.vibeTag?.trim() || '🔍 የጠረጴዛ ፍንጭ',
      })
    } catch (error) {
      const err = getUpstreamErrorMessage(error)
      res.status(err.status).json({ error: err.message })
    }
  })

  // 2. AI Mystery Forger — Generates calibrated, zero-spectator Ethiopian campus Christian mysteries
  router.post('/generate-mystery', async (req: Request, res: Response) => {
    const ai = getGeminiClient()
    if (!ai) {
      res.status(503).json({
        error: 'የAI ሚስጥር ፈጣሪ አልነቃም — በSettings > Secrets ውስጥ የGemini API ቁልፍ መጨመሩን ያረጋግጡ።',
      })
      return
    }

    const body = (req.body ?? {}) as Record<string, unknown>
    const topic = cleanString(body.topic, 180) || 'የዶርም ጓደኝነት እና ይቅርታ'
    const category = cleanString(body.category, 60) || 'campus-mystery'
    const difficulty = cleanString(body.difficulty, 30) || 'medium'
    const familySize = Math.max(8, Math.min(12, Number(body.familySize ?? 10) || 10))

    try {
      const systemInstruction = [
        'Design an unforgettable face-to-face tabletop mystery game in natural, warm Ethiopian university Amharic for Arba Minch University Christian Students Fellowship (AMUECSF).',
        'CRITICAL GAME DESIGN RULES:',
        '1. ZERO SINGLE-CLUE SPOILERS: No individual clue may name the culprit AND their motive together. Facts must be split across members so the family MUST talk face-to-face to solve it.',
        '2. SHORT & PUNCHY TEXT: Each clue text must be 1–2 short spoken Amharic sentences (max 24 words) so tired students love reading it aloud.',
        '3. SUSPECTS: Include 3 to 4 plausible suspects/leads (names or roles) so players can debate and eliminate them on the tabletop suspect board.',
        '4. MEANINGFUL CHRISTIAN SUBSTANCE: The truth behind the mystery must feel deeply human and connect naturally (never preachy or tacked on) to a real Biblical principle, 2 exact Amharic Bible verse references with short text, 2 practical campus life lessons, and 2 honest discussion questions.',
        '5. Include a short 1-sentence hook/briefing, a sharp centralQuestion, 3 progressive non-spoiler hints, the revealAnswer (1 concise line), revealStory (2–3 warm sentences explaining the twist), and howCluesConnect (1–2 sentences).',
      ].join('\n')

      const prompt = [
        `Theme/Topic: ${topic}`,
        `Category: ${category}`,
        `Target Difficulty: ${difficulty} (Goldilocks balance: NOT trivially easy where one clue spoils the answer, and NOT frustratingly obscure).`,
        `Number of Unique Member Clues: EXACTLY ${familySize} clues.`,
      ].join('\n')

      const interaction = await runWithBackoff(() =>
        ai.interactions.create({
          model: AI_MYSTERY_MODEL,
          input: prompt,
          system_instruction: systemInstruction,
          store: false,
          generation_config: { thinking_level: 'medium' },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                title: { type: 'string' },
                setting: { type: 'string' },
                briefing: { type: 'string' },
                centralQuestion: { type: 'string' },
                suspects: {
                  type: 'array',
                  items: { type: 'string' },
                },
                clues: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      label: { type: 'string' },
                      text: { type: 'string' },
                      keyFact: { type: 'string' },
                      connectsWith: { type: 'string' },
                    },
                    required: ['label', 'text', 'keyFact', 'connectsWith'],
                  },
                },
                hints: {
                  type: 'array',
                  items: { type: 'string' },
                },
                revealAnswer: { type: 'string' },
                revealStory: { type: 'string' },
                howCluesConnect: { type: 'string' },
                scriptures: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      reference: { type: 'string' },
                      text: { type: 'string' },
                    },
                    required: ['reference', 'text'],
                  },
                },
                keyLessons: {
                  type: 'array',
                  items: { type: 'string' },
                },
                discussionPrompts: {
                  type: 'array',
                  items: { type: 'string' },
                },
                prayerPrompt: { type: 'string' },
              },
              required: [
                'title',
                'setting',
                'briefing',
                'centralQuestion',
                'suspects',
                'clues',
                'hints',
                'revealAnswer',
                'revealStory',
                'howCluesConnect',
                'scriptures',
                'keyLessons',
                'discussionPrompts',
                'prayerPrompt',
              ],
            },
          },
        }),
      )

      const generated = parseInteractionJson<Record<string, unknown>>(interaction.output_text)
      if (!generated || !generated.title || !Array.isArray(generated.clues) || generated.clues.length < 4) {
        res.status(502).json({ error: 'የተፈጠረው ሚስጥር ሙሉ አልነበረም። ደግመው ይሞክሩ።' })
        return
      }

      res.json({ mystery: generated })
    } catch (error) {
      const err = getUpstreamErrorMessage(error)
      res.status(err.status).json({ error: err.message })
    }
  })

  // 3. AI Mystery Quality & Difficulty Auditor
  router.post('/audit-mystery', async (req: Request, res: Response) => {
    const ai = getGeminiClient()
    if (!ai) {
      res.status(503).json({
        error: 'የAI ሚዛን ፈታሽ አልነቃም — በSettings > Secrets ውስጥ የGemini API ቁልፍ መጨመሩን ያረጋግጡ።',
      })
      return
    }

    const body = (req.body ?? {}) as Record<string, unknown>
    const title = cleanString(body.title, 160)
    const centralQuestion = cleanString(body.centralQuestion, 260)
    const answer = cleanString(body.answer, 260)
    const clues = Array.isArray(body.clues)
      ? body.clues.slice(0, 16).map((c) => cleanString(c, 260)).filter(Boolean)
      : []

    if (!title || clues.length === 0) {
      res.status(400).json({ error: 'ለፍተሻ ርዕስ እና ፍንጮች ያስፈልጋሉ።' })
      return
    }

    try {
      const systemInstruction = [
        'Act as a ruthless tabletop mystery game designer auditing a mystery for Ethiopian university students.',
        'Evaluate difficulty (Goldilocks balance: too easy if one clue gives away the answer, too hard if clues do not logically converge, boring if clues are wordy walls of text).',
        'Respond in natural, concise Amharic JSON: score (0-100), difficultyLabel ("በጣም ቀላል" | "ፍጹም ሚዛናዊ" | "ከባድ"), verdict (1 crisp sentence), spoilerWarnings (array of short warnings if any clue spoils the answer, empty if clean), and quickFixes (up to 2 concrete short improvement ideas).',
      ].join('\n')

      const prompt = [
        `Title: ${title}`,
        `Question: ${centralQuestion}`,
        `Answer: ${answer}`,
        `Clues:\n${clues.map((c, i) => `${i + 1}. ${c}`).join('\n')}`,
      ].join('\n')

      const interaction = await runWithBackoff(() =>
        ai.interactions.create({
          model: AI_MYSTERY_MODEL,
          input: prompt,
          system_instruction: systemInstruction,
          store: false,
          generation_config: { thinking_level: 'low' },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                score: { type: 'integer' },
                difficultyLabel: { type: 'string' },
                verdict: { type: 'string' },
                spoilerWarnings: {
                  type: 'array',
                  items: { type: 'string' },
                },
                quickFixes: {
                  type: 'array',
                  items: { type: 'string' },
                },
              },
              required: ['score', 'difficultyLabel', 'verdict', 'spoilerWarnings', 'quickFixes'],
            },
          },
        }),
      )

      const audit = parseInteractionJson<Record<string, unknown>>(interaction.output_text)
      if (!audit) {
        res.status(502).json({ error: 'የAI ፍተሻ ምላሽ መተርጎም አልተቻለም። ደግመው ይሞክሩ።' })
        return
      }
      res.json({ audit })
    } catch (error) {
      const err = getUpstreamErrorMessage(error)
      res.status(err.status).json({ error: err.message })
    }
  })

  // 4. AI Heart-Talk Customizer — Fresh post-reveal discussion question + short prayer
  router.post('/heart-reflection', async (req: Request, res: Response) => {
    const ai = getGeminiClient()
    if (!ai) {
      res.status(503).json({
        error: 'የAI የልብ ውይይት ፈጣሪ አልነቃም — በSettings > Secrets ውስጥ የGemini API ቁልፍ መጨመሩን ያረጋግጡ።',
      })
      return
    }

    const body = (req.body ?? {}) as Record<string, unknown>
    const mysteryTitle = cleanString(body.mysteryTitle, 140)
    const lesson = cleanString(body.lesson, 280)
    const scriptureRef = cleanString(body.scriptureRef, 100)
    const familyName = cleanString(body.familyName, 80)

    if (!mysteryTitle) {
      res.status(400).json({ error: 'የሚስጥሩ ርዕስ ያስፈልጋል።' })
      return
    }

    try {
      const systemInstruction = [
        'You are helping an Ethiopian university Christian small group ("Love Sharing" family at Arba Minch University) have a real, honest, heart-to-heart conversation right after solving a mystery together.',
        'Use warm, natural spoken Amharic — zero clichés, zero preaching.',
        'Return concise JSON:',
        '- reflectionQuestion: 1 honest, relatable campus-life question (max 24 words) that gets even quiet students talking.',
        '- dailyChallenge: 1 concrete 10-word action they can try in dorm/class this week.',
        '- prayerPrompt: 1 short heartfelt 1-sentence group prayer starter.',
      ].join('\n')

      const prompt = [
        `Mystery Solved: ${mysteryTitle}`,
        `Core Lesson: ${lesson}`,
        `Scripture: ${scriptureRef}`,
        familyName ? `Family Name: ${familyName}` : '',
      ]
        .filter(Boolean)
        .join('\n')

      const interaction = await runWithBackoff(() =>
        ai.interactions.create({
          model: AI_MYSTERY_MODEL,
          input: prompt,
          system_instruction: systemInstruction,
          store: false,
          generation_config: { thinking_level: 'low' },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                reflectionQuestion: { type: 'string' },
                dailyChallenge: { type: 'string' },
                prayerPrompt: { type: 'string' },
              },
              required: ['reflectionQuestion', 'dailyChallenge', 'prayerPrompt'],
            },
          },
        }),
      )

      const parsed = parseInteractionJson<Record<string, unknown>>(interaction.output_text)
      if (!parsed || typeof parsed.reflectionQuestion !== 'string' || !parsed.reflectionQuestion.trim()) {
        res.status(502).json({ error: 'የAI የውይይት ጥያቄ አልተመለሰም።' })
        return
      }

      res.json(parsed)
    } catch (error) {
      const err = getUpstreamErrorMessage(error)
      res.status(err.status).json({ error: err.message })
    }
  })

  return router
}
