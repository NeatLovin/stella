import * as THREE from 'three'

// Petits détails posés dans le jardin : un banc vert face au bassin avec un chapeau de paille,
// un arrosoir sur la terrasse, près des géraniums, la barque verte de Monet amarrée près de la berge.
// (Le chevalet est dans l'atelier, à l'intérieur de la maison.)

type Spot = { x: number; z: number; rot?: number }

export function buildProps(scene: THREE.Scene, green: THREE.Material, at: { bench: Spot; can: Spot; boat: Spot }) {
  const geos: THREE.BufferGeometry[] = []
  const mats = {
    wood: new THREE.MeshBasicMaterial({ color: '#7a4e32' }),
    woodLight: new THREE.MeshBasicMaterial({ color: '#a8754a' }),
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
    // orientation dans le repère de l'objet (lookAt viserait un point du monde, et la pièce partirait de travers)
    me.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), b.clone().sub(a).normalize())
    return me
  }
  const cyl = (rt: number, rb: number, h: number, x: number, y: number, z: number, m: THREE.Material, parent: THREE.Object3D, seg = 20) => {
    const me = mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m, parent)
    me.position.set(x, y, z)
    return me
  }
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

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
  hat.position.set(0.42, 0.475, -0.05)
  hat.rotation.set(0.06, 0.8, -0.04)
  bench.add(hat)
  cyl(0.24, 0.25, 0.014, 0, 0.007, 0, mats.straw, hat, 32) // bord
  cyl(0.12, 0.13, 0.13, 0, 0.075, 0, mats.strawDark, hat, 24) // calotte
  cyl(0.133, 0.133, 0.035, 0, 0.032, 0, mats.ribbon, hat, 24) // ruban
  const knot = box(0.06, 0.035, 0.02, 0.0, 0.032, 0.135, mats.ribbon, hat)
  knot.rotation.z = 0.4

  // ---------- l'arrosoir en zinc, posé sur la terrasse ----------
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
  // coque creuse : un bordé qui fait le tour, un fond au-dessus de l'eau, deux bancs
  const shell = outline(2.6, 0.95)
  shell.holes.push(new THREE.Path(outline(2.42, 0.79).getPoints(10).reverse()))
  const hullGeo = new THREE.ExtrudeGeometry(shell, { depth: 0.34, bevelEnabled: false, curveSegments: 14 })
  hullGeo.rotateX(-Math.PI / 2)
  mesh(hullGeo, mats.hull, boat).position.y = -0.08
  const floorGeo = new THREE.ShapeGeometry(outline(2.5, 0.87), 14)
  floorGeo.rotateX(-Math.PI / 2)
  mesh(floorGeo, mats.hullIn, boat).position.y = 0.07
  const gunwale = outline(2.66, 1.01)
  gunwale.holes.push(new THREE.Path(outline(2.4, 0.77).getPoints(10).reverse()))
  const gunGeo = new THREE.ExtrudeGeometry(gunwale, { depth: 0.025, bevelEnabled: false, curveSegments: 14 })
  gunGeo.rotateX(-Math.PI / 2)
  mesh(gunGeo, mats.woodLight, boat).position.y = 0.26 // plat-bord en bois clair
  for (const bx of [-0.5, 0.45]) box(0.2, 0.03, 0.82, bx, 0.21, 0, mats.woodLight, boat) // bancs
  const oar = (side: number) => {
    const o = beam(V(-0.75, 0.24, side * 0.16), V(0.62, 0.24, side * 0.24), 0.028, mats.wood, boat)
    const blade = box(0.34, 0.014, 0.1, 0.78, 0.24, side * 0.249, mats.wood, boat)
    blade.rotation.y = -side * 0.058
    return o
  }
  oar(1)
  oar(-1)
  // l'amarre, nouée à un piquet planté sur la berge
  beam(V(-1.28, 0.27, 0), V(-2.25, 0.42, 0.3), 0.014, mats.hullIn, boat)
  cyl(0.035, 0.045, 0.75, -2.25, 0.2, 0.3, mats.wood, boat, 10)
  cyl(0.05, 0.05, 0.05, -2.25, 0.42, 0.3, mats.hullIn, boat, 10)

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
    },
  }
}
