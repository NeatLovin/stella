// Le jardin de Giverny en 3D, peint à la manière de Monet : chaque élément (saules, pont japonais,
// nymphéas, massifs) est fait de milliers de touches de pinceau. On s'y promène le long de l'allée.
// Prototype : bassin, pont, saules, massifs, balade guidée.

import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { createBrushAtlas, type BrushId } from './brushes'

export type GivernyHandle = { stop: () => void; setAuto: (on: boolean) => void }

// ---------- Touches de pinceau (instances) ----------

const MODE_BILLBOARD = 0
const MODE_FLAT = 1

class Strokes {
  pos: number[] = []
  size: number[] = []
  rot: number[] = []
  color: number[] = []
  uv: number[] = []
  extra: number[] = [] // mode, balancement, graine
  private atlas: Record<BrushId, [number, number, number, number]>
  constructor(atlas: Record<BrushId, [number, number, number, number]>) {
    this.atlas = atlas
  }
  add(p: THREE.Vector3, w: number, h: number, angle: number, col: THREE.Color, brush: BrushId, mode = MODE_BILLBOARD, sway = 0) {
    this.pos.push(p.x, p.y, p.z)
    this.size.push(w, h)
    this.rot.push(angle)
    this.color.push(col.r, col.g, col.b)
    this.uv.push(...this.atlas[brush])
    this.extra.push(mode, sway, Math.random() * 6.28)
  }
  get count() {
    return this.rot.length
  }
  mesh(material: THREE.Material) {
    const plane = new THREE.PlaneGeometry(1, 1)
    const g = new THREE.InstancedBufferGeometry()
    g.index = plane.index
    g.setAttribute('position', plane.getAttribute('position'))
    g.setAttribute('uv', plane.getAttribute('uv'))
    g.instanceCount = this.count
    g.setAttribute('aPos', new THREE.InstancedBufferAttribute(new Float32Array(this.pos), 3))
    g.setAttribute('aSize', new THREE.InstancedBufferAttribute(new Float32Array(this.size), 2))
    g.setAttribute('aRot', new THREE.InstancedBufferAttribute(new Float32Array(this.rot), 1))
    g.setAttribute('aColor', new THREE.InstancedBufferAttribute(new Float32Array(this.color), 3))
    g.setAttribute('aUvRect', new THREE.InstancedBufferAttribute(new Float32Array(this.uv), 4))
    g.setAttribute('aExtra', new THREE.InstancedBufferAttribute(new Float32Array(this.extra), 3))
    const m = new THREE.Mesh(g, material)
    m.frustumCulled = false
    return { mesh: m, dispose: () => (g.dispose(), plane.dispose()) }
  }
}

