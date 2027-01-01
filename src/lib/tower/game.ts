import { BASE_W, CM, createSim, FLOOR_Y, LIVES, type Sim, type SimEvent } from './sim'
import type { Item } from './items'
import { sounds } from './sounds'

// L'affichage de la tour : la chambre la nuit, puis le toit, puis les étoiles à mesure qu'on monte.

export interface TowerState {
  phase: 'aim' | 'drop' | 'over'
  cm: number
  best: number // plus haut point atteint pendant la partie
  lives: number
  placed: number
  next: Item
  /** dernier objet tombé (pour savoir si, pour une fois, c'était vraiment Jude) */
  culprit: string | null
}

export interface TowerGame {
  aim: (clientX: number) => void
  nudge: (dx: number) => void
  rotate: (dir?: number) => void
  drop: () => void
  restart: () => void
  destroy: () => void
  /** accès de test */
  sim: () => Sim
}

const ROOM_TOP = 300 / CM // le plafond, à 3 m
const ROOF_TOP = 430 / CM
const MARKS: [number, string][] = [
  [100, 'le bureau'],
  [200, 'la porte'],
  [300, 'le plafond'],
  [400, 'le toit'],
  [500, 'la cime des arbres'],
  [700, 'les nuages'],
  [1000, 'la lune'],
]

const hash = (n: number) => {
  const x = Math.sin(n * 127.1 + 3.3) * 43758.5453
  return x - Math.floor(x)
}
const SKY = Array.from({ length: 220 }, (_, i) => ({ x: hash(i) * 2 - 1, y: ROOM_TOP - 2 + hash(i + 400) * 46, r: 0.6 + hash(i + 800) * 1.5, s: hash(i + 1200) * 6 }))

interface Puff {
  x: number
  y: number
  vx: number
  vy: number
  life: number
  star: boolean
}

