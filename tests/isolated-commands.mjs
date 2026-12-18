import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fixture } from './fixtures.mjs'

// Disposable Linux test only. Simulate the registered browser and record the
// OS handoff without requiring installed browsers or changing user defaults.
export async function run(electron, win, work) {
  const file = join(work, 'test-browser.desktop')
  writeFileSync(file, '[Desktop Entry]\nType=Application\nName=Test Browser\n')
  await electron.evaluate(({ app, shell }, file) => {
    app.testOpens = []
    app.getApplicationInfoForProtocol = async (url) => {
      if (url !== 'https://example.com/') throw Error('Unexpected protocol lookup')
      return { path: file, name: 'Test Browser' }
    }
    shell.openPath = async (path) => {
      app.testOpens.push(path)
      return ''
    }
  }, file)
  const opens = () => electron.evaluate(({ app }) => app.testOpens)
  const button = (name) => win.getByRole('button', { name, exact: true })
  const input = win.getByLabel('输入消息', { exact: true })
  const send = async (text) => {
    await input.fill(text)
    await button('发送').click()
  }
  const requests = []
  win.on('request', (r) => {
    const url = new URL(r.url())
    if (url.pathname.startsWith('/api/')) requests.push(url.pathname)
  })
  const f = await fixture()
  try {
    if (await button('关闭自动朗读').isVisible()) await button('关闭自动朗读').click()
    if (process.env.AERIS_TEST_OPEN_VOICE) {
      await button('开始说话').click()
      await button('结束录音').waitFor()
      await win.waitForTimeout(2700)
      await button('结束录音').click()
    } else await send('打开浏览器。')
    await win.getByText('已打开默认浏览器。', { exact: true }).waitFor({ timeout: 24000 })
    assert.deepEqual(await opens(), [file])
    if (process.env.AERIS_TEST_OPEN_VOICE) {
      assert.equal(await win.locator('.user-turn .bubble').innerText(), '打开浏览器。')
      assert(requests.includes('/api/transcribe'))
      console.log('Audio command:', await win.locator('.user-turn .bubble').innerText())
      console.log('Local launch elapsed:', await win.locator('.local-time').first().innerText())
    }
    assert.equal(await win.locator('.approval,dialog[open]').count(), 0)
    assert.equal(await button('重新生成').count(), 0)
    await win.screenshot({ path: join(work, 'direct-launch.png') })
    await button('共享屏幕').click()
    await send('请打开浏览器')
    await win.locator('.bot-turn').nth(1).getByText('已打开默认浏览器。', { exact: true }).waitFor()
    assert.deepEqual(await opens(), [file, file])
    assert(!requests.includes('/api/chat') && !requests.includes('/api/screen'))
    await button('停止共享').click()
    await button('设置').click()
    const toggle = win.getByRole('switch', { name: '直接打开应用' })
    await toggle.click()
    await button('语音助手').click()
    await send('打开浏览器')
    await win.getByText(/已关闭直接打开应用/).waitFor()
    assert.deepEqual(await opens(), [file, file])
    await button('设置').click()
    await toggle.click()
    await button('语音助手').click()
    await win.evaluate(async (body) => {
      const r = await fetch('/api/models/save', {
        method: 'POST',
        headers: { 'X-Aeris-Client': '1', 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      if (!r.ok) throw Error('Fixture setup failed')
    }, f.model)
    await win.reload()
    await button('会话记录').click()
    await win.locator('.record').first().click()
    await send('怎么打开浏览器？')
    await win
      .locator('.markdown')
      .last()
      .getByText(/收到。怎么打开浏览器/)
      .waitFor()
    const rows = f.received.at(-1).body.messages.filter((m) => m.role !== 'system')
    assert.deepEqual(rows, [{ role: 'user', content: '怎么打开浏览器？' }])
    assert.deepEqual(await opens(), [file, file])
    await win
      .locator('input[type=file]')
      .setInputFiles({ name: 'example.txt', mimeType: 'text/plain', buffer: Buffer.from('打开浏览器。') })
    await win.locator('.source-tag').first().waitFor()
    await send('打开浏览器。')
    await win
      .locator('.markdown')
      .last()
      .getByText(/文件内容/)
      .waitFor()
    assert.deepEqual(await opens(), [file, file])
    console.log(
      'No credentials, approval, screenshot or model call for launch. Questions and attachments never launch.',
    )
  } catch (e) {
    console.log('Command test state:', (await win.locator('body').innerText()).slice(-620), requests)
    await win.screenshot({ path: join(work, 'direct-launch-error.png') })
    throw e
  } finally {
    await f.close()
  }
}
