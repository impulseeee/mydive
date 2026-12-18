import { z } from 'zod'
import { baseURL, endpoint } from './urls.mjs'
import { check } from './errors.mjs'

export const idSchema = z.string().regex(/^[a-z0-9_-]{1,64}$/i)
const title = z.string().trim().min(1).max(70)
const secret = z
  .string()
  .trim()
  .max(8192)
  .refine((s) => !s.match(/[\x00-\x1f\x7f]/))
  .optional()
const validURL = z.string().trim().min(1).max(1500)
export const profileSchema = z.object({
  id: idSchema.optional(),
  name: title,
  base: validURL,
  model: z.string().trim().min(1).max(200),
  kind: z.enum([
    'deepseek',
    'openai',
    'anthropic',
    'gemini',
    'ollama',
    'router',
    'qwen',
    'siliconflow',
    'custom',
  ]),
  key: secret,
  vision: z.boolean().default(false),
  tools: z.boolean().default(true),
  thinking: z.boolean().default(false),
  requiresKey: z.boolean().default(true),
})
const serverSchema = z.object({
  id: idSchema.optional(),
  name: title,
  transport: z.enum(['http', 'sse', 'stdio']),
  url: validURL.optional(),
  token: secret,
  command: z.string().trim().min(1).max(1000).optional(),
  args: z.array(z.string().max(3000)).max(80).default([]),
  env: z.record(z.string().regex(/^[A-Za-z_][0-9A-Za-z_]*$/), z.string().max(8192)).optional(),
  enabled: z.boolean().default(true),
})
export const voiceSchema = z.object({
  kind: z.enum(['auto', 'device', 'deepseek', 'openai', 'custom', 'browser']),
  base: z.string().trim().max(1500).optional(),
  key: secret,
  model: z.string().max(150).optional(),
  language: z.enum(['auto', 'zh', 'en', 'ja', 'ko', 'yue']).default('auto'),
})
export const uid = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('')
export const deepseekDefault = {
  id: 'deepseek',
  name: 'DeepSeek Flash',
  kind: 'deepseek',
  base: 'https://api.deepseek.com',
  model: 'deepseek-flash',
  requiresKey: true,
  vision: true,
  tools: true,
  thinking: false,
  key: '',
}
export const builtIn = { id: 'builtin', name: 'Aeris 工具箱', transport: 'builtin', enabled: true }
export function fresh() {
  return {
    profiles: [{ ...deepseekDefault }],
    servers: [{ ...builtIn }],
    voice: { kind: 'auto', language: 'auto' },
    active: 'deepseek',
  }
}
export function viewProfile({ key, internal, ...visible }) {
  if (internal) return { ...visible, base: '', locked: true, ready: true, hasKey: false }
  return { ...visible, hasKey: !!key, ready: Boolean(key || !visible.requiresKey) }
}
export function viewServer({ token, env, ...visible }) {
  return { ...visible, hasToken: !!token, envNames: Object.keys(env || {}) }
}
export function prepareProfile(value, state, local) {
  const next = profileSchema.parse(value)
  const prev = state.profiles.find((p) => p.id === next.id)
  check(!next.id || (prev && !prev.internal), '找不到可修改的模型。')
  next.base = baseURL(next.base, local)
  if (next.kind === 'deepseek')
    check(
      next.base === 'https://api.deepseek.com' || next.base === 'https://api.deepseek.com/v1',
      'DeepSeek 官方预设只能连接 api.deepseek.com，其他地址请选择 OpenAI 兼容。',
    )
  next.id = next.id || uid()
  const keep = prev?.base === next.base && prev?.kind === next.kind
  next.key = next.key ?? (keep ? prev?.key : '') ?? ''
  if (!['custom', 'ollama'].includes(next.kind)) next.requiresKey = true
  return next
}
export function prepareServer(value, state, local, desktop) {
  const next = serverSchema.parse(value)
  const prev = state.servers.find((s) => s.id === next.id)
  check(!next.id || (prev && prev.id !== 'builtin'), '找不到可修改的 MCP 服务。')
  next.id = next.id || uid()
  if (next.transport === 'stdio') {
    check(desktop, '请在桌面版中配置本地 stdio 服务。')
    check(
      next.command && !next.command.includes('\0') && !next.args.some((a) => a.includes('\0')),
      '请输入有效的本地程序和参数。',
    )
    const keep = prev?.command === next.command && JSON.stringify(prev?.args) === JSON.stringify(next.args)
    next.env = next.env ?? (keep ? prev?.env : {}) ?? {}
    delete next.url
    delete next.token
  } else {
    check(next.url, '请输入 MCP 服务的完整地址。')
    next.url = endpoint(next.url, local).href
    next.token = next.token ?? (prev?.url === next.url ? prev.token : '') ?? ''
    delete next.command
    delete next.args
    delete next.env
  }
  return next
}
export function prepareVoice(value, state, local) {
  const next = voiceSchema.parse(value)
  if (next.kind === 'custom') {
    next.base = baseURL(next.base, local)
    next.model = next.model?.trim() || 'whisper-1'
  } else {
    delete next.model
    delete next.base
  }
  next.key =
    next.key ??
    (state.voice.kind === next.kind && next.base === state.voice.base ? state.voice.key : '') ??
    ''
  if (!['deepseek', 'openai', 'custom'].includes(next.kind)) delete next.key
  return next
}
