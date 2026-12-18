import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { SSEClientTransport } from '@modelcontextprotocol/sdk/client/sse.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import { clientFor } from './network.mjs'
import { check, UserError, safeText } from './errors.mjs'

// Intentionally limited arithmetic grammar. No code evaluation.
export function calculate(expression) {
  const source = expression.replaceAll('×', '*').replaceAll('÷', '/').replaceAll('−', '-')
  const tokens = source.match(/(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?|[-+*/()]|[^\s]/gi) || []
  let i = 0
  function factor() {
    const next = tokens[i++]
    if (next === '-') return -factor()
    if (next === '+') return factor()
    if (next === '(') {
      const v = expr()
      check(tokens[i++] === ')', '括号不匹配。')
      return v
    }
    check(next && !isNaN(Number(next)), '仅支持数字、括号和加减乘除。')
    return Number(next)
  }
  function term() {
    let value = factor()
    while (['*', '/'].includes(tokens[i])) {
      const op = tokens[i++],
        r = factor()
      check(op !== '/' || r !== 0, '除数不能为零。')
      value = op === '*' ? value * r : value / r
    }
    return value
  }
  function expr() {
    let value = term()
    while (['+', '-'].includes(tokens[i])) {
      const op = tokens[i++],
        r = term()
      value = op === '+' ? value + r : value - r
    }
    return value
  }
  const value = expr()
  check(i === tokens.length && Number.isFinite(value), '请检查算式。')
  return Number(value.toPrecision(15))
}
const text = (val) => ({ content: [{ type: 'text', text: String(val) }] })
export function toolbox() {
  const s = new McpServer({ name: 'aeris-toolbox', version: '1.2.0' })
  s.registerTool(
    'calculator',
    {
      title: '计算器',
      description: '准确计算数学算式，支持加、减、乘、除和括号。百分比先除以 100。',
      inputSchema: { expression: z.string().min(1).max(300).describe('算式，例如 (268 + 32) * 0.85') },
      annotations: { readOnlyHint: true },
    },
    ({ expression }) => text(calculate(expression)),
  )
  s.registerTool(
    'current_time',
    {
      title: '世界时钟',
      description: '查询指定时区现在的日期、星期和时间。',
      inputSchema: {
        timezone: z
          .string()
          .max(90)
          .optional()
          .describe('IANA 时区，如 Asia/Shanghai 或 Europe/London，默认北京时间'),
      },
      annotations: { readOnlyHint: true },
    },
    ({ timezone }) => {
      const zone = timezone || 'Asia/Shanghai'
      try {
        return text(
          new Intl.DateTimeFormat('zh-CN', {
            dateStyle: 'full',
            timeStyle: 'long',
            timeZone: zone,
            hour12: false,
          }).format() +
            ' · ' +
            zone,
        )
      } catch {
        throw new Error('时区无效，请输入 Asia/Shanghai 等 IANA 时区名称。')
      }
    },
  )
  s.registerTool(
    'text_stats',
    {
      title: '字数统计',
      description: '统计一段文字的字符数、汉字数、英文单词和行数。',
      inputSchema: { text: z.string().min(1).max(60_000).describe('要统计的文字') },
      annotations: { readOnlyHint: true },
    },
    ({ text: t }) =>
      text(
        '字符数 ' +
          [...t].length +
          '，汉字 ' +
          (t.match(/\p{Script=Han}/gu) || []).length +
          '，英文单词 ' +
          (t.match(/[a-zA-Z]+/g) || []).length +
          '，行数 ' +
          t.split(/\r?\n/).length,
      ),
  )
  return s
}
function mcpError(error, config) {
  if (error instanceof UserError || error?.name === 'AbortError') return error
  const hint =
    error?.code === 401 || /unauthorized/i.test(error.message)
      ? 'HTTP 401 · 请检查 Bearer Token 是否有效。'
      : error?.code === 403 || /forbidden/i.test(error.message)
        ? 'HTTP 403 · 服务拒绝访问，请检查令牌权限。'
        : error?.code === 'ENOENT'
          ? '本地程序不存在，请检查可执行文件路径。'
          : /timed out|timeout/i.test(error.message)
            ? '连接超时，请检查地址、传输协议和服务状态。'
            : safeText(error.message, [config.token, ...Object.values(config.env || {})]) ||
              '请检查服务地址和授权。'
  return new UserError(config.name + ' 连接或调用失败。' + hint, 502, 'mcp')
}
export async function openMcp(
  config,
  { local = false, desktop = false, signal = new AbortController().signal, discoveryMs = 22000 } = {},
) {
  const client = new Client({ name: 'Aeris', version: '1.2.0' }, { capabilities: {} })
  let transport,
    server,
    closed = false
  async function close() {
    if (closed) return
    closed = true
    signal.removeEventListener('abort', close)
    if (transport?.sessionId && transport?.terminateSession && !signal.aborted) {
      try {
        await Promise.race([
          transport.terminateSession(),
          new Promise((r) => {
            const timer = setTimeout(r, 1000)
            timer.unref?.()
          }),
        ])
      } catch {}
    }
    await client.close().catch(() => {})
    await server?.close().catch(() => {})
  }
  try {
    signal.throwIfAborted()
    if (config.transport === 'builtin') {
      server = toolbox()
      const pair = InMemoryTransport.createLinkedPair()
      transport = pair[0]
      await server.connect(pair[1])
    } else if (config.transport === 'stdio') {
      check(desktop, '本地命令只能在桌面版运行。')
      transport = new StdioClientTransport({
        command: config.command,
        args: config.args,
        env: config.env,
        stderr: 'ignore',
      })
    } else {
      const url = new URL(config.url)
      const fetcher = clientFor(url, { local, token: config.token })
      const controller = new AbortController()
      const timeout = setTimeout(() => controller.abort(), 20_000)
      timeout.unref?.()
      const opts = {
        fetch: async (input, init = {}) =>
          fetcher(input, {
            ...init,
            signal: AbortSignal.any([signal, controller.signal, ...(init.signal ? [init.signal] : [])]),
          }),
      }
      transport =
        config.transport === 'sse'
          ? new SSEClientTransport(url, opts)
          : new StreamableHTTPClientTransport(url, opts)
      const original = transport.start.bind(transport)
      transport.start = () => original().finally(() => clearTimeout(timeout))
    }
    signal.addEventListener('abort', close, { once: true })
    const timeout = AbortSignal.timeout(discoveryMs)
    const initSignal = AbortSignal.any([timeout, signal])
    const init = async () => {
      await client.connect(transport, { signal: initSignal, timeout: 20_000 })
      const tools = []
      let cursor
      do {
        const page = await client.listTools(cursor ? { cursor } : {}, {
          signal: initSignal,
          timeout: 15_000,
        })
        for (const t of page.tools) {
          check(
            t.name.length <= 256 && JSON.stringify(t.inputSchema).length < 100_000,
            'MCP 工具描述过长。',
          )
          tools.push({
            name: t.name,
            title: t.title || t.annotations?.title || '',
            description: (t.description || '').slice(0, 3000),
            inputSchema: t.inputSchema,
          })
        }
        cursor = page.nextCursor
      } while (cursor && tools.length < 256 && !initSignal.aborted)
      return tools.slice(0, 256)
    }
    const tools = await Promise.race([
      init(),
      new Promise((_, reject) => {
        initSignal.addEventListener(
          'abort',
          () => reject(new UserError('连接 MCP 服务已停止或超时。', 504)),
          { once: true },
        )
      }),
    ])
    return {
      tools,
      close,
      async call(name, args) {
        check(
          tools.some((t) => t.name === name),
          '找不到这个 MCP 工具。请刷新工具列表。',
        )
        signal.throwIfAborted()
        try {
          const result = await client.callTool({ name, arguments: args }, undefined, {
            signal,
            timeout: 60_000,
          })
          const parts = (result.content || []).map((item) => {
            if (item.type === 'text') return item.text
            if (item.type === 'resource') return item.resource?.text || item.resource?.uri
            if (item.type === 'resource_link') return item.uri
            return '工具返回了非文字内容（' + item.type + '）。'
          })
          const raw = parts.join('\n') || JSON.stringify(result.structuredContent || {}) || '已完成'
          const content = raw.slice(0, 32_000) + (raw.length > 32_000 ? '\n[已截断]' : '')
          return { content, error: Boolean(result.isError) }
        } catch (error) {
          throw mcpError(error, config)
        }
      },
    }
  } catch (e) {
    await close()
    throw mcpError(e, config)
  }
}
export async function usingMcp(config, options, fn) {
  const session = await openMcp(config, options)
  try {
    return await fn(session)
  } finally {
    await session.close()
  }
}
