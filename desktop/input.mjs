import { setTimeout as sleep } from 'node:timers/promises'
import { check } from '../server/errors.mjs'
import { target } from './geometry.mjs'

// Convert only keys from the fixed command catalogue. Never evaluate the
// user's text as a keyboard shortcut, executable or command line.
export function shortcut(action, platform) {
  const mac = platform === 'darwin'
  if (action.modifiers.includes('boundary'))
    return mac ? [action.key === 'home' ? 'up' : 'down', ['command']] : [action.key, ['control']]
  return [
    action.key,
    action.modifiers.map((mod) => {
      if (mod === 'primary') return mac ? 'command' : 'control'
      if (mod === 'navigation') return mac ? 'command' : 'alt'
      return mod
    }),
  ]
}

export async function typeLine(robot, text, platform, current, signal) {
  check(!/[\x00-\x1f\x7f]/.test(text) && text.length <= 2000, '仅支持单行文字。')
  // Yield between small chunks so the kill switch can stop a long insertion.
  const chars = Array.from(text)
  for (let i = 0; i < chars.length; i += 8) {
    current()
    const part = chars.slice(i, i + 8).join('')
    if (platform === 'darwin' || platform === 'win32') {
      for (let j = 0; j < part.length; j++) robot.unicodeTap(part.charCodeAt(j))
    } else robot.typeString(part)
    if (i + 8 < chars.length) await sleep(2, undefined, { signal })
  }
}

export async function directInput(action, { robot, platform, size, current, signal }) {
  current()
  if (action.kind === 'pair') {
    const context = { robot, platform, size, current, signal }
    await directInput(action.first, context)
    await sleep(18, undefined, { signal })
    return directInput(action.second, context)
  }
  if (action.kind === 'type') return typeLine(robot, action.text, platform, current, signal)
  if (action.kind === 'key') {
    const [key, modifiers] = shortcut(action, platform)
    return modifiers.length ? robot.keyTap(key, modifiers) : robot.keyTap(key)
  }
  check(['scroll', 'click'].includes(action.kind), '不支持这项操作。')
  if (platform === 'win32') robot.updateScreenMetrics()
  const pixels = platform === 'darwin' ? size : robot.getScreenSize()
  let point = robot.getMousePos()
  if (action.position === 'center') point = target({ x: 500, y: 500 }, pixels.width, pixels.height)
  if (action.position === 'pixels') {
    check(
      action.x >= 0 && action.x < size.width && action.y >= 0 && action.y < size.height,
      '指定坐标不在主屏幕内。',
    )
    point = {
      x: Math.round((action.x * pixels.width) / size.width),
      y: Math.round((action.y * pixels.height) / size.height),
    }
  }
  check(
    point.x >= 0 && point.y >= 0 && point.x < pixels.width && point.y < pixels.height,
    '请将鼠标移到主屏幕。',
  )
  if (action.position === 'center' || action.position === 'pixels') {
    robot.moveMouse(point.x, point.y)
    await sleep(22, undefined, { signal })
  }
  current()
  const p = robot.getMousePos()
  check(Math.abs(p.x - point.x) < 4 && Math.abs(p.y - point.y) < 4, '指针已经移动，未执行操作。')
  if (action.kind === 'scroll')
    return robot.scrollMouse(
      0,
      (action.direction === 'up' ? 1 : -1) *
        (platform === 'win32' ? 360 : platform === 'darwin' ? 420 : 4),
    )
  robot.mouseClick('left', action.double)
}
