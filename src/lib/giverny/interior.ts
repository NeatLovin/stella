import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { loadImage, monetize } from '../monetize'
import { buildDecor } from './decor'
import { buildEggs } from './eggs'
import type { EggId } from './eggIds'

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
// cloisons entre les pièces, d'ouest en est : atelier | épicerie | salon bleu | entrée | salle à manger | cuisine
const P_EPI = -9.5
const P_SALON = -7.4
const P_HALL = -3.6
const P_DINING = 3.6
const P_KITCHEN = 9.5
const PARTS = [P_EPI, P_SALON, P_HALL, P_DINING, P_KITCHEN]
const DOOR_Z = 30.5 // milieu des passages entre les pièces
const DOOR_W = 1.5
const WINDOWS_X = [-14, -11, -8.07, -5, -2.4, 2.4, 5, 8, 11, 14] // fenêtres du rez-de-chaussée (comme la façade)

type Rect = [number, number, number, number] // x0, z0, x1, z1

let seed = 7
const rnd = () => {
  seed = (seed * 16807) % 2147483647
  return seed / 2147483647
}

/** Texture peinte : couleur de fond, puis des centaines de petites touches dans des teintes voisines */
/** grand écran Retina (MacBook…) : textures peintes deux fois plus fines */
const HI = typeof window !== 'undefined' && Math.min(window.innerWidth, window.innerHeight) >= 700 && (window.devicePixelRatio || 1) >= 2

