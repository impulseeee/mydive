import express from 'express'
import { randomBytes } from 'node:crypto'
import fs from 'node:fs'
import { z } from 'zod'
import { check, problem } from '../server/errors.mjs'
import { complete } from '../server/models.mjs'
import { actionSchema } from '../server/agent.mjs'

function authorizeImage(frame) {
  return {
    content: [
      { type: 'text', text: 'frameId: ' + frame.id },
      { type: 'image', data: frame.image.split(',')[1], mimeType: 'image/jpeg' },
    ],
  }
}
export function bridgeHost({ file, screen, state, approve }) {
  let server, current, externalFrame
  function stop() {
    current?.abort()
    if (server) {
      server.close()
      server.closeAllConnections()
      server = undefined
    }
    externalFrame = undefined
    try {
      fs.unlinkSync(file)
    } catch {}
  }
  async function start() {
    stop()
    const key = randomBytes(32).toString('hex')
    const app = express()
    app.disable('x-powered-by')
    app.use((req, res, next) => {
      if (req.get('origin') || req.get('authorization') !== 'Bearer ' + key)
        return res.status(403).json({ error: '访问被拒绝。' })
      next()
    })
    app.post('/invoke', express.json({ limit: '50kb' }), async (req, res) => {
      check(!current, '已有一个外部请求等待处理。')
      const controller = new AbortController()
      current = controller
      const { signal } = controller
      res.once('close', () => {
        if (!res.writableEnded) controller.abort()
      })
      try {
        const { op, args } = req.body
        const confirm = async (title, details) => {
          check(await approve(title, details), '用户未授权。', 403)
          signal.throwIfAborted()
        }
        if (op === 'ask_model') {
          const prompt = z.string().trim().min(1).max(8000).parse(args.prompt)
          const cfg = state()
          const profile = cfg.profiles.find((p) => p.id === cfg.active)
          await confirm(
            '外部应用请求使用 ' + profile.name,
            '此提示会发送给 ' + profile.base + '，回复将返回给外部应用，可能产生费用。\n\n' + prompt,
          )
          const result = await complete({
            profile,
            local: true,
            signal,
            messages: [{ role: 'user', content: prompt }],
          })
          return res.json({ content: [{ type: 'text', text: result.content || '' }] })
        }
        if (op === 'capture_screen') {
          const reason = z.string().min(1).max(180).parse(args.reason)
          await confirm(
            '将主屏幕截图返回给外部应用？',
            '截图可能包含敏感内容。确认前请确保屏幕可以共享。\n\n请求说明：' + reason,
          )
          const shot = await screen.capture()
          signal.throwIfAborted()
          externalFrame = shot.id
          return res.json(authorizeImage(shot))
        }
        check(op === 'desktop_action', '不支持的请求。')
        const { frameId, ...fields } = args
        const action = actionSchema.parse(fields)
        const before = screen.frame(frameId)
        check(externalFrame && before && externalFrame === frameId, '没有可用的外部截图，请重新申请。')
        await confirm(
          '外部应用请求执行一步桌面操作',
          '操作后将返回新的主屏幕截图。请核对以下参数，坐标范围为 0 到 1000。\n\n' +
            JSON.stringify(action, null, 2),
        )
        externalFrame = undefined
        const after = await screen.perform(before, action, signal)
        externalFrame = after.id
        res.json(authorizeImage(after))
      } finally {
        if (current === controller) current = undefined
      }
    })
    app.use((err, req, res, _next) => {
      const e = problem(err)
      if (!res.headersSent) res.status(e.status).json({ error: e.message })
    })
    await new Promise((resolve, reject) => {
      server = app.listen(0, '127.0.0.1', resolve).once('error', reject)
    })
    try {
      fs.writeFileSync(file, JSON.stringify({ key, port: server.address().port }), {
        flag: 'wx',
        mode: 0o600,
      })
    } catch (e) {
      stop()
      throw e
    }
  }
  return { stop, start, abort: () => current?.abort(), active: () => !!server }
}
