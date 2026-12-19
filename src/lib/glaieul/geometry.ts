// Forme du glaïeul : une longue tige, des feuilles en épée et une dizaine de fleurs en entonnoir
// empilées le long de l'épi, qui s'ouvrent de bas en haut. Chaque pétale est couvert de petits
// morceaux de texte (les raisons du bocal). Même format de données que la fleur « je t'aime »,
// pour réutiliser son shader (MIT, voir src/lib/rose/LICENSE).
import * as THREE from 'three'
import type { FragmentEntry } from './reasonAtlas'

export const PART_PETAL = 0
export const PART_SEPAL = 1
export const PART_STEM = 2
export const PART_LEAF = 3

export interface Buffers {
  count: number
  uvRect: Float32Array
  scatterPosScale: Float32Array
  budPosAspect: Float32Array
  budRot: Float32Array
  bloomPosLayer: Float32Array
  bloomRot: Float32Array
  colorPart: Float32Array
  budColorSeed: Float32Array
  timing: Float32Array
}

export interface PetalMeta {
  floret: number
  outer: boolean
  pos: THREE.Vector3
  normal: THREE.Vector3
}

export interface GlaieulGeometry {
  base: Buffers
  petals: Buffers
  /** Un point au milieu de chaque pétale extérieur, pour y poser la raison mise en avant */
  spots: PetalMeta[]
  florets: { center: THREE.Vector3; axis: THREE.Vector3; size: number; delay: number }[]
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

function rng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function makeBuffers(count: number): Buffers {
  return {
    count,
    uvRect: new Float32Array(count * 4),
    scatterPosScale: new Float32Array(count * 4),
    budPosAspect: new Float32Array(count * 4),
    budRot: new Float32Array(count * 4),
    bloomPosLayer: new Float32Array(count * 4),
    bloomRot: new Float32Array(count * 4),
    colorPart: new Float32Array(count * 4),
    budColorSeed: new Float32Array(count * 4),
    timing: new Float32Array(count * 2),
  }
}

type Eval = (u: number, v: number, out: THREE.Vector3) => THREE.Vector3

/** Position + orientation d'un petit texte posé sur une surface (le texte suit la largeur du pétale). */
function frame(f: Eval, u: number, v: number, pos: THREE.Vector3, quat: THREE.Quaternion, normalOut?: THREE.Vector3, alongV = false) {
  const e = 0.004
  f(u, v, pos)
  const tu = f(u + e, v, new THREE.Vector3()).sub(pos)
  const tv = f(u, v + e, new THREE.Vector3()).sub(pos)
  if (tu.lengthSq() < 1e-10) tu.set(1, 0, 0)
  if (tv.lengthSq() < 1e-10) tv.set(0, 1, 0)
  tu.normalize()
  tv.normalize()
  const n = new THREE.Vector3().crossVectors(tu, tv).normalize()
  const x = alongV ? tv : tu
  const y = new THREE.Vector3().crossVectors(n, x).normalize()
  quat.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, n))
  if (normalOut) normalOut.copy(n)
}

// Palette bleu électrique
const C = {
  throat: new THREE.Color('#e4ecff'),
  deep: new THREE.Color('#0f2088'),
  mid: new THREE.Color('#2450f5'),
  bright: new THREE.Color('#2e5bff'),
  edge: new THREE.Color('#7da2ff'),
  rim: new THREE.Color('#d3dfff'),
  white: new THREE.Color('#f2f6ff'),
  budDeep: new THREE.Color('#0c1c8c'),
  budMid: new THREE.Color('#3a6bff'),
  budLight: new THREE.Color('#82a4ff'),
  green1: new THREE.Color('#065f46'),
  green2: new THREE.Color('#10b981'),
  green3: new THREE.Color('#6ee7b7'),
}

export const STEM_BOTTOM = -3.8
export const STEM_TOP = 3.3

