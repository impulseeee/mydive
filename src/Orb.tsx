import { useEffect, useRef } from 'react'

export type OrbState = 'idle' | 'listening' | 'thinking' | 'speaking' | 'waiting'
type Props = { state: OrbState; energy?: number; animate?: boolean; small?: boolean }
const tau = 2 * Math.PI

// All motion is synthesized locally. Project two rippling spherical surfaces
// as fine filaments with a separate low-resolution bloom pass.
export function Orb({ state, energy = 0, animate = true, small }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const params = useRef({ state, energy })
  params.current = { state, energy }
  useEffect(() => {
    const element = canvas.current!
    const ctx = element.getContext('2d', { alpha: true })
    if (!ctx) return
    const still = !animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const d = small ? 200 : 760
    const r = d * 0.368
    element.width = element.height = d
    const glow = document.createElement('canvas')
    glow.width = glow.height = small ? 64 : 190
    const bloom = glow.getContext('2d')!
    const grid = small ? 96 : 288
    const steps = small ? 45 : 115
    const sin = (x: number) => Math.sin(x)
    const cos = (x: number) => Math.cos(x)
    const rows = Array.from({ length: steps }, (_, i) => {
      const k = i / (steps - 1)
      return { k, v: Math.sin((k - 0.5) * 2.96), radius: Math.cos((k - 0.5) * 2.96) }
    })
    const cols = Array.from({ length: grid + 1 }, (_, n) => {
      const a = (n * tau) / grid
      return { a, ca: cos(a), sa: sin(a), sa2: sin(2 * a), ca2: cos(2 * a) }
    })
    let seed = 157
    const random = () => {
      seed = (seed * 16807) % 2147483647
      return seed / 2147483647
    }
    const dust = Array.from({ length: small ? 90 : 1200 }, () => {
      const a = random() * tau,
        b = Math.acos(2 * random() - 1)
      const radius = 1 + Math.pow(random(), 4) * 0.19
      return {
        x: sin(b) * cos(a) * radius,
        y: cos(b) * radius,
        z: sin(b) * sin(a) * radius,
        alpha: random() ** 2,
        size: 0.0012 + random() * 0.0038,
      }
    })
    let time = 0,
      last = -1000,
      level = 0,
      frame = 0,
      intersecting = true
    const observer = new IntersectionObserver(([state]) => {
      intersecting = state.isIntersecting
    })
    observer.observe(element)
    const draw = (now: number) => {
      const active = params.current.state
      const moving = active === 'listening' || active === 'speaking'
      if (!still) frame = requestAnimationFrame(draw)
      if ((!still && (document.hidden || !intersecting)) || now - last < (moving ? 32 : 51)) return
      const step = Math.min(80, now - last)
      const pace = active === 'thinking' ? 1.55 : moving ? 1.25 : 0.59
      last = now
      time += step * 0.001 * pace
      const t = time
      const target =
        active === 'listening'
          ? params.current.energy
          : active === 'speaking'
            ? 0.18 + 0.28 * Math.abs(sin(t * 5) * sin(11 * t))
            : 0
      level += (target - level) * 0.32
      const pulse = 1 + level * 0.075 + 0.007 * sin(t * 1.35)
      const scale = r * pulse
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.clearRect(0, 0, d, d)
      ctx.save()
      ctx.translate(d / 2, d / 2)
      ctx.scale(scale, scale)
      ctx.globalCompositeOperation = 'lighter'
      function radial(x: number, y: number, w: number, h: number, stops: string[]) {
        ctx!.save()
        ctx!.translate(x, y)
        ctx!.scale(w, h)
        const fill = ctx!.createRadialGradient(0, 0, 0, 0, 0, 1)
        stops.forEach((s, i) => fill.addColorStop(i / (stops.length - 1), s))
        ctx!.fillStyle = fill
        ctx!.fillRect(-1, -1, 2, 2)
        ctx!.restore()
      }
      radial(0, 0, 1.06, 1.06, [
        '#05223290',
        '#07334998',
        '#06506290',
        '#00688586',
        '#067e9050',
        '#00657c00',
      ])
      radial(-0.39, -0.44, 0.75, 0.64, ['#19d9c046', '#16b6b820', '#18c8d000'])
      radial(0.34, 0.41, 0.76, 0.55, ['#0156de66', '#0461ff3a', '#0024fb00'])
      ctx.rotate(-0.28 + 0.1 * sin(0.72 * t))
      const gradient = ctx.createLinearGradient(0, -1, -0.23, 0.97)
      gradient.addColorStop(0, '#6cffeb')
      gradient.addColorStop(0.22, '#2fffd4')
      gradient.addColorStop(0.44, '#1aebde')
      gradient.addColorStop(0.62, '#12cddd')
      gradient.addColorStop(0.79, '#0c89fa')
      gradient.addColorStop(1, '#3770ff')
      const strand = ctx.createLinearGradient(-0.9, -0.19, 0.85, 0.35)
      strand.addColorStop(0, '#0fffc4')
      strand.addColorStop(0.44, '#46ffe4')
      strand.addColorStop(0.7, '#49eaff')
      strand.addColorStop(1, '#1784ff')
      const x1 = new Float64Array(grid + 1),
        y1 = new Float64Array(grid + 1)
      const wave = 0.9 + 0.15 * sin(0.86 * t) + level
      // A broad spiral fold and a tighter counter-rotating ripple.
      for (let layer = 0; layer < 2; layer++) {
        const second = layer === 1
        ctx.save()
        if (second) ctx.rotate(0.72 + 0.12 * sin(t * 0.8))
        ctx.strokeStyle = second ? strand : gradient
        ctx.fillStyle = second ? strand : gradient
        const phase = second ? t * 0.93 + 1.65 : t * 0.7
        const dr = 0.03 + 0.012 * sin(t + 0.9)
        for (let row = 0; row < steps; row++) {
          const { k, v, radius } = rows[row]
          const a0 = phase + v * 3.7
          const cs = cos(a0),
            sn = sin(a0)
          const offset = 3.4 * v + phase * 0.6
          const f = second ? -0.85 : 1
          const rim = Math.abs(v) ** 3
          const band = Math.pow((1 + cos(k * 5.4 * Math.PI - phase * 0.7 + 0.4)) * 0.5, 3)
          const density = 0.48 + band * 0.8 + rim * 0.44
          for (let j = 0; j <= grid; j++) {
            const { a, ca, sa, ca2, sa2 } = cols[j]
            const x = radius * ca,
              z = radius * sa
            const waveA = (sa2 * cs + ca2 * sn) * radius
            const waveB = sin(a * 3 - offset) * radius
            const distort = 1 + dr * waveA + 0.022 * waveB + 0.014 * radius * cos(a * 5 + t - v * 3.5)
            const w = (0.29 * waveA + 0.18 * waveB + 0.15 * sin(phase - v * 4 + a)) * wave
            const tilt = (0.21 + w) * f
            const y = v * cos(tilt) - z * sin(tilt)
            const depth = z * cos(tilt) + v * sin(tilt)
            const roll = 0.18 * f * sin(v * 3.8 + phase + 0.55) + 0.05 * sin(t + 0.5)
            x1[j] = (x * cos(roll) - y * sin(roll)) * distort * (second ? 0.957 : 1)
            y1[j] = (x * sin(roll) + y * cos(roll)) * distort * (second ? 0.954 : 1) + depth * 0.018
          }
          ctx.globalAlpha = (second ? 0.16 : 0.31) * density
          ctx.lineWidth = (second ? 0.0021 : 0.00245) + band * 0.00054
          ctx.beginPath()
          for (let j = 0; j <= grid; j++) ctx.lineTo(x1[j], y1[j])
          ctx.stroke()
          if (row % 2 === 0 && !small) {
            ctx.globalAlpha = (second ? 0.41 : 0.8) * density * 0.82
            for (let j = row % 3; j < grid; j += 3) {
              const p = 0.0034 + ((row + j) % 9) * 0.00043
              ctx.fillRect(x1[j], y1[j], p, p)
            }
          }
        }
        ctx.restore()
      }
      ctx.fillStyle = '#a1fff4'
      ctx.globalAlpha = 0.58
      const ct = cos(0.21 * t),
        st = sin(0.21 * t)
      for (const { x, y, z, size, alpha } of dust) {
        const w = size * (0.6 + alpha)
        ctx.fillRect(ct * x - st * z, y + 0.018 * sin(t + x * 3), w, w)
      }
      ctx.restore()
      // Downsample before blurring so the idle animation stays inexpensive.
      const w = glow.width
      bloom.clearRect(0, 0, w, w)
      bloom.drawImage(element, 0, 0, w, w)
      ctx.save()
      ctx.globalCompositeOperation = 'lighter'
      ctx.globalAlpha = 0.56 + level * 0.35
      ctx.filter = 'blur(' + (small ? 2 : 6) + 'px)'
      ctx.drawImage(glow, 0, 0, d, d)
      ctx.globalAlpha = 0.25
      ctx.filter = 'blur(' + (small ? 6 : 24) + 'px)'
      ctx.drawImage(glow, 0, 0, d, d)
      ctx.restore()
    }
    draw(0)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
    }
  }, [animate, small])
  return (
    <div className={'orb orb-' + state + (small ? ' small' : '')} aria-hidden>
      <canvas ref={canvas} />
    </div>
  )
}
