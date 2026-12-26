import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react'

// Feu d'artifice sur canvas, aux couleurs de Stella : bleu électrique, bleu clair, or, blanc, lilas.
// Fusées qui montent puis éclatent (cercle, anneau, cœur, étoile), traînées par fondu du canvas.

export interface FireworksHandle {
  /** Une fusée vers ce point (coordonnées de l'écran) ; sans point, au hasard */
  launch(x?: number, y?: number): void
}

interface Rocket {
  x: number
  y: number
  vy: number
  targetY: number
  colors: string[]
  shape: Shape
}
interface Spark {
  x: number
  y: number
  vx: number
  vy: number
  life: number
  decay: number
  color: string
  size: number
}
type Shape = 'circle' | 'ring' | 'heart' | 'star'

const PALETTES = [
  ['#2e5bff', '#7da2ff', '#f4f6ff'],
  ['#ffd98a', '#fff1c9', '#ffb84d'],
  ['#7da2ff', '#a78bfa', '#f4f6ff'],
  ['#2e5bff', '#ffd98a'],
  ['#5ce1e6', '#7da2ff', '#f4f6ff'],
]
const SHAPES: Shape[] = ['circle', 'circle', 'ring', 'heart', 'star', 'circle']
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)]

/** Directions d'éclatement (unitaires, environ) pour chaque forme */
function directions(shape: Shape, n: number): [number, number][] {
  const out: [number, number][] = []
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2
    if (shape === 'heart') {
      // Courbe du cœur, normalisée
      const x = 16 * Math.sin(t) ** 3
      const y = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t))
      out.push([x / 17, y / 17])
    } else if (shape === 'star') {
      const k = 0.55 + 0.45 * Math.abs(Math.cos((5 * t) / 2))
      out.push([Math.cos(t) * k, Math.sin(t) * k])
    } else if (shape === 'ring') {
      out.push([Math.cos(t), Math.sin(t)])
    } else {
      const k = Math.sqrt(Math.random())
      out.push([Math.cos(t + Math.random() * 0.2) * k, Math.sin(t + Math.random() * 0.2) * k])
    }
  }
  return out
}

export const Fireworks = forwardRef<FireworksHandle, { active: boolean; intense?: boolean; className?: string }>(function Fireworks(
  { active, intense = true, className },
  handle,
) {
  const ref = useRef<HTMLCanvasElement>(null)
  const api = useRef<FireworksHandle>({ launch: () => undefined })
  const settings = useRef({ active, intense })
  settings.current = { active, intense }
  useImperativeHandle(handle, () => ({ launch: (x, y) => api.current.launch(x, y) }), [])

  useEffect(() => {
    const canvas = ref.current!
    const ctx = canvas.getContext('2d')!
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const small = Math.min(window.innerWidth, window.innerHeight) < 700
    let w = 0
    let h = 0
    let raf = 0
    let last = 0
    let next = 0
    let started = performance.now()
    const rockets: Rocket[] = []
    const sparks: Spark[] = []

    const resize = () => {
      w = canvas.clientWidth
      h = canvas.clientHeight
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }

    const launch = (x?: number, y?: number) => {
      const r = canvas.getBoundingClientRect()
      const tx = x !== undefined ? x - r.left : w * (0.15 + Math.random() * 0.7)
      const ty = y !== undefined ? y - r.top : h * (0.12 + Math.random() * 0.33)
      rockets.push({ x: tx, y: h + 10, vy: -Math.sqrt(2 * 520 * Math.max(60, h + 10 - ty)), targetY: ty, colors: pick(PALETTES), shape: pick(SHAPES) })
    }
    api.current.launch = launch

    const explode = (rk: Rocket) => {
      const n = (small ? 70 : 110) * (rk.shape === 'circle' ? 1 : 0.85)
      const speed = (small ? 150 : 210) * (0.85 + Math.random() * 0.35)
      for (const [dx, dy] of directions(rk.shape, Math.round(n))) {
        sparks.push({
          x: rk.x,
          y: rk.y,
          vx: dx * speed * (0.92 + Math.random() * 0.16),
          vy: dy * speed * (0.92 + Math.random() * 0.16),
          life: 1,
          decay: 0.55 + Math.random() * 0.35,
          color: pick(rk.colors),
          size: 1.2 + Math.random() * 1.3,
        })
      }
      // Cœur d'or au centre
      for (let i = 0; i < 14; i++) {
        const a = Math.random() * Math.PI * 2
        const s = Math.random() * 40
        sparks.push({ x: rk.x, y: rk.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 1, decay: 1.4, color: '#fff6dc', size: 2 })
      }
    }

    const loop = (t: number) => {
      raf = requestAnimationFrame(loop)
      const dt = Math.min(0.05, last ? (t - last) / 1000 : 0.016)
      last = t
      const { active: on, intense: hard } = settings.current

      if (on && t >= next) {
        launch()
        const burstPhase = hard && t - started < 12000
        next = t + (burstPhase ? 260 + Math.random() * 420 : 1100 + Math.random() * 1500)
        if (burstPhase && Math.random() < 0.25) launch()
      }
      if (!on) started = t

      // Fondu : les traînées s'effacent sans assombrir ce qu'il y a derrière le canvas
      ctx.globalCompositeOperation = 'destination-out'
      ctx.fillStyle = 'rgba(0,0,0,0.2)'
      ctx.fillRect(0, 0, w, h)
      ctx.globalCompositeOperation = 'lighter'

      for (let i = rockets.length - 1; i >= 0; i--) {
        const rk = rockets[i]
        rk.vy += 520 * dt
        rk.y += rk.vy * dt
        ctx.fillStyle = '#fff1c9'
        ctx.globalAlpha = 0.9
        ctx.fillRect(rk.x - 1, rk.y - 1, 2, 6)
        if (rk.vy >= 0 || rk.y <= rk.targetY) {
          explode(rk)
          rockets.splice(i, 1)
        }
      }

      const drag = Math.pow(0.985, dt * 60)
      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i]
        s.vx *= drag
        s.vy = s.vy * drag + 70 * dt
        s.x += s.vx * dt
        s.y += s.vy * dt
        s.life -= s.decay * dt
        if (s.life <= 0) {
          sparks.splice(i, 1)
          continue
        }
        ctx.globalAlpha = Math.min(1, s.life * 1.4) * (s.life < 0.3 && Math.random() < 0.3 ? 0.3 : 1)
        ctx.fillStyle = s.color
        ctx.beginPath()
        ctx.arc(s.x, s.y, s.size * (0.5 + s.life * 0.5), 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.globalAlpha = 1
      ctx.globalCompositeOperation = 'source-over'
    }

    resize()
    window.addEventListener('resize', resize)
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) raf = requestAnimationFrame(loop)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', resize)
      api.current.launch = () => undefined
    }
  }, [])

  return <canvas ref={ref} aria-hidden className={className ?? 'pointer-events-none absolute inset-0 h-full w-full'} />
})
