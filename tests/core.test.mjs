import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createStore,
  deepseekDefault,
  builtIn,
  prepareServer,
  prepareProfile,
  prepareVoice,
  viewProfile,
  viewServer,
} from '../server/store.mjs'
import { endpoint, clientFor, baseURL } from '../server/network.mjs'
import { complete, getModelList } from '../server/models.mjs'
import { approvals, runAgent, actionSchema } from '../server/agent.mjs'
import { calculate, usingMcp } from '../server/mcp.mjs'
import { speechConfig, transcribe } from '../server/speech.mjs'
import { assertFresh, signatureSize, target } from '../desktop/geometry.mjs'
import { fixture, serve } from './fixtures.mjs'
import { createApp } from '../server/app.mjs'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const signal = () => new AbortController().signal
const testImage = 'data:image/jpeg;base64,/9j/2Q=='
const profile = { ...deepseekDefault, key: 'private-value' }
const state = { profiles: [profile], servers: [builtIn], voice: { kind: 'auto', language: 'auto' } }
const action = { action: 'click', x: 500, y: 500, reason: '点击按钮' }
test('浏览器配置隔离，跨站访问被拒，清除操作仅影响本会话', async (t) => {
  const { app, close } = createApp({ folder: temp(t), local: false, previewHost: 'aeris.example' })
  const server = await serve(app)
  t.after(async () => {
    close()
    await server.close()
  })
  const headers = {
    'X-Aeris-Client': '1',
    'Content-Type': 'application/json',
    origin: 'https://aeris.example',
  }
  const call = (route, extra = {}, body) =>
    fetch(server.base + '/api/' + route, {
      method: body ? 'POST' : 'GET',
      headers: { ...headers, ...extra },
      body: body ? JSON.stringify(body) : undefined,
    })
  assert.equal((await fetch(server.base + '/api/state')).status, 403)
  assert.equal((await call('state', { origin: 'https://untrusted.example' })).status, 403)
  assert.equal((await call('state', { 'sec-fetch-site': 'cross-site' })).status, 403)
  const first = await call('state')
  const raw = first.headers.get('set-cookie')
  assert.match(raw, /HttpOnly/i)
  const cookie = raw.split(';')[0]
  const other = { cookie: (await call('state')).headers.get('set-cookie').split(';')[0] }
  assert.notEqual(cookie, other.cookie)
  const saved = await call('models/save', { cookie }, profile)
  assert.equal(saved.status, 200)
  const cfg = await saved.json()
  assert.equal(cfg.profiles[0].hasKey, true)
  assert(!JSON.stringify(cfg).includes(profile.key))
  assert.equal((await (await call('state', other)).json()).profiles[0].hasKey, false)
  assert.equal(
    (await call('mcp/save', { cookie }, { name: '本机', transport: 'stdio', command: 'node' })).status,
    400,
  )
  assert.equal(
    (
      await call(
        'mcp/save',
        { cookie },
        { name: '仅局域网', transport: 'http', url: 'http://127.0.0.1:1000/mcp' },
      )
    ).status,
    400,
  )
  await call('reset', other, { confirm: true })
  assert.equal((await (await call('state', { cookie })).json()).profiles[0].hasKey, true)
  assert.equal(
    (await (await call('reset', { cookie }, { confirm: true })).json()).profiles[0].hasKey,
    false,
  )
})
function temp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aeris-test-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  return dir
}
function wav() {
  const b = Buffer.alloc(32044)
  b.write('RIFF')
  b.writeUInt32LE(b.length - 8, 4)
  b.write('WAVEfmt ', 8)
  b.writeUInt32LE(16, 16)
  b.writeUInt16LE(1, 20)
  b.writeUInt16LE(1, 22)
  b.writeUInt32LE(16000, 24)
  b.writeUInt32LE(32000, 28)
  b.writeUInt16LE(2, 32)
  b.writeUInt16LE(16, 34)
  b.write('data', 36)
  b.writeUInt32LE(b.length - 44, 40)
  return b
}
test('模型与 MCP 密钥按空间加密，服务重启后可读，客户端不可见', (t) => {
  const dir = temp(t)
  const store = createStore(dir)
  const secret = 'internal-sealed-test-value'
  const server = {
    id: 'fixture',
    transport: 'http',
    name: 'demo',
    url: 'https://demo.example/mcp',
    token: secret,
  }
  store.write('a', { ...state, servers: [server], active: 'deepseek' })
  assert.equal(createStore(dir).read('a').profiles[0].key, profile.key)
  assert.equal(createStore(dir).read('b').profiles[0].key, '')
  assert(!Object.hasOwn(viewProfile(profile), 'key'))
  assert(!Object.hasOwn(viewServer(server), 'token'))
  const cfg = path.join(
    dir,
    fs.readdirSync(dir).find((s) => s.endsWith('.bin')),
  )
  const contents = fs.readFileSync(cfg)
  assert(!contents.includes(secret))
  contents[contents.length - 1] ^= 1
  fs.writeFileSync(cfg, contents)
  assert.throws(() => store.read('a'), /解密/)
  store.clear('a')
  assert.equal(store.read('a').profiles[0].key, '')
})
test('改变服务地址或服务商不会沿用密钥，Web 不允许本地命令', () => {
  const original = { ...profile, base: 'https://first.example/v1', kind: 'custom' }
  const st = {
    ...state,
    profiles: [original],
    voice: { kind: 'custom', base: original.base, key: profile.key },
  }
  const existing = viewProfile(original)
  assert.equal(prepareProfile(existing, st, false).key, profile.key)
  assert.equal(prepareProfile({ ...existing, base: 'https://second.example' }, st, false).key, '')
  assert.equal(prepareProfile({ ...existing, kind: 'openai' }, st, false).key, '')
  assert.equal(prepareVoice({ kind: 'custom', base: 'https://another.example' }, st, false).key, '')
  assert.throws(
    () => prepareServer({ name: 'x', transport: 'stdio', command: 'node' }, st, true, false),
    /桌面版/,
  )
  assert.throws(
    () => prepareProfile({ ...profile, base: 'https://different.example' }, state, false),
    /官方/,
  )
})
test('网络校验阻止内网、非安全协议、地址凭证和跨源重定向', async () => {
  for (const address of [
    'http://api.example',
    'file:///dev/null',
    'https://127.0.0.1',
    'https://0x7f000001',
    'https://[::1]',
    'https://[::ffff:127.0.0.1]',
    'https://localhost',
    'https://169.254.169.254',
    'https://192.168.0.1',
    'https://u:p@example.com',
    'https://foo.test?token=abc',
  ]) {
    assert.throws(() => endpoint(address, false), address)
  }
  assert.equal(baseURL('http://127.0.0.1:11434/v1/chat/completions', true), 'http://127.0.0.1:11434/v1')
  assert.equal(baseURL('https://first.example/v1/', false), 'https://first.example/v1')
  await assert.rejects(clientFor('https://example.com')('https://other.example.com/api'), /其他站点/)
})
test('内置算术仅接受有限语法，遵循优先级', () => {
  assert.equal(calculate('-(6.5+2.5) × 4 + 1.4e1 ÷ 2'), -29)
  assert.equal(calculate('0.1+0.2'), 0.3)
  for (const raw of ['1/0', '3.5.6', 'a(1)', '2 2', '+', '=1', '2/()']) assert.throws(() => calculate(raw))
})
test('授权仅由发起方使用一次，拒绝、超时、取消都不会授权', async () => {
  const g = approvals(25)
  let p = g.wait('first', 'a1', signal())
  assert.throws(() => g.decide('second', 'a1', true))
  g.decide('first', 'a1', true)
  assert.equal(await p, true)
  assert.throws(() => g.decide('first', 'a1', true))
  assert.equal(await g.wait('first', 'a2', signal()), false)
  const c = new AbortController()
  p = g.wait('first', 'a3', c.signal)
  c.abort()
  assert.equal(await p, false)
})
test('坐标换算、动作约束、屏幕身份与目标区域校验', () => {
  assert.deepEqual(target({ x: 1000, y: 1000 }, 1920, 1080), { x: 1919, y: 1079 })
  assert.throws(() => target({ x: 0, y: -1 }, 1920, 1080))
  for (const bad of [
    { action: 'type', text: 'foo\n' },
    { action: 'shell' },
    { action: 'click', x: 1100, y: 0 },
    { action: 'press', key: 'command' },
    { action: 'scroll', direction: 'up' },
  ]) {
    assert.equal(actionSchema.safeParse({ reason: 'test', ...bad }).success, false)
  }
  const { width, height } = signatureSize
  const base = { display: 'one', at: Date.now(), pixels: Buffer.alloc(width * height * 4) }
  const current = { ...base, pixels: Buffer.from(base.pixels) }
  assertFresh(base, current, action)
  assert.throws(() => assertFresh(base, { ...current, display: 'two' }, action))
  assert.throws(() => assertFresh(base, current, action, base.at + 90001))
  for (let i = 0; i < 7; i++)
    current.pixels.fill(255, (72 * width + 128 + i * width) * 4, (72 * width + 135 + i * width) * 4)
  assert.throws(() => assertFresh(base, current, action), /画面/)
})
test('真实 MCP 初始化、工具发现与调用覆盖四种传输', async (t) => {
  const f = await fixture()
  t.after(f.close)
  for (const transport of ['builtin', 'stdio', 'http', 'sse']) {
    const cfg = {
      name: '测试',
      transport,
      token: 'fixture-token',
      url: f.base + (transport === 'sse' ? '/sse' : '/mcp'),
      command: process.execPath,
      args: [path.join(import.meta.dirname, 'stdio-fixture.mjs')],
    }
    await usingMcp(cfg, { local: true, desktop: true }, async (m) => {
      assert(m.tools.some((x) => x.name === 'current_time'))
      const result = await m.call('calculator', { expression: '(10+2)*4' })
      assert.deepEqual(result, { error: false, content: '48' })
      assert.match((await m.call('text_stats', { text: '你好 Aeris' })).content, /汉字 2/)
      await assert.rejects(m.call('absent', {}), /找不到/)
    })
  }
  await assert.rejects(
    usingMcp(
      { name: 'invalid', transport: 'http', url: f.base + '/mcp', token: 'wrong' },
      { local: true },
      () => {},
    ),
    /401/,
  )
})
test('OpenAI 兼容服务可获取模型、探测连接和流式读取，401 隐藏原凭据', async (t) => {
  const f = await fixture()
  t.after(f.close)
  const messages = [{ role: 'user', content: 'hello' }]
  const opts = { profile: f.model, local: true, messages, signal: signal() }
  assert.deepEqual(await getModelList(f.model, true, signal()), ['fake-model', 'vision-test'])
  assert.equal((await complete({ ...opts, probe: true })).content, 'OK')
  const events = []
  const result = await complete({ ...opts, emit: (e) => events.push(e) })
  assert.equal(result.content, '收到。hello')
  assert.equal(events.length, 2)
  await assert.rejects(
    complete({ ...opts, profile: { ...f.model, key: 'invalid-token' } }),
    (e) => e.message.includes('401') && !e.message.includes('invalid-token'),
  )
})
test('DeepSeek 请求格式、视觉块、分段工具调用与同轮思考字段回传', async (t) => {
  const f = await fixture()
  t.after(f.close)
  const model = { ...profile, base: f.base + '/v1', thinking: true }
  const messages = [
    {
      role: 'user',
      content: [
        { type: 'text', text: 'tool' },
        { type: 'image_url', image_url: { url: testImage } },
      ],
    },
  ]
  const result = await complete({
    profile: model,
    local: true,
    messages,
    tools: [{ type: 'function', function: { name: 'calculator' } }],
    signal: signal(),
  })
  const req = f.received[0]
  assert.equal(req.headers.authorization, 'Bearer ' + profile.key)
  assert.deepEqual(req.body.thinking, { type: 'enabled' })
  assert.deepEqual(req.body.messages, messages)
  assert.equal(result.tool_calls[0].function.name, 'calculator')
  assert.equal(result.reasoning_content, 'private reasoning placeholder')
  assert.equal(JSON.parse(result.tool_calls[0].function.arguments).expression, '(128+22)*3')
})
test('Anthropic 原生 Messages 格式和工具事件转换', async (t) => {
  const f = await fixture()
  t.after(f.close)
  const model = { ...f.model, kind: 'anthropic', key: 'native-key' }
  const input = {
    profile: model,
    local: true,
    messages: [
      { role: 'system', content: 'sys' },
      {
        role: 'user',
        content: [
          { type: 'text', text: 'hello' },
          { type: 'image_url', image_url: { url: testImage } },
        ],
      },
      { role: 'user', content: 'tool' },
    ],
    tools: [{ type: 'function', function: { name: 'calculator', parameters: { type: 'object' } } }],
    signal: signal(),
  }
  const answer = await complete(input)
  const req = f.received[0]
  assert.equal(req.headers['x-api-key'], 'native-key')
  assert.equal(req.body.system, 'sys')
  assert.equal(req.body.messages[0].content[1].source.media_type, 'image/jpeg')
  assert.equal(req.body.messages.length, 1)
  assert.equal(answer.content, '原生回复')
  input.messages[2] = { role: 'assistant', content: 'before' }
  const next = await complete(input)
  assert.equal(next.tool_calls[0].function.name, 'calculator')
  input.messages.push(next, { role: 'tool', tool_call_id: 'mc1', content: '3' })
  await complete(input)
  assert.equal(f.received[2].body.messages.at(-1).content[0].type, 'tool_result')
})
test('语音自动选择、录音校验及 multipart Whisper 兼容请求', async (t) => {
  const f = await fixture()
  t.after(f.close)
  assert.equal(speechConfig(state, null).kind, 'deepseek')
  assert.equal(speechConfig(state, () => {}).kind, 'device')
  const opts = {
    state: { ...state, voice: { kind: 'custom', base: f.base + '/v1', language: 'zh' } },
    local: true,
    signal: signal(),
  }
  await assert.rejects(transcribe({ ...opts, wav: Buffer.alloc(20) }), /有效语音/)
  assert.equal(await transcribe({ ...opts, wav: wav() }), '通过语音测试')
  assert.equal(f.counter.audio, 1)
})
test('同名 MCP 工具正确路由，拒绝时无工具调用，批准后模型接收结果', async (t) => {
  const f = await fixture()
  t.after(f.close)
  const gate = approvals()
  const requestState = {
    profiles: [{ ...f.model, id: 'mock' }],
    servers: [
      builtIn,
      { name: '外部', transport: 'http', url: f.base + '/mcp', token: 'fixture-token', enabled: true },
    ],
  }
  const body = { profileId: 'mock', messages: [{ role: 'user', content: 'remote' }] }
  for (const yes of [false, true]) {
    const events = []
    await runAgent({
      body,
      state: requestState,
      local: true,
      owner: 'test',
      gate,
      signal: signal(),
      emit: (event) => {
        events.push(event)
        if (event.type === 'approval') {
          assert.equal(event.server, '外部')
          assert.equal(f.counter.actions, 0)
          gate.decide('test', event.id, yes)
        }
      },
    })
    assert.equal(f.counter.actions, yes ? 1 : 0)
    assert.equal(events.find((e) => e.type === 'result').state, yes ? 'done' : 'denied')
    if (yes)
      assert.equal(
        events
          .filter((e) => e.type === 'text')
          .map((e) => e.text)
          .join(''),
        '工具返回 81',
      )
  }
})
test('仅指引模式和任意上传图片都不能授权桌面操作', async (t) => {
  const f = await fixture()
  t.after(f.close)
  const model = { ...f.model, id: 'mock' }
  for (const opts of [
    { mode: 'guide', frameId: 'f1' },
    { mode: 'act', image: testImage },
  ]) {
    await assert.rejects(
      runAgent({
        body: { profileId: 'mock', messages: [{ role: 'user', content: 'invalid' }], ...opts },
        state: { profiles: [model], servers: [] },
        owner: 'test',
        desktop: { frame: () => ({ image: testImage }) },
        gate: approvals(),
        emit: () => {},
        local: true,
        signal: signal(),
      }),
      /未启用/,
    )
    assert(!f.received.at(-1).body.tools.some((t) => t.function.name === 'desktop_action'))
  }
})
