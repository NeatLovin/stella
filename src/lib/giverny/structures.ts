import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

// Les volumes « construits » du jardin d'eau, en vrais volumes plutôt qu'en touches :
// le pont japonais (tablier en planches, rambardes, poteaux, arceaux de la glycine, marches)
// et les troncs des saules pleureurs avec leurs grosses branches.
// Ombrage peint dans les couleurs des sommets (dessus clair, côtés plus sombres, petites variations),
// puis le filtre « huile » fait le reste. Chaque ensemble se reflète dans le bassin.

const SUN = new THREE.Vector3(-0.32, 0.6, -0.7).normalize()

function rand(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

/** Couleurs par sommet : lumière du dessus et du soleil, et une légère variation par pièce */
function paint(g: THREE.BufferGeometry, hex: string, r: () => number, jitter = 0.08) {
  const geo = g.index ? g.toNonIndexed() : g
  if (geo !== g) g.dispose()
  geo.computeVertexNormals()
  const n = geo.getAttribute('normal')
  const base = new THREE.Color(hex)
  const k = 1 + (r() - 0.5) * jitter * 2
  const colors = new Float32Array(n.count * 3)
  const v = new THREE.Vector3()
  for (let i = 0; i < n.count; i++) {
    v.fromBufferAttribute(n, i)
    const light = 0.62 + 0.22 * Math.max(v.y, 0) + 0.24 * Math.max(v.dot(SUN), 0) - 0.12 * Math.max(-v.y, 0)
    colors[i * 3] = base.r * light * k
    colors[i * 3 + 1] = base.g * light * k
    colors[i * 3 + 2] = base.b * light * k
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  geo.deleteAttribute('uv')
  return geo
}

/** Poutre d'un point à un autre (section carrée) */
function beam(a: THREE.Vector3, b: THREE.Vector3, w: number, h = w) {
  const len = a.distanceTo(b)
  const g = new THREE.BoxGeometry(w, h, len)
  const m = new THREE.Matrix4().lookAt(a, b, Math.abs(b.y - a.y) > len * 0.99 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0))
  // lookAt d'une Matrix4 vise -z : on retourne la poutre
  m.multiply(new THREE.Matrix4().makeRotationY(Math.PI))
  m.setPosition(a.clone().lerp(b, 0.5))
  g.applyMatrix4(m)
  return g
}

/** Branche ou tronc effilé d'un point à un autre */
function limb(a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number, seg = 8) {
  const len = a.distanceTo(b)
  const g = new THREE.CylinderGeometry(r1, r0, len, seg, 1, true)
  const dir = b.clone().sub(a).normalize()
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir)
  g.applyQuaternion(q)
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2)
  return g
}

export interface StructureOptions {
  bridge: { x: number; z0: number; z1: number; deckY: (z: number) => number }
  willows: { x: number; z: number; h: number }[]
  /** arceaux de fer au-dessus de l'allée : positions en z, demi-largeur et hauteur */
  arches: { zs: number[]; rx: number; h: number }
  /** autres arbres : pied, hauteur du tronc, épaisseur, et envergure des branches */
  trees: { x: number; z: number; h: number; r: number; spread: number }[]
  /** petites clôtures en arceaux le long des massifs : lignes [x, z de départ, z de fin] */
  fences: [number, number, number][]
  /** muret de pierre et sa grille : suites de points [x, z] */
  walls: [number, number][][]
}

