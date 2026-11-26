import axios from 'axios'

const configuredApiBaseUrl = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8001/api/v1'
const localHosts = new Set(['localhost', '127.0.0.1'])
const apiUrl = new URL(configuredApiBaseUrl, window.location.origin)
if (localHosts.has(window.location.hostname) && localHosts.has(apiUrl.hostname)) {
  apiUrl.hostname = window.location.hostname
}
const apiBaseUrl = apiUrl.toString().replace(/\/$/, '')

export const api = axios.create({
  baseURL: apiBaseUrl,
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
})

const QUEUE_KEY = 'dairy-farm-offline-queue'

type QueuedRequest = { id: string; method: 'post' | 'patch' | 'put' | 'delete'; url: string; data?: unknown }

export function getOfflineQueueCount(): number {
  try { return (JSON.parse(localStorage.getItem(QUEUE_KEY) ?? '[]') as QueuedRequest[]).length } catch { return 0 }
}

function saveQueuedRequest(request: QueuedRequest) {
  const queue = JSON.parse(localStorage.getItem(QUEUE_KEY) ?? '[]') as QueuedRequest[]
  queue.push(request)
  localStorage.setItem(QUEUE_KEY, JSON.stringify(queue))
}

api.interceptors.response.use(undefined, async (error) => {
  const config = error.config as { method?: string; url?: string; data?: string } | undefined
  const method = config?.method?.toLowerCase()
  if (!navigator.onLine && config?.url && ['post', 'patch', 'put', 'delete'].includes(method ?? '') && typeof config.data === 'string') {
    saveQueuedRequest({
      id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      method: method as QueuedRequest['method'],
      url: config.url,
      data: JSON.parse(config.data),
    })
    return {
      data: { queued: true, message: 'Saved locally and waiting for connection.' },
      status: 202,
      statusText: 'Accepted Offline',
      headers: {},
      config,
    }
  }
  throw error
})

export async function syncOfflineQueue(): Promise<number> {
  const queue = JSON.parse(localStorage.getItem(QUEUE_KEY) ?? '[]') as QueuedRequest[]
  let synced = 0
  for (let index = 0; index < queue.length;) {
    const request = queue[index]
    try {
      await axios({
        baseURL: apiBaseUrl,
        withCredentials: true,
        method: request.method,
        url: request.url,
        data: request.data,
      })
      queue.splice(index, 1)
      synced += 1
      localStorage.setItem(QUEUE_KEY, JSON.stringify(queue))
    } catch {
      break
    }
  }
  if (queue.length === 0) localStorage.removeItem(QUEUE_KEY)
  return synced
}

export type User = {
  id: string
  farm_id: string
  name: string
  email: string
  role: 'admin' | 'viewer'
}
