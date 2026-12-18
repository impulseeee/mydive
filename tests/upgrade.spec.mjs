import { test, expect } from '@playwright/test'
import express from 'express'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { serve } from './fixtures.mjs'

const key = 'macOS-arm64'
const original = Buffer.from('PK TEST OLD PAYLOAD')
const previous = Buffer.from('PK TEST PRE PAYLOAD')
const patch = Buffer.from('NEW')
const result = Buffer.from('PK TEST NEW PAYLOAD')
const file = (name, bytes) => ({
  name,
  size: bytes.length,
  sha256: createHash('sha256').update(bytes).digest('hex'),
})
const record = {
  original: file(`Aeris-1.0.0-${key}.zip`, original),
  patch: file(key + '.bin', patch),
  result: file(`Aeris-1.2.0-${key}.zip`, result),
  blocks: [
    [0, 0, 8],
    [1, 0, 3],
    [0, 11, 8],
  ],
}
let runtime, url
test.beforeAll(async () => {
  const app = express()
  app.get('/mydive/upgrade/blocks.json', (_req, res) =>
    res.json({
      [key]: {
        ...record,
        alternate: {
          ...record,
          original: file(`Aeris-1.1.0-${key}.zip`, previous),
          patch: file(key + '-from-1.1.0.bin', patch),
        },
      },
      ...Object.fromEntries(
        ['Windows-x64', 'Windows-arm64', 'macOS-x64'].map((k) => [k, { original: { size: 1 } }]),
      ),
    }),
  )
  app.get('/mydive/upgrade/' + key + '.bin', (_req, res) =>
    res.type('application/octet-stream').send(patch),
  )
  app.get('/mydive/upgrade/' + key + '-from-1.1.0.bin', (_req, res) =>
    res.type('application/octet-stream').send(patch),
  )
  app.use('/mydive/upgrade', express.static(path.resolve('scripts/upgrade')))
  app.use('/mydive', express.static(path.resolve('public')))
  runtime = await serve(app)
  url = runtime.base + '/mydive/upgrade/?platform=Windows-arm64'
})
test.afterAll(async () => await runtime?.close())

async function choose(page, buffer) {
  await page
    .locator('#picker')
    .setInputFiles({ name: record.original.name, mimeType: 'application/zip', buffer })
}

test('升级页在本地重组文件，自动匹配架构，无需上传原包', async ({ page }) => {
  const requests = []
  page.on('request', (req) => {
    if (!req.url().startsWith('blob:')) requests.push([req.method(), req.url()])
  })
  await page.goto(url)
  await expect(page.locator('#platform')).toHaveValue('Windows-arm64')
  await expect(page.locator('#previous')).toHaveAttribute(
    'href',
    'https://github.com/impulseeee/mydive/releases/download/v1.0.0/Aeris-1.0.0-Windows-arm64.zip',
  )
  await page.setViewportSize({ width: 320, height: 780 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await choose(page, original)
  await expect(page.locator('#save')).toBeVisible()
  await expect(page.locator('#platform')).toHaveValue(key)
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#save').click()])
  expect(download.suggestedFilename()).toBe(record.result.name)
  expect(readFileSync(await download.path())).toEqual(result)
  expect(
    requests.every(([method, target]) => method === 'GET' && target.startsWith(runtime.base + '/')),
  ).toBe(true)
  await page.locator('#platform').selectOption('Windows-x64')
  await expect(page.locator('#save')).toBeHidden()
})
test('升级页按文件哈希匹配同大小的 1.1.0 原包和对应增量数据', async ({ page }) => {
  await page.goto(url)
  const patchRequest = page.waitForRequest('**/*-from-1.1.0.bin')
  await choose(page, previous)
  await patchRequest
  await expect(page.locator('#save')).toBeVisible()
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#save').click()])
  expect(readFileSync(await download.path())).toEqual(result)
})
test('升级页拒绝原包错误、补丁篡改与无效分块', async ({ page }) => {
  await page.goto(url)
  await choose(page, Buffer.from('PK TEST BAD PAYLOAD'))
  await expect(page.locator('#message')).toContainText('原包的 SHA-256 校验未通过')
  await page.route('**/*.bin', (r) => r.fulfill({ body: 'BAD' }))
  await choose(page, original)
  await expect(page.locator('#message')).toContainText('更新数据校验未通过')
  await page.unroute('**/*.bin')
  await page.route('**/blocks.json', (r) =>
    r.fulfill({ json: { [key]: { ...record, blocks: [[0, 0, original.length + 1]] } } }),
  )
  await choose(page, original)
  await expect(page.locator('#message')).toContainText('更新数据格式不正确')
  await expect(page.locator('#save')).toBeHidden()
})
