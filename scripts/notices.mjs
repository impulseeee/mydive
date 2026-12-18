// Collect license files from both the runtime dependencies and the client build.
import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const read = (name) => fs.readFileSync(path.resolve(root, name), 'utf8').trim()
const manifest = JSON.parse(read('package-lock.json')).packages
const icons = read('public/icons/LICENSE.txt')
const mit = icons.slice(icons.indexOf('Permission is hereby granted'))
const groups = new Map()
for (const [folder, entry] of Object.entries(manifest)) {
  if (!folder || !fs.existsSync(path.resolve(root, folder, 'package.json'))) continue
  const json = JSON.parse(read(folder + '/package.json'))
  const licenseFiles = fs
    .readdirSync(path.resolve(root, folder))
    .filter(
      (f) =>
        /^(licen[sc]e|copying|notice|third-party-license)(\b|\.)/i.test(f) &&
        fs.statSync(path.resolve(root, folder, f)).isFile(),
    )
  let terms = licenseFiles
    .sort()
    .map((f) => read(folder + '/' + f))
    .join('\n\n')
  if (!terms && entry.license === 'MIT') {
    const author = typeof json.author === 'string' ? json.author : json.author?.name
    terms = (author ? 'Author: ' + author + '\n\n' : '') + mit
  }
  if (!terms && json.name.startsWith('@resvg/')) terms = read('node_modules/@resvg/resvg-js/LICENSE')
  const url = typeof json.repository === 'string' ? json.repository : json.repository?.url
  const lines = groups.get(terms) || []
  lines.push(
    json.name +
      ' ' +
      json.version +
      ' (' +
      (entry.license || json.license || 'see license') +
      ')' +
      (url ? ' ' + url.replace(/^git\+/, '') : ''),
  )
  groups.set(terms, lines)
}
const chunks = [
  'Aeris | Third-party notices',
  'The following notices cover app components, client assets, and tools in the build environment. Not every build-time package is distributed with each desktop release. The original license terms govern each component.',
  'Electron and Chromium license texts accompany the desktop executable in LICENSE and LICENSES.chromium.html.',
  'Provider icons from @lobehub/icons-static-svg 1.107.0, https://github.com/lobehub/lobe-icons. Provider names and logos are the property of their respective owners.',
  icons,
  'Tesseract OCR language data: chi_sim and eng from the Tesseract project, https://github.com/tesseract-ocr/tessdata_fast (Apache License 2.0). Supplied via @tesseract.js-data. Tesseract.js and its core carry the Apache License reproduced below.',
  read('scripts/speech/ABOUT.txt'),
  ...['MODEL', 'SHERPA', 'ONNX'].map((name) => read('scripts/speech/' + name + '_LICENSE.txt')),
  ...Array.from(
    groups,
    ([terms, items]) => '-'.repeat(76) + '\n' + items.sort().join('\n') + '\n\n' + terms,
  ),
]
fs.writeFileSync(path.resolve(root, 'THIRD_PARTY_NOTICES.txt'), chunks.join('\n\n') + '\n')
