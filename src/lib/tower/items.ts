import { drawDeny } from '../deny'
import { drawJude } from '../jude'

// Les objets à empiler : leur dessin et leur forme « solide » pour la physique.
// Repère de chaque objet : centre en (0, 0), y vers le bas, 100 = un mètre du moteur physique.

export type Pt = [number, number]
export type Solid = { poly: Pt[] } | { circle: [number, number, number] }

export interface Item {
  id: string
  solids: Solid[]
  /** plus lourd = plus stable dessous, plus dangereux dessus */
  density: number
  friction: number
  /** freine ce qui roule (une pelote finit par s'arrêter) */
  spin: number
  /** moelleux : s'écrase un peu à l'atterrissage (dessin seulement) */
  soft: number
  /** 0 facile à poser, 2 difficile */
  level: 0 | 1 | 2
  draw: (g: CanvasRenderingContext2D) => void
}

const box = (w: number, h: number, x = 0, y = 0): Solid => ({ poly: [[x - w / 2, y - h / 2], [x + w / 2, y - h / 2], [x + w / 2, y + h / 2], [x - w / 2, y + h / 2]] })
const oval = (x: number, y: number, rx: number, ry: number, rot = 0, n = 8): Solid => ({
  poly: Array.from({ length: n }, (_, i): Pt => {
    const a = ((i + 0.5) / n) * Math.PI * 2
    const u = Math.cos(a) * rx
    const v = Math.sin(a) * ry
    return [x + u * Math.cos(rot) - v * Math.sin(rot), y + u * Math.sin(rot) + v * Math.cos(rot)]
  }),
})
const map = (s: Solid[], k: number, ox: number, oy: number): Solid[] =>
  s.map((q) => ('poly' in q ? { poly: q.poly.map(([x, y]): Pt => [(x - ox) * k, (y - oy) * k]) } : { circle: [(q.circle[0] - ox) * k, (q.circle[1] - oy) * k, q.circle[2] * k] }))

// ---------- petits outils de dessin ----------
const fill = (g: CanvasRenderingContext2D, c: string | CanvasGradient, path: () => void) => {
  g.fillStyle = c
  g.beginPath()
  path()
  g.fill()
}
const stroke = (g: CanvasRenderingContext2D, c: string, w: number, path: () => void) => {
  g.strokeStyle = c
  g.lineWidth = w
  g.lineCap = g.lineJoin = 'round'
  g.beginPath()
  path()
  g.stroke()
}
const star = (g: CanvasRenderingContext2D, x: number, y: number, R: number, r: number, n = 5, rot = -Math.PI / 2) => {
  for (let i = 0; i < n * 2; i++) {
    const a = rot + (i * Math.PI) / n
    const d = i % 2 ? r : R
    if (i) g.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d)
    else g.moveTo(x + Math.cos(a) * d, y + Math.sin(a) * d)
  }
  g.closePath()
}
/** petite bouille : deux yeux, un sourire, des joues */
const face = (g: CanvasRenderingContext2D, x: number, y: number, k: number, ink = '#3a2a22') => {
  fill(g, ink, () => {
    g.arc(x - 13 * k, y, 3.6 * k, 0, 7)
    g.arc(x + 13 * k, y, 3.6 * k, 0, 7)
  })
  stroke(g, ink, 2.6 * k, () => g.arc(x, y + 3 * k, 7 * k, 0.25, Math.PI - 0.25))
  fill(g, 'rgba(240,110,130,.45)', () => {
    g.ellipse(x - 23 * k, y + 8 * k, 6 * k, 4 * k, 0, 0, 7)
    g.closePath()
    g.ellipse(x + 23 * k, y + 8 * k, 6 * k, 4 * k, 0, 0, 7)
  })
}

const DENY_K = 1.32
const JUDE_K = 0.86

const starPts = (R: number, r: number): Pt[] =>
  Array.from({ length: 10 }, (_, i): Pt => {
    const a = -Math.PI / 2 + (i * Math.PI) / 5
    const d = i % 2 ? r : R
    return [Math.cos(a) * d, Math.sin(a) * d]
  })
const STAR = starPts(80, 46)

