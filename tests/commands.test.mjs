import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { parseLaunch } from '../server/commands.mjs'
import { createLauncher } from '../desktop/launch.mjs'
import { createApp } from '../server/app.mjs'
import { serve } from './fixtures.mjs'

test('指令完整匹配，包括离线识别的标点、礼貌用语和英文', () => {
  for (const raw of [
    '打开浏览器。',
    '打开浏览器！',
    '请帮我打开一下默认浏览器',
    '打开 浏览器 。',
    'Aeris，打开浏览器吧',
    '帮我把浏览器打开',
    '打开我的浏览器',
    'Open the browser.',
    'please launch my default browser',
  ]) {
    assert.equal(parseLaunch(raw)?.key, 'browser', raw)
  }
  const aliases = [
    ['启动谷歌浏览器', 'chrome'],
    ['开启 Safari 浏览器。', 'safari'],
    ['打开 Ｅｄｇｅ', 'edge'],
    ['麻烦你帮我打开计算器', 'calculator'],
    ['请打开访达', 'files'],
    ['open text editor', 'editor'],
  ]
  for (const [raw, key] of aliases) assert.equal(parseLaunch(raw)?.key, key, raw)
})
test('不执行问句、否定、引用、路径、网址、程序参数和复合语句', () => {
  for (const raw of [
    '不要打开浏览器',
    '“打开浏览器”',
    '这段话说打开浏览器。',
    '怎么打开浏览器？',
    '打开浏览器？',
    '给我解释打开浏览器',
    '打开浏览器并搜索机票',
    '打开浏览器\\n输入内容',
    '打开浏览器\n',
    '打开浏览器。\n打开计算器',
    '打开计算器 && foo',
    '打开终端',
    '打开 powershell',
    '打开浏览器 --incognito',
    'open https://example.com',
    '打开file:///etc/passwd',
    'open calc.exe',
    '打开/System/Applications/Calculator.app',
    '打开__proto__',
    null,
    {},
    'a'.repeat(100),
  ]) {
    assert.equal(parseLaunch(raw), undefined, String(raw))
  }
})
const invoke = (options, text, signal = new AbortController().signal) =>
  createLauncher(options)(text, signal)