function strokeMaterial(tex: THREE.Texture, fogColor: THREE.Color) {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { uTex: { value: tex }, uTime: { value: 0 }, uFog: { value: fogColor } },
    vertexShader: /* glsl */ `
      attribute vec3 aPos; attribute vec2 aSize; attribute float aRot; attribute vec3 aColor;
      attribute vec4 aUvRect; attribute vec3 aExtra;
      uniform float uTime;
      varying vec2 vUv; varying vec3 vColor; varying float vFog;
      void main() {
        vec3 p = aPos;
        // le vent : les touches légères balancent doucement
        float sw = aExtra.y;
        p.x += sin(uTime * 0.9 + aExtra.z + p.z * 0.3) * sw;
        p.z += cos(uTime * 0.7 + aExtra.z) * sw * 0.6;
        float c = cos(aRot), s = sin(aRot);
        vec2 corner = position.xy * aSize;
        corner = vec2(c * corner.x - s * corner.y, s * corner.x + c * corner.y);
        vec4 mv;
        if (aExtra.x < 0.5) {
          mv = modelViewMatrix * vec4(p, 1.0);
          mv.xy += corner;
        } else {
          mv = modelViewMatrix * vec4(p + vec3(corner.x, 0.0, corner.y), 1.0);
        }
        vUv = mix(aUvRect.xy, aUvRect.zw, uv);
        // petite variation de couleur par touche, comme une peinture mélangée sur la palette
        vColor = aColor * (0.88 + 0.24 * fract(sin(aExtra.z * 91.7) * 43758.5));
        vFog = smoothstep(14.0, 42.0, -mv.z);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uTex; uniform vec3 uFog;
      varying vec2 vUv; varying vec3 vColor; varying float vFog;
      void main() {
        float a = texture2D(uTex, vUv).a;
        if (a < 0.45) discard;
        vec3 col = mix(vColor, uFog, vFog * 0.75);
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  })
}

/** Sol et eau peints : une couche de bruit en touches allongées, verte pour l'herbe, bleu-violet pour l'eau */
function paintedSurface(kind: 'grass' | 'water') {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uKind: { value: kind === 'water' ? 1 : 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vXZ; varying float vDepth;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vXZ = w.xz;
        vec4 mv = viewMatrix * w;
        vDepth = -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform float uKind;
      varying vec2 vXZ; varying float vDepth;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) { vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y); }
      float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * noise(p); p *= 2.03; a *= 0.5; } return s; }
      float strokes(vec2 p, float sc, float seed) {
        vec2 q = p * vec2(sc * 0.45, sc * 1.6); vec2 id = floor(q); vec2 f = fract(q) - 0.5;
        float h = hash(id + seed); f.x += (h - 0.5) * 0.5;
        return smoothstep(0.5, 0.15, length(f * vec2(0.9, 2.6))) * step(0.35, h);
      }
      void main() {
        vec3 col;
        if (uKind > 0.5) {
          vec2 p = vXZ + vec2(uTime * 0.05, uTime * 0.02);
          float n = fbm(p * 0.35);
          col = mix(vec3(0.1, 0.14, 0.36), vec3(0.3, 0.26, 0.55), smoothstep(0.35, 0.7, n));
          col = mix(col, vec3(0.16, 0.42, 0.45), smoothstep(0.55, 0.8, fbm(p * 0.6 + 7.0)) * 0.7);
          col = mix(col, vec3(0.62, 0.72, 0.96), strokes(p + vec2(fbm(p) * 0.6, 0.0), 2.2, 1.0) * 0.3 * smoothstep(0.3, 0.75, n));
          col = mix(col, vec3(0.86, 0.62, 0.8), strokes(p * 1.3 + 3.0, 2.6, 5.0) * 0.18);
        } else {
          vec2 p = vXZ * 0.8;
          float n = fbm(p * 0.5);
          col = mix(vec3(0.16, 0.34, 0.16), vec3(0.35, 0.55, 0.22), smoothstep(0.3, 0.75, n));
          col = mix(col, vec3(0.55, 0.62, 0.3), strokes(p + fbm(p) * 0.5, 2.0, 2.0) * 0.35);
          col = mix(col, vec3(0.1, 0.22, 0.14), strokes(p * 1.4 + 9.0, 2.4, 4.0) * 0.3);
        }
        col = mix(col, vec3(0.78, 0.8, 0.88), smoothstep(14.0, 42.0, vDepth) * 0.6);
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  })
}

/** Ciel impressionniste : dégradé bleu pâle, crème et rose, avec des nuages en touches */
function skyMaterial() {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: { uTime: { value: 0 } },
    vertexShader: `varying vec3 vDir; void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; varying vec3 vDir;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) { vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y); }
      void main() {
        float h = clamp(vDir.y, 0.0, 1.0);
        vec3 col = mix(vec3(0.93, 0.86, 0.82), vec3(0.55, 0.68, 0.92), smoothstep(0.0, 0.6, h));
        vec2 p = vec2(atan(vDir.x, vDir.z) * 3.0 + uTime * 0.01, h * 8.0);
        float n = noise(p * vec2(2.0, 1.2)) * 0.6 + noise(p * 4.3) * 0.4;
        col = mix(col, vec3(0.98, 0.94, 0.9), smoothstep(0.55, 0.85, n) * 0.5 * (1.0 - h));
        col = mix(col, vec3(0.92, 0.72, 0.8), smoothstep(0.7, 0.9, noise(p * 1.7 + 4.0)) * 0.25);
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  })
}

