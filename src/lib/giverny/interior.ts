import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { loadImage, monetize } from '../monetize'

// L'intérieur de la maison de Monet, au rez-de-chaussée, dans le même repère que la maison du jardin
// (façade en z = 26,5, fond en z = 34,5, de x = -16 à x = 16). D'ouest en est, comme dans la vraie maison :
// le salon-atelier couvert de tableaux, le petit salon bleu, l'entrée avec l'escalier, la salle à manger jaune
// et la cuisine aux carreaux bleus. Volumes simples, textures peintes à la main dans un canevas, puis le même
// filtre « huile » que le jardin : léger pour un téléphone.

const FRONT = 26.6
const BACK = 34.4
const LEFT = -15.9
const RIGHT = 15.9
const CEIL = 3.3
const PARTS = [-9.5, -3.6, 3.6, 9.5] // cloisons entre les pièces
const DOOR_Z = 30.5 // milieu des passages entre les pièces
const DOOR_W = 1.5
const WINDOWS_X = [-14, -11, -8, -5, -2.4, 2.4, 5, 8, 11, 14] // fenêtres du rez-de-chaussée (comme la façade)

type Rect = [number, number, number, number] // x0, z0, x1, z1

let seed = 7
const rnd = () => {
  seed = (seed * 16807) % 2147483647
  return seed / 2147483647
}

/** Texture peinte : couleur de fond, puis des centaines de petites touches dans des teintes voisines */
function paintTexture(base: string, palette: string[], opts: { size?: number; strokes?: number; len?: number; repeat?: [number, number]; draw?: (g: CanvasRenderingContext2D, s: number) => void } = {}) {
  const size = opts.size ?? 256
  const c = document.createElement('canvas')
  c.width = c.height = size
  const g = c.getContext('2d')!
  g.fillStyle = base
  g.fillRect(0, 0, size, size)
  opts.draw?.(g, size)
  g.lineCap = 'round'
  const n = opts.strokes ?? 700
  const len = opts.len ?? 10
  for (let i = 0; i < n; i++) {
    g.strokeStyle = palette[Math.floor(rnd() * palette.length)]
    g.globalAlpha = 0.35 + rnd() * 0.4
    g.lineWidth = 2 + rnd() * 4
    const x = rnd() * size
    const y = rnd() * size
    const a = (rnd() - 0.5) * 0.8
    g.beginPath()
    g.moveTo(x, y)
    g.lineTo(x + Math.cos(a) * len * (0.5 + rnd()), y + Math.sin(a) * len * (0.5 + rnd()))
    g.stroke()
  }
  g.globalAlpha = 1
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  if (opts.repeat) t.repeat.set(...opts.repeat)
  return t
}

