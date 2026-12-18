import { app, BrowserWindow, desktopCapturer, systemPreferences, screen as displays } from 'electron'
import { createRequire } from 'node:module'
import { setTimeout as sleep } from 'node:timers/promises'
import { check, UserError } from '../server/errors.mjs'
import { uid } from '../server/store.mjs'
import { target, assertFresh, signatureSize } from './geometry.mjs'
import { actionSchema, pointSchema } from '../server/agent.mjs'

import { directInput, typeLine } from './input.mjs'

const require = createRequire(import.meta.url)
const mac = process.platform === 'darwin'
const win32 = process.platform === 'win32'
export function createScreen(getWindow) {
  let last,
    overlay,
    locked = false,
    sequence = 0
  let expiry
  function forget() {
    last = undefined
    clearTimeout(expiry)
    sequence++
    clearOverlay()
  }
  function clearOverlay() {
    if (overlay && !overlay.isDestroyed()) overlay.destroy()
    overlay = null
  }
  function remember(frame) {
    last = frame
    clearTimeout(expiry)
    expiry = setTimeout(forget, 125_000)
    return frame
  }
  function frame(id) {
    return last?.id === id ? { ...last } : undefined
  }
  async function hidden(run, { fast = false, signal, keepTarget = false } = {}) {
    check(!locked, '另一个屏幕请求正在进行中，请稍后重试。')
    locked = true
    clearOverlay()
    const main = getWindow()
    const show = main?.isVisible()
    const focused = main?.isFocused()
    try {
      signal?.throwIfAborted()
      if (show) {
        // Hide the app itself on macOS to return keyboard focus to the previous app.
        if (mac && focused) app.hide()
        else main.hide()
        await sleep(fast ? (mac ? 105 : 65) : mac ? 380 : 260, undefined, { signal })
      }
      signal?.throwIfAborted()
      check(!main?.isFocused(), '无法切换到目标窗口，未执行操作。')
      return await run()
    } finally {
      locked = false
      if (show && !main.isDestroyed()) {
        if (mac && focused) app.show()
        if (focused && !keepTarget) main.show()
        else main.showInactive()
      }
    }
  }
  async function read() {
    const display = displays.getPrimaryDisplay()
    const { width: w, height: h } = display.size
    const ratio = Math.min(display.scaleFactor, 1760 / Math.max(w, h))
    const size = { width: Math.round(w * ratio), height: Math.round(h * ratio) }
    let sources
    try {
      sources = await desktopCapturer.getSources({
        types: ['screen'],
        thumbnailSize: size,
        fetchWindowIcons: false,
      })
    } catch {}
    if (mac && systemPreferences.getMediaAccessStatus('screen') === 'denied')
      throw new UserError(
        '请在“系统设置 → 隐私与安全性 → 屏幕与系统音频录制”中允许 Aeris，然后重新启动应用。',
      )
    const source =
      sources?.find((s) => s.display_id === String(display.id)) ||
      (sources?.length === 1 ? sources[0] : undefined)
    check(source && !source.thumbnail.isEmpty(), '无法读取主屏幕。请允许系统录屏权限后重试。')
    const picture = source.thumbnail
    const image = 'data:image/jpeg;base64,' + picture.toJPEG(90).toString('base64')
    const pixels = picture.resize({ ...signatureSize, quality: 'good' }).toBitmap()
    return {
      image,
      id: uid(),
      pixels,
      display: JSON.stringify([display.id, display.bounds, display.scaleFactor, display.rotation]),
      at: Date.now(),
    }
  }
  async function capture(options = {}) {
    const start = sequence
    const result = await hidden(read, options)
    options.signal?.throwIfAborted()
    check(sequence === start, '屏幕共享已关闭。')
    return remember(result)
  }
  async function highlight(snapshot, raw, signal) {
    if (!last || snapshot.id !== last.id || Date.now() - snapshot.at > 90_000) return false
    const point = pointSchema.parse(raw)
    return hidden(async () => {
      // Check that the window being pointed at is still behind the assistant.
      // If not, the marker remains on the original image in the chat only.
      const fresh = await read()
      try {
        assertFresh(snapshot, fresh, { ...point, action: 'click' })
      } catch {
        return false
      }
      if (signal.aborted || last?.id !== snapshot.id) return false
      const display = displays.getPrimaryDisplay()
      const { x, y } = target(point, display.bounds.width, display.bounds.height)
      const origin = { x: display.bounds.x, y: display.bounds.y }
      const left = Math.max(0, Math.min(display.bounds.width - 262, x - 131))
      const top = Math.max(0, Math.min(display.bounds.height - 135, y - 67))
      const labelY = y - top < 62 ? y - top + 30 : y - top - 54
      const label = point.label.replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';')
      const ring = new BrowserWindow({
        width: 262,
        height: 135,
        x: origin.x + left,
        y: origin.y + top,
        frame: false,
        focusable: false,
        show: false,
        transparent: true,
        alwaysOnTop: true,
        skipTaskbar: true,
        hasShadow: false,
        resizable: false,
        webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
      })
      overlay = ring
      ring.setIgnoreMouseEvents(true)
      ring.setAlwaysOnTop(true, 'screen-saver')
      const page = `<!doctype html><html lang="zh-CN"><meta charset="utf-8">
        <style>
        body{margin:0;background:transparent;text-align:center;font:13px system-ui}
        div{position:absolute;top:${labelY}px;left:0;right:0}
        span{display:inline-block;max-width:230px;padding:5px 9px;text-overflow:ellipsis;white-space:nowrap;overflow:hidden;color:#95ffeb;background:#092724ed;border:1px solid #60f2d3;border-radius:9px}
        i{position:absolute;top:${y - top - 17}px;left:${x - left - 17}px;width:26px;height:26px;border:4px solid #5bfdd5;box-shadow:0 0 0 2px #094738,0 0 14px #2affb6;border-radius:50%;animation:ping 1s ease infinite}
        @keyframes ping{50%{transform:scale(1.29)}}</style>
        <i></i><div><span>${label}</span></div></html>`
      try {
        await ring.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(page))
        if (ring.isDestroyed() || last?.id !== snapshot.id) return false
        ring.showInactive()
        await sleep(2950, undefined, { signal })
        return true
      } finally {
        clearOverlay()
      }
    })
  }
  function keyboardAndMouse() {
    if (mac)
      check(
        systemPreferences.isTrustedAccessibilityClient(true),
        '请先在系统的“隐私与安全性 → 辅助功能”中允许 Aeris，再重新发起操作。',
      )
    try {
      return require('@jitsi/robotjs')
    } catch {
      throw new UserError('无法加载鼠标键盘模块。请检查系统架构和桌面版安装。')
    }
  }
  async function direct(action, signal) {
    signal.throwIfAborted()
    const robot = keyboardAndMouse()
    forget()
    const start = sequence
    function current() {
      signal.throwIfAborted()
      check(sequence === start && !getWindow()?.isFocused(), '目标窗口已变化，操作已停止。')
    }
    return hidden(
      () =>
        directInput(action, {
          robot,
          current,
          signal,
          platform: process.platform,
          size: displays.getPrimaryDisplay().size,
        }),
      { fast: true, signal, keepTarget: true },
    )
  }
  async function perform(snapshot, raw, signal, { fast = false, refresh = true } = {}) {
    const action = actionSchema.parse(raw)
    signal.throwIfAborted()
    const robot = keyboardAndMouse()
    const start = sequence
    const isCurrent = () => {
      signal.throwIfAborted()
      check(sequence === start && snapshot.id === last?.id, '此画面已失效，请重新获取。')
    }
    isCurrent()
    const next = await hidden(
      async () => {
        const current = await read()
        assertFresh(snapshot, current, action)
        isCurrent()
        // All mouse targets are limited to the primary display. Windows expects
        // physical pixels, while CGEvent on macOS uses logical display points.
        if (action.action === 'type') {
          await typeLine(robot, action.text, process.platform, isCurrent, signal)
        } else if (action.action === 'press') {
          robot.keyTap(action.key)
        } else {
          if (win32) robot.updateScreenMetrics()
          const size = mac ? displays.getPrimaryDisplay().size : robot.getScreenSize()
          const { x, y } = target(action, size.width, size.height)
          robot.moveMouse(x, y)
          await sleep(fast ? 25 : 95, undefined, { signal })
          isCurrent()
          const p = robot.getMousePos()
          check(Math.abs(p.x - x) < 4 && Math.abs(p.y - y) < 4, '指针已经移动，未进行点击。')
          if (action.action === 'scroll')
            robot.scrollMouse(0, (action.direction === 'up' ? 1 : -1) * (win32 ? 360 : mac ? 420 : 4))
          else robot.mouseClick('left', action.action === 'double_click')
        }
        if (!refresh) return
        await sleep(fast ? 150 : 480, undefined, { signal })
        isCurrent()
        return read()
      },
      { fast, signal, keepTarget: fast },
    )
    isCurrent()
    if (!next) {
      forget()
      return
    }
    return remember(next)
  }
  return { capture, clear: forget, highlight, frame, perform, direct }
}