function harness(platform, files, browser) {
  const opened = []
  const options = {
    platform,
    env: {
      SystemRoot: 'C:\\Windows',
      ProgramFiles: 'C:\\Program Files',
      LOCALAPPDATA: 'C:\\Users\\A\\AppData\\Local',
    },
    app: {
      getApplicationInfoForProtocol: async (src) => {
        assert.equal(src, 'https://example.com/')
        return { path: browser, name: 'metadata is not a command' }
      },
      getPath: (key) => {
        assert.equal(key, 'home')
        return platform === 'darwin' ? '/Users/A' : 'C:\\Users\\A'
      },
    },
    available: (name) => files.includes(name),
    shell: {
      openPath: async (name) => {
        opened.push(name)
        return ''
      },
    },
  }
  return { options, opened }
}
test('macOS 默认浏览器使用系统关联，兼容应用包路径和可执行文件路径', async () => {
  const path = '/Applications/Google Chrome.app'
  for (const raw of [
    path,
    'file:///Applications/Google%20Chrome.app/',
    path + '/Contents/MacOS/Google Chrome',
  ]) {
    const { options, opened } = harness('darwin', [path], raw)
    assert.deepEqual(await invoke(options, '打开浏览器。'), { label: '默认浏览器' })
    assert.deepEqual(opened, [path])
  }
  const files = [
    '/Applications/Safari.app',
    '/System/Applications/Calculator.app',
    '/Users/A/Applications/Firefox.app',
    '/Users/A',
  ]
  const { options, opened } = harness('darwin', files, '/Applications/Other.app')
  for (const cmd of ['打开 Safari', '打开计算器', '打开火狐', '打开访达']) await invoke(options, cmd)
  assert.deepEqual(opened, files)
})
test('Windows 按系统关联打开浏览器，已知程序仅从指定安装目录解析', async () => {
  const files = [
    'D:\\Apps\\Browser.exe',
    'C:\\Windows\\System32\\calc.exe',
    'C:\\Users\\A\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Windows\\System32\\notepad.exe',
    'C:\\Users\\A',
  ]
  const { options, opened } = harness('win32', files, '"' + files[0] + '"')
  for (const cmd of ['打开浏览器', '打开计算器', '打开谷歌浏览器', '打开记事本', '打开资源管理器'])
    await invoke(options, cmd)
  assert.deepEqual(opened, files)
})
test('系统未找到程序、打开失败、非法路径和中止时不会伪报成功', async () => {
  for (const [platform, bad] of [
    ['darwin', '/Applications/Browser.app/Contents/Info.plist'],
    ['darwin', 'https://example.com/Browser.app'],
    ['win32', 'C:\\a.exe --extra'],
    ['win32', '\\\\server\\share\\a.exe'],
    ['win32', 'file:///C:/a.exe'],
  ]) {
    const { options, opened } = harness(platform, [bad], bad)
    await assert.rejects(invoke(options, '打开浏览器。'), /没有找到系统默认浏览器/)
    assert.equal(opened.length, 0)
  }
  const { options, opened } = harness('darwin', ['/Applications/Safari.app'], '/Applications/Safari.app')
  await assert.rejects(invoke(options, '打开浏览器并在地址栏输入'), /支持的应用/)
  await assert.rejects(invoke(options, '打开Chrome'), /没有在常用安装位置/)
  const c = new AbortController()
  const promise = invoke(options, '打开浏览器', c.signal)
  c.abort()
  await assert.rejects(promise, { name: 'AbortError' })
  assert.equal(opened.length, 0)
  options.shell.openPath = async () => 'denied'
  await assert.rejects(invoke(options, '打开浏览器'), /未能打开/)
  options.shell.openPath = async () => {
    throw new Error('file path')
  }
  await assert.rejects(invoke(options, '打开Safari'), /未能打开/)
})
test('本机启动接口要求桌面凭证，拒绝额外字段和任意程序，网页没有该接口', async (t) => {
  const { options, opened } = harness('darwin', ['/Applications/Safari.app'], '/Applications/Safari.app')
  const desktop = { token: 'test-desktop-token', launch: createLauncher(options) }
  const dir = mkdtempSync(join(tmpdir(), 'aeris-launch-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  for (const enabled of [true, false]) {
    const backend = createApp({ folder: dir, desktop: enabled ? desktop : undefined, local: true })
    const server = await serve(backend.app)
    try {
      const post = async (body, trusted = false) =>
        fetch(server.base + '/api/launch', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Aeris-Client': '1',
            ...(trusted ? { 'X-Aeris-Desktop': desktop.token } : {}),
          },
          body: JSON.stringify(body),
        })
      const text = '打开浏览器。'
      assert.equal((await post({ text })).status, enabled ? 403 : 404)
      if (!enabled) {
        assert.equal((await post({ text }, true)).status, 404)
        continue
      }
      assert.equal((await post({ text, exe: '/bin/sh' }, true)).status, 400)
      assert.equal((await post({ text: '打开终端' }, true)).status, 400)
      assert.deepEqual(opened, [])
      assert.deepEqual(await (await post({ text }, true)).json(), { label: '默认浏览器' })
    } finally {
      backend.close()
      await server.close()
    }
  }
  assert.deepEqual(opened, ['/Applications/Safari.app'])
})
test('常用办公软件按平台解析为固定路径，拒绝附加参数', async () => {
  const files = [
    'C:\\Program Files\\Tencent\\Weixin\\Weixin.exe',
    'C:\\Program Files\\Microsoft Office\\root\\Office16\\WINWORD.EXE',
    'C:\\Users\\A\\AppData\\Local\\Programs\\Microsoft VS Code\\Code.exe',
  ]
  const win = harness('win32', files)
  win.options.shell.openExternal = async (url) => win.opened.push(url)
  for (const cmd of ['立即打开微信', '请直接打开 Word。', '打开 VS Code', '打开系统设置'])
    await invoke(win.options, cmd)
  assert.deepEqual(win.opened, [...files, 'ms-settings:'])
  const macfiles = [
    '/Applications/WeChat.app',
    '/Applications/Microsoft Excel.app',
    '/System/Applications/System Settings.app',
  ]
  const mac = harness('darwin', macfiles)
  for (const cmd of ['请打开微信', '打开 Excel', '打开系统设置']) await invoke(mac.options, cmd)
  assert.deepEqual(mac.opened, macfiles)
  assert.equal(parseLaunch('打开VS Code --extensions-dir /tmp'), undefined)
  assert.equal(parseLaunch('打开系统设置打开其他程序'), undefined)
})
