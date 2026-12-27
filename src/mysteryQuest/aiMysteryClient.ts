export interface AiNudgeRequest {
  mysteryTitle: string
  setting: string
  centralQuestion: string
  revealedClues: Array<{ label: string; text: string }>
  suspects: string[]
  nudgeNumber: number
  previousQuestions?: string[]
}

export interface AiNudgeResponse {
  nudgeQuestion: string
  focusTip: string
  vibeTag: string
}

export interface AiGenerateMysteryRequest {
  topic: string
  category: string
  difficulty: 'easy' | 'medium' | 'deep'
  familySize: number
}

export interface AiGeneratedMysteryPayload {
  title: string
  setting: string
  briefing: string
  centralQuestion: string
  suspects: string[]
  clues: Array<{
    label: string
    text: string
    keyFact: string
    connectsWith: string
  }>
  hints: string[]
  revealAnswer: string
  revealStory: string
  howCluesConnect: string
  scriptures: Array<{ reference: string; text: string }>
  keyLessons: string[]
  discussionPrompts: string[]
  prayerPrompt: string
}

export interface AiAuditRequest {
  title: string
  centralQuestion: string
  answer: string
  clues: string[]
}

export interface AiAuditResponse {
  score: number
  difficultyLabel: string
  verdict: string
  spoilerWarnings: string[]
  quickFixes: string[]
}

export interface AiHeartReflectionRequest {
  mysteryTitle: string
  lesson: string
  scriptureRef: string
  familyName?: string
}

export interface AiHeartReflectionResponse {
  reflectionQuestion: string
  dailyChallenge: string
  prayerPrompt: string
}

async function postJson<T>(url: string, body: unknown, timeoutMs = 25000): Promise<T> {
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), timeoutMs)
  let response: Response
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    })
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('የAI ምላሽ ጊዜ ወስዷል። የኢንተርኔት ግንኙነትዎን አይተው ደግመው ይሞክሩ።')
    }
    throw new Error('የAI አገልግሎቱን ማግኘት አልተቻለም። ኢንተርኔት ወይም የሰርቨር ግንኙነትዎን ያረጋግጡ።')
  } finally {
    window.clearTimeout(timer)
  }

  const payload = (await response.json().catch(() => ({}))) as Record<string, unknown>
  if (!response.ok) {
    if (response.status === 404 && typeof payload.error !== 'string') {
      throw new Error('የAI አገልግሎት መስመር በዚህ አድራሻ አልተገኘም። ከታች ያሉትን መደበኛ ፍንጮች መጠቀም ትችላላችሁ።')
    }
    const message =
      typeof payload.error === 'string' && payload.error.trim().length > 0
        ? payload.error
        : `የAI አገልግሎት ስህተት (${response.status})`
    throw new Error(message)
  }
  return payload as T
}

export async function fetchAiStatus(): Promise<{ configured: boolean; model: string }> {
  const response = await fetch('/api/ai/status', { cache: 'no-store' })
  if (!response.ok) return { configured: false, model: '' }
  return (await response.json()) as { configured: boolean; model: string }
}

export function requestAiMysteryNudge(req: AiNudgeRequest): Promise<AiNudgeResponse> {
  return postJson<AiNudgeResponse>('/api/ai/mystery-nudge', req)
}

export async function requestAiGeneratedMystery(
  req: AiGenerateMysteryRequest,
): Promise<AiGeneratedMysteryPayload> {
  const data = await postJson<{ mystery: AiGeneratedMysteryPayload }>('/api/ai/generate-mystery', req)
  return data.mystery
}

export async function requestAiMysteryAudit(req: AiAuditRequest): Promise<AiAuditResponse> {
  const data = await postJson<{ audit: AiAuditResponse }>('/api/ai/audit-mystery', req)
  return data.audit
}

export function requestAiHeartReflection(
  req: AiHeartReflectionRequest,
): Promise<AiHeartReflectionResponse> {
  return postJson<AiHeartReflectionResponse>('/api/ai/heart-reflection', req)
}
