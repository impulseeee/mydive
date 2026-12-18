import { test, expect } from '@playwright/test'
import { fixture } from './fixtures.mjs'
let f
const button = (page, name) => page.getByRole('button', { name, exact: true })
const field = (page, name) => page.getByLabel(name, { exact: true })
async function api(page, path, data) {
  return page.evaluate(
    async ([path, data]) => {
      const res = await fetch('/api/' + path, {
        method: data ? 'POST' : 'GET',
        body: data ? JSON.stringify(data) : undefined,
        headers: { 'Content-Type': 'application/json', 'X-Aeris-Client': '1' },
      })
      const parsed = await res.json()
      if (!res.ok) throw new Error(parsed.error)
      return parsed
    },
    [path, data],
  )
}
async function connect(page, options = {}) {
  await api(page, 'models/save', { ...f.model, ...options })
  await page.reload()
  await expect(page.locator('.model-current')).toContainText(options.name || f.model.name)
}
const ask = async (page, text) => {
  await field(page, '输入消息').fill(text)
  await button(page, '发送').click()
}
test.beforeAll(async () => {
  f = await fixture()
})
test.afterAll(async () => f.close())
test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('h1')).toContainText('我能帮你做什么')
})
test('DeepSeek 未配置时保留草稿，添加自定义兼容模型并测试', async ({ page }) => {
  await ask(page, '请保留我的草稿')
  await expect(page.getByRole('dialog')).toHaveAccessibleName('编辑模型')
  await expect(field(page, '模型 ID')).toHaveValue('deepseek-flash')
  await button(page, '选择模型 ID').click()
  await button(page, 'deepseek-v4-pro').click()
  await expect(page.getByRole('switch', { name: '视觉输入' })).toBeDisabled()
  await button(page, '取消').click()
  await expect(field(page, '输入消息')).toHaveValue('请保留我的草稿')
  await button(page, '模型管理').click()
  await button(page, '添加模型').click()
  await field(page, '服务商').selectOption('custom')
  await field(page, '显示名称').fill('本地模型')
  await field(page, 'API 地址').fill(f.model.base)
  await field(page, 'API Key').fill('demo-not-a-secret')
  await button(page, '获取列表').click()
  await button(page, 'fake-model').click()
  await button(page, '测试连接').click()
  await expect(page.getByText(/连接成功/)).toBeVisible()
  await button(page, '保存并使用').click()
  await expect(page.locator('.model-row.chosen h3')).toContainText('本地模型')
  await button(page, '语音助手').click()
  await button(page, '发送').click()
  await expect(page.locator('.markdown')).toHaveText('收到。请保留我的草稿')
  await page.reload()
  await expect(page.locator('.model-current')).toContainText('本地模型')
  expect(JSON.stringify(await api(page, 'state'))).not.toContain('demo-not-a-secret')
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('demo-not-a-secret')
  await button(page, '模型管理').click()
  await button(page, '编辑 本地模型').click()
  await expect(field(page, 'API Key')).toHaveValue('')
  await button(page, '取消').click()
  await button(page, '删除 本地模型').click()
  await button(page, '删除').click()
  await expect(page.getByText('本地模型', { exact: true })).not.toBeVisible()
})
test('MCP 表单导入、连接、浏览工具、检查参数、确认运行、停用和移除', async ({ page }) => {
  await button(page, 'MCP 工具').click()
  await button(page, '添加服务').click()
  await button(page, '从 JSON 导入').click()
  const config = {
    mcpServers: { 远程计算: { url: f.base + '/mcp', headers: { Authorization: 'Bearer fixture-token' } } },
  }
  await field(page, 'MCP JSON').fill(JSON.stringify(config))
  await button(page, '解析配置').click()
  await button(page, '测试连接').click()
  await expect(page.getByText(/发现 3 个工具/)).toBeVisible()
  await button(page, '保存服务').click()
  const card = page.locator('article').filter({ hasText: '远程计算' })
  await card.getByText('查看工具').click()
  await card.getByText('计算器', { exact: true }).click()
  await field(page, 'expression').fill('3*(5+11)')
  const initial = f.counter.actions
  await button(page, '检查参数').click()
  expect(f.counter.actions).toBe(initial)
  await button(page, '确认运行').click()
  await expect(page.locator('.modal-body').getByText('48', { exact: true })).toBeVisible()
  expect(f.counter.actions).toBe(initial + 1)
  await page.getByRole('dialog').locator('footer').getByText('关闭').click()
  await page.getByRole('switch', { name: '启用 远程计算' }).click()
  await expect(card.getByRole('switch')).not.toBeChecked()
  await button(page, '移除 远程计算').click()
  await button(page, '删除').click()
  await expect(card).toHaveCount(0)
})
test('工具需批准，拒绝、停止和重试不混淆', async ({ page }) => {
  await connect(page)
  await ask(page, '尝试调用')
  await button(page, '拒绝').click()
  await expect(page.getByText('已拒绝')).toBeVisible()
  await expect(page.getByText('已停止本次任务，没有执行这项操作。')).toBeVisible()
  await button(page, '重新生成').click()
  await button(page, '允许一次').click()
  await expect(page.locator('.markdown')).toHaveText('工具返回 450')
  await ask(page, '等待授权')
  await button(page, '允许一次').waitFor()
  await button(page, '停止').click()
  await expect(button(page, '允许一次')).not.toBeVisible()
  await expect(page.getByText('本次回复已停止')).toBeVisible()
  await button(page, '新建会话').click()
  await ask(page, 'hold')
  await expect(page.getByText('等待停止…')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByText('本次回复已停止')).toBeVisible()
})
test('纯文本附件、历史搜索、重命名、继续会话和隐私设置', async ({ page }) => {
  await connect(page)
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'note.md', mimeType: 'text/markdown', buffer: Buffer.from('代号为 KITE') })
  await expect(page.getByText('note.md')).toBeVisible()
  await ask(page, '阅读文件')
  await expect(page.locator('.markdown')).toContainText('KITE')
  await button(page, '会话记录').click()
  await page.getByPlaceholder('搜索标题或会话内容').fill('不存在')
  await expect(page.getByText('没有匹配的会话')).toBeVisible()
  await page.getByPlaceholder('搜索标题或会话内容').fill('')
  await button(page, '重命名').click()
  await field(page, '会话标题').fill('本周日报')
  await button(page, '保存').click()
  await page.getByText('本周日报').click()
  await ask(page, '下一步')
  await expect(page.locator('.markdown').last()).toHaveText('收到。下一步')
  await button(page, '设置').click()
  await page.getByRole('switch', { name: '保存会话记录' }).click()
  await button(page, '确认清除').click()
  expect(await page.evaluate(() => localStorage.getItem('aeris.history'))).toBe('[]')
  await button(page, '会话记录').click()
  await expect(page.getByText('还没有会话')).toBeVisible()
})
async function attachImage(page) {
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 780
    canvas.height = 180
    const c = canvas.getContext('2d')
    c.fillStyle = '#fff'
    c.fillRect(0, 0, 780, 180)
    c.fillStyle = '#222'
    c.font = '54px Arial'
    c.fillText('ORBIT TEST 572', 90, 105)
    return canvas.toDataURL().split(',')[1]
  })
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'screen.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
  await page.locator('.source-tag').waitFor()
}
test('截图可标注，录音和图像数据不写入本地会话历史', async ({ page }) => {
  await connect(page)
  await attachImage(page)
  await ask(page, 'mark')
  await expect(page.getByText('右侧菜单', { exact: true })).toBeVisible()
  await button(page, '重新生成').waitFor()
  const history = await page.evaluate(() => localStorage.getItem('aeris.history'))
  expect(history).not.toContain('base64')
  const first = f.received.at(-2).body.messages.at(-1)
  expect(first.content[1].image_url.url).toContain('data:image/jpeg;base64')
  await page.locator('.frame-button.large').click()
  await expect(page.getByRole('dialog').locator('.point')).toBeVisible()
})
test('纯文本模型在浏览器运行离线 OCR', async ({ page }) => {
  await connect(page, { vision: false })
  await attachImage(page)
  await ask(page, '请提取文字')
  await expect(page.locator('.markdown')).toContainText('ORBIT', { timeout: 16000 })
  const payload = f.received.at(-1).body
  expect(JSON.stringify(payload)).not.toContain('data:image/')
  expect(payload.messages.at(-1).content).toContain('572')
})
test('识别资源加载时可立即停止，取消的画面不会发往模型', async ({ page }) => {
  await connect(page, { vision: false })
  const count = f.received.length
  let resume
  const blocked = new Promise((resolve) => {
    resume = resolve
  })
  await page.route('**/ocr/worker.min.js', async (route) => {
    await blocked
    await route.continue()
  })
  const waiting = page.waitForRequest('**/ocr/worker.min.js')
  await attachImage(page)
  await ask(page, '这张图不要发出去')
  await waiting
  try {
    await page.keyboard.press('Escape')
    await expect(page.getByText('本次回复已停止')).toBeVisible({ timeout: 2200 })
    expect(f.received.length).toBe(count)
  } finally {
    resume()
  }
  await ask(page, '继续文字聊天')
  await expect(page.locator('.markdown').last()).toContainText('继续文字聊天')
  expect(JSON.stringify(f.received.at(-1).body)).not.toContain('data:image')
  expect(JSON.stringify(f.received.at(-1).body)).not.toContain('这张图不要发出去')
})
test('使用录音和兼容转写接口，手动校对再发送', async ({ page }) => {
  await connect(page)
  await api(page, 'voice', { kind: 'custom', base: f.base + '/v1', model: 'whisper-1', language: 'auto' })
  await page.reload()
  await button(page, '设置').click()
  await page.getByRole('switch', { name: '说完自动发送' }).click()
  await button(page, '语音助手').click()
  await button(page, '开始说话').click()
  await expect(button(page, '结束录音')).toBeVisible()
  await page.waitForTimeout(1550)
  await button(page, '结束录音').click()
  await expect(field(page, '输入消息')).toHaveValue('通过语音测试')
  await button(page, '发送').click()
  await expect(page.locator('.markdown')).toHaveText('收到。通过语音测试')
})
test('在小屏幕上可管理快捷指令、切换模型与返回会话', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 720 })
  await connect(page)
  await button(page, '打开菜单').click()
  await button(page, '新建快捷指令').click()
  await field(page, '指令名称').fill('整理提纲')
  await field(page, '指令内容').fill('帮我写提纲')
  await button(page, '保存').click()
  await button(page, '整理提纲').click()
  await expect(field(page, '输入消息')).toHaveValue('帮我写提纲')
  await button(page, '发送').click()
  await expect(page.locator('.markdown')).toHaveText('收到。帮我写提纲')
  await page.locator('.model-current').click()
  await page.getByText('DeepSeek Flash', { exact: true }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await button(page, '取消').click()
  await button(page, '新建会话').click()
  await expect(page.locator('.stage')).toBeVisible()
})
test('窄屏各个子页面始终能打开菜单或返回助手', async ({ page }) => {
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [715, 430],
    [760, 460],
  ]) {
    await page.setViewportSize({ width, height })
    for (const name of ['下载桌面版', '模型管理', 'MCP 工具', '设置', '会话记录']) {
      await button(page, '打开菜单').click()
      await button(page, name).click()
      await expect(button(page, '返回助手')).toBeInViewport()
      await expect(button(page, '打开菜单')).toBeInViewport()
    }
    await button(page, '返回助手').click()
    await expect(button(page, '开始说话')).toBeVisible()
  }
})
test('多种屏幕宽高均可见麦克风和输入框，侧栏可收起', async ({ page }) => {
  await button(page, '收起侧栏').click()
  await expect(button(page, '展开侧栏')).toBeVisible()
  await button(page, '展开侧栏').click()
  for (const [width, height] of [
    [320, 568],
    [360, 640],
    [390, 844],
    [412, 892],
    [740, 360],
    [768, 1024],
    [800, 620],
    [1024, 768],
    [1280, 720],
    [1440, 900],
    [1920, 1080],
  ]) {
    await page.setViewportSize({ width, height })
    const mic = await button(page, '开始说话').boundingBox()
    const input = await field(page, '输入消息').boundingBox()
    expect(mic.y, 'mic at ' + width).toBeGreaterThan(40)
    expect(mic.y + mic.height, 'button overlap at ' + width).toBeLessThan(input.y)
    expect(input.y + input.height, 'input at ' + width).toBeLessThan(height)
    expect(input.width, 'input width at ' + width).toBeGreaterThan(115)
  }
})

