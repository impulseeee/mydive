import { check } from '../server/errors.mjs'
export const signatureSize = { width: 256, height: 144 }
export function target(pos, width, height) {
  function value(n, max) {
    check(Number.isFinite(n) && n >= 0 && n <= 1000 && max > 0, '坐标超出屏幕范围。')
    return Math.round(((max - 1) * n) / 1000)
  }
  return { x: value(pos.x, width), y: value(pos.y, height) }
}
// Compare both the screen and a small region around the target. Ignore subtle
// changes like anti-aliasing, but reject rearranged windows and stale targets.
export function assertFresh(frame, current, action, now = Date.now()) {
  const stale = '画面已经变化或过期，未执行操作。请重新获取屏幕。'
  check(
    frame && current && now - frame.at < 90_000 && frame.at <= now && frame.display === current.display,
    stale,
  )
  const { width, height } = signatureSize
  const old = frame.pixels
  const fresh = current.pixels
  check(old?.length === fresh?.length && old?.length === width * height * 4, stale)
  const point = ['scroll', 'click', 'double_click'].includes(action.action)
    ? target(action, width, height)
    : null
  let changes = 0,
    local = 0,
    area = 0
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = 4 * (width * y + x)
      const diff =
        Math.abs(old[i] - fresh[i]) +
        Math.abs(old[i + 1] - fresh[i + 1]) +
        Math.abs(old[i + 2] - fresh[i + 2])
      const near = point && Math.abs(x - point.x) <= 5 && Math.abs(y - point.y) <= 5
      if (near) area++
      if (diff > 75) {
        changes++
        if (near) local++
      }
    }
  check(changes < width * height * (point ? 0.055 : 0.025) && (!area || local < 0.13 * area), stale)
}
