import { afterEach, describe, expect, it, vi } from 'vitest'
import express from 'express'
import { createServer, type Server } from 'node:http'
import {
  AI_MYSTERY_MODEL,
  createAiMysteryRouter,
  getUpstreamErrorMessage,
  parseInteractionJson,
  stripMarkdownJsonFences,
} from '../../server/aiMysteryRouter'
import { requestAiMysteryNudge } from './aiMysteryClient'

async function withRouterServer(fn: (baseUrl: string) => Promise<void>): Promise<void> {
  const app = express()
  app.use(express.json())
  app.use('/api/ai', createAiMysteryRouter())

  const server: Server = createServer(app)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') {
    server.close()
    throw new Error('Failed to bind ephemeral port')
  }
  const baseUrl = `http://127.0.0.1:${address.port}`
  try {
    await fn(baseUrl)
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
}

describe('AI Mystery Assistant helpers & routes', () => {
  const originalKey = process.env.GEMINI_API_KEY

  afterEach(() => {
    vi.restoreAllMocks()
    if (originalKey === undefined) {
      delete process.env.GEMINI_API_KEY
    } else {
      process.env.GEMINI_API_KEY = originalKey
    }
  })

  it('strips markdown JSON fences and parses Interactions output_text cleanly', () => {
    const raw = '```json\n{"nudgeQuestion":"የሰዓቱን ልዩነት አያችሁት?","focusTip":"ቁራጭ 1 እና 2ን አነጻጽሩ","vibeTag":"🔍 የሰዓት ግጭት"}\n```'
    expect(stripMarkdownJsonFences(raw).startsWith('{')).toBe(true)
    const parsed = parseInteractionJson<{ nudgeQuestion: string; focusTip: string; vibeTag: string }>(raw)
    expect(parsed).toEqual({
      nudgeQuestion: 'የሰዓቱን ልዩነት አያችሁት?',
      focusTip: 'ቁራጭ 1 እና 2ን አነጻጽሩ',
      vibeTag: '🔍 የሰዓት ግጭት',
    })
    expect(parseInteractionJson('')).toBeNull()
    expect(parseInteractionJson('not valid json')).toBeNull()
  })

  it('maps Gemini API auth, quota, and 404 errors to actionable Amharic responses', () => {
    expect(getUpstreamErrorMessage(new Error('403 PERMISSION_DENIED: API_KEY_INVALID')).status).toBe(503)
    expect(getUpstreamErrorMessage(new Error('429 RESOURCE_EXHAUSTED')).status).toBe(429)
    expect(getUpstreamErrorMessage(new Error('404 NOT_FOUND')).status).toBe(502)
  })

  it('reports configured=false and returns 503 guidance when API key is missing', async () => {
    delete process.env.GEMINI_API_KEY
    await withRouterServer(async (baseUrl) => {
      const statusRes = await fetch(`${baseUrl}/api/ai/status`)
      expect(statusRes.status).toBe(200)
      expect(await statusRes.json()).toEqual({
        configured: false,
        model: AI_MYSTERY_MODEL,
      })

      const nudgeRes = await fetch(`${baseUrl}/api/ai/mystery-nudge`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mysteryTitle: 'የጠፋው የአምልኮ ጊታር',
          setting: 'የጊቢ የጸሎት አዳራሽ',
          centralQuestion: 'ጊታሩን ማን ወሰደው?',
          revealedClues: [],
          suspects: ['ዳዊት', 'ቤቴል'],
          nudgeNumber: 1,
        }),
      })
      expect(nudgeRes.status).toBe(503)
      const data = (await nudgeRes.json()) as { error: string }
      expect(data.error).toContain('Settings > Secrets')
      expect(data.error).not.toContain('GEMINI_API_KEY')
    })
  })

  it('forwards previousQuestions and throws localized 404/network errors cleanly in client', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response('<html>Not Found</html>', {
        status: 404,
        headers: { 'Content-Type': 'text/html' },
      }),
    )

    await expect(
      requestAiMysteryNudge({
        mysteryTitle: 'የጠፋው ጊታር',
        setting: 'አዳራሽ',
        centralQuestion: 'ማን ወሰደው?',
        revealedClues: [],
        suspects: ['ዳዊት'],
        nudgeNumber: 2,
        previousQuestions: ['የመጀመሪያ ጥያቄ'],
      }),
    ).rejects.toThrow('የAI አገልግሎት መስመር በዚህ አድራሻ አልተገኘም')

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const callInit = fetchMock.mock.calls[0]?.[1]
    expect(String(callInit?.body)).toContain('previousQuestions')
  })
})
