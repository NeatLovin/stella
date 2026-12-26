import * as THREE from 'three'

// Le cahier en 3D : couverture rigide avec son élastique, pages qui se courbent quand on les tourne,
// dos en cuir, ombre portée douce. Les pages sont chargées par petites fenêtres autour de la double page
// ouverte (pour ne pas saturer la mémoire d'un téléphone).

export interface BookState {
  /** Élastique retiré et couverture ouverte */
  opened: boolean
  /** Double page ouverte : 0 = intérieur de la couverture + première page */
  spread: number
  spreads: number
  /** Téléphone en portrait : on lit une page à la fois */
  focus: 'left' | 'right' | 'both'
  /** Pages visibles (index dans la liste des pages), null = page blanche */
  left: number | null
  right: number | null
  /** On est dans les pages encore vierges */
  blank: boolean
}

export interface BookHandle {
  next(): void
  prev(): void
  open(): void
  /** Pages affichées en ce moment, pour la lecture en grand */
  visible(): number[]
  dispose(): void
}

export interface BookOptions {
  canvas: HTMLCanvasElement
  cover: string | null
  back: string | null
  pages: string[]
  onState(s: BookState): void
  /** Double toucher sur une page */
  onRead?(page: number): void
}

// Dimensions (un carnet de poche, en unités arbitraires)
const W = 0.9
const H = 1.4
const CW = 0.94
const CH = 1.44
const CT = 0.016 // épaisseur de la couverture
const DL = 0.0035 // écart entre deux feuilles
const BLOCK = 0.06 // les pages vierges restantes
const SEG = 40
const BLANK_LEAVES = 2
const TILT = THREE.MathUtils.degToRad(20)

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)

/** Papier crème (pages vierges et texture d'attente) */
function paperTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 400
  const g = c.getContext('2d')!
  g.fillStyle = '#efe5c8'
  g.fillRect(0, 0, 256, 400)
  for (let i = 0; i < 1800; i++) {
    g.fillStyle = `rgba(120,95,50,${Math.random() * 0.05})`
    g.fillRect(Math.random() * 256, Math.random() * 400, 1.5, 1.5)
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/** Tranche du bloc de pages : fines lignes */
function edgeTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 64
  c.height = 256
  const g = c.getContext('2d')!
  g.fillStyle = '#e8dcba'
  g.fillRect(0, 0, 64, 256)
  for (let y = 0; y < 256; y += 3) {
    g.fillStyle = `rgba(110,90,55,${0.08 + Math.random() * 0.1})`
    g.fillRect(0, y, 64, 1)
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/** Ombre douce sous le livre */
function shadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 256
  const g = c.getContext('2d')!
  const grd = g.createRadialGradient(128, 128, 20, 128, 128, 128)
  grd.addColorStop(0, 'rgba(0,0,10,0.55)')
  grd.addColorStop(0.6, 'rgba(0,0,10,0.25)')
  grd.addColorStop(1, 'rgba(0,0,10,0)')
  g.fillStyle = grd
  g.fillRect(0, 0, 256, 256)
  return new THREE.CanvasTexture(c)
}

/** Charge une image et la réduit (mémoire du GPU) */
function loadTexture(url: string, maxW: number, aniso: number): Promise<THREE.Texture> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.decoding = 'async'
    img.onload = () => {
      const s = Math.min(1, maxW / img.naturalWidth)
      const c = document.createElement('canvas')
      c.width = Math.round(img.naturalWidth * s)
      c.height = Math.round(img.naturalHeight * s)
      const g = c.getContext('2d')!
      g.imageSmoothingQuality = 'high'
      g.drawImage(img, 0, 0, c.width, c.height)
      const t = new THREE.CanvasTexture(c)
      t.colorSpace = THREE.SRGBColorSpace
      t.anisotropy = aniso
      resolve(t)
    }
    img.onerror = reject
    img.src = url
  })
}

/** Feuille : deux faces qui partagent les mêmes points, recalculés quand elle se courbe */
class Leaf {
  readonly front: THREE.Mesh
  readonly back: THREE.Mesh
  t = 0
  target = 0
  from = 0
  start = 0
  dur = 0.9
  dir = 1
  dragging = false
  private pos: Float32Array
  private geoF: THREE.BufferGeometry
  private geoB: THREE.BufferGeometry
  private lastKey = ''
  readonly index: number
  readonly matF: THREE.MeshLambertMaterial
  readonly matB: THREE.MeshLambertMaterial

