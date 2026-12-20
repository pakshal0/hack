/**
 * Every backend call lives here. Only login (auth.js) talks to anything else.
 *
 * The visit shape is described in ../../CONTRACT.md.
 */
import { SAMPLE_VISIT } from './mockData'
import { toWav } from './audio'
import { getToken } from './auth'
import { clockTime, toDateKey } from './format'

// Once deployed, the backend answers on the same address as the page (vercel.json).
const BASE =
  import.meta.env.VITE_API_BASE || (import.meta.env.PROD ? '' : 'http://localhost:8000')

/** The backend could not be reached at all, as opposed to returning an error. */
export class OfflineError extends Error {}

// A sleeping free-tier host can take a while to answer its first call.
async function request(path, options = {}, timeoutMs = 20000) {
  const token = await getToken()
  const headers = { ...options.headers, ...(token && { Authorization: `Bearer ${token}` }) }
  let res
  try {
    res = await fetch(`${BASE}${path}`, {
      ...options,
      headers,
      signal: AbortSignal.timeout(timeoutMs),
    })
  } catch (err) {
    if (err.name === 'TimeoutError') throw new Error('The server took too long to respond.')
    throw new OfflineError('Backend is not reachable.')
  }
  // The host refuses this before the backend sees it, so there is no message to read.
  if (res.status === 413) throw new Error('This audio is too long. Use a note under 2 minutes.')
  if (!res.ok) {
    const body = await res.json().catch(() => null)
    throw new Error(
      body?.error?.message ?? `The server could not process this (error ${res.status}).`
    )
  }
  return res.json()
}

/** Guarantees arrays and `promised` are never null, so components need no checks. */
function toVisit(v) {
  return {
    ...v,
    discussed: v.discussed ?? [],
    promised: {
      order_items: v.promised?.order_items ?? null,
      payment_amount: v.promised?.payment_amount ?? null,
      payment_due_date: v.promised?.payment_due_date ?? null,
    },
    next_steps: v.next_steps ?? [],
    missing_info: v.missing_info ?? [],
    risk_alert: v.risk_alert || null,
    whatsapp_draft: v.whatsapp_draft ?? '',
    done_steps: v.done_steps ?? [],
  }
}

/** GET /api/config: the Supabase project to log in to, or nulls when login is off. */
export const getConfig = () => request('/api/config')

/** GET /api/health: 'mock' when the backend was told to fake transcripts, else 'live'. */
export async function getMode() {
  const health = await request('/api/health')
  return health.stt === 'mock' ? 'mock' : 'live'
}

/** GET /api/visits. The backend already sends newest first. */
export async function getVisits() {
  const data = await request('/api/visits')
  return data.map(toVisit)
}

/** PATCH /api/visits/:id with whatsapp_draft, done_steps or payment_cleared. */
export async function updateVisit(id, changes) {
  return toVisit(
    await request(`/api/visits/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(changes),
    })
  )
}

/** POST /api/visits/process with an audio file. */
export async function processAudio(blob, filename) {
  const wav = await toWav(blob)
  const form = new FormData()
  form.append('file', wav ?? blob, wav ? 'visit-note.wav' : filename)
  return toVisit(await request('/api/visits/process', { method: 'POST', body: form }, 90000))
}

let sampleIndex = 0

/** Sends the backend's next sample transcript (GET /api/samples) through the real pipeline. */
export async function processSample() {
  const samples = await request('/api/samples')
  if (samples.length === 0) throw new Error('The backend has no sample notes.')
  const { transcript } = samples[sampleIndex++ % samples.length]
  const raw = await request(
    '/api/visits/process',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ transcript }),
    },
    90000
  )
  return toVisit(raw)
}

/** Offline stand-in for processSample, after a pause that stands in for the AI. */
export async function simulateVisit() {
  await new Promise((resolve) => setTimeout(resolve, 1100))
  return toVisit({
    ...SAMPLE_VISIT,
    id: `sample_${Date.now()}`,
    date: toDateKey(),
    timestamp: clockTime(),
    is_local: true,
  })
}
