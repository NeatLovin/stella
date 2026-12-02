// Lys en 3D fait de points lumineux (WebGL), bleu électrique, qui éclot puis respire doucement.
// Chaque point connaît deux poses : bouton fermé et fleur ouverte. Le shader passe de l'une à l'autre.

const TAU = Math.PI * 2
type V3 = [number, number, number]

const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x)
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}
const lerp3 = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]
const scale = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k]
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const unit = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1
  return [a[0] / l, a[1] / l, a[2] / l]
}

/** Générateur pseudo-aléatoire à graine fixe : la fleur est la même à chaque ouverture */
function rng(seed: number) {
  let s = seed >>> 0
  const next = () => {
    s ^= s << 13
    s ^= s >>> 17
    s ^= s << 5
    return (s >>> 0) / 4294967296
  }
  return { next, range: (a: number, b: number) => a + next() * (b - a) }
}

// Palette : bleu électrique, cœur blanc bleuté, anthères dorées comme des étoiles
const COL = {
  heart: [0.86, 0.95, 1.0] as V3,
  blue: [0.2, 0.45, 1.0] as V3,
  deep: [0.08, 0.17, 0.68] as V3,
  edge: [0.8, 0.88, 1.0] as V3,
  back: [0.14, 0.22, 0.58] as V3,
  speck: [0.05, 0.07, 0.38] as V3,
  star: [1.0, 1.0, 1.0] as V3,
  gold: [1.0, 0.78, 0.32] as V3,
  filament: [0.72, 0.84, 1.0] as V3,
  stem: [0.14, 0.4, 0.46] as V3,
  leaf: [0.16, 0.46, 0.54] as V3,
}
const LIGHT = unit([-0.3, 0.6, 0.75])

// Un sommet : pose fermée (3), pose ouverte (3), couleur (3), graine, scintillement, retard d'éclosion
const STRIDE = 12

class Cloud {
  data: number[] = []
  push(closed: V3, open: V3, col: V3, seed: number, sparkle: number, delay: number) {
    this.data.push(...closed, ...open, ...col, seed, sparkle, delay)
  }
  get count() {
    return this.data.length / STRIDE
  }
}

interface PetalShape {
  az: number // direction autour de l'axe
  len: number
  width: number
  open: { start: number; curl: number; tip: number } // angle depuis l'axe, puis recourbement vers l'arrière
  cup: number
  ruffle: number
  freq: number
  phase: number
  twist: number
}

/** Colonne vertébrale du pétale dans le plan (rayon, hauteur), intégrée pas à pas */
function spine(p: PetalShape, closed: boolean) {
  const N = 120
  const r = new Float32Array(N + 1)
  const z = new Float32Array(N + 1)
  const phi = new Float32Array(N + 1)
  let rr = 0.035
  let zz = 0
  for (let i = 0; i <= N; i++) {
    const u = i / N
    const a = closed ? 0.1 + 0.22 * u * u : p.open.start + p.open.curl * u + p.open.tip * u * u * u
    r[i] = rr
    z[i] = zz
    phi[i] = a
    const step = (p.len * (closed ? 0.62 : 1)) / N
    rr += Math.sin(a) * step
    zz += Math.cos(a) * step
  }
  return { r, z, phi, N }
}

/** Position d'un point du pétale (u le long, v en travers, -1..1) dans le repère de la fleur (axe = +z) */
function petalPoint(p: PetalShape, sp: ReturnType<typeof spine>, u: number, v: number, closed: boolean): V3 {
  const f = clamp(u) * sp.N
  const i = Math.min(sp.N - 1, Math.floor(f))
  const t = f - i
  const r = sp.r[i] + (sp.r[i + 1] - sp.r[i]) * t
  const z = sp.z[i] + (sp.z[i + 1] - sp.z[i]) * t
  const phi = sp.phi[i] + (sp.phi[i + 1] - sp.phi[i]) * t
  const w = p.width * Math.pow(Math.sin(Math.PI * Math.pow(clamp(u), 0.75)), 0.7) * (closed ? 0.62 : 1)
  // Creux du pétale, nervure centrale et bords ondulés
  const out =
    w *
    (-p.cup * v * v +
      0.12 * Math.exp(-(v * v) / 0.025) +
      (closed ? 0.3 : 1) * p.ruffle * Math.sin(u * p.freq + p.phase) * Math.abs(v) ** 3 * smooth(0.2, 0.7, u))
  const across = v * w
  const tw = p.twist * u
  const side = across * Math.cos(tw) - out * Math.sin(tw)
  const lift = across * Math.sin(tw) + out * Math.cos(tw)
  // Normale du pétale dans le plan (rayon, hauteur) : vers l'intérieur de la fleur
  const rad = r - Math.cos(phi) * lift
  const hz = z + Math.sin(phi) * lift
  const ca = Math.cos(p.az)
  const sa = Math.sin(p.az)
  return [ca * rad - sa * side, sa * rad + ca * side, hz]
}

