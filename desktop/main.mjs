import {
  app,
  BrowserWindow,
  dialog,
  globalShortcut,
  ipcMain,
  Menu,
  protocol,
  safeStorage,
  screen,
  session,
  shell,
  systemPreferences,
} from 'electron'
import path from 'node:path'
import { randomBytes } from 'node:crypto'
import { createApp } from '../server/app.mjs'
import { makeRecognizer, speechConfig } from '../server/speech.mjs'
import { runBridge } from '../server/bridge.mjs'
import { createScreen } from './screen.mjs'
import { createLauncher } from './launch.mjs'
import { bridgeHost } from './bridge-host.mjs'
import { check } from '../server/errors.mjs'

app.setName('Aeris')
app.setAppUserModelId('studio.aeris.assistant')
const mac = process.platform === 'darwin'
const userData = app.getPath('userData')
const bridgeFile = path.join(userData, 'mcp-session.json')
const root = path.resolve(import.meta.dirname, '..')
const address = 'aeris://app'
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'aeris',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
      codeCache: true,
    },
  },
])

// Running as an MCP stdio client adapter must not start a second workspace.
if (process.argv.includes('--mcp')) {
  const stdio = await runBridge(bridgeFile)
  stdio.server.onclose = () => app.quit()
  process.stdin.on('end', () => app.quit())
} else if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  let main,
    backend,
    server,
    compact = false,
    previous,
    bridge
  let hotkey = false,
    emergency = false
  const desktopScreen = createScreen(() => main)
  function send(channel, data) {
    if (main && !main.isDestroyed()) main.webContents.send(channel, data)
  }
  function bringToFront() {
    if (main && !main.isDestroyed()) {
      if (main.isMinimized()) main.restore()
      main.show()
      main.focus()
    }
  }
  async function confirm(message, detail, button = '允许一次') {
    const options = {
      type: 'warning',
      title: 'Aeris · 操作确认',
      message,
      detail,
      buttons: ['取消', button],
      defaultId: 0,
      cancelId: 0,
      noLink: true,
    }
    const result = main?.isVisible()
      ? await dialog.showMessageBox(main, options)
      : await dialog.showMessageBox(options)
    return result.response === 1
  }
  function toggleCompact(next) {
    if (!main || next === compact) return
    if (next) {
      if (main.isFullScreen()) main.setFullScreen(false)
      if (main.isMaximized()) main.unmaximize()
      previous = main.getBounds()
      const { workArea: w } = screen.getDisplayMatching(previous)
      main.setMinimumSize(354, 430)
      main.setBounds({
        x: w.x + w.width - 422,
        y: w.y + w.height - Math.min(584, w.height - 14),
        width: 404,
        height: Math.min(560, w.height - 38),
      })
      main.setAlwaysOnTop(true, 'floating')
      if (mac) main.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
    } else {
      main.setAlwaysOnTop(false)
      if (mac) main.setVisibleOnAllWorkspaces(false)
      main.setMinimumSize(850, 625)
      if (previous) main.setBounds(previous)
    }
    compact = next
    send('aeris:view', next)
  }
  app.on('second-instance', bringToFront)
  app.on('activate', bringToFront)
  app.on('window-all-closed', () => app.quit())
  app.on('will-quit', () => {
    globalShortcut.unregisterAll()
    desktopScreen.clear()
    bridge?.stop()
    backend?.close()
    server?.close()
    server?.closeAllConnections()
  })
  app
    .whenReady()
    .then(async () => {
      const serviceToken = randomBytes(32).toString('hex')
      bridge = bridgeHost({
        file: bridgeFile,
        screen: desktopScreen,
        state: () => backend.store.read('desktop'),
        approve: confirm,
      })
      bridge.stop()
      const desktop = {
        ...desktopScreen,
        launch: createLauncher({ app, shell }),
        openWeb: (url) => shell.openExternal(url),
        token: serviceToken,
        vault: safeStorage.isEncryptionAvailable() ? safeStorage : undefined,
        capabilities: () => ({
          bridge: bridge.active(),
          hotkey,
          emergency,
          overlay: true,
          command: process.execPath,
          args: [...(app.isPackaged ? [] : [root]), '--mcp'],
        }),
        toggleBridge: async (enabled) => {
          if (!enabled) return bridge.stop()
          check(
            await confirm(
              '允许本机其他应用请求使用 Aeris？',
              '仅在 Aeris 运行时生效。模型请求、截图和桌面操作都需单独确认。启用后可在设置里复制 MCP 配置。',
              '启用',
            ),
            '已取消启用 MCP 服务。',
          )
          await bridge.start()
        },
        approveLaunch: (config, task) =>
          confirm(
            task === 'probe' ? '运行一次本地 MCP 服务？' : '信任并保存这个本地 MCP 服务？',
            '本地程序拥有与你相同的系统权限。保存并启用后，在发现工具和处理对话时会自动启动。请核对命令和每个参数。\n\n' +
              JSON.stringify([config.command, ...config.args], null, 2) +
              '\n\n环境变量名称：' +
              (Object.keys(config.env || {}).join(', ') || '无'),
            task === 'probe' ? '运行一次' : '信任并保存',
          ),
      }
      const folder = app.isPackaged
        ? path.join(process.resourcesPath, 'voice')
        : path.join(root, '.voice', process.platform + '-' + process.arch, 'voice')
      const recognize = makeRecognizer(folder)
      backend = createApp({
        folder: path.join(userData, 'private'),
        local: true,
        desktop,
        recognize,
      })
      await new Promise((resolve, reject) => {
        server = backend.app.listen(0, '127.0.0.1', resolve).once('error', reject)
      })
      const endpoint = 'http://127.0.0.1:' + server.address().port
      protocol.handle('aeris', async (req) => {
        const url = new URL(req.url)
        if (url.host !== 'app' || !['GET', 'HEAD', 'POST'].includes(req.method))
          return new Response('Rejected', { status: 403 })
        const headers = { 'X-Aeris-Desktop': serviceToken }
        for (const name of ['content-type', 'x-aeris-client', 'accept', 'range'])
          if (req.headers.has(name)) headers[name] = req.headers.get(name)
        try {
          const response = await fetch(endpoint + url.pathname + url.search, {
            method: req.method,
            body: req.method === 'POST' ? await req.arrayBuffer() : undefined,
            headers,
            signal: req.signal,
            redirect: 'manual',
          })
          return response
        } catch {
          return new Response('Aeris service unavailable', { status: 503 })
        }
      })
      const trusted = (wc) => wc && wc === main?.webContents && wc.getURL().startsWith(address + '/')
      session.defaultSession.setPermissionCheckHandler(
        (wc, permission) =>
          !!trusted(wc) && ['media', 'fullscreen', 'clipboard-sanitized-write'].includes(permission),
      )
      session.defaultSession.setPermissionRequestHandler(async (wc, permission, reply, details) => {
        if (!trusted(wc)) return reply(false)
        if (
          permission === 'media' &&
          details.mediaTypes?.includes('audio') &&
          !details.mediaTypes.includes('video')
        ) {
          if (mac)
            return reply(await systemPreferences.askForMediaAccess('microphone').catch(() => false))
          return reply(true)
        }
        reply(['fullscreen', 'clipboard-sanitized-write'].includes(permission))
      })
      ipcMain.on('aeris:compact', (event, value) => {
        if (trusted(event.sender)) toggleCompact(!!value)
      })
      ipcMain.on('aeris:external', async (event, url) => {
        if (!trusted(event.sender) || typeof url !== 'string' || url.length > 2000) return
        try {
          const link = new URL(url)
          if (!['http:', 'https:'].includes(link.protocol) || link.username || link.password) return
          if (await confirm('在系统浏览器中打开链接？', link.href, '打开'))
            await shell.openExternal(link.href)
        } catch {}
      })
      const display = screen.getPrimaryDisplay().workAreaSize
      main = new BrowserWindow({
        width: Math.min(display.width, 1250),
        height: Math.min(display.height, 840),
        minWidth: 850,
        minHeight: 625,
        show: false,
        title: 'Aeris',
        backgroundColor: '#0b0e11',
        autoHideMenuBar: true,
        icon: path.join(root, 'desktop', 'app.png'),
        webPreferences: {
          preload: path.join(import.meta.dirname, 'preload.cjs'),
          sandbox: true,
          contextIsolation: true,
          nodeIntegration: false,
          webSecurity: true,
          devTools: !app.isPackaged,
        },
      })
      if (mac)
        Menu.setApplicationMenu(
          Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'windowMenu' }]),
        )
      else Menu.setApplicationMenu(null)
      main.webContents.setWindowOpenHandler(({ url }) => {
        if (/^https?:\/\//.test(url))
          void confirm('在系统浏览器中打开链接？', url, '打开').then((yes) => {
            if (yes) void shell.openExternal(url)
          })
        return { action: 'deny' }
      })
      main.webContents.on('will-navigate', (event) => event.preventDefault())
      main.on('closed', () => {
        main = null
        desktopScreen.clear()
        app.quit()
      })
      main.once('ready-to-show', () => {
        main.show()
        // Load weights in parallel with the first interaction. This does
        // not open the microphone. Failed loads retry on the next utterance.
        if (recognize && speechConfig(backend.store.read('desktop'), recognize).kind === 'device')
          void recognize.warm().catch(() => {})
      })
      hotkey = globalShortcut.register('CommandOrControl+Shift+Space', () => {
        if (!main.isFocused()) {
          toggleCompact(true)
          bringToFront()
        }
        send('aeris:hotkey', 'toggle-mic')
      })
      emergency = globalShortcut.register('CommandOrControl+Shift+X', () => {
        backend.abort('desktop')
        bridge.abort()
        desktopScreen.clear()
        send('aeris:hotkey', 'emergency')
        bringToFront()
      })
      main.webContents.on('before-input-event', (event, input) => {
        if (input.type === 'keyDown' && input.key === 'Escape') {
          backend.abort('desktop')
          bridge.abort()
          desktopScreen.clear()
        }
      })
      await main.loadURL(address + '/')
    })
    .catch((e) => {
      dialog.showErrorBox('Aeris 启动失败', e.message || '请检查安装文件与系统权限。')
      app.quit()
    })
}
