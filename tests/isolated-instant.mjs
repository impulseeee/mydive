// This suite is only entered by desktop.mjs in a disposable virtual display.
import assert from 'node:assert/strict'
import { fixture } from './fixtures.mjs'

export async function run(app, win, work) {
  const button = (name) => win.getByRole('button', { name, exact: true })
  const f = await fixture()
  const requests = []
  const times = {}
  win.on('request', (r) => {
    const path = new URL(r.url()).pathname
    if (path.startsWith('/api/')) {
      requests.push(path)
      times[path] = performance.now()
    }
  })
  win.on('response', (r) => {
    const path = new URL(r.url()).pathname
    if (path === '/api/transcribe') times.asr = performance.now() - times[path]
    if (path === '/api/transcribe')
      r.json()
        .then((v) => console.log('Transcript', v.text))
        .catch(() => {})
  })
  const input = win.getByLabel('输入消息', { exact: true })
  const send = async (text) => {
    await win.bringToFront()
    await input.fill(text)
    await button('发送').click()
  }
  const local = async (text) => {
    const index = await win.locator('.local-time').count()
    await send(text)
    const duration = win.locator('.local-time').nth(index)
    await duration.waitFor({ timeout: 15000 })
    assert.equal(await button('允许一次').count(), 0)
    return duration.innerText()
  }
  let target
  try {
    if (await button('关闭自动朗读').isVisible()) await button('关闭自动朗读').click()
    assert.match(await win.locator('.mode-btn').innerText(), /快速执行/)
    await app.evaluate(({ app, shell }) => {
      app.urls = []
      shell.openExternal = async (url) => {
        app.urls.push(url)
      }
    })
    await local('打开浏览器搜索今日天气。')
    await local('访问 GitHub')
    await local('计算 32 × 7')
    assert.deepEqual(await app.evaluate(({ app }) => app.urls), [
      'https://www.baidu.com/s?wd=' + encodeURIComponent('今日天气'),
      'https://github.com/',
    ])
    await win.getByText('224', { exact: true }).waitFor()
    target = await app.evaluate(async ({ BrowserWindow, screen }) => {
      const { width, height } = screen.getPrimaryDisplay().size
      const test = new BrowserWindow({
        x: 0,
        y: 0,
        width,
        height,
        frame: false,
        webPreferences: { sandbox: true, contextIsolation: true },
      })
      await test.loadURL(
        'data:text/html;charset=UTF-8,' +
          encodeURIComponent(`<style>body{margin:0;height:6000px;background:#fff}button,input{width:420px;height:120px;font:38px sans-serif;background:white;position:fixed;left:200px;border:1px solid #222}button{top:100px}input{top:320px}</style>
        <button onclick="window.hits++">Test button</button><input>
        <script>window.hits=0;window.enters=0;document.querySelector('input').onkeydown=e=>{if(e.key==='Enter') window.enters++}</script>`),
      )
      test.show()
      test.focus()
      return { id: test.id, box: test.getContentBounds(), width, height }
    })
    const get = (script) =>
      app.evaluate(
        ({ BrowserWindow }, [id, script]) =>
          BrowserWindow.fromId(id).webContents.executeJavaScript(script),
        [target.id, script],
      )
    await win.bringToFront()
    await win.waitForTimeout(300)
    if (process.env.AERIS_TEST_FAST_VOICE) {
      await button('连续对话').first().click()
      await win.getByText('已向下滚动。', { exact: true }).waitFor({ timeout: 12000 })
      await win.keyboard.press('Escape')
      await win.waitForTimeout(300)
      console.log(
        'Spoken scroll',
        await win.locator('.user-turn .bubble').last().innerText(),
        'ASR',
        Math.round(times.asr),
        'ms, local dispatch',
        await win.locator('.local-time').last().innerText(),
      )
      assert.equal(requests.filter((p) => p === '/api/transcribe').length, 1)
    } else await local('向下滚动')
    await win.waitForTimeout(180)
    assert((await get('scrollY')) > 0, 'target should scroll')
    const { x, y } = target.box
    console.log('Click dispatch', await local(`点击坐标 ${x + 400}，${y + 380}`))
    assert.equal(await get('document.activeElement.tagName'), 'INPUT')
    console.log('Type dispatch', await local('输入「Aeris123」'))
    assert.equal(await get('document.querySelector("input").value'), 'Aeris123')
    await local('全选')
    assert.equal(await get('getSelection().toString()'), 'Aeris123')
    await local('输入 hello')
    assert.equal(await get('document.querySelector("input").value'), 'hello')
    const samples = []
    for (let i = 0; i < 10; i++) samples.push(await local('按回车'))
    assert.equal(await get('window.enters'), 10)
    console.log('10 Enter commands', samples.join(', '))
    assert.equal(requests.includes('/api/screen'), false)
    assert.equal(requests.includes('/api/chat'), false)
    assert.equal(await button('重新生成').count(), 0)
    console.log('Named click', await local('点击「Test button」'))
    assert.equal(await get('window.hits'), 1)
    assert.equal(requests.filter((p) => p === '/api/screen').length, 1)
    assert.equal(requests.includes('/api/chat'), false)
    await win.screenshot({ path: work + '/local-direct.png' })
    await win.evaluate(async (model) => {
      const r = await fetch('/api/models/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-aeris-client': '1' },
        body: JSON.stringify(model),
      })
      if (!r.ok) throw Error('Fixture setup failed')
    }, f.model)
    await win.reload()
    await win.locator('.mode-btn').waitFor()
    await send('调用计算器')
    await win.getByText('工具返回 450', { exact: true }).waitFor()
    assert.equal(await button('允许一次').count(), 0)
    const before = f.received.length
    await button('共享屏幕').click()
    await send(
      'action ' +
        JSON.stringify({
          action: 'click',
          x: Math.round(((x + 400) * 1000) / target.width),
          y: Math.round(((y + 160) * 1000) / target.height),
          reason: '自动点击测试按钮',
        }),
    )
    await win.getByText('已点击。', { exact: true }).last().waitFor()
    await win.waitForTimeout(200)
    assert.equal(await get('window.hits'), 2)
    assert.equal(f.received.length - before, 1)
    assert.equal(await button('允许一次').count(), 0)
    assert.equal(await win.locator('.approval.done').count(), 2)
    assert.equal(await win.locator('.decision-time').count(), 2)
    await win.screenshot({ path: work + '/automatic-tools.png' })
    console.log('No approval for explicit MCP or visual command, one model request for the click')
  } catch (e) {
    console.log(
      'Instant failure:',
      (await win.locator('body').innerText()).slice(-530),
      requests.slice(-8),
    )
    await win.screenshot({ path: work + '/instant-failure.png' })
    throw e
  } finally {
    if (target)
      await app.evaluate(({ BrowserWindow }, id) => BrowserWindow.fromId(id)?.destroy(), target.id)
    await f.close()
  }
}
