import { defineConfig, mergeConfig } from 'vite'
import path from 'node:path'
import fs from 'node:fs'
import base from './vite.config.mjs'

const root = import.meta.dirname
const moduleAt = (name) => path.resolve(root, 'src/pages', name)
const policy = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "connect-src 'self' https: blob:",
  "worker-src 'self' blob:",
  "media-src 'self' blob:",
  "font-src 'self' data:",
  "object-src 'none'",
  "frame-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ')

export default defineConfig(
  mergeConfig(base, {
    base: './',
    build: { outDir: 'dist-pages', emptyOutDir: true },
    plugins: [
      {
        name: 'static-browser-runtime',
        enforce: 'pre',
        resolveId(id, importer) {
          if (id === './network.mjs' && importer?.replaceAll('\\', '/').includes('/server/'))
            return moduleAt('network.mjs')
          if (id === '@modelcontextprotocol/sdk/client/stdio.js') return moduleAt('transport.mjs')
          if (id.endsWith('/validation/ajv-provider.js') && importer?.includes('@modelcontextprotocol'))
            return moduleAt('validator.mjs')
        },
        transformIndexHtml: {
          order: 'post',
          handler() {
            return [
              {
                tag: 'meta',
                attrs: { name: 'referrer', content: 'no-referrer' },
                injectTo: 'head-prepend',
              },
              {
                tag: 'meta',
                attrs: { 'http-equiv': 'Content-Security-Policy', content: policy },
                injectTo: 'head-prepend',
              },
              {
                tag: 'meta',
                attrs: {
                  name: 'description',
                  content:
                    'Aeris 语音与屏幕助手。连接 DeepSeek 等外部模型，使用 MCP 工具，下载 Windows 和 macOS 桌面版。',
                },
                injectTo: 'head',
              },
            ]
          },
        },
        generateBundle() {
          this.emitFile({ type: 'asset', fileName: '.nojekyll', source: '' })
          // Existing bookmarks to the upgrade page also lead to the full installers.
          for (const folder of ['download', 'upgrade']) {
            this.emitFile({
              type: 'asset',
              fileName: folder + '/index.html',
              source:
                '<!doctype html><html lang="zh-CN"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="icon" href="../aeris.svg"><meta http-equiv="refresh" content="0;url=../#download"><title>下载 Aeris</title></head><body><a href="../#download">打开下载页</a></body></html>',
            })
          }
          this.emitFile({
            type: 'asset',
            fileName: 'WEB-README.txt',
            source: fs.readFileSync(path.join(root, 'docs/WEB-README.txt')),
          })
          this.emitFile({
            type: 'asset',
            fileName: 'THIRD_PARTY_NOTICES.txt',
            source: fs.readFileSync(path.join(root, 'THIRD_PARTY_NOTICES.txt')),
          })
        },
      },
    ],
  }),
)
