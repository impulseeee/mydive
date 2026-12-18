import { fixture } from './fixtures.mjs'
import { usingMcp } from '../server/mcp.mjs'
import fs from 'node:fs'
import assert from 'node:assert/strict'
export async function run(app, win, work) {
  const f = await fixture()
  const post = (endpoint, body) =>
    win.evaluate(
      async ([endpoint, body]) => {
        const r = await fetch('/api/' + endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-aeris-client': '1' },
          body: JSON.stringify(body),
        })
        if (!r.ok) throw new Error((await r.json()).error)
        return r.json()
      },
      [endpoint, body],
    )
  const btn = (name) => win.getByRole('button', { name, exact: true })
  try {
    const cfg = await post('models/save', { ...f.model, vision: false })
    console.log('speech source', cfg.voice)
    if (cfg.voice.device && process.env.AERIS_TEST_VOICE) {
      const data = fs.readFileSync(process.env.AERIS_TEST_VOICE).toString('base64')
      const text = await win.evaluate(async (data) => {
        const body = Uint8Array.from(atob(data), (c) => c.charCodeAt(0))
        const response = await fetch('/api/transcribe', {
          method: 'POST',
          headers: { 'content-type': 'audio/wav', 'x-aeris-client': '1' },
          body,
        })
        return await response.json()
      }, data)
      console.log('VOICE:', text)
      assert.match(text.text, /tribal chieftain/i)
    }
    const dir = await app.evaluate(({ app, dialog }) => {
      dialog.showMessageBox = async () => ({ response: 1 })
      return app.getPath('userData')
    })
    const conf = await post('bridge', { enabled: true })
    console.log('MCP enabled', conf.capabilities.bridge)
    assert(conf.capabilities.bridge)
    try {
      const command = cfg.capabilities.command
      const args = ['--no-sandbox', '--disable-gpu', '--user-data-dir=' + dir, ...cfg.capabilities.args]
      console.log(command, args)
      const target = {
        transport: 'stdio',
        name: 'Aeris',
        command,
        args,
        env: {
          DISPLAY: process.env.DISPLAY,
          HOME: work,
          XDG_CACHE_HOME: work + '/cache',
          XDG_CONFIG_HOME: work + '/config',
          XDG_RUNTIME_DIR: process.env.XDG_RUNTIME_DIR || work,
        },
      }
      await usingMcp(target, { desktop: true, local: true }, async (m) => {
        console.log(m.tools.map((t) => t.name))
        const result = await m.call('ask_model', { prompt: 'MCP 模型网关测试' })
        console.log('EXTERNAL MCP', result)
        assert.match(result.content, /收到。MCP/)
        const screenshot = await m.call('capture_screen', { reason: '仅用于验证测试桌面' })
        assert.match(screenshot.content, /frameId/)
        console.log('MCP CAPTURE OK')
      })
    } finally {
      await post('bridge', { enabled: false })
    }
    await win.reload()
    await btn('新建会话').waitFor()
    const image = await win.evaluate(() => {
      const c = document.createElement('canvas')
      c.width = 900
      c.height = 220
      const ctx = c.getContext('2d')
      ctx.fillStyle = 'white'
      ctx.fillRect(0, 0, 900, 220)
      ctx.font = '48px sans-serif'
      ctx.fillStyle = 'black'
      ctx.fillText('项目名称 ORBIT', 20, 90)
      ctx.fillText('时间  2026', 20, 164)
      return c.toDataURL('image/png').split(',')[1]
    })
    await win
      .locator('input[type=file]')
      .setInputFiles({ name: 'item.png', buffer: Buffer.from(image, 'base64'), mimeType: 'image/png' })
    await win.locator('.source-tag').waitFor()
    await win.getByLabel('输入消息').fill('read')
    await btn('发送').click()
    await btn('重新生成').waitFor({ timeout: 25000 })
    console.log((await win.locator('.bot-turn').innerText()).slice(-220))
    assert.match(f.received.at(-1).body.messages.at(-1).content, /ORBIT/)
    await post('bridge', { enabled: true })
    const cleared = await post('reset', { confirm: true })
    assert.equal(cleared.capabilities.bridge, false)
    assert.equal(cleared.profiles.length, 1)
    assert.equal(cleared.profiles[0].hasKey, false)
    assert(!fs.existsSync(dir + '/mcp-session.json'))
    console.log('RESET REMOVED CREDENTIALS AND CLOSED BRIDGE')
  } finally {
    await f.close()
  }
}