  constructor(index: number, matF: THREE.MeshLambertMaterial, matB: THREE.MeshLambertMaterial) {
    this.index = index
    this.matF = matF
    this.matB = matB
    const n = (SEG + 1) * 2
    this.pos = new Float32Array(n * 3)
    const uvF = new Float32Array(n * 2)
    const uvB = new Float32Array(n * 2)
    const idxF: number[] = []
    const idxB: number[] = []
    for (let i = 0; i <= SEG; i++) {
      const u = i / SEG
      // ligne du haut (z = -H/2) puis du bas
      uvF.set([u, 1, u, 0], i * 4)
      uvB.set([1 - u, 1, 1 - u, 0], i * 4)
      if (i < SEG) {
        const a = i * 2
        const b = a + 1
        const c = a + 2
        const d = a + 3
        idxF.push(a, b, c, c, b, d)
        idxB.push(a, c, b, c, d, b)
      }
    }
    const attr = new THREE.BufferAttribute(this.pos, 3)
    attr.setUsage(THREE.DynamicDrawUsage)
    this.geoF = new THREE.BufferGeometry()
    this.geoF.setAttribute('position', attr)
    this.geoF.setAttribute('uv', new THREE.BufferAttribute(uvF, 2))
    this.geoF.setIndex(idxF)
    this.geoB = new THREE.BufferGeometry()
    this.geoB.setAttribute('position', attr)
    this.geoB.setAttribute('uv', new THREE.BufferAttribute(uvB, 2))
    this.geoB.setIndex(idxB)
    this.front = new THREE.Mesh(this.geoF, matF)
    this.back = new THREE.Mesh(this.geoB, matB)
    this.front.frustumCulled = false
    this.back.frustumCulled = false
  }

  /** Pose la feuille : angle θ autour de la reliure, courbure selon le sens */
  shape(rightY: number, leftY: number) {
    const e = this.t
    const theta = e * Math.PI
    const key = `${e.toFixed(4)}|${this.dir}|${rightY}|${leftY}`
    if (key === this.lastKey) return
    this.lastKey = key
    const lift = Math.sin(theta)
    const bend = this.dir * 0.62 * lift
    const gut = Math.cos(theta) // creux de la reliure, seulement à plat
    const hingeY = rightY + (leftY - rightY) * (0.5 - 0.5 * Math.cos(theta)) - 0.005 * Math.abs(gut)
    const ds = W / SEG
    let x = 0
    let y = hingeY
    const p = this.pos
    for (let i = 0; i <= SEG; i++) {
      if (i > 0) {
        const s = (i - 0.5) * ds
        const f = s / W
        const phi = theta - bend * Math.pow(f, 1.6) + gut * 0.1 * Math.exp(-s / 0.05)
        x += Math.cos(phi) * ds
        y += Math.sin(phi) * ds
      }
      p.set([x, y, -H / 2, x, y, H / 2], i * 6)
    }
    this.geoF.attributes.position.needsUpdate = true
    this.geoF.computeVertexNormals()
    this.geoB.computeVertexNormals()
  }

  dispose() {
    this.geoF.dispose()
    this.geoB.dispose()
  }
}