/** Un « tableau » de remplacement en attendant nos photos : nymphéas, meules, champs de coquelicots… */
function fakePainting(kind: number, w = 192, h = 144) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d')!
  const skies = [['#c9d6f0', '#f3dfe8'], ['#f6e3b4', '#f2b88a'], ['#bcd3e8', '#e8eef6'], ['#d7c8ec', '#f4d9c6']]
  const [s0, s1] = skies[kind % skies.length]
  const grd = g.createLinearGradient(0, 0, 0, h)
  grd.addColorStop(0, s0)
  grd.addColorStop(1, s1)
  g.fillStyle = grd
  g.fillRect(0, 0, w, h)
  g.lineCap = 'round'
  const dab = (x: number, y: number, col: string, len = 8, wid = 3) => {
    g.strokeStyle = col
    g.lineWidth = wid
    const a = (rnd() - 0.5) * 0.9
    g.beginPath()
    g.moveTo(x, y)
    g.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len)
    g.stroke()
  }
  if (kind % 4 === 0) {
    // nymphéas
    for (let i = 0; i < 900; i++) dab(rnd() * w, rnd() * h, ['#4f6fa8', '#6f8fc8', '#3f5f7a', '#8fa8d8', '#5a7a6a'][i % 5], 10, 3)
    for (let i = 0; i < 40; i++) {
      const x = rnd() * w
      const y = h * 0.3 + rnd() * h * 0.7
      for (let k = 0; k < 18; k++) dab(x + (rnd() - 0.5) * 16, y + (rnd() - 0.5) * 6, ['#3f7a4a', '#5a9a5a'][k % 2], 6, 3)
      for (let k = 0; k < 5; k++) dab(x + (rnd() - 0.5) * 5, y - 2 + (rnd() - 0.5) * 3, ['#f2a6c0', '#fbe0ea', '#ffffff'][k % 3], 3, 3)
    }
  } else if (kind % 4 === 1) {
    // champ de coquelicots
    for (let i = 0; i < 700; i++) dab(rnd() * w, h * 0.55 + rnd() * h * 0.45, ['#7a9a4a', '#a6b85a', '#5a8a3a'][i % 3], 8, 3)
    for (let i = 0; i < 160; i++) dab(rnd() * w, h * 0.6 + rnd() * h * 0.4, ['#e8322a', '#f05a3a'][i % 2], 3, 4)
    for (let i = 0; i < 300; i++) dab(rnd() * w, h * 0.42 + rnd() * h * 0.14, ['#5a7a5a', '#6a8a6a'][i % 2], 6, 3)
  } else if (kind % 4 === 2) {
    // le pont japonais
    for (let i = 0; i < 900; i++) dab(rnd() * w, rnd() * h, ['#3f7a4a', '#5a9a5a', '#2f5f4a', '#7aa85a'][i % 4], 9, 3)
    g.strokeStyle = '#4a9a6a'
    g.lineWidth = 6
    g.beginPath()
    g.arc(w / 2, h * 1.05, w * 0.42, Math.PI * 1.15, Math.PI * 1.85)
    g.stroke()
  } else {
    // meules au coucher du soleil
    for (let i = 0; i < 600; i++) dab(rnd() * w, h * 0.6 + rnd() * h * 0.4, ['#d9a35a', '#c98a4a', '#e8c27a'][i % 3], 9, 3)
    g.fillStyle = '#b8743a'
    g.beginPath()
    g.ellipse(w * 0.45, h * 0.62, w * 0.16, h * 0.18, 0, Math.PI, 0)
    g.fill()
    for (let i = 0; i < 200; i++) dab(w * 0.3 + rnd() * w * 0.3, h * 0.45 + rnd() * h * 0.18, ['#c9863a', '#e0a050', '#8a5a3a'][i % 3], 6, 3)
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/** Estampe japonaise (comme celles de la collection de Monet) */
function printTexture(k: number) {
  const c = document.createElement('canvas')
  c.width = 96
  c.height = 140
  const g = c.getContext('2d')!
  g.fillStyle = '#efe3c8'
  g.fillRect(0, 0, 96, 140)
  const hues = ['#2f4f8a', '#b8323a', '#3a6a4a', '#d9a35a']
  g.fillStyle = hues[k % 4]
  g.fillRect(0, 0, 96, 30 + (k % 3) * 8)
  g.fillStyle = '#1f2a3a'
  g.beginPath()
  g.ellipse(48, 95, 22, 30, 0, 0, Math.PI * 2)
  g.fill()
  g.fillStyle = hues[(k + 1) % 4]
  g.fillRect(30, 70, 36, 50)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/** Hauteur du rez-de-chaussée : on monte le perron (0,9 m) pour entrer */
export const FLOOR_Y = 0.9

export function buildInterior() {
  seed = 7
  // tout l'intérieur dans un groupe posé dans le jardin, à la hauteur du rez-de-chaussée : un seul monde ouvert
  const scene = new THREE.Group()
  scene.position.y = FLOOR_Y
  const lights = [new THREE.AmbientLight('#ffffff', 1.55), new THREE.DirectionalLight('#fff1d6', 1.4)]
  lights[1].position.set(-4, 6, -8) // la lumière entre par les fenêtres de la façade
  const dynamic = new Set<THREE.Object3D>() // ce qui ne doit pas être fusionné (tableaux, porte)

  const geos: THREE.BufferGeometry[] = []
  const mats: THREE.Material[] = []
  const texs: THREE.Texture[] = []
  const solid: Rect[] = [] // meubles où l'on ne passe pas
  const lam = (o: THREE.MeshLambertMaterialParameters) => {
    const m = new THREE.MeshLambertMaterial(o)
    mats.push(m)
    if (o.map) texs.push(o.map)
    return m
  }
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material, block = false) => {
    const g = new THREE.BoxGeometry(w, h, d)
    geos.push(g)
    const mesh = new THREE.Mesh(g, m)
    mesh.position.set(x, y, z)
    scene.add(mesh)
    if (block) solid.push([x - w / 2 - 0.25, z - d / 2 - 0.25, x + w / 2 + 0.25, z + d / 2 + 0.25])
    return mesh
  }
  const cyl = (rt: number, rb: number, h: number, x: number, y: number, z: number, m: THREE.Material, seg = 16) => {
    const g = new THREE.CylinderGeometry(rt, rb, h, seg)
    geos.push(g)
    const mesh = new THREE.Mesh(g, m)
    mesh.position.set(x, y, z)
    scene.add(mesh)
    return mesh
  }
  /** plan vertical, face tournée vers `facing` ('+z', '-z', '+x', '-x') */
  const panel = (w: number, h: number, x: number, y: number, z: number, m: THREE.Material, facing: '+z' | '-z' | '+x' | '-x') => {
    const g = new THREE.PlaneGeometry(w, h)
    if (facing === '-z') g.rotateY(Math.PI)
    if (facing === '+x') g.rotateY(Math.PI / 2)
    if (facing === '-x') g.rotateY(-Math.PI / 2)
    geos.push(g)
    const mesh = new THREE.Mesh(g, m)
    mesh.position.set(x, y, z)
    scene.add(mesh)
    return mesh
  }

  // ---------- matières peintes ----------
  const M = {
    ceiling: lam({ map: paintTexture('#f3ecdc', ['#e8dfcb', '#fbf6ea', '#e4dcd0'], { repeat: [6, 2] }) }),
    wood: lam({ map: paintTexture('#8a5a3a', ['#7a4a2e', '#9a6a46', '#6a4028', '#a87a52'], { len: 30, repeat: [8, 3], strokes: 900 }) }),
    tomette: lam({
      map: paintTexture('#b5573b', ['#a24a30', '#c66a48', '#9a4028'], {
        repeat: [6, 4],
        draw: (g, s) => {
          g.strokeStyle = '#7a3a28'
          g.lineWidth = 2
          for (let i = 0; i <= 8; i++) {
            g.beginPath()
            g.moveTo((i * s) / 8, 0)
            g.lineTo((i * s) / 8, s)
            g.moveTo(0, (i * s) / 8)
            g.lineTo(s, (i * s) / 8)
            g.stroke()
          }
        },
      }),
    }),
    checker: lam({
      map: paintTexture('#efe2c4', ['#e6d6b4', '#f6ecd4'], {
        repeat: [5, 4],
        strokes: 300,
        draw: (g, s) => {
          g.fillStyle = '#b8432e'
          const n = 4
          for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if ((i + j) % 2) g.fillRect((i * s) / n, (j * s) / n, s / n, s / n)
        },
      }),
    }),
    atelierWall: lam({ map: paintTexture('#e6d6b8', ['#dccaa8', '#efe2c8', '#d8c6a4'], { repeat: [4, 1] }) }),
    panelling: lam({ map: paintTexture('#6e4a30', ['#5e3e26', '#7e5a3a', '#8a6444'], { len: 24, repeat: [6, 1] }) }),
    blue: lam({ map: paintTexture('#9fc0d6', ['#8fb2cc', '#b2d0e2', '#86a8c2'], { repeat: [3, 1] }) }),
    blueTrim: lam({ color: '#3f78a8' }),
    hall: lam({ map: paintTexture('#efe3c0', ['#e6d8b0', '#f6ecd2', '#e2d2a6'], { repeat: [3, 1] }) }),
    yellow: lam({ map: paintTexture('#f6dc52', ['#f2cf3a', '#fae676', '#efc42a'], { repeat: [3, 1] }) }),
    yellowDeep: lam({ map: paintTexture('#efc021', ['#e6b418', '#f6cf40'], { repeat: [4, 1] }) }),
    tiles: lam({
      map: paintTexture('#f2f4fa', ['#e8ecf6'], {
        repeat: [4, 1.4],
        strokes: 120,
        draw: (g, s) => {
          // carreaux de Rouen : bleu et blanc, motif au centre
          const n = 4
          for (let i = 0; i < n; i++)
            for (let j = 0; j < n; j++) {
              const x = (i * s) / n
              const y = (j * s) / n
              g.strokeStyle = '#9fb2d0'
              g.lineWidth = 2
              g.strokeRect(x, y, s / n, s / n)
              g.fillStyle = (i + j) % 2 ? '#2f5fb0' : '#4a7ac8'
              g.beginPath()
              g.arc(x + s / n / 2, y + s / n / 2, s / n / 5, 0, Math.PI * 2)
              g.fill()
              g.strokeStyle = '#2f5fb0'
              g.beginPath()
              g.moveTo(x + 4, y + 4)
              g.lineTo(x + s / n - 4, y + s / n - 4)
              g.moveTo(x + s / n - 4, y + 4)
              g.lineTo(x + 4, y + s / n - 4)
              g.stroke()
            }
        },
      }),
    }),
    glass: lam({
      map: paintTexture('#e6eef8', ['#9fc88a', '#f2a6c0', '#f6d26a', '#cfe0f6', '#6fa05a'], { strokes: 400, len: 14 }),
      emissive: new THREE.Color('#e8f0ff'),
      emissiveIntensity: 0.55,
    }),
    white: lam({ color: '#f4efe4' }),
    cloth: lam({ color: '#fbf8f0' }),
    yellowWood: lam({ color: '#f2cf3a' }),
    darkWood: lam({ color: '#4a2e1e' }),
    copper: lam({ color: '#c8743a' }),
    iron: lam({ color: '#2a2a30' }),
    brass: lam({ color: '#d9b35a' }),
    wicker: lam({ map: paintTexture('#d9c08a', ['#c9a86a', '#e8d2a0'], { len: 6, strokes: 900 }) }),
    floral: lam({ map: paintTexture('#efe6d8', ['#e8a0b0', '#9fc88a', '#f2c6d0', '#b8d0a0'], { len: 5, strokes: 900 }) }),
    rug: lam({ map: paintTexture('#8a3a3a', ['#2f4f8a', '#d9a35a', '#6a2a2a', '#efe2c4'], { len: 8, strokes: 900 }) }),
    gold: lam({ color: '#c9a04a' }),
    frameDark: lam({ color: '#3a2a1e' }),
    doorBlue: lam({ map: paintTexture('#4f86a8', ['#5b93b5', '#4a7f9f', '#3f6f90'], { len: 30 }) }),
    porcelain: lam({ color: '#f2f5fb' }),
    plateBlue: lam({ color: '#3f6fc0' }),
  }

  // ---------- sols et plafond ----------
  const floor = (x0: number, x1: number, m: THREE.Material) => {
    const g = new THREE.PlaneGeometry(x1 - x0, BACK - FRONT)
    g.rotateX(-Math.PI / 2)
    geos.push(g)
    const mesh = new THREE.Mesh(g, m)
    mesh.position.set((x0 + x1) / 2, 0, (FRONT + BACK) / 2)
    scene.add(mesh)
  }
  floor(LEFT, PARTS[0], M.wood)
  floor(PARTS[0], PARTS[1], M.wood)
  floor(PARTS[1], PARTS[2], M.tomette)
  floor(PARTS[2], PARTS[3], M.checker)
  floor(PARTS[3], RIGHT, M.checker)
  {
    const g = new THREE.PlaneGeometry(RIGHT - LEFT, BACK - FRONT)
    g.rotateX(Math.PI / 2)
    geos.push(g)
    const mesh = new THREE.Mesh(g, M.ceiling)
    mesh.position.set(0, CEIL, (FRONT + BACK) / 2)
    scene.add(mesh)
  }

  // ---------- murs de chaque pièce ----------
  const rooms: { x0: number; x1: number; wall: THREE.Material; dado?: THREE.Material }[] = [
    { x0: LEFT, x1: PARTS[0], wall: M.atelierWall, dado: M.panelling },
    { x0: PARTS[0], x1: PARTS[1], wall: M.blue, dado: M.blueTrim },
    { x0: PARTS[1], x1: PARTS[2], wall: M.hall },
    { x0: PARTS[2], x1: PARTS[3], wall: M.yellow, dado: M.yellowDeep },
    { x0: PARTS[3], x1: RIGHT, wall: M.tiles },
  ]
  for (const r of rooms) {
    const w = r.x1 - r.x0
    const cx = (r.x0 + r.x1) / 2
    // mur du fond
    panel(w, CEIL, cx, CEIL / 2, BACK, r.wall, '-z')
    // façade : on la découpe autour des fenêtres et de la porte d'entrée
    const openings = WINDOWS_X.filter((x) => x > r.x0 && x < r.x1).map((x) => [x - 0.6, x + 0.6] as [number, number])
    if (r.x0 < 0 && r.x1 > 0) openings.push([-0.8, 0.8])
    openings.sort((a, b) => a[0] - b[0])
    let x = r.x0
    for (const [o0, o1] of openings) {
      if (o0 > x) panel(o0 - x, CEIL, (x + o0) / 2, CEIL / 2, FRONT, r.wall, '+z')
      const top = o0 > -0.9 && o1 < 0.9 ? 2.6 : 3.0
      const bottom = o0 > -0.9 && o1 < 0.9 ? 0 : 0.9
      panel(o1 - o0, CEIL - top, (o0 + o1) / 2, (CEIL + top) / 2, FRONT, r.wall, '+z')
      if (bottom > 0) panel(o1 - o0, bottom, (o0 + o1) / 2, bottom / 2, FRONT, r.wall, '+z')
      x = o1
    }
    if (x < r.x1) panel(r.x1 - x, CEIL, (x + r.x1) / 2, CEIL / 2, FRONT, r.wall, '+z')
    // soubassement (lambris, bande bleue, jaune plus soutenu)
    if (r.dado) {
      panel(w, 1, cx, 0.5, BACK - 0.01, r.dado, '-z')
      for (const [a, b] of [[r.x0, r.x1]]) {
        let xx = a
        for (const [o0, o1] of openings) {
          if (o0 > xx) panel(o0 - xx, 0.9, (xx + o0) / 2, 0.45, FRONT + 0.01, r.dado, '+z')
          xx = o1
        }
        if (xx < b) panel(b - xx, 0.9, (xx + b) / 2, 0.45, FRONT + 0.01, r.dado, '+z')
      }
    }
  }
  // murs des côtés et cloisons (avec un passage au milieu)
  const sideWall = (x: number, mLeft: THREE.Material, mRight: THREE.Material, door: boolean) => {
    const segs: [number, number][] = door ? [[FRONT, DOOR_Z - DOOR_W / 2], [DOOR_Z + DOOR_W / 2, BACK]] : [[FRONT, BACK]]
    for (const [z0, z1] of segs) {
      panel(z1 - z0, CEIL, x - 0.005, CEIL / 2, (z0 + z1) / 2, mLeft, '-x')
      panel(z1 - z0, CEIL, x + 0.005, CEIL / 2, (z0 + z1) / 2, mRight, '+x')
    }
    if (door) {
      panel(DOOR_W, CEIL - 2.3, x - 0.005, (CEIL + 2.3) / 2, DOOR_Z, mLeft, '-x')
      panel(DOOR_W, CEIL - 2.3, x + 0.005, (CEIL + 2.3) / 2, DOOR_Z, mRight, '+x')
      // encadrement de porte bleu, comme dans la maison
      for (const dz of [-DOOR_W / 2, DOOR_W / 2]) box(0.16, 2.3, 0.08, x, 1.15, DOOR_Z + dz, M.blueTrim)
      box(0.16, 0.1, DOOR_W + 0.16, x, 2.33, DOOR_Z, M.blueTrim)
    }
  }
  sideWall(LEFT, M.atelierWall, M.atelierWall, false)
  sideWall(RIGHT, M.tiles, M.tiles, false)
  for (let i = 0; i < PARTS.length; i++) sideWall(PARTS[i], rooms[i].wall, rooms[i + 1].wall, true)

  // fenêtres : la lumière du jardin à travers les vitres, cadres blancs
  for (const wx of WINDOWS_X) {
    panel(1.2, 2.1, wx, 1.95, FRONT + 0.02, M.glass, '+z')
    for (const dx of [-0.6, 0, 0.6]) box(0.07, 2.1, 0.06, wx + dx, 1.95, FRONT + 0.04, M.white)
    for (const y of [0.9, 1.6, 2.3, 3.0]) box(1.25, 0.06, 0.06, wx, y, FRONT + 0.04, M.white)
  }
  // la porte d'entrée vue de l'intérieur : deux battants bleus vitrés (comme sur l'écran de la porte)
  const doorLeaves: { pivot: THREE.Group; side: number }[] = []
  {
    // les battants eux-mêmes sont ceux de la porte du jardin (verts dehors, bleus dedans), qui s'ouvrent vers l'intérieur
    box(1.72, 0.1, 0.08, 0, 2.62, FRONT + 0.04, M.blueTrim)
    for (const dx of [-0.86, 0.86]) box(0.1, 2.6, 0.08, dx, 1.3, FRONT + 0.04, M.blueTrim)
    // le petit mot collé dessus : sur le mur à côté de la porte (la porte, elle, reste ouverte)
    panel(0.42, 0.3, 1.25, 1.6, FRONT + 0.02, M.cloth, '+z').rotation.z = -0.05
  }

  // ---------- les tableaux ----------
  const frames: { mesh: THREE.Mesh; w: number; h: number; mat: THREE.MeshLambertMaterial; rank: number }[] = []
  const painting = (w: number, h: number, x: number, y: number, z: number, facing: '+z' | '-z' | '+x' | '-x', kind: number, frame = M.gold) => {
    const along = facing === '+x' || facing === '-x' ? 'z' : 'x'
    const n = facing === '+z' ? 1 : facing === '-z' ? -1 : facing === '+x' ? 1 : -1
    const fw = along === 'x' ? w + 0.16 : 0.05
    const fd = along === 'z' ? w + 0.16 : 0.05
    box(fw, h + 0.16, fd, x, y, z, frame)
    const off = 0.03 * n
    const m = lam({ map: fakePainting(kind) })
    const mesh = panel(w, h, along === 'x' ? x : x + off, y, along === 'z' ? z : z + off, m, facing)
    dynamic.add(mesh)
    frames.push({ mesh, w, h, mat: m as THREE.MeshLambertMaterial, rank: w * h + 10 }) // les tableaux d'abord
  }
  /** estampe japonaise… qui deviendra une de nos photos s'il en reste */
  const print = (w: number, h: number, x: number, y: number, z: number, facing: '+z' | '-z' | '+x' | '-x', k: number) => {
    const m = lam({ map: printTexture(k) }) as THREE.MeshLambertMaterial
    const mesh = panel(w, h, x, y, z, m, facing)
    dynamic.add(mesh)
    frames.push({ mesh, w, h, mat: m, rank: w * h })
  }

  // Salon-atelier : les murs couverts de tableaux, sur plusieurs rangées (comme chez Monet)
  {
    const z = BACK - 0.03
    const cols = [-15.1, -13.9, -12.6, -11.3, -10.2]
    let k = 0
    for (const [i, x] of cols.entries()) {
      painting(1.0, 0.75, x, 2.65, z, '-z', k++)
      painting(i % 2 ? 0.8 : 1.05, i % 2 ? 1.0 : 0.8, x, 1.6, z, '-z', k++)
    }
    for (const zz of [27.9, 29.2, 31.8, 33.1]) {
      painting(1.0, 0.75, LEFT + 0.03, 2.6, zz, '+x', k++)
      painting(0.9, 0.7, LEFT + 0.03, 1.55, zz, '+x', k++)
    }
    painting(1.6, 1.1, PARTS[0] - 0.03, 2.0, 28.2, '-x', k++)
    painting(1.6, 1.1, PARTS[0] - 0.03, 2.0, 32.9, '-x', k++)
    // canapé fleuri, fauteuils en osier, petite table, bureau, tapis
    box(2.4, 0.45, 0.85, -12.7, 0.25, BACK - 0.6, M.floral, true)
    box(2.4, 0.6, 0.2, -12.7, 0.75, BACK - 0.15, M.floral)
    for (const dx of [-1.25, 1.25]) box(0.2, 0.65, 0.85, -12.7 + dx, 0.33, BACK - 0.6, M.floral)
    box(3.2, 0.02, 2.2, -12.7, 0.011, 31.4, M.rug)
    cyl(0.45, 0.45, 0.06, -12.7, 0.62, 31.4, M.darkWood)
    cyl(0.06, 0.06, 0.6, -12.7, 0.3, 31.4, M.darkWood, 8)
    solid.push([-13.4, 30.7, -12.0, 32.1])
    for (const [dx, dz] of [[-1.1, 0], [1.1, 0], [0, -1.0]]) {
      const cx = -12.7 + dx
      const cz = 31.4 + dz
      cyl(0.3, 0.26, 0.42, cx, 0.21, cz, M.wicker, 12)
      cyl(0.32, 0.32, 0.5, cx, 0.65, cz + (dz ? 0.25 : 0), M.wicker, 12).scale.set(1, 1, 0.25)
    }
    box(1.4, 0.75, 0.7, -14.9, 0.38, 28.0, M.darkWood, true)
    box(1.2, 0.05, 0.5, -14.9, 0.78, 28.0, M.frameDark)
  }

  // Petit salon bleu : bibliothèque, fauteuil, estampes japonaises
  {
    box(2.6, 2.3, 0.4, -6.55, 1.15, BACK - 0.22, M.blueTrim, true)
    for (let r = 0; r < 4; r++)
      for (let b = 0; b < 14; b++) {
        const bm = [M.plateBlue, M.copper, M.yellowWood, M.darkWood, M.rug][(r * 7 + b) % 5]
        box(0.14, 0.38, 0.22, -7.7 + b * 0.17, 0.35 + r * 0.55, BACK - 0.38, bm)
      }
    box(0.9, 0.45, 0.85, -5.2, 0.25, 29.6, M.floral, true)
    box(0.9, 0.55, 0.18, -5.2, 0.7, 30.0, M.floral)
    let k = 0
    for (const x of [-8.8, -4.3]) {
      box(0.58, 0.8, 0.04, x, 1.8, BACK - 0.02, M.frameDark)
      print(0.48, 0.7, x, 1.8, BACK - 0.045, '-z', k++)
    }
    for (const zz of [28.2, 29.3, 31.7, 32.8]) {
      box(0.04, 0.84, 0.62, PARTS[0] + 0.02, 1.9, zz, M.frameDark)
      print(0.52, 0.74, PARTS[0] + 0.045, 1.9, zz, '+x', k++)
    }
  }

  // Entrée : l'escalier qui monte le long du mur du fond, estampes
  {
    for (let st = 0; st < 12; st++) box(0.28, 0.2 * (st + 1), 0.95, -0.4 + st * 0.28, 0.1 * (st + 1), BACK - 0.5, M.wood)
    solid.push([-0.8, BACK - 1.25, 3.4, BACK])
    for (let st = 0; st < 12; st++) box(0.03, 0.9, 0.03, -0.4 + st * 0.28, 0.65 + st * 0.2, BACK - 0.98, M.darkWood)
    box(4.1, 0.05, 0.06, 1.14, 2.2, BACK - 0.98, M.darkWood).rotation.z = Math.atan2(0.2, 0.28)
    let k = 3
    for (const zz of [28.3, 29.4, 31.6, 32.7]) {
      box(0.04, 0.84, 0.62, PARTS[1] + 0.02, 1.9, zz, M.frameDark)
      print(0.52, 0.74, PARTS[1] + 0.045, 1.9, zz, '+x', k++)
      box(0.04, 0.84, 0.62, PARTS[2] - 0.02, 1.9, zz, M.frameDark)
      print(0.52, 0.74, PARTS[2] - 0.045, 1.9, zz, '-x', k++)
    }
  }

  // Salle à manger jaune : grande table, chaises jaunes, buffet avec la vaisselle bleue, lustres, estampes
  {
    const cx = 6.55
    const cz = 30.5
    box(1.2, 0.06, 3.0, cx, 0.76, cz, M.cloth, true)
    for (const [dx, dz] of [[-0.5, -1.4], [0.5, -1.4], [-0.5, 1.4], [0.5, 1.4]]) box(0.07, 0.74, 0.07, cx + dx, 0.37, cz + dz, M.yellowWood)
    for (let i = 0; i < 4; i++)
      for (const side of [-1, 1]) {
        const z = cz - 1.1 + i * 0.73
        const x = cx + side * 0.85
        box(0.45, 0.05, 0.45, x, 0.46, z, M.yellowWood)
        box(0.05, 0.55, 0.42, x + side * 0.2, 0.75, z, M.yellowWood)
        for (const [lx, lz] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) box(0.04, 0.46, 0.04, x + lx, 0.23, z + lz, M.yellowWood)
      }
    for (let i = 0; i < 8; i++) cyl(0.12, 0.12, 0.01, cx + (i % 2 ? 0.32 : -0.32), 0.8, cz - 1.1 + Math.floor(i / 2) * 0.73, M.porcelain, 16)
    // buffet jaune et sa vaisselle bleue
    box(2.4, 0.95, 0.5, cx, 0.48, BACK - 0.3, M.yellowDeep, true)
    box(2.2, 1.1, 0.3, cx, 1.55, BACK - 0.2, M.yellowWood)
    for (let r = 0; r < 2; r++)
      for (let p = 0; p < 6; p++) {
        const plate = cyl(0.15, 0.15, 0.02, cx - 0.9 + p * 0.36, 1.25 + r * 0.5, BACK - 0.36, p % 2 ? M.plateBlue : M.porcelain, 16)
        plate.rotation.x = Math.PI / 2
      }
    // deux lustres
    for (const dz of [-0.8, 0.8]) {
      cyl(0.01, 0.01, 0.8, cx, CEIL - 0.4, cz + dz, M.iron, 4)
      const g = new THREE.SphereGeometry(0.3, 16, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2)
      geos.push(g)
      const lamp = new THREE.Mesh(g, lam({ color: '#fff8e6', emissive: new THREE.Color('#fff2c6'), emissiveIntensity: 0.6 }))
      lamp.position.set(cx, CEIL - 0.75, cz + dz)
      scene.add(lamp)
    }
    // estampes sur les murs jaunes
    let k = 11
    for (const zz of [27.6, 28.6, 32.4, 33.4]) {
      for (const [x, n, f] of [[PARTS[2] + 0.02, 0.045, '+x'], [PARTS[3] - 0.02, -0.045, '-x']] as const) {
        box(0.04, 0.7, 0.52, x, 2.3, zz, M.frameDark)
        print(0.44, 0.62, x + n, 2.3, zz, f, k++)
        box(0.04, 0.7, 0.52, x, 1.45, zz, M.frameDark)
        print(0.44, 0.62, x + n, 1.45, zz, f, k++)
      }
    }
  }

  // Cuisine aux carreaux bleus : grand fourneau, casseroles de cuivre, table de bois
  {
    box(2.6, 0.9, 0.75, 12.7, 0.45, BACK - 0.4, M.iron, true)
    box(2.7, 0.06, 0.8, 12.7, 0.93, BACK - 0.4, M.brass)
    box(2.6, 0.05, 0.05, 12.7, 0.7, BACK - 0.79, M.brass)
    box(0.6, 1.8, 0.5, 12.7, 2.0, BACK - 0.25, M.iron)
    box(3.4, 0.04, 0.04, 12.7, 2.15, BACK - 0.05, M.brass) // la barre des casseroles
    for (let i = 0; i < 9; i++) {
      const r = 0.12 + (i % 3) * 0.04
      const pan = cyl(r, r, 0.04, 11.2 + i * 0.38, 1.85 - (i % 3) * 0.06, BACK - 0.08, M.copper, 16)
      pan.rotation.x = Math.PI / 2
      box(0.03, 0.18, 0.02, 11.2 + i * 0.38, 2.05, BACK - 0.08, M.copper)
    }
    box(1.8, 0.07, 1.0, 12.7, 0.8, 30.0, M.wood, true)
    for (const [dx, dz] of [[-0.8, -0.4], [0.8, -0.4], [-0.8, 0.4], [0.8, 0.4]]) box(0.07, 0.78, 0.07, 12.7 + dx, 0.39, 30 + dz, M.darkWood)
    for (let i = 0; i < 5; i++) cyl(0.08 + (i % 2) * 0.03, 0.06, 0.18, 12.0 + i * 0.35, 0.92, 30.0, i % 2 ? M.copper : M.porcelain, 12)
  }

  // ---------- nos photos repeintes à la Monet, à la place des tableaux (et des estampes s'il en reste) ----------
  let cancelled = false
  let generation = 0
  /** urls dans l'ordre d'importance : les plus grands cadres reçoivent les premières */
  const setPaintings = (urls: string[]) => {
    const gen = ++generation
    const order = frames.slice().sort((a, b) => b.rank - a.rank)
    const jobs = urls.slice(0, order.length).map((url, i) => ({ url, f: order[i], i }))
    // une à une, avec une pause entre chaque, pour ne pas figer le téléphone
    const next = () => {
      const job = jobs.shift()
      if (!job || cancelled || gen !== generation) return
      loadImage(job.url)
        .then((img) => {
          if (cancelled || gen !== generation) return
          const px = job.f.w > 0.9 ? 280 : 220
          const canvas = monetize(img, Math.round(job.f.w * px), Math.round(job.f.h * px), job.i + 1)
          const t = new THREE.CanvasTexture(canvas)
          t.colorSpace = THREE.SRGBColorSpace
          job.f.mat.map?.dispose()
          job.f.mat.map = t
          job.f.mat.needsUpdate = true
          texs.push(t)
        })
        .catch(() => {})
        .finally(() => window.setTimeout(next, 60))
    }
    next()
  }

  // ---------- moins d'appels de dessin : on fusionne tout ce qui partage une même matière ----------
  {
    const byMat = new Map<THREE.Material, THREE.Mesh[]>()
    for (const o of scene.children.slice()) {
      if (!(o instanceof THREE.Mesh) || dynamic.has(o)) continue
      const m = o.material as THREE.Material
      if (!byMat.has(m)) byMat.set(m, [])
      byMat.get(m)!.push(o)
    }
    for (const [m, list] of byMat) {
      if (list.length < 2) continue
      const parts = list.map((me) => {
        me.updateMatrix()
        const g = me.geometry.index ? me.geometry.toNonIndexed() : me.geometry.clone()
        for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k)
        return g.applyMatrix4(me.matrix)
      })
      const merged = mergeGeometries(parts, false)
      parts.forEach((g) => g.dispose())
      if (!merged) continue
      geos.push(merged)
      list.forEach((me) => scene.remove(me))
      scene.add(new THREE.Mesh(merged, m))
    }
  }

  // ---------- déplacements : murs, passages, meubles ----------
  const free = (x: number, z: number) => {
    const m = 0.3
    if (Math.abs(x) < 0.62 && z < FRONT + m + 0.05) return true // la porte d'entrée
    if (x < LEFT + m || x > RIGHT - m || z < FRONT + m || z > BACK - m) return false
    for (const p of PARTS) if (Math.abs(x - p) < m && Math.abs(z - DOOR_Z) > DOOR_W / 2 - 0.2) return false
    for (const [x0, z0, x1, z1] of solid) if (x > x0 && x < x1 && z > z0 && z < z1) return false
    return true
  }

  let doorT = 1
  return {
    group: scene,
    lights,
    free,
    setPaintings,
    /** dans l'entrée, face à la porte ouverte sur le jardin */
    spawn: { x: 0, z: FRONT + 2.4, yaw: Math.PI },
    /** près du petit mot collé à côté de la porte */
    atNote: (x: number, z: number) => Math.abs(x - 0.9) < 1.4 && z > FRONT && z < FRONT + 1.6,
    /** ouverture de la porte d'entrée : 0 fermée, 1 grande ouverte */
    setDoor: (t: number) => {
      doorT = t
      for (const { pivot, side } of doorLeaves) pivot.rotation.y = side * doorT * 1.75
    },
    dispose: () => {
      cancelled = true
      geos.forEach((g) => g.dispose())
      mats.forEach((m) => m.dispose())
      texs.forEach((t) => t.dispose())
    },
  }
}

export type Interior = ReturnType<typeof buildInterior>