export function buildStructures(scene: THREE.Scene, o: StructureOptions) {
  const r = rand(1926)
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
  const parts: THREE.BufferGeometry[] = []
  const add = (g: THREE.BufferGeometry, hex: string, jitter?: number) => parts.push(paint(g, hex, r, jitter))

  // ================= Le pont japonais =================
  const { x: bx, z0, z1, deckY } = o.bridge
  const L = z0 - z1
  const GREEN = '#2f8a55'
  const GREEN_DARK = '#256f46'
  const DECK = '#2c7a4e'
  // planches du tablier, en travers, qui suivent l'arche
  const nPlanks = Math.round(L / 0.19)
  for (let i = 0; i < nPlanks; i++) {
    const za = z0 - (i / nPlanks) * L
    const zb = z0 - ((i + 0.86) / nPlanks) * L
    const ya = deckY(za)
    const yb = deckY(zb)
    const g = new THREE.BoxGeometry(1.7, 0.05, Math.hypot(zb - za, yb - ya))
    g.rotateX(Math.atan2(yb - ya, za - zb))
    g.translate(bx, (ya + yb) / 2 - 0.025, (za + zb) / 2)
    add(g, DECK, 0.12)
  }
  // poutres sous le tablier et rambardes : segments qui suivent la courbe
  const seg = 28
  const along = (fn: (za: number, zb: number) => void) => {
    for (let i = 0; i < seg; i++) fn(z0 - (i / seg) * L, z0 - ((i + 1) / seg) * L)
  }
  for (const side of [-1, 1]) {
    const sx = bx + side * 0.86
    along((za, zb) => {
      add(beam(V(sx, deckY(za) - 0.12, za), V(sx, deckY(zb) - 0.12, zb), 0.1, 0.18), GREEN_DARK, 0.02) // longeron
      add(beam(V(sx, deckY(za) + 1.0, za), V(sx, deckY(zb) + 1.0, zb), 0.08, 0.07), GREEN, 0.02) // main courante
      add(beam(V(sx, deckY(za) + 0.62, za), V(sx, deckY(zb) + 0.62, zb), 0.05), GREEN, 0.02) // lisse du milieu
      add(beam(V(sx, deckY(za) + 0.28, za), V(sx, deckY(zb) + 0.28, zb), 0.05), GREEN, 0.02) // lisse basse
    })
    // poteaux de la rambarde
    const nPosts = Math.round(L / 0.8)
    for (let i = 0; i <= nPosts; i++) {
      const z = z0 - (i / nPosts) * L
      const y = deckY(z)
      add(beam(V(sx, y - 0.2, z), V(sx, y + 1.08, z), 0.09), GREEN, 0.04)
      // pieds dans l'eau, sous le tablier
      if (i > 0 && i < nPosts && i % 2 === 0) add(beam(V(sx - side * 0.1, -0.3, z), V(sx - side * 0.1, y - 0.15, z), 0.1), GREEN_DARK, 0.04)
    }
    // arceaux qui portent la glycine : poteaux hauts et poutres
    const nArch = 5
    for (let i = 0; i < nArch; i++) {
      const z = z0 - (0.06 + (i / (nArch - 1)) * 0.88) * L
      const y = deckY(z)
      add(beam(V(bx + side * 1.02, y - 0.24, z), V(bx + side * 1.02, y + 2.62, z), 0.09), GREEN, 0.04)
      // traverse sous le tablier : c'est elle qui porte les poteaux, plus larges que le pont
      if (side === 1) add(beam(V(bx - 1.1, y - 0.17, z), V(bx + 1.1, y - 0.17, z), 0.1), GREEN_DARK, 0.03)
      if (side === 1) add(beam(V(bx - 1.12, y + 2.58, z), V(bx + 1.12, y + 2.58, z), 0.08), GREEN, 0.03)
    }
    along((za, zb) => add(beam(V(bx + side * 1.02, deckY(za) + 2.58, za), V(bx + side * 1.02, deckY(zb) + 2.58, zb), 0.07), GREEN, 0.02))
  }
  // lattes en travers sur le dessus de l'arceau
  for (let i = 0; i <= 18; i++) {
    const z = z0 - (0.06 + (i / 18) * 0.88) * L
    add(beam(V(bx - 1.05, deckY(z) + 2.66, z), V(bx + 1.05, deckY(z) + 2.66, z), 0.04), GREEN, 0.04)
  }
  // marches à chaque bout, pour monter sur le tablier
  for (const [zEnd, dir] of [[z0, 1], [z1, -1]] as const) {
    const top = deckY(zEnd)
    // contremarche : on ne voit pas l'herbe sous la première planche
    const face = new THREE.BoxGeometry(1.72, top - 0.02, 0.06)
    face.translate(bx, (top - 0.02) / 2, zEnd + dir * 0.01)
    add(face, GREEN_DARK, 0.04)
    for (let s = 0; s < 2; s++) {
      const h = top * (1 - (s + 1) / 3)
      const g = new THREE.BoxGeometry(1.7, Math.max(h, 0.05), 0.3)
      g.translate(bx, Math.max(h, 0.05) / 2, zEnd + dir * (0.18 + s * 0.3))
      add(g, DECK, 0.1)
    }
  }

  // ================= Troncs et branches des saules =================
  const BARK = ['#4a3d34', '#55463a', '#3f3530']
  for (const w of o.willows) {
    const lean = V((r() - 0.5) * 0.6, 0, (r() - 0.5) * 0.6)
    const h = w.h * 0.62
    const p0 = V(w.x, -0.2, w.z)
    const p1 = V(w.x + lean.x * 0.4, h * 0.45, w.z + lean.z * 0.4)
    const p2 = V(w.x + lean.x, h, w.z + lean.z)
    add(limb(p0, p1, 0.34, 0.26, 10), BARK[0], 0.04)
    add(limb(p1, p2, 0.26, 0.18, 10), BARK[1], 0.04)
    // racines au pied
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + r()
      add(limb(V(w.x, 0.35, w.z), V(w.x + Math.cos(a) * 0.6, -0.05, w.z + Math.sin(a) * 0.6), 0.13, 0.05, 6), BARK[2], 0.05)
    }
    // grosses branches qui partent vers le rideau de feuilles
    const nb = 5 + Math.floor(r() * 2)
    for (let k = 0; k < nb; k++) {
      const a = (k / nb) * Math.PI * 2 + r() * 0.6
      const start = p1.clone().lerp(p2, 0.55 + r() * 0.45)
      const mid = V(start.x + Math.cos(a) * 0.8, start.y + 0.7 + r() * 0.4, start.z + Math.sin(a) * 0.8)
      const end = V(start.x + Math.cos(a) * (1.5 + r() * 0.7), w.h * (0.82 + r() * 0.12), start.z + Math.sin(a) * (1.5 + r() * 0.7))
      add(limb(start, mid, 0.13, 0.08, 7), BARK[k % 3], 0.05)
      add(limb(mid, end, 0.08, 0.035, 6), BARK[(k + 1) % 3], 0.05)
    }
  }

  // ================= Arceaux de fer de la grande allée =================
  // ils ne se reflètent pas dans le bassin : inutile de les dessiner deux fois
  const own = parts.length
  const { zs, rx, h: ah } = o.arches
  const hoop = (t: number) => [Math.cos(t) * rx, Math.sin(t) * ah] as const
  for (const z of zs)
    for (const dz of [-0.16, 0.16])
      for (let i = 0; i < 18; i++) {
        const [x0, y0] = hoop((i / 18) * Math.PI)
        const [x1, y1] = hoop(((i + 1) / 18) * Math.PI)
        add(limb(V(x0, y0, z + dz), V(x1, y1, z + dz), 0.028, 0.028, 5), GREEN_DARK, 0.03)
      }
  // ================= Muret de pierre et grille verte, le long de la route =================
  for (const run of o.walls) {
    for (let i = 0; i < run.length - 1; i++) {
      const a = V(run[i][0], 0, run[i][1])
      const b = V(run[i + 1][0], 0, run[i + 1][1])
      const d = b.clone().sub(a)
      const len = d.length()
      d.normalize()
      const at = (y: number, w: number, h: number, hex: string, extra = 0.06) => {
        const e = d.clone().multiplyScalar(extra)
        add(beam(a.clone().sub(e).setY(y), b.clone().add(e).setY(y), w, h), hex, 0.05)
      }
      at(0.4, 0.26, 0.84, '#bdb3a2')
      at(0.85, 0.36, 0.08, '#d6cdbb')
      for (const y of [1.05, 1.95]) at(y, 0.035, 0.045, GREEN_DARK, 0.02)
      const n = Math.max(1, Math.round(len / 0.17))
      for (let k = 0; k < n; k++) {
        const p = a.clone().lerp(b, k / n)
        add(beam(V(p.x, 0.86, p.z), V(p.x, 2.08, p.z), 0.022), GREEN_DARK, 0.02)
      }
      if (i % 6 === 0) {
        // pilier de pierre
        add(beam(V(a.x, 0, a.z), V(a.x, 2.15, a.z), 0.36), '#c8bfae', 0.04)
        add(beam(V(a.x, 2.15, a.z), V(a.x, 2.25, a.z), 0.46), '#d6cdbb', 0.04)
      }
    }
  }
  // ================= Petites clôtures en arceaux des plates-bandes =================
  for (const [x, za, zb] of o.fences) {
    const n = Math.round((zb - za) / 0.5)
    const step = (zb - za) / n
    for (let i = 0; i < n; i++) {
      const c = za + (i + 0.5) * step
      // chaque arceau chevauche un peu le suivant, comme les bordures de jardin
      const g = new THREE.TorusGeometry(step * 0.56, 0.011, 4, 8, Math.PI)
      g.scale(1, 1.15, 1)
      g.rotateY(Math.PI / 2)
      g.translate(x, 0, c)
      add(g, GREEN_DARK, 0.03)
    }
  }
  // ================= Troncs des autres arbres =================
  for (const t of o.trees) {
    const lean = (r() - 0.5) * 0.25 * t.h * 0.3
    const top = V(t.x + lean, t.h, t.z + (r() - 0.5) * 0.2)
    const mid = V(t.x + lean * 0.3, t.h * 0.5, t.z)
    add(limb(V(t.x, -0.1, t.z), mid, t.r, t.r * 0.8, 9), BARK[0], 0.05)
    add(limb(mid, top, t.r * 0.8, t.r * 0.6, 9), BARK[1], 0.05)
    if (!t.spread) continue
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + r()
      const s0 = mid.clone().lerp(top, 0.55 + r() * 0.45)
      const e = V(s0.x + Math.cos(a) * t.spread, s0.y + t.spread * (0.45 + r() * 0.5), s0.z + Math.sin(a) * t.spread)
      add(limb(s0, e, t.r * 0.42, t.r * 0.12, 6), BARK[k % 3], 0.05)
    }
  }

  const near = mergeGeometries(parts.slice(0, own), false)
  const geo = mergeGeometries(parts, false)
  parts.forEach((p) => p.dispose())
  geo.computeBoundingSphere()
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true })
  const mesh = new THREE.Mesh(geo, mat)
  scene.add(mesh)
  // reflet dans le bassin : la même chose à l'envers, plus sombre et bleutée (vue à travers l'eau)
  const mirrorMat = new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(0.62, 0.66, 0.86) })
  near.computeBoundingSphere()
  const mirror = new THREE.Mesh(near, mirrorMat)
  mirror.scale.y = -1
  scene.add(mirror)

  return {
    materials: [mat, mirrorMat],
    dispose() {
      scene.remove(mesh, mirror)
      geo.dispose()
      near.dispose()
      mat.dispose()
      mirrorMat.dispose()
    },
  }
}