export function startBook(opts: BookOptions): BookHandle {
  const { canvas, pages } = opts
  const phone = Math.min(window.innerWidth, window.innerHeight) < 700
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.setClearColor(0x000000, 0)
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy())
  const texW = phone ? 700 : 1000

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(28, 1, 0.3, 20)
  scene.add(new THREE.AmbientLight('#fff8ea', 1.75))
  const sun = new THREE.DirectionalLight('#fff4dc', 1.5)
  sun.position.set(-1.2, 3, 1.6)
  scene.add(sun)
  const rim = new THREE.DirectionalLight('#7da2ff', 0.35)
  rim.position.set(2, 1, -2)
  scene.add(rim)

  const paper = paperTexture()
  const disposables: { dispose(): void }[] = [paper]

  // ----- Pages et feuilles -----
  // Page 0 : collée à l'intérieur de la couverture. Feuille j : recto = page 2j+1, verso = page 2j+2.
  const contentLeaves = Math.max(1, Math.ceil((pages.length - 1) / 2))
  const leafCount = contentLeaves + BLANK_LEAVES
  const leaves: Leaf[] = []
  const pageOf = (leaf: number, side: 0 | 1) => {
    const p = 2 * leaf + 1 + side
    return p < pages.length ? p : null
  }
  for (let j = 0; j < leafCount; j++) {
    const mf = new THREE.MeshLambertMaterial({ map: paper })
    const mb = new THREE.MeshLambertMaterial({ map: paper })
    const leaf = new Leaf(j, mf, mb)
    leaves.push(leaf)
    scene.add(leaf.front, leaf.back)
    disposables.push(mf, mb, leaf)
  }
  const rightY = (j: number) => BLOCK + 0.006 + (leafCount - 1 - j) * DL
  // au-dessus de l'intérieur de la couverture ouverte, sans se toucher (sinon les pages se mélangent à l'écran)
  const leftY = (j: number) => 0.006 + j * DL

  // Bloc des pages vierges restantes, posé sur le dos
  const edge = edgeTexture()
  const edgeMat = new THREE.MeshLambertMaterial({ map: edge })
  const topMat = new THREE.MeshLambertMaterial({ map: paper })
  const block = new THREE.Mesh(new THREE.BoxGeometry(W - 0.004, BLOCK, H - 0.004), [edgeMat, edgeMat, topMat, topMat, edgeMat, edgeMat])
  block.position.set(W / 2, BLOCK / 2, 0)
  scene.add(block)
  disposables.push(edge, edgeMat, topMat, block.geometry)

  // ----- Couvertures -----
  const leather = new THREE.MeshLambertMaterial({ color: '#18171a' })
  const coverOut = new THREE.MeshLambertMaterial({ color: '#ffffff', map: paper })
  const coverIn = new THREE.MeshLambertMaterial({ map: paper })
  const backOut = new THREE.MeshLambertMaterial({ color: '#ffffff', map: paper })
  disposables.push(leather, coverOut, coverIn, backOut)

  const plane = (u0: number, u1: number, up: boolean) => {
    const g = new THREE.PlaneGeometry(CW, CH)
    // Le plan est à plat (normale vers le haut ou le bas), décalé pour que la reliure soit en x = 0
    g.rotateX(up ? -Math.PI / 2 : Math.PI / 2)
    g.translate(CW / 2, 0, 0)
    const uv = g.attributes.uv as THREE.BufferAttribute
    const pos = g.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < uv.count; i++) {
      const x = pos.getX(i) / CW
      const z = pos.getZ(i)
      uv.setXY(i, u0 + (u1 - u0) * x, z < 0 ? 1 : 0)
    }
    disposables.push(g)
    return g
  }

  // Couverture avant : pivote autour de la reliure
  const front = new THREE.Group()
  const board = new THREE.Mesh(new THREE.BoxGeometry(CW, CT, CH), leather)
  board.position.x = CW / 2
  const outside = new THREE.Mesh(plane(0, 1, true), coverOut)
  outside.position.y = CT / 2 + 0.0006
  const inside = new THREE.Mesh(plane(1, 0, false), coverIn)
  inside.position.y = -CT / 2 - 0.0006
  front.add(board, outside, inside)
  scene.add(front)
  disposables.push(board.geometry)

  // Dos : fixe, sous le bloc
  const backBoard = new THREE.Mesh(new THREE.BoxGeometry(CW, CT, CH), leather)
  backBoard.position.set(CW / 2, -CT / 2, 0)
  const backInside = new THREE.Mesh(plane(0, 1, true), new THREE.MeshLambertMaterial({ map: paper }))
  backInside.position.set(0, 0.0004, 0)
  const backOutside = new THREE.Mesh(plane(0, 1, false), backOut)
  backOutside.position.set(0, -CT - 0.0006, 0)
  scene.add(backBoard, backInside, backOutside)
  disposables.push(backBoard.geometry, backInside.material as THREE.Material)

  // Reliure (dos arrondi côté gauche du livre fermé)
  const spine = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, CH, 24, 1, true, Math.PI, Math.PI), leather)
  spine.rotation.x = Math.PI / 2
  scene.add(spine)
  disposables.push(spine.geometry)

  // Signet (ruban) qui dépasse en bas
  const ribbonMat = new THREE.MeshLambertMaterial({ color: '#22201c', side: THREE.DoubleSide })
  const ribbon = new THREE.Mesh(new THREE.PlaneGeometry(0.035, 0.16), ribbonMat)
  ribbon.rotation.x = -Math.PI / 2
  ribbon.position.set(0.32, BLOCK * 0.6, CH / 2 + 0.06)
  scene.add(ribbon)
  disposables.push(ribbonMat, ribbon.geometry)

  // Élastique : passe sur la couverture et autour des tranches
  const elastic = new THREE.Group()
  const elasticMat = new THREE.MeshLambertMaterial({ color: '#0e0e10', transparent: true })
  const thick = () => BLOCK + leafCount * DL + 2 * CT
  const band = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.006, CH + 0.012), elasticMat)
  const capT = new THREE.Mesh(new THREE.BoxGeometry(0.032, thick() + 0.01, 0.006), elasticMat)
  const capB = capT.clone()
  elastic.add(band, capT, capB)
  scene.add(elastic)
  disposables.push(elasticMat, band.geometry, capT.geometry)
  const elasticX = CW - 0.085
  const layoutElastic = () => {
    const top = rightY(0) + DL + CT + 0.004
    band.position.set(elasticX, top, 0)
    capT.position.set(elasticX, top - thick() / 2, -CH / 2 - 0.006)
    capB.position.set(elasticX, top - thick() / 2, CH / 2 + 0.006)
  }
  layoutElastic()

  // Ombre portée
  const shadowTex = shadowTexture()
  const shadowMat = new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), shadowMat)
  shadow.rotation.x = -Math.PI / 2
  shadow.position.y = -CT - 0.01
  scene.add(shadow)
  disposables.push(shadowTex, shadowMat, shadow.geometry)

  // ----- Textures (chargées à la demande) -----
  const cache = new Map<string, Promise<THREE.Texture> | THREE.Texture>()
  const want = (url: string | null | undefined, apply: (t: THREE.Texture) => void) => {
    if (!url) return
    const c = cache.get(url)
    if (c instanceof THREE.Texture) return apply(c)
    const p = c ?? loadTexture(url, texW, aniso)
    cache.set(url, p)
    p.then((t) => {
      if (disposed) return t.dispose()
      cache.set(url, t)
      apply(t)
    }).catch(() => cache.delete(url))
  }
  want(opts.cover, (t) => {
    coverOut.map = t
    coverOut.needsUpdate = true
  })
  want(opts.back, (t) => {
    backOut.map = t
    backOut.needsUpdate = true
  })
  want(pages[0], (t) => {
    coverIn.map = t
    coverIn.needsUpdate = true
  })

  const setMap = (mat: THREE.MeshLambertMaterial, page: number | null) => {
    const url = page === null ? null : pages[page]
    if (!url) {
      mat.map = paper
      mat.needsUpdate = true
      return
    }
    const c = cache.get(url)
    if (c instanceof THREE.Texture) {
      mat.map = c
      mat.needsUpdate = true
    } else {
      want(url, (t) => {
        if (mat.userData.page === page) {
          mat.map = t
          mat.needsUpdate = true
        }
      })
    }
    mat.userData.page = page
  }
  const loaded = new Set<number>()
  /** Garde en mémoire les feuilles proches de la double page ouverte, libère les autres */
  const refreshWindow = () => {
    const keep = new Set<number>()
    for (let j = spread - 3; j <= spread + 2; j++) if (j >= 0 && j < leafCount) keep.add(j)
    for (const j of keep) {
      if (loaded.has(j)) continue
      loaded.add(j)
      setMap(leaves[j].matF, pageOf(j, 0))
      setMap(leaves[j].matB, pageOf(j, 1))
    }
    for (const j of loaded) {
      if (keep.has(j)) continue
      loaded.delete(j)
      for (const page of [pageOf(j, 0), pageOf(j, 1)]) {
        const url = page === null ? null : pages[page]
        const t = url && cache.get(url)
        if (t instanceof THREE.Texture) {
          t.dispose()
          cache.delete(url!)
        }
      }
      leaves[j].matF.map = paper
      leaves[j].matB.map = paper
      leaves[j].matF.userData.page = leaves[j].matB.userData.page = undefined
      leaves[j].matF.needsUpdate = leaves[j].matB.needsUpdate = true
    }
  }

  // ----- État -----
  let spread = 0 // feuilles tournées (cible)
  let elasticT = 0 // 0 → 1 : l'élastique glisse et disparaît
  let elasticGo = false
  let coverT = 0
  let coverTarget = 0
  let coverFrom = 0
  let coverStart = 0
  let focus: 'left' | 'right' = 'left'
  let disposed = false
  const opened = () => coverTarget === 1

  const portrait = () => canvas.clientWidth / Math.max(1, canvas.clientHeight) < 0.9

  const emit = () => {
    const p = portrait()
    const left = spread === 0 ? 0 : pageOf(spread - 1, 1)
    const right = spread < leafCount ? pageOf(spread, 0) : null
    opts.onState({
      opened: opened(),
      spread,
      spreads: leafCount,
      focus: p ? focus : 'both',
      left,
      right,
      blank: spread >= contentLeaves && left === null && right === null,
    })
  }

  // ----- Sons (papier, élastique), synthétisés -----
  let audio: AudioContext | null = null
  const ctx = () => {
    if (!audio) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (AC) audio = new AC()
    }
    if (audio?.state === 'suspended') void audio.resume()
    return audio
  }
  const noise = (a: AudioContext, len: number) => {
    const buf = a.createBuffer(1, Math.round(a.sampleRate * len), a.sampleRate)
    const d = buf.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    const src = a.createBufferSource()
    src.buffer = buf
    return src
  }
  const rustle = () => {
    const a = ctx()
    if (!a) return
    const t = a.currentTime
    const src = noise(a, 0.5)
    const bp = a.createBiquadFilter()
    bp.type = 'bandpass'
    bp.Q.value = 0.8
    bp.frequency.setValueAtTime(1400 + Math.random() * 400, t)
    bp.frequency.linearRampToValueAtTime(3800, t + 0.35)
    const g = a.createGain()
    g.gain.setValueAtTime(0, t)
    g.gain.linearRampToValueAtTime(0.09, t + 0.05)
    g.gain.exponentialRampToValueAtTime(0.0008, t + 0.45)
    src.connect(bp).connect(g).connect(a.destination)
    src.start(t)
    src.stop(t + 0.5)
  }
  const snap = () => {
    const a = ctx()
    if (!a) return
    const t = a.currentTime
    const o = a.createOscillator()
    o.type = 'sine'
    o.frequency.setValueAtTime(190, t)
    o.frequency.exponentialRampToValueAtTime(60, t + 0.12)
    const g = a.createGain()
    g.gain.setValueAtTime(0.18, t)
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.16)
    o.connect(g).connect(a.destination)
    o.start(t)
    o.stop(t + 0.18)
  }

  // ----- Actions -----
  const flipTo = (j: number, target: 0 | 1, now = performance.now() / 1000) => {
    const l = leaves[j]
    if (l.target === target && !l.dragging) return
    l.from = l.t
    l.target = target
    l.start = now
    l.dir = target > l.from ? 1 : -1
    l.dur = 0.55 + 0.45 * Math.abs(target - l.from)
    l.dragging = false
    rustle()
  }
  const open = () => {
    if (opened()) return
    if (!elasticGo) {
      elasticGo = true
      snap()
    }
    coverFrom = coverT
    coverTarget = 1
    coverStart = performance.now() / 1000 + 0.45 // après l'élastique
    window.setTimeout(rustle, 450)
    focus = 'left'
    emit()
  }
  const next = () => {
    if (!opened()) return open()
    if (portrait() && focus === 'left' && spread < leafCount) {
      focus = 'right'
      return emit()
    }
    if (spread >= leafCount) return
    flipTo(spread, 1)
    spread++
    focus = 'left'
    refreshWindow()
    emit()
  }
  const prev = () => {
    if (!opened()) return
    if (portrait() && focus === 'right') {
      focus = 'left'
      return emit()
    }
    if (spread === 0) return
    spread--
    flipTo(spread, 0)
    focus = portrait() ? 'right' : 'left'
    refreshWindow()
    emit()
  }

  // ----- Gestes -----
  let down: { x: number; y: number; t: number; id: number } | null = null
  let drag: { leaf: number; forward: boolean } | null = null
  let lastTap = 0
  let mouse = { x: 0, y: 0 }
  const dragWidth = () => Math.min(canvas.clientWidth * 0.55, 520)

  const onDown = (e: PointerEvent) => {
    ctx()
    if (down) return
    down = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId }
    canvas.setPointerCapture(e.pointerId)
  }
  const onMove = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') {
      const r = canvas.getBoundingClientRect()
      mouse = { x: ((e.clientX - r.left) / r.width) * 2 - 1, y: ((e.clientY - r.top) / r.height) * 2 - 1 }
    }
    if (!down || e.pointerId !== down.id || !opened()) return
    const dx = e.clientX - down.x
    if (!drag && Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(e.clientY - down.y)) {
      if (dx < 0 && spread < leafCount) drag = { leaf: spread, forward: true }
      else if (dx > 0 && spread > 0) drag = { leaf: spread - 1, forward: false }
      if (drag) {
        const l = leaves[drag.leaf]
        l.dragging = true
        l.dir = drag.forward ? 1 : -1
        rustle()
      }
    }
    if (drag) {
      const l = leaves[drag.leaf]
      const p = Math.min(1, Math.max(0, Math.abs(dx) / dragWidth()))
      l.t = drag.forward ? p : 1 - p
      l.target = l.t
    }
  }
  const onUp = (e: PointerEvent) => {
    if (!down || e.pointerId !== down.id) return
    const dx = e.clientX - down.x
    const dt = performance.now() - down.t
    const moved = Math.hypot(dx, e.clientY - down.y)
    if (drag) {
      const l = leaves[drag.leaf]
      const p = drag.forward ? l.t : 1 - l.t
      const fast = Math.abs(dx) / Math.max(1, dt) > 0.6
      l.dragging = false
      const done = p > 0.38 || fast
      if (drag.forward) {
        if (done) {
          flipTo(drag.leaf, 1)
          spread = drag.leaf + 1
          focus = 'left'
        } else flipTo(drag.leaf, 0)
      } else {
        if (done) {
          flipTo(drag.leaf, 0)
          spread = drag.leaf
          focus = portrait() ? 'right' : 'left'
        } else flipTo(drag.leaf, 1)
      }
      refreshWindow()
      emit()
    } else if (moved < 10 && dt < 400) {
      const now = performance.now()
      const r = canvas.getBoundingClientRect()
      const x = e.clientX - r.left
      if (!opened()) open()
      else if (now - lastTap < 320) {
        // double toucher : lire la page en grand
        lastTap = 0
        const v = visibleNow(x / r.width)
        if (v !== null) opts.onRead?.(v)
      } else {
        lastTap = now
        const side = x / r.width
        window.setTimeout(() => {
          if (lastTap !== now) return
          if (side > 0.5) next()
          else prev()
        }, 260)
      }
    }
    down = null
    drag = null
  }
  canvas.addEventListener('pointerdown', onDown)
  canvas.addEventListener('pointermove', onMove)
  canvas.addEventListener('pointerup', onUp)
  canvas.addEventListener('pointercancel', onUp)
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowRight') next()
    else if (e.key === 'ArrowLeft') prev()
    else if ((e.key === 'Enter' || e.key === ' ') && !opened()) open()
  }
  window.addEventListener('keydown', onKey)

  /** Page sous le doigt (pour la lecture en grand) */
  const visibleNow = (side: number): number | null => {
    const left = spread === 0 ? 0 : pageOf(spread - 1, 1)
    const right = spread < leafCount ? pageOf(spread, 0) : null
    if (portrait()) return focus === 'left' ? left : right
    return side < 0.5 ? left : right
  }

  // ----- Caméra -----
  const cam = { x: CW / 2, w: CW * 1.05, h: CH }
  const resize = () => {
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    renderer.setSize(w, h, false)
    camera.aspect = w / Math.max(1, h)
    camera.updateProjectionMatrix()
    emit()
  }
  const ro = new ResizeObserver(resize)
  ro.observe(canvas)

  // ----- Boucle -----
  let last = performance.now() / 1000
  let raf = 0
  const loop = () => {
    raf = requestAnimationFrame(loop)
    const now = performance.now() / 1000
    const dt = Math.min(0.05, now - last)
    last = now

    // Élastique puis couverture
    if (elasticGo && elasticT < 1) elasticT = Math.min(1, elasticT + dt / 0.5)
    const et = ease(elasticT)
    elastic.position.x = et * 0.35
    elastic.position.y = et * 0.05
    elasticMat.opacity = 1 - et
    elastic.visible = elasticT < 1
    if (now >= coverStart && coverT !== coverTarget) {
      const k = Math.min(1, (now - coverStart) / 1.1)
      coverT = coverFrom + (coverTarget - coverFrom) * ease(k)
    }
    const theta = coverT * Math.PI
    const closedY = rightY(0) + DL + CT / 2
    const openY = -CT / 2
    front.position.y = closedY + (openY - closedY) * (0.5 - 0.5 * Math.cos(theta))
    front.rotation.z = theta

    // Feuilles
    for (const l of leaves) {
      if (!l.dragging && l.t !== l.target) {
        const k = Math.min(1, (now - l.start) / l.dur)
        l.t = l.from + (l.target - l.from) * ease(k)
        if (k >= 1) l.t = l.target
      }
      l.shape(rightY(l.index), leftY(l.index))
      // Les feuilles tournées passent par-dessus celles déjà posées à gauche
      l.front.renderOrder = l.back.renderOrder = l.t > 0.5 ? l.index : leafCount - l.index
    }

    // Reliure : demi-cylindre entre le dos et la couverture (s'aplatit quand le livre est ouvert)
    const top = front.position.y + CT / 2
    const half = (top + CT) / 2
    spine.scale.set(0.022 * (1 - coverT) + 0.004, 1, half * (1 - coverT) + 0.01 * coverT)
    spine.position.set(0, ((top - CT) / 2) * (1 - coverT) - (CT / 2) * coverT, 0)

    // Ombre : suit l'ouverture
    const o = coverT
    shadow.scale.set(CW * (1 + o) + 0.5, CH + 0.45, 1)
    shadow.position.x = (CW / 2) * (1 - o)

    // Caméra : livre fermé, double page, ou une page à la fois en portrait
    const p = portrait()
    // En portrait, pendant qu'une page tourne, on recule pour voir la double page entière
    const turning = leaves.some((l) => l.dragging || (l.t > 0.001 && l.t < 0.999))
    const wide = !p || turning
    const tx = o < 0.5 ? CW / 2 : wide ? 0 : focus === 'left' ? -W / 2 : W / 2
    const tw = o < 0.5 ? CW * 1.18 : wide ? 2 * CW : CW
    const k = 1 - Math.exp(-dt * 4)
    cam.x += (tx - cam.x) * k
    cam.w += (tw - cam.w) * k
    const vfov = THREE.MathUtils.degToRad(camera.fov)
    const fitW = ((cam.w / 2) * 1.1) / (Math.tan(vfov / 2) * camera.aspect)
    // marge en hauteur : titre en haut, boutons en bas
    const fitH = (((CH * Math.cos(TILT)) / 2) * 1.34) / Math.tan(vfov / 2)
    const dist = Math.max(fitW, fitH)
    // Léger mouvement : respiration, et la souris sur ordi
    const sway = Math.sin(now * 0.5) * 0.008 + mouse.x * 0.03
    const tilt = TILT + mouse.y * 0.025
    camera.position.set(cam.x + sway * dist, Math.cos(tilt) * dist, Math.sin(tilt) * dist + 0.02)
    camera.lookAt(cam.x, 0.02, 0.07)

    renderer.render(scene, camera)
  }

  resize()
  refreshWindow()
  emit()
  raf = requestAnimationFrame(loop)
  const onVis = () => {
    cancelAnimationFrame(raf)
    if (!document.hidden) {
      last = performance.now() / 1000
      raf = requestAnimationFrame(loop)
    }
  }
  document.addEventListener('visibilitychange', onVis)

  return {
    next,
    prev,
    open,
    visible: () => {
      const left = spread === 0 ? 0 : pageOf(spread - 1, 1)
      const right = spread < leafCount ? pageOf(spread, 0) : null
      if (portrait()) {
        const one = focus === 'left' ? left : right
        return one === null ? [] : [one]
      }
      return [left, right].filter((v): v is number => v !== null)
    },
    dispose() {
      disposed = true
      cancelAnimationFrame(raf)
      ro.disconnect()
      document.removeEventListener('visibilitychange', onVis)
      window.removeEventListener('keydown', onKey)
      canvas.removeEventListener('pointerdown', onDown)
      canvas.removeEventListener('pointermove', onMove)
      canvas.removeEventListener('pointerup', onUp)
      canvas.removeEventListener('pointercancel', onUp)
      for (const v of cache.values()) if (v instanceof THREE.Texture) v.dispose()
      for (const d of disposables) d.dispose()
      void audio?.close()
      renderer.dispose()
    },
  }
}
