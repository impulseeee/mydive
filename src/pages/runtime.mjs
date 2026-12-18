import { z } from 'zod'
import {
  fresh,
  uid,
  idSchema,
  prepareProfile,
  prepareServer,
  prepareVoice,
  viewProfile,
  viewServer,
} from '../../server/profiles.mjs'
import { check, problem, UserError } from '../../server/errors.mjs'
import { getModelList, complete } from '../../server/models.mjs'
import { speechConfig, providerTranscript } from '../../server/remote-speech.mjs'
import { approvals, runAgent } from '../../server/agent.mjs'
import { usingMcp } from '../../server/mcp.mjs'
import release from './release.json'

// Keys, tokens and service definitions exist only in the current document.
// A refresh always drops credentials, including on shared github.io origins.
let state = fresh()
const owner = uid()
const gate = approvals()
let current
const downloads = release.files.map(({ name, size }) => {
  const platform = name.match(/-((?:macOS|Windows)-(?:arm64|x64))\.zip$/)?.[1]
  const upgrade = !!(release.upgrade && platform)
  // The staged website and source include this download flow. Their archives
  // have distinct names so the immutable v1.1.0 release ZIPs stay unambiguous.
  if (release.upgrade) name = name.replace(/-(Web|Source)\.zip$/, '-$1-Pages.zip')
  const url = upgrade ? release.upgrade + '?platform=' + platform : (release.upgrade || release.url) + name
  return { name, size, url, upgrade }
})
function view() {
  const { key, ...voice } = state.voice
  const active = speechConfig(state)
  return {
    profiles: state.profiles.map(viewProfile),
    active: state.active,
    servers: state.servers.map(viewServer),
    voice: { ...voice, hasKey: !!key, resolved: active.kind, ready: active.ready, device: false },
    desktop: false,
    local: false,
    platform: 'pages',
    downloads,
  }
}
function replace(items, item, limit) {
  const next = [...items.filter((v) => v.id !== item.id), item]
  check(next.length <= limit, '已达到配置数量上限。')
  return next
}
async function route(path, body, signal) {
  const [kind, op] = path.split('/')
  if (path === 'state') return view()
  if (path === 'stop' || path === 'reset') {
    if (path === 'reset') check(body.confirm === true, '请确认清除数据。')
    current?.abort()
    gate.cancelAll()
    if (path === 'stop') return { ok: true }
    state = fresh()
    return view()
  }
  if (path === 'approval') {
    gate.decide(owner, idSchema.parse(body.id), z.boolean().parse(body.allow))
    return { ok: true }
  }
  if (kind === 'models') {
    if (op === 'active' || op === 'remove') {
      check(
        state.profiles.some((p) => p.id === body.id),
        '没有这个模型。',
      )
      if (op === 'remove') {
        check(state.profiles.length > 1, '请至少保留一个模型。')
        state.profiles = state.profiles.filter((p) => p.id !== body.id)
        if (state.active === body.id) state.active = state.profiles[0].id
      } else state.active = body.id
      return view()
    }
    const profile = prepareProfile(body, state, false)
    if (op === 'save') {
      state.profiles = replace(state.profiles, profile, 40)
      state.active = profile.id
      return view()
    }
    if (op === 'list') return { models: await getModelList(profile, false, signal) }
    check(op === 'test', '没有这个操作。')
    const start = Date.now()
    await complete({
      profile,
      signal,
      local: false,
      probe: true,
      messages: [{ role: 'user', content: 'Reply with OK only.' }],
    })
    return { ms: Date.now() - start }
  }
  if (path === 'voice') {
    const next = prepareVoice(body, state, false)
    check(next.kind !== 'device', '离线转写请使用桌面版。')
    state.voice = next
    return view()
  }
  if (path === 'transcribe') {
    check(
      body instanceof Blob && body.type === 'audio/wav' && body.size <= 3_840_044,
      '请提供两分钟以内的录音。',
    )
    return { text: await providerTranscript({ state, signal, wav: body }) }
  }
  if (kind === 'mcp') {
    const options = { signal, local: false, desktop: false }
    if (op === 'probe' || op === 'save') {
      const cfg = prepareServer(body, state, false, false)
      if (op === 'probe') return usingMcp(cfg, options, (s) => ({ tools: s.tools }))
      state.servers = replace(state.servers, cfg, 24)
      return view()
    }
    const cfg = state.servers.find((s) => s.id === body.id)
    check(cfg, '未找到该 MCP 服务。')
    if (op === 'toggle') {
      cfg.enabled = z.boolean().parse(body.enabled)
      return view()
    }
    if (op === 'remove') {
      check(cfg.id !== 'builtin', '内置工具箱只能停用。')
      state.servers = state.servers.filter((s) => s.id !== cfg.id)
      return view()
    }
    if (op === 'tools') return usingMcp(cfg, options, (s) => ({ tools: s.tools }))
    check(op === 'call' && body.confirmed === true && cfg.enabled, '操作尚未确认或服务已停用。')
    return usingMcp(cfg, options, (s) =>
      s.call(
        z.string().min(1).max(256).parse(body.name),
        z.record(z.string(), z.unknown()).parse(body.args),
      ),
    )
  }
  throw new UserError('请在桌面版中使用这项功能。')
}
export async function invoke(path, body, signal = new AbortController().signal) {
  try {
    signal.throwIfAborted()
    return await route(path, body, signal)
  } catch (e) {
    throw problem(e)
  }
}
export async function converse(body, signal, emit) {
  signal.throwIfAborted()
  check(!current, '已有会话在回复中。')
  const controller = new AbortController()
  current = controller
  try {
    await runAgent({
      body,
      state: structuredClone(state),
      owner,
      signal: AbortSignal.any([signal, controller.signal]),
      gate,
      local: false,
      emit,
    })
  } catch (e) {
    throw problem(e)
  } finally {
    if (current === controller) current = undefined
  }
}
