import { Box, Circle, Polygon, Settings, Vec2, World, type Body } from 'planck'
import { ITEMS, itemById, reach, type Item } from './items'

// La partie, sans dessin : un pouf, des objets qui tombent, une tour qui monte.
// 1 unité du moteur = 25 cm « pour de faux », pour des hauteurs qui parlent (une peluche fait une cinquantaine de cm).

export const CM = 25
export const BASE_W = 5 // largeur du pouf
export const FLOOR_Y = -2.7
export const LIVES = 3
const DT = 1 / 60
const AIM_GAP = 2.6 // espace entre le sommet et l'objet qu'on tient

export interface Piece {
  item: Item
  body: Body
  /** écrasement à l'atterrissage : 0 au repos */
  squash: number
  squashV: number
  fallen: boolean
  landed: boolean
}

export type SimEvent = { type: 'land'; piece: Piece; force: number } | { type: 'fall'; piece: Piece } | { type: 'settle'; height: number } | { type: 'bonus'; meters: number } | { type: 'over' }

export function createSim(rnd: () => number = Math.random) {
  Settings.velocityThreshold = 0.6
  const world = new World({ gravity: new Vec2(0, -16), allowSleep: true })
  const ground = world.createBody()
  ground.createFixture(new Box(30, 0.5, new Vec2(0, FLOOR_Y - 0.5), 0), { friction: 0.9 })
  const base = world.createBody()
  // dessus légèrement arrondi sur les bords, comme un vrai pouf
  const hw = BASE_W / 2
  base.createFixture(new Polygon([new Vec2(-hw, -0.35), new Vec2(hw, -0.35), new Vec2(hw, -0.1), new Vec2(hw - 0.12, 0), new Vec2(-hw + 0.12, 0), new Vec2(-hw, -0.1)]), { friction: 1 })
  base.createFixture(new Box(hw - 0.12, 1.1, new Vec2(0, -1.4), 0), { friction: 0.8 })

  const pieces: Piece[] = []
  const byBody = new Map<Body, Piece>()
  let events: SimEvent[] = []
  let height = 0 // sommet de la tour, en unités
  let lives = LIVES
  let placed = 0
  let meters = 0 // paliers d'un mètre déjà fêtés
  let phase: 'aim' | 'drop' | 'over' = 'aim'
  let calm = 0
  let waited = 0
  let bag: string[] = []
  let aimX = 0
  let aimRot = 0

  /** un sac mélangé : on voit de tout, et les objets vicieux arrivent après les premiers */
  const draw = (): Item => {
    if (!bag.length) {
      const first = placed === 0
      const pool = ITEMS.filter((i) => !first || i.level < 2).map((i) => i.id)
      if (!first) pool.push('coussin', 'livres') // un peu de répit
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(rnd() * (i + 1))
        ;[pool[i], pool[j]] = [pool[j], pool[i]]
      }
      if (first) pool.sort((a, b) => itemById(b).level - itemById(a).level) // on pioche par la fin : les faciles d'abord
      bag = pool
    }
    return itemById(bag.pop()!)
  }
  let current = draw()
  let next = draw()

  world.on('post-solve', (contact, impulse) => {
    const force = Math.max(...impulse.normalImpulses)
    if (force < 0.25) return
    for (const f of [contact.getFixtureA(), contact.getFixtureB()]) {
      const p = byBody.get(f.getBody())
      if (!p) continue
      const k = Math.min(1, force / (p.body.getMass() * 7))
      p.squashV = Math.max(p.squashV, k * 2.6 * p.item.soft)
      if (!p.landed) {
        p.landed = true
        events.push({ type: 'land', piece: p, force: k })
      }
    }
  })

  const top = (p: Piece) => {
    let y = -Infinity
    for (let f = p.body.getFixtureList(); f; f = f.getNext()) y = Math.max(y, f.getAABB(0).upperBound.y)
    return y
  }
  const measure = () => pieces.reduce((h, p) => (p.fallen || !p.landed ? h : Math.max(h, top(p))), 0)

  const aimY = () => Math.max(height, 0) + AIM_GAP + reach(current)
  const limit = () => 4.3 - reach(current) * 0.4

  return {
    pieces,
    get state() {
      return { phase, height, lives, placed, current, next, aimX, aimRot, aimY: aimY() }
    },
    aim(x: number) {
      aimX = Math.max(-limit(), Math.min(limit(), x))
    },
    rotate(dir = 1) {
      if (phase === 'aim') aimRot += (dir * Math.PI) / 4
    },
    drop(): boolean {
      if (phase !== 'aim') return false
      const body = world.createBody({ type: 'dynamic', position: new Vec2(aimX, aimY()), angle: -aimRot, angularDamping: current.spin + 1, linearDamping: 0.08, linearVelocity: new Vec2(0, -2) })
      for (const s of current.solids) {
        const shape = 'circle' in s ? new Circle(new Vec2(s.circle[0] / 100, -s.circle[1] / 100), s.circle[2] / 100) : new Polygon(s.poly.map(([x, y]) => new Vec2(x / 100, -y / 100)))
        body.createFixture(shape, { density: current.density, friction: Math.max(0.8, current.friction), restitution: current.soft ? 0.02 : 0.06, filterCategoryBits: 4, filterMaskBits: 1 | 4 })
      }
      const piece: Piece = { item: current, body, squash: 0, squashV: 0, fallen: false, landed: false }
      pieces.push(piece)
      byBody.set(body, piece)
      phase = 'drop'
      calm = waited = 0
      return true
    },
    /** avance d'un soixantième de seconde et rend ce qui s'est passé */
    step(): SimEvent[] {
      events = []
      world.step(DT, 8, 4)
      let moving = false
      for (const p of pieces) {
        // ressort de l'écrasement (dessin)
        p.squashV += (-p.squash * 190 - p.squashV * 15) * DT
        p.squash += p.squashV * DT
        const pos = p.body.getPosition()
        if (!p.fallen && pos.y < -0.75) {
          p.fallen = true
          // par terre, il ne touche plus que le sol et le pouf : pas question qu'il serve de marchepied
          for (let f = p.body.getFixtureList(); f; f = f.getNext()) f.setFilterData({ groupIndex: 0, categoryBits: 2, maskBits: 1 })
          if (phase !== 'over') {
            lives = Math.max(0, lives - 1)
            events.push({ type: 'fall', piece: p })
          }
        }
        if (!p.fallen && p.body.isAwake() && (p.body.getLinearVelocity().length() > 0.12 || Math.abs(p.body.getAngularVelocity()) > 0.16)) moving = true
      }
      if (phase === 'drop') {
        waited += DT
        calm = moving ? 0 : calm + DT
        if (lives === 0) {
          phase = 'over'
          events.push({ type: 'over' })
        } else if (calm > 0.25 || waited > 5) {
          const last = pieces[pieces.length - 1]
          if (!last.fallen) placed++
          height = measure()
          // chaque mètre gagné rend une étoile
          const m = Math.floor((height * CM) / 100)
          if (m > meters) {
            meters = m
            lives = Math.min(LIVES, lives + 1)
            events.push({ type: 'bonus', meters: m })
          }
          current = next
          next = draw()
          aimRot = 0
          phase = 'aim'
          events.push({ type: 'settle', height })
        }
      } else if (phase === 'aim' && lives === 0) {
        phase = 'over'
        events.push({ type: 'over' })
      }
      return events
    },
  }
}

export type Sim = ReturnType<typeof createSim>