test('浏览器共享只在发送时抓取一帧，停止后不再发送图片', async ({ page }) => {
  await connect(page)
  const start = f.received.length
  await button(page, '共享屏幕').click()
  await expect(page.getByText('发送时附带屏幕快照', { exact: true })).toBeVisible()
  expect(f.received.length).toBe(start)
  await ask(page, '看画面')
  await expect(page.locator('.markdown')).toHaveText('收到。看画面')
  const message = f.received.at(-1).body.messages.at(-1)
  expect(message.content[1].image_url.url).toMatch(/^data:image\/jpeg/)
  await page.getByText('发送时附带屏幕快照', { exact: true }).click()
  await ask(page, '再说一次')
  await expect(page.locator('.markdown').last()).toHaveText('收到。再说一次')
  expect(JSON.stringify(f.received.at(-1).body.messages)).not.toContain('data:image')
})
test('打开共享选择器后切换会话，迟到的授权不会共享到新会话', async ({ page }) => {
  await connect(page)
  await page.evaluate(() => {
    const getDisplay = navigator.mediaDevices.getDisplayMedia.bind(navigator.mediaDevices)
    navigator.mediaDevices.getDisplayMedia = async (options) => {
      await new Promise((resolve) => (window.approveScreen = resolve))
      const stream = await getDisplay(options)
      window.lateTrack = stream.getVideoTracks()[0]
      return stream
    }
  })
  await button(page, '共享屏幕').click()
  await button(page, '新建会话').click()
  await page.evaluate(() => window.approveScreen())
  await page.waitForFunction(() => window.lateTrack?.readyState === 'ended')
  await expect(page.getByText('发送时附带屏幕快照', { exact: true })).toHaveCount(0)
  await ask(page, '新对话')
  await expect(page.locator('.markdown')).toHaveText('收到。新对话')
  expect(JSON.stringify(f.received.at(-1).body)).not.toContain('data:image')
})
test('未开启视觉输入时不能发送原图，按住空格开始并在松开时停止', async ({ page }) => {
  await connect(page, { vision: false })
  await api(page, 'voice', { kind: 'custom', base: f.base + '/v1', model: 'whisper-1', language: 'auto' })
  await page.reload()
  await expect(button(page, '开始说话')).toBeVisible()
  await page.keyboard.down('Space')
  await expect(button(page, '结束录音')).toBeVisible()
  await page.waitForTimeout(1650)
  await page.keyboard.up('Space')
  await expect(page.locator('.markdown')).toHaveText('收到。通过语音测试')
  expect(JSON.stringify(f.received.at(-1).body)).not.toContain('data:audio')
})
