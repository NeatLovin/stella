// Forme du nymphéa (le nénuphar de Monet) : trois couronnes de pétales pointus qui s'ouvrent à plat
// sur l'eau, un cœur doré, et des feuilles rondes échancrées qui flottent autour.
// Chaque pétale et chaque feuille est couvert de petits morceaux de texte (vos souvenirs).
// Même format de données que la fleur « je t'aime », pour réutiliser son shader (MIT, voir src/lib/rose/LICENSE).
import * as THREE from 'three'
import { PART_LEAF, PART_PETAL, PART_SEPAL, type Buffers } from '../glaieul/geometry'
import type { FragmentEntry } from '../glaieul/reasonAtlas'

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

function frame(f: Eval, u: number, v: number, pos: THREE.Vector3, quat: THREE.Quaternion, alongV = false) {
  const e = 0.004
  f(u, v, pos)
  const tu = f(u + e, v, new THREE.Vector3()).sub(pos)
  const tv = f(u, v + e, new THREE.Vector3()).sub(pos)
  if (tu.lengthSq() < 1e-10) tu.set(1, 0, 0)
  if (tv.lengthSq() < 1e-10) tv.set(0, 0, 1)
  tu.normalize()
  tv.normalize()
  let n = new THREE.Vector3().crossVectors(tu, tv).normalize()
  // Le texte se lit depuis le dessus (la caméra regarde le bassin d'en haut)
  if (n.y < 0) n = n.negate()
  const x = alongV ? tv : tu
  const y = new THREE.Vector3().crossVectors(n, x).normalize()
  const xx = new THREE.Vector3().crossVectors(y, n).normalize()
  quat.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xx, y, n))
}

// Palette des Nymphéas : blancs rosés, roses et lilas pour la fleur, verts d'eau pour les feuilles
const C = {
  heart: new THREE.Color('#ffd36b'),
  white: new THREE.Color('#eadcf0'),
  blush: new THREE.Color('#e3a0c2'),
  pink: new THREE.Color('#c95b93'),
  lilac: new THREE.Color('#b9a2ff'),
  budDeep: new THREE.Color('#8a4b8f'),
  budPink: new THREE.Color('#e48bb5'),
  pad1: new THREE.Color('#0f5c55'),
  pad2: new THREE.Color('#2b8a6c'),
  pad3: new THREE.Color('#6fbf98'),
  padRim: new THREE.Color('#c9b8ff'),
}

export interface NympheaGeometry {
  base: Buffers
  petals: Buffers
  /** Feuilles (centre, rayon, angle de l'échancrure) pour dessiner leur fond vert */
  pads: { x: number; z: number; r: number; notch: number }[]
}

