import express from 'express'
import fs from 'node:fs'
import path from 'node:path'
import { randomBytes } from 'node:crypto'
import { z } from 'zod'
import {
  createStore,
  prepareProfile,
  prepareVoice,
  prepareServer,
  viewProfile,
  viewServer,
  idSchema,
} from './store.mjs'
import { check, problem, UserError } from './errors.mjs'
import { calculate, usingMcp } from './mcp.mjs'
import { toolDirectory } from './discovery.mjs'
import { parseDirect } from './direct.mjs'
import { runAgent, approvals } from './agent.mjs'
import { complete, getModelList } from './models.mjs'
import { transcribe, speechConfig } from './speech.mjs'

const replace = (array, obj) => [...array.filter((x) => x.id !== obj.id), obj]
const isLoopback = (host) => ['127.0.0.1', 'localhost', '[::1]'].includes(host)
const ownerCookie = 'aeris_session'
export function createApp(options) {
  const {
    folder,
    local = false,
    trial,
    recognize,
    desktop,
    downloadsDir,
    dev = false,
    previewHost,
  } = options
  const app = express()
  const store = createStore(folder, desktop?.vault, trial)
  const gate = approvals()
  const directory = desktop ? toolDirectory() : undefined
  const downloads = () =>
    downloadsDir && fs.existsSync(downloadsDir)
      ? fs
          .readdirSync(downloadsDir)
          .filter((f) => /^Aeris-[\w.-]+\.(zip|txt)$/.test(f))
          .map((f) => ({
            name: f,
            size: fs.statSync(path.join(downloadsDir, f)).size,
            url: '/downloads/' + f,
          }))
      : []
  const jobs = new Map()
  const close = () => {
    gate.cancelAll()
    directory?.clear()
    for (const job of jobs.values()) job.abort()
  }
  app.disable('x-powered-by')
  app.use((req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Permissions-Policy': 'camera=(), microphone=(self), display-capture=(self), geolocation=()',
      'Cross-Origin-Resource-Policy': 'same-origin',
    })
    if (!dev)
      res.set(
        'Content-Security-Policy',
        "default-src 'self'; connect-src 'self' blob:; script-src 'self' 'wasm-unsafe-eval'; font-src 'self' data:; img-src 'self' data: blob:; media-src 'self' blob:; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'",
      )
    if (desktop) check(req.get('x-aeris-desktop') === desktop.token, '拒绝未授权的访问。', 403)
    if (local) check(isLoopback(req.hostname), '请在本机访问此应用。', 403)
    next()
  })
  app.get('/health', (_req, res) => res.json({ ok: true, service: 'Aeris' }))
  if (downloadsDir)
    app.get('/downloads/:file', (req, res) => {
      const item = downloads().find((d) => d.name === req.params.file)
      check(item, '此安装包不存在。', 404)
      res.set('Cache-Control', 'private,no-cache')
      res.download(path.join(downloadsDir, item.name), item.name)
    })
  app.use('/api', (req, res, next) => {
    check(req.get('X-Aeris-Client') === '1', '请从应用界面访问。', 403)
    check(
      !['cross-site', 'same-site'].includes(req.get('sec-fetch-site')) || desktop,
      '不能从其他站点访问。',
      403,
    )
    const origin = req.get('origin')
    if (origin && !desktop) {
      let host
      try {
        host = new URL(origin).host
      } catch {}
      check(host && (host === req.get('host') || host === previewHost), '请求来源不匹配。', 403)
    }
    let owner = desktop
      ? 'desktop'
      : req.headers.cookie?.match(/(?:^|;\s*)aeris_session=([a-f0-9]{64})(?:;|$)/)?.[1]
    if (!owner) {
      owner = randomBytes(32).toString('hex')
      res.cookie(ownerCookie, owner, {
        sameSite: 'lax',
        httpOnly: true,
        secure: !!previewHost && req.hostname === previewHost,
        maxAge: 365 * 86400 * 1000,
        path: '/api',
      })
    }
    const controller = new AbortController()
    res.once('close', () => {
      if (!res.writableEnded) controller.abort()
    })
    res.set('Cache-Control', 'private,no-store')
    req.owner = owner
    req.controller = controller
    req.state = () => store.read(owner)
    req.save = (state) => store.write(owner, state)
    req.clientOptions = { local, desktop: !!desktop, signal: controller.signal }
    next()
  })
  app.use('/api', express.json({ limit: '9mb', strict: true }))
  const publicState = (req) => {
    const state = req.state()
    const { key, ...voice } = state.voice
    const current = speechConfig(state, recognize)
    return {
      profiles: state.profiles.map(viewProfile),
      active: state.active,
      servers: state.servers.map(viewServer),
      voice: {
        ...voice,
        hasKey: !!key,
        resolved: current.kind,
        ready: current.ready,
        device: !!recognize,
      },
      desktop: Boolean(desktop),
      local,
      downloads: downloads(),
      platform: desktop ? process.platform : 'web',
      capabilities: desktop?.capabilities?.(),
    }
  }
  app.get('/api/state', (req, res) => res.json(publicState(req)))
  app.post('/api/reset', async (req, res) => {
    check(req.body.confirm === true, '请确认清除数据。')
    jobs.get(req.owner)?.abort()
    if (desktop) {
      desktop.clear()
      await desktop.toggleBridge(false)
    }
    directory?.clear()
    store.clear(req.owner)
    res.json(publicState(req))
  })
  app.post('/api/models/active', (req, res) => {
    const state = req.state()
    check(
      state.profiles.some((m) => m.id === req.body.id),
      '没有这个模型。',
    )
    req.save({ ...state, active: req.body.id })
    res.json(publicState(req))
  })
  app.post('/api/models/:task', async (req, res) => {
    const state = req.state()
    const { task } = req.params
    if (task === 'remove') {
      const id = idSchema.parse(req.body.id)
      check(
        state.profiles.some((p) => p.id === id && !p.internal),
        '不能删除这个模型。',
      )
      check(state.profiles.length > 1, '请至少保留一个模型。')
      state.profiles = state.profiles.filter((p) => p.id !== id)
      if (state.active === id) state.active = state.profiles[0].id
      req.save(state)
      return res.json(publicState(req))
    }
    const profile = prepareProfile(req.body, state, local)
    if (task === 'save') {
      check(
        state.profiles.length < 40 || state.profiles.some((p) => p.id === profile.id),
        '最多保存 40 个模型。',
      )
      state.profiles = replace(state.profiles, profile)
      state.active = profile.id
      req.save(state)
      return res.json(publicState(req))
    }
    const signal = req.controller.signal
    if (task === 'list') return res.json({ models: await getModelList(profile, local, signal) })
    check(task === 'test', '没有这个操作。', 404)
    const start = Date.now()
    await complete({
      profile,
      local,
      signal,
      probe: true,
      messages: [{ role: 'user', content: 'Reply with OK only.' }],
    })
    res.json({ ms: Date.now() - start })
  })
  app.post('/api/voice', (req, res) => {
    const state = req.state()
    state.voice = prepareVoice(req.body, state, local)
    req.save(state)
    res.json(publicState(req))
  })
  app.post('/api/transcribe', express.raw({ limit: '4mb', type: 'audio/wav' }), async (req, res) => {
    const text = await transcribe({
      state: req.state(),
      recognize,
      local,
      signal: req.controller.signal,
      wav: req.body,
    })
    res.json({ text })
  })
  app.post('/api/mcp/:task', async (req, res) => {
    const state = req.state()
    const { task } = req.params
    if (['save', 'probe'].includes(task)) {
      const next = prepareServer(req.body, state, local, desktop)
      if (next.transport === 'stdio') {
        check(await desktop.approveLaunch(next, task), '已取消运行本地服务。', 403)
      }
      if (task === 'probe') {
        const tools = await usingMcp(next, req.clientOptions, (s) => s.tools)
        directory?.remember(next, tools)
        return res.json({ tools })
      }
      const fresh = req.state()
      check(
        fresh.servers.length < 24 || fresh.servers.some((s) => s.id === next.id),
        '最多保存 24 个服务。',
      )
      fresh.servers = replace(fresh.servers, next)
      req.save(fresh)
      return res.json(publicState(req))
    }
    const server = state.servers.find((x) => x.id === req.body.id)
    check(server, '未找到该 MCP 服务。', 404)
    if (task === 'toggle') {
      server.enabled = z.boolean().parse(req.body.enabled)
      req.save(state)
      return res.json(publicState(req))
    }
    if (task === 'remove') {
      directory?.clear()
      check(server.id !== 'builtin', '内置工具箱只能停用。')
      state.servers = state.servers.filter((s) => s.id !== server.id)
      req.save(state)
      return res.json(publicState(req))
    }
    if (task === 'tools') {
      const tools = await usingMcp(server, req.clientOptions, (s) => s.tools)
      directory?.remember(server, tools)
      return res.json({ tools })
    }
    check(task === 'call', '没有这个操作。', 404)
    check(server.enabled, '该服务已停用。')
    const action = z
      .object({
        name: z.string().min(1).max(256),
        args: z.record(z.string(), z.unknown()),
        confirmed: z.literal(true),
      })
      .parse(req.body)
    const result = await usingMcp(server, req.clientOptions, (s) => s.call(action.name, action.args))
    res.json(result)
  })
  app.post('/api/chat', async (req, res) => {
    const controller = req.controller
    check(!jobs.has(req.owner), '当前会话仍在回复，请先停止或等待完成。', 409)
    jobs.set(req.owner, controller)
    const emit = (event) => {
      if (res.writableEnded || res.destroyed) return
      res.write(JSON.stringify(event) + '\n')
    }
    res.set({ 'Content-Type': 'application/x-ndjson; charset=utf-8', 'X-Accel-Buffering': 'no' })
    res.flushHeaders()
    const keepAlive = setInterval(() => emit({ type: 'ping' }), 12_000)
    try {
      await runAgent({
        body: req.body,
        state: req.state(),
        owner: req.owner,
        local,
        desktop,
        signal: controller.signal,
        directory,
        gate,
        emit,
      })
      emit({ type: 'done' })
    } catch (e) {
      const error = problem(e)
      emit({ type: 'error', text: error.message, code: error.code })
    } finally {
      clearInterval(keepAlive)
      if (jobs.get(req.owner) === controller) jobs.delete(req.owner)
      res.end()
    }
  })
  app.post('/api/approval', (req, res) => {
    gate.decide(req.owner, idSchema.parse(req.body.id), z.boolean().parse(req.body.allow))
    res.json({ ok: true })
  })
  app.post('/api/stop', (req, res) => {
    jobs.get(req.owner)?.abort()
    res.json({ ok: true })
  })
  if (desktop) {
    // Only the authenticated Electron origin can reach this route. Chat
    // completions and the external MCP adapter have no launch capability.
    app.post('/api/launch', async (req, res) => {
      const { text } = z
        .object({ text: z.string().min(1).max(96) })
        .strict()
        .parse(req.body)
      check(!jobs.has(req.owner), '当前会话仍在回复，请先停止或等待完成。', 409)
      jobs.set(req.owner, req.controller)
      try {
        res.json(await desktop.launch(text, req.controller.signal))
      } finally {
        if (jobs.get(req.owner) === req.controller) jobs.delete(req.owner)
      }
    })
    app.post('/api/quick', async (req, res) => {
      const { text, point } = z
        .object({
          text: z.string().min(1).max(2048),
          point: z
            .object({ frameId: idSchema, x: z.number().min(0).max(1000), y: z.number().min(0).max(1000) })
            .strict()
            .optional(),
        })
        .strict()
        .parse(req.body)
      // Never accept a caller-supplied URL, key combination or action object.
      const action = parseDirect(text)
      check(action && (action.kind === 'target') === !!point, '无法识别这条本机指令。')
      check(!jobs.has(req.owner), '当前会话仍在回复，请先停止或等待完成。', 409)
      jobs.set(req.owner, req.controller)
      try {
        const signal = req.controller.signal
        signal.throwIfAborted()
        let content = '已执行' + action.label + '。'
        if (action.kind === 'web') {
          try {
            await desktop.openWeb(action.url)
          } catch {
            throw new UserError('无法打开网页，请检查默认浏览器。')
          }
          content = '已打开' + action.label + '。'
        } else if (action.kind === 'math') {
          content = String(calculate(action.expression))
        } else if (action.kind === 'target') {
          const frame = desktop.frame(point.frameId)
          check(frame, '屏幕已变化，请重新发出指令。')
          await desktop.perform(
            frame,
            {
              action: action.double ? 'double_click' : 'click',
              x: point.x,
              y: point.y,
              reason: action.label,
            },
            signal,
            { fast: true, refresh: false },
          )
          content = '已' + action.label + '。'
        } else {
          await desktop.direct(action, signal)
          if (action.kind === 'type') content = '已输入文字。'
          else if (action.kind === 'scroll' || action.kind === 'click')
            content = '已' + action.label + '。'
          else if (!action.modifiers.length) content = '已按下' + action.label + '。'
        }
        signal.throwIfAborted()
        res.json({ content })
      } finally {
        if (jobs.get(req.owner) === req.controller) jobs.delete(req.owner)
      }
    })
    app.post('/api/screen', async (req, res) => {
      const frame = await desktop.capture({
        fast: req.body?.fast === true,
        signal: req.controller.signal,
      })
      res.json({ id: frame.id, image: frame.image })
    })
    app.post('/api/screen/clear', (_req, res) => {
      desktop.clear()
      res.json({ ok: true })
    })
    app.post('/api/bridge', async (req, res) => {
      await desktop.toggleBridge(z.boolean().parse(req.body.enabled))
      res.json(publicState(req))
    })
  }
  app.use('/api', () => {
    throw new UserError('接口不存在。', 404)
  })
  if (!dev)
    app.use(
      express.static(path.resolve(import.meta.dirname, '../dist'), {
        index: 'index.html',
        fallthrough: true,
        etag: true,
      }),
    )
  app.use((error, _req, res, _next) => {
    const e = problem(error)
    if (!res.headersSent) res.status(e.status).json({ error: e.message, code: e.code })
    else res.end()
  })
  return {
    app,
    close,
    store,
    abort: (owner) => {
      jobs.get(owner)?.abort()
    },
  }
}