function buildPetal(cloud: Cloud, R: ReturnType<typeof rng>, p: PetalShape, inner: boolean, count: number) {
  const spO = spine(p, false)
  const spC = spine(p, true)
  const specks: [number, number, number][] = []
  for (let k = 0; k < 45; k++) specks.push([0.12 + 0.55 * R.next() ** 1.3, R.range(-0.75, 0.75), R.range(0.006, 0.014)])

  for (let n = 0; n < count; n++) {
    const u = R.next() ** 0.85
    const v = R.range(-1, 1)
    const av = Math.abs(v)
    const O = petalPoint(p, spO, u, v, false)
    const C = petalPoint(p, spC, u, v, true)
    // Normale approchée (pose ouverte) pour l'éclairage
    const e = 0.005
    const du = add(petalPoint(p, spO, u + e, v, false), O, -1)
    const dv = add(petalPoint(p, spO, u, v + e, false), O, -1)
    let nrm = unit([du[1] * dv[2] - du[2] * dv[1], du[2] * dv[0] - du[0] * dv[2], du[0] * dv[1] - du[1] * dv[0]])
    const front = nrm[2] > 0
    if (!front) nrm = scale(nrm, -1)

    let c: V3
    if (front) {
      c = lerp3(COL.deep, COL.blue, smooth(0.05, 0.6, av))
      c = lerp3(c, COL.edge, Math.max(smooth(0.82, 1, av), smooth(0.88, 1, u) * 0.7))
      // Cœur lumineux qui file le long de la nervure
      const heart = (1 - smooth(0.1, 0.5, u)) * (1 - smooth(0.05, 0.28 + 0.25 * (1 - u), av))
      c = lerp3(c, COL.heart, heart)
      const w = p.width
      for (const [su, sv, sr] of specks) {
        const a = (u - su) * p.len
        const b = (v - sv) * w
        if (a * a * 0.45 + b * b < sr * sr) {
          c = lerp3(c, COL.speck, 0.55)
          break
        }
      }
    } else {
      c = lerp3(COL.back, COL.edge, smooth(0.85, 1, av) * 0.6)
    }
    const diff = Math.max(0, dot(nrm, LIGHT))
    const shade = (0.42 + 0.75 * diff) * (0.6 + 0.4 * smooth(0, 0.3, u)) * R.range(0.85, 1.12)
    c = scale(c, shade)
    const sparkle = R.next() < 0.025 ? 1 : 0
    if (sparkle) c = lerp3(c, COL.star, 0.6)
    // Les pétales intérieurs s'ouvrent un peu après les extérieurs, la base avant la pointe
    const delay = (inner ? 0.12 : 0) + 0.18 * u
    cloud.push(C, O, c, R.next(), sparkle, delay)
  }
}

