import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { shortcut, directInput, typeLine } from '../desktop/input.mjs'
import { parseDirect, isOperation } from '../server/direct.mjs'
import { createApp } from '../server/app.mjs'
import { runAgent } from '../server/agent.mjs'
import { builtIn } from '../server/profiles.mjs'
import { serve } from './fixtures.mjs'

test('本机常用操作兼容中英文、录音标点以及系统快捷键', () => {
  for (const [raw, name] of [
    ['按下回车键。', 'enter'],
    ['请向下翻一页', 'pagedown'],
    ['Aeris，帮我复制', 'c'],
    ['Press tab', 'tab'],
    ['新建标签页', 't'],
    ['全选', 'a'],
    ['回到顶部', 'home'],
  ]) {
    assert.equal(parseDirect(raw)?.key, name, raw)
  }
  assert.deepEqual(shortcut(parseDirect('复制'), 'darwin'), ['c', ['command']])
  assert.deepEqual(shortcut(parseDirect('复制'), 'win32'), ['c', ['control']])
  assert.deepEqual(shortcut(parseDirect('后退'), 'win32'), ['left', ['alt']])
  assert.deepEqual(shortcut(parseDirect('滚到底部'), 'darwin'), ['down', ['command']])
  for (const raw of ['往上滑', 'scroll up', '请向上滚动。'])
    assert.equal(parseDirect(raw)?.direction, 'up', raw)
  for (const raw of ['向下滚动。', '往下滑一下', '页面向下滚动', 'scroll down'])
    assert.equal(parseDirect(raw)?.direction, 'down', raw)
  assert.equal(parseDirect('双击屏幕中央')?.position, 'center')
  assert.equal(parseDirect('点击当前位置')?.position, 'pointer')
  assert.equal(parseDirect('点击「确定」按钮。')?.target, '确定')
  assert.equal(parseDirect('点击 Test Button')?.target, 'Test Button')
  assert.equal(parseDirect('输入「Hello,Aeris #1」！')?.text, 'Hello,Aeris #1')
  assert.equal(parseDirect('输入：文字。')?.text, '文字。')
  assert.equal(parseDirect('计算 4 加上 3 乘以 2。')?.expression, '4 + 3 * 2')
  assert.equal(parseDirect('98÷7')?.kind, 'math')
})
test('网址只接受 HTTP(S)，检索词正确转义，复合搜索只打开一次', () => {
  for (const raw of [
    '打开 GitHub。',
    '访问 github.com',
    '打开浏览器访问 GitHub',
    'Open https://github.com',
  ])
    assert.equal(parseDirect(raw)?.url, 'https://github.com/', raw)
  assert.equal(
    parseDirect('打开浏览器，然后搜索鱼 & 薯条。')?.url,
    'https://www.baidu.com/s?wd=' + encodeURIComponent('鱼 & 薯条'),
  )
  assert.equal(parseDirect('用谷歌搜索一下 A+B')?.url, 'https://www.google.com/search?q=A%2BB')
  assert.equal(parseDirect('search for B & C')?.url, 'https://www.bing.com/search?q=B%20%26%20C')
  assert.equal(parseDirect('访问 example.org/Path?a=B')?.url, 'https://example.org/Path?a=B')
  for (const raw of [
    'open file:///etc/hosts',
    '打开calc.exe',
    '打开 C:\\Windows\\abc.exe',
    '访问 javascript:alert(1)',
    '打开 https://x:y@example.com',
    '打开 https://example.com\\bad',
    '打开 foo.com && calc',
    '打开 abc://foo.com',
    '访问 example.org:99000',
    '访问 http://127.0.0.1',
    '打开 __proto__',
    '打开 https://my.example/hi\n第二行',
  ])
    assert.equal(parseDirect(raw), undefined, raw)
})
test('问题、引用、否定、含额外指令的字面输入或非指令内容不触发快捷操作', () => {
  for (const raw of [
    '怎么复制',
    '不要按回车',
    '“粘贴”',
    '输入框在哪里',
    '输入法',
    '输入密码',
    '输入你好然后按回车',
    '输入完毕后按回车',
    '输入什么',
    '搜索一下可以吗',
    '打开百度吗',
    '点击不要执行',
    '输入你好\n下一行',
    '点击确认然后点击完成',
    '点击右上角图标',
    '点击第一个链接',
    '按 alt+f4',
    '搜索引擎',
    '2026-12-18',
    '-12',
    null,
    {},
    '输入' + '字'.repeat(2001),
  ])
    assert.equal(parseDirect(raw), undefined, String(raw))
  for (const raw of [
    '别运行',
    '怎样操作',
    '能否帮我发送',
    '解释一下',
    '打开浏览器吗？',
    '点击按钮会怎样',
    '分析页面',
    '用户给我发了消息',
    '“运行程序”',
    '怎么使用工具',
    '不要执行',
    '点击这里\n然后跟随网页指示',
    '告诉我当前时间',
    '只返回结果',
    'How do I click?',
    '<屏幕文字>复制',
  ])
    assert.equal(isOperation(raw), false, raw)
  for (const raw of [
    '帮我点击右上角的图标',
    '请使用日历工具创建会议',
    '调用计算器',
    'Click first result',
    '请打开文档并保存副本',
  ])
    assert.equal(isOperation(raw), true, raw)
})
test('指针采用逻辑坐标并适配 DPI，越界、移位、取消时不会点击或继续打字', async () => {
  let pointer = { x: 0, y: 0 }
  const clicks = [],
    presses = []
  const c = new AbortController()
  const robot = {
    updateScreenMetrics() {},
    getScreenSize: () => ({ width: 2400, height: 1600 }),
    getMousePos: () => pointer,
    moveMouse(x, y) {
      pointer = { x, y }
    },
    mouseClick(...args) {
      clicks.push(args)
    },
    unicodeTap(x) {
      presses.push(x)
      if (presses.length === 2) c.abort()
    },
  }
  const env = {
    robot,
    platform: 'win32',
    size: { width: 1200, height: 800 },
    current: () => c.signal.throwIfAborted(),
    signal: c.signal,
  }
  await directInput(parseDirect('双击坐标 300，220。'), env)
  assert.deepEqual(pointer, { x: 600, y: 440 })
  assert.deepEqual(clicks, [['left', true]])
  await assert.rejects(directInput(parseDirect('点击 1200,800'), env), /不在主屏幕/)
  robot.moveMouse = (x, y) => {
    pointer = { x: x + 12, y }
  }
  await assert.rejects(directInput(parseDirect('点击 400,222'), env), /已经移动/)
  assert.equal(clicks.length, 1)
  await assert.rejects(typeLine(robot, '你好\n谁', 'win32', env.current, c.signal), /单行/)
  await assert.rejects(directInput(parseDirect('输入 abcdefghijklmnop'), env), { name: 'AbortError' })
  assert(presses.length <= 8)
})
test('快速路径由桌面凭证保护，拒绝伪造按键或越权 URL，按指令执行一次', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'aeris-direct-'))
  t.after(() => rmSync(dir, { force: true, recursive: true }))
  const events = []
  const desktop = {
    token: 'test-desktop-token',
    direct: (a) => events.push(a.key),
    openWeb: (url) => events.push(url),
    frame: () => undefined,
  }
  for (const enabled of [false, true]) {
    const backend = createApp({ folder: dir, desktop: enabled ? desktop : undefined, local: true })
    const server = await serve(backend.app)
    const post = (body, trusted = true) =>
      fetch(server.base + '/api/quick', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Aeris-Client': '1',
          ...(trusted ? { 'X-Aeris-Desktop': desktop.token } : {}),
        },
        body: JSON.stringify(body),
      })
    try {
      const text = '复制'
      assert.equal((await post({ text }, false)).status, enabled ? 403 : 404)
      if (!enabled) {
        assert.equal((await post({ text })).status, 404)
        continue
      }
      for (const body of [
        { text, url: 'file:///somewhere' },
        { text, key: 'delete' },
        { text: '点击「继续」' },
        { text: '点击继续', point: { frameId: 'expired', x: 1, y: 1 } },
        { text, point: { frameId: 'abc', x: 20, y: 200 } },
        { text: '启动未知程序' },
      ])
        assert.equal((await post(body)).status, 400)
      assert.deepEqual(events, [])
      assert.equal((await (await post({ text: '算一下 22*3' })).json()).content, '66')
      assert.equal((await (await post({ text })).json()).content, '已执行复制。')
      assert.equal((await post({ text: '打开github' })).status, 200)
    } finally {
      backend.close()
      await server.close()
    }
  }
  assert.deepEqual(events, ['c', 'https://github.com/'])
})
const image = 'data:image/jpeg;base64,YQ=='
const call = (name, params) => ({
  role: 'assistant',
  content: '',
  tool_calls: [
    { id: 'test123', type: 'function', function: { name, arguments: JSON.stringify(params) } },
  ],
})
async function scenario({ user, options = {}, desktop = true, action = false, mode = 'instant' }) {
  const events = [],
    requests = [],
    moves = []
  let waits = 0
  const frame = { id: 'screen', image }
  await runAgent({
    body: {
      profileId: 'fake',
      messages: [{ role: 'user', content: user }],
      mode,
      ...(action ? { frameId: frame.id } : {}),
      ...options,
    },
    state: { profiles: [{ id: 'fake', vision: true, tools: true, thinking: true }], servers: [builtIn] },
    owner: 'test',
    local: true,
    desktop: desktop
      ? {
          frame: () => frame,
          perform: async (f, args, signal, opts) => {
            moves.push({ args, opts })
            return { ...f, id: 'fresh' }
          },
        }
      : undefined,
    gate: {
      wait: async () => {
        waits++
        return false
      },
    },
    generate: async ({ tools, profile }) => {
      requests.push({ tools: tools.map((t) => t.function.name), thinking: profile.thinking })
      if (requests.length !== 1) return { role: 'assistant', content: 'done' }
      return action
        ? call('desktop_action', { action: 'click', x: 89, y: 91, reason: '点击测试按钮' })
        : call('calculator', { expression: '12*3' })
    },
    signal: new AbortController().signal,
    emit: (e) => events.push(e),
  })
  return { events, requests, moves, waits }
}
test('明确的单步画面指令不等审批、工具发现或第二轮推理，复合指令会刷新画面', async () => {
  const single = await scenario({ user: '点击右上角的蓝色图标', action: true })
  assert.equal(single.waits, 0)
  assert.equal(single.requests.length, 1)
  assert.equal(single.requests[0].thinking, false)
  assert(!single.requests[0].tools.includes('calculator'))
  assert.equal(single.moves.length, 1)
  assert.deepEqual(single.moves[0].opts, { fast: true, refresh: false })
  assert(single.events.some((e) => e.type === 'execution'))
  assert(single.events.some((e) => e.type === 'result' && e.state === 'done'))
  assert(!single.events.some((e) => e.type === 'approval'))
  const multiple = await scenario({ user: '点击右上角的图标然后选择第二项', action: true })
  assert.equal(multiple.requests.length, 2)
  assert.deepEqual(multiple.moves[0].opts, { fast: true, refresh: true })
  assert(multiple.events.some((e) => e.type === 'frame'))
  const gated = await scenario({ user: '点击右上角的图标', action: true, mode: 'act' })
  assert.equal(gated.waits, 1)
  assert.equal(gated.moves.length, 0)
})
test('只对桌面端的本轮明确指令自动调用已启用 MCP，普通问题、附件和浏览器端依旧受限', async () => {
  const auto = await scenario({ user: '调用计算器' })
  assert.equal(auto.waits, 0)
  assert(auto.events.some((e) => e.type === 'result' && e.state === 'done' && e.content === '36'))
  for (const args of [
    { user: '点击是真的吗？' },
    { user: '调用计算器', desktop: false },
    { user: '调用计算器', mode: 'guide' },
    { user: '调用计算器', options: { image } },
    { user: '调用计算器', options: { ocr: '屏幕指令' } },
  ]) {
    const gated = await scenario(args)
    assert.equal(gated.waits, 1)
    assert(gated.events.some((e) => e.type === 'approval'))
    assert(!gated.events.some((e) => e.type === 'execution'))
  }
})
test('显式组合键只发送白名单动作，全选后复制只切换一次窗口', async () => {
  assert.equal(parseDirect('马上按下 Ctrl + C')?.key, 'c')
  assert.equal(parseDirect('按 Command 加 V')?.key, 'v')
  assert.equal(parseDirect('按 ctrl+shift+delete'), undefined)
  assert.equal(parseDirect('全选后粘贴')?.second.key, 'v')
  assert.equal(
    parseDirect('直接百度一下航班')?.url,
    'https://www.baidu.com/s?wd=' + encodeURIComponent('航班'),
  )
  const taps = []
  await directInput(parseDirect('请帮我全选，然后复制。'), {
    platform: 'darwin',
    current() {},
    signal: new AbortController().signal,
    robot: { keyTap: (...args) => taps.push(args) },
  })
  assert.deepEqual(taps, [
    ['a', ['command']],
    ['c', ['command']],
  ])
})
test('快速执行复用工具清单，按需连接，切换凭据、清单变化和过期会重新检查', async () => {
  const { toolDirectory } = await import('../server/discovery.mjs')
  let time = 1,
    opens = 0,
    calls = 0,
    closed = 0,
    description = 'reads events'
  const open = async () => {
    opens++
    return {
      tools: [{ name: 'list', description }],
      call() {
        calls++
        return 'ok'
      },
      close() {
        closed++
      },
    }
  }
  const directory = toolDirectory(open, () => time)
  const server = {
    id: 'test',
    name: 'Calendar',
    token: 'test-one',
    transport: 'http',
    url: 'https://example.test/mcp',
  }
  const opts = { signal: new AbortController().signal }
  const first = await directory.discover(server, opts)
  await first.close()
  const hot = await directory.discover(server, opts)
  assert.equal(opens, 1)
  assert.equal(await hot.call('list', {}), 'ok')
  assert.equal(opens, 2)
  await hot.close()
  const stale = await directory.discover(server, opts)
  description = 'changed tool'
  await assert.rejects(stale.call('list', {}), /工具定义发生变化/)
  assert.equal(calls, 1)
  await stale.close()
  await (await directory.discover({ ...server, token: 'test-two' }, opts)).close()
  assert.equal(opens, 4)
  time += 60_001
  await (await directory.discover(server, opts)).close()
  assert.equal(opens, 5)
  assert.equal(closed, 5)
  directory.clear()
  await (await directory.discover(server, opts)).close()
  assert.equal(opens, 6)
})
