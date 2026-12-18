'use strict'
// Only the verified ZIP is read locally. No form, telemetry or remote upload.
const get = (id) => document.getElementById(id)
const platform = get('platform')
const choose = get('choose')
const picker = get('picker')
const progress = get('progress')
const message = get('message')
const save = get('save')
const choices = Array.from(platform.options, (item) => item.value)
const selected = new URLSearchParams(location.search).get('platform')
const previousURL = 'https://github.com/impulseeee/mydive/releases/download/v1.0.0/'
const defaultChoice = /Windows/i.test(navigator.userAgent) ? 'Windows-x64' : 'macOS-arm64'
platform.value = choices.includes(selected) ? selected : defaultChoice
let blobURL
function setChoice() {
  const base = 'Aeris-1.0.0-' + platform.value + '.zip'
  get('previous').href = previousURL + base
  get('base-name').textContent = base
}
function reset() {
  if (blobURL) URL.revokeObjectURL(blobURL)
  blobURL = null
  save.removeAttribute('href')
  save.removeAttribute('download')
  message.textContent = ''
  message.className = ''
  get('done').hidden = true
  choose.className = 'button primary'
  progress.hidden = true
  picker.value = ''
  setChoice()
}
function status(value, text) {
  message.textContent = text
  progress.querySelector('progress').value = value
  progress.hidden = false
}
function check(ok, error) {
  if (!ok) throw new Error(error)
}
async function digest(file) {
  const hash = await crypto.subtle.digest('SHA-256', await file.arrayBuffer())
  return Array.from(new Uint8Array(hash), (x) => x.toString(16).padStart(2, '0')).join('')
}
async function localAsset(name) {
  const response = await fetch('./' + name, {
    credentials: 'omit',
    mode: 'same-origin',
    redirect: 'error',
    cache: 'no-cache',
    signal: AbortSignal.timeout(120000),
  })
  check(response.ok, '下载更新数据失败，请检查网络后再试。')
  return response
}
async function assemble(file) {
  reset()
  platform.disabled = choose.disabled = true
  try {
    check(
      window.isSecureContext && crypto.subtle && AbortSignal.timeout,
      '请使用新版 Safari、Chrome 或 Edge，通过 HTTPS 打开此页面。',
    )
    status(8, '正在检查原包…')
    const catalogue = await (await localAsset('blocks.json')).json()
    const candidates = choices
      .flatMap((key) => [
        { key, version: '1.0.0', record: catalogue[key] },
        { key, version: '1.1.0', record: catalogue[key]?.alternate },
      ])
      .filter(({ record }) => record?.original?.size === file.size)
    check(
      candidates.length,
      '请选择 Aeris 1.0.0 或 1.1.0 桌面版原始 ZIP 文件。请勿选择已解压的文件或新版安装包。',
    )
    status(20, '正在校验原包的 SHA-256…')
    const originalHash = await digest(file)
    const match = candidates.find(({ record }) => record.original.sha256 === originalHash)
    check(match, '原包的 SHA-256 校验未通过。请重新下载 GitHub 上的 1.0.0 原包。')
    const {
      key,
      version,
      record: { original, patch, result, blocks },
    } = match
    check(
      original.name === 'Aeris-' + version + '-' + key + '.zip' &&
        patch.name === key + (version === '1.1.0' ? '-from-1.1.0' : '') + '.bin' &&
        result.name === 'Aeris-1.2.0-' + key + '.zip' &&
        patch.size < 32 * 1024 * 1024 &&
        result.size < 400 * 1024 * 1024 &&
        blocks.length < 2000,
      '更新清单异常，请稍后重试。',
    )
    platform.value = key
    setChoice()
    status(45, '正在下载更新数据，共 ' + (patch.size / 1048576).toFixed(1) + ' MiB…')
    const delta = await (await localAsset(patch.name)).blob()
    check(
      delta.size === patch.size && (await digest(delta)) === patch.sha256,
      '更新数据校验未通过。请检查网络并重新选择原包。',
    )
    status(72, '正在本机生成新版 ZIP 并校验完整性…')
    const parts = []
    let expectedLength = 0
    for (const [type, start, length] of blocks) {
      const source = type === 0 ? file : delta
      check(
        (type === 0 || type === 1) &&
          Number.isSafeInteger(start) &&
          start >= 0 &&
          Number.isSafeInteger(length) &&
          length > 0 &&
          start + length <= source.size &&
          (expectedLength += length) <= result.size,
        '更新数据格式不正确，已停止。',
      )
      parts.push(source.slice(start, start + length))
    }
    const zip = new Blob(parts, { type: 'application/zip' })
    check(
      zip.size === result.size && (await digest(zip)) === result.sha256,
      '新版 ZIP 校验未通过，未保存任何文件。请重新选择原包。',
    )
    blobURL = URL.createObjectURL(zip)
    save.download = result.name
    save.href = blobURL
    get('checksum').textContent = result.sha256 + '  ' + result.name
    get('install').textContent =
      (key.startsWith('macOS')
        ? '完全退出旧版，解压后将 Aeris.app 拖入「应用程序」并替换。'
        : '完全退出旧版，将新 ZIP 完整解压到新目录，再打开 Aeris.exe。') + '打开设置，确认版本为 1.2.0。'
    message.className = 'ok'
    message.textContent = '已通过校验 · ' + result.name
    get('done').hidden = false
    choose.className = 'button secondary'
  } catch (error) {
    message.className = 'error'
    message.textContent = /[\u4e00-\u9fff]/.test(error.message)
      ? error.message
      : '生成失败。请使用新版桌面浏览器，检查网络和可用内存后重试。'
  } finally {
    progress.hidden = true
    platform.disabled = choose.disabled = false
  }
}
platform.addEventListener('change', reset)
choose.addEventListener('click', () => picker.click())
picker.addEventListener('change', () => {
  const file = picker.files?.[0]
  if (file && !choose.disabled) void assemble(file)
})
setChoice()
