import express from 'express'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { SSEServerTransport } from '@modelcontextprotocol/sdk/server/sse.js'
import { toolbox } from '../server/mcp.mjs'

export async function serve(app, port = 0) {
  const server = await new Promise((resolve, reject) => {
    const s = app.listen(port, '127.0.0.1', () => resolve(s))
    s.once('error', reject)
  })
  return {
    base: 'http://127.0.0.1:' + server.address().port,
    close: () =>
      new Promise((resolve) => {
        server.close(() => resolve())
        server.closeAllConnections()
      }),
  }
}
export async function fixture(port = 0) {
  const app = express()
  const received = [],
    sessions = new Map()
  const counter = { actions: 0, audio: 0, aborted: 0 }
  app.use(express.json({ limit: '10mb' }))
  const auth = (req, res, next) =>
    req.get('authorization') === 'Bearer fixture-token' ? next() : res.sendStatus(401)
  app.post('/mcp', auth, async (req, res) => {
    const server = toolbox()
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    })
    await server.connect(transport)
    res.on('close', () => {
      transport.close()
      server.close()
    })
    if (req.body.method === 'tools/call') counter.actions++
    await transport.handleRequest(req, res, req.body)
  })
  app.get('/sse', auth, async (req, res) => {
    const transport = new SSEServerTransport('/messages', res)
    sessions.set(transport.sessionId, transport)
    const server = toolbox()
    res.on('close', () => {
      sessions.delete(transport.sessionId)
      server.close()
    })
    await server.connect(transport)
  })
  app.post('/messages', auth, async (req, res) => {
    const transport = sessions.get(req.query.sessionId)
    if (!transport) return res.sendStatus(404)
    if (req.body.method === 'tools/call') counter.actions++
    await transport.handlePostMessage(req, res, req.body)
  })
  app.get('/v1/models', (_req, res) => res.json({ data: [{ id: 'fake-model' }, { id: 'vision-test' }] }))
  app.post('/v1/audio/transcriptions', express.raw({ type: () => true, limit: '5mb' }), (req, res) => {
    if (!req.body.includes('RIFF') || !req.body.includes('form-data')) return res.sendStatus(400)
    counter.audio++
    res.json({ text: '通过语音测试' })
  })
  const sse = (res) => (payload) => res.write('data: ' + JSON.stringify(payload) + '\r\n\r\n')
  app.post('/v1/messages', (req, res) => {
    received.push({ headers: req.headers, body: req.body })
    if (!req.body.stream) return res.json({ type: 'message', content: [{ type: 'text', text: 'OK' }] })
    res.set('Content-Type', 'text/event-stream')
    const send = sse(res)
    if (req.body.messages.length === 2 && req.body.tools?.length) {
      send({
        type: 'content_block_start',
        index: 0,
        content_block: { type: 'tool_use', name: 'calculator', id: 'mc1' },
      })
      send({
        type: 'content_block_delta',
        index: 0,
        delta: { type: 'input_json_delta', partial_json: '{"expression":"1+2"}' },
      })
    } else
      send({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: '原生回复' } })
    send({ type: 'message_stop' })
    res.end()
  })
  app.post('/v1/chat/completions', (req, res) => {
    const body = req.body
    received.push({ headers: req.headers, body })
    if (req.get('authorization') === 'Bearer invalid-token')
      return res.status(401).json({ error: { message: 'invalid-token' } })
    if (!body.stream)
      return res.json({ choices: [{ message: { content: 'OK' }, finish_reason: 'stop' }] })
    res.set('Content-Type', 'text/event-stream')
    const send = sse(res)
    const delta = (d, finish_reason = null) => send({ choices: [{ delta: d, finish_reason }] })
    const tool = (name, arg) => {
      if (body.thinking?.type === 'enabled') delta({ reasoning_content: 'private reasoning placeholder' })
      const str = JSON.stringify(arg)
      delta({
        tool_calls: [
          { index: 0, id: 'call123', type: 'function', function: { name, arguments: str.slice(0, 5) } },
        ],
      })
      delta({ tool_calls: [{ index: 0, function: { arguments: str.slice(5) } }] }, 'tool_calls')
    }
    const message = body.messages.at(-1)
    const q = typeof message.content === 'string' ? message.content : message.content[0].text
    if (message.role === 'tool') delta({ content: '工具返回 ' + message.content }, 'stop')
    else if (q === 'hold') {
      delta({ content: '等待停止…' })
      res.on('close', () => {
        counter.aborted++
      })
      return
    } else if (q === 'tool' || q === '调用计算器' || q === '尝试调用' || q === '等待授权')
      tool('calculator', { expression: '(128+22)*3' })
    else if (q === 'remote') tool('calculator_1', { expression: '3*27' })
    else if (q === 'invalid') tool('desktop_action', { action: 'click', x: 200, y: 0, reason: '未知' })
    else if (q === 'mark') tool('point_to', { x: 350, y: 245, label: '右侧菜单' })
    else if (q.startsWith('action ')) tool('desktop_action', JSON.parse(q.slice(7)))
    else if (q.startsWith('这是上一步确认') || q.startsWith('这是上一步操作'))
      delta({ content: '已收到更新后的屏幕' }, 'stop')
    else {
      delta({ content: '收到' })
      delta({ content: '。' + q.slice(0, 100) }, 'stop')
    }
    res.end('data: [DONE]\n\n')
  })
  const runtime = await serve(app, port)
  return {
    ...runtime,
    counter,
    received,
    model: {
      kind: 'custom',
      name: '测试模型',
      base: runtime.base + '/v1',
      model: 'vision-test',
      vision: true,
      tools: true,
      requiresKey: false,
    },
  }
}
