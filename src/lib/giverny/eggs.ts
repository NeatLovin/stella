import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { EggId } from './eggIds'

// Les surprises cachées dans la maison : Deny, Jude (au coin), un ordinateur avec une partie en cours,
// une platine et son disque, un bolide rouge, une berline noire. Chacune réagit quand on la regarde de près.
// Tout est dessiné ici, sans logo ni image existante.

type Lam = (o: THREE.MeshLambertMaterialParameters) => THREE.MeshLambertMaterial

export interface Eggs {
  spots: { id: EggId; x: number; z: number }[]
  update(t: number, dt: number, px: number, pz: number): void
  trigger(id: EggId): void
  dispose(): void
}

function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d')!
  draw(g)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return { t, g }
}

export function buildEggs(root: THREE.Group, lam: Lam): Eggs {
  const trash: { dispose(): void }[] = []
  const flat = (color: string, extra: THREE.MeshLambertMaterialParameters = {}) => lam({ color, ...extra })

  /** un assemblage de formes simples, ajoutées une par une puis fusionnées par matière */
  const kit = (parent: THREE.Object3D) => {
    const g = new THREE.Group()
    parent.add(g)
    const put = (geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => {
      const me = new THREE.Mesh(geo, m)
      me.position.set(x, y, z)
      me.rotation.set(rx, ry, rz)
      me.scale.set(sx, sy, sz)
      g.add(me)
      return me
    }
    return {
      g,
      put,
      ball: (r: number, m: THREE.Material, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) => put(new THREE.SphereGeometry(r, 18, 14), m, x, y, z, 0, 0, 0, sx, sy, sz),
      box: (w: number, h: number, d: number, m: THREE.Material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => put(new THREE.BoxGeometry(w, h, d), m, x, y, z, rx, ry, rz),
      cyl: (rt: number, rb: number, h: number, m: THREE.Material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, seg = 20) => put(new THREE.CylinderGeometry(rt, rb, h, seg), m, x, y, z, rx, ry, rz),
      /** fusionne les formes immobiles du groupe qui partagent une matière (moins d'appels de dessin) */
      bake() {
        const by = new Map<THREE.Material, THREE.Mesh[]>()
        for (const o of g.children.slice()) if (o instanceof THREE.Mesh) by.set(o.material as THREE.Material, [...(by.get(o.material as THREE.Material) ?? []), o])
        for (const [m, list] of by) {
          const parts = list.map((me) => {
            me.updateMatrix()
            const geo = me.geometry.index ? me.geometry.toNonIndexed() : (me.geometry.clone() as THREE.BufferGeometry)
            me.geometry.dispose()
            return geo.applyMatrix4(me.matrix)
          })
          const merged = mergeGeometries(parts, false)
          parts.forEach((p) => p.dispose())
          list.forEach((me) => g.remove(me))
          trash.push(merged)
          g.add(new THREE.Mesh(merged, m))
        }
        return g
      },
    }
  }
  /** groupe posé dans la maison */
  const place = (x: number, y: number, z: number, ry = 0, s = 1) => {
    const g = new THREE.Group()
    g.position.set(x, y, z)
    g.rotation.y = ry
    g.scale.setScalar(s)
    root.add(g)
    return g
  }
  const black = flat('#15130f')
  const white = flat('#f7f4ee')
  const steel = flat('#b9bec8')
  const rubber = flat('#1d1d22')
  // temps écoulé depuis la dernière fois qu'on a regardé l'objet (très grand = jamais)
  const since: Record<EggId, number> = { deny: 99, jude: 99, pc: 99, vinyle: 99, bolide: 99, berline: 99 }

  // ================= Deny, le suricate en peluche, assis sur le canapé de l'atelier =================
  const fur = { body: flat('#c9a06c'), light: flat('#f0dcb8'), shade: flat('#a67c4c'), dark: flat('#4a3424') }
  const DENY = { x: -13.45, z: 33.7 }
  const deny = place(DENY.x, 0.45, DENY.z, Math.PI, 1.25)
  const db = kit(deny)
  db.ball(0.1, fur.body, 0, 0.11, 0, 1, 1.25, 0.92)
  db.ball(0.075, fur.light, 0, 0.11, 0.042, 0.95, 1.25, 0.8)
  for (const s of [-1, 1]) {
    db.ball(0.042, fur.body, s * 0.07, 0.04, 0.07, 1, 0.8, 1.5) // cuisses
    db.ball(0.026, fur.shade, s * 0.07, 0.022, 0.135, 1, 0.7, 1.5) // pieds
    db.cyl(0.017, 0.02, 0.13, fur.shade, s * 0.07, 0.17, 0.055, -0.9, 0, s * 0.35)
  }
  for (let i = 0; i < 9; i++) db.ball(0.02 - i * 0.0012, i > 6 ? fur.dark : fur.shade, -0.09 - i * 0.02, 0.025 + Math.sin(i * 0.5) * 0.012, -0.05 + i * 0.012)
  db.bake()
  const dh = kit(deny)
  dh.g.position.set(0, 0.235, 0.01)
  dh.ball(0.072, fur.body, 0, 0.045, 0, 1, 0.98, 1)
  dh.ball(0.04, fur.light, 0, 0.026, 0.055, 0.95, 0.75, 1.25)
  dh.ball(0.013, fur.dark, 0, 0.034, 0.104)
  for (const s of [-1, 1]) {
    dh.ball(0.023, fur.dark, s * 0.032, 0.06, 0.053, 1, 1.15, 0.6)
    dh.ball(0.009, black, s * 0.032, 0.061, 0.068)
    dh.ball(0.0035, white, s * 0.029, 0.065, 0.0765)
    dh.ball(0.02, fur.dark, s * 0.068, 0.078, -0.01, 0.6, 1, 1)
  }
  dh.bake()

  // ================= Jude, l'ours à salopette : au coin, face au mur =================
  const JUDE = { x: -3.2, z: 33.98 }
  const CORNER = -0.72 // il regarde l'angle des deux murs
  const jude = place(JUDE.x, 0, JUDE.z, CORNER, 1.5)
  const bear = { fur: flat('#8b5a2b'), light: flat('#d6a874'), denim: flat('#4a78b8'), denimDark: flat('#355d97'), button: flat('#e9b949') }
  const jb = kit(jude)
  jb.ball(0.11, bear.fur, 0, 0.14, 0, 1, 1.15, 0.9)
  jb.ball(0.116, bear.denim, 0, 0.115, 0, 1, 0.95, 0.94)
  jb.box(0.11, 0.09, 0.02, bear.denim, 0, 0.215, 0.085, -0.25)
  jb.box(0.06, 0.045, 0.012, bear.denimDark, 0, 0.17, 0.108, -0.1)
  for (const s of [-1, 1]) {
    jb.cyl(0.042, 0.046, 0.12, bear.denim, s * 0.06, 0.045, 0.1, Math.PI / 2)
    jb.ball(0.043, bear.fur, s * 0.06, 0.045, 0.17, 1, 1.15, 0.7)
    jb.ball(0.024, bear.light, s * 0.06, 0.045, 0.196, 1, 1.1, 0.3)
    jb.cyl(0.028, 0.034, 0.14, bear.fur, s * 0.115, 0.15, 0.035, -0.5, 0, s * 0.5)
    jb.put(new THREE.TorusGeometry(0.1, 0.0095, 8, 32), bear.denim, s * 0.045, 0.14, 0, 0, Math.PI / 2, 0, 0.94, 1.17, 1) // bretelle, devant et derrière
    jb.ball(0.011, bear.button, s * 0.045, 0.245, 0.087)
  }
  jb.bake()
  const jh = kit(jude)
  jh.g.position.set(0, 0.27, 0)
  jh.ball(0.1, bear.fur, 0, 0.07, 0, 1.05, 0.95, 0.95)
  jh.ball(0.044, bear.light, 0, 0.045, 0.085, 1.15, 0.85, 0.7)
  jh.ball(0.015, black, 0, 0.062, 0.116, 1.3, 0.9, 0.8)
  for (const s of [-1, 1]) {
    jh.ball(0.036, bear.fur, s * 0.078, 0.15, 0, 1, 1, 0.5)
    jh.ball(0.021, bear.light, s * 0.078, 0.15, 0.014, 1, 1, 0.4)
    jh.ball(0.0115, black, s * 0.037, 0.088, 0.085)
  }
  jh.bake()

  // ================= Le bureau du petit salon bleu : un jeu où l'on décore des maisons =================
  const PC = { x: -3.98, z: 27.95 }
  const desk = place(PC.x, 0, PC.z, -Math.PI / 2)
  const wood = flat('#a9784e')
  const dk = kit(desk) // repère : +z vers la chaise, x le long du mur
  dk.box(1.25, 0.04, 0.58, wood, 0, 0.74, 0)
  for (const sx of [-0.57, 0.57]) for (const sz of [-0.24, 0.24]) dk.box(0.045, 0.74, 0.045, wood, sx, 0.37, sz)
  dk.box(0.36, 0.14, 0.5, wood, 0.42, 0.65, 0)
  dk.ball(0.014, steel, 0.42, 0.65, 0.26)
  dk.box(0.74, 0.44, 0.03, black, -0.06, 1.1, -0.12) // écran
  dk.box(0.05, 0.16, 0.03, steel, -0.06, 0.85, -0.14)
  dk.box(0.26, 0.012, 0.16, steel, -0.06, 0.768, -0.12)
  dk.box(0.42, 0.016, 0.14, white, -0.08, 0.77, 0.12) // clavier
  const keyM = flat('#d5dbe8')
  for (let r = 0; r < 4; r++) for (let i = 0; i < 13; i++) dk.box(0.024, 0.01, 0.022, keyM, -0.265 + i * 0.0308, 0.781, 0.075 + r * 0.03)
  dk.ball(0.032, white, 0.22, 0.772, 0.12, 0.8, 0.5, 1.2) // souris
  dk.box(0.17, 0.38, 0.4, black, 0.42, 0.95, -0.02) // tour
  const led = flat('#2e5bff', { emissive: new THREE.Color('#2e5bff'), emissiveIntensity: 1.2 })
  dk.box(0.012, 0.3, 0.01, led, 0.36, 0.95, 0.185)
  dk.put(new THREE.TorusGeometry(0.052, 0.006, 6, 20), led, 0.435, 1.03, 0.185)
  dk.put(new THREE.TorusGeometry(0.052, 0.006, 6, 20), led, 0.435, 0.88, 0.185)
  const mug = flat('#2e5bff')
  dk.cyl(0.036, 0.032, 0.085, mug, -0.5, 0.803, 0.1)
  dk.put(new THREE.TorusGeometry(0.024, 0.007, 6, 14), mug, -0.54, 0.806, 0.1)
  // la chaise, un peu tournée, avec son coussin
  const cushion = flat('#2e5bff')
  dk.cyl(0.21, 0.2, 0.06, cushion, -0.1, 0.48, 0.62)
  dk.cyl(0.025, 0.025, 0.42, steel, -0.1, 0.25, 0.62)
  for (let i = 0; i < 5; i++) dk.box(0.2, 0.025, 0.035, steel, -0.1 + Math.cos(i * 1.257) * 0.1, 0.05, 0.62 + Math.sin(i * 1.257) * 0.1, 0, -i * 1.257)
  dk.box(0.34, 0.4, 0.05, cushion, -0.046, 0.82, 0.835, 0.1, 0.25)
  dk.box(0.05, 0.24, 0.02, steel, -0.042, 0.58, 0.845, 0.05, 0.25)
  dk.bake()
  let decor = 0
  const SW = 512
  const SH = 304
  const shade = (hex: string, k: number) => '#' + new THREE.Color(hex).multiplyScalar(k).getHexString()
  /** l'écran : une pièce vue de haut, en biais, qu'on redécore à chaque regard */
  const drawGame = (g: CanvasRenderingContext2D, t: number) => {
    const looks = [
      { wall: '#a9c6ee', wall2: '#8fb2e4', floor: '#d9b48a', sofa: '#2e5bff', rug: '#f4f0ff', bed: '#c9b6ff' },
      { wall: '#f3c6d4', wall2: '#e6aebf', floor: '#efe3d2', sofa: '#e9668a', rug: '#fff3d0', bed: '#ffd0dc' },
      { wall: '#2b2f52', wall2: '#22264a', floor: '#54506e', sofa: '#5a6cff', rug: '#8a7ae0', bed: '#3d63ff' },
      { wall: '#cfe3c2', wall2: '#b6d3a6', floor: '#c69a6a', sofa: '#e0a040', rug: '#f6ead0', bed: '#7fb069' },
    ][decor % 4]
    const sky = g.createLinearGradient(0, 0, 0, SH)
    sky.addColorStop(0, '#8fd0ff')
    sky.addColorStop(1, '#bff0c0')
    g.fillStyle = sky
    g.fillRect(0, 0, SW, SH)
    g.fillStyle = '#8fd07a'
    g.fillRect(0, 150, SW, SH)
    const ox = 256
    const oy = 92
    const iso = (x: number, y: number, z = 0): [number, number] => [ox + (x - y) * 21, oy + (x + y) * 10.5 - z * 21]
    const quad = (pts: [number, number][], col: string) => {
      g.fillStyle = col
      g.beginPath()
      pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)))
      g.closePath()
      g.fill()
    }
    const block = (x: number, y: number, w: number, d: number, h: number, col: string, z = 0) => {
      quad([iso(x, y, z + h), iso(x + w, y, z + h), iso(x + w, y + d, z + h), iso(x, y + d, z + h)], col)
      quad([iso(x, y + d, z + h), iso(x + w, y + d, z + h), iso(x + w, y + d, z), iso(x, y + d, z)], shade(col, 0.72))
      quad([iso(x + w, y, z + h), iso(x + w, y + d, z + h), iso(x + w, y + d, z), iso(x + w, y, z)], shade(col, 0.52))
    }
    // sol et deux murs
    quad([iso(0, 0), iso(8, 0), iso(8, 8), iso(0, 8)], looks.floor)
    g.strokeStyle = 'rgba(0,0,0,0.12)'
    for (let i = 1; i < 8; i++) {
      g.beginPath()
      g.moveTo(...iso(i, 0))
      g.lineTo(...iso(i, 8))
      g.stroke()
    }
    quad([iso(0, 0), iso(8, 0), iso(8, 0, 3.4), iso(0, 0, 3.4)], looks.wall)
    quad([iso(0, 0), iso(0, 8), iso(0, 8, 3.4), iso(0, 0, 3.4)], looks.wall2)
    quad([iso(0, 3, 1.2), iso(0, 5, 1.2), iso(0, 5, 2.8), iso(0, 3, 2.8)], '#d8f2ff') // fenêtre
    quad([iso(2.6, 0, 1.6), iso(4.4, 0, 1.6), iso(4.4, 0, 2.8), iso(2.6, 0, 2.8)], '#f7f2e6') // tableau : une étoile
    const [stx, sty] = iso(3.5, 0, 2.2)
    g.fillStyle = '#2e5bff'
    g.beginPath()
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * 6.283 - 1.571
      const r = i % 2 ? 2.6 : 9
      g.lineTo(stx + Math.cos(a) * r, sty + Math.sin(a) * r)
    }
    g.fill()
    quad([iso(2.2, 3), iso(6, 3), iso(6, 6.2), iso(2.2, 6.2)], looks.rug)
    block(5.6, 0.3, 2, 2.9, 0.6, looks.bed)
    block(5.6, 0.3, 2, 0.7, 0.25, '#ffffff', 0.6)
    block(0.4, 2.6, 1, 3, 0.55, looks.sofa)
    block(0.4, 2.6, 0.3, 3, 0.7, looks.sofa, 0.55)
    block(3.2, 4, 1.4, 1.1, 0.4, '#8a5a3a')
    block(6.9, 6.2, 0.6, 0.6, 0.5, '#c8743a') // plante
    const [plx, ply] = iso(7.2, 6.5, 1.1)
    g.fillStyle = '#3f9a5a'
    for (let i = 0; i < 7; i++) {
      g.beginPath()
      g.ellipse(plx + Math.cos(i * 0.9) * 9, ply + Math.sin(i * 0.9) * 6, 9, 5, i, 0, 6.3)
      g.fill()
    }
    // deux petits habitants : elle se promène, lui la suit
    const person = (x: number, y: number, top: string, hair: string, hop: number) => {
      const [px, py] = iso(x, y)
      g.fillStyle = 'rgba(0,0,0,0.2)'
      g.beginPath()
      g.ellipse(px, py, 8, 4, 0, 0, 6.3)
      g.fill()
      g.fillStyle = '#2a3350'
      g.fillRect(px - 4, py - 13 - hop, 8, 13)
      g.fillStyle = top
      g.fillRect(px - 6, py - 27 - hop, 12, 16)
      g.fillStyle = '#f2c8a4'
      g.beginPath()
      g.arc(px, py - 33 - hop, 6.5, 0, 6.3)
      g.fill()
      g.fillStyle = hair
      g.beginPath()
      g.arc(px, py - 35 - hop, 7, Math.PI, 0)
      g.fill()
      return [px, py - 46 - hop]
    }
    const a = t * 0.5
    const hop = Math.abs(Math.sin(t * 6)) * 2
    const [hx, hy] = person(4.2 + Math.sin(a) * 1.4, 5.6 + Math.cos(a) * 0.9, '#2e5bff', '#5a3a24', hop)
    person(4.2 + Math.sin(a - 0.9) * 1.4, 5.6 + Math.cos(a - 0.9) * 0.9, '#22242c', '#2a1a10', hop)
    if (Math.sin(t * 1.3) > 0) {
      g.fillStyle = '#ffffff'
      g.beginPath()
      g.arc(hx, hy - 6, 11, 0, 6.3)
      g.fill()
      g.fillStyle = '#e9466a'
      g.font = '15px sans-serif'
      g.textAlign = 'center'
      g.fillText('♥', hx, hy - 1)
    }
    // barre du bas : meubles à choisir, étoiles en poche
    g.fillStyle = 'rgba(14,20,52,0.9)'
    g.fillRect(0, SH - 44, SW, 44)
    for (let i = 0; i < 7; i++) {
      g.fillStyle = i === decor % 7 ? '#2e5bff' : 'rgba(255,255,255,0.14)'
      g.fillRect(14 + i * 42, SH - 37, 34, 30)
      g.fillStyle = [looks.sofa, looks.bed, '#8a5a3a', '#3f9a5a', '#f2c94c', looks.rug, looks.wall][i]
      g.fillRect(21 + i * 42, SH - 28, 20, 13)
    }
    g.fillStyle = '#ffd98a'
    g.font = 'bold 17px sans-serif'
    g.textAlign = 'right'
    g.fillText('✦ 46 000', SW - 16, SH - 16)
  }
  const screen = canvasTexture(SW, SH, (g) => drawGame(g, 0))
  const screenMat = lam({ map: screen.t, emissive: new THREE.Color('#ffffff'), emissiveMap: screen.t, emissiveIntensity: 0.55 })
  const sg = new THREE.PlaneGeometry(0.7, 0.405)
  trash.push(sg)
  const sm = new THREE.Mesh(sg, screenMat)
  sm.position.set(-0.06, 1.1, -0.103)
  desk.add(sm)
  let lastDraw = -1

  // ================= La platine, sur le grand coffre de l'atelier =================
  const DISC = { x: -10.4, z: 34.1 }
  const deck = place(DISC.x, 0.555, DISC.z - 0.02, Math.PI)
  const walnut = flat('#6b4327')
  const tk = kit(deck)
  tk.box(0.5, 0.1, 0.38, walnut, 0, 0.05, 0)
  tk.box(0.48, 0.008, 0.36, steel, 0, 0.103, 0)
  tk.cyl(0.155, 0.155, 0.016, black, -0.05, 0.114, 0, 0, 0, 0, 36)
  tk.cyl(0.022, 0.026, 0.04, steel, 0.19, 0.125, -0.12)
  tk.cyl(0.011, 0.011, 0.02, steel, 0.2, 0.115, 0.13)
  tk.cyl(0.011, 0.011, 0.02, steel, 0.16, 0.115, 0.13)
  tk.bake()
  const sleeveArt = canvasTexture(256, 256, (g) => {
    // pochette inventée : une plage au crépuscule, un palmier, une étoile
    const s = g.createLinearGradient(0, 0, 0, 256)
    s.addColorStop(0, '#2a1f6e')
    s.addColorStop(0.45, '#e0567a')
    s.addColorStop(0.68, '#ffb45a')
    g.fillStyle = s
    g.fillRect(0, 0, 256, 256)
    g.fillStyle = '#ffe9a8'
    g.beginPath()
    g.arc(160, 168, 34, 0, 6.3)
    g.fill()
    g.fillStyle = '#1f4f9a'
    g.fillRect(0, 170, 256, 50)
    g.fillStyle = 'rgba(255,220,150,0.7)'
    for (let i = 0; i < 9; i++) g.fillRect(140 + (i % 3) * 12 - i * 2, 174 + i * 5, 40 - i * 3, 2)
    g.fillStyle = '#e8c48a'
    g.beginPath()
    g.ellipse(70, 240, 190, 40, 0, 0, 6.3)
    g.fill()
    g.strokeStyle = '#1d1420'
    g.lineWidth = 9
    g.lineCap = 'round'
    g.beginPath()
    g.moveTo(66, 224)
    g.quadraticCurveTo(62, 150, 92, 84)
    g.stroke()
    g.lineWidth = 7
    for (const [ex, ey, cx, cy] of [[20, 96, 50, 56], [44, 60, 66, 46], [102, 40, 96, 54], [150, 66, 124, 46], [158, 108, 136, 72]]) {
      g.beginPath()
      g.moveTo(92, 84)
      g.quadraticCurveTo(cx, cy, ex, ey)
      g.stroke()
    }
    g.fillStyle = '#ffffff'
    g.beginPath()
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * 6.283 - 1.571
      const r = i % 2 ? 4 : 15
      g.lineTo(206 + Math.cos(a) * r, 46 + Math.sin(a) * r)
    }
    g.fill()
  })
  const flagArt = canvasTexture(192, 128, (g) => {
    // le drapeau de Porto Rico : cinq bandes, un triangle bleu, une étoile
    for (let i = 0; i < 5; i++) {
      g.fillStyle = i % 2 ? '#ffffff' : '#e0343e'
      g.fillRect(0, (i * 128) / 5, 192, 128 / 5 + 1)
    }
    g.fillStyle = '#2b62c8'
    g.beginPath()
    g.moveTo(0, 0)
    g.lineTo(108, 64)
    g.lineTo(0, 128)
    g.fill()
    g.fillStyle = '#ffffff'
    g.beginPath()
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * 6.283 - 1.571
      const r = i % 2 ? 8 : 21
      g.lineTo(36 + Math.cos(a) * r, 64 + Math.sin(a) * r)
    }
    g.fill()
  })
  const discArt = canvasTexture(256, 256, (g) => {
    g.fillStyle = '#141318'
    g.fillRect(0, 0, 256, 256)
    g.strokeStyle = 'rgba(255,255,255,0.09)'
    for (let r = 48; r < 126; r += 4) {
      g.beginPath()
      g.arc(128, 128, r, 0, 6.3)
      g.stroke()
    }
    g.fillStyle = '#2e5bff'
    g.beginPath()
    g.arc(128, 128, 42, 0, 6.3)
    g.fill()
    g.fillStyle = '#ffd98a'
    g.fillRect(122, 92, 12, 22)
    g.fillStyle = '#ffffff'
    g.beginPath()
    g.arc(128, 128, 5, 0, 6.3)
    g.fill()
  })
  const card = (w: number, h: number, t: THREE.Texture, parent: THREE.Object3D, x: number, y: number, z: number, rx = 0, ry = 0) => {
    const geo = new THREE.PlaneGeometry(w, h)
    trash.push(geo)
    const me = new THREE.Mesh(geo, lam({ map: t, side: THREE.DoubleSide }))
    me.position.set(x, y, z)
    me.rotation.set(rx, ry, 0)
    parent.add(me)
    return me
  }
  const disc = new THREE.Group()
  disc.position.set(-0.05, 0.126, 0)
  deck.add(disc)
  const dg = new THREE.CircleGeometry(0.148, 40)
  dg.rotateX(-Math.PI / 2)
  trash.push(dg)
  disc.add(new THREE.Mesh(dg, lam({ map: discArt.t })))
  const arm = new THREE.Group()
  arm.position.set(0.19, 0.15, -0.12)
  deck.add(arm)
  const ak = kit(arm)
  ak.box(0.008, 0.008, 0.22, steel, 0, 0, 0.11)
  ak.box(0.02, 0.014, 0.035, black, 0, -0.006, 0.225)
  ak.bake()
  card(0.3, 0.3, sleeveArt.t, deck, -0.47, 0.15, -0.235, -0.2)
  const flag = card(0.24, 0.16, flagArt.t, deck, 0.47, 0.42, -0.12)
  const pole = kit(deck)
  pole.cyl(0.006, 0.006, 0.5, flat('#d9b35a'), 0.35, 0.25, -0.12)
  pole.cyl(0.04, 0.045, 0.02, walnut, 0.35, 0.01, -0.12)
  // le chapeau de paille des campagnes de là-bas
  const straw = flat('#e2c27e')
  pole.put(new THREE.CylinderGeometry(0.1, 0.19, 0.028, 22), straw, 0.47, 0.016, 0.08)
  pole.put(new THREE.CylinderGeometry(0.055, 0.085, 0.085, 18), straw, 0.47, 0.065, 0.08)
  pole.cyl(0.087, 0.09, 0.02, flat('#e0343e'), 0.47, 0.036, 0.08)
  pole.bake()

  // ================= Le bolide rouge, sur son socle dans la salle à manger =================
  const RED = { x: 4.06, z: 27.45 }
  const stand = place(RED.x, 0, RED.z)
  const sk = kit(stand)
  sk.box(0.52, 0.78, 1.02, flat('#f4efe4'), 0, 0.39, 0)
  sk.box(0.56, 0.04, 1.06, black, 0, 0.8, 0)
  const check = canvasTexture(128, 32, (g) => {
    for (let i = 0; i < 16; i++) for (let j = 0; j < 4; j++) {
      g.fillStyle = (i + j) % 2 ? '#f7f4ee' : '#15130f'
      g.fillRect(i * 8, j * 8, 8, 8)
    }
  })
  sk.bake()
  card(1.02, 0.14, check.t, stand, 0.262, 0.66, 0, 0, Math.PI / 2)
  card(0.52, 0.14, check.t, stand, 0, 0.66, 0.512)
  const racer = new THREE.Group()
  racer.position.set(0, 0.822, 0)
  racer.rotation.y = 0.12
  stand.add(racer)
  const rosso = flat('#d8141c', { emissive: new THREE.Color('#5a0006'), emissiveIntensity: 0.5 })
  const giallo = flat('#ffd21f')
  const rk = kit(racer) // repère : +z vers l'avant
  rk.box(0.2, 0.012, 0.6, black, 0, 0.032, -0.02)
  rk.box(0.1, 0.07, 0.36, rosso, 0, 0.078, -0.06)
  rk.put(new THREE.CylinderGeometry(0.018, 0.05, 0.3, 14), rosso, 0, 0.07, 0.27, Math.PI / 2, 0, 0, 1, 1, 0.75) // nez
  for (const s of [-1, 1]) {
    rk.put(new THREE.BoxGeometry(0.075, 0.06, 0.26), rosso, s * 0.085, 0.07, -0.08, 0, s * -0.08)
    rk.box(0.06, 0.04, 0.012, black, s * 0.09, 0.076, 0.052)
    rk.box(0.11, 0.006, 0.01, black, s * 0.09, 0.075, 0.24, 0, 0, s * -0.1)
    rk.box(0.11, 0.006, 0.01, black, s * 0.09, 0.085, -0.27, 0, 0, s * -0.1)
    rk.box(0.006, 0.05, 0.075, rosso, s * 0.19, 0.045, 0.42)
    rk.box(0.006, 0.1, 0.09, rosso, s * 0.1, 0.15, -0.38)
    rk.box(0.004, 0.04, 0.03, black, s * 0.05, 0.13, 0.05) // rétroviseurs
  }
  rk.box(0.38, 0.008, 0.06, rosso, 0, 0.032, 0.42)
  rk.box(0.34, 0.006, 0.03, giallo, 0, 0.046, 0.395)
  rk.box(0.2, 0.01, 0.07, rosso, 0, 0.185, -0.38)
  rk.box(0.2, 0.008, 0.035, black, 0, 0.155, -0.37)
  rk.box(0.014, 0.1, 0.03, black, 0, 0.11, -0.36)
  rk.put(new THREE.CylinderGeometry(0.012, 0.042, 0.28, 12), rosso, 0, 0.118, -0.17, -Math.PI / 2, 0, 0, 0.8, 1, 1.2) // capot moteur
  rk.box(0.006, 0.07, 0.16, rosso, 0, 0.15, -0.2)
  rk.ball(0.031, giallo, 0, 0.135, 0.0) // casque
  rk.box(0.05, 0.016, 0.02, black, 0, 0.138, 0.024)
  rk.put(new THREE.TorusGeometry(0.052, 0.006, 6, 20, Math.PI), black, 0, 0.14, 0.0, -Math.PI / 2, 0, 0)
  rk.box(0.007, 0.05, 0.007, black, 0, 0.122, 0.052)
  rk.bake()
  const number = canvasTexture(96, 64, (g) => {
    g.fillStyle = '#d8141c'
    g.fillRect(0, 0, 96, 64)
    g.fillStyle = '#ffffff'
    g.font = 'italic bold 54px sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText('46', 48, 35)
  })
  card(0.05, 0.036, number.t, racer, 0, 0.1165, 0.185, -Math.PI / 2 + 0.16, 0)
  const wheel = (parent: THREE.Object3D, x: number, y: number, z: number, r: number, w: number, hub: THREE.Material) => {
    const g = new THREE.Group()
    g.position.set(x, y, z)
    parent.add(g)
    const k = kit(g)
    k.cyl(r, r, w, rubber, 0, 0, 0, 0, 0, Math.PI / 2, 22)
    k.cyl(r * 0.58, r * 0.58, w * 1.04, hub, 0, 0, 0, 0, 0, Math.PI / 2, 16)
    for (let i = 0; i < 5; i++) k.box(w * 1.08, r * 1.02, r * 0.14, rubber, 0, 0, 0, i * 1.2566)
    k.bake()
    return g
  }
  const fast = [-1, 1].flatMap((s) => [wheel(racer, s * 0.16, 0.058, 0.25, 0.056, 0.055, giallo), wheel(racer, s * 0.155, 0.06, -0.27, 0.06, 0.075, giallo)])

  // ================= La berline noire, garée sur la table de la cuisine =================
  // Carrosserie galbée : des coupes successives reliées entre elles (ligne de toit tendue, épaules marquées).
  const CAR = { x: 13.28, z: 30.2 }
  const sedan = place(CAR.x, 0.836, CAR.z, -2.5, 1.2)
  const gloss = (color: string, specular: string, shininess: number) => {
    const m = new THREE.MeshPhongMaterial({ color, specular, shininess, side: THREE.DoubleSide })
    trash.push(m)
    return m
  }
  const paint = gloss('#10131b', '#8ea4cf', 34)
  const glass = gloss('#3c4a63', '#c8d8f4', 60)
  const chrome = flat('#cfd5df')
  const headlight = flat('#eef3ff', { emissive: new THREE.Color('#dfe9ff'), emissiveIntensity: 0.3 })
  const taillight = flat('#c81e28', { emissive: new THREE.Color('#ff1e28'), emissiveIntensity: 0.3 })
  /** courbe lisse passant par des points (x croissant) */
  const curve = (pts: [number, number][]) => (x: number) => {
    let i = 0
    while (i < pts.length - 2 && x > pts[i + 1][0]) i++
    const [x0, y0] = pts[i]
    const [x1, y1] = pts[i + 1]
    const slope = (k: number) => {
      const a = pts[Math.max(0, k - 1)]
      const b = pts[Math.min(pts.length - 1, k + 1)]
      return (b[1] - a[1]) / (b[0] - a[0])
    }
    const h = x1 - x0
    const u = THREE.MathUtils.clamp((x - x0) / h, 0, 1)
    const u2 = u * u
    const u3 = u2 * u
    return (2 * u3 - 3 * u2 + 1) * y0 + (u3 - 2 * u2 + u) * h * slope(i) + (-2 * u3 + 3 * u2) * y1 + (u3 - u2) * h * slope(i + 1)
  }
  /** relie des coupes (demi-profil [largeur, hauteur], symétrique) et range chaque facette dans sa matière */
  const loft = (x0: number, x1: number, n: number, half: (x: number) => [number, number][], pick: (x: number, ring: number, y: number) => THREE.Material) => {
    const xs = Array.from({ length: n + 1 }, (_, i) => x0 + ((x1 - x0) * i) / n)
    const rings = xs.map((x) => {
      const h = half(x)
      return [...h.map(([w, y]) => [x, y, w]), ...h.slice(0, -1).reverse().map(([w, y]) => [x, y, -w])]
    })
    const m = rings[0].length
    const all = new THREE.BufferGeometry()
    all.setAttribute('position', new THREE.Float32BufferAttribute(rings.flat(2), 3))
    const idx: number[] = []
    for (let i = 0; i < n; i++) for (let j = 0; j < m - 1; j++) idx.push(i * m + j, i * m + j + 1, (i + 1) * m + j, (i + 1) * m + j, i * m + j + 1, (i + 1) * m + j + 1)
    for (const e of [0, n]) for (let j = 1; j < m - 1; j++) idx.push(e * m, e ? e * m + j : e * m + j + 1, e ? e * m + j + 1 : e * m + j)
    all.setIndex(idx)
    all.computeVertexNormals()
    const pos = all.getAttribute('position')
    const nor = all.getAttribute('normal')
    const by = new Map<THREE.Material, number[]>()
    for (let t = 0; t < idx.length; t += 3) {
      const tri = [idx[t], idx[t + 1], idx[t + 2]]
      const mx = (pos.getX(tri[0]) + pos.getX(tri[1]) + pos.getX(tri[2])) / 3
      const my = (pos.getY(tri[0]) + pos.getY(tri[1]) + pos.getY(tri[2])) / 3
      const j = Math.min(...tri.map((v) => v % m))
      const mat = pick(mx, Math.min(j, m - 2 - j), my)
      by.set(mat, [...(by.get(mat) ?? []), ...tri])
    }
    for (const [mat, list] of by) {
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute(list.flatMap((v) => [pos.getX(v), pos.getY(v), pos.getZ(v)]), 3))
      g.setAttribute('normal', new THREE.Float32BufferAttribute(list.flatMap((v) => [nor.getX(v), nor.getY(v), nor.getZ(v)]), 3))
      trash.push(g)
      sedan.add(new THREE.Mesh(g, mat))
    }
    all.dispose()
  }
  // repère : +x vers l'avant ; longueur 51,5 cm, largeur 20,7 cm, empattement 30,8 cm
  const beltY = curve([[-0.2575, 0.094], [-0.246, 0.108], [-0.2, 0.1135], [-0.12, 0.111], [0, 0.106], [0.1, 0.1015], [0.17, 0.095], [0.225, 0.084], [0.25, 0.073], [0.2575, 0.06]])
  const wide = curve([[-0.2575, 0.078], [-0.246, 0.09], [-0.2, 0.1], [-0.1, 0.1035], [0.1, 0.103], [0.18, 0.0985], [0.225, 0.09], [0.25, 0.073], [0.2575, 0.06]])
  const floorY = curve([[-0.2575, 0.042], [-0.246, 0.032], [-0.2, 0.021], [0.2, 0.019], [0.245, 0.024], [0.2575, 0.034]])
  const SIDE: [number, number][] = [[0, 0], [0.9, 0], [0.965, 0.08], [0.985, 0.25], [0.99, 0.42], [1, 0.58], [0.995, 0.7], [0.972, 0.79], [0.95, 0.87], [0.9, 0.95], [0.76, 1], [0.5, 1.025], [0.25, 1.04], [0, 1.045]]
  loft(
    -0.2575, 0.2575, 90,
    (x) => {
      const w = wide(x)
      const lo = floorY(x)
      const hi = beltY(x)
      return SIDE.map(([a, b]) => [a * w, lo + (hi - lo) * b])
    },
    (x, ring) => (ring >= 6 && ring <= 9 && x > 0.196 && x < 0.243 - (ring - 6) * 0.004 ? headlight : ring >= 6 && ring <= 9 && x < -0.222 ? taillight : ring <= 1 ? rubber : paint),
  )
  const roofY = curve([[-0.205, 0.113], [-0.17, 0.128], [-0.12, 0.149], [-0.07, 0.1605], [-0.025, 0.1635], [0.02, 0.157], [0.06, 0.137], [0.118, 0.1]])
  const CABIN: [number, number][] = [[1, 0], [0.965, 0.2], [0.93, 0.4], [0.885, 0.6], [0.835, 0.78], [0.77, 0.9], [0.65, 0.965], [0.4, 0.995], [0, 1]]
  loft(
    -0.205, 0.118, 80,
    (x) => {
      const lo = beltY(x) - 0.006
      const hi = Math.max(lo + 0.001, roofY(x))
      const w = 0.0885 - 0.01 * THREE.MathUtils.smoothstep(Math.abs(x + 0.03), 0.09, 0.17)
      const k = THREE.MathUtils.clamp((hi - lo) / 0.056, 0, 1) // le pare-brise et la lunette restent larges
      return CABIN.map(([a, b]) => [w * (1 - (1 - a) * k), lo + (hi - lo) * b])
    },
    (x, ring) => {
      const side = ring < 4
      if (side) return x < -0.128 || Math.abs(x + 0.034) < 0.005 || x > 0.084 ? paint : glass
      if (ring < 6) return paint // montants et arête du toit
      return x < 0.022 && x > -0.108 ? paint : glass
    },
  )
  const ck = kit(sedan)
  for (const s of [-1, 1]) {
    for (const x of [-0.153, 0.155]) ck.cyl(0.0425, 0.0425, 0.02, rubber, x, 0.039, s * (wide(x) - 0.0092), Math.PI / 2, 0, 0, 28) // passages de roue
    for (let i = 0; i < 12; i++) {
      // jonc chromé au bas des vitres
      const x = -0.118 + i * 0.0165
      ck.box(0.0172, 0.0022, 0.003, chrome, x, beltY(x) + 0.0012, s * 0.0884, 0, 0, (beltY(x + 0.01) - beltY(x - 0.01)) / 0.02)
    }
    ck.ball(0.011, paint, 0.068, 0.114, s * 0.1, 0.75, 0.62, 1.05) // rétroviseurs
    for (const x of [-0.008, -0.098]) ck.box(0.024, 0.004, 0.005, chrome, x, 0.0885, s * (wide(x) + 0.0002))
    ck.box(0.19, 0.005, 0.004, rubber, 0, 0.03, s * (wide(0) - 0.001))
    ck.cyl(0.006, 0.006, 0.012, chrome, -0.254, 0.034, s * 0.055, 0, 0, Math.PI / 2, 12) // échappements
    ck.box(0.006, 0.008, 0.03, rubber, 0.2525, 0.038, s * 0.048, 0, s * 0.35)
  }
  ck.box(0.006, 0.021, 0.068, rubber, 0.2565, 0.0545, 0) // calandre à lames
  for (const y of [0.0655, 0.0435]) ck.box(0.0075, 0.002, 0.072, chrome, 0.2568, y, 0)
  for (let i = 0; i < 4; i++) ck.box(0.0075, 0.0012, 0.066, steel, 0.2568, 0.0475 + i * 0.0045, 0)
  ck.bake()
  const plateArt = canvasTexture(128, 32, (g) => {
    g.fillStyle = '#f7f4ee'
    g.fillRect(0, 0, 128, 32)
    g.fillStyle = '#15130f'
    g.font = 'bold 25px sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText('STELLA', 64, 18)
  })
  card(0.056, 0.014, plateArt.t, sedan, -0.2592, 0.07, 0, 0, -Math.PI / 2)
  card(0.05, 0.0125, plateArt.t, sedan, 0.2592, 0.033, 0, 0, Math.PI / 2)
  for (const s of [-1, 1]) for (const x of [-0.153, 0.155]) wheel(sedan, x, 0.037, s * (wide(x) - 0.0115), 0.037, 0.027, chrome).rotation.y = Math.PI / 2
  // deux faisceaux sur la table quand elle répond à la clé
  const beamTex = canvasTexture(64, 64, (g) => {
    const b = g.createRadialGradient(0, 32, 2, 0, 32, 64)
    b.addColorStop(0, 'rgba(235,242,255,1)')
    b.addColorStop(1, 'rgba(235,242,255,0)')
    g.fillStyle = b
    g.beginPath()
    g.moveTo(0, 26)
    g.lineTo(64, 2)
    g.lineTo(64, 62)
    g.lineTo(0, 38)
    g.fill()
  })
  const beamMat = new THREE.MeshBasicMaterial({ map: beamTex.t, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending })
  const beamGeo = new THREE.PlaneGeometry(0.42, 0.2)
  beamGeo.rotateX(-Math.PI / 2)
  trash.push(beamMat, beamGeo)
  for (const s of [-1, 1]) {
    const b = new THREE.Mesh(beamGeo, beamMat)
    b.position.set(0.46, 0.004, s * 0.066)
    sedan.add(b)
  }
  // ses clés, à côté, avec une étoile
  const keys = kit(place(CAR.x - 0.42, 0.838, CAR.z + 0.28, 0.6))
  keys.box(0.03, 0.012, 0.055, black, 0, 0.006, 0)
  keys.put(new THREE.TorusGeometry(0.016, 0.0025, 6, 18), chrome, 0, 0.004, 0.042, Math.PI / 2)
  keys.put(new THREE.OctahedronGeometry(0.016), flat('#2e5bff'), 0.01, 0.008, 0.068, 0, 0.4, 0, 1, 0.4, 1)
  keys.bake()

  const spots: Eggs['spots'] = [
    { id: 'deny', ...DENY },
    { id: 'jude', ...JUDE },
    { id: 'pc', ...PC },
    { id: 'vinyle', ...DISC },
    { id: 'bolide', ...RED },
    { id: 'berline', ...CAR },
  ]
  const ease = (x: number) => THREE.MathUtils.smoothstep(x, 0, 1)
  /** monte en `a` secondes, tient, redescend : 0 → 1 → 0 */
  const pulse = (s: number, a: number, hold: number, b: number) => (s < a ? ease(s / a) : s < a + hold ? 1 : 1 - ease((s - a - hold) / b))

  return {
    spots,
    trigger(id) {
      since[id] = 0
      if (id === 'pc') {
        decor++
        lastDraw = -1
      }
    },
    update(t, dt, px, pz) {
      for (const k of Object.keys(since) as EggId[]) since[k] += dt
      // Deny : il surveille, tourne la tête de temps en temps ; quand on vient le voir, il bondit et nous fixe
      const d = since.deny
      const look = Math.atan2(px - DENY.x, pz - DENY.z) - Math.PI
      const wrap = Math.atan2(Math.sin(look), Math.cos(look))
      const stare = pulse(d, 0.25, 4, 1)
      dh.g.rotation.y = THREE.MathUtils.lerp(Math.sin(t * 0.5) * Math.sin(t * 0.23) * 1.1, THREE.MathUtils.clamp(wrap, -1.2, 1.2), stare)
      dh.g.rotation.z = Math.sin(t * 0.8) * 0.05 * (1 - stare) + (d < 3 ? Math.sin(d * 5) * 0.14 * stare : 0)
      deny.position.y = 0.45 + (d < 0.9 ? Math.abs(Math.sin(d * 7)) * 0.13 * (1 - d / 0.9) : 0)
      // Jude : il boude face au mur, se retourne quand on l'appelle, puis retourne au coin
      const j = since.jude
      const face = Math.atan2(px - JUDE.x, pz - JUDE.z)
      const turn = pulse(j, 0.8, 3.2, 1.2)
      let delta = face - CORNER
      delta = Math.atan2(Math.sin(delta), Math.cos(delta))
      jude.rotation.y = CORNER + delta * turn
      jh.g.rotation.x = 0.28 * (1 - turn) + Math.sin(t * 0.9) * 0.03
      jh.g.rotation.z = Math.sin(j * 4) * 0.1 * turn
      // l'écran ne se redessine que si l'on est dans le coin, et pas à chaque image
      if ((px - PC.x) ** 2 + (pz - PC.z) ** 2 < 36 && t - lastDraw > 0.12) {
        drawGame(screen.g, t)
        screen.t.needsUpdate = true
        lastDraw = t
      }
      // platine : elle tourne toujours ; le bras se pose et le drapeau s'agite quand on lance la musique
      const v = since.vinyle
      const play = pulse(v, 0.4, 7.2, 0.8)
      disc.rotation.y -= dt * (1.2 + play * 2.3)
      arm.rotation.y = -0.1 - play * 0.42
      arm.rotation.x = 0.03 + 0.05 * play
      flag.rotation.y = Math.sin(t * 1.4) * 0.12 + Math.sin(t * 9.8) * 0.2 * play
      deck.position.y = 0.555 + Math.abs(Math.sin(t * 4.92)) * 0.006 * play
      // bolide : les roues s'emballent, la voiture tremble sur son socle
      const b = since.bolide
      const rev = pulse(b, 0.5, 1.3, 0.9)
      for (const w of fast) w.rotation.x += dt * (rev * 42)
      racer.position.x = rev * Math.sin(b * 90) * 0.0025
      racer.position.z = rev * 0.03
      racer.rotation.x = -rev * 0.02
      // berline : deux appels de phares, puis les feux restent allumés un moment
      const c = since.berline
      const on = c < 0.09 || (c > 0.19 && c < 0.28) ? 1 : c > 0.6 ? pulse(c - 0.6, 0.3, 4, 1.2) : 0
      headlight.emissiveIntensity = 0.3 + on * 2
      taillight.emissiveIntensity = 0.3 + on * 1.6
      beamMat.opacity = on * 0.55
    },
    dispose() {
      trash.forEach((x) => x.dispose())
      for (const a of [screen, plateArt, sleeveArt, flagArt, discArt, check, number, beamTex]) a.t.dispose()
    },
  }
}
