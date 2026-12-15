import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai'
import { Router, type Request, type Response } from 'express'

export const AI_MYSTERY_MODEL = 'gemini-4-hydrogen'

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

function getUpstreamErrorMessage(error: unknown): { status: number; message: string } {
  if (error instanceof Error) {
    const raw = error.message || 'AI service error'
    const lower = raw.toLowerCase()
    if (lower.includes('api key') || lower.includes('401') || lower.includes('403')) {
      return {
        status: 503,
        message: 'የAI አገልግሎት ቁልፍ አልተስተካከለም ወይም ፍቃድ የለውም።',
      }
    }
    if (lower.includes('429') || lower.includes('quota') || lower.includes('rate')) {
      return {
        status: 429,
        message: 'የAI ጥያቄዎች በጊዜያዊነት በዝተዋል። ከጥቂት ሰከንዶች በኋላ ደግመው ይሞክሩ።',
      }
    }
    return {
      status: 502,
      message: `የAI አገልግሎት ምላሽ መስጠት አልቻለም (${raw.slice(0, 120)}).`,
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

export function createAiMysteryRouter(): Router {
  const router = Router()

  router.get('/status', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store')
    res.json({
      configured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      model: AI_MYSTERY_MODEL,
    })
  })

  // 1. Live Tabletop Socratic Nudge (NEVER reveals the answer)
  router.post('/mystery-nudge', async (req: Request, res: Response) => {
    const ai = getGeminiClient()
    if (!ai) {
      res.status(503).json({
        error: 'የAI አስተባባሪ በአሁኑ ሰዓት አልነቃም (GEMINI_API_KEY አልተገኘም)። ከታች ያሉትን መደበኛ ፍንጮች መጠቀም ትችላላችሁ።',
      })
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
    const nudgeNumber = Math.max(1, Math.min(5, Number(body.nudgeNumber ?? 1) || 1))

    if (!mysteryTitle || !centralQuestion) {
      res.status(400).json({ error: 'የሚስጥሩ ርዕስ እና ዋናው ጥያቄ ያስፈልጋሉ።' })
      return
    }

    try {
      const prompt = [
        'You are the live tabletop Mystery Game Master for Ethiopian university Christian students (Arba Minch University, AMUECSF) sitting together around buna playing a face-to-face mystery game.',
        'Speak in natural, warm, conversational everyday Amharic (NOT formal/robotic textbook Amharic).',
        'CRITICAL RULE: NEVER reveal or hint directly at the final culprit or solution. Your ONLY job is to spark a sharp "aha!" face-to-face debate by pointing at a subtle contradiction or connection between the clues already on the table.',
        `Mystery Title: ${mysteryTitle}`,
        `Setting: ${setting}`,
        `Central Question: ${centralQuestion}`,
        `Nudge Level: ${nudgeNumber} of 3 (1 = gentle spark, 2 = sharper contradiction, 3 = direct comparison prompt without naming the answer)`,
        suspects.length > 0 ? `Suspects/Leads on table: ${suspects.join(', ')}` : '',
        revealedClues.length > 0
          ? `Clues currently flipped on the table:\n- ${revealedClues.join('\n- ')}`
          : 'No clues flipped yet — encourage them to flip 2-3 pieces and compare times/details first.',
        'Return concise JSON: nudgeQuestion (1 short punchy Amharic question max 22 words), focusTip (1 short Amharic action tip max 16 words telling two players what to compare), and vibeTag (2-3 word playful Amharic tag like "🔍 የሰዓት ግጭት").',
      ]
        .filter(Boolean)
        .join('\n')

      const response = await ai.models.generateContent({
        model: AI_MYSTERY_MODEL,
        contents: prompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              nudgeQuestion: { type: Type.STRING },
              focusTip: { type: Type.STRING },
              vibeTag: { type: Type.STRING },
            },
            required: ['nudgeQuestion', 'focusTip', 'vibeTag'],
          },
        },
      })

      const parsed = JSON.parse(response.text ?? '{}') as {
        nudgeQuestion?: string
        focusTip?: string
        vibeTag?: string
      }

      if (!parsed.nudgeQuestion) {
        res.status(502).json({ error: 'የAI ምላሽ ባዶ ነበር። ደግመው ይሞክሩ።' })
        return
      }

      res.json({
        nudgeQuestion: parsed.nudgeQuestion,
        focusTip: parsed.focusTip ?? '',
        vibeTag: parsed.vibeTag ?? '🔍 የጠረጴዛ ፍንጭ',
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
        error: 'የAI ሚስጥር ፈጣሪ አልነቃም (GEMINI_API_KEY አልተገኘም)።',
      })
      return
    }

    const body = (req.body ?? {}) as Record<string, unknown>
    const topic = cleanString(body.topic, 180) || 'የዶርም ጓደኝነት እና ይቅርታ'
    const category = cleanString(body.category, 60) || 'campus-mystery'
    const difficulty = cleanString(body.difficulty, 30) || 'medium'
    const familySize = Math.max(8, Math.min(12, Number(body.familySize ?? 10) || 10))

    try {
      const prompt = [
        'Design an unforgettable face-to-face tabletop mystery game in natural, warm Ethiopian university Amharic for Arba Minch University Christian Students Fellowship (AMUECSF).',
        `Theme/Topic: ${topic}`,
        `Category: ${category}`,
        `Target Difficulty: ${difficulty} (Goldilocks balance: NOT trivially easy where one clue spoils the answer, and NOT frustratingly obscure).`,
        `Number of Unique Member Clues: EXACTLY ${familySize} clues.`,
        'CRITICAL GAME DESIGN RULES:',
        '1. ZERO SINGLE-CLUE SPOILERS: No individual clue may name the culprit AND their motive together. Facts must be split across members (e.g. one holds a timestamp, another holds an alibi, another holds a physical object, another holds a quiet motive, another holds a red herring) so the family MUST talk face-to-face to solve it.',
        '2. SHORT & PUNCHY TEXT: Each clue text must be 1–2 short spoken Amharic sentences (max 24 words) so tired students love reading it aloud.',
        '3. SUSPECTS: Include 3 to 4 plausible suspects/leads (names or roles) so players can debate and eliminate them on the tabletop suspect board.',
        '4. MEANINGFUL CHRISTIAN SUBSTANCE: The truth behind the mystery must feel deeply human and connect naturally (never preachy or tacked on) to a real Biblical principle, 2 exact Amharic Bible verse references with short text, 2 practical campus life lessons, and 2 honest discussion questions.',
        '5. Include a short 1-sentence hook/briefing, a sharp centralQuestion, 3 progressive non-spoiler hints, the revealAnswer (1 concise line), revealStory (2–3 warm sentences explaining the twist), and howCluesConnect (1–2 sentences).',
      ].join('\n')

      const response = await ai.models.generateContent({
        model: AI_MYSTERY_MODEL,
        contents: prompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              setting: { type: Type.STRING },
              briefing: { type: Type.STRING },
              centralQuestion: { type: Type.STRING },
              suspects: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              clues: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    label: { type: Type.STRING },
                    text: { type: Type.STRING },
                    keyFact: { type: Type.STRING },
                    connectsWith: { type: Type.STRING },
                  },
                  required: ['label', 'text', 'keyFact', 'connectsWith'],
                },
              },
              hints: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              revealAnswer: { type: Type.STRING },
              revealStory: { type: Type.STRING },
              howCluesConnect: { type: Type.STRING },
              scriptures: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    reference: { type: Type.STRING },
                    text: { type: Type.STRING },
                  },
                  required: ['reference', 'text'],
                },
              },
              keyLessons: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              discussionPrompts: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              prayerPrompt: { type: Type.STRING },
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
      })

      const generated = JSON.parse(response.text ?? '{}') as Record<string, unknown>
      if (!generated.title || !Array.isArray(generated.clues) || generated.clues.length < 4) {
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
        error: 'የAI ሚዛን ፈታሽ አልነቃም (GEMINI_API_KEY አልተገኘም)።',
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
      const prompt = [
        'Act as a ruthless tabletop mystery game designer auditing a mystery for Ethiopian university students.',
        'Evaluate difficulty (Goldilocks balance: too easy if one clue gives away the answer, too hard if clues do not logically converge, boring if clues are wordy walls of text).',
        `Title: ${title}`,
        `Question: ${centralQuestion}`,
        `Answer: ${answer}`,
        `Clues:\n${clues.map((c, i) => `${i + 1}. ${c}`).join('\n')}`,
        'Respond in natural, concise Amharic JSON: score (0-100), difficultyLabel ("በጣም ቀላል" | "ፍጹም ሚዛናዊ" | "ከባድ"), verdict (1 crisp sentence), spoilerWarnings (array of short warnings if any clue spoils the answer, empty if clean), and quickFixes (up to 2 concrete short improvement ideas).',
      ].join('\n')

      const response = await ai.models.generateContent({
        model: AI_MYSTERY_MODEL,
        contents: prompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              score: { type: Type.INTEGER },
              difficultyLabel: { type: Type.STRING },
              verdict: { type: Type.STRING },
              spoilerWarnings: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              quickFixes: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
            required: ['score', 'difficultyLabel', 'verdict', 'spoilerWarnings', 'quickFixes'],
          },
        },
      })

      const audit = JSON.parse(response.text ?? '{}') as Record<string, unknown>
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
        error: 'የAI የልብ ውይይት ፈጣሪ አልነቃም (GEMINI_API_KEY አልተገኘም)።',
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
      const prompt = [
        'You are helping an Ethiopian university Christian small group ("Love Sharing" family at Arba Minch University) have a real, honest, heart-to-heart conversation right after solving a mystery together.',
        'Use warm, natural spoken Amharic — zero clichés, zero preaching.',
        `Mystery Solved: ${mysteryTitle}`,
        `Core Lesson: ${lesson}`,
        `Scripture: ${scriptureRef}`,
        familyName ? `Family Name: ${familyName}` : '',
        'Return concise JSON:',
        '- reflectionQuestion: 1 honest, relatable campus-life question (max 24 words) that gets even quiet students talking.',
        '- dailyChallenge: 1 concrete 10-word action they can try in dorm/class this week.',
        '- prayerPrompt: 1 short heartfelt 1-sentence group prayer starter.',
      ]
        .filter(Boolean)
        .join('\n')

      const response = await ai.models.generateContent({
        model: AI_MYSTERY_MODEL,
        contents: prompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              reflectionQuestion: { type: Type.STRING },
              dailyChallenge: { type: Type.STRING },
              prayerPrompt: { type: Type.STRING },
            },
            required: ['reflectionQuestion', 'dailyChallenge', 'prayerPrompt'],
          },
        },
      })

      const parsed = JSON.parse(response.text ?? '{}') as Record<string, unknown>
      if (!parsed.reflectionQuestion) {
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
