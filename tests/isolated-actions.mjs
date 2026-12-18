import { fixture } from './fixtures.mjs'
import assert from 'node:assert/strict'
export async function run(app, win, work) {
  win.setDefaultTimeout(8500)
  const f = await fixture()
  const post = (endpoint, body) =>
    win.evaluate(
      async ([endpoint, body]) => {
        const r = await fetch('/api/' + endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-aeris-client': '1' },
          body: JSON.stringify(body),
        })
        if (!r.ok) throw new Error((await r.json()).error)
        return r.json()
      },
      [endpoint, body],
    )
  const btn = (name) => win.getByRole('button', { name, exact: true })
  const say = async (q) => {
    await win.getByLabel('输入消息').fill(q)
    await btn('发送').click()
    await btn('允许一次').waitFor()
  }
  const execute = async (params) => {
    await say('action ' + JSON.stringify(params))
    console.log('approval visible', params.action)
    await win.screenshot({ path: work + '/approve-' + params.action + '.png' })
    await btn('允许一次').click()
    await win.locator('.bot-turn').last().getByText('已收到更新后的屏幕').waitFor()
  }
  try {
    const cfg = await post('models/save', f.model)
    assert.equal(cfg.desktop, true)
    assert.equal(cfg.capabilities.hotkey, true)
    console.log('Desktop flags', cfg.capabilities)
    await win.reload()
    await btn('进入悬浮模式').click()
    await btn('恢复窗口').waitFor()
    await win.waitForTimeout(300)
    await win.screenshot({ path: work + '/compact.png' })
    await btn('恢复窗口').click()
    await btn('进入悬浮模式').waitFor()
    await btn('共享屏幕').click()
    await win.getByLabel('输入消息').fill('mark')
    await btn('发送').click()
    const overlay = await app.waitForEvent('window', { timeout: 10000 })
    await overlay.waitForLoadState()
    assert.match(await overlay.locator('body').innerText(), /右侧菜单/)
    await win.getByText('右侧菜单', { exact: true }).waitFor()
    console.log('GUIDE OVERLAY OK')
    await btn('新建会话').click()
    const rect = await app.evaluate(async ({ BrowserWindow }) => {
      const target = new BrowserWindow({
        width: 760,
        height: 650,
        x: 80,
        y: 60,
        frame: false,
        backgroundColor: '#e9eff0',
        webPreferences: { sandbox: true, contextIsolation: true },
      })
      await target.loadURL(
        'data:text/html;charset=UTF-8,' +
          encodeURIComponent(
            '<style>body {margin:0;display:grid;place-items:center;background:#cee}body,button,input {font: 26px sans-serif}button{height:130px;width:370px} input {height:55px;border:1px solid;width:370px;padding:8px}</style><button onclick="this.textContent=12345">Test button</button><input placeholder="Test input" />',
          ),
      )
      target.show()
      return { id: target.id, box: target.getContentBounds() }
    })
    await win.bringToFront()
    await win.waitForTimeout(400)
    console.log(rect)
    const position = (element) =>
      app.evaluate(
        async ({ BrowserWindow, screen }, [id, element]) => {
          const target = BrowserWindow.fromId(id)
          const bounds = target.getContentBounds(),
            { width, height } = screen.getPrimaryDisplay().bounds
          const [x, y] = await target.webContents.executeJavaScript(
            'const r' +
              element +
              "=document.querySelector('" +
              element +
              "').getBoundingClientRect();[r" +
              element +
              '.x+r' +
              element +
              '.width/2,r' +
              element +
              '.y+r' +
              element +
              '.height/2]',
          )
          return {
            x: Math.round(((bounds.x + x) * 1000) / width),
            y: Math.round(((bounds.y + y) * 1000) / height),
          }
        },
        [rect.id, element],
      )
    const get = (expr) =>
      app.evaluate(
        ({ BrowserWindow }, [id, expr]) => BrowserWindow.fromId(id).webContents.executeJavaScript(expr),
        [rect.id, expr],
      )
    const b = await position('button'),
      i = await position('input')
    console.log({ b, i })
    await win.locator('.mode-btn').click()
    await win.getByText('确认后操作', { exact: true }).click()
    await btn('共享屏幕').click()
    await execute({ action: 'click', reason: '点击测试按钮', ...b })
    assert.equal(await get("document.querySelector('button').textContent"), '12345')
    console.log('CLICK SUCCESS')
    await execute({ action: 'click', reason: '激活输入框', ...i })
    await execute({ action: 'type', text: 'abc123', reason: '写入示例文本' })
    assert.equal(await get("document.querySelector('input').value"), 'abc123')
    console.log('TYPE SUCCESS')
    await say('action ' + JSON.stringify({ action: 'click', reason: '界面变化时应被拒绝', ...b }))
    await get(
      "document.body.style.background='black';document.querySelector('button').textContent='do not click'",
    )
    await btn('允许一次').click()
    await win
      .locator('.bot-turn')
      .last()
      .getByText(/画面已经变化/)
      .first()
      .waitFor()
    assert.equal(await get("document.querySelector('button').textContent"), 'do not click')
    console.log('STALE FRAME REJECTED')
    await say('action ' + JSON.stringify({ action: 'click', reason: '应被紧急停止', ...b }))
    await win.keyboard.press('Escape')
    await win.getByText('本次回复已停止', { exact: true }).last().waitFor()
    assert.equal(await get("document.querySelector('button').textContent"), 'do not click')
    console.log('STOPPED')
    await app.evaluate(({ BrowserWindow }, id) => BrowserWindow.fromId(id).destroy(), rect.id)
    await win.screenshot({ path: work + '/after-actions.png' })
  } catch (e) {
    console.log('UI after failure', (await win.locator('body').innerText()).slice(-1100))
    await win.screenshot({ path: work + '/native-failure.png' })
    throw e
  } finally {
    await f.close()
  }
}
