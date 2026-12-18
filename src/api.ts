import type { StreamEvent } from './types'
export function errorText(error: unknown) {
  if (error instanceof DOMException && error.name === 'AbortError') return '已停止'
  if (error instanceof TypeError && error.message.startsWith('Failed to fetch'))
    return '连接已断开，请检查网络后重试。'
  return error instanceof Error && error.message ? error.message : '出了点问题，请重试。'
}
export class ApiError extends Error {
  constructor(
    message: string,
    public code?: string,
  ) {
    super(message)
  }
}
async function request(url: string, body?: unknown, signal?: AbortSignal) {
  const audio = body instanceof Blob
  const res = await fetch('/api/' + url, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      'X-Aeris-Client': '1',
      ...(body === undefined ? {} : { 'Content-Type': audio ? 'audio/wav' : 'application/json' }),
    },
    body: body === undefined ? undefined : audio ? body : JSON.stringify(body),
    signal,
  })
  if (!res.ok) {
    const json = await res.json().catch(() => ({}))
    throw new ApiError(json.error || '请求未成功（HTTP ' + res.status + '）', json.code)
  }
  return res
}
export async function api<T>(path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  if (import.meta.env.MODE === 'pages')
    return (await import('./pages/runtime.mjs')).invoke<T>(path, body, signal)
  return (await request(path, body, signal)).json()
}
export async function stream(body: unknown, signal: AbortSignal, onEvent: (evt: StreamEvent) => void) {
  if (import.meta.env.MODE === 'pages')
    return (await import('./pages/runtime.mjs')).converse(body, signal, onEvent)
  const result = await request('chat', body, signal)
  if (!result.body) throw new Error('没有收到回复，请重试。')
  const reader = result.body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = '',
    finished = false
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      const lines = (buffer + value).split('\n')
      buffer = lines.pop() || ''
      for (const line of lines) {
        if (!line.trim()) continue
        const event: StreamEvent = JSON.parse(line)
        if (event.type === 'error') throw new ApiError(event.text, event.code)
        if (event.type === 'done') finished = true
        onEvent(event)
      }
    }
    if (!finished) throw new Error('回复中断，请检查网络后重试。')
  } finally {
    await reader.cancel().catch(() => {})
  }
}
export const id = () =>
  typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-')
export const storageName = (key: string) =>
  (import.meta.env.MODE === 'pages'
    ? 'aeris.pages.' + new URL('.', document.baseURI).pathname + '.'
    : 'aeris.') + key
export function loadLocal<T>(key: string, initial: T) {
  try {
    const saved = localStorage.getItem(storageName(key))
    return saved ? (JSON.parse(saved) as T) : initial
  } catch {
    return initial
  }
}
export function saveLocal(key: string, value: unknown) {
  try {
    localStorage.setItem(storageName(key), JSON.stringify(value))
    return true
  } catch {
    return false
  }
}
export async function copyText(value: string) {
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(value)
  const el = document.createElement('textarea')
  el.value = value
  document.body.appendChild(el)
  el.select()
  const success = document.execCommand('copy')
  el.remove()
  if (!success) throw new Error('复制失败，请手动选择内容。')
}
