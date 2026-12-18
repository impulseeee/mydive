import { packager } from '@electron/packager'
import path from 'node:path'
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import { parseArgs } from 'node:util'
import './icons.mjs'

const { values } = parseArgs({
  options: {
    platform: { type: 'string' },
    arch: { type: 'string' },
    out: { type: 'string' },
    'electron-dir': { type: 'string' },
    rcodesign: { type: 'string' },
  },
})
const platform = values.platform || process.platform
const arch = values.arch || process.arch
const root = path.resolve(import.meta.dirname, '..')
const out = path.resolve(values.out || 'release')
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
if (!fs.existsSync('dist/index.html')) throw new Error('请先执行 npm run build。')
if (!['x64', 'arm64'].includes(arch) || !['darwin', 'win32', 'linux'].includes(platform))
  throw new Error('不支持的目标平台。')
if (platform === 'darwin' && process.platform !== 'darwin' && !values.rcodesign)
  throw new Error('跨平台构建 macOS 版本需要提供 --rcodesign 工具路径。')
const platformFolder = platform === 'darwin' ? 'darwin-x64+arm64' : platform + '-' + arch
const exclude = (file) => {
  const rel = file.replaceAll('\\', '/').replace(/^\/+/, '')
  if (!rel) return false
  if (/^dist\/publish(?:\/|$)/.test(rel)) return true
  if (!/^(?:dist|desktop|server|node_modules)(?:\/|$)|^package\.json$|^THIRD_PARTY_NOTICES\.txt$/.test(rel))
    return true
  if (/^desktop\/app\.(?:ico|icns)$/.test(rel)) return true
  const prebuild = rel.match(/^node_modules\/@jitsi\/robotjs\/prebuilds\/([^/]+)/)?.[1]
  if (prebuild && prebuild !== platformFolder) return true
  return /(?:\.map|\.d\.[cm]?ts|\/CHANGELOG\.md|\/\.DS_Store)$/.test(rel)
}
const voice = path.join(root, '.voice', platform + '-' + arch, 'voice')
const destinations = await packager({
  ...(fs.existsSync(path.join(voice, 'model.int8.onnx')) ? { extraResource: [voice] } : {}),
  dir: root,
  name: 'Aeris',
  executableName: 'Aeris',
  out,
  platform,
  arch,
  appVersion: pkg.version,
  overwrite: true,
  appBundleId: 'studio.aeris.assistant',
  appCategoryType: 'public.app-category.productivity',
  electronVersion: pkg.devDependencies.electron,
  ...(values['electron-dir'] ? { electronZipDir: path.resolve(values['electron-dir']) } : {}),
  prune: true,
  ignore: exclude,
  icon: path.join(root, 'desktop/app'),
  asar: { unpack: '**/*.node' },
  asarIntegrityDigest: platform !== 'darwin' || process.platform === 'darwin',
  extendInfo: {
    NSMicrophoneUsageDescription: 'Aeris 在你开始语音输入后使用麦克风，将语音转成指令。',
    NSScreenCaptureUsageDescription: 'Aeris 根据你的指令获取当前屏幕，以便解读内容和标出位置。',
    NSAppleEventsUsageDescription: 'Aeris 会根据你下达的操作指令控制桌面应用。',
  },
})
for (const destination of destinations) {
  if (platform === 'darwin') {
    const bundle = path.join(destination, 'Aeris.app')
    if (values.rcodesign)
      execFileSync(path.resolve(values.rcodesign), ['sign', '--timestamp-url', 'none', bundle], {
        stdio: 'inherit',
      })
    else execFileSync('codesign', ['--force', '--deep', '--sign', '-', bundle], { stdio: 'inherit' })
  }
  console.log(destination)
}
