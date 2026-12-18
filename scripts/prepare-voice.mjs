import fs from 'node:fs'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { pipeline } from 'node:stream/promises'
import { EnvHttpProxyAgent } from 'undici'

const { values } = parseArgs({
  options: { platform: { type: 'string' }, arch: { type: 'string' }, archive: { type: 'string' } },
})
const platform = values.platform || process.platform
const arch = values.arch || process.arch
if (!['darwin', 'win32', 'linux'].includes(platform) || !['x64', 'arm64'].includes(arch))
  throw new Error('不支持的系统。')
const root = path.resolve(import.meta.dirname, '..', '.voice')
const folder = path.join(root, platform + '-' + arch, 'voice')
const name = 'sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2024-07-17'
const expected = '7d1efa2138a65b0b488df37f8b89e3d91a60676e416f515b952358d83dfd347e'
fs.mkdirSync(folder, { recursive: true })
const archive = values.archive ? path.resolve(values.archive) : path.join(root, name + '.tar.bz2')
async function verify(file, hash) {
  const d = createHash('sha256')
  for await (const chunk of fs.createReadStream(file)) d.update(chunk)
  if (d.digest('hex') !== hash) throw new Error('SHA-256 校验不通过，请检查 ' + file)
}
if (!fs.existsSync(archive)) {
  if (values.archive) throw new Error('本地语音模型压缩包不存在。')
  console.log('正在获取 SenseVoiceSmall 中文及多语种识别模型，约 155 MiB…')
  const response = await fetch(
    'https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/' + name + '.tar.bz2',
    { dispatcher: new EnvHttpProxyAgent() },
  )
  if (!response.ok) throw new Error('下载失败，HTTP ' + response.status)
  await pipeline(response.body, fs.createWriteStream(archive + '.part'))
  await verify(archive + '.part', expected)
  fs.renameSync(archive + '.part', archive)
}
await verify(archive, expected)
execFileSync('tar', [
  '-xjf',
  archive,
  '--strip-components=1',
  '-C',
  folder,
  name + '/model.int8.onnx',
  name + '/tokens.txt',
])
await verify(
  path.join(folder, 'model.int8.onnx'),
  'c71f0ce00bec95b07744e116345e33d8cbbe08cef896382cf907bf4b51a2cd51',
)
await verify(
  path.join(folder, 'tokens.txt'),
  'f449eb28dc567533d7fa59be34e2abca8784f771850c78a47fb731a31429a1dc',
)
fs.cpSync(path.join(import.meta.dirname, 'speech'), folder, { recursive: true })
const args = ['ci', '--ignore-scripts', '--os=' + platform, '--cpu=' + arch, '--include=optional']
if (process.env.npm_execpath)
  execFileSync(process.execPath, [process.env.npm_execpath, ...args], { cwd: folder, stdio: 'inherit' })
else execFileSync('npm', args, { cwd: folder, stdio: 'inherit', shell: process.platform === 'win32' })
const target = 'sherpa-onnx-' + (platform === 'win32' ? 'win' : platform) + '-' + arch
if (!fs.existsSync(path.join(folder, 'node_modules', target, 'sherpa-onnx.node')))
  throw new Error('缺少语音运行时 ' + target)
console.log('已准备本地语音识别', folder)
