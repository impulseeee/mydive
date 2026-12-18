import path from 'node:path'
import { parseArgs } from 'node:util'
import { createServer } from 'node:http'
import { createApp } from './app.mjs'
import { makeRecognizer } from './speech.mjs'
import { startRuntime } from './runtime.mjs'

const { values } = parseArgs({
  options: {
    dev: { type: 'boolean' },
    host: { type: 'string' },
    port: { type: 'string' },
    downloads: { type: 'string' },
    runtime: { type: 'string' },
    data: { type: 'string' },
  },
})
const host = values.host || '127.0.0.1'
const port = Number(values.port || process.env.PORT || 3000)
const local = ['127.0.0.1', 'localhost', '::1'].includes(host)
const runtime = await startRuntime(values.runtime)
const { app, close } = createApp({
  local,
  folder: path.resolve(values.data || '.aeris'),
  dev: values.dev,
  downloadsDir: values.downloads && path.resolve(values.downloads),
  trial: runtime.trial,
  recognize:
    runtime.recognize ||
    (local
      ? makeRecognizer(path.resolve('.voice', process.platform + '-' + process.arch, 'voice'))
      : undefined),
  previewHost: process.env.CODEX_PREVIEW_HOST,
})
const server = createServer(app)
let vite
if (values.dev) {
  const { createServer: createVite } = await import('vite')
  vite = await createVite({
    server: {
      middlewareMode: true,
      hmr: { server },
      allowedHosts: process.env.CODEX_PREVIEW_HOST ? [process.env.CODEX_PREVIEW_HOST] : [],
    },
    appType: 'spa',
  })
  app.use(vite.middlewares)
}
const shutdown = () => {
  close()
  runtime.stop()
  vite?.close()
  server.close(() => process.exit())
  setTimeout(() => process.exit(), 3000).unref()
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
server.listen(port, host, () => console.log('Aeris http://' + host + ':' + port))