/** Filaments de lumière sur les bords des pétales (paires de sommets pour des lignes) */
function buildFibers(lines: Cloud, R: ReturnType<typeof rng>, p: PetalShape, inner: boolean, count: number) {
  const spO = spine(p, false)
  const spC = spine(p, true)
  for (let n = 0; n < count; n++) {
    const u = 0.15 + 0.85 * R.next() ** 0.7
    const v = R.next() < 0.5 ? -1 : 1
    const O = petalPoint(p, spO, u, v, false)
    const C = petalPoint(p, spC, u, v, true)
    const O2 = petalPoint(p, spO, Math.min(1, u + 0.02), v * 1.25, false)
    const C2 = petalPoint(p, spC, Math.min(1, u + 0.02), v * 1.25, true)
    const len = p.len * R.range(0.03, 0.08)
    const dir = (a: V3, b: V3): V3 => unit(add([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [R.range(-0.3, 0.3), R.range(-0.3, 0.3), R.range(-0.3, 0.3)]))
    const seed = R.next()
    const delay = (inner ? 0.12 : 0) + 0.18 * u + 0.15
    lines.push(C, O, COL.edge, seed, 0, delay)
    lines.push(add(C, dir(C, C2), len * 0.5), add(O, dir(O, O2), len), COL.star, seed, 1, delay)
  }
}

function buildStamens(cloud: Cloud, R: ReturnType<typeof rng>, L: number) {
  const base = R.range(0, TAU)
  for (let i = 0; i < 7; i++) {
    const pistil = i === 6
    const a = pistil ? 0 : base + (i * TAU) / 6 + R.range(-0.2, 0.2)
    const len = L * (pistil ? 0.75 : R.range(0.55, 0.68))
    const spread = pistil ? 0.08 : R.range(0.3, 0.42)
    const ca = Math.cos(a)
    const sa = Math.sin(a)
    const at = (t: number, k: number): V3 => {
      const r = spread * len * t * t * k
      return [ca * r, sa * r, len * t * (1 - 0.15 * t) * k]
    }
    for (let n = 0; n < 420; n++) {
      const t = R.next()
      const j = 0.006 * L
      const jit: V3 = [R.range(-j, j), R.range(-j, j), R.range(-j, j)]
      const c = scale(pistil ? COL.heart : COL.filament, R.range(0.75, 1.1))
      cloud.push(add(at(t, 0.35), jit), add(at(t, 1), jit), c, R.next(), 0, 0.45)
    }
    // Anthère (ou stigmate) au bout
    const tip = at(1, 1)
    const tipC = at(1, 0.35)
    for (let n = 0; n < (pistil ? 140 : 320); n++) {
      const s = R.range(-1, 1)
      const th = R.range(0, TAU)
      const rr = 0.022 * L * Math.sqrt(1 - s * s)
      const along: V3 = pistil ? [0, 0, 1] : unit([-sa, ca, 0])
      const o1: V3 = pistil ? [1, 0, 0] : [ca, sa, 0]
      const o2: V3 = pistil ? [0, 1, 0] : [0, 0, 1]
      const hl = (pistil ? 0.02 : 0.07) * L
      const off = add(add(scale(along, s * hl), o1, Math.cos(th) * rr), o2, Math.sin(th) * rr)
      const c = pistil ? COL.heart : scale(COL.gold, R.range(0.75, 1.15))
      cloud.push(add(tipC, off, 0.5), add(tip, off), c, R.next(), R.next() < 0.15 ? 1 : 0, 0.5)
    }
  }
}

/** Tige courbée (Bézier quadratique) */
function buildStem(cloud: Cloud, R: ReturnType<typeof rng>, a: V3, ctrl: V3, b: V3, rad: number) {
  for (let n = 0; n < 2600; n++) {
    const t = R.next()
    const m = 1 - t
    const c: V3 = [0, 1, 2].map((q) => m * m * a[q] + 2 * m * t * ctrl[q] + t * t * b[q]) as V3
    const th = R.range(0, TAU)
    const nrm: V3 = [Math.cos(th), 0, Math.sin(th)]
    const p = add(c, nrm, rad)
    const col = scale(COL.stem, (0.35 + 0.8 * Math.max(0, dot(nrm, LIGHT))) * R.range(0.8, 1.15))
    cloud.push(p, p, col, R.next(), 0, 0)
  }
}

function buildLeaf(cloud: Cloud, R: ReturnType<typeof rng>, origin: V3, dir: V3, side: V3, len: number) {
  const d = unit(dir)
  const s = unit(side)
  const nrm: V3 = unit([d[1] * s[2] - d[2] * s[1], d[2] * s[0] - d[0] * s[2], d[0] * s[1] - d[1] * s[0]])
  for (let n = 0; n < 3200; n++) {
    const u = R.next() ** 0.9
    const v = R.range(-1, 1)
    const w = len * 0.12 * Math.sin(Math.PI * u ** 0.8)
    // Elle s'arque doucement vers l'avant
    const p = add(add(add(origin, d, u * len), s, v * w), nrm, -0.25 * len * u * u + 0.04 * len * v * v)
    let c = lerp3(scale(COL.leaf, 0.6), COL.leaf, 0.3 + 0.6 * R.next() * u)
    if (Math.abs(v) < 0.06) c = lerp3(c, COL.edge, 0.25)
    c = scale(c, (0.45 + 0.7 * Math.max(0, dot(nrm, LIGHT))) * R.range(0.85, 1.1))
    cloud.push(p, p, c, R.next(), 0, 0)
  }
}

/** Poussière d'étoiles qui flotte autour de la fleur */
function buildDust(cloud: Cloud, R: ReturnType<typeof rng>) {
  for (let n = 0; n < 420; n++) {
    const p: V3 = [R.range(-2.4, 2.4), R.range(-3.2, 2.4), R.range(-1.5, 1.2)]
    const c = scale(R.next() < 0.2 ? COL.gold : COL.edge, R.range(0.3, 0.8))
    cloud.push(p, p, c, R.next(), 2, 0)
  }
}

function buildScene() {
  const R = rng(20260730)
  const pts = new Cloud()
  const lines = new Cloud()
  const L = 1.3
  const base = R.range(0, TAU)
  for (let k = 0; k < 2; k++) {
    for (let i = 0; i < 3; i++) {
      const inner = k === 1
      const shape: PetalShape = {
        az: base + (i * TAU) / 3 + (inner ? TAU / 6 : 0) + R.range(-0.1, 0.1),
        len: L * R.range(0.92, 1.05),
        width: L * (inner ? R.range(0.19, 0.22) : R.range(0.145, 0.165)),
        open: { start: R.range(0.65, 0.85), curl: R.range(0.9, 1.2), tip: R.range(1.3, 2.1) },
        cup: R.range(0.25, 0.4),
        ruffle: R.range(0.14, 0.26),
        freq: R.range(15, 24),
        phase: R.range(0, TAU),
        twist: R.range(-0.8, 0.8),
      }
      buildPetal(pts, R, shape, inner, inner ? 10000 : 8000)
      buildFibers(lines, R, shape, inner, 520)
    }
  }
  buildStamens(pts, R, L)

  // La fleur regarde vers nous, un peu vers le haut : on l'oriente avant d'ajouter la tige
  const axis = unit([0.08, 0.6, 0.8])
  const X = unit([axis[2], 0, -axis[0]])
  const Y: V3 = [axis[1] * X[2] - axis[2] * X[1], axis[2] * X[0] - axis[0] * X[2], axis[0] * X[1] - axis[1] * X[0]]
  const orient = (c: Cloud) => {
    const d = c.data
    for (let i = 0; i < d.length; i += STRIDE) {
      for (const o of [0, 3]) {
        const x = d[i + o]
        const y = d[i + o + 1]
        const z = d[i + o + 2]
        d[i + o] = X[0] * x + Y[0] * y + axis[0] * z
        d[i + o + 1] = X[1] * x + Y[1] * y + axis[1] * z
        d[i + o + 2] = X[2] * x + Y[2] * y + axis[2] * z
      }
    }
  }
  orient(pts)
  orient(lines)

  buildStem(pts, R, scale(axis, -0.05), [0.12, -1.1, -0.35], [0.05, -2.6, -0.2], 0.03)
  buildLeaf(pts, R, [0.1, -1.55, -0.3], [-0.6, 0.75, 0.25], [0.2, 0.1, 1], 1.0)
  buildLeaf(pts, R, [0.08, -2.0, -0.25], [0.65, 0.65, 0.2], [0.1, -0.1, 1], 0.85)
  buildDust(pts, R)
  return { pts: new Float32Array(pts.data), lines: new Float32Array(lines.data) }
}

const VS = `
attribute vec3 aClosed, aOpen, aCol, aMeta;
uniform mat3 uRot;
uniform float uTime, uBloom, uFocal, uAspect, uSize, uAlpha, uSway, uLift, uFiber;
varying vec4 vCol;
vec3 drift(vec3 p, float t) {
  return vec3(
    sin(p.y * 1.7 + t * 0.5) + 0.5 * sin(p.z * 2.9 + p.x * 1.2 + t * 0.33),
    sin(p.x * 2.1 + t * 0.45 + 1.3) + 0.5 * sin(p.z * 2.4 - t * 0.37),
    sin(p.x * 2.6 + p.y * 1.3 + t * 0.41));
}
void main() {
  float seed = aMeta.x, sparkle = aMeta.y, delay = aMeta.z;
  float b = smoothstep(delay, delay + 0.6, uBloom);
  vec3 p = mix(aClosed, aOpen, b);
  p += 0.03 * drift(p, uTime);
  p += 0.004 * vec3(sin(uTime * 2.1 + seed * 80.0), cos(uTime * 2.7 + seed * 60.0), sin(uTime * 1.9 + seed * 40.0));
  p += uSway * sparkle * 0.06 * vec3(sin(uTime * 1.3 + seed * 30.0), cos(uTime * 1.1 + seed * 20.0), 0.0);
  vec3 q = uRot * p;
  q.y += uLift;
  float w = 6.0 - q.z;
  gl_Position = vec4(q.x * uFocal / uAspect, q.y * uFocal, -q.z * 0.1 * w, w);
  float dust = step(1.5, sparkle);
  float tw = 1.0 + min(sparkle, 1.0) * 0.6 * sin(uTime * 3.0 + seed * 50.0);
  gl_PointSize = uSize * (6.0 / w) * (dust > 0.5 ? 1.3 : 1.0 + sparkle * 0.3);
  // Les filaments de lumière n'apparaissent qu'avec l'ouverture
  vCol = vec4(aCol * tw, uAlpha * (dust > 0.5 ? 0.8 : 1.0) * mix(1.0, b * b, uFiber));
}`

const FS = `
precision mediump float;
uniform float uRound;
varying vec4 vCol;
void main() {
  // Points ronds (les lignes, elles, n'ont pas de gl_PointCoord utile)
  if (uRound > 0.5) {
    vec2 d = gl_PointCoord - 0.5;
    if (dot(d, d) > 0.25) discard;
  }
  gl_FragColor = vec4(vCol.rgb * vCol.a, vCol.a);
}`

export interface LilyHandle {
  restart(): void
  stop(): void
}

/** Lance le lys dans le canvas. onBloomed est appelé quand la fleur est ouverte. Renvoie null sans WebGL. */
export function startLily(canvas: HTMLCanvasElement, opts: { onBloomed: () => void; reduced: boolean }): LilyHandle | null {
  const gl = canvas.getContext('webgl', { antialias: true, alpha: true, premultipliedAlpha: true })
  if (!gl) return null

  const compile = (type: number, src: string) => {
    const s = gl.createShader(type)!
    gl.shaderSource(s, src)
    gl.compileShader(s)
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader')
    return s
  }
  let prog: WebGLProgram
  try {
    prog = gl.createProgram()!
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VS))
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FS))
    gl.linkProgram(prog)
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null
  } catch {
    return null
  }
  gl.useProgram(prog)

  const scene = buildScene()
  const attrs = ['aClosed', 'aOpen', 'aCol', 'aMeta'].map((n) => gl.getAttribLocation(prog, n))
  const U = Object.fromEntries(
    ['uRot', 'uTime', 'uBloom', 'uFocal', 'uAspect', 'uSize', 'uAlpha', 'uSway', 'uLift', 'uRound', 'uFiber'].map((n) => [n, gl.getUniformLocation(prog, n)]),
  ) as Record<string, WebGLUniformLocation | null>

  const upload = (arr: Float32Array) => {
    const b = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, b)
    gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW)
    return { b, n: arr.length / STRIDE }
  }
  const bufPts = upload(scene.pts)
  const bufLines = upload(scene.lines)
  const bind = (o: { b: WebGLBuffer | null }) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, o.b)
    attrs.forEach((loc, k) => {
      gl.enableVertexAttribArray(loc)
      gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, STRIDE * 4, k * 12)
    })
  }

  let dpr = 1
  const resize = () => {
    dpr = Math.min(window.devicePixelRatio || 1, 2)
    const w = Math.max(1, Math.round(canvas.clientWidth * dpr))
    const h = Math.max(1, Math.round(canvas.clientHeight * dpr))
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
    }
    gl.viewport(0, 0, canvas.width, canvas.height)
  }
  const ro = new ResizeObserver(resize)
  ro.observe(canvas)
  resize()

  // Le doigt (ou la souris) fait tourner la fleur, qui revient doucement en place au relâcher
  const drag = { on: false, x: 0, y: 0, yaw: 0, pitch: 0, tyaw: 0, tpitch: 0 }
  const down = (e: PointerEvent) => {
    drag.on = true
    drag.x = e.clientX
    drag.y = e.clientY
    canvas.setPointerCapture(e.pointerId)
  }
  const move = (e: PointerEvent) => {
    if (!drag.on) return
    drag.tyaw = clamp(drag.tyaw + (e.clientX - drag.x) * 0.008, -1.1, 1.1)
    drag.tpitch = clamp(drag.tpitch + (e.clientY - drag.y) * 0.006, -0.6, 0.6)
    drag.x = e.clientX
    drag.y = e.clientY
  }
  const up = () => {
    drag.on = false
  }
  canvas.addEventListener('pointerdown', down)
  canvas.addEventListener('pointermove', move)
  canvas.addEventListener('pointerup', up)
  canvas.addEventListener('pointercancel', up)

  const BLOOM_MS = 4800
  let raf = 0
  let start = 0
  let last = 0
  let time = 0
  let bloomed = false

  const draw = (bloom: number, alpha: number) => {
    const sway = Math.sin(time * 0.25) * 0.12
    const yaw = sway + drag.yaw
    const pitch = Math.sin(time * 0.18 + 1) * 0.05 + drag.pitch
    const cy = Math.cos(yaw)
    const sy = Math.sin(yaw)
    const cx = Math.cos(pitch)
    const sx = Math.sin(pitch)
    const rot = [cy, sx * sy, -cx * sy, 0, cx, sx, sy, -sx * cy, cx * cy]
    const aspect = canvas.width / canvas.height
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    gl.uniformMatrix3fv(U.uRot, false, rot)
    gl.uniform1f(U.uTime, time)
    gl.uniform1f(U.uBloom, bloom)
    gl.uniform1f(U.uAspect, aspect)
    // La fleur entière (tige comprise) tient dans le cadre, quel que soit le format
    gl.uniform1f(U.uFocal, Math.min(2.6, 4 * aspect))
    gl.uniform1f(U.uLift, 0.35)
    gl.uniform1f(U.uSize, Math.max(1.6, (Math.min(canvas.height, canvas.width * 1.3) / 900) * 2.4))
    gl.uniform1f(U.uSway, 1)

    gl.enable(gl.DEPTH_TEST)
    gl.depthFunc(gl.LEQUAL)
    gl.depthMask(true)
    gl.disable(gl.BLEND)
    gl.uniform1f(U.uAlpha, 1)
    if (alpha < 1) {
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
      gl.uniform1f(U.uAlpha, alpha)
    }
    gl.uniform1f(U.uRound, 1)
    bind(bufPts)
    gl.drawArrays(gl.POINTS, 0, bufPts.n)
    gl.uniform1f(U.uRound, 0)

    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE)
    gl.depthMask(false)
    gl.uniform1f(U.uAlpha, 0.35 * alpha)
    gl.uniform1f(U.uFiber, 1)
    bind(bufLines)
    gl.drawArrays(gl.LINES, 0, bufLines.n)
    gl.uniform1f(U.uFiber, 0)
  }

  const frame = (now: number) => {
    if (!start) {
      start = now
      last = now
    }
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    if (!document.hidden && !opts.reduced) time += dt
    const k = 1 - Math.pow(0.001, dt)
    if (!drag.on) {
      drag.tyaw *= 1 - k * 0.6
      drag.tpitch *= 1 - k * 0.6
    }
    drag.yaw += (drag.tyaw - drag.yaw) * k * 3
    drag.pitch += (drag.tpitch - drag.pitch) * k * 3
    // Animations réduites : la fleur est déjà ouverte, immobile (mais on peut toujours la tourner)
    const el = opts.reduced ? BLOOM_MS : now - start
    const bloom = smooth(0, 1, el / BLOOM_MS) * 1.1
    const alpha = opts.reduced ? 1 : smooth(0, 700, el)
    draw(bloom, alpha)
    if (!bloomed && el >= BLOOM_MS * 0.85) {
      bloomed = true
      opts.onBloomed()
    }
    raf = requestAnimationFrame(frame)
  }

  const begin = () => {
    cancelAnimationFrame(raf)
    start = 0
    bloomed = false
    if (opts.reduced) time = 4
    raf = requestAnimationFrame(frame)
  }
  begin()

  return {
    restart: begin,
    stop() {
      cancelAnimationFrame(raf)
      ro.disconnect()
      canvas.removeEventListener('pointerdown', down)
      canvas.removeEventListener('pointermove', move)
      canvas.removeEventListener('pointerup', up)
      canvas.removeEventListener('pointercancel', up)
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    },
  }
}
