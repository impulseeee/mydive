import { test, expect } from '@playwright/test'
import express from 'express'
import path from 'node:path'
import { fixture, serve } from './fixtures.mjs'

const button = (page, name) => page.getByRole('button', { name, exact: true })
const input = (page, label) => page.getByLabel(label, { exact: true })
let site, provider, root
test.beforeAll(async () => {
  const app = express()
  app.use('/mydive', express.static(path.resolve('dist-pages')))
  site = await serve(app)
  provider = await fixture()
  root = site.base + '/mydive/'
})
test.afterAll(async () => {
  await provider?.close()
  await site?.close()
})

const issues = new WeakMap()
test.beforeEach(async ({ page }) => {
  const errors = []
  issues.set(page, errors)
  page.on('pageerror', (err) => errors.push(err.message))
  page.on('request', (r) => {
    const url = new URL(r.url())
    if (url.origin === site.base && !url.pathname.startsWith('/mydive/') && url.pathname !== '/favicon.ico')
      errors.push('Wrong asset base ' + url.pathname)
    if (url.origin === site.base && url.pathname.includes('/api/'))
      errors.push('Unexpected backend request ' + r.url())
  })
  // The only model and MCP servers in these tests are loopback fixtures.
  for (const host of ['api.deepseek.com', 'tools.example']) {
    await page.route('https://' + host + '/**', async (route) => {
      const req = route.request()
      const path = new URL(req.url()).pathname
      const headers = {
        'access-control-allow-origin': site.base,
        'access-control-allow-methods': 'GET,POST,DELETE,OPTIONS',
        'access-control-allow-headers': '* ,Authorization',
      }
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
      const target =
        provider.base +
        (path === '/v1/tools/asr'
          ? '/v1/audio/transcriptions'
          : (host === 'api.deepseek.com' ? '/v1' : '') + path)
      const response = await route.fetch({ url: target })
      await route.fulfill({ response, headers: { ...response.headers(), ...headers } })
    })
  }
})
test.afterEach(async ({ page }) => expect(issues.get(page)).toEqual([]))
async function configure(page, { vision = true } = {}) {
  await page.goto(root + '#models')
  await button(page, '配置密钥').click()
  await expect(page.getByText(/密钥只保留在当前页面/)).toBeVisible()
  await input(page, 'API Key').fill('pages-only-test-value')
  if (!vision) await page.getByRole('switch', { name: '视觉输入' }).click()
  await button(page, '测试连接').click()
  await expect(page.getByText(/连接成功/)).toBeVisible()
  await button(page, '保存并使用').click()
  await button(page, '语音助手').click()
}
async function ask(page, q) {
  await input(page, '输入消息').fill(q)
  await button(page, '发送').click()
}
test('下载中心的四种完整安装包、网页、源码及校验文件均直达 GitHub Release', async ({ page }) => {
  await page.goto(root + 'download/')
  await expect(page.getByRole('heading', { name: '下载 Aeris' })).toBeVisible()
  const files = await page.locator('a.download-item').evaluateAll((els) => els.map((a) => a.href))
  const base = 'https://github.com/impulseeee/mydive/releases/download/v1.2.0/'
  const platforms = ['Windows-x64', 'Windows-arm64', 'macOS-arm64', 'macOS-x64']
  expect(files).toEqual([
    ...platforms.map((name) => base + 'Aeris-1.2.0-' + name + '.zip'),
    base + 'Aeris-1.2.0-Web.zip',
    base + 'Aeris-1.2.0-Source.zip',
    base + 'Aeris-SHA256.txt',
  ])
  await expect(page.locator('a.download-item[download]')).toHaveCount(7)
  await expect(page.getByText(/选择原包|生成安装包|获取新版/)).toHaveCount(0)
  await button(page, '语音助手').click()
  await expect(page).toHaveURL(root)
  await page.goBack()
  await expect(page.getByRole('heading', { name: '下载 Aeris' })).toBeVisible()
  await page.setViewportSize({ width: 360, height: 700 })
  await button(page, '返回助手').click()
  await expect(button(page, '开始说话')).toBeVisible()
})
test('旧升级链接也进入完整安装包下载页，无需选择旧 ZIP', async ({ page }) => {
  await page.goto(root + 'upgrade/?platform=macOS-arm64')
  await expect(page.getByRole('heading', { name: '下载 Aeris' })).toBeVisible()
  await expect(page.locator('a.download-item[download$=".zip"]')).toHaveCount(6)
  await expect(page.locator('a.download-item[href*="/upgrade/"]')).toHaveCount(0)
  await expect(page.locator('.sub-page input[type=file], #picker, #choose')).toHaveCount(0)
  await expect(page.getByText(/选择原包|生成安装包|获取新版/)).toHaveCount(0)
})
test('网页版对本机启动请求说明限制，提供真实的新标签入口，不调用对话接口', async ({ page }) => {
  await page.goto(root)
  const before = provider.received.length
  await ask(page, '打开浏览器。')
  await expect(page.locator('.markdown')).toContainText('网页版无法启动')
  const tab = page.waitForEvent('popup')
  await page.getByRole('link', { name: '打开新标签页' }).click()
  const opened = await tab
  expect(opened.url()).toBe('about:blank')
  await opened.close()
  expect(provider.received.length).toBe(before)
  await expect(button(page, '重新生成')).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Aeris 桌面版' })).toHaveAttribute(
    'href',
    'https://impulseeee.github.io/mydive/download/',
  )
})
test('独立网页无需密钥就能手动调用内置 MCP', async ({ page }) => {
  await page.goto(root + '#mcp')
  await page.getByText('计算器', { exact: true }).click({ timeout: 9000 })
  await input(page, 'expression').fill('2800*0.85-100')
  await button(page, '检查参数').click()
  await button(page, '确认运行').click()
  await expect(page.locator('.modal-body').getByText('2280', { exact: true })).toBeVisible()
})
test('网页直连模型并触发工具确认，刷新后凭据与默认对话清空', async ({ page }) => {
  await configure(page)
  await ask(page, '尝试调用')
  await button(page, '拒绝').click({ timeout: 8000 })
  await expect(page.getByText('已拒绝')).toBeVisible()
  await button(page, '重新生成').click()
  await button(page, '允许一次').click({ timeout: 8000 })
  await expect(page.locator('.markdown')).toHaveText('工具返回 450')
  const last = provider.received.at(-1)
  expect(last.body.model).toEqual('deepseek-flash')
  expect(last.headers.authorization).toBe('Bearer pages-only-test-value')
  expect(last.headers.cookie).toBeUndefined()
  expect(last.body.messages.at(-1).role).toBe('tool')
  const saved = await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))
  expect(saved).not.toContain('pages-only-test-value')
  expect(saved).not.toContain('尝试调用')
  await page.reload()
  await ask(page, '保留在本地')
  await expect(page.getByRole('dialog')).toHaveAccessibleName('编辑模型')
  await expect(input(page, 'API Key')).toHaveValue('')
})
test('子目录中的网页能够录制语音并把转写文字发送给模型', async ({ page }) => {
  await configure(page)
  const before = provider.counter.audio
  await button(page, '开始说话').click()
  await expect(button(page, '结束录音')).toBeVisible()
  await page.waitForTimeout(1650)
  await button(page, '结束录音').click()
  await expect(page.locator('.markdown')).toHaveText('收到。通过语音测试')
  expect(provider.counter.audio).toBe(before + 1)
  expect(JSON.stringify(provider.received.at(-1).body)).not.toContain('data:audio')
})
test('浏览器可以连接支持跨域的 Streamable HTTP 服务并审批调用', async ({ page }) => {
  await configure(page)
  await button(page, 'MCP 工具').click()
  await button(page, '添加服务').click()
  await button(page, '从 JSON 导入').click()
  await input(page, 'MCP JSON').fill(
    JSON.stringify({
      mcpServers: {
        试用服务: { url: 'https://tools.example/mcp', headers: { Authorization: 'Bearer fixture-token' } },
      },
    }),
  )
  await button(page, '解析配置').click()
  await button(page, '测试连接').click()
  await expect(page.getByText(/发现 3 个工具/)).toBeVisible()
  await button(page, '保存服务').click()
  await button(page, '语音助手').click()
  const before = provider.counter.actions
  await ask(page, 'remote')
  await button(page, '允许一次').waitFor({ timeout: 9000 })
  expect(provider.counter.actions).toBe(before)
  await button(page, '允许一次').click()
  await expect(page.locator('.markdown')).toHaveText('工具返回 81')
  expect(provider.counter.actions).toBe(before + 1)
  const saved = await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))
  expect(saved).not.toContain('fixture-token')
})
test('GitHub Pages 子目录加载 OCR 组件，纯文本模型只收到识别出的文字', async ({ page }) => {
  await configure(page, { vision: false })
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 900
    canvas.height = 215
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = 'white'
    ctx.fillRect(0, 0, 900, 215)
    ctx.font = '52px Arial'
    ctx.fillStyle = '#222'
    ctx.fillText('ORBIT TEST 572', 95, 108)
    return canvas.toDataURL().split(',')[1]
  })
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'doc.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
  await page.locator('.source-tag').waitFor()
  await ask(page, '请提取文字')
  await expect(page.locator('.markdown')).toContainText('ORBIT', { timeout: 18000 })
  expect(JSON.stringify(provider.received.at(-1).body)).not.toContain('data:image/')
})
