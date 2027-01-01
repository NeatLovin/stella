import * as THREE from 'three'

// Tout ce qui rend la maison habitée : poutres, plinthes, bouquets, cheminée, vaisselle, pinceaux…
// Uniquement des formes simples posées dans le groupe de la maison, fusionnées ensuite avec le reste.

type Mat = THREE.Material
export interface DecorKit {
  box: (w: number, h: number, d: number, x: number, y: number, z: number, m: Mat, block?: boolean) => THREE.Mesh
  cyl: (rt: number, rb: number, h: number, x: number, y: number, z: number, m: Mat, seg?: number) => THREE.Mesh
  add: (g: THREE.BufferGeometry, m: Mat, x: number, y: number, z: number) => THREE.Mesh
  lam: (o: THREE.MeshLambertMaterialParameters) => THREE.MeshLambertMaterial
  block: (x0: number, z0: number, x1: number, z1: number) => void
  M: Record<string, THREE.MeshLambertMaterial>
  /** repères : façade, fond, gauche, droite, plafond, cloisons d'ouest en est, fenêtres */
  at: { FRONT: number; BACK: number; LEFT: number; RIGHT: number; CEIL: number; PARTS: number[]; WINDOWS: number[]; DOOR_Z: number; DOOR_W: number }
}

export function buildDecor({ box, cyl, add, lam, block, M, at }: DecorKit) {
  const { FRONT, BACK, LEFT, RIGHT, CEIL, PARTS, WINDOWS, DOOR_Z, DOOR_W } = at
  const [P_EPI, P_SALON, P_HALL, P_DINING, P_KITCHEN] = PARTS
  let seed = 4242
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const C = {
    leaf: lam({ color: '#4f8a44' }),
    leafDark: lam({ color: '#2f6238' }),
    pink: lam({ color: '#f08fb0' }),
    coral: lam({ color: '#f2705a' }),
    violet: lam({ color: '#8a6ad0' }),
    electric: lam({ color: '#2e5bff' }),
    cream: lam({ color: '#fff3d8' }),
    terracotta: lam({ color: '#c26a42' }),
    crust: lam({ color: '#c98a46' }),
    lemon: lam({ color: '#f6d33c' }),
    orange: lam({ color: '#ef8a2e' }),
    apple: lam({ color: '#c8323a' }),
    garlic: lam({ color: '#f1e9da' }),
    onion: lam({ color: '#b5653a' }),
    sack: lam({ color: '#d8c6a0' }),
    wine: lam({ color: '#4a1626' }),
    mirror: lam({ color: '#cfdfea', emissive: new THREE.Color('#9fb6c8'), emissiveIntensity: 0.25 }),
    flame: lam({ color: '#ffd27a', emissive: new THREE.Color('#ffb13a'), emissiveIntensity: 1 }),
    ember: lam({ color: '#ff7a2a', emissive: new THREE.Color('#ff5a14'), emissiveIntensity: 0.9 }),
    shade: lam({ color: '#fff0cc', emissive: new THREE.Color('#ffe2a4'), emissiveIntensity: 0.55 }),
    soot: lam({ color: '#1f1a18' }),
  }
  const ball = (r: number, x: number, y: number, z: number, m: Mat, sx = 1, sy = 1, sz = 1, seg = 8) => {
    const me = add(new THREE.SphereGeometry(r, seg, Math.max(5, seg - 2)), m, x, y, z)
    me.scale.set(sx, sy, sz)
    return me
  }
  const ring = (r: number, tube: number, x: number, y: number, z: number, m: Mat) => add(new THREE.TorusGeometry(r, tube, 6, 22), m, x, y, z)

  /** tige souple passant par des points */
  const stem = (pts: [number, number, number][], rad: number, m: Mat) => add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((q) => new THREE.Vector3(...q))), pts.length * 2, rad, 5), m, 0, 0, 0)

  // ---------- végétal ----------
  const posy = (x: number, y: number, z: number, colors: Mat[], n = 12, r = 0.12) => {
    for (let i = 0; i < n; i++) {
      const a = rnd() * 6.283
      const d = Math.sqrt(rnd()) * r
      ball(0.026 + rnd() * 0.016, x + Math.cos(a) * d, y + (r - d) * 0.8 + rnd() * 0.03, z + Math.sin(a) * d, colors[i % colors.length], 1, 0.8, 1, 6)
      if (i % 2) ball(0.034, x + Math.cos(a + 1) * r, y - 0.01 + rnd() * 0.03, z + Math.sin(a + 1) * r, C.leaf, 1.2, 0.5, 1, 6)
    }
  }
  /** glaïeuls : de grandes hampes, les fleurs rapetissent vers le haut */
  const gladioli = (x: number, y: number, z: number, n = 6, h = 0.62) => {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283
      const lean = 0.1 + rnd() * 0.08
      const m = [C.pink, C.coral, C.cream, C.violet, C.electric, C.apple][i % 6]
      const hh = h * (0.8 + rnd() * 0.3)
      const way: [number, number, number][] = [[x, y - 0.12, z]]
      for (let k = 0; k < 9; k++) {
        const u = k / 8
        const px = x + Math.cos(a) * lean * (0.25 + u)
        const pz = z + Math.sin(a) * lean * (0.25 + u)
        const s = 1 - u * 0.68
        way.push([px, y + hh * (0.28 + u * 0.72), pz])
        ball(0.038 * s, px + Math.cos(k * 2.4) * 0.016 * s, y + hh * (0.28 + u * 0.72), pz + Math.sin(k * 2.4) * 0.016 * s, u > 0.9 ? C.leaf : m, 1.15, 0.95, 1.15, 6)
      }
      stem(way, 0.006, C.leafDark)
      const lf = add(new THREE.ConeGeometry(0.014, hh * 0.6, 4), C.leaf, x + Math.cos(a + 0.5) * 0.07, y + hh * 0.26, z + Math.sin(a + 0.5) * 0.07)
      lf.rotation.set(Math.sin(a + 0.5) * 0.4, 0, -Math.cos(a + 0.5) * 0.4)
    }
  }
  const pot = (x: number, y: number, z: number, s: number, m: Mat = C.terracotta) => {
    cyl(0.1 * s, 0.07 * s, 0.15 * s, x, y + 0.075 * s, z, m, 12)
    cyl(0.112 * s, 0.112 * s, 0.03 * s, x, y + 0.145 * s, z, m, 12)
  }
  /** grande plante en pot : des palmes qui retombent */
  const palm = (x: number, z: number, h = 1.5) => {
    pot(x, 0, z, 1.9, M.porcelain)
    for (let i = 0; i < 11; i++) {
      const a = i * 2.4
      const up = 0.45 + (i % 4) * 0.16
      const reach = 0.34 + (i % 3) * 0.04
      const m = i % 2 ? C.leaf : C.leafDark
      const way: [number, number, number][] = [[x, 0.2, z]]
      for (let k = 0; k < 9; k++) {
        const u = (k + 1) / 9
        const q: [number, number, number] = [x + Math.cos(a) * u * reach, 0.3 + (h - 0.3) * up * Math.sin(Math.min(1, u * 1.15) * 1.9), z + Math.sin(a) * u * reach]
        way.push(q)
        if (k < 2) continue
        // folioles de part et d'autre de la nervure, plus courtes vers la pointe
        for (const s of [-1, 1]) {
          const len = 0.085 * (1.15 - u * 0.65)
          const lf = ball(len, q[0] + Math.cos(a + s * 1.15) * len * 0.8, q[1] - 0.012, q[2] + Math.sin(a + s * 1.15) * len * 0.8, m, 1, 0.16, 0.34, 6)
          lf.rotation.y = -(a + s * 1.15)
        }
      }
      stem(way, 0.007, C.leafDark)
    }
    block(x - 0.3, z - 0.3, x + 0.3, z + 0.3)
  }
  const candle = (x: number, y: number, z: number, h = 0.16) => {
    cyl(0.04, 0.05, 0.015, x, y + 0.008, z, M.brass, 12)
    cyl(0.01, 0.014, h * 0.6, x, y + h * 0.3, z, M.brass, 8)
    cyl(0.024, 0.014, 0.018, x, y + h * 0.62, z, M.brass, 10)
    cyl(0.011, 0.011, h * 0.7, x, y + h, z, C.cream, 8)
    ball(0.011, x, y + h * 1.42, z, C.flame, 0.8, 1.9, 0.8, 6)
  }
  /** suspension : une tige, une couronne de laiton et ses abat-jour */
  const chandelier = (x: number, z: number, arms = 5, r = 0.32) => {
    cyl(0.01, 0.01, 0.55, x, CEIL - 0.27, z, M.brass, 6)
    ball(0.05, x, CEIL - 0.56, z, M.brass)
    for (let i = 0; i < arms; i++) {
      const a = (i / arms) * 6.283
      const arm = box(r, 0.014, 0.014, x + (Math.cos(a) * r) / 2, CEIL - 0.57, z + (Math.sin(a) * r) / 2, M.brass)
      arm.rotation.y = -a
      cyl(0.03, 0.065, 0.085, x + Math.cos(a) * r, CEIL - 0.52, z + Math.sin(a) * r, C.shade, 12)
    }
  }
  /** applique murale, contre une cloison */
  const sconce = (x: number, y: number, z: number, side: number) => {
    box(0.02, 0.14, 0.07, x + side * 0.02, y, z, M.brass)
    box(0.1, 0.012, 0.012, x + side * 0.07, y - 0.02, z, M.brass)
    cyl(0.03, 0.06, 0.1, x + side * 0.12, y + 0.04, z, C.shade, 12)
  }
  const books = (x: number, y: number, z: number, n: number, ry = 0) => {
    for (let i = 0; i < n; i++) {
      const b = box(0.24 - (i % 3) * 0.02, 0.034, 0.17, x, y + 0.018 + i * 0.036, z, [M.red, M.plateBlue, M.green, M.leather, M.yellowWood][(i + n) % 5])
      b.rotation.y = ry + (rnd() - 0.5) * 0.5
    }
  }
  const fruit = (x: number, y: number, z: number, m: Mat = M.porcelain) => {
    cyl(0.16, 0.08, 0.07, x, y + 0.04, z, m, 16)
    for (let i = 0; i < 9; i++) {
      const a = i * 2.1
      const d = i < 6 ? 0.085 : 0.03
      ball(0.042, x + Math.cos(a) * d, y + (i < 6 ? 0.1 : 0.15), z + Math.sin(a) * d, [C.apple, C.lemon, C.orange, C.leaf][i % 4], 1, 0.95, 1)
    }
  }
  const bread = (x: number, y: number, z: number) => {
    const b = box(0.34, 0.07, 0.22, x, y + 0.035, z, M.wicker)
    b.rotation.y = 0.2
    for (const d of [-0.05, 0.01, 0.07]) {
      const l = add(new THREE.CapsuleGeometry(0.032, 0.26, 4, 8), C.crust, x, y + 0.09, z + d)
      l.rotation.set(0, 0.2, Math.PI / 2)
    }
  }
  /** cadran rond accroché face à la pièce (mur du fond) */
  const clock = (x: number, y: number, z: number, r: number, m: Mat) => {
    cyl(r, r, 0.03, x, y, z, m, 24).rotation.x = Math.PI / 2
    cyl(r * 0.84, r * 0.84, 0.034, x, y, z, M.cloth, 24).rotation.x = Math.PI / 2
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * 6.283
      box(0.008, r * 0.12, 0.004, x + Math.sin(a) * r * 0.7, y + Math.cos(a) * r * 0.7, z - 0.019, C.soot).rotation.z = -a
    }
    box(0.01, r * 0.5, 0.004, x - r * 0.17, y + r * 0.15, z - 0.021, C.soot).rotation.z = 0.85
    box(0.008, r * 0.62, 0.004, x + r * 0.24, y + r * 0.16, z - 0.021, C.soot).rotation.z = -0.98
  }

  // ================= partout : plinthes, corniches, rebords de fenêtre fleuris =================
  const spans: [number, number, Mat, Mat][] = [
    [LEFT, P_EPI, M.darkWood, M.wood],
    [P_EPI, P_SALON, M.blueTrim, M.white],
    [P_SALON, P_HALL, M.blueTrim, M.white],
    [P_HALL, P_DINING, M.white, M.white],
    [P_DINING, P_KITCHEN, M.yellowWood, M.yellowWood],
    [P_KITCHEN, RIGHT, M.plateBlue, M.white],
  ]
  for (const [x0, x1, base, top] of spans) {
    const w = x1 - x0
    const cx = (x0 + x1) / 2
    box(w, 0.13, 0.03, cx, 0.065, BACK - 0.03, base)
    for (const [a, b] of x0 < 0 && x1 > 0 ? [[x0, -0.91], [0.91, x1]] : [[x0, x1]]) box(b - a, 0.13, 0.03, (a + b) / 2, 0.065, FRONT + 0.03, base)
    box(w, 0.07, 0.07, cx, CEIL - 0.035, BACK - 0.035, top)
    box(w, 0.07, 0.07, cx, CEIL - 0.035, FRONT + 0.035, top)
    for (const [x, s] of [[x0, 1], [x1, -1]] as const) {
      box(0.07, 0.07, BACK - FRONT, x + s * 0.04, CEIL - 0.035, (FRONT + BACK) / 2, top)
      if ((x === LEFT && s === 1) || (x === RIGHT && s === -1)) box(0.03, 0.13, BACK - FRONT, x + s * 0.02, 0.065, (FRONT + BACK) / 2, base)
      else
        for (const [z0, z1] of [[FRONT, DOOR_Z - DOOR_W / 2 - 0.04], [DOOR_Z + DOOR_W / 2 + 0.04, BACK]]) box(0.03, 0.13, z1 - z0, x + s * 0.025, 0.065, (z0 + z1) / 2, base)
    }
  }
  const SILL = [[C.pink, M.cloth], [C.electric, C.violet], [C.coral, C.lemon], [C.apple, C.pink]]
  WINDOWS.forEach((wx, i) => {
    box(1.18, 0.04, 0.2, wx, 0.9, FRONT + 0.11, M.white)
    for (const dx of i % 2 ? [-0.3, 0.3] : [0]) {
      pot(wx + dx, 0.92, FRONT + 0.12, 0.72, i % 3 ? C.terracotta : M.porcelain)
      posy(wx + dx, 1.07, FRONT + 0.13, SILL[i % 4], 11, 0.1)
    }
  })

  // ================= salon-atelier =================
  for (let x = LEFT + 1; x < P_EPI; x += 1.35) box(0.13, 0.12, BACK - FRONT, x, CEIL - 0.06, (FRONT + BACK) / 2, M.wood)
  chandelier(-12.7, 31.2, 6, 0.4)
  // tabouret de peintre : palette, pinceaux, tubes ; toiles retournées contre le mur
  cyl(0.19, 0.19, 0.04, -9.98, 0.56, 28.5, M.wood, 16)
  for (let i = 0; i < 3; i++) cyl(0.014, 0.018, 0.55, -9.98 + Math.cos(i * 2.1) * 0.13, 0.28, 28.5 + Math.sin(i * 2.1) * 0.13, M.wood, 6)
  const pal = cyl(0.16, 0.16, 0.012, -10.02, 0.59, 28.46, M.cloth, 20)
  pal.scale.z = 0.72
  ;[C.electric, C.lemon, C.apple, C.leaf, M.cloth, C.violet].forEach((m, i) => ball(0.02, -10.02 + Math.cos(i * 0.75) * 0.1, 0.6, 28.46 + Math.sin(i * 0.75) * 0.07, m, 1, 0.5, 1, 6))
  cyl(0.04, 0.035, 0.11, -9.87, 0.635, 28.59, M.porcelain, 10)
  for (let i = 0; i < 6; i++) {
    const b = cyl(0.005, 0.005, 0.24, -9.87 + Math.cos(i) * 0.02, 0.76, 28.59 + Math.sin(i) * 0.02, M.yellowWood, 5)
    b.rotation.set(Math.sin(i) * 0.22, 0, Math.cos(i) * -0.22)
    ball(0.009, -9.87 + Math.cos(i) * 0.047, 0.88, 28.59 + Math.sin(i) * 0.047, [C.electric, C.apple, C.leaf][i % 3], 1, 1.8, 1, 5)
  }
  block(-10.2, 28.28, -9.76, 28.72)
  ;[[0.95, 0.72], [0.8, 0.62], [0.62, 0.8]].forEach(([w, h], i) => {
    const t = box(0.03, h, w, P_EPI - 0.1 - i * 0.09, h / 2 + 0.01, 32.75 + i * 0.1, i % 2 ? M.cloth : M.wicker)
    t.rotation.z = -0.13
    for (const dz of [-w / 2 + 0.02, w / 2 - 0.02]) box(0.02, h, 0.04, P_EPI - 0.125 - i * 0.09, h / 2 + 0.01, 32.75 + i * 0.1 + dz, M.wood).rotation.z = -0.13
  })
  block(P_EPI - 0.5, 32.2, P_EPI, 33.4)
  // le buste sur sa colonne, la plante, les livres, l'encrier, la corbeille
  cyl(0.15, 0.17, 1.0, -15.45, 0.5, 30.2, M.stone, 16)
  box(0.4, 0.05, 0.4, -15.45, 1.02, 30.2, M.stone)
  cyl(0.05, 0.09, 0.09, -15.45, 1.09, 30.2, M.cloth, 12)
  ball(0.13, -15.45, 1.16, 30.2, M.cloth, 0.75, 0.55, 1.25, 12)
  cyl(0.05, 0.06, 0.12, -15.45, 1.27, 30.2, M.cloth, 10)
  ball(0.095, -15.44, 1.39, 30.2, M.cloth, 0.95, 1.2, 0.85, 12)
  ball(0.1, -15.47, 1.43, 30.2, M.stone, 0.9, 0.95, 0.95, 10)
  ball(0.018, -15.345, 1.38, 30.2, M.cloth, 1.2, 1.4, 0.8, 6)
  block(-15.8, 29.9, -15.15, 30.5)
  palm(-15.45, 33.9, 1.55)
  palm(-9.95, 27.15, 1.4)
  books(-15.76, 1.115, 27.85, 4)
  books(-15.76, 1.115, 28.7, 3, 0.2)
  cyl(0.03, 0.035, 0.05, -15.5, 0.8, 28.5, M.tin, 10)
  box(0.006, 0.17, 0.02, -15.49, 0.89, 28.5, M.cloth).rotation.z = -0.35
  cyl(0.15, 0.11, 0.3, -15.45, 0.15, 27.28, M.wicker, 14)
  for (let i = 0; i < 4; i++) ball(0.055, -15.45 + Math.cos(i * 1.6) * 0.06, 0.3, 27.28 + Math.sin(i * 1.6) * 0.06, M.cloth, 1, 0.8, 1, 5)
  posy(-12.5, 0.82, 31.3, [C.pink, C.lemon, M.cloth, C.electric], 16, 0.11)
  // plaid bleu jeté sur le canapé, tasse oubliée sur la table basse
  box(0.55, 0.03, 0.86, -11.8, 0.465, BACK - 0.62, C.electric)
  box(0.55, 0.34, 0.03, -11.8, 0.31, BACK - 1.085, C.electric)
  for (let i = 0; i < 8; i++) box(0.02, 0.05, 0.012, -12.04 + i * 0.069, 0.12, BACK - 1.085, M.cloth)
  cyl(0.06, 0.06, 0.008, -12.72, 0.585, 31.45, M.porcelain, 14)
  cyl(0.034, 0.026, 0.05, -12.72, 0.612, 31.45, M.plateBlue, 12)
  for (const z of [29.52, 31.48]) sconce(P_EPI, 2.15, z, -1)

  // ================= épicerie =================
  {
    const cx = (P_EPI + P_SALON) / 2
    box(1.9, 0.03, 0.03, cx, 2.95, 33.3, M.wood)
    // bouquets d'herbes sèches, tresses d'ail et d'oignons
    for (let i = 0; i < 6; i++) {
      const x = cx - 0.78 + i * 0.31
      cyl(0.005, 0.005, 0.12, x, 2.89, 33.3, M.wicker, 5)
      if (i % 2) {
        for (let k = 0; k < 6; k++) ball(0.045, x + (k % 2 ? 0.025 : -0.025), 2.86 - k * 0.07, 33.3, i === 3 ? C.onion : C.garlic, 1, 0.9, 1, 7)
      } else {
        cyl(0.012, 0.02, 0.12, x, 2.88, 33.3, M.wicker, 6)
        for (let k = 0; k < 8; k++) ball(0.04, x + Math.cos(k * 2.4) * 0.05, 2.78 - k * 0.022, 33.3 + Math.sin(k * 2.4) * 0.05, [C.leafDark, C.violet, C.leaf][(i / 2) % 3], 0.7, 1.5, 0.7, 6)
      }
    }
    // sacs de farine, balance de laiton
    for (const [x, z, s] of [[P_SALON - 0.28, 28.0, 1], [P_SALON - 0.3, 28.5, 0.85], [P_SALON - 0.27, 27.5, 0.75]]) {
      ball(0.22 * s, x, 0.25 * s, z, C.sack, 0.95, 1.25, 1, 12)
      cyl(0.09 * s, 0.05 * s, 0.1 * s, x, 0.54 * s, z, C.sack, 10)
      ring(0.055 * s, 0.01, x, 0.5 * s, z, M.leather).rotation.x = Math.PI / 2
    }
    block(P_SALON - 0.6, 27.2, P_SALON, 28.8)
    cyl(0.05, 0.07, 0.03, cx - 0.05, 0.87, BACK - 0.42, M.brass, 12)
    cyl(0.008, 0.008, 0.2, cx - 0.05, 0.97, BACK - 0.42, M.brass, 6)
    box(0.26, 0.01, 0.01, cx - 0.05, 1.07, BACK - 0.42, M.brass).rotation.z = 0.08
    for (const d of [-0.13, 0.13]) {
      cyl(0.055, 0.03, 0.02, cx - 0.05 + d, 0.97 + d * 0.08, BACK - 0.42, M.brass, 14)
      for (const e of [-1, 1]) cyl(0.002, 0.002, 0.1, cx - 0.05 + d + e * 0.024, 1.025 + d * 0.08, BACK - 0.42, M.brass, 4).rotation.z = e * 0.45
    }
    fruit(cx + 0.72, 0.855, BACK - 0.38, M.wicker)
    cyl(0.005, 0.005, 0.5, cx, CEIL - 0.25, 30.6, M.iron, 5)
    cyl(0.03, 0.17, 0.12, cx, CEIL - 0.54, 30.6, M.tin, 16)
    ball(0.045, cx, CEIL - 0.6, 30.6, C.shade)
  }

  // ================= petit salon bleu =================
  {
    const cx = (P_SALON + P_HALL) / 2
    box(2.5, 0.016, 1.9, cx, 0.009, 31.5, M.blueCurtain)
    box(2.2, 0.018, 1.6, cx, 0.01, 31.5, M.floral)
    box(1.7, 0.02, 1.15, cx, 0.011, 31.5, M.blueTrim)
    chandelier(cx, 30.4, 5, 0.3)
    // dessus de la bibliothèque : glaïeuls, pendule, vase bleu
    cyl(0.07, 0.05, 0.24, cx - 0.72, 2.32, BACK - 0.22, M.porcelain, 14)
    gladioli(cx - 0.72, 2.36, BACK - 0.24, 5, 0.52)
    box(0.24, 0.28, 0.12, cx, 2.34, BACK - 0.22, M.darkWood)
    clock(cx, 2.37, BACK - 0.285, 0.09, M.brass)
    ball(0.1, cx + 0.68, 2.3, BACK - 0.22, C.electric, 1, 1.05, 1, 14)
    cyl(0.03, 0.04, 0.1, cx + 0.68, 2.43, BACK - 0.22, C.electric, 12)
    // thé servi, plaid, pile de livres au pied du fauteuil
    ball(0.055, cx - 0.12, 0.69, 31.55, M.porcelain, 1, 0.9, 1, 12)
    cyl(0.008, 0.012, 0.08, cx - 0.19, 0.7, 31.55, M.porcelain, 6).rotation.z = 0.9
    ball(0.012, cx - 0.12, 0.745, 31.55, M.plateBlue)
    cyl(0.03, 0.022, 0.04, cx + 0.04, 0.66, 31.58, M.plateBlue, 12)
    books(P_HALL - 1.5, 0, 32.95, 5)
    box(0.5, 0.02, 0.76, P_SALON + 1.85, 0.49, 29.0, C.electric).rotation.z = -0.02
    palm(P_SALON + 0.4, 33.9, 1.35)
    sconce(P_SALON, 1.75, 31.75, 1)
    sconce(P_HALL, 1.75, 31.75, -1)
  }

  // ================= entrée =================
  {
    // tapis de l'escalier et ses barres de laiton, plaque de fleurs, lanterne
    for (let st = 0; st < 12; st++) {
      box(0.285, 0.012, 0.56, -0.4 + st * 0.28, 0.2 * (st + 1) + 0.004, BACK - 0.5, M.rug)
      box(0.012, 0.2, 0.56, -0.545 + st * 0.28, 0.2 * st + 0.1, BACK - 0.5, M.rug)
      box(0.014, 0.014, 0.62, -0.553 + st * 0.28, 0.2 * st + 0.02, BACK - 0.5, M.brass)
    }
    ball(0.065, -0.5, 1.21, BACK - 0.98, M.darkWood, 1, 1, 1, 12)
    cyl(0.008, 0.008, 0.5, 0, CEIL - 0.25, 30.2, M.iron, 5)
    for (const [dx, dz] of [[-0.1, -0.1], [0.1, -0.1], [-0.1, 0.1], [0.1, 0.1]]) box(0.014, 0.3, 0.014, dx, CEIL - 0.66, 30.2 + dz, M.iron)
    for (const y of [-0.5, -0.81]) box(0.23, 0.02, 0.23, 0, CEIL + y, 30.2, M.iron)
    cyl(0.03, 0.045, 0.2, 0, CEIL - 0.7, 30.2, C.shade, 12)
    // console, miroir doré, grand vase de glaïeuls, lettres à poster
    const kx = P_DINING - 0.24
    box(0.4, 0.04, 1.15, kx, 0.84, 28.0, M.darkWood)
    for (const dz of [-0.52, 0.52]) for (const dx of [-0.15, 0.15]) box(0.04, 0.82, 0.04, kx + dx, 0.41, 28.0 + dz, M.darkWood)
    box(0.36, 0.1, 1.05, kx, 0.77, 28.0, M.darkWood)
    block(P_DINING - 0.55, 27.3, P_DINING, 28.7)
    cyl(0.085, 0.055, 0.28, kx, 1.0, 27.72, M.plateBlue, 16)
    gladioli(kx, 1.05, 27.72, 7, 0.66)
    for (let i = 0; i < 3; i++) box(0.11, 0.004, 0.17, kx - 0.04, 0.864 + i * 0.005, 28.2 + i * 0.02, i % 2 ? M.porcelain : M.cloth).rotation.y = i * 0.35
    ball(0.008, kx - 0.04, 0.879, 28.24, C.apple, 1, 0.5, 1, 6)
    candle(kx, 0.86, 28.45, 0.18)
    // patins à glace accrochés au porte-manteau
    for (const s of [0, 1]) {
      const x = -2.83 + (s ? 0.045 : -0.045)
      const z = 27.25
      const y = 1.24 - s * 0.07
      box(0.07, 0.17, 0.09, x, y + 0.05, z, M.cloth)
      box(0.07, 0.07, 0.2, x, y - 0.06, z + 0.05, M.cloth)
      box(0.05, 0.018, 0.17, x, y - 0.105, z + 0.045, M.leather)
      box(0.006, 0.02, 0.24, x, y - 0.145, z + 0.05, C.mirror)
      for (const dz of [-0.03, 0.11]) box(0.008, 0.035, 0.02, x, y - 0.125, z + dz, C.mirror)
      for (let k = 0; k < 4; k++) box(0.05, 0.006, 0.006, x, y + 0.02 + k * 0.03, z + 0.048, C.electric)
      const top = 1.69
      const lace = box(0.008, top - y - 0.13, 0.008, (x - 2.83) / 2, (top + y + 0.13) / 2, z, C.electric)
      lace.rotation.z = Math.atan2(x + 2.83, top - y - 0.13)
    }
    for (const [dx, h] of [[-0.03, 0.62], [0.03, 0.5]]) box(0.1, h, 0.018, -3.17, 1.69 - h / 2, 27.25 + dx, C.electric).rotation.y = Math.PI / 2 // écharpe
    // porte-parapluies, bottes de jardin
    cyl(0.11, 0.09, 0.5, 1.75, 0.25, 27.05, M.tin, 14)
    for (const [dx, a, m] of [[-0.03, 0.1, C.electric], [0.04, -0.12, M.red]] as const) {
      cyl(0.02, 0.008, 0.72, 1.75 + dx, 0.55, 27.05, m, 8).rotation.z = a
      ring(0.03, 0.008, 1.75 + dx - a * 0.42, 0.93, 27.05, M.darkWood)
    }
    block(1.6, 26.9, 1.9, 27.2)
    for (const dx of [0, 0.15]) {
      cyl(0.055, 0.05, 0.27, -1.4 + dx, 0.17, 26.95, C.leafDark, 10)
      box(0.095, 0.08, 0.2, -1.4 + dx, 0.04, 27.0, C.leafDark)
    }
  }

  // ================= salle à manger =================
  {
    const cx = (P_DINING + P_KITCHEN) / 2
    for (let x = P_DINING + 0.95; x < P_KITCHEN; x += 1.35) box(0.11, 0.1, BACK - FRONT, x, CEIL - 0.05, (FRONT + BACK) / 2, M.yellowDeep)
    // la cheminée aux carreaux bleus, entre les deux buffets, et son grand miroir
    const z = BACK - 0.16
    for (const s of [-1, 1]) box(0.22, 1.05, 0.3, cx + s * 0.47, 0.525, z, M.tiles, true)
    box(1.16, 0.22, 0.3, cx, 1.16, z, M.tiles)
    box(0.74, 1.05, 0.04, cx, 0.525, BACK - 0.03, C.soot, true)
    box(1.3, 0.06, 0.42, cx, 1.3, z - 0.02, M.yellowWood)
    box(1.3, 0.03, 0.3, cx, 0.015, BACK - 0.45, M.stone)
    for (const [dx, y, r] of [[-0.1, 0.105, 0.1], [0.12, 0.105, -0.15], [0, 0.18, 0.3]]) {
      const l = cyl(0.045, 0.045, 0.42, cx + dx, y, z - 0.01, M.darkWood, 8)
      l.rotation.set(0.25 * r, r, Math.PI / 2)
    }
    for (const d of [-0.2, 0.2]) {
      box(0.02, 0.05, 0.3, cx + d, 0.045, z - 0.01, M.iron) // chenets
      box(0.025, 0.2, 0.025, cx + d, 0.12, z - 0.16, M.iron)
      ball(0.022, cx + d, 0.235, z - 0.16, M.brass)
    }
    for (let i = 0; i < 7; i++) {
      const f = add(new THREE.ConeGeometry(0.05 + rnd() * 0.02, 0.2 + rnd() * 0.17, 6), i % 2 ? C.flame : C.ember, cx - 0.18 + i * 0.06, 0.3 + rnd() * 0.05, z + 0.02)
      f.rotation.z = (rnd() - 0.5) * 0.4
    }
    for (let i = 0; i < 8; i++) ball(0.025, cx - 0.2 + i * 0.055, 0.045, z - 0.04, C.ember, 1, 0.7, 1, 5)
    box(1.02, 0.92, 0.04, cx, 1.9, BACK - 0.03, M.gold)
    box(0.9, 0.8, 0.045, cx, 1.9, BACK - 0.034, C.mirror)
    clock(cx, 1.43, BACK - 0.24, 0.1, M.brass)
    for (const s of [-1, 1]) {
      candle(cx + s * 0.28, 1.33, BACK - 0.24, 0.2)
      cyl(0.05, 0.035, 0.15, cx + s * 0.5, 1.405, BACK - 0.24, M.plateBlue, 12)
      posy(cx + s * 0.5, 1.5, BACK - 0.24, [C.lemon, M.cloth, C.electric], 12, 0.09)
    }
    for (const d of [-0.4, 0.4]) posy(cx, 0.98, 30.5 + d, [C.lemon, M.cloth, C.coral, C.electric], 16, 0.11)
    // la table mise : couverts, serviettes, carafe, pain, fruits, bougies
    const cz = 30.5
    for (let i = 0; i < 8; i++) {
      const s = i % 2 ? 1 : -1
      const pz = cz - 1.1 + Math.floor(i / 2) * 0.73
      for (const d of [-0.17, 0.17]) box(0.15, 0.004, 0.012, cx + s * 0.37, 0.793, pz + d, M.porcelain)
      ball(0.035, cx + s * 0.36, 0.825, pz, C.electric, 1, 0.9, 1, 6)
    }
    bread(cx, 0.79, cz - 1.15)
    fruit(cx, 0.79, cz + 1.12)
    for (const d of [-0.75, 0.75]) candle(cx, 0.79, cz + d, 0.2)
    cyl(0.035, 0.05, 0.17, cx + 0.02, 0.875, cz + 0.02, M.glassJar, 12)
    cyl(0.016, 0.03, 0.08, cx + 0.02, 0.995, cz + 0.02, M.glassJar, 10)
    cyl(0.033, 0.035, 0.18, cx - 0.1, 0.88, cz + 0.1, C.wine, 12)
    cyl(0.012, 0.03, 0.1, cx - 0.1, 1.01, cz + 0.1, C.wine, 10)
    // le chat de porcelaine qui dort sur son coussin
    const gx = P_KITCHEN - 0.42
    box(0.5, 0.42, 0.5, gx, 0.21, 27.15, M.yellowDeep, true)
    box(0.44, 0.07, 0.44, gx, 0.455, 27.15, C.electric)
    ball(0.15, gx, 0.55, 27.16, M.cloth, 1.1, 0.55, 0.95, 14)
    ball(0.075, gx - 0.11, 0.57, 27.07, M.cloth, 1, 0.85, 1, 12)
    for (const d of [-0.035, 0.035]) add(new THREE.ConeGeometry(0.02, 0.045, 4), C.pink, gx - 0.11 + d, 0.645, 27.07)
    for (let k = 0; k < 9; k++) ball(0.024, gx + Math.cos(k * 0.32 - 0.4) * 0.17, 0.515, 27.16 - Math.sin(k * 0.32 - 0.4) * 0.15, M.cloth, 1, 1, 1, 6)
  }

  // ================= cuisine =================
  {
    const cx = (P_KITCHEN + RIGHT) / 2
    for (let x = P_KITCHEN + 0.9; x < RIGHT; x += 1.3) box(0.14, 0.12, BACK - FRONT, x, CEIL - 0.06, (FRONT + BACK) / 2, M.wood)
    for (const dx of [-0.55, 0.55]) {
      cyl(0.005, 0.005, 0.6, cx + dx, CEIL - 0.3, 30.2, M.iron, 5)
      cyl(0.03, 0.18, 0.13, cx + dx, CEIL - 0.64, 30.2, M.tin, 16)
      ball(0.045, cx + dx, CEIL - 0.71, 30.2, C.shade)
    }
    // sur le feu : marmite, cafetière, poêle ; braises derrière les portes du fourneau
    const sy = 0.98
    cyl(0.16, 0.15, 0.2, cx - 0.75, sy + 0.1, BACK - 0.45, M.copper, 18)
    cyl(0.165, 0.165, 0.02, cx - 0.75, sy + 0.21, BACK - 0.45, M.copper, 18)
    ball(0.02, cx - 0.75, sy + 0.235, BACK - 0.45, M.brass)
    cyl(0.07, 0.11, 0.2, cx + 0.25, sy + 0.1, BACK - 0.45, C.electric, 16)
    ball(0.07, cx + 0.25, sy + 0.2, BACK - 0.45, C.electric, 1, 0.5, 1, 12)
    cyl(0.01, 0.018, 0.16, cx + 0.13, sy + 0.13, BACK - 0.45, C.electric, 8).rotation.z = 0.7
    ring(0.055, 0.009, cx + 0.38, sy + 0.12, BACK - 0.45, C.electric)
    cyl(0.14, 0.12, 0.04, cx + 1.25, sy + 0.02, BACK - 0.45, M.iron, 18)
    box(0.03, 0.02, 0.24, cx + 1.25, sy + 0.04, BACK - 0.68, M.iron)
    for (const [dx, dz] of [[-0.04, 0], [0.05, 0.03]]) {
      ball(0.045, cx + 1.25 + dx, sy + 0.04, BACK - 0.45 + dz, M.cloth, 1.2, 0.2, 1)
      ball(0.02, cx + 1.25 + dx, sy + 0.05, BACK - 0.45 + dz, C.lemon, 1, 0.6, 1)
    }
    for (let i = 0; i < 4; i++) {
      for (let k = 0; k < 4; k++) box(0.34, 0.018, 0.012, cx - 1.1 + i * 0.73, 0.5 + k * 0.045, BACK - 0.895, i % 2 ? M.iron : C.ember)
      box(0.2, 0.018, 0.03, cx - 1.1 + i * 0.73, 0.32, BACK - 0.9, M.brass)
    }
    // torchons sur la barre, tablier, tresses
    for (const [dx, m] of [[-0.35, M.cloth], [0.95, C.electric]] as const) {
      box(0.26, 0.36, 0.014, cx + dx, 0.56, BACK - 0.93, m)
      for (const y of [0.45, 0.5]) box(0.262, 0.014, 0.016, cx + dx, y, BACK - 0.931, m === M.cloth ? C.electric : M.cloth)
    }
    for (const x of [P_KITCHEN + 0.45, RIGHT - 0.4]) {
      cyl(0.005, 0.005, 0.14, x, 2.58, BACK - 0.12, M.wicker, 5)
      box(0.02, 0.02, 0.14, x, 2.64, BACK - 0.07, M.iron)
      for (let k = 0; k < 7; k++) ball(0.045, x + (k % 2 ? 0.028 : -0.028), 2.5 - k * 0.07, BACK - 0.12, x < cx ? C.garlic : C.onion, 1, 0.9, 1, 7)
    }
    // épices au-dessus de l'évier, savon, botte de poireaux
    box(1.2, 0.03, 0.16, P_KITCHEN + 0.95, 1.33, BACK - 0.1, M.wood)
    for (let i = 0; i < 8; i++) {
      cyl(0.04, 0.04, 0.1, P_KITCHEN + 0.48 + i * 0.135, 1.395, BACK - 0.1, [M.glassJar, C.orange, C.leaf, C.apple, M.glassJar, C.lemon, C.crust, C.violet][i], 10)
      cyl(0.042, 0.042, 0.02, P_KITCHEN + 0.48 + i * 0.135, 1.455, BACK - 0.1, M.wood, 10)
    }
    // la table : planche, tomates, pain, citrons
    const ty = 0.836
    box(0.36, 0.022, 0.24, cx - 0.1, ty + 0.011, 30.45, M.yellowWood)
    for (let i = 0; i < 4; i++) ball(0.032, cx - 0.2 + i * 0.05, ty + 0.05, 30.42 + (i % 2) * 0.05, C.apple, 1, 0.9, 1)
    box(0.15, 0.004, 0.02, cx + 0.05, ty + 0.025, 30.48, C.mirror).rotation.y = 0.4
    box(0.07, 0.014, 0.018, cx + 0.14, ty + 0.028, 30.44, M.darkWood).rotation.y = 0.4
    fruit(cx - 0.72, ty, 30.45)
    bread(cx - 0.3, ty, 29.9)
    // grand panier de légumes sous la fenêtre, horloge, géranium sur le vaisselier
    cyl(0.26, 0.19, 0.24, 12.5, 0.12, 27.05, M.wicker, 16)
    for (let i = 0; i < 14; i++) ball(0.06 + (i % 3) * 0.012, 12.5 + Math.cos(i * 2.4) * 0.15, 0.26 + (i % 2) * 0.03, 27.05 + Math.sin(i * 2.4) * 0.15, [C.orange, C.leaf, C.apple, C.leafDark, C.onion][i % 5], 1, i % 5 === 0 ? 1.6 : 0.9, 1, 7)
    block(12.2, 26.75, 12.8, 27.35)
    pot(RIGHT - 0.22, 1.83, 27.5, 0.9, M.porcelain)
    posy(RIGHT - 0.22, 2.0, 27.5, [C.coral, C.apple], 16, 0.13)
    cyl(0.09, 0.07, 0.24, RIGHT - 0.22, 1.95, 28.1, M.plateBlue, 14)
    posy(RIGHT - 0.22, 2.1, 28.1, [C.lemon, M.cloth], 14, 0.11)
  }

  return {
    /** bougies, braises et abat-jour : discrets le jour, chauds la nuit */
    setNight(n: number) {
      C.flame.emissiveIntensity = 0.8 + n * 0.7
      C.ember.emissiveIntensity = 0.7 + n * 0.7
      C.shade.emissiveIntensity = 0.35 + n * 0.75
      C.mirror.emissiveIntensity = 0.25 * (1 - n * 0.7)
    },
  }
}
