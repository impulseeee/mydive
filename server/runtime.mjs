// Optional local preview model. No weights or credentials are required for
// normal desktop or remote-provider use.
import path from 'node:path'
import { spawn } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'
import { createServer } from 'node:net'
import { makeRecognizer } from './speech.mjs'

async function freePort() {
  const socket = createServer()
  await new Promise((resolve, reject) => socket.once('error', reject).listen(0, '127.0.0.1', resolve))
  const port = socket.address().port
  await new Promise((resolve) => socket.close(resolve))
  return port
}
export async function startRuntime(folder) {
  if (!folder) return { stop: () => {} }
  const dir = path.resolve(folder)
  const port = await freePort()
  const endpoint = 'http://127.0.0.1:' + port
  const child = spawn(
    path.join(dir, 'llama', 'llama-server'),
    [
      '--offline',
      '-m',
      path.join(dir, 'qwen.gguf'),
      '-a',
      'qwen3-4b',
      '--no-webui',
      '--no-mmproj',
      '--host',
      '127.0.0.1',
      '--port',
      String(port),
      '-t',
      '4',
      '-np',
      '1',
      '-c',
      '8192',
      '--jinja',
      '--log-disable',
    ],
    { cwd: dir, stdio: 'ignore' },
  )
  const stop = () => {
    if (child.exitCode === null && !child.killed) child.kill()
  }
  process.once('exit', stop)
  let failed = false
  child.once('error', () => {
    failed = true
  })
  for (let i = 0; i < 100 && !failed && child.exitCode === null; i++) {
    const ready = await fetch(endpoint + '/health', { signal: AbortSignal.timeout(750) })
      .then((r) => r.ok)
      .catch(() => false)
    if (ready) {
      return {
        stop,
        recognize: makeRecognizer(path.join(dir, 'common')) || makeRecognizer(path.join(dir, 'asr')),
        trial: {
          name: 'Qwen3 4B',
          model: 'qwen3-4b',
          kind: 'qwen',
          vision: false,
          tools: true,
          thinking: false,
          base: endpoint + '/v1',
        },
      }
    }
    await delay(250)
  }
  stop()
  console.warn('内置模型没有启动，请使用外部模型。')
  return { stop }
}
