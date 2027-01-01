import { describe, expect, it } from 'vitest'
import { createSim, LIVES } from './sim'
import { ITEMS } from './items'

const seeded = (s: number) => () => (s = (s * 16807) % 2147483647) / 2147483647
const play = (sim: ReturnType<typeof createSim>, x: number) => {
  sim.aim(x)
  sim.drop()
  for (let i = 0; i < 600 && sim.state.phase === 'drop'; i++) sim.step()
}

describe('la tour de peluches', () => {
  it('un objet posé au milieu tient et la tour monte', () => {
    const sim = createSim(seeded(3))
    play(sim, 0)
    expect(sim.state.lives).toBe(LIVES)
    expect(sim.state.placed).toBe(1)
    expect(sim.state.height).toBeGreaterThan(0.3)
  })

  it('trois objets à côté : la partie est finie', () => {
    const sim = createSim(seeded(5))
    for (let i = 0; i < 3; i++) play(sim, 4.3)
    expect(sim.state.lives).toBe(0)
    expect(sim.state.phase).toBe('over')
    expect(sim.drop()).toBe(false)
  })

  it('on ne peut pas lâcher deux objets à la fois', () => {
    const sim = createSim(seeded(7))
    expect(sim.drop()).toBe(true)
    expect(sim.drop()).toBe(false)
  })

  it('chaque forme est valable pour la physique (convexe, 8 points au plus)', () => {
    for (const item of ITEMS)
      for (const s of item.solids) {
        if ('circle' in s) continue
        expect(s.poly.length, item.id).toBeLessThanOrEqual(8)
        const signs = s.poly.map(([x, y], i) => {
          const [x1, y1] = s.poly[(i + 1) % s.poly.length]
          const [x2, y2] = s.poly[(i + 2) % s.poly.length]
          return Math.sign((x1 - x) * (y2 - y1) - (y1 - y) * (x2 - x1))
        })
        expect(new Set(signs.filter(Boolean)).size, item.id).toBe(1)
      }
  })
})