export function buildGlaieul(entries: FragmentEntry[]): GlaieulGeometry {
  const rand = rng(1989)
  const n = Math.max(1, entries.length)
  let pick = 0
  // Les morceaux se suivent dans l'ordre des raisons, en boucle, pour que les phrases se lisent sur les pétales
  const nextEntry = () => entries[pick++ % n]

  const stem = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, STEM_BOTTOM, 0),
    new THREE.Vector3(0.06, -2.0, 0.02),
    new THREE.Vector3(0.02, 0, 0.05),
    new THREE.Vector3(-0.05, 1.7, 0.03),
    new THREE.Vector3(-0.03, STEM_TOP, 0),
  ])
  const stemAt = (y: number) => stem.getPoint(clamp((y - STEM_BOTTOM) / (STEM_TOP - STEM_BOTTOM), 0, 1))

  type Item = {
    e: FragmentEntry
    q: number
    bud: THREE.Vector3
    qBud: THREE.Quaternion
    bloom: THREE.Vector3
    qBloom: THREE.Quaternion
    col: THREE.Color
    budCol: THREE.Color
    layer: number
    g: number
    b: number
    part: number
  }
  const petalItems: Item[] = []
  const baseItems: Item[] = []
  const spots: PetalMeta[] = []
  const florets: GlaieulGeometry['florets'] = []

  // ---------- Les fleurs de l'épi ----------
  const NF = 8
  for (let i = 0; i < NF; i++) {
    const t = i / (NF - 1)
    const y = lerp(-0.95, 2.95, Math.pow(t, 0.92))
    const side = i % 2 === 0 ? -1 : 1
    const phi = side * (0.72 + 0.1 * rand()) + (rand() - 0.5) * 0.1
    const horiz = new THREE.Vector3(Math.sin(phi), 0, Math.cos(phi))
    const axis = new THREE.Vector3(horiz.x * 0.95, 0.22 + 0.3 * t, horiz.z * 0.95).normalize()
    const sc = lerp(1.0, 0.4, Math.pow(t, 1.15))
    const center = stemAt(y).addScaledVector(horiz, 0.06 + 0.1 * sc)
    const delay = i < NF - 2 ? lerp(0, 0.7, t / ((NF - 3) / (NF - 1))) : i === NF - 2 ? 0.86 : 0.97
    florets.push({ center: center.clone(), axis: axis.clone(), size: sc, delay })

    // Base orthonormée autour de l'axe de la fleur
    const ref = Math.abs(axis.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)
    const b1 = new THREE.Vector3().crossVectors(axis, ref).normalize()
    const b2 = new THREE.Vector3().crossVectors(axis, b1).normalize()

    for (let k = 0; k < 6; k++) {
      const outer = k % 2 === 0
      const ang = (k / 6) * Math.PI * 2 + (rand() - 0.5) * 0.12 + (side > 0 ? 0.3 : -0.3)
      const R = b1.clone().multiplyScalar(Math.cos(ang)).addScaledVector(b2, Math.sin(ang))
      const T = new THREE.Vector3().crossVectors(axis, R).normalize()
      const L = (outer ? 0.8 : 0.72) * sc
      const W = (outer ? 0.5 : 0.42) * sc
      const thetaOpen = (outer ? 1.02 : 0.86) + (rand() - 0.5) * 0.1
      const curl = outer ? 0.6 : 0.45
      const ruffle = 0.03 * sc
      const seed = rand() * 6.28

      const make =
        (open: boolean): Eval =>
        (u, v, out) => {
          const th = open ? thetaOpen * (0.32 + 0.68 * v) + curl * v * v : 0.05 + 0.08 * v
          const len = open ? L : L * 0.78
          const s = v * len
          const shape = Math.sin(Math.PI * Math.pow(clamp(v, 0, 1), 0.78))
          const hw = 0.5 * W * shape * (open ? 1 : 0.5)
          const ct = Math.cos(th)
          const st = Math.sin(th)
          const N = axis.clone().multiplyScalar(-st).addScaledVector(R, ct)
          out
            .copy(center)
            .addScaledVector(axis, s * ct)
            .addScaledVector(R, s * st + (open ? 0 : 0.012))
            .addScaledVector(T, u * hw)
            .addScaledVector(N, -(open ? 0.32 : 0.9) * hw * u * u)
          if (open) out.addScaledVector(N, ruffle * Math.sin(u * 7 + v * 5 + seed) * v * v)
          return out
        }
      const fBud = make(false)
      const fBloom = make(true)

      const add = (u: number, v: number, rim: boolean) => {
        const pB = new THREE.Vector3()
        const qB = new THREE.Quaternion()
        const p = new THREE.Vector3()
        const q = new THREE.Quaternion()
        frame(fBud, u, v, pB, qB)
        frame(fBloom, u, v, p, q)
        const edge = rim ? 1 : smooth(0.6, 1, v) * (0.5 + 0.5 * Math.abs(u))
        const col = new THREE.Color()
          .copy(C.throat)
          .lerp(C.deep, smooth(0.03, 0.14, v) * 0.7)
          .lerp(C.mid, smooth(0.1, 0.32, v))
          .lerp(outer ? C.bright : C.edge, smooth(0.4, 0.85, v) * 0.6)
          .lerp(C.edge, edge * 0.55)
        // Trait clair au centre des pétales intérieurs, comme les vrais glaïeuls
        if (!outer && Math.abs(u) < 0.16 && v > 0.15 && v < 0.55) col.lerp(C.white, 0.45)
        if (rim) col.lerp(C.rim, 0.45)
        const budCol = new THREE.Color().copy(C.budDeep).lerp(C.budMid, 0.3 + 0.6 * v).lerp(C.budLight, edge * 0.6)
        petalItems.push({
          e: nextEntry(),
          q: lerp(0.026, 0.04, sc) * (rim ? 0.8 : 0.85 + 0.3 * rand()),
          bud: pB,
          qBud: qB,
          bloom: p,
          qBloom: q,
          col,
          budCol,
          layer: outer ? 1 : 0.62,
          g: clamp(lerp(0.05, 0.8, rand()) * 0.6 + t * 0.25, 0, 0.85),
          b: delay,
          part: PART_PETAL,
        })
      }

      // Remplissage : plus de mots là où le pétale est large
      const rows = 13
      const density = Math.round((outer ? 10 : 9) * Math.pow(sc, 0.8))
      for (let r = 0; r < rows; r++) {
        const v = (r + 0.5 + (rand() - 0.5) * 0.6) / rows
        const shape = Math.sin(Math.PI * Math.pow(clamp(v, 0, 1), 0.78))
        const count = Math.max(1, Math.round(density * shape))
        for (let c = 0; c < count; c++) {
          const u = count === 1 ? 0 : lerp(-0.9, 0.9, (c + 0.5 + (rand() - 0.5) * 0.5) / count)
          add(clamp(u, -0.95, 0.95), clamp(v, 0.03, 0.97), false)
        }
      }
      // Contour lumineux
      const rimN = Math.round(18 * sc) + 6
      for (let r = 0; r < rimN; r++) {
        const f = r / (rimN - 1)
        const v = lerp(0.25, 0.97, Math.sin(f * Math.PI))
        add(f < 0.5 ? -0.97 : 0.97, v, true)
      }

      if (outer) {
        const pos = new THREE.Vector3()
        const nrm = new THREE.Vector3()
        frame(fBloom, 0, 0.62, pos, new THREE.Quaternion(), nrm)
        spots.push({ floret: i, outer, pos, normal: nrm })
      }
    }

    // Deux bractées vertes qui enveloppent la base de chaque fleur
    for (let s = 0; s < 2; s++) {
      const R = b1.clone().multiplyScalar(s ? 1 : -1)
      const T = new THREE.Vector3().crossVectors(axis, R).normalize()
      const L = 0.36 * sc + 0.08
      const f: Eval = (u, v, out) =>
        out
          .copy(center)
          .addScaledVector(axis, -0.06 + v * L * 0.9)
          .addScaledVector(R, 0.03 + v * L * 0.22)
          .addScaledVector(T, u * 0.07 * sc * Math.sin(Math.PI * Math.pow(v, 0.7)))
      for (let k = 0; k < 26; k++) {
        const u = (rand() - 0.5) * 1.8
        const v = 0.05 + rand() * 0.9
        const p = new THREE.Vector3()
        const q = new THREE.Quaternion()
        frame(f, u, v, p, q)
        baseItems.push({
          e: nextEntry(),
          q: 0.032,
          bud: p,
          qBud: q,
          bloom: p.clone(),
          qBloom: q.clone(),
          col: new THREE.Color().copy(C.green1).lerp(C.green2, v),
          budCol: new THREE.Color().copy(C.green1).lerp(C.green2, v),
          layer: 0.3,
          g: lerp(0.5, 1.15, t),
          b: delay,
          part: PART_SEPAL,
        })
      }
    }
  }

  // ---------- La tige ----------
  const STEM_N = 700
  for (let k = 0; k < STEM_N; k++) {
    const s = k / STEM_N
    const p = stem.getPoint(s)
    const tan = stem.getTangent(s).normalize()
    const a = rand() * Math.PI * 2
    const ref = new THREE.Vector3(1, 0, 0)
    const nx = new THREE.Vector3().crossVectors(tan, ref).normalize()
    const nz = new THREE.Vector3().crossVectors(tan, nx).normalize()
    const rad = lerp(0.06, 0.035, s)
    const nrm = nx.clone().multiplyScalar(Math.cos(a)).addScaledVector(nz, Math.sin(a))
    const pos = p.clone().addScaledVector(nrm, rad)
    // Le texte court le long de la tige
    const xAxis = tan.clone()
    const zAxis = nrm.clone()
    const yAxis = new THREE.Vector3().crossVectors(zAxis, xAxis).normalize()
    const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis))
    const col = new THREE.Color().copy(C.green1).lerp(C.green2, 0.35 + 0.4 * rand())
    baseItems.push({ e: nextEntry(), q: 0.03, bud: pos, qBud: q, bloom: pos.clone(), qBloom: q.clone(), col, budCol: col, layer: 0.2, g: 0.38 + 0.77 * s, b: 0, part: PART_STEM })
  }

  // ---------- Trois feuilles en épée ----------
  const leaves = [
    { lean: 0.55, tw: 0.08, len: 3.6, w: 0.3, az: 1.1 },
    { lean: 0.5, tw: -0.08, len: 3.1, w: 0.28, az: -1.2 },
    { lean: 0.35, tw: 0.05, len: 2.5, w: 0.24, az: 2.7 },
  ]
  leaves.forEach((lf, li) => {
    const out = new THREE.Vector3(Math.sin(lf.az), 0, Math.cos(lf.az))
    const T = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), out).normalize()
    const base = new THREE.Vector3(0, STEM_BOTTOM + 0.05, 0).addScaledVector(out, 0.05)
    const f: Eval = (u, v, o) => {
      const hw = lf.w * 0.5 * Math.sin(Math.PI * Math.pow(clamp(v, 0, 1), 0.55)) * (1 - 0.25 * v)
      return o
        .copy(base)
        .add(new THREE.Vector3(0, v * lf.len, 0))
        .addScaledVector(out, lf.lean * v * v * 1.6 + 0.04)
        .addScaledVector(T, u * hw + lf.tw * v)
        .addScaledVector(out, -0.05 * u * u)
    }
    const N = Math.round(300 * (lf.len / 3.6))
    for (let k = 0; k < N; k++) {
      const v = Math.pow(rand(), 0.85) * 0.97 + 0.02
      const u = (rand() - 0.5) * 1.9
      const p = new THREE.Vector3()
      const q = new THREE.Quaternion()
      frame(f, u, v, p, q, undefined, true)
      const col = new THREE.Color().copy(C.green1).lerp(C.green2, 0.3 + 0.5 * v).lerp(C.green3, Math.abs(u) > 0.85 ? 0.4 : 0)
      baseItems.push({ e: nextEntry(), q: 0.03, bud: p, qBud: q, bloom: p.clone(), qBloom: q.clone(), col, budCol: col, layer: 0.25, g: 0.5 + 0.55 * v + li * 0.03, b: 0, part: PART_LEAF })
    }
  })

  const pack = (items: Item[]) => {
    const buf = makeBuffers(items.length)
    items.forEach((it, i) => {
      buf.uvRect.set(it.e.uvRect, i * 4)
      // Point de départ : les mots arrivent de partout autour de la fleur
      const ang = Math.atan2(it.bud.z, it.bud.x) + (rand() - 0.5) * 2.6
      const rad = lerp(3.5, 13, Math.pow(rand(), 0.7))
      buf.scatterPosScale.set([Math.cos(ang) * rad * 1.3, it.bud.y * 0.7 + (rand() - 0.5) * 5, Math.sin(ang) * rad * 0.95, it.q], i * 4)
      buf.budPosAspect.set([it.bud.x, it.bud.y, it.bud.z, it.e.aspect], i * 4)
      buf.budRot.set([it.qBud.x, it.qBud.y, it.qBud.z, it.qBud.w], i * 4)
      buf.bloomPosLayer.set([it.bloom.x, it.bloom.y, it.bloom.z, it.layer], i * 4)
      buf.bloomRot.set([it.qBloom.x, it.qBloom.y, it.qBloom.z, it.qBloom.w], i * 4)
      buf.colorPart.set([it.col.r, it.col.g, it.col.b, it.part], i * 4)
      buf.budColorSeed.set([it.budCol.r, it.budCol.g, it.budCol.b, rand()], i * 4)
      buf.timing.set([it.g, it.b], i * 2)
    })
    return buf
  }

  return { base: pack(baseItems), petals: pack(petalItems), spots, florets }
}
