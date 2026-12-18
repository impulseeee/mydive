import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseLaunch } from '../server/commands.mjs'
import { check, UserError } from '../server/errors.mjs'

// The renderer supplies an utterance, never a command, executable or URL.
// Only the OS's registered browser, fixed install locations and Home can open.
const macApps = new Map([
  ['safari', 'Safari'],
  ['chrome', 'Google Chrome'],
  ['edge', 'Microsoft Edge'],
  ['firefox', 'Firefox'],
  ['calculator', 'Calculator'],
  ['editor', 'TextEdit'],
  ['notes', 'Notes'],
  ['calendar', 'Calendar'],
  ['wechat', 'WeChat'],
  ['qq', 'QQ'],
  ['vscode', 'Visual Studio Code'],
  ['word', 'Microsoft Word'],
  ['excel', 'Microsoft Excel'],
  ['powerpoint', 'Microsoft PowerPoint'],
  ['settings', 'System Settings'],
])
const winApps = new Map([
  ['chrome', 'Google\\Chrome\\Application\\chrome.exe'],
  ['edge', 'Microsoft\\Edge\\Application\\msedge.exe'],
  ['firefox', 'Mozilla Firefox\\firefox.exe'],
  ['wechat', ['Tencent\\Weixin\\Weixin.exe', 'Tencent\\WeChat\\WeChat.exe']],
  ['qq', ['Tencent\\QQNT\\QQ.exe', 'Tencent\\QQ\\Bin\\QQ.exe']],
  ['vscode', ['Microsoft VS Code\\Code.exe', 'Programs\\Microsoft VS Code\\Code.exe']],
  ['word', 'Microsoft Office\\root\\Office16\\WINWORD.EXE'],
  ['excel', 'Microsoft Office\\root\\Office16\\EXCEL.EXE'],
  ['powerpoint', 'Microsoft Office\\root\\Office16\\POWERPNT.EXE'],
])
function exists(file, folder) {
  try {
    const st = fs.statSync(file)
    return folder ? st.isDirectory() : st.isFile()
  } catch {
    return false
  }
}
const drivePath = (v) =>
  typeof v === 'string' &&
  /^[a-z]:[\\/]/i.test(v) &&
  !/["<>|?*\x00-\x1f]/.test(v) &&
  !v.slice(2).includes(':')
function winPaths(key, env) {
  if (key === 'calculator' || key === 'editor') {
    const root = env.SystemRoot || 'C:\\Windows'
    return drivePath(root)
      ? [path.win32.join(root, 'System32', key === 'calculator' ? 'calc.exe' : 'notepad.exe')]
      : []
  }
  const appPath = winApps.get(key)
  if (!appPath) return []
  return [
    ...new Set(
      [env.ProgramW6432, env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA].filter(drivePath),
    ),
  ].flatMap((root) => [appPath].flat().map((file) => path.win32.join(root, file)))
}
function macPaths(key, home) {
  const name = macApps.get(key)
  if (!name) return []
  return ['/System/Applications', '/Applications', path.posix.join(home, 'Applications')].map((p) =>
    path.posix.join(p, name + '.app'),
  )
}
function browserPath(raw, platform) {
  if (typeof raw !== 'string' || !raw || /[\r\n\0]/.test(raw)) return
  if (platform === 'win32') {
    const file = raw.replace(/^"([^"]+)"$/, '$1')
    if (drivePath(file) && /\.exe$/i.test(file)) return path.win32.normalize(file)
    return
  }
  let file = raw
  if (file.startsWith('file:///')) file = fileURLToPath(file)
  if (!path.posix.isAbsolute(file) || file.startsWith('//') || file.split('/').includes('..')) return
  if (platform === 'darwin') return file.match(/^(.*?\.app)(?:\/Contents\/MacOS\/[^/]+|\/)?$/i)?.[1]
  if (platform === 'linux' && file.endsWith('.desktop')) return file
}
async function resolve(command, { app, platform, env, available }) {
  const { key, label } = command
  const mac = platform === 'darwin'
  if (key === 'browser') {
    let file
    try {
      // Querying Launch Services / Windows associations does not visit the URL.
      const info = await app.getApplicationInfoForProtocol('https://example.com/')
      file = browserPath(info.path, platform)
    } catch {}
    check(
      file && available(file, mac),
      '没有找到系统默认浏览器。请先设置默认浏览器，或说「打开' + (mac ? ' Safari' : ' Edge') + '」。',
    )
    return { file, label }
  }
  const home = app.getPath('home')
  if (key === 'files') {
    check(available(home, true), '未找到用户目录，无法打开文件管理器。')
    return { file: home, label: mac ? '访达' : platform === 'win32' ? '文件资源管理器' : label }
  }
  const files = mac ? macPaths(key, home) : platform === 'win32' ? winPaths(key, env) : []
  check(files.length > 0, '此系统不支持直接打开' + label + '。可以试试「打开浏览器」。')
  const file = files.find((f) => available(f, mac))
  check(file, '没有在常用安装位置找到' + label + '。请检查是否已安装该应用。')
  return { file, label: key === 'editor' ? (mac ? '文本编辑' : '记事本') : label }
}
export function createLauncher({
  app,
  shell,
  platform = process.platform,
  env = process.env,
  available = exists,
}) {
  let running = false
  return async function launch(text, signal) {
    const command = parseLaunch(text)
    check(command, '请使用单个支持的应用名称，例如「打开浏览器」。')
    check(!running, '正在启动应用，请稍候。', 409)
    signal.throwIfAborted()
    running = true
    try {
      if (platform === 'win32' && command.key === 'settings') {
        try {
          await shell.openExternal('ms-settings:')
          return { label: command.label }
        } catch {
          throw new UserError('系统未能打开设置。')
        }
      }
      const { file, label } = await resolve(command, { app, platform, env, available })
      signal.throwIfAborted()
      const failure = '系统未能打开' + label + '。请检查应用是否可用。'
      let result
      try {
        result = await shell.openPath(file)
      } catch {
        throw new UserError(failure)
      }
      check(result === '', failure)
      return { label }
    } finally {
      running = false
    }
  }
}
