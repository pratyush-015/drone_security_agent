import type { IncomingMessage, ServerResponse } from 'node:http'
import { groq } from '../src/groq.ts'
import type { Prompt } from '../src/analyst.ts'

let remaining = 20
let reset = 0

export default async function handler(req: IncomingMessage & { body?: unknown }, res: ServerResponse) {
  const send = (status: number, data: unknown) => {
    res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
    res.end(JSON.stringify(data))
  }
  const key = process.env.GROQ_API_KEY
  if (req.method === 'GET') return send(200, { configured: !!key })
  if (!key) return send(503, { error: 'Not configured' })
  if (
    req.method !== 'POST' ||
    !req.headers['content-type']?.startsWith('application/json') ||
    req.headers['sec-fetch-site'] === 'cross-site'
  )
    return send(400, { error: 'Invalid request' })
  if (Date.now() > reset) {
    reset = Date.now() + 60_000
    remaining = 20
  }
  if (--remaining < 0) return send(429, { error: 'Busy' })
  let prompt: Prompt
  try {
    let raw =
      req.body === undefined ? '' : typeof req.body === 'string' ? req.body : JSON.stringify(req.body)
    if (req.body === undefined) {
      for await (const chunk of req) {
        raw += chunk
        if (raw.length > 24000) throw Error()
      }
    }
    if (raw.length > 24000) throw Error()
    prompt = JSON.parse(raw)
    if (
      typeof prompt.question !== 'string' ||
      prompt.question.length > 300 ||
      typeof prompt.prior !== 'string' ||
      prompt.prior.length > 600 ||
      typeof prompt.facts !== 'string' ||
      typeof prompt.summary !== 'boolean' ||
      !Array.isArray(prompt.allowed) ||
      !prompt.allowed.every(Number.isInteger)
    )
      throw Error()
  } catch {
    return send(400, { error: 'Invalid input' })
  }
  try {
    send(200, await groq(key, prompt, process.env.GROQ_MODEL))
  } catch {
    send(502, { error: 'Analysis unavailable' })
  }
}
