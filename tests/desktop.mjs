// The opt-in control suite actually moves the mouse, types, and takes
// screenshots. Run it only inside a disposable Xvfb display.
import { _electron as electron } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import assert from 'node:assert/strict'
const root = path.resolve(import.meta.dirname, '..')
const isolated = process.env.AERIS_DISPOSABLE_XVFB === '1'
if (isolated) {
  assert.equal(process.platform, 'linux')
  assert.match(process.env.DISPLAY || '', /^:\d{2,}$/)
}
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'aeris-desktop-test-'))
const packaged = process.env.AERIS_PACKAGE_PATH
const bin = packaged || process.env.AERIS_ELECTRON
const env = {
  ...process.env,
  ...(isolated ? { HOME: work, XDG_CACHE_HOME: work + '/cache', XDG_CONFIG_HOME: work + '/config' } : {}),
}
console.log('Desktop test output:', work)
for (const suite of isolated && process.env.AERIS_ONLY_INSTANT === '1'
  ? ['instant']
  : isolated
    ? ['commands', 'instant', 'actions', 'bridge']
    : ['smoke']) {
  const app = await electron.launch({
    cwd: root,
    env,
    executablePath: bin,
    args: [
      ...(isolated ? ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'] : []),
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
      ...(suite === 'commands' && env.AERIS_TEST_OPEN_VOICE
        ? ['--use-file-for-fake-audio-capture=' + env.AERIS_TEST_OPEN_VOICE + '%noloop']
        : []),
      ...(suite === 'instant' && env.AERIS_TEST_FAST_VOICE
        ? ['--use-file-for-fake-audio-capture=' + env.AERIS_TEST_FAST_VOICE + '%noloop']
        : []),
      '--user-data-dir=' + path.join(work, suite),
      ...(packaged ? [] : [root]),
    ],
    timeout: 25000,
  })
  try {
    const win = await app.firstWindow({ timeout: 15000 })
    const failures = []
    win.on('pageerror', (e) => failures.push(e.message))
    win.setDefaultTimeout(12000)
    await win.locator('.model-current').waitFor()
    assert.equal(win.url(), 'aeris://app/')
    await win.screenshot({ path: path.join(work, suite + '.png') })
    if (isolated) await (await import('./isolated-' + suite + '.mjs')).run(app, win, work)
    assert.deepEqual(failures, [])
    console.log(suite, 'passed')
  } finally {
    await app.close()
  }
}