/** Finition « toile » : grain de la toile, couleurs adoucies, vignettage */
const CanvasShader = {
  uniforms: { tDiffuse: { value: null }, uRes: { value: new THREE.Vector2(1, 1) } },
  vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform vec2 uRes; varying vec2 vUv;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec3 col = texture2D(tDiffuse, vUv).rgb;
      vec2 px = vUv * uRes;
      float weave = (sin(px.x * 1.6) * sin(px.y * 1.6)) * 0.025 + (hash(floor(px / 2.0)) - 0.5) * 0.05;
      col += weave;
      float l = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(vec3(l), col, 1.08);
      vec2 d = vUv - 0.5;
      col *= 1.0 - dot(d, d) * 0.55;
      gl_FragColor = vec4(col, 1.0);
    }`,
}

// ---------- Le jardin ----------

const POND = { x: 0, z: -11, rx: 9, rz: 4.2 }
const inPond = (x: number, z: number, margin = 0) =>
  ((x - POND.x) / (POND.rx + margin)) ** 2 + ((z - POND.z) / (POND.rz + margin)) ** 2 < 1

function buildGarden(S: Strokes) {
  let seed = 1840
  const r = () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  const col = (hex: string) => new THREE.Color(hex)
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

  // Nymphéas sur l'eau : feuilles rondes (touches vertes à plat) et fleurs roses et blanches
  for (let k = 0; k < 70; k++) {
    const a = r() * Math.PI * 2
    const d = Math.sqrt(r()) * 0.85
    const cx = POND.x + Math.cos(a) * POND.rx * d
    const cz = POND.z + Math.sin(a) * POND.rz * d
    const size = 0.35 + r() * 0.5
    for (let i = 0; i < 14; i++) {
      const aa = r() * Math.PI * 2
      const rr = Math.sqrt(r()) * size
      S.add(v(cx + Math.cos(aa) * rr, 0.03, cz + Math.sin(aa) * rr * 0.9), 0.32, 0.16, r() * 6.28, col(['#1f6b4f', '#2e8a5a', '#4aa36a', '#2a5e6e'][Math.floor(r() * 4)]), 'stroke', MODE_FLAT)
    }
    if (r() < 0.55) {
      const pink = r() < 0.6
      for (let i = 0; i < 6; i++)
        S.add(v(cx + (r() - 0.5) * 0.2, 0.08 + r() * 0.06, cz + (r() - 0.5) * 0.2), 0.14, 0.1, r() * 6.28, col(pink ? ['#f2a6c8', '#e77fb0', '#fbd3e6'][i % 3] : ['#fff6fb', '#f5e6f2', '#ffe9a8'][i % 3]), 'dab')
    }
  }

  // Reflets clairs à la surface (touches horizontales posées sur l'eau)
  for (let k = 0; k < 500; k++) {
    const a = r() * Math.PI * 2
    const d = Math.sqrt(r())
    S.add(v(POND.x + Math.cos(a) * POND.rx * d, 0.025, POND.z + Math.sin(a) * POND.rz * d), 0.5 + r() * 0.5, 0.07, 0, col(['#a9bdf2', '#cbb6e8', '#8fb5c8'][Math.floor(r() * 3)]), 'stroke', MODE_FLAT)
  }

  // Berges : herbes hautes et iris le long du bassin
  for (let k = 0; k < 1400; k++) {
    const a = r() * Math.PI * 2
    const m = 1 + 0.05 + r() * 0.12
    const x = POND.x + Math.cos(a) * POND.rx * m
    const z = POND.z + Math.sin(a) * POND.rz * m
    const h = 0.4 + r() * 0.8
    S.add(v(x, h / 2, z), h, 0.16, Math.PI / 2 + (r() - 0.5) * 0.5, col(['#2f6e3a', '#4c8a3c', '#6fa24a', '#2b5a4a'][Math.floor(r() * 4)]), 'stroke', MODE_BILLBOARD, 0.03)
    if (r() < 0.12) S.add(v(x, h + 0.05, z), 0.16, 0.16, r() * 6, col(['#7a5cc8', '#9b7ee0', '#f3d36b'][Math.floor(r() * 3)]), 'dab')
  }

  // Le pont japonais : une arche verte au-dessus du bassin, avec sa glycine
  const bridgeX = 1.5
  const z0 = POND.z + POND.rz + 0.6
  const z1 = POND.z - POND.rz - 0.6
  const deckY = (z: number) => 0.35 + 1.25 * Math.sin(((z - z0) / (z1 - z0)) * Math.PI)
  const green = ['#3f8a5a', '#2f7a52', '#57a06c', '#2a6a4c']
  for (let k = 0; k < 900; k++) {
    const t = r()
    const z = z0 + (z1 - z0) * t
    const side = r() < 0.5 ? -1 : 1
    const y = deckY(z)
    // tablier
    S.add(v(bridgeX + (r() - 0.5) * 1.6, y, z), 0.3, 0.12, (r() - 0.5) * 0.4, col(green[Math.floor(r() * 4)]), 'stroke')
    // rambardes (deux traverses) et poteaux
    S.add(v(bridgeX + side * 0.85, y + 0.55 + (r() < 0.5 ? 0 : 0.35), z), 0.3, 0.07, (r() - 0.5) * 0.3, col(green[Math.floor(r() * 4)]), 'stroke')
    if (k % 12 === 0) for (let j = 0; j < 6; j++) S.add(v(bridgeX + side * 0.85, y + j * 0.16, z), 0.08, 0.2, 0, col('#2f6a4a'), 'stroke')
    // glycine : grappes violettes qui retombent de l'arceau
    if (r() < 0.6) {
      const gy = y + 2.5
      const sx = (r() < 0.5 ? -1 : 1) * (0.45 + r() * 0.6)
      // les grappes pendent sur les côtés et au-dessus de la tête, jamais devant les yeux
      const drop = Math.abs(sx) > 0.75 ? r() * 1.2 : r() * 0.45
      S.add(v(bridgeX + sx, gy - drop, z + (r() - 0.5) * 0.4), 0.14, 0.26, (r() - 0.5) * 0.3, col(['#8e72d6', '#b29ae8', '#6e58b8', '#c9b6f0'][Math.floor(r() * 4)]), 'dab', MODE_BILLBOARD, 0.04)
    }
  }
  // arceau de la glycine
  for (let k = 0; k < 200; k++) {
    const t = r()
    const z = z0 + (z1 - z0) * t
    S.add(v(bridgeX + (r() - 0.5) * 2, deckY(z) + 2.55 + (r() - 0.5) * 0.15, z), 0.28, 0.1, (r() - 0.5) * 0.5, col('#3d6e3c'), 'stroke')
  }

  // Saules pleureurs : tronc sombre, rideaux de touches fines qui retombent jusqu'à l'eau
  const willows = [
    { x: -7.5, z: -7.5, h: 5.5 },
    { x: 8.2, z: -14.5, h: 6 },
    { x: -9.5, z: -15.5, h: 6.5 },
  ]
  for (const w of willows) {
    for (let k = 0; k < 120; k++) S.add(v(w.x + (r() - 0.5) * 0.35, (k / 120) * w.h * 0.75, w.z + (r() - 0.5) * 0.35), 0.16, 0.3, (r() - 0.5) * 0.3, col(['#3b2f2a', '#54443a', '#2a2a30'][k % 3]), 'stroke')
    for (let s = 0; s < 110; s++) {
      const a = r() * Math.PI * 2
      const rad = 0.6 + r() * 2.6
      const top = w.h * (0.75 + r() * 0.3)
      const len = top * (0.6 + r() * 0.35)
      const ox = w.x + Math.cos(a) * rad
      const oz = w.z + Math.sin(a) * rad
      const n = Math.round(len / 0.2)
      for (let i = 0; i < n; i++) {
        const tt = i / n
        const droop = Math.sin(tt * Math.PI * 0.5)
        S.add(
          v(ox + Math.cos(a) * droop * 0.6, top - tt * len, oz + Math.sin(a) * droop * 0.6),
          0.42,
          0.15,
          Math.PI / 2 + (r() - 0.5) * 0.3,
          col(['#5f9a5a', '#7cb06a', '#4d8a62', '#9cc27a', '#3f7a6a'][Math.floor(r() * 5)]),
          'stroke',
          MODE_BILLBOARD,
          0.05 + tt * 0.12,
        )
      }
    }
  }

  // L'allée de gravier, peinte en touches crème et lilas
  for (let k = 0; k < 1600; k++) {
    const z = -4 + r() * 20
    const pathX = Math.sin(z * 0.18) * 1.2
    S.add(v(pathX + (r() - 0.5) * 1.7, 0.02, z), 0.32, 0.12, (r() - 0.5) * 0.6, col(['#d9c8b0', '#cdb9c9', '#e6d8c0', '#bfae9e'][Math.floor(r() * 4)]), 'stroke', MODE_FLAT)
  }

  // Allée et massifs fleuris de chaque côté
  for (let k = 0; k < 5200; k++) {
    const z = -4 + r() * 20
    const side = r() < 0.5 ? -1 : 1
    const pathX = Math.sin(z * 0.18) * 1.2
    const x = pathX + side * (1.1 + r() * 4)
    if (inPond(x, z, 1.2)) continue
    const h = r() * (0.5 + 0.7 * Math.abs(x - pathX) / 5)
    const flower = r() < 0.55
    const palette = flower ? ['#e9668a', '#f2a0b8', '#f6d26a', '#ef8a4a', '#9a7ce0', '#fff3f6', '#d84a5a'] : ['#2f6a3a', '#4f8a3f', '#6fa04a', '#3a5f4a']
    S.add(v(x, h + 0.05, z), flower ? 0.13 : 0.22, flower ? 0.12 : 0.26, r() * 6, col(palette[Math.floor(r() * palette.length)]), flower ? 'dab' : 'stroke', MODE_BILLBOARD, 0.02)
  }

  // Arbres et haies du fond qui referment le jardin
  for (let k = 0; k < 7000; k++) {
    const a = r() * Math.PI * 2
    const rad = 19 + r() * 9
    const x = Math.cos(a) * rad
    const z = -6 + Math.sin(a) * rad
    const y = r() * (4 + 3 * Math.abs(Math.sin(a * 3)))
    S.add(v(x, y, z), 0.6, 0.48, r() * 6, col(['#355f3a', '#4e7a44', '#6b8f56', '#2c4a46', '#7a9a6a'][Math.floor(r() * 5)]), 'dab')
  }
}

// ---------- La balade ----------

const WALK = new THREE.CatmullRomCurve3([
  new THREE.Vector3(0, 1.6, 15),
  new THREE.Vector3(0.6, 1.6, 9),
  new THREE.Vector3(-0.8, 1.6, 3),
  new THREE.Vector3(0.4, 1.6, -2.5),
  new THREE.Vector3(1.5, 1.75, -5.6),
  new THREE.Vector3(1.5, 3.2, -11),
  new THREE.Vector3(1.5, 1.75, -16.4),
  new THREE.Vector3(-2, 1.6, -18.5),
  new THREE.Vector3(-8, 1.6, -18),
])

function hasWebGL() {
  try {
    const c = document.createElement('canvas')
    return !!(c.getContext('webgl2') || c.getContext('webgl'))
  } catch {
    return false
  }
}

export function startGiverny(canvas: HTMLCanvasElement, opts: { onProgress?: (s: number) => void } = {}): GivernyHandle | null {
  if (!hasWebGL()) return null
  let disposed = false
  let raf = 0
  const cleanups: (() => void)[] = []

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
  const small = Math.min(window.innerWidth, window.innerHeight) < 700
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, small ? 1.5 : 1.75))
  const scene = new THREE.Scene()
  const fog = new THREE.Color('#c9cbe0')
  const camera = new THREE.PerspectiveCamera(60, 1, 0.05, 200)

  const atlas = createBrushAtlas()
  const mat = strokeMaterial(atlas.texture, fog)
  const S = new Strokes(atlas.uv)
  buildGarden(S)
  const strokes = S.mesh(mat)
  scene.add(strokes.mesh)

  const sky = new THREE.Mesh(new THREE.SphereGeometry(90, 32, 16), skyMaterial())
  scene.add(sky)
  const grassMat = paintedSurface('grass')
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), grassMat)
  ground.rotation.x = -Math.PI / 2
  scene.add(ground)
  const waterMat = paintedSurface('water')
  const water = new THREE.Mesh(new THREE.CircleGeometry(1, 64), waterMat)
  water.rotation.x = -Math.PI / 2
  water.scale.set(POND.rx, POND.rz, 1)
  water.position.set(POND.x, 0.01, POND.z)
  scene.add(water)

  const composer = new EffectComposer(renderer)
  composer.addPass(new RenderPass(scene, camera))
  const canvasPass = new ShaderPass(CanvasShader)
  composer.addPass(canvasPass)
  composer.addPass(new OutputPass())

  cleanups.push(() => {
    strokes.dispose()
    mat.dispose()
    atlas.dispose()
    sky.geometry.dispose()
    ;(sky.material as THREE.Material).dispose()
    ground.geometry.dispose()
    grassMat.dispose()
    water.geometry.dispose()
    waterMat.dispose()
  })

  const fit = () => {
    const w = canvas.clientWidth || 1
    const h = canvas.clientHeight || 1
    camera.aspect = w / h
    camera.fov = camera.aspect < 0.75 ? 68 : 58
    camera.updateProjectionMatrix()
    renderer.setSize(w, h, false)
    composer.setSize(w, h)
    canvasPass.uniforms.uRes.value.set(w * renderer.getPixelRatio(), h * renderer.getPixelRatio())
  }
  fit()
  const ro = new ResizeObserver(fit)
  ro.observe(canvas)
  cleanups.push(() => ro.disconnect())

  // Glisser vers le haut / le bas : avancer / reculer ; sur les côtés : regarder autour de soi
  let s = 0
  let sTarget = 0
  let yaw = 0
  let pitch = -0.05
  let auto = true
  let drag: { x: number; y: number } | null = null
  const down = (e: PointerEvent) => {
    drag = { x: e.clientX, y: e.clientY }
    auto = false
    canvas.setPointerCapture(e.pointerId)
  }
  const move = (e: PointerEvent) => {
    if (!drag) return
    const dx = e.clientX - drag.x
    const dy = e.clientY - drag.y
    drag = { x: e.clientX, y: e.clientY }
    yaw += dx * 0.005
    pitch = Math.max(-0.5, Math.min(0.35, pitch - dy * 0.0015))
    sTarget = Math.max(0, Math.min(1, sTarget - dy * 0.0009))
  }
  const up = () => (drag = null)
  canvas.addEventListener('pointerdown', down)
  canvas.addEventListener('pointermove', move)
  window.addEventListener('pointerup', up)
  cleanups.push(() => {
    canvas.removeEventListener('pointerdown', down)
    canvas.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', up)
  })

  const pos = new THREE.Vector3()
  const ahead = new THREE.Vector3()
  const look = new THREE.Vector3()
  let prev = performance.now()
  const t0 = prev
  const loop = (now: number) => {
    if (disposed) return
    const dt = Math.min(0.05, (now - prev) / 1000)
    prev = now
    const t = (now - t0) / 1000
    if (auto) sTarget = Math.min(1, sTarget + dt * 0.012)
    s += (sTarget - s) * (1 - Math.exp(-dt * 3))
    // retour doux du regard vers l'allée quand on ne touche plus l'écran
    if (!drag) yaw *= 1 - Math.min(1, dt * 0.25)
    WALK.getPointAt(s, pos)
    WALK.getPointAt(Math.min(1, s + 0.02), ahead)
    const dir = ahead.sub(pos).setY(0).normalize()
    const base = Math.atan2(dir.x, dir.z)
    const bob = Math.sin(t * 3.2) * 0.015 * (Math.abs(sTarget - s) > 0.001 || auto ? 1 : 0)
    camera.position.set(pos.x, pos.y + bob, pos.z)
    look.set(pos.x + Math.sin(base + yaw) * Math.cos(pitch), pos.y + Math.sin(pitch), pos.z + Math.cos(base + yaw) * Math.cos(pitch))
    camera.lookAt(look)
    mat.uniforms.uTime.value = t
    grassMat.uniforms.uTime.value = t
    waterMat.uniforms.uTime.value = t
    ;(sky.material as THREE.ShaderMaterial).uniforms.uTime.value = t
    sky.position.copy(camera.position)
    composer.render()
    opts.onProgress?.(s)
    raf = requestAnimationFrame(loop)
  }
  raf = requestAnimationFrame(loop)

  return {
    setAuto: (on) => (auto = on),
    stop: () => {
      disposed = true
      cancelAnimationFrame(raf)
      cleanups.forEach((f) => f())
      renderer.dispose()
    },
  }
}