export function buildNymphea(entries: FragmentEntry[]): NympheaGeometry {
  const rand = rng(1926)
  const n = Math.max(1, entries.length)
  let pick = 0
  const nextEntry = () => entries[pick++ % n]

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

  // ---------- La fleur : 3 couronnes de pétales ----------
  const rings = [
    { count: 9, len: 1.1, width: 0.66, open: 1.38, lift: 0.0, delay: 0.0, layer: 1.0, rot: 0 },
    { count: 9, len: 0.95, width: 0.56, open: 1.05, lift: 0.04, delay: 0.25, layer: 0.8, rot: Math.PI / 9 },
    { count: 7, len: 0.72, width: 0.44, open: 0.66, lift: 0.08, delay: 0.5, layer: 0.6, rot: 0.2 },
  ]
  rings.forEach((ring, ri) => {
    for (let k = 0; k < ring.count; k++) {
      const ang = (k / ring.count) * Math.PI * 2 + ring.rot + (rand() - 0.5) * 0.08
      const R = new THREE.Vector3(Math.cos(ang), 0, Math.sin(ang))
      const T = new THREE.Vector3(-Math.sin(ang), 0, Math.cos(ang))
      const up = new THREE.Vector3(0, 1, 0)
      const L = ring.len * (0.94 + rand() * 0.12)
      const W = ring.width
      const openA = ring.open + (rand() - 0.5) * 0.08
      const make =
        (open: boolean): Eval =>
        (u, v, out) => {
          // angle par rapport à la verticale : bouton presque fermé, fleur ouverte presque à plat
          const th = open ? openA * (0.45 + 0.55 * v) : 0.14 + 0.1 * v
          const s = v * (open ? L : L * 0.72)
          const shape = Math.sin(Math.PI * Math.pow(clamp(v, 0, 1), 0.6)) * (1 - 0.2 * smooth(0.8, 1, v))
          const hw = 0.5 * W * shape * (open ? 1 : 0.55)
          const N = up.clone().multiplyScalar(-Math.sin(th)).addScaledVector(R, Math.cos(th))
          out
            .set(0, 0.12 + ring.lift, 0)
            .addScaledVector(up, s * Math.cos(th))
            .addScaledVector(R, s * Math.sin(th) + 0.03)
            .addScaledVector(T, u * hw)
            .addScaledVector(N, -(open ? 0.28 : 0.8) * hw * u * u)
          // Pointe légèrement relevée, comme les vrais nymphéas
          if (open) out.y += 0.12 * smooth(0.6, 1, v) * (ri === 0 ? 1 : 0.6)
          return out
        }
      const fBud = make(false)
      const fBloom = make(true)
      const rows = 16
      const density = ri === 0 ? 8 : ri === 1 ? 7 : 5
      for (let r = 0; r < rows; r++) {
        const v = clamp((r + 0.5 + (rand() - 0.5) * 0.6) / rows, 0.03, 0.97)
        const shape = Math.sin(Math.PI * Math.pow(v, 0.6))
        const cnt = Math.max(1, Math.round(density * shape))
        for (let c = 0; c < cnt; c++) {
          const u = cnt === 1 ? 0 : lerp(-0.88, 0.88, (c + 0.5 + (rand() - 0.5) * 0.5) / cnt)
          const pB = new THREE.Vector3()
          const qB = new THREE.Quaternion()
          const p = new THREE.Vector3()
          const q = new THREE.Quaternion()
          frame(fBud, u, v, pB, qB, true)
          frame(fBloom, u, v, p, q, true)
          const col = new THREE.Color()
            .copy(C.white)
            .lerp(C.blush, smooth(0.1, 0.55, v) * (ri === 0 ? 0.95 : 0.7))
            .lerp(C.pink, smooth(0.5, 1, v) * (ri === 0 ? 0.85 : 0.55))
            .lerp(C.lilac, Math.abs(u) > 0.8 ? 0.25 : 0)
          const budCol = new THREE.Color().copy(C.budDeep).lerp(C.budPink, 0.35 + 0.55 * v)
          petalItems.push({
            e: nextEntry(),
            q: 0.02 + 0.005 * rand(),
            bud: pB,
            qBud: qB,
            bloom: p,
            qBloom: q,
            col,
            budCol,
            layer: ring.layer,
            g: clamp(0.05 + rand() * 0.6 + ri * 0.08, 0, 0.85),
            b: ring.delay + (k / ring.count) * 0.08,
            part: PART_PETAL,
          })
        }
      }
    }
  })

  // ---------- Le cœur doré (étamines) ----------
  for (let k = 0; k < 140; k++) {
    const a = rand() * Math.PI * 2
    const r = Math.sqrt(rand()) * 0.22
    const p = new THREE.Vector3(Math.cos(a) * r, 0.22 + 0.12 * (1 - r / 0.22) + rand() * 0.04, Math.sin(a) * r)
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2 + (rand() - 0.5) * 0.6, 0, a))
    baseItems.push({
      e: nextEntry(),
      q: 0.026,
      bud: p.clone().multiplyScalar(0.5).setY(0.5),
      qBud: q,
      bloom: p,
      qBloom: q,
      col: new THREE.Color().copy(C.heart).lerp(C.white, rand() * 0.3),
      budCol: new THREE.Color().copy(C.heart),
      layer: 0.4,
      g: 0.55 + rand() * 0.3,
      b: 0.55,
      part: PART_SEPAL,
    })
  }

  // ---------- Les feuilles rondes qui flottent ----------
  const pads = [
    { x: 0.2, z: 0.1, r: 1.35, notch: 0.4, rot: 0.8 },
    { x: -2.6, z: 0.8, r: 1.0, notch: 2.3, rot: 0 },
    { x: 2.5, z: -0.9, r: 1.15, notch: -1.1, rot: 0 },
    { x: -1.4, z: -2.4, r: 0.8, notch: 1.0, rot: 0 },
    { x: 1.6, z: 2.3, r: 0.9, notch: -2.2, rot: 0 },
    { x: 3.4, z: 1.6, r: 0.6, notch: 2.9, rot: 0 },
    { x: -3.5, z: -1.2, r: 0.65, notch: 0.2, rot: 0 },
  ]
  pads.forEach((pd, pi) => {
    const count = Math.round(330 * pd.r * pd.r)
    for (let k = 0; k < count; k++) {
      const a = rand() * Math.PI * 2
      // l'échancrure : une part de tarte vide
      let d = Math.abs(((a - pd.notch + Math.PI * 3) % (Math.PI * 2)) - Math.PI)
      d = Math.PI - d
      if (d < 0.22) continue
      const rr = Math.sqrt(rand()) * pd.r * 0.97
      const edge = rr / pd.r
      const p = new THREE.Vector3(pd.x + Math.cos(a) * rr, 0.01 + 0.03 * edge * edge, pd.z + Math.sin(a) * rr)
      // texte en rayons, de la queue vers le bord
      // texte posé à plat, dans tous les sens, comme des touches de pinceau
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, rand() * Math.PI * 2, 'XYZ'))
      const col = new THREE.Color()
        .copy(C.pad1)
        .lerp(C.pad2, 0.35 + 0.45 * edge)
        .lerp(C.pad3, rand() * 0.18)
        .lerp(C.padRim, edge > 0.93 ? 0.35 : 0)
      baseItems.push({
        e: nextEntry(),
        q: 0.018 + 0.006 * rand(),
        bud: p,
        qBud: q,
        bloom: p.clone(),
        qBloom: q.clone(),
        col,
        budCol: col,
        layer: 0.25,
        g: 0.5 + edge * 0.45 + pi * 0.02,
        b: 0,
        part: PART_LEAF,
      })
    }
  })

  const pack = (items: Item[]) => {
    const buf = makeBuffers(items.length)
    items.forEach((it, i) => {
      buf.uvRect.set(it.e.uvRect, i * 4)
      const ang = rand() * Math.PI * 2
      const rad = lerp(4, 12, Math.pow(rand(), 0.7))
      buf.scatterPosScale.set([Math.cos(ang) * rad, 1.5 + rand() * 6, Math.sin(ang) * rad, it.q], i * 4)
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

  return { base: pack(baseItems), petals: pack(petalItems), pads }
}