function paintTexture(base: string, palette: string[], opts: { size?: number; strokes?: number; len?: number; repeat?: [number, number]; draw?: (g: CanvasRenderingContext2D, s: number) => void } = {}) {
  const k = HI ? 2 : 1
  const size = (opts.size ?? 256) * k
  const c = document.createElement('canvas')
  c.width = c.height = size
  const g = c.getContext('2d')!
  g.fillStyle = base
  g.fillRect(0, 0, size, size)
  opts.draw?.(g, size)
  g.lineCap = 'round'
  const n = (opts.strokes ?? 700) * k * k
  const len = (opts.len ?? 10) * k
  for (let i = 0; i < n; i++) {
    g.strokeStyle = palette[Math.floor(rnd() * palette.length)]
    g.globalAlpha = 0.35 + rnd() * 0.4
    g.lineWidth = (2 + rnd() * 4) * k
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

/** Estampe japonaise (comme celles de la collection de Monet) : vague, mont Fuji, cerisier, pont sous la pluie, grues, iris */
function printTexture(k: number) {
  const W = 120
  const H = 170
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const g = c.getContext('2d')!
  let s = (k + 1) * 7919
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647)
  // papier crème et image dans une marge
  g.fillStyle = '#efe3c8'
  g.fillRect(0, 0, W, H)
  const x0 = 8
  const y0 = 8
  const w = W - 16
  const h = H - 16
  g.save()
  g.beginPath()
  g.rect(x0, y0, w, h)
  g.clip()
  const sky = (top: string, bottom: string) => {
    const gr = g.createLinearGradient(0, y0, 0, y0 + h)
    gr.addColorStop(0, top)
    gr.addColorStop(1, bottom)
    g.fillStyle = gr
    g.fillRect(x0, y0, w, h)
  }
  const motif = k % 6
  if (motif === 0) {
    // la vague
    sky('#e9dcc0', '#d8c8a4')
    g.fillStyle = '#f4f0e6'
    g.beginPath()
    g.moveTo(x0 + w * 0.62, y0 + h * 0.62)
    g.lineTo(x0 + w * 0.72, y0 + h * 0.5)
    g.lineTo(x0 + w * 0.82, y0 + h * 0.62)
    g.fill() // petit Fuji au loin
    g.fillStyle = '#1f3a6e'
    g.beginPath()
    g.moveTo(x0, y0 + h)
    g.lineTo(x0, y0 + h * 0.55)
    g.bezierCurveTo(x0 + w * 0.2, y0 + h * 0.2, x0 + w * 0.55, y0 + h * 0.18, x0 + w * 0.6, y0 + h * 0.4)
    g.bezierCurveTo(x0 + w * 0.45, y0 + h * 0.32, x0 + w * 0.36, y0 + h * 0.45, x0 + w * 0.45, y0 + h * 0.58)
    g.bezierCurveTo(x0 + w * 0.6, y0 + h * 0.7, x0 + w * 0.85, y0 + h * 0.66, x0 + w, y0 + h * 0.72)
    g.lineTo(x0 + w, y0 + h)
    g.fill()
    g.fillStyle = '#f4f0e6'
    for (let i = 0; i < 14; i++) {
      g.beginPath()
      g.arc(x0 + w * (0.2 + i * 0.03), y0 + h * (0.28 + Math.sin(i * 0.5) * 0.04), 2.5, 0, Math.PI * 2)
      g.fill()
    }
    g.strokeStyle = '#6f8fc0'
    g.lineWidth = 1.5
    for (let i = 0; i < 6; i++) {
      g.beginPath()
      g.arc(x0 + w * 0.3, y0 + h * 0.7, 10 + i * 6, Math.PI * 1.1, Math.PI * 1.6)
      g.stroke()
    }
  } else if (motif === 1) {
    // le mont Fuji au soleil levant
    sky('#e8a07a', '#f3dcb8')
    g.fillStyle = '#c8323a'
    g.beginPath()
    g.arc(x0 + w * 0.7, y0 + h * 0.22, 11, 0, Math.PI * 2)
    g.fill()
    g.fillStyle = '#5a3a5a'
    g.beginPath()
    g.moveTo(x0 - 5, y0 + h * 0.85)
    g.lineTo(x0 + w * 0.5, y0 + h * 0.36)
    g.lineTo(x0 + w + 5, y0 + h * 0.85)
    g.fill()
    g.fillStyle = '#f6f2ea'
    g.beginPath()
    g.moveTo(x0 + w * 0.38, y0 + h * 0.48)
    g.lineTo(x0 + w * 0.5, y0 + h * 0.36)
    g.lineTo(x0 + w * 0.62, y0 + h * 0.48)
    g.lineTo(x0 + w * 0.56, y0 + h * 0.45)
    g.lineTo(x0 + w * 0.5, y0 + h * 0.5)
    g.lineTo(x0 + w * 0.44, y0 + h * 0.45)
    g.fill()
    g.fillStyle = '#2f5a3a'
    g.fillRect(x0, y0 + h * 0.85, w, h * 0.15)
  } else if (motif === 2) {
    // branche de cerisier et lune
    sky('#f1e6d0', '#e6d6b8')
    g.fillStyle = '#fbf6ea'
    g.beginPath()
    g.arc(x0 + w * 0.62, y0 + h * 0.3, 20, 0, Math.PI * 2)
    g.fill()
    g.strokeStyle = '#3a2a24'
    g.lineCap = 'round'
    const branch = (x: number, y: number, a: number, len: number, wd: number, depth: number) => {
      const x2 = x + Math.cos(a) * len
      const y2 = y + Math.sin(a) * len
      g.lineWidth = wd
      g.beginPath()
      g.moveTo(x, y)
      g.lineTo(x2, y2)
      g.stroke()
      if (depth > 0) {
        branch(x2, y2, a - 0.5 + r() * 0.3, len * 0.7, wd * 0.65, depth - 1)
        branch(x2, y2, a + 0.4 + r() * 0.3, len * 0.6, wd * 0.6, depth - 1)
      }
    }
    branch(x0, y0 + h * 0.75, -0.55, 38, 5, 3)
    for (let i = 0; i < 26; i++) {
      g.fillStyle = ['#f4b6c8', '#fbd6e0', '#e88aa8'][i % 3]
      g.beginPath()
      g.arc(x0 + 10 + r() * w * 0.8, y0 + h * (0.2 + r() * 0.5), 3 + r() * 2, 0, Math.PI * 2)
      g.fill()
    }
  } else if (motif === 3) {
    // pont sous la pluie
    sky('#3a4a6a', '#8a9ab8')
    g.fillStyle = '#4a6a8a'
    g.fillRect(x0, y0 + h * 0.7, w, h * 0.3)
    g.strokeStyle = '#3a2a24'
    g.lineWidth = 4
    g.beginPath()
    g.moveTo(x0 - 4, y0 + h * 0.7)
    g.quadraticCurveTo(x0 + w * 0.5, y0 + h * 0.5, x0 + w + 4, y0 + h * 0.7)
    g.stroke()
    g.lineWidth = 2
    for (let i = 1; i < 8; i++) {
      const x = x0 + (w * i) / 8
      const y = y0 + h * 0.7 - Math.sin((i / 8) * Math.PI) * h * 0.1
      g.beginPath()
      g.moveTo(x, y)
      g.lineTo(x, y0 + h * 0.82)
      g.stroke()
    }
    g.fillStyle = '#1f2a3a'
    for (let i = 0; i < 3; i++) {
      const x = x0 + w * (0.3 + i * 0.18)
      const y = y0 + h * 0.6 - Math.sin(((x - x0) / w) * Math.PI) * h * 0.1 + 6
      g.beginPath()
      g.moveTo(x - 7, y - 6)
      g.lineTo(x + 7, y - 6)
      g.lineTo(x, y - 12)
      g.fill() // chapeaux de paille
      g.fillRect(x - 2, y - 6, 4, 10)
    }
    g.strokeStyle = 'rgba(230,236,245,0.55)'
    g.lineWidth = 0.8
    for (let i = 0; i < 90; i++) {
      const x = x0 + r() * (w + 30) - 15
      const y = y0 + r() * h
      g.beginPath()
      g.moveTo(x, y)
      g.lineTo(x - 5, y + 16)
      g.stroke()
    }
  } else if (motif === 4) {
    // grues dans le ciel et pin
    sky('#d8e4e8', '#f0e6cc')
    g.strokeStyle = '#2a2a2a'
    g.lineWidth = 1.6
    for (let i = 0; i < 4; i++) {
      const x = x0 + w * (0.3 + r() * 0.55)
      const y = y0 + h * (0.12 + i * 0.1)
      g.beginPath()
      g.moveTo(x - 9, y + 3)
      g.quadraticCurveTo(x - 4, y - 3, x, y + 1)
      g.quadraticCurveTo(x + 4, y - 3, x + 9, y + 3)
      g.stroke()
      g.fillStyle = '#c8323a'
      g.fillRect(x - 1, y - 1, 2, 2)
    }
    g.strokeStyle = '#3a2a24'
    g.lineWidth = 4
    g.beginPath()
    g.moveTo(x0 + w * 0.2, y0 + h)
    g.quadraticCurveTo(x0 + w * 0.1, y0 + h * 0.7, x0 + w * 0.35, y0 + h * 0.55)
    g.stroke()
    g.fillStyle = '#2f5a3a'
    for (const [cx, cy] of [[0.35, 0.55], [0.15, 0.68], [0.45, 0.66]]) {
      g.beginPath()
      g.ellipse(x0 + w * cx, y0 + h * cy, 18, 6, 0, 0, Math.PI * 2)
      g.fill()
    }
  } else {
    // iris au bord de l'eau
    sky('#e9e2c8', '#cfd8b8')
    g.fillStyle = '#7aa0b8'
    g.fillRect(x0, y0 + h * 0.8, w, h * 0.2)
    for (let i = 0; i < 7; i++) {
      const x = x0 + 8 + i * (w / 7)
      const top = y0 + h * (0.3 + r() * 0.2)
      g.strokeStyle = '#3f7a3a'
      g.lineWidth = 2
      g.beginPath()
      g.moveTo(x, y0 + h * 0.85)
      g.lineTo(x + (r() - 0.5) * 6, top)
      g.stroke()
      g.fillStyle = i % 3 ? '#5a3a9a' : '#7a5ac8'
      g.beginPath()
      g.ellipse(x, top, 5, 8, 0, 0, Math.PI * 2)
      g.fill()
      g.fillStyle = '#f2c94c'
      g.fillRect(x - 1, top - 2, 2, 4)
    }
  }
  g.restore()
  // trait de cadre, cartouche du titre et sceau rouge
  g.strokeStyle = '#2a2420'
  g.lineWidth = 1.2
  g.strokeRect(x0, y0, w, h)
  g.fillStyle = '#efe3c8'
  g.fillRect(x0 + w - 18, y0 + 5, 12, 40)
  g.strokeRect(x0 + w - 18, y0 + 5, 12, 40)
  g.fillStyle = '#2a2420'
  for (let i = 0; i < 5; i++) g.fillRect(x0 + w - 14, y0 + 10 + i * 7, 4, 3)
  g.fillStyle = '#b8323a'
  g.fillRect(x0 + 6, y0 + h - 16, 9, 10)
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
  /** taille réelle (en mètres) d'un carré de texture : même échelle de motif sur tous les murs et meubles */
  const scale = new Map<THREE.Material, number>()
  const grain = new Set<THREE.Material>() // bois : les veines suivent la longueur
  /** coordonnées de texture prises dans la maison : le motif continue d'un panneau à l'autre sans s'étirer */
  const realUV = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, size?: [number, number, number]) => {
    const k = scale.get(m)
    if (!k) return
    const p = g.getAttribute('position')
    const n = g.getAttribute('normal')
    const uv = g.getAttribute('uv')
    for (let i = 0; i < p.count; i++) {
      const q = [p.getX(i) + x, p.getY(i) + y, p.getZ(i) + z]
      const nx = Math.abs(n.getX(i))
      const ny = Math.abs(n.getY(i))
      let [a, b] = nx > 0.7 ? [2, 1] : ny > 0.7 ? [0, 2] : [0, 1]
      if (size && grain.has(m) && size[b] > size[a]) [a, b] = [b, a]
      uv.setXY(i, q[a] / k, q[b] / k)
    }
  }
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material, block = false) => {
    const g = new THREE.BoxGeometry(w, h, d)
    realUV(g, m, x, y, z, [w, h, d])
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
    realUV(g, m, x, y, z)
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
    epicerie: lam({ map: paintTexture('#c9dbe6', ['#b8cedc', '#d8e6ee', '#aac2d2'], { repeat: [2, 1] }) }),
    lightBlueWood: lam({ color: '#8fb4d0' }),
    lace: lam({ color: '#fbf8f2', transparent: true, opacity: 0.93, side: THREE.DoubleSide }),
    yellowCurtain: lam({ map: paintTexture('#f0b938', ['#e6a92a', '#f6c850'], { len: 20 }), side: THREE.DoubleSide }),
    blueCurtain: lam({ map: paintTexture('#7aa2c4', ['#6a94b8', '#8ab2d2'], { len: 40 }), side: THREE.DoubleSide }),
    glassJar: lam({ color: '#dfe8ec', transparent: true, opacity: 0.85 }),
    tin: lam({ color: '#2f5fa8' }),
    stone: lam({ color: '#cfc6b6' }),
    leather: lam({ color: '#6a3a2a' }),
    green: lam({ color: '#4a7a4a' }),
    red: lam({ color: '#b8323a' }),
    yellowPlate: lam({ color: '#f2d23a' }),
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

  for (const [m, k] of [[M.ceiling, 3], [M.wood, 1.5], [M.tomette, 1.8], [M.checker, 1.3], [M.atelierWall, 2.4], [M.panelling, 1.4], [M.blue, 2.2], [M.epicerie, 2.2], [M.hall, 2.4], [M.yellow, 2.2], [M.yellowDeep, 1.8], [M.tiles, 1.1], [M.yellowCurtain, 1.4], [M.blueCurtain, 1.4], [M.floral, 1.2], [M.rug, 1.3], [M.wicker, 0.8]] as [THREE.MeshLambertMaterial, number][]) {
    scale.set(m, k)
    m.map?.repeat.set(1, 1)
  }
  grain.add(M.wood)

  // ---------- sols et plafond ----------
  const floor = (x0: number, x1: number, m: THREE.Material) => {
    const g = new THREE.PlaneGeometry(x1 - x0, BACK - FRONT)
    g.rotateX(-Math.PI / 2)
    geos.push(g)
    const mesh = new THREE.Mesh(g, m)
    realUV(g, m, (x0 + x1) / 2, 0, (FRONT + BACK) / 2)
    mesh.position.set((x0 + x1) / 2, 0, (FRONT + BACK) / 2)
    scene.add(mesh)
  }
  floor(LEFT, P_EPI, M.wood)
  floor(P_EPI, P_SALON, M.tomette)
  floor(P_SALON, P_HALL, M.wood)
  floor(P_HALL, P_DINING, M.tomette)
  floor(P_DINING, P_KITCHEN, M.checker)
  floor(P_KITCHEN, RIGHT, M.checker)
  {
    const g = new THREE.PlaneGeometry(RIGHT - LEFT, BACK - FRONT)
    g.rotateX(Math.PI / 2)
    geos.push(g)
    const mesh = new THREE.Mesh(g, M.ceiling)
    realUV(g, M.ceiling, 0, CEIL, (FRONT + BACK) / 2)
    mesh.position.set(0, CEIL, (FRONT + BACK) / 2)
    scene.add(mesh)
  }

  // ---------- murs de chaque pièce ----------
  const rooms: { x0: number; x1: number; wall: THREE.Material; dado?: THREE.Material }[] = [
    { x0: LEFT, x1: P_EPI, wall: M.atelierWall, dado: M.panelling },
    { x0: P_EPI, x1: P_SALON, wall: M.epicerie, dado: M.blueTrim },
    { x0: P_SALON, x1: P_HALL, wall: M.blue, dado: M.blueTrim },
    { x0: P_HALL, x1: P_DINING, wall: M.hall },
    { x0: P_DINING, x1: P_KITCHEN, wall: M.yellow, dado: M.yellowDeep },
    { x0: P_KITCHEN, x1: RIGHT, wall: M.tiles },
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
      // tout le tour de la pièce, à la même hauteur, avec sa cimaise
      panel(w, 0.88, cx, 0.44, BACK - 0.01, r.dado, '-z')
      panel(w, 0.88, cx, 0.44, FRONT + 0.01, r.dado, '+z')
      const rail = r.dado === M.panelling ? M.darkWood : r.dado === M.yellowDeep ? M.yellowWood : M.blueTrim
      box(w, 0.04, 0.03, cx, 0.89, BACK - 0.02, rail)
      const gaps = openings.slice()
      let xx = r.x0
      for (const [o0, o1] of [...gaps, [r.x1, r.x1]]) {
        if (o0 > xx) box(o0 - xx, 0.04, 0.03, (xx + o0) / 2, 0.89, FRONT + 0.02, rail)
        xx = o1
      }
      for (const [x, f, s] of [[r.x0, '+x', 1], [r.x1, '-x', -1]] as const) {
        const whole = x === LEFT || x === RIGHT
        for (const [z0, z1] of whole ? [[FRONT, BACK]] : [[FRONT, DOOR_Z - DOOR_W / 2], [DOOR_Z + DOOR_W / 2, BACK]]) {
          panel(z1 - z0, 0.88, x + s * 0.014, 0.44, (z0 + z1) / 2, r.dado, f)
          box(0.03, 0.04, z1 - z0, x + s * 0.02, 0.89, (z0 + z1) / 2, rail)
        }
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
    panel(0.34, 0.25, 1.12, 1.6, FRONT + 0.02, M.cloth, '+z').rotation.z = -0.05
    for (let i = 0; i < 5; i++) box(i === 4 ? 0.1 : 0.24, 0.007, 0.002, 1.12 + (i === 4 ? 0.06 : 0), 1.675 - i * 0.035, FRONT + 0.022, M.plateBlue).rotation.z = -0.05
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

  // rideaux de chaque fenêtre (dentelle blanche, jaunes dans la salle à manger, bleus dans le salon bleu)
  for (const wx of WINDOWS_X) {
    const m = wx > P_DINING && wx < P_KITCHEN ? M.yellowCurtain : wx > P_SALON && wx < P_HALL ? M.blueCurtain : M.lace
    // jamais à travers une cloison : la fenêtre de l'épicerie touche le mur, elle n'a qu'un rideau
    const fits = (x: number) => x > LEFT && x < RIGHT && !PARTS.some((p) => (p - wx) * (p - x) <= 0)
    const sides = [-1, 1].filter((s) => fits(wx + s * 1.08))
    for (const side of sides) {
      // tissu plissé
      const g = new THREE.PlaneGeometry(0.42, 2.48, 28, 1)
      const p = g.getAttribute('position')
      for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin((p.getX(i) / 0.42) * Math.PI * 9) * 0.028)
      g.computeVertexNormals()
      geos.push(g)
      const c = new THREE.Mesh(g, m)
      c.position.set(wx + side * 0.86, 1.86, FRONT + 0.14)
      scene.add(c)
    }
    const a = sides.includes(-1) ? -1.12 : -0.56
    const b = sides.includes(1) ? 1.12 : 0.56
    box(b - a, 0.035, 0.035, wx + (a + b) / 2, 3.12, FRONT + 0.14, M.brass)
  }

  // ================= Salon-atelier : une soixantaine de tableaux, du sol presque au plafond =================
  {
    let k = 0
    // mur du fond : quatre rangées serrées
    const rows: [number, number, number][] = [
      [0.8, 0.5, 2.84],
      [1.05, 0.6, 2.12],
      [0.9, 0.52, 1.36],
    ]
    for (const [w, h, y] of rows) {
      const n = Math.floor((P_EPI - LEFT - 0.3) / (w + 0.22))
      for (let i = 0; i < n; i++) painting(w * (0.85 + ((i + k) % 3) * 0.1), h, LEFT + 0.35 + w / 2 + i * (w + 0.22), y, BACK - 0.03, '-z', k++)
    }
    // mur de gauche (pignon) : trois rangées, sauf derrière le bureau
    for (const [w, h, y] of rows) {
      const n = Math.floor((BACK - FRONT - 0.6) / (w + 0.22))
      for (let i = 0; i < n; i++) {
        const z = FRONT + 0.5 + w / 2 + i * (w + 0.22)
        if (y < 1.5 && z - w / 2 < 29.15) continue
        painting(w, h * (0.9 + (i % 2) * 0.1), LEFT + 0.03, y, z, '+x', k++)
      }
    }
    // mur de droite (vers l'épicerie), de part et d'autre du passage
    for (const zz of [27.6, 28.75, 32.3, 33.5]) {
      painting(0.95, 0.72, P_EPI - 0.03, 2.65, zz, '-x', k++)
      painting(0.95, 0.72, P_EPI - 0.03, 1.7, zz, '-x', k++)
    }
    // entre les fenêtres de la façade
    painting(0.62, 0.9, -12.5, 2.0, FRONT + 0.03, '+z', k++)
    // canapé capitonné fleuri, coussins
    box(2.6, 0.42, 0.9, -12.7, 0.24, BACK - 0.62, M.floral, true)
    box(2.6, 0.62, 0.2, -12.7, 0.75, BACK - 0.16, M.floral)
    for (const dx of [-1.35, 1.35]) box(0.22, 0.62, 0.96, -12.7 + dx, 0.31, BACK - 0.62, M.floral)
    for (const dx of [-0.8, 0, 0.8]) box(0.5, 0.36, 0.14, -12.7 + dx, 0.635, BACK - 0.37, dx ? M.blueCurtain : M.yellowCurtain).rotation.x = 0.16
    // grand tapis, table basse ronde avec livres et vase de fleurs
    box(3.6, 0.02, 2.6, -12.7, 0.011, 31.2, M.rug)
    cyl(0.5, 0.5, 0.05, -12.7, 0.55, 31.2, M.darkWood)
    cyl(0.06, 0.08, 0.51, -12.7, 0.28, 31.2, M.darkWood, 12)
    cyl(0.1, 0.3, 0.05, -12.7, 0.046, 31.2, M.darkWood, 20)
    solid.push([-13.45, 30.45, -11.95, 31.95])
    box(0.3, 0.06, 0.22, -12.85, 0.61, 31.1, M.red)
    box(0.28, 0.05, 0.2, -12.85, 0.66, 31.12, M.plateBlue)
    cyl(0.07, 0.05, 0.22, -12.5, 0.69, 31.3, M.porcelain, 10)
    // fauteuils en osier blanc autour de la table (dossier visible des deux côtés)
    const osier = lam({ map: M.wicker.map, side: THREE.DoubleSide })
    for (const [dx, dz, ry] of [[-1.15, 0, Math.PI / 2], [1.15, 0, -Math.PI / 2], [-0.6, -1.05, 0.4], [0.6, -1.05, -0.4]]) {
      const cx = -12.7 + dx
      const cz = 31.2 + dz
      const g = new THREE.Group()
      const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.27, 0.42, 18), osier)
      seat.position.y = 0.21
      const back = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.31, 0.5, 20, 1, true, -Math.PI * 0.55, Math.PI * 1.1), osier)
      back.position.set(0, 0.66, 0)
      geos.push(seat.geometry, back.geometry)
      g.add(seat, back)
      g.position.set(cx, 0, cz)
      g.rotation.y = ry + Math.PI
      scene.add(g)
      dynamic.add(g)
      solid.push([cx - 0.35, cz - 0.35, cx + 0.35, cz + 0.35])
    }
    // le bureau (secrétaire) contre le mur, sa lampe, ses papiers, et le fauteuil de cuir tourné vers lui
    box(0.72, 0.05, 1.5, -15.5, 0.75, 28.3, M.darkWood)
    for (const dz of [-0.53, 0.53]) box(0.66, 0.73, 0.4, -15.5, 0.365, 28.3 + dz, M.darkWood)
    box(0.04, 0.5, 0.7, -15.8, 0.5, 28.3, M.darkWood)
    solid.push([-16, 27.3, -14.85, 29.3])
    box(0.22, 0.34, 1.5, -15.76, 0.945, 28.3, M.darkWood)
    for (const dz of [-0.5, 0, 0.5]) {
      box(0.012, 0.2, 0.42, -15.645, 0.945, 28.3 + dz, M.leather)
      box(0.02, 0.02, 0.05, -15.635, 0.945, 28.3 + dz, M.brass)
    }
    box(0.3, 0.006, 0.22, -15.36, 0.779, 28.3, M.cloth).rotation.y = 0.12
    box(0.26, 0.006, 0.2, -15.4, 0.779, 27.95, M.cloth).rotation.y = -0.25
    cyl(0.05, 0.085, 0.24, -15.42, 0.895, 28.82, M.brass, 14)
    cyl(0.1, 0.18, 0.19, -15.42, 1.1, 28.82, lam({ color: '#f3e2b8', emissive: new THREE.Color('#ffe8b0'), emissiveIntensity: 0.4 }), 18)
    box(0.56, 0.16, 0.6, -14.62, 0.42, 28.3, M.leather)
    box(0.13, 0.56, 0.6, -14.38, 0.66, 28.3, M.leather).rotation.z = -0.08
    for (const dz of [-0.29, 0.29]) box(0.5, 0.06, 0.07, -14.64, 0.64, 28.3 + dz, M.leather)
    for (const dx of [-0.23, 0.22]) for (const dz of [-0.25, 0.25]) box(0.05, 0.34, 0.05, -14.62 + dx, 0.17, 28.3 + dz, M.darkWood)
    for (const dz of [-0.29, 0.29]) box(0.05, 0.14, 0.05, -14.84, 0.56, 28.3 + dz, M.darkWood)
    solid.push([-14.95, 27.85, -14.2, 28.75])
    // grand coffre et chevalet portant un tableau en cours
    box(1.5, 0.55, 0.5, -10.4, 0.28, BACK - 0.3, M.darkWood, true)
    // chevalet : deux montants et une béquille derrière la toile, posée sur sa tablette
    for (const s of [-1, 1]) box(0.045, 1.75, 0.045, -10.6 + s * 0.24, 0.87, 28.3, M.wood).rotation.z = s * 0.13
    box(0.045, 1.75, 0.045, -10.6, 0.85, 28.06, M.wood).rotation.x = 0.26
    box(0.5, 0.045, 0.04, -10.6, 1.62, 28.3, M.wood)
    painting(0.75, 0.55, -10.6, 1.25, 28.37, '+z', k++, M.wood)
    box(0.86, 0.04, 0.12, -10.6, 0.87, 28.38, M.wood)
    solid.push([-11.1, 27.75, -10.1, 28.65])
  }

  // ================= Épicerie : étagères accrochées aux murs, bocaux, boîtes, bouteilles, œufs =================
  {
    const cx = (P_EPI + P_SALON) / 2
    for (const [y, d] of [[1.3, 0.3], [1.72, 0.28], [2.14, 0.26], [2.56, 0.25]]) {
      box(P_SALON - P_EPI - 0.2, 0.04, d, cx, y, BACK - d / 2 - 0.02, M.lightBlueWood)
      for (let i = 0; i < 9; i++) {
        const x = P_EPI + 0.25 + i * 0.2
        const kind = (i + Math.round(y * 5)) % 4
        if (kind === 0) cyl(0.07, 0.07, 0.2, x, y + 0.12, BACK - 0.16, M.glassJar, 10)
        else if (kind === 1) cyl(0.06, 0.06, 0.16, x, y + 0.1, BACK - 0.16, M.tin, 10)
        else if (kind === 2) {
          cyl(0.035, 0.045, 0.26, x, y + 0.15, BACK - 0.16, M.green, 8)
          cyl(0.015, 0.015, 0.06, x, y + 0.31, BACK - 0.16, M.green, 6)
        } else box(0.12, 0.14, 0.1, x, y + 0.09, BACK - 0.16, [M.red, M.yellowPlate, M.porcelain][i % 3])
      }
    }
    // étagères sur le côté et meuble bas peint
    for (const [y] of [[1.2], [1.7], [2.2]]) {
      box(0.3, 0.04, 2.2, P_EPI + 0.17, y, 28.0, M.lightBlueWood)
      for (let i = 0; i < 8; i++) cyl(0.06, 0.06, 0.15, P_EPI + 0.17, y + 0.1, 27.15 + i * 0.25, i % 2 ? M.tin : M.glassJar, 8)
    }
    box(1.8, 0.85, 0.5, cx, 0.43, BACK - 0.3, M.lightBlueWood, true)
    // panier d'œufs et bidons d'huile d'olive
    cyl(0.2, 0.15, 0.14, cx - 0.4, 0.92, BACK - 0.3, M.wicker, 10)
    for (let i = 0; i < 5; i++) {
      const egg = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), M.cloth)
      geos.push(egg.geometry)
      egg.position.set(cx - 0.45 + (i % 3) * 0.05, 1.0, BACK - 0.32 + (i > 2 ? 0.05 : 0))
      egg.scale.y = 1.3
      scene.add(egg)
    }
    for (const dx of [0.2, 0.45]) box(0.16, 0.3, 0.12, cx + dx, 1.0, BACK - 0.3, M.tin)
  }

  // ================= Petit salon bleu : le salon de lecture d'Alice =================
  {
    const cx = (P_SALON + P_HALL) / 2
    // bibliothèque bleue garnie de livres
    box(2.2, 2.2, 0.03, cx, 1.1, BACK - 0.03, M.blueTrim)
    for (const s of [-1, 1]) box(0.05, 2.2, 0.36, cx + s * 1.075, 1.1, BACK - 0.2, M.blueTrim)
    for (let r = 0; r < 5; r++) box(2.1, 0.04, 0.36, cx, [0.08, 0.6, 1.12, 1.64, 2.18][r], BACK - 0.2, M.blueTrim)
    box(2.1, 0.06, 0.32, cx, 0.03, BACK - 0.2, M.blueTrim)
    solid.push([cx - 1.35, BACK - 0.65, cx + 1.35, BACK])
    for (let r = 0; r < 4; r++) {
      const base = [0.1, 0.62, 1.14, 1.66][r]
      let x = cx - 1.03
      for (let b = 0; x < cx + 0.96; b++) {
        const w = 0.045 + ((b * 5 + r * 3) % 4) * 0.014
        const h = 0.3 + ((b * 7 + r) % 4) * 0.035
        if ((b + r * 4) % 13 === 12) {
          x += 0.14 // un petit vide, comme quand un livre est sorti
          continue
        }
        box(w - 0.004, h, 0.22, x + w / 2, base + h / 2, BACK - 0.2, [M.red, M.green, M.yellowWood, M.darkWood, M.leather, M.brass, M.cloth][(r * 5 + b * 3) % 7])
        x += w
      }
    }
    // méridienne (lit de repos) et coussins, fauteuil, guéridon avec lampe et livre ouvert
    box(1.9, 0.38, 0.75, P_SALON + 1.2, 0.22, 29.0, M.lightBlueWood, true)
    box(1.9, 0.08, 0.72, P_SALON + 1.2, 0.44, 29.0, M.floral)
    box(0.2, 0.75, 0.75, P_SALON + 0.3, 0.5, 29.0, M.lightBlueWood)
    box(0.14, 0.3, 0.46, P_SALON + 0.5, 0.62, 29.0, M.yellowCurtain).rotation.z = 0.2
    box(0.85, 0.45, 0.8, P_HALL - 0.8, 0.25, 32.6, M.floral, true)
    box(0.85, 0.55, 0.16, P_HALL - 0.8, 0.72, 33.0, M.floral)
    for (const dx of [-0.42, 0.42]) box(0.12, 0.6, 0.84, P_HALL - 0.8 + dx, 0.38, 32.6, M.floral)
    cyl(0.32, 0.32, 0.04, cx, 0.62, 31.4, M.lightBlueWood)
    cyl(0.035, 0.05, 0.58, cx, 0.33, 31.4, M.lightBlueWood, 10)
    solid.push([cx - 0.5, 30.9, cx + 0.5, 31.9])
    cyl(0.07, 0.2, 0.04, cx, 0.045, 31.4, M.lightBlueWood, 18)
    box(0.22, 0.02, 0.15, cx - 0.12, 0.65, 31.31, M.cloth).rotation.y = 0.3
    cyl(0.04, 0.06, 0.28, cx + 0.15, 0.78, 31.3, M.porcelain, 8)
    cyl(0.08, 0.15, 0.16, cx + 0.15, 0.98, 31.3, lam({ color: '#f6e6c0', emissive: new THREE.Color('#ffe9b8'), emissiveIntensity: 0.4 }), 12)
    // pieds tournés de la méridienne et du fauteuil
    for (const [x, z, w, d] of [[P_SALON + 1.2, 29.0, 0.86, 0.3], [P_HALL - 0.8, 32.6, 0.36, 0.33]])
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) cyl(0.03, 0.02, 0.06, x + sx * w, 0.03, z + sz * d, M.darkWood, 8)
    // estampes japonaises sur les murs bleus
    let k = 0
    for (const zz of [27.5, 28.5, 32.4, 33.4]) {
      box(0.04, 0.84, 0.62, P_SALON + 0.02, 2.2, zz, M.frameDark)
      print(0.52, 0.74, P_SALON + 0.045, 2.2, zz, '+x', k++)
    }
    for (const zz of [27.6, 28.6]) {
      box(0.04, 0.84, 0.62, P_HALL - 0.02, 2.0, zz, M.frameDark)
      print(0.52, 0.74, P_HALL - 0.045, 2.0, zz, '-x', k++)
    }
    for (const x of [cx - 1.5, cx + 1.5]) {
      box(0.58, 0.8, 0.04, x, 1.9, BACK - 0.02, M.frameDark)
      print(0.48, 0.7, x, 1.9, BACK - 0.045, '-z', k++)
    }
  }

  // ================= Entrée : l'escalier, les estampes, le porte-manteau =================
  {
    for (let st = 0; st < 12; st++) box(0.28, 0.2 * (st + 1), 0.95, -0.4 + st * 0.28, 0.1 * (st + 1), BACK - 0.5, M.wood)
    solid.push([-0.8, BACK - 1.25, 3.4, BACK])
    for (let st = 0; st < 12; st++) box(0.03, 0.9, 0.03, -0.4 + st * 0.28, 0.65 + st * 0.2, BACK - 0.98, M.darkWood)
    box(3.72, 0.05, 0.06, 1.1, 2.17, BACK - 0.98, M.darkWood).rotation.z = Math.atan2(0.2, 0.28)
    box(P_DINING - 2.82, 2.4, 0.95, (P_DINING + 2.82) / 2, 1.2, BACK - 0.5, M.wood)
    // l'escalier monte dans une trémie sombre, pas contre le plafond
    box(2.9, 0.012, 1.0, 2.13, CEIL - 0.008, BACK - 0.52, lam({ color: '#33261d' }))
    box(2.98, 0.06, 0.05, 2.1, CEIL - 0.03, BACK - 1.04, M.white)
    box(0.05, 0.06, 1.06, 0.66, CEIL - 0.03, BACK - 0.53, M.white)
    box(0.08, 1.15, 0.08, -0.5, 0.58, BACK - 0.98, M.darkWood) // pilastre de départ
    // tapis de l'entrée, porte-manteau avec chapeau de paille et ombrelle
    box(1.4, 0.015, 2.4, 0, 0.008, 28.6, M.rug)
    // porte-manteau sur trois pieds, quatre patères, chapeau de paille et ombrelle
    cyl(0.025, 0.03, 1.8, -3.0, 0.9, 27.25, M.darkWood, 10)
    for (let i = 0; i < 3; i++) {
      const a = i * 2.094
      const leg = box(0.28, 0.035, 0.04, -3.0 + Math.cos(a) * 0.13, 0.02, 27.25 + Math.sin(a) * 0.13, M.darkWood)
      leg.rotation.set(0, -a, 0)
    }
    for (let i = 0; i < 4; i++) {
      const a = i * 1.571
      const arm = box(0.17, 0.022, 0.022, -3.0 + Math.cos(a) * 0.085, 1.66, 27.25 + Math.sin(a) * 0.085, M.darkWood)
      arm.rotation.y = -a
      const knob = cyl(0.02, 0.02, 0.06, -3.0 + Math.cos(a) * 0.17, 1.68, 27.25 + Math.sin(a) * 0.17, M.darkWood, 8)
      knob.rotation.y = a
    }
    cyl(0.22, 0.24, 0.025, -3.0, 1.83, 27.25, M.wicker, 20)
    cyl(0.1, 0.125, 0.11, -3.0, 1.895, 27.25, M.wicker, 16)
    solid.push([-3.3, 26.9, -2.7, 27.5])
    // estampes sur les deux murs, sur deux rangées
    let k = 10
    for (const zz of [28.2, 29.2, 31.8, 32.8]) {
      for (const [x, n, f] of [[P_HALL + 0.02, 0.045, '+x'], [P_DINING - 0.02, -0.045, '-x']] as const) {
        box(0.04, 0.84, 0.62, x, 2.35, zz, M.frameDark)
        print(0.52, 0.74, x + n, 2.35, zz, f, k++)
        box(0.04, 0.84, 0.62, x, 1.45, zz, M.frameDark)
        print(0.52, 0.74, x + n, 1.45, zz, f, k++)
      }
    }
  }

  // ================= Salle à manger jaune : tout est jaune, vaisselle bleue, plus de 200 estampes =================
  {
    const cx = (P_DINING + P_KITCHEN) / 2
    const cz = 30.5
    box(1.25, 0.06, 3.1, cx, 0.76, cz, M.cloth, true)
    box(1.27, 0.25, 3.12, cx, 0.62, cz, M.cloth) // retombée de la nappe
    for (const [dx, dz] of [[-0.5, -1.4], [0.5, -1.4], [-0.5, 1.4], [0.5, 1.4]]) box(0.07, 0.5, 0.07, cx + dx, 0.25, cz + dz, M.yellowWood)
    // couverts : assiettes jaunes cerclées de bleu (le service des grandes occasions), verres
    for (let i = 0; i < 8; i++) {
      const x = cx + (i % 2 ? 0.36 : -0.36)
      const z = cz - 1.1 + Math.floor(i / 2) * 0.73
      cyl(0.13, 0.13, 0.012, x, 0.795, z, M.plateBlue, 18)
      cyl(0.11, 0.11, 0.014, x, 0.8, z, M.yellowPlate, 18)
      cyl(0.025, 0.02, 0.1, x + (i % 2 ? -0.17 : 0.17), 0.84, z - 0.12, M.glassJar, 8)
    }
    for (const dz of [-0.4, 0.4]) cyl(0.08, 0.06, 0.18, cx, 0.88, cz + dz, M.porcelain, 10)
    solid.push([cx - 1.3, cz - 1.6, cx + 1.3, cz + 1.6])
    // chaises jaunes
    for (let i = 0; i < 4; i++)
      for (const side of [-1, 1]) {
        const z = cz - 1.1 + i * 0.73
        const x = cx + side * 0.85
        box(0.45, 0.05, 0.45, x, 0.46, z, M.yellowWood)
        box(0.05, 0.6, 0.42, x + side * 0.2, 0.76, z, M.yellowWood)
        for (const y of [0.62, 0.82]) box(0.06, 0.04, 0.4, x + side * 0.2, y, z, M.yellowDeep)
        for (const [lx, lz] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) box(0.04, 0.46, 0.04, x + lx, 0.23, z + lz, M.yellowWood)
      }
    // deux grands buffets-vaisseliers jaunes, garnis de faïence bleue
    for (const bx of [cx - 1.45, cx + 1.45]) {
      box(1.5, 0.95, 0.52, bx, 0.48, BACK - 0.3, M.yellowDeep, true)
      box(1.54, 0.03, 0.56, bx, 0.965, BACK - 0.3, M.yellowWood)
      for (const s of [-1, 1]) {
        box(0.66, 0.74, 0.015, bx + s * 0.36, 0.5, BACK - 0.565, M.yellowWood) // portes du bas
        box(0.02, 0.05, 0.02, bx + s * 0.07, 0.55, BACK - 0.58, M.brass)
        box(0.05, 1.42, 0.3, bx + s * 0.69, 1.69, BACK - 0.19, M.yellowWood)
      }
      box(1.4, 1.42, 0.03, bx, 1.69, BACK - 0.04, M.yellowDeep)
      box(1.5, 0.05, 0.36, bx, 2.42, BACK - 0.2, M.yellowWood)
      for (let r = 0; r < 3; r++) {
        const y = [0.98, 1.43, 1.88][r]
        if (r) box(1.34, 0.03, 0.28, bx, y - 0.015, BACK - 0.18, M.yellowWood)
        for (let pl = 0; pl < 4; pl++) {
          const x = bx - 0.48 + pl * 0.32
          const plate = cyl(0.145, 0.145, 0.014, x, y + 0.145, BACK - 0.1, (pl + r) % 2 ? M.plateBlue : M.porcelain, 22)
          const heart = cyl(0.09, 0.09, 0.016, x, y + 0.145, BACK - 0.101, (pl + r) % 2 ? M.porcelain : M.plateBlue, 20)
          plate.rotation.x = heart.rotation.x = Math.PI / 2 + 0.14
          if (r) cyl(0.035, 0.026, 0.06, x + 0.13, y + 0.03, BACK - 0.25, pl % 2 ? M.porcelain : M.plateBlue, 12)
        }
      }
      // soupière et son couvercle
      cyl(0.13, 0.08, 0.13, bx, 1.045, BACK - 0.43, M.porcelain, 18)
      cyl(0.05, 0.135, 0.05, bx, 1.135, BACK - 0.43, M.plateBlue, 18)
      cyl(0.015, 0.015, 0.03, bx, 1.175, BACK - 0.43, M.porcelain, 8)
    }
    // les deux lustres
    for (const dz of [-0.8, 0.8]) {
      cyl(0.01, 0.01, 0.8, cx, CEIL - 0.4, cz + dz, M.iron, 4)
      const g = new THREE.SphereGeometry(0.3, 16, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2)
      geos.push(g)
      const lamp = new THREE.Mesh(g, lam({ color: '#fff8e6', emissive: new THREE.Color('#fff2c6'), emissiveIntensity: 0.6 }))
      lamp.position.set(cx, CEIL - 0.75, cz + dz)
      scene.add(lamp)
    }
    // estampes japonaises : les murs en sont couverts, sur trois rangées
    let k = 30
    for (const zz of [27.3, 28.1, 28.9, 32.1, 32.9, 33.7]) {
      for (const [x, n, f] of [[P_DINING + 0.02, 0.045, '+x'], [P_KITCHEN - 0.02, -0.045, '-x']] as const) {
        for (const y of [2.75, 2.05, 1.35]) {
          box(0.04, 0.6, 0.46, x, y, zz, M.frameDark)
          print(0.38, 0.52, x + n, y, zz, f, k++)
        }
      }
    }
    for (const x of [cx - 2.6, cx + 2.6]) {
      box(0.5, 0.7, 0.04, x, 2.5, BACK - 0.02, M.frameDark)
      print(0.42, 0.6, x, 2.5, BACK - 0.045, '-z', k++)
    }
    for (const x of [cx - 1.45, cx + 1.45]) {
      box(0.9, 0.55, 0.04, x, 2.85, BACK - 0.02, M.frameDark)
      print(0.8, 0.46, x, 2.85, BACK - 0.045, '-z', k++)
    }
  }

  // ================= Cuisine aux carreaux de Rouen : l'immense fourneau, les cuivres partout =================
  {
    const cx = (P_KITCHEN + RIGHT) / 2
    // l'immense fourneau à plusieurs feux, sa barre de laiton, sa hotte
    box(3.2, 0.9, 0.85, cx, 0.45, BACK - 0.45, M.iron, true)
    box(3.3, 0.06, 0.9, cx, 0.93, BACK - 0.45, M.brass)
    box(3.2, 0.05, 0.05, cx, 0.72, BACK - 0.9, M.brass)
    for (let i = 0; i < 6; i++) cyl(0.13, 0.13, 0.02, cx - 1.25 + i * 0.5, 0.97, BACK - 0.45, M.iron, 14)
    for (let i = 0; i < 4; i++) box(0.6, 0.45, 0.02, cx - 1.1 + i * 0.73, 0.45, BACK - 0.88, M.iron)
    box(3.4, 0.9, 0.7, cx, 2.75, BACK - 0.35, M.iron)
    box(3.5, 0.06, 0.75, cx, 2.28, BACK - 0.35, M.brass)
    // casseroles, poêles et chaudrons de cuivre accrochés sur deux rangées
    {
      const y = 1.85
      const n = 12
      box(n * 0.36 + 0.1, 0.03, 0.03, cx, y + 0.24, BACK - 0.05, M.brass)
      for (let i = 0; i < n; i++) {
        const r = 0.1 + (i % 4) * 0.022
        const x = cx - (n * 0.36) / 2 + 0.18 + i * 0.36
        const top = y + 0.06 // toutes pendues à la même hauteur
        const pan = cyl(r, r * 0.9, 0.06, x, top - r, BACK - 0.08, M.copper, 20)
        pan.rotation.x = Math.PI / 2
        box(0.026, 0.2, 0.014, x, top + 0.085, BACK - 0.06, M.copper)
      }
    }
    // sur le mur de côté : chaudrons, bassines, moules en cuivre sur une étagère
    box(0.34, 0.04, 2.6, RIGHT - 0.17, 2.2, 30.5, M.wood)
    for (let i = 0; i < 7; i++) cyl(0.12 + (i % 2) * 0.04, 0.1, 0.18, RIGHT - 0.18, 2.32, 29.4 + i * 0.36, M.copper, 14)
    for (let i = 0; i < 6; i++) {
      const p = cyl(0.14, 0.14, 0.04, RIGHT - 0.06, 1.6, 29.5 + i * 0.4, M.copper, 16)
      p.rotation.z = Math.PI / 2
    }
    box(0.025, 0.025, 2.4, RIGHT - 0.03, 1.9, 30.5, M.brass)
    for (let i = 0; i < 6; i++) box(0.014, 0.2, 0.026, RIGHT - 0.04, 1.82, 29.5 + i * 0.4, M.copper)
    for (const dz of [-1.1, 0, 1.1]) box(0.28, 0.03, 0.03, RIGHT - 0.15, 2.165, 30.5 + dz, M.darkWood)
    // évier de pierre avec sa pompe
    box(1.3, 0.85, 0.6, P_KITCHEN + 0.9, 0.43, BACK - 0.32, M.stone, true)
    box(1.06, 0.01, 0.38, P_KITCHEN + 0.9, 0.858, BACK - 0.32, lam({ color: '#8f8678' }))
    for (const s of [-1, 1]) {
      box(0.1, 0.05, 0.6, P_KITCHEN + 0.9 + s * 0.6, 0.875, BACK - 0.32, M.stone)
      box(1.3, 0.05, 0.1, P_KITCHEN + 0.9, 0.875, BACK - 0.32 + s * 0.25, M.stone)
    }
    cyl(0.022, 0.028, 0.26, P_KITCHEN + 0.9, 1.02, BACK - 0.08, M.copper, 10)
    box(0.026, 0.026, 0.2, P_KITCHEN + 0.9, 1.13, BACK - 0.17, M.copper)
    cyl(0.014, 0.014, 0.05, P_KITCHEN + 0.9, 1.1, BACK - 0.26, M.copper, 8)
    for (const s of [-1, 1]) box(0.07, 0.016, 0.016, P_KITCHEN + 0.9 + s * 0.055, 1.05, BACK - 0.08, M.brass)
    // grande table de bois, ses chaises, la vaisselle bleue et blanche
    box(2.0, 0.07, 1.0, cx, 0.8, 30.2, M.wood, true)
    for (const [dx, dz] of [[-0.9, -0.42], [0.9, -0.42], [-0.9, 0.42], [0.9, 0.42]]) box(0.08, 0.78, 0.08, cx + dx, 0.39, 30.2 + dz, M.darkWood)
    for (let i = 0; i < 3; i++) cyl(0.08 + (i % 2) * 0.03, 0.06, 0.18, cx - 0.62 + i * 0.27, 0.93, 30.16, i % 2 ? M.copper : M.porcelain, 12)
    for (const [dx, dz] of [[-0.55, 0.75], [0.55, 0.75], [-0.55, -0.75], [0.55, -0.75]]) {
      box(0.42, 0.05, 0.42, cx + dx, 0.46, 30.2 + dz, M.wood)
      const o = Math.sign(dz)
      for (const lx of [-0.18, 0.18]) {
        box(0.04, 0.44, 0.04, cx + dx + lx, 0.22, 30.2 + dz - o * 0.18, M.darkWood)
        box(0.04, 1.02, 0.04, cx + dx + lx, 0.51, 30.2 + dz + o * 0.19, M.darkWood)
      }
      for (const y of [0.68, 0.94]) box(0.34, 0.1, 0.025, cx + dx, y, 30.2 + dz + o * 0.19, M.wood)
    }
    solid.push([cx - 1.0, 29.0, cx + 1.0, 31.4])
    // vaisselier bleu près de la fenêtre : bas fermé, étagères ouvertes
    box(0.42, 0.85, 1.4, RIGHT - 0.22, 0.425, 27.8, M.blueTrim, true)
    box(0.46, 0.03, 1.46, RIGHT - 0.23, 0.865, 27.8, M.lightBlueWood)
    for (const s of [-1, 1]) {
      box(0.015, 0.68, 0.62, RIGHT - 0.437, 0.44, 27.8 + s * 0.33, M.lightBlueWood)
      box(0.02, 0.05, 0.02, RIGHT - 0.45, 0.5, 27.8 + s * 0.06, M.brass)
      box(0.3, 0.92, 0.04, RIGHT - 0.17, 1.34, 27.8 + s * 0.68, M.blueTrim)
    }
    box(0.03, 0.92, 1.36, RIGHT - 0.03, 1.34, 27.8, M.blueTrim)
    box(0.36, 0.03, 1.44, RIGHT - 0.19, 1.815, 27.8, M.lightBlueWood)
    box(0.28, 0.025, 1.32, RIGHT - 0.17, 1.34, 27.8, M.lightBlueWood)
    for (let r = 0; r < 2; r++)
      for (let pl = 0; pl < 4; pl++) {
        const y = [0.88, 1.3525][r]
        const z = 27.32 + pl * 0.32
        const plate = cyl(0.14, 0.14, 0.014, RIGHT - 0.09, y + 0.14, z, (pl + r) % 2 ? M.plateBlue : M.porcelain, 22)
        const heart = cyl(0.085, 0.085, 0.016, RIGHT - 0.091, y + 0.14, z, (pl + r) % 2 ? M.porcelain : M.plateBlue, 20)
        plate.rotation.z = heart.rotation.z = Math.PI / 2 - 0.14
        cyl(0.036, 0.026, 0.06, RIGHT - 0.25, y + 0.03, z + 0.12, (pl + r) % 2 ? M.porcelain : M.plateBlue, 12)
      }
  }

  // ================= la vie dans la maison, puis les surprises =================
  const decor = buildDecor({
    box,
    cyl,
    add: (g, m, x, y, z) => {
      geos.push(g)
      const mesh = new THREE.Mesh(g, m)
      mesh.position.set(x, y, z)
      scene.add(mesh)
      return mesh
    },
    lam,
    block: (x0, z0, x1, z1) => solid.push([x0, z0, x1, z1]),
    M,
    at: { FRONT, BACK, LEFT, RIGHT, CEIL, PARTS, WINDOWS: WINDOWS_X, DOOR_Z, DOOR_W },
  })
  solid.push([-4.95, 27.2, P_HALL, 28.7]) // le bureau et sa chaise
  solid.push([P_HALL, 33.55, -2.8, BACK]) // le coin de Jude
  solid.push([P_DINING, 26.8, 4.5, 28.1]) // le socle du bolide
  const eggs = buildEggs(scene, lam)

  // ---------- ombres douces sous les meubles, et soleil des fenêtres posé sur le sol ----------
  const soft = (draw: (g: CanvasRenderingContext2D) => void) => {
    const c = document.createElement('canvas')
    c.width = c.height = 64
    draw(c.getContext('2d')!)
    const t = new THREE.CanvasTexture(c)
    t.colorSpace = THREE.SRGBColorSpace
    texs.push(t)
    return t
  }
  const flatOn = (w: number, d: number, x: number, z: number, y: number, m: THREE.Material) => {
    const g = new THREE.PlaneGeometry(w, d)
    g.rotateX(-Math.PI / 2)
    geos.push(g)
    const mesh = new THREE.Mesh(g, m)
    mesh.position.set(x, y, z)
    scene.add(mesh)
  }
  const shadowMat = new THREE.MeshBasicMaterial({
    transparent: true,
    depthWrite: false,
    opacity: 0.5,
    map: soft((g) => {
      // rectangle aux bords fondus
      const im = g.createImageData(64, 64)
      for (let i = 0; i < 64 * 64; i++) {
        const u = Math.min(i % 64, 63 - (i % 64)) / 16
        const v = Math.min(Math.floor(i / 64), 63 - Math.floor(i / 64)) / 16
        const a = THREE.MathUtils.smoothstep(u, 0, 1) * THREE.MathUtils.smoothstep(v, 0, 1)
        im.data.set([24, 12, 14, a * 255], i * 4)
      }
      g.putImageData(im, 0, 0)
    }),
  })
  for (const [x0, z0, x1, z1] of solid) flatOn(x1 - x0 + 0.1, z1 - z0 + 0.1, (x0 + x1) / 2, (z0 + z1) / 2, 0.026, shadowMat)
  const sunMat = new THREE.MeshBasicMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    opacity: 0.3,
    map: soft((g) => {
      // quatre carreaux de lumière, un peu penchés comme un soleil d'après-midi
      g.filter = 'blur(1.5px)'
      g.fillStyle = '#ffffff'
      g.transform(1, 0, -0.3, 1, 16, 0)
      for (const x of [3, 25]) for (const y of [4, 24, 44]) g.fillRect(x, y, 19, 17)
    }),
  })
  for (const wx of WINDOWS_X) flatOn(1.7, 2.3, wx + 0.1, FRONT + 1.75, 0.03, sunMat)
  mats.push(shadowMat, sunMat)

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
          // tableaux plus nets sur un grand écran Retina
          const hi = Math.min(window.innerWidth, window.innerHeight) >= 700 && (window.devicePixelRatio || 1) >= 2
          const px = (job.f.w > 0.9 ? 280 : 220) * (hi ? 1.6 : 1)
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
    /** la surprise qu'on a devant les yeux, s'il y en a une */
    eggAt: (x: number, z: number, yaw: number): EggId | null => {
      let best: EggId | null = null
      let bd = 2.1
      for (const e of eggs.spots) {
        const dx = e.x - x
        const dz = e.z - z
        const d = Math.hypot(dx, dz)
        // pas à travers une cloison
        if (d < bd && (dx * Math.sin(yaw) + dz * Math.cos(yaw)) / (d || 1) > 0.55 && !PARTS.some((p) => (p - x) * (p - e.x) < 0)) {
          bd = d
          best = e.id
        }
      }
      return best
    },
    playEgg: (id: EggId) => eggs.trigger(id),
    update: (t: number, dt: number, x: number, z: number) => eggs.update(t, dt, x, z),
    /** ouverture de la porte d'entrée : 0 fermée, 1 grande ouverte */
    /** l'heure dehors : couleur de la lumière par les vitres, et pièces éclairées à la lampe la nuit */
    setLight: (tint: THREE.Vector3, night: number) => {
      // la nuit, un bleu profond plutôt que noir : on devine la lune
      M.glass.color.setRGB(Math.min(1, tint.x), Math.min(1, tint.y), Math.min(1, tint.z))
      M.glass.color.multiplyScalar(1 - 0.6 * night)
      M.glass.emissive.copy(M.glass.color)
      lights[0].intensity = 1.55 - 0.45 * night
      lights[0].color.setRGB(1, 1 - 0.14 * night, 1 - 0.36 * night)
      lights[1].intensity = 1.4 * (1 - 0.85 * night)
      decor.setNight(night)
      sunMat.color.setRGB(tint.x, tint.y * 0.92, tint.z * 0.78)
      sunMat.opacity = 0.3 * (1 - 0.6 * night)
    },
    setDoor: (t: number) => {
      doorT = t
      for (const { pivot, side } of doorLeaves) pivot.rotation.y = side * doorT * 1.75
    },
    dispose: () => {
      cancelled = true
      eggs.dispose()
      geos.forEach((g) => g.dispose())
      mats.forEach((m) => m.dispose())
      texs.forEach((t) => t.dispose())
    },
  }
}

