import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import fs from 'node:fs'
import path from 'node:path'

// Serve OCR weights from the local app. The user's screenshots never go to a CDN.
const corpus = {
  'worker.min.js': 'tesseract.js/dist/worker.min.js',
  'tesseract-core-simd-lstm.wasm.js': 'tesseract.js-core/tesseract-core-simd-lstm.wasm.js',
  'tesseract-core-lstm.wasm.js': 'tesseract.js-core/tesseract-core-lstm.wasm.js',
  'tesseract-core-relaxedsimd-lstm.wasm.js': 'tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js',
  ...Object.fromEntries(
    ['eng', 'chi_sim'].map((lang) => [
      lang + '.traineddata.gz',
      '@tesseract.js-data/' + lang + '/4.0.0_best_int/' + lang + '.traineddata.gz',
    ]),
  ),
}
export default defineConfig({
  plugins: [
    react(),
    {
      name: 'offline-ocr',
      generateBundle() {
        for (const [name, file] of Object.entries(corpus)) {
          this.emitFile({
            type: 'asset',
            fileName: 'ocr/' + name,
            source: fs.readFileSync(path.resolve('node_modules', file)),
          })
        }
      },
      configureServer(server) {
        server.middlewares.use('/ocr', (req, res, next) => {
          const item = corpus[req.url.slice(1)]
          if (typeof item !== 'string') return next()
          res.setHeader('Content-Type', req.url.endsWith('.js') ? 'text/javascript' : 'application/gzip')
          fs.createReadStream(path.resolve('node_modules', item)).pipe(res)
        })
      },
    },
  ],
  build: { target: 'es2022', chunkSizeWarningLimit: 650 },
})