/** croissant : des quartiers entre l'arc extérieur et l'arc intérieur */
const MOON = (() => {
  const out = (t: number): Pt => [Math.cos(t) * 78 - 14, Math.sin(t) * 78]
  const inn = (t: number): Pt => {
    const [x, y] = out(t)
    const k = 1 - Math.pow(Math.abs(t - Math.PI) / 2.05, 2)
    return [x + 52 * k, y * (1 - 0.18 * k)]
  }
  const n = 6
  const t = (i: number) => Math.PI - 1.95 + (i / n) * 3.9
  return { out, inn, t, n }
})()

export const ITEMS: Item[] = [
  {
    id: 'coussin',
    solids: [{ poly: [[-86, -22], [-70, -36], [70, -36], [86, -22], [86, 22], [70, 36], [-70, 36], [-86, 22]] }],
    density: 0.7,
    friction: 1,
    spin: 1.5,
    soft: 1,
    level: 0,
    draw(g) {
      const shape = () => {
        g.moveTo(-90, -34)
        g.quadraticCurveTo(0, -42, 90, -34)
        g.quadraticCurveTo(82, 0, 90, 34)
        g.quadraticCurveTo(0, 42, -90, 34)
        g.quadraticCurveTo(-82, 0, -90, -34)
      }
      fill(g, '#2e5bff', shape)
      g.save()
      g.beginPath()
      shape()
      g.clip()
      fill(g, 'rgba(10,20,80,.28)', () => g.ellipse(0, 44, 100, 26, 0, 0, 7))
      for (const [x, y, r] of [[-56, -10, 9], [-18, 14, 7], [20, -14, 10], [58, 8, 8], [-38, 22, 4], [44, -22, 4], [2, -2, 3]]) fill(g, '#dfe7ff', () => star(g, x, y, r, r * 0.3, 4))
      g.restore()
      stroke(g, 'rgba(190,207,255,.55)', 2.5, shape)
    },
  },
  {
    id: 'livres',
    solids: [box(150, 32, 0, 15), box(132, 28, -4, -15)],
    density: 1.5,
    friction: 0.75,
    spin: 0.4,
    soft: 0,
    level: 0,
    draw(g) {
      const book = (x: number, y: number, w: number, h: number, c: string, dark: string) => {
        fill(g, c, () => g.roundRect(x - w / 2, y - h / 2, w, h, 5))
        fill(g, '#f3ead6', () => g.rect(x - w / 2 + 9, y - h / 2 + 5, w - 9, h - 10))
        for (let i = 1; i < 4; i++) stroke(g, 'rgba(120,100,70,.35)', 1, () => (g.moveTo(x - w / 2 + 10, y - h / 2 + 5 + (i * (h - 10)) / 4), g.lineTo(x + w / 2, y - h / 2 + 5 + (i * (h - 10)) / 4)))
        fill(g, dark, () => g.roundRect(x - w / 2, y - h / 2, 14, h, [5, 0, 0, 5]))
      }
      book(0, 15, 150, 32, '#b8323a', '#8a2029')
      book(-4, -15, 132, 28, '#3f8a6a', '#2c664d')
    },
  },
  {
    id: 'cadeau',
    solids: [box(96, 92)],
    density: 0.9,
    friction: 0.7,
    spin: 0.4,
    soft: 0,
    level: 0,
    draw(g) {
      fill(g, '#e9668a', () => g.roundRect(-48, -46, 96, 92, 6))
      fill(g, '#d14c72', () => g.roundRect(-48, -46, 96, 24, [6, 6, 0, 0]))
      fill(g, '#ffe9b8', () => g.rect(-9, -46, 18, 92))
      fill(g, '#ffe9b8', () => g.rect(-48, 4, 96, 16))
      // nœud, dessiné à plat pour garder un dessus bien droit
      fill(g, '#ffd98a', () => {
        g.ellipse(-16, 12, 18, 10, 0.5, 0, 7)
        g.closePath()
        g.ellipse(16, 12, 18, 10, -0.5, 0, 7)
      })
      fill(g, '#f2bd58', () => g.arc(0, 12, 8, 0, 7))
    },
  },
  {
    id: 'tableau',
    solids: [box(146, 104)],
    density: 0.8,
    friction: 0.65,
    spin: 0.4,
    soft: 0,
    level: 0,
    draw(g) {
      fill(g, '#c9a04a', () => g.roundRect(-73, -52, 146, 104, 4))
      fill(g, '#a27c30', () => g.rect(-62, -41, 124, 82))
      const w = g.createLinearGradient(0, -38, 0, 38)
      w.addColorStop(0, '#9db7ec')
      w.addColorStop(1, '#4d6bb0')
      fill(g, w, () => g.rect(-58, -37, 116, 74))
      // un étang, quelques nénuphars : des touches posées à la main
      for (let i = 0; i < 26; i++) stroke(g, ['#7d9be0', '#b9a8e6', '#5f86c8', '#86b6b0'][i % 4], 3.5, () => {
        const x = -50 + ((i * 37) % 96)
        const y = -30 + ((i * 23) % 62)
        g.moveTo(x, y)
        g.lineTo(x + 9, y + 1)
      })
      for (const [x, y, c] of [[-30, 12, '#f2a6c8'], [8, -6, '#fff3f8'], [34, 20, '#f2a6c8'], [-6, 26, '#ffffff'], [-42, -12, '#fbd3e6']] as const) {
        fill(g, '#3f8a5a', () => g.ellipse(x, y + 4, 13, 5, 0, 0, 7))
        fill(g, c, () => g.ellipse(x, y, 6, 4.5, 0, 0, 7))
      }
    },
  },
  {
    id: 'tasse',
    solids: [{ poly: [[-42, -42], [42, -42], [36, 42], [-36, 42]] }, box(20, 40, 50, 0)],
    density: 1.1,
    friction: 0.65,
    spin: 0.4,
    soft: 0,
    level: 1,
    draw(g) {
      stroke(g, '#dfe7ff', 11, () => g.ellipse(42, 0, 15, 19, 0, -1.5, 1.5))
      fill(g, '#f4f6ff', () => {
        g.moveTo(-42, -42)
        g.lineTo(42, -42)
        g.lineTo(38, 30)
        g.quadraticCurveTo(36, 42, 24, 42)
        g.lineTo(-24, 42)
        g.quadraticCurveTo(-36, 42, -38, 30)
        g.closePath()
      })
      fill(g, '#cdd8f6', () => g.rect(-42, -42, 84, 9))
      fill(g, '#2e5bff', () => star(g, 0, 4, 21, 6, 4))
    },
  },
  {
    id: 'deny',
    solids: map(
      [
        { poly: [[47, 34], [54, 20], [68, 16], [80, 21], [91, 32], [87, 42], [72, 49], [54, 46]] },
        { poly: [[54, 46], [73, 47], [82, 80], [85, 112], [80, 138], [48, 138], [42, 104], [45, 72]] },
        { poly: [[47, 136], [84, 136], [87, 151], [47, 151]] },
      ],
      DENY_K,
      66,
      86,
    ),
    density: 0.75,
    friction: 0.9,
    spin: 1.2,
    soft: 0.8,
    level: 1,
    draw(g) {
      g.scale(DENY_K, DENY_K)
      g.translate(-66, -86)
      drawDeny(g, 'stand', 0)
    },
  },
  {
    id: 'jude',
    solids: map(
      [
        oval(100, 76, 47, 43),
        oval(100, 168, 52, 58),
        { poly: [[49, 214], [151, 214], [150, 232], [138, 247], [62, 247], [50, 232]] },
        { circle: [64, 40, 17] },
        { circle: [136, 40, 17] },
        oval(52, 158, 16, 34, 0.42, 6),
        oval(148, 158, 16, 34, -0.42, 6),
      ],
      JUDE_K,
      100,
      140,
    ),
    density: 0.85,
    friction: 0.9,
    spin: 1.2,
    soft: 0.8,
    level: 1,
    draw(g) {
      g.scale(JUDE_K, JUDE_K)
      g.translate(-100, -140)
      drawJude(g, [], 0)
    },
  },
  {
    id: 'berline',
    solids: [
      { poly: [[-98, -4], [-92, -12], [88, -8], [98, 4], [97, 16], [-96, 16]] },
      { poly: [[-72, -11], [-34, -34], [14, -34], [48, -10]] },
      { circle: [-60, 17, 15] },
      { circle: [60, 17, 15] },
    ],
    density: 1.3,
    friction: 0.8,
    spin: 1,
    soft: 0,
    level: 1,
    draw(g) {
      const body = g.createLinearGradient(0, -34, 0, 18)
      body.addColorStop(0, '#39425c')
      body.addColorStop(0.55, '#1a1f2e')
      body.addColorStop(1, '#0d1019')
      fill(g, body, () => {
        g.moveTo(-98, 12)
        g.quadraticCurveTo(-101, -8, -90, -12)
        g.lineTo(-72, -13)
        g.quadraticCurveTo(-48, -35, -26, -35)
        g.lineTo(6, -35)
        g.quadraticCurveTo(28, -33, 48, -12)
        g.quadraticCurveTo(86, -10, 97, 2)
        g.quadraticCurveTo(101, 14, 94, 18)
        g.lineTo(-92, 18)
        g.quadraticCurveTo(-98, 18, -98, 12)
      })
      fill(g, '#8fa6d8', () => {
        g.moveTo(-62, -13)
        g.quadraticCurveTo(-44, -30, -26, -30)
        g.lineTo(-12, -30)
        g.lineTo(-12, -13)
        g.closePath()
        g.moveTo(-6, -13)
        g.lineTo(-6, -30)
        g.lineTo(6, -30)
        g.quadraticCurveTo(22, -28, 38, -13)
        g.closePath()
      })
      stroke(g, '#7f8db4', 1.8, () => (g.moveTo(-90, -5), g.lineTo(88, -2)))
      fill(g, '#eef3ff', () => g.ellipse(91, 1, 6, 3.4, 0.4, 0, 7))
      fill(g, '#ff3a44', () => g.roundRect(-99, -9, 6, 12, 2))
      for (const x of [-60, 60]) {
        fill(g, '#0a0b10', () => g.arc(x, 17, 15, 0, 7))
        fill(g, '#c3cbe0', () => g.arc(x, 17, 9, 0, 7))
        for (let i = 0; i < 5; i++) stroke(g, '#4a5268', 2, () => (g.moveTo(x, 17), g.lineTo(x + Math.cos(i * 1.257) * 8, 17 + Math.sin(i * 1.257) * 8)))
      }
    },
  },
  {
    id: 'etoile',
    solids: [
      ...[0, 2, 4, 6, 8].map((i): Solid => ({ poly: [STAR[i], STAR[(i + 1) % 10], STAR[(i + 9) % 10]] })),
      { poly: [1, 3, 5, 7, 9].map((i) => STAR[i]) },
    ],
    density: 0.6,
    friction: 1,
    spin: 1.5,
    soft: 0.9,
    level: 1,
    draw(g) {
      g.lineJoin = 'round'
      stroke(g, '#ffd98a', 10, () => star(g, 0, 0, 74, 42))
      fill(g, '#ffd98a', () => star(g, 0, 0, 74, 42))
      stroke(g, 'rgba(190,130,30,.5)', 2, () => star(g, 0, 0, 62, 35))
      face(g, 0, -2, 1)
    },
  },
  {
    id: 'cactus',
    solids: [oval(0, -18, 25, 62), { poly: [[-38, 34], [38, 34], [30, 80], [-30, 80]] }, box(26, 36, -38, -18), box(26, 36, 38, -34)],
    density: 0.85,
    friction: 0.8,
    spin: 0.8,
    soft: 0.6,
    level: 1,
    draw(g) {
      stroke(g, '#3f9a62', 24, () => (g.moveTo(-38, -24), g.quadraticCurveTo(-38, 4, -8, 4)))
      stroke(g, '#3f9a62', 24, () => (g.moveTo(38, -40), g.quadraticCurveTo(38, -12, 8, -12)))
      fill(g, '#4cae70', () => g.roundRect(-25, -80, 50, 122, 25))
      for (const x of [-10, 4, 16]) stroke(g, 'rgba(20,80,50,.35)', 2.2, () => (g.moveTo(x, -64), g.lineTo(x, 30)))
      fill(g, '#f58fb0', () => star(g, 0, -76, 13, 6, 5))
      fill(g, '#c2693f', () => {
        g.moveTo(-38, 34)
        g.lineTo(38, 34)
        g.lineTo(30, 80)
        g.lineTo(-30, 80)
        g.closePath()
      })
      fill(g, '#d98258', () => g.roundRect(-41, 30, 82, 13, 4))
      face(g, 0, -30, 0.8, '#1f4a33')
    },
  },
  {
    id: 'patin',
    solids: [
      { poly: [[-44, -72], [10, -72], [14, -6], [-46, -6]] },
      { poly: [[-50, -8], [14, -10], [52, 6], [66, 24], [66, 38], [-50, 38]] },
      box(122, 8, 8, 66),
      box(10, 26, -30, 50),
      box(10, 26, 38, 50),
    ],
    density: 1,
    friction: 0.6,
    spin: 0.5,
    soft: 0,
    level: 2,
    draw(g) {
      fill(g, '#c6d0e6', () => {
        g.rect(-35, 36, 10, 28)
        g.rect(33, 36, 10, 28)
      })
      stroke(g, '#e6ecfa', 8, () => (g.moveTo(-50, 66), g.lineTo(58, 66), g.quadraticCurveTo(69, 66, 68, 56)))
      fill(g, '#f7f8ff', () => {
        g.moveTo(-44, -72)
        g.lineTo(10, -72)
        g.quadraticCurveTo(10, -26, 18, -10)
        g.quadraticCurveTo(66, 2, 66, 32)
        g.lineTo(-50, 32)
        g.quadraticCurveTo(-52, -10, -44, -72)
      })
      fill(g, '#5a4636', () => g.roundRect(-52, 28, 120, 11, 4))
      for (let i = 0; i < 5; i++) stroke(g, '#2e5bff', 3.4, () => (g.moveTo(-4 + i * 3, -58 + i * 14), g.lineTo(14 + i * 5, -62 + i * 14)))
      fill(g, '#2e5bff', () => {
        g.ellipse(4, -70, 12, 6, 0.5, 0, 7)
        g.closePath()
        g.ellipse(22, -70, 12, 6, -0.5, 0, 7)
      })
    },
  },
  {
    id: 'lune',
    solids: Array.from({ length: MOON.n }, (_, i): Solid => ({ poly: [MOON.out(MOON.t(i)), MOON.out(MOON.t(i + 1)), MOON.inn(MOON.t(i + 1)), MOON.inn(MOON.t(i))] })),
    density: 0.65,
    friction: 1,
    spin: 1.6,
    soft: 0.9,
    level: 2,
    draw(g) {
      const shape = () => {
        for (let i = 0; i <= 24; i++) {
          const p = MOON.out(MOON.t((i / 24) * MOON.n))
          if (i) g.lineTo(...p)
          else g.moveTo(...p)
        }
        for (let i = 24; i >= 0; i--) g.lineTo(...MOON.inn(MOON.t((i / 24) * MOON.n)))
        g.closePath()
      }
      stroke(g, '#dfe7ff', 7, shape)
      fill(g, '#dfe7ff', shape)
      fill(g, 'rgba(130,150,210,.35)', () => {
        g.arc(-72, -24, 7, 0, 7)
        g.closePath()
        g.arc(-62, 38, 5, 0, 7)
      })
      face(g, -62, 2, 0.62)
    },
  },
  {
    id: 'pelote',
    solids: [{ circle: [0, 0, 47] }],
    density: 0.55,
    friction: 1,
    spin: 5,
    soft: 1,
    level: 2,
    draw(g) {
      fill(g, '#8f7ae0', () => g.arc(0, 0, 47, 0, 7))
      g.save()
      g.beginPath()
      g.arc(0, 0, 47, 0, 7)
      g.clip()
      for (let k = 0; k < 3; k++)
        for (let i = -4; i <= 4; i++) {
          g.save()
          g.rotate(k * 1.1 + 0.3)
          stroke(g, k % 2 ? 'rgba(190,172,255,.75)' : 'rgba(84,66,170,.55)', 3, () => g.ellipse(0, i * 11 * (k === 1 ? 0.6 : 1), 50, 20, 0, Math.PI, 0))
          g.restore()
        }
      g.restore()
    },
  },
]

export const itemById = (id: string) => ITEMS.find((i) => i.id === id)!

/** rayon qui englobe l'objet (en mètres du moteur) */
export function reach(item: Item): number {
  let r = 0
  for (const s of item.solids) {
    if ('circle' in s) r = Math.max(r, Math.hypot(s.circle[0], s.circle[1]) + s.circle[2])
    else for (const [x, y] of s.poly) r = Math.max(r, Math.hypot(x, y))
  }
  return r / 100
}
