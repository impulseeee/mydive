// Standard-input MCP facade for other desktop clients. Only the local desktop
// app can execute requests and display the mandatory confirmation dialog.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { z } from 'zod'
import fs from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import { pathToFileURL } from 'node:url'
import { check } from './errors.mjs'
export function bridgePath() {
  const home = os.homedir()
  const root =
    process.platform === 'darwin'
      ? path.join(home, 'Library', 'Application Support')
      : process.platform === 'win32'
        ? process.env.APPDATA || path.join(home, 'AppData', 'Roaming')
        : process.env.XDG_CONFIG_HOME || path.join(home, '.config')
  return path.join(root, 'Aeris', 'mcp-session.json')
}
export async function runBridge(file = bridgePath(), transport = new StdioServerTransport()) {
  const server = new McpServer({ name: 'aeris', version: '1.1.0' })
  const send = (op) => async (args, ctx) => {
    let cfg
    try {
      cfg = JSON.parse(await fs.readFile(file, 'utf8'))
    } catch {
      throw new Error('请启动 Aeris 桌面版，并在设置中启用“允许其他应用调用 Aeris”。')
    }
    check(
      Number.isInteger(cfg.port) && cfg.port > 1024 && cfg.port < 65536 && /^[a-f0-9]{64}$/.test(cfg.key),
      'Aeris 连接信息无效。',
    )
    const response = await fetch('http://127.0.0.1:' + cfg.port + '/invoke', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + cfg.key },
      body: JSON.stringify({ op, args }),
      signal: AbortSignal.any([ctx.signal, AbortSignal.timeout(180_000)]),
      redirect: 'error',
    })
    const parsed = await response.json()
    if (!response.ok) throw new Error(parsed.error || 'Aeris 拒绝了请求。')
    return parsed
  }
  server.registerTool(
    'ask_model',
    {
      description: '让 Aeris 使用当前选择的模型回答用户问题。会在桌面请求许可，不会自动调用其他工具。',
      inputSchema: { prompt: z.string().trim().min(1).max(8000) },
    },
    send('ask_model'),
  )
  server.registerTool(
    'capture_screen',
    {
      description: '请求用户授权后获取主屏幕截图和一个短期有效的 frameId。屏幕内容可能包含敏感信息。',
      inputSchema: { reason: z.string().min(1).max(180) },
    },
    send('capture_screen'),
  )
  server.registerTool(
    'desktop_action',
    {
      description:
        '请求用户确认一个桌面动作。必须提供最近的 frameId。x、y 范围各为 0–1000，原点是左上角。每次成功后返回新画面。',
      inputSchema: {
        frameId: z.string().min(1).max(64),
        action: z.enum(['click', 'double_click', 'type', 'scroll', 'press']),
        reason: z.string().min(1).max(180),
        x: z.number().min(0).max(1000).optional(),
        y: z.number().min(0).max(1000).optional(),
        text: z.string().min(1).max(2000).optional(),
        key: z
          .enum(['enter', 'backspace', 'escape', 'tab', 'space', 'up', 'down', 'left', 'right'])
          .optional(),
        direction: z.enum(['up', 'down']).optional(),
      },
    },
    send('desktop_action'),
  )
  await server.connect(transport)
  return server
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) await runBridge()