export function createTower(canvas: HTMLCanvasElement, record: number, onState: (s: TowerState) => void): TowerGame {
  const g = canvas.getContext('2d')!
  let sim = createSim()
  let best = 0
  let target = record
  let culprit: string | null = null
  let W = 1
  let H = 1
  let S = 40 // pixels par unité
  let camY = FLOOR_Y - 0.6 // bas de l'écran, en unités
  let rot = 0
  let x = 0
  let raf = 0
  let last = 0
  let acc = 0
  let clock = 0
  let shake = 0
  let flash = 0 // message « + 1 étoile »
  let flashText = ''
  const puffs: Puff[] = []

  const emit = () => {
    const s = sim.state
    onState({ phase: s.phase, cm: Math.round(s.height * CM), best: Math.round(best * CM), lives: s.lives, placed: s.placed, next: s.next, culprit })
  }
  const resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    W = canvas.clientWidth || 1
    H = canvas.clientHeight || 1
    canvas.width = Math.round(W * dpr)
    canvas.height = Math.round(H * dpr)
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    S = Math.min(W / 9.6, H / 13)
  }
  const sx = (wx: number) => W / 2 + wx * S
  const sy = (wy: number) => H - (wy - camY) * S

  const burst = (wx: number, wy: number, n: number, star: boolean, speed: number) => {
    for (let i = 0; i < n; i++) {
      const a = star ? Math.random() * 6.283 : (i % 2 ? 0.25 : Math.PI - 0.25) + (Math.random() - 0.5) * 0.7
      puffs.push({ x: wx, y: wy, vx: Math.cos(a) * speed * (0.4 + Math.random()), vy: Math.sin(a) * speed * (0.4 + Math.random()), life: 1, star })
    }
  }
  const handle = (e: SimEvent) => {
    if (e.type === 'land') {
      const p = e.piece.body.getPosition()
      sounds.land(e.piece.item.soft > 0, e.force)
      let low = p.y
      for (let f = e.piece.body.getFixtureList(); f; f = f.getNext()) low = Math.min(low, f.getAABB(0).lowerBound.y)
      burst(p.x, low, 8, false, 1.5)
    } else if (e.type === 'fall') {
      culprit = e.piece.item.id
      sounds.fall()
      shake = 1
      emit()
    } else if (e.type === 'settle') {
      best = Math.max(best, e.height)
      sounds.settle(sim.state.placed)
      rot = 0
      emit()
    } else if (e.type === 'bonus') {
      sounds.bonus()
      flash = 1
      flashText = `${e.meters} m ! Une étoile en plus`
      burst(0, sim.state.height, 26, true, 5)
      emit()
    } else {
      sounds.over()
      emit()
    }
  }

  // ---------- décor ----------
  const rect = (c: string, x0: number, y0: number, x1: number, y1: number, r = 0) => {
    g.fillStyle = c
    g.beginPath()
    g.roundRect(sx(x0), sy(y1), (x1 - x0) * S, (y1 - y0) * S, r * S)
    g.fill()
  }
  const sparkle = (px: number, py: number, r: number) => {
    g.beginPath()
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4
      const d = i % 2 ? r * 0.28 : r
      g.lineTo(px + Math.cos(a) * d, py + Math.sin(a) * d)
    }
    g.closePath()
    g.fill()
  }
  const scenery = () => {
    const half = W / 2 / S + 0.5
    const sky = g.createLinearGradient(0, 0, 0, H)
    sky.addColorStop(0, '#060a24')
    sky.addColorStop(1, '#111c57')
    g.fillStyle = sky
    g.fillRect(0, 0, W, H)
    for (const s of SKY) {
      const py = sy(s.y)
      if (py < -4 || py > H + 4) continue
      g.globalAlpha = 0.45 + 0.45 * Math.sin(clock * 1.3 + s.s)
      g.fillStyle = '#dfe7ff'
      if (s.r > 1.8) sparkle(s.x * W * 0.5 + W / 2, py, s.r * 2.6)
      else {
        g.beginPath()
        g.arc(s.x * W * 0.5 + W / 2, py, s.r, 0, 7)
        g.fill()
      }
    }
    g.globalAlpha = 1
    // la lune, tout en haut
    const my = sy(1000 / CM + 1.5)
    if (my > -200 && my < H + 200) {
      const halo = g.createRadialGradient(sx(2.4), my, S * 0.8, sx(2.4), my, S * 3.4)
      halo.addColorStop(0, 'rgba(223,231,255,.5)')
      halo.addColorStop(1, 'rgba(223,231,255,0)')
      g.fillStyle = halo
      g.fillRect(0, my - S * 4, W, S * 8)
      g.fillStyle = '#eef2ff'
      g.beginPath()
      g.arc(sx(2.4), my, S * 1.1, 0, 7)
      g.fill()
    }
    // quelques nuages
    for (let i = 0; i < 5; i++) {
      const cy = sy(700 / CM + hash(i + 50) * 5 - 2)
      if (cy < -80 || cy > H + 80) continue
      const cx = (((hash(i + 70) * 1.4 + clock * 0.006 * (1 + i * 0.3)) % 1.4) - 0.2) * W
      g.fillStyle = 'rgba(150,170,235,.22)'
      for (const [dx, r] of [[-1.1, 0.5], [-0.4, 0.75], [0.45, 0.65], [1.1, 0.45]]) {
        g.beginPath()
        g.arc(cx + dx * S, cy, r * S, 0, 7)
        g.fill()
      }
    }
    if (sy(ROOF_TOP) < H + 10) {
      // le toit, vu en coupe
      g.fillStyle = '#26306e'
      g.beginPath()
      g.moveTo(sx(-half - 1), sy(ROOM_TOP))
      g.lineTo(sx(-half - 1), sy(ROOM_TOP + 0.6))
      g.lineTo(sx(0), sy(ROOF_TOP))
      g.lineTo(sx(half + 1), sy(ROOM_TOP + 0.6))
      g.lineTo(sx(half + 1), sy(ROOM_TOP))
      g.fill()
      g.strokeStyle = 'rgba(125,162,255,.35)'
      g.lineWidth = 3
      g.beginPath()
      g.moveTo(sx(-half - 1), sy(ROOM_TOP + 0.6))
      g.lineTo(sx(0), sy(ROOF_TOP))
      g.lineTo(sx(half + 1), sy(ROOM_TOP + 0.6))
      g.stroke()
    }
    if (sy(ROOM_TOP) < H) {
      // la chambre
      const wall = g.createLinearGradient(0, sy(ROOM_TOP), 0, sy(FLOOR_Y))
      wall.addColorStop(0, '#16205c')
      wall.addColorStop(1, '#22307c')
      g.fillStyle = wall
      g.fillRect(0, sy(ROOM_TOP), W, sy(FLOOR_Y) - sy(ROOM_TOP))
      for (let i = -12; i <= 12; i++) rect('rgba(125,162,255,.045)', i * 0.9, FLOOR_Y, i * 0.9 + 0.42, ROOM_TOP)
      rect('#2b3a92', -half, ROOM_TOP - 0.12, half, ROOM_TOP + 0.1)
      // la fenêtre, et la nuit derrière
      for (const o of [0, 9.6, -9.6]) {
        if (Math.abs(o - 2.3) - 1.6 > half) continue // les autres fenêtres : seulement sur un grand écran
        rect('#3b4cae', o - 3.7, 3.6, o - 0.9, 7.4, 0.12)
        rect('#0a1038', o - 3.5, 3.8, o - 1.1, 7.2, 0.06)
        g.fillStyle = '#dfe7ff'
        for (let i = 0; i < 12; i++) {
          g.globalAlpha = 0.5 + 0.4 * Math.sin(clock * 1.5 + i + o)
          sparkle(sx(o - 3.3 + hash(i + 20 + o) * 2), sy(4 + hash(i + 40 + o) * 3), 1.6 + hash(i + 60 + o) * 3.4)
        }
        g.globalAlpha = 1
        rect('#3b4cae', o - 2.36, 3.8, o - 2.24, 7.2)
        rect('#3b4cae', o - 3.5, 5.45, o - 1.1, 5.57)
        rect('#4a5cc4', o - 3.9, 3.42, o - 0.7, 3.64, 0.06)
      }
      if (half > 7.5) {
        // grand écran : une commode et sa lampe, une étagère de livres
        rect('#2a3894', 5.6, FLOOR_Y, 8.6, FLOOR_Y + 3, 0.1)
        for (const y of [0.3, 1.2, 2.1]) {
          rect('#3a4bb4', 5.75, FLOOR_Y + y, 8.45, FLOOR_Y + y + 0.75, 0.06)
          rect('#ffd98a', 6.95, FLOOR_Y + y + 0.34, 7.25, FLOOR_Y + y + 0.42, 0.04)
        }
        const glow = g.createRadialGradient(sx(7.1), sy(1.6), 0, sx(7.1), sy(1.6), S * 2.6)
        glow.addColorStop(0, 'rgba(255,217,138,.38)')
        glow.addColorStop(1, 'rgba(255,217,138,0)')
        g.fillStyle = glow
        g.fillRect(sx(4.4), sy(4.2), S * 5.4, S * 5.2)
        rect('#c9a04a', 7.02, 0.3, 7.18, 1.1)
        rect('#c9a04a', 6.75, 0.3, 7.45, 0.42, 0.05)
        g.fillStyle = '#ffe6ac'
        g.beginPath()
        g.moveTo(sx(6.75), sy(2))
        g.lineTo(sx(7.45), sy(2))
        g.lineTo(sx(7.8), sy(1.05))
        g.lineTo(sx(6.4), sy(1.05))
        g.fill()
        rect('#4a5cc4', -8.6, 0.6, -5.2, 0.76, 0.04)
        for (let i = 0; i < 13; i++) rect(['#b8323a', '#3f8a6a', '#ffd98a', '#8f7ae0', '#dfe7ff'][i % 5], -8.4 + i * 0.23, 0.76, -8.2 + i * 0.23, 1.5 + hash(i) * 0.4, 0.02)
      }
      // guirlande lumineuse
      g.strokeStyle = 'rgba(190,207,255,.4)'
      g.lineWidth = 1.5
      for (let i = -Math.ceil(half / 2.6); i < half / 2.6; i++) {
        g.beginPath()
        g.moveTo(sx(i * 2.6), sy(9.6))
        g.quadraticCurveTo(sx(i * 2.6 + 1.3), sy(8.5), sx(i * 2.6 + 2.6), sy(9.6))
        g.stroke()
        for (let k = 0; k < 5; k++) {
          const t = (k + 0.5) / 5
          const lx = i * 2.6 + 2.6 * t
          const ly = 9.6 - 1.1 * 2 * t * (1 - t)
          const on = 0.55 + 0.45 * Math.sin(clock * 2 + k * 1.9 + i)
          g.fillStyle = `rgba(255,217,138,${0.16 * on})`
          g.beginPath()
          g.arc(sx(lx), sy(ly - 0.1), S * 0.3, 0, 7)
          g.fill()
          g.fillStyle = `rgba(255,226,160,${0.5 + 0.5 * on})`
          g.beginPath()
          g.arc(sx(lx), sy(ly - 0.1), S * 0.075, 0, 7)
          g.fill()
        }
      }
      // plancher et tapis
      rect('#1a2152', -half, FLOOR_Y - 4, half, FLOOR_Y)
      rect('#31409c', -half, FLOOR_Y - 0.06, half, FLOOR_Y + 0.22)
      g.fillStyle = 'rgba(46,91,255,.35)'
      g.beginPath()
      g.ellipse(sx(0), sy(FLOOR_Y - 0.05), S * 3.9, S * 0.3, 0, 0, 7)
      g.fill()
      // le pouf
      const hw = BASE_W / 2
      for (const px of [-hw + 0.5, hw - 0.7]) rect('#8a5a3a', px, FLOOR_Y, px + 0.2, FLOOR_Y + 0.5)
      rect('#3550d8', -hw, -2.3, hw, 0, 0.3)
      rect('#4767f2', -hw, -0.5, hw, 0, 0.24)
      g.strokeStyle = 'rgba(190,207,255,.45)'
      g.lineWidth = 2
      g.setLineDash([5, 5])
      g.beginPath()
      g.moveTo(sx(-hw + 0.2), sy(-0.6))
      g.lineTo(sx(hw - 0.2), sy(-0.6))
      g.stroke()
      g.setLineDash([])
      g.fillStyle = 'rgba(223,231,255,.5)'
      for (let i = -2; i <= 2; i++) sparkle(sx(i * 0.95), sy(-1.45), S * 0.13)
    }
    // repères de hauteur
    g.font = `${Math.max(11, S * 0.3)}px Jost, sans-serif`
    g.textBaseline = 'bottom'
    for (const [cm, label] of MARKS) {
      const y = sy(cm / CM)
      if (y < 90 || y > H) continue
      g.strokeStyle = 'rgba(190,207,255,.16)'
      g.lineWidth = 1
      g.setLineDash([3, 7])
      g.beginPath()
      g.moveTo(0, y)
      g.lineTo(W, y)
      g.stroke()
      g.setLineDash([])
      g.fillStyle = 'rgba(190,207,255,.6)'
      g.textAlign = 'right'
      g.fillText(`${cm / 100} m · ${label}`, W - 12, y - 3)
    }
    if (target > 0) {
      const y = sy(target / CM)
      if (y > 90 && y < H) {
        g.strokeStyle = 'rgba(255,217,138,.75)'
        g.lineWidth = 1.5
        g.setLineDash([8, 6])
        g.beginPath()
        g.moveTo(0, y)
        g.lineTo(W, y)
        g.stroke()
        g.setLineDash([])
        g.fillStyle = '#ffd98a'
        g.textAlign = 'left'
        g.fillText('Record', 12, y - 3)
      }
    }
  }

  const put = (item: Item, px: number, py: number, angle: number, squash = 0) => {
    g.save()
    g.translate(px, py)
    g.scale(1 + squash * 0.6, 1 - squash)
    g.rotate(angle)
    g.scale(S / 100, S / 100)
    item.draw(g)
    g.restore()
  }

  const frame = (now: number) => {
    raf = requestAnimationFrame(frame)
    const dt = Math.min(0.05, (now - (last || now)) / 1000)
    last = now
    clock += dt
    acc += dt
    while (acc >= 1 / 60) {
      acc -= 1 / 60
      for (const e of sim.step()) handle(e)
    }
    draw(dt)
  }

  const draw = (dt: number) => {
    const s = sim.state
    // la caméra suit le sommet
    const view = H / S
    const wanted = Math.max(FLOOR_Y - 0.6, s.aimY + 1.2 + 96 / S - view)
    camY += (wanted - camY) * (1 - Math.exp(-dt * 4))
    shake = Math.max(0, shake - dt * 3)
    flash = Math.max(0, flash - dt * 0.55)
    g.save()
    if (shake) g.translate(Math.sin(clock * 70) * shake * 3, 0)
    scenery()
    for (const p of sim.pieces) {
      const pos = p.body.getPosition()
      const py = sy(pos.y)
      if (py > H + S * 2 || py < -S * 2) continue
      g.globalAlpha = p.fallen ? 0.75 : 1
      const q = Math.max(-0.12, Math.min(0.2, p.squash))
      put(p.item, sx(pos.x), py + q * S * 0.4, -p.body.getAngle(), q)
    }
    g.globalAlpha = 1
    if (s.phase === 'aim') {
      x += (s.aimX - x) * (1 - Math.exp(-dt * 24))
      rot += (s.aimRot - rot) * (1 - Math.exp(-dt * 20))
      // où ça va tomber
      const grd = g.createLinearGradient(0, sy(s.aimY), 0, sy(Math.max(0, s.height) - 0.2))
      grd.addColorStop(0, 'rgba(190,207,255,.5)')
      grd.addColorStop(1, 'rgba(190,207,255,.08)')
      g.strokeStyle = grd
      g.lineWidth = 2
      g.setLineDash([2, 8])
      g.beginPath()
      g.moveTo(sx(x), sy(s.aimY))
      g.lineTo(sx(x), sy(Math.max(0, s.height) - 0.2))
      g.stroke()
      g.setLineDash([])
      put(s.current, sx(x), sy(s.aimY) + Math.sin(clock * 2.4) * 3, rot)
    }
    for (let i = puffs.length - 1; i >= 0; i--) {
      const p = puffs[i]
      p.life -= dt * (p.star ? 0.9 : 2.2)
      if (p.life <= 0) {
        puffs.splice(i, 1)
        continue
      }
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.vy -= p.star ? dt * 3 : 0
      g.globalAlpha = p.life * (p.star ? 1 : 0.5)
      g.fillStyle = p.star ? '#ffd98a' : '#dfe7ff'
      if (p.star) sparkle(sx(p.x), sy(p.y), S * 0.2)
      else {
        g.beginPath()
        g.arc(sx(p.x), sy(p.y), S * 0.1 * (1.6 - p.life), 0, 7)
        g.fill()
      }
    }
    g.globalAlpha = 1
    g.restore()
    if (flash) {
      g.globalAlpha = Math.min(1, flash * 2.5)
      g.fillStyle = '#ffd98a'
      g.textAlign = 'center'
      g.font = `italic ${Math.max(24, S * 0.72)}px 'Cormorant Garamond', serif`
      g.fillText(flashText, W / 2, H * 0.46 - (1 - flash) * 30)
      g.globalAlpha = 1
    }
  }

  const reset = () => {
    sim = createSim()
    target = Math.max(target, Math.round(best * CM))
    best = 0
    culprit = null
    puffs.length = 0
    rot = x = 0
    emit()
  }

  resize()
  const ro = new ResizeObserver(resize)
  ro.observe(canvas)
  raf = requestAnimationFrame(frame)
  emit()

  return {
    aim(clientX) {
      const b = canvas.getBoundingClientRect()
      sim.aim((clientX - b.left - W / 2) / S)
    },
    nudge(dx) {
      sim.aim(sim.state.aimX + dx)
    },
    rotate(dir = 1) {
      sim.rotate(dir)
    },
    drop() {
      x = sim.state.aimX
      if (sim.drop()) emit()
    },
    restart: reset,
    destroy() {
      cancelAnimationFrame(raf)
      ro.disconnect()
    },
    sim: () => sim,
  }
}

export { LIVES }
