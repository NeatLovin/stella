import * as THREE from 'three'

// Petits détails posés dans le jardin : le chevalet de Monet avec une toile de nymphéas en cours,
// un tabouret et sa palette, un banc vert face au bassin avec un chapeau de paille, un arrosoir.

type Spot = { x: number; z: number; rot?: number }

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  draw(c.getContext('2d')!)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}

function rand(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

/** La toile : des nymphéas peints à grandes touches, reflets de saules, une ébauche pas tout à fait finie */
const lilyPainting = () =>
  canvasTex(320, 240, (g) => {
    const r = rand(9)
    const bg = g.createLinearGradient(0, 0, 0, 240)
    bg.addColorStop(0, '#5b78a8')
    bg.addColorStop(0.45, '#6f8fb8')
    bg.addColorStop(1, '#3f6a7a')
    g.fillStyle = bg
    g.fillRect(0, 0, 320, 240)
    // reflets de saules : longues touches verticales
    for (let i = 0; i < 70; i++) {
      g.strokeStyle = ['#3f6b55', '#557d5a', '#2f5547', '#7a9a6a'][Math.floor(r() * 4)]
      g.globalAlpha = 0.35 + r() * 0.3
      g.lineWidth = 3 + r() * 5
      const x = r() < 0.5 ? r() * 90 : 230 + r() * 90
      g.beginPath()
      g.moveTo(x, r() * 30)
      g.lineTo(x + (r() - 0.5) * 12, 60 + r() * 110)
      g.stroke()
    }
    // l'eau et le ciel : touches horizontales
    for (let i = 0; i < 260; i++) {
      g.strokeStyle = ['#9fb6d8', '#c8c4e6', '#e6d6e6', '#4f7aa0', '#7fa6c8', '#ffffff'][Math.floor(r() * 6)]
      g.globalAlpha = 0.25 + r() * 0.35
      g.lineWidth = 2 + r() * 3
      const x = r() * 320
      const y = r() * 240
      g.beginPath()
      g.moveTo(x, y)
      g.lineTo(x + 8 + r() * 20, y + (r() - 0.5) * 3)
      g.stroke()
    }
    // feuilles de nymphéas : ovales aplatis par la perspective
    for (let i = 0; i < 26; i++) {
      const y = 90 + r() * 150
      const s = 0.5 + (y - 90) / 150
      const x = r() * 320
      g.globalAlpha = 0.85
      g.fillStyle = ['#3f7a4a', '#5a9150', '#2f6a45', '#76a35a'][Math.floor(r() * 4)]
      g.beginPath()
      g.ellipse(x, y, 22 * s, 7 * s, (r() - 0.5) * 0.3, 0.2, Math.PI * 2 - 0.2)
      g.fill()
      // une fleur sur une feuille sur trois
      if (r() < 0.55) {
        g.fillStyle = r() < 0.5 ? '#f4b6c8' : '#fdf3f6'
        for (let k = 0; k < 5; k++) {
          g.beginPath()
          g.arc(x + (r() - 0.5) * 9 * s, y - 3 * s + (r() - 0.5) * 4 * s, 3.4 * s + r() * 1.6, 0, Math.PI * 2)
          g.fill()
        }
        g.fillStyle = '#f2c94c'
        g.beginPath()
        g.arc(x, y - 2 * s, 1.3 * s, 0, Math.PI * 2)
        g.fill()
      }
    }
    // le bord de la toile, laissé brut
    g.globalAlpha = 1
    g.strokeStyle = '#efe6d2'
    g.lineWidth = 6
    g.strokeRect(0, 0, 320, 240)
  })

/** Palette en bois avec ses taches de peinture */
const paletteTex = () =>
  canvasTex(128, 128, (g) => {
    g.fillStyle = '#c69a62'
    g.beginPath()
    g.ellipse(64, 64, 62, 48, 0, 0, Math.PI * 2)
    g.fill()
    g.globalCompositeOperation = 'destination-out'
    g.beginPath()
    g.arc(30, 78, 9, 0, Math.PI * 2) // trou du pouce
    g.fill()
    g.globalCompositeOperation = 'source-over'
    const dabs: [number, number, string][] = [
      [50, 28, '#ffffff'], [72, 26, '#f2c94c'], [94, 34, '#f4a7b9'], [106, 54, '#d0567a'],
      [104, 78, '#7fa6c8'], [90, 96, '#3d5fb0'], [66, 102, '#5a9150'], [46, 100, '#2f6a45'],
    ]
    for (const [x, y, c] of dabs) {
      g.fillStyle = c
      g.beginPath()
      g.ellipse(x, y, 7, 5, x, 0, Math.PI * 2)
      g.fill()
    }
    // mélanges au milieu
    g.globalAlpha = 0.7
    for (const [x, y, c] of [[64, 62, '#9fb6d8'], [76, 70, '#c8a0c8'], [58, 74, '#7aa07a']] as [number, number, string][]) {
      g.fillStyle = c
      g.beginPath()
      g.ellipse(x, y, 10, 6, 0.4, 0, Math.PI * 2)
      g.fill()
    }
  })

export function buildProps(scene: THREE.Scene, green: THREE.Material, at: { easel: Spot; bench: Spot; can: Spot; boat: Spot }) {
  const geos: THREE.BufferGeometry[] = []
  const textures = [lilyPainting(), paletteTex()]
  const [paintTex, palTex] = textures
  const mats = {
    wood: new THREE.MeshBasicMaterial({ color: '#7a4e32' }),
    woodLight: new THREE.MeshBasicMaterial({ color: '#a8754a' }),
    painting: new THREE.MeshBasicMaterial({ map: paintTex }),
    canvasBack: new THREE.MeshBasicMaterial({ color: '#e8dfcc' }),
    palette: new THREE.MeshBasicMaterial({ map: palTex, transparent: true, alphaTest: 0.5, side: THREE.DoubleSide }),
    straw: new THREE.MeshBasicMaterial({ color: '#e6c983' }),
    strawDark: new THREE.MeshBasicMaterial({ color: '#d9b866' }),
    ribbon: new THREE.MeshBasicMaterial({ color: '#2f5bea' }), // ruban bleu électrique
    zinc: new THREE.MeshBasicMaterial({ color: '#7f9a92' }),
    zincDark: new THREE.MeshBasicMaterial({ color: '#5f7a72' }),
    hull: new THREE.MeshBasicMaterial({ color: '#2f7a52' }),
    hullIn: new THREE.MeshBasicMaterial({ color: '#4c3a2c' }),
  }
  const root = new THREE.Group()
  scene.add(root)
  const mesh = (g: THREE.BufferGeometry, m: THREE.Material, parent: THREE.Object3D) => {
    geos.push(g)
    const me = new THREE.Mesh(g, m)
    parent.add(me)
    return me
  }
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material, parent: THREE.Object3D) => {
    const me = mesh(new THREE.BoxGeometry(w, h, d), m, parent)
    me.position.set(x, y, z)
    return me
  }
  /** poutre d'un point à un autre */
  const beam = (a: THREE.Vector3, b: THREE.Vector3, t: number, m: THREE.Material, parent: THREE.Object3D) => {
    const me = mesh(new THREE.BoxGeometry(t, t, a.distanceTo(b)), m, parent)
    me.position.copy(a).lerp(b, 0.5)
    me.lookAt(b)
    return me
  }
  const cyl = (rt: number, rb: number, h: number, x: number, y: number, z: number, m: THREE.Material, parent: THREE.Object3D, seg = 20) => {
    const me = mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m, parent)
    me.position.set(x, y, z)
    return me
  }
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

  // ---------- le chevalet (la toile regarde vers l'allée, le bassin derrière) ----------
  const easel = new THREE.Group()
  easel.position.set(at.easel.x, 0, at.easel.z)
  easel.rotation.y = at.easel.rot ?? 0
  root.add(easel)
  const legTop = V(0, 1.82, -0.06)
  beam(V(-0.38, 0, 0.14), legTop, 0.035, mats.wood, easel)
  beam(V(0.38, 0, 0.14), legTop, 0.035, mats.wood, easel)
  beam(V(0, 0, -0.62), V(0, 1.7, -0.1), 0.03, mats.wood, easel)
  box(0.62, 0.03, 0.05, 0, 0.62, 0.06, mats.wood, easel) // traverse
  box(1.0, 0.035, 0.09, 0, 0.9, 0.02, mats.woodLight, easel) // tablette qui porte la toile
  const canvasGrp = new THREE.Group()
  canvasGrp.position.set(0, 1.28, 0.03)
  canvasGrp.rotation.x = -0.1 // penchée comme le chevalet
  easel.add(canvasGrp)
  box(0.92, 0.7, 0.025, 0, 0, -0.016, mats.canvasBack, canvasGrp)
  const front = mesh(new THREE.PlaneGeometry(0.9, 0.68), mats.painting, canvasGrp)
  front.position.z = 0.0
  box(0.05, 0.04, 0.06, 0, 0.36, 0, mats.woodLight, canvasGrp) // serre-toile
  // tabouret et palette, un pinceau posé
  const stool = new THREE.Group()
  stool.position.set(0.62, 0, 0.5)
  easel.add(stool)
  cyl(0.17, 0.17, 0.04, 0, 0.46, 0, mats.woodLight, stool)
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2
    beam(V(Math.cos(a) * 0.2, 0, Math.sin(a) * 0.2), V(Math.cos(a) * 0.12, 0.45, Math.sin(a) * 0.12), 0.025, mats.wood, stool)
  }
  const pal = mesh(new THREE.PlaneGeometry(0.34, 0.34), mats.palette, stool)
  pal.rotation.x = -Math.PI / 2
  pal.rotation.z = 0.6
  pal.position.y = 0.485
  beam(V(-0.12, 0.49, 0.06), V(0.14, 0.5, -0.05), 0.008, mats.wood, stool) // pinceau
  cyl(0.009, 0.004, 0.03, 0.15, 0.5, -0.055, mats.ribbon, stool, 8).rotation.z = Math.PI / 2

  // ---------- banc vert face au bassin, chapeau de paille posé dessus ----------
  const bench = new THREE.Group()
  bench.position.set(at.bench.x, 0, at.bench.z)
  bench.rotation.y = at.bench.rot ?? 0
  root.add(bench)
  for (let i = 0; i < 5; i++) box(1.8, 0.035, 0.07, 0, 0.45, -0.18 + i * 0.09, green, bench)
  for (let i = 0; i < 4; i++) box(1.8, 0.07, 0.03, 0, 0.58 + i * 0.12, 0.25, green, bench)
  for (const lx of [-0.82, 0.82]) {
    box(0.06, 0.45, 0.06, lx, 0.225, -0.18, green, bench)
    box(0.06, 0.95, 0.06, lx, 0.475, 0.25, green, bench)
    box(0.06, 0.05, 0.5, lx, 0.68, 0.02, green, bench)
  }
  const hat = new THREE.Group()
  hat.position.set(0.42, 0.475, 0.02)
  hat.rotation.set(0.06, 0.8, -0.04)
  bench.add(hat)
  cyl(0.24, 0.25, 0.014, 0, 0.007, 0, mats.straw, hat, 32) // bord
  cyl(0.12, 0.13, 0.13, 0, 0.075, 0, mats.strawDark, hat, 24) // calotte
  cyl(0.133, 0.133, 0.035, 0, 0.032, 0, mats.ribbon, hat, 24) // ruban
  const knot = box(0.06, 0.035, 0.02, 0.0, 0.032, 0.135, mats.ribbon, hat)
  knot.rotation.z = 0.4

  // ---------- l'arrosoir en zinc, oublié au bord de l'allée ----------
  const can = new THREE.Group()
  can.position.set(at.can.x, 0, at.can.z)
  can.rotation.y = at.can.rot ?? -0.9
  root.add(can)
  cyl(0.13, 0.14, 0.27, 0, 0.135, 0, mats.zinc, can, 24)
  cyl(0.135, 0.135, 0.02, 0, 0.27, 0, mats.zincDark, can, 24)
  beam(V(0.1, 0.06, 0), V(0.42, 0.33, 0), 0.03, mats.zinc, can) // bec
  cyl(0.045, 0.02, 0.05, 0.43, 0.345, 0, mats.zincDark, can, 12).rotation.z = -0.9 // pomme d'arrosoir
  const handle = mesh(new THREE.TorusGeometry(0.11, 0.012, 6, 16, Math.PI), mats.zincDark, can)
  handle.position.set(-0.02, 0.27, 0)
  const back = mesh(new THREE.TorusGeometry(0.08, 0.012, 6, 12, Math.PI), mats.zincDark, can)
  back.position.set(-0.13, 0.16, 0)
  back.rotation.z = Math.PI / 2

  // ---------- la barque verte de Monet, amarrée près de la berge ----------
  const boat = new THREE.Group()
  boat.position.set(at.boat.x, 0, at.boat.z)
  boat.rotation.y = at.boat.rot ?? 0
  root.add(boat)
  const outline = (L: number, W: number) => {
    const sh = new THREE.Shape()
    sh.moveTo(-L / 2, 0)
    sh.quadraticCurveTo(-L / 2 + 0.15, W / 2, -L / 2 + 0.6, W / 2)
    sh.lineTo(L / 2 - 0.5, W / 2)
    sh.quadraticCurveTo(L / 2 - 0.05, W / 2, L / 2, 0.12)
    sh.lineTo(L / 2, -0.12)
    sh.quadraticCurveTo(L / 2 - 0.05, -W / 2, L / 2 - 0.5, -W / 2)
    sh.lineTo(-L / 2 + 0.6, -W / 2)
    sh.quadraticCurveTo(-L / 2 + 0.15, -W / 2, -L / 2, 0)
    return sh
  }
  const hullGeo = new THREE.ExtrudeGeometry(outline(2.6, 0.95), { depth: 0.32, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 2 })
  hullGeo.rotateX(-Math.PI / 2)
  mesh(hullGeo, mats.hull, boat).position.y = -0.12
  const floorGeo = new THREE.ShapeGeometry(outline(2.4, 0.8))
  floorGeo.rotateX(-Math.PI / 2)
  mesh(floorGeo, mats.hullIn, boat).position.y = 0.245
  box(0.08, 0.04, 0.84, -0.45, 0.27, 0, mats.woodLight, boat) // bancs
  box(0.08, 0.04, 0.84, 0.5, 0.27, 0, mats.woodLight, boat)
  const oar = (side: number) => {
    const o = beam(V(-0.7, 0.29, side * 0.3), V(0.55, 0.3, side * 0.36), 0.03, mats.woodLight, boat)
    box(0.32, 0.012, 0.11, 0.62, 0.3, side * 0.37, mats.woodLight, boat)
    return o
  }
  oar(1)
  oar(-1)
  beam(V(-1.3, 0.25, 0), V(-2.1, 0.05, 0.4), 0.012, mats.hullIn, boat) // l'amarre vers la berge

  return {
    update(t: number) {
      // la barque bouge à peine sur l'eau
      boat.position.y = Math.sin(t * 0.9) * 0.015
      boat.rotation.z = Math.sin(t * 0.7) * 0.015
      boat.rotation.x = Math.sin(t * 0.55 + 1) * 0.01
    },
    dispose() {
      scene.remove(root)
      geos.forEach((g) => g.dispose())
      Object.values(mats).forEach((m) => m.dispose())
      textures.forEach((t) => t.dispose())
    },
  }
}
