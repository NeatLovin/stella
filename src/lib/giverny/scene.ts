// Le jardin de Giverny en 3D, peint à la manière de Monet : chaque élément (saules, pont japonais,
// nymphéas, massifs) est fait de milliers de touches de pinceau. On s'y promène le long de l'allée.
// Prototype : bassin, pont, saules, massifs, balade guidée.

import * as THREE from 'three'
import { buildProps } from './props'
import { createLife } from './life'
import { buildStructures } from './structures'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { buildInterior, FLOOR_Y } from './interior'
import { createBrushAtlas, type BrushId } from './brushes'

export type GardenSpot = 'note' | null

export type GivernyHandle = {
  stop: () => void
  setAuto: (on: boolean) => void
  /** joystick : x = pas de côté, y = avancer (+) / reculer (-), entre -1 et 1 */
  setStick: (x: number, y: number) => void
  /** met le jardin en pause (une fleur ou la porte de la maison est par-dessus) */
  setPaused: (on: boolean) => void
  /** capture la souris (à appeler pendant un clic ou un appui de touche) */
  lockPointer: () => void
  /** nos photos (liens signés, les plus importantes d'abord) : repeintes à la Monet dans les cadres de la maison */
  setPaintings: (urls: string[]) => void
  /** se replacer dans l'entrée, face à la porte ouverte sur le jardin */
  goToEntrance: () => void
}

/** Les fleurs de « Nos fleurs », cachées dans le jardin */
export type StationId = 'jetaime' | 'glaieul' | 'lys' | 'nymphea'
export type StationState = { id: StationId; bloomed: boolean }
const STATIONS: Record<StationId, { x: number; z: number; water?: boolean }> = {
  jetaime: { x: -1.95, z: 8.5 }, // au bord de la Grande Allée, sous les arceaux de roses
  glaieul: { x: 7.4, z: 12.5 }, // dans une allée de gravier du Clos normand
  lys: { x: -3.6, z: -4.6 }, // sur la berge, au bout de l'allée
  nymphea: { x: -0.3, z: -10.4, water: true }, // sur l'eau, à côté du pont japonais
}
const NEAR = 2.4

/** Ordinateur ou grand écran : plus de touches, plus fines, rendu plus net */
export const isLargeScreen = () => Math.min(window.innerWidth, window.innerHeight) >= 700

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
  /** plus il y a de touches, plus elles sont fines */
  private fine: number
  constructor(atlas: Record<BrushId, [number, number, number, number]>, density: number) {
    this.atlas = atlas
    this.fine = Math.pow(density, -0.3)
  }
  /** petits cercles dégagés autour des fleurs de Sarah (rien d'autre n'y pousse) */
  clearings: { x: number; z: number; r: number }[] = []
  add(p: THREE.Vector3, w: number, h: number, angle: number, col: THREE.Color, brush: BrushId, mode = MODE_BILLBOARD, sway = 0) {
    if (p.y < 1.7) for (const c of this.clearings) if ((p.x - c.x) ** 2 + (p.z - c.z) ** 2 < c.r * c.r) return
    this.pos.push(p.x, p.y, p.z)
    this.size.push(w * this.fine, h * this.fine)
    this.rot.push(angle)
    this.color.push(col.r, col.g, col.b)
    this.uv.push(...this.atlas[brush])
    this.extra.push(mode, sway, Math.random() * 6.28)
  }
  /** agrandit les touches [from, to) autour d'un point (pour les fleurs de Sarah) */
  scaleRange(from: number, to: number, cx: number, cy: number, cz: number, k: number) {
    for (let i = from; i < to; i++) {
      this.pos[i * 3] = cx + (this.pos[i * 3] - cx) * k
      this.pos[i * 3 + 1] = cy + (this.pos[i * 3 + 1] - cy) * k
      this.pos[i * 3 + 2] = cz + (this.pos[i * 3 + 2] - cz) * k
      this.size[i * 2] *= k
      this.size[i * 2 + 1] *= k
    }
  }
  get count() {
    return this.rot.length
  }
  /** Copie des seules touches qui passent le filtre (ex. : celles qui peuvent se refléter dans le bassin) */
  filtered(keep: (x: number, y: number, z: number) => boolean) {
    const out = new Strokes(this.atlas, 1)
    for (let i = 0; i < this.count; i++) {
      if (!keep(this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2])) continue
      out.pos.push(this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2])
      out.size.push(this.size[i * 2], this.size[i * 2 + 1])
      out.rot.push(this.rot[i])
      out.color.push(this.color[i * 3], this.color[i * 3 + 1], this.color[i * 3 + 2])
      out.uv.push(this.uv[i * 4], this.uv[i * 4 + 1], this.uv[i * 4 + 2], this.uv[i * 4 + 3])
      out.extra.push(this.extra[i * 3], this.extra[i * 3 + 1], this.extra[i * 3 + 2])
    }
    return out
  }
  /**
   * Découpe en zones de `cell` mètres, chacune avec sa sphère englobante : three.js ne dessine
   * que les zones dans le champ de vision (au lieu de toutes les touches, même celles derrière soi).
   */
  chunks(material: THREE.Material, cell = 12) {
    const buckets = new Map<string, number[]>()
    for (let i = 0; i < this.count; i++) {
      const k = `${Math.floor(this.pos[i * 3] / cell)},${Math.floor(this.pos[i * 3 + 2] / cell)}`
      let b = buckets.get(k)
      if (!b) buckets.set(k, (b = []))
      b.push(i)
    }
    const group = new THREE.Group()
    const disposers: (() => void)[] = []
    for (const idx of buckets.values()) {
      const part = new Strokes(this.atlas, 1)
      let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity, big = 0
      for (const i of idx) {
        const x = this.pos[i * 3], y = this.pos[i * 3 + 1], z = this.pos[i * 3 + 2]
        part.pos.push(x, y, z)
        part.size.push(this.size[i * 2], this.size[i * 2 + 1])
        part.rot.push(this.rot[i])
        part.color.push(this.color[i * 3], this.color[i * 3 + 1], this.color[i * 3 + 2])
        part.uv.push(this.uv[i * 4], this.uv[i * 4 + 1], this.uv[i * 4 + 2], this.uv[i * 4 + 3])
        part.extra.push(this.extra[i * 3], this.extra[i * 3 + 1], this.extra[i * 3 + 2])
        x0 = Math.min(x0, x); y0 = Math.min(y0, y); z0 = Math.min(z0, z)
        x1 = Math.max(x1, x); y1 = Math.max(y1, y); z1 = Math.max(z1, z)
        big = Math.max(big, this.size[i * 2], this.size[i * 2 + 1], this.extra[i * 3 + 1])
      }
      const { mesh, dispose } = part.mesh(material)
      const c = new THREE.Vector3((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
      const r = Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2 + big + 0.6 // + taille des touches et vent
      mesh.geometry.boundingSphere = new THREE.Sphere(c, r)
      mesh.frustumCulled = true
      group.add(mesh)
      disposers.push(dispose)
    }
    return { group, dispose: () => disposers.forEach((d) => d()), parts: buckets.size }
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

function strokeMaterial(tex: THREE.Texture, fogColor: THREE.Color, mirror = false) {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      uTex: { value: tex },
      uTime: { value: 0 },
      uFog: { value: fogColor },
      uMirror: { value: mirror ? 1 : 0 },
      uPond: { value: new THREE.Vector4(POND.x, POND.z, POND.rx, POND.rz) },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aPos; attribute vec2 aSize; attribute float aRot; attribute vec3 aColor;
      attribute vec4 aUvRect; attribute vec3 aExtra;
      uniform float uTime; uniform float uMirror;
      varying vec2 vUv; varying vec3 vColor; varying float vFog; varying vec3 vWorld; varying float vSeed;
      void main() {
        vec3 p = aPos;
        float sw = aExtra.y;
        // rafales de vent qui traversent le jardin en vagues
        float gust = 0.55 + 0.9 * max(0.0, sin(uTime * 0.55 - p.x * 0.12 - p.z * 0.08));
        p.x += sin(uTime * 0.9 + aExtra.z + p.z * 0.3) * sw * gust;
        p.z += cos(uTime * 0.7 + aExtra.z) * sw * 0.6 * gust;
        // Reflet dans le bassin : le jardin retourné sous l'eau
        if (uMirror > 0.5) p.y = -p.y;
        float c = cos(aRot), s = sin(aRot);
        vec2 corner = position.xy * aSize;
        corner = vec2(c * corner.x - s * corner.y, s * corner.x + c * corner.y);
        vec4 mv;
        vec3 world;
        float near = smoothstep(0.35, 1.8, -(modelViewMatrix * vec4(p, 1.0)).z);
        corner *= near;
        if (aExtra.x < 0.5) {
          mv = modelViewMatrix * vec4(p, 1.0);
          mv.xy += corner;
          world = p;
        } else {
          world = p + vec3(corner.x, 0.0, corner.y);
          mv = modelViewMatrix * vec4(world, 1.0);
        }
        vWorld = world;
        vUv = mix(aUvRect.xy, aUvRect.zw, uv);
        vSeed = fract(sin(aExtra.z * 91.7) * 43758.5);
        vColor = aColor * (0.86 + 0.28 * vSeed);
        vFog = smoothstep(18.0, 50.0, -mv.z);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uTex; uniform vec3 uFog; uniform float uMirror; uniform vec4 uPond;
      varying vec2 vUv; varying vec3 vColor; varying float vFog; varying vec3 vWorld; varying float vSeed;
      void main() {
        vec4 t = texture2D(uTex, vUv);
        if (t.a < 0.45) discard;
        if (uMirror > 0.5) {
          vec2 q = (vWorld.xz - uPond.xy) / uPond.zw;
          if (dot(q, q) > 1.0) discard;
        }
        // relief de la peinture (stries claires et sombres) et touches de couleur complémentaire, comme chez Monet
        vec3 col = vColor * mix(0.78, 1.18, t.r);
        float acc = fract(vSeed * 7.13);
        if (acc < 0.08) col = mix(col, vec3(0.95, 0.62, 0.35), 0.28);
        else if (acc < 0.16) col = mix(col, vec3(0.55, 0.45, 0.85), 0.3);
        if (uMirror > 0.5) col = mix(col * 0.72, vec3(0.32, 0.36, 0.62), 0.35);
        col = mix(col, uFog, vFog * 0.6);
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  })
}

/** Sol et eau peints : une couche de bruit en touches allongées, verte pour l'herbe, bleu-violet pour l'eau */
function paintedSurface(kind: 'grass' | 'water') {
  return new THREE.ShaderMaterial({
    transparent: kind === 'water',
    uniforms: { uTime: { value: 0 }, uKind: { value: kind === 'water' ? 1 : 0 }, uPond: { value: new THREE.Vector4(POND.x, POND.z, POND.rx, POND.rz) } },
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
      uniform float uTime; uniform float uKind; uniform vec4 uPond;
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
        if (uKind < 0.5) { vec2 q = (vXZ - uPond.xy) / uPond.zw; if (dot(q, q) < 1.0) discard; }
        if (uKind > 0.5) {
          vec2 p = vXZ + vec2(uTime * 0.05, uTime * 0.02);
          float n = fbm(p * 0.35);
          col = mix(vec3(0.07, 0.14, 0.2), vec3(0.24, 0.26, 0.46), smoothstep(0.35, 0.7, n));
          col = mix(col, vec3(0.14, 0.32, 0.22), smoothstep(0.5, 0.8, fbm(p * 0.6 + 7.0)) * 0.8);
          col = mix(col, vec3(0.62, 0.72, 0.96), strokes(p + vec2(fbm(p) * 0.6, 0.0), 2.2, 1.0) * 0.3 * smoothstep(0.3, 0.75, n));
          col = mix(col, vec3(0.86, 0.62, 0.8), strokes(p * 1.3 + 3.0, 2.6, 5.0) * 0.18);
        } else {
          vec2 p = vXZ * 0.8;
          float n = fbm(p * 0.5);
          col = mix(vec3(0.16, 0.34, 0.16), vec3(0.35, 0.55, 0.22), smoothstep(0.3, 0.75, n));
          col = mix(col, vec3(0.55, 0.62, 0.3), strokes(p + fbm(p) * 0.5, 2.0, 2.0) * 0.35);
          col = mix(col, vec3(0.1, 0.22, 0.14), strokes(p * 1.4 + 9.0, 2.4, 4.0) * 0.3);
          // l'allée : sol crème au soleil, ombres lilas, sous les touches de gravier
          float pd = abs(vXZ.x);
          float onPath = (1.0 - smoothstep(1.15, 1.45, pd)) * step(-4.6, vXZ.y) * step(vXZ.y, 25.2);
          // Clos normand : allées de gravier entre les plates-bandes
          float cx = pd - 5.4;
          float clos = step(-1.0, cx) * step(cx, 11.5) * step(-2.3, vXZ.y) * step(vXZ.y, 23.3);
          float bed = step(fract(cx / 2.5), 0.6) * step(0.0, cx);
          onPath = max(onPath, clos * (1.0 - bed));
          col = mix(col, col * vec3(0.7, 0.62, 0.55), clos * bed * 0.6); // terre des massifs
          // terrasse de gravier devant la maison
          onPath = max(onPath, step(24.5, vXZ.y) * (1.0 - smoothstep(16.0, 16.6, abs(vXZ.x))));
          vec3 sand = mix(vec3(0.9, 0.82, 0.7), vec3(0.68, 0.64, 0.82), smoothstep(0.45, 0.7, fbm(vXZ * 0.9 + 3.0)));
          sand = mix(sand, vec3(0.96, 0.9, 0.78), strokes(vXZ * 2.0, 2.4, 3.0) * 0.4);
          col = mix(col, sand, onPath);
        }
        col = mix(col, vec3(0.78, 0.8, 0.88), smoothstep(18.0, 50.0, vDepth) * 0.6);
        gl_FragColor = vec4(col, uKind > 0.5 ? 0.62 : 1.0);
        #include <colorspace_fragment>
      }`,
  })
}

/** Ciel impressionniste : dégradé bleu pâle, crème et rose, avec des nuages en touches */
function skyMaterial() {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: { uTime: { value: 0 }, uSun: { value: SUN_DIR } },
    vertexShader: `varying vec3 vDir; void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform vec3 uSun; varying vec3 vDir;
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
        // le soleil de fin d'après-midi : un disque blanc doré et un grand halo chaud
        float sd = max(dot(normalize(vDir), uSun), 0.0);
        col = mix(col, vec3(1.0, 0.97, 0.9), smoothstep(0.9985, 0.9993, sd));
        col += vec3(1.0, 0.82, 0.6) * (pow(sd, 40.0) * 0.28 + pow(sd, 8.0) * 0.05);
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  })
}

/**
 * Filtre « peinture à l'huile » (Kuwahara) : chaque pixel prend la couleur moyenne du quart de voisinage
 * le plus uniforme. Les détails se fondent en aplats de touches, comme sur une toile.
 */
/** Direction du soleil : bas au-dessus du bassin, vu depuis la maison */
const SUN_DIR = new THREE.Vector3(-0.32, 0.3, -0.9).normalize()

/**
 * Rayons de soleil (ordinateur) : chaque pixel accumule la lumière des pixels clairs entre lui et le soleil,
 * comme la lumière qui passe entre les feuilles des saules.
 */
const SunShader = {
  uniforms: { tDiffuse: { value: null }, uSun: { value: new THREE.Vector2(0.5, 0.5) }, uStrength: { value: 0 }, uAspect: { value: 1 } },
  vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform vec2 uSun; uniform float uStrength; uniform float uAspect; varying vec2 vUv;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec3 col = texture2D(tDiffuse, vUv).rgb;
      vec2 delta = (vUv - uSun) * (0.55 / 28.0);
      vec2 uv = vUv - delta * hash(vUv * 731.0); // petit décalage aléatoire : pas de bandes
      float decay = 1.0; float acc = 0.0;
      for (int i = 0; i < 28; i++) {
        uv -= delta;
        vec3 c = texture2D(tDiffuse, clamp(uv, 0.0, 1.0)).rgb;
        // seule la lumière proche du soleil compte : les rayons partent de lui
        vec2 d = (uv - uSun) * vec2(uAspect, 1.0);
        acc += smoothstep(0.7, 0.95, max(c.r, max(c.g, c.b))) * exp(-dot(d, d) * 9.0) * decay;
        decay *= 0.93;
      }
      float l = dot(col, vec3(0.299, 0.587, 0.114));
      // les rayons se voient sur ce qui est dans l'ombre (feuillages), pas sur le ciel déjà clair
      col += vec3(1.0, 0.86, 0.62) * acc * (uStrength / 14.0) * (1.0 - smoothstep(0.55, 0.95, l));
      gl_FragColor = vec4(col, 1.0);
    }`,
}

const KuwaharaShader = {
  uniforms: { tDiffuse: { value: null }, uTexel: { value: new THREE.Vector2(1, 1) } },
  vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform vec2 uTexel; varying vec2 vUv;
    void sector(vec2 o, inout vec3 bestMean, inout float bestVar) {
      vec3 m = vec3(0.0); vec3 m2 = vec3(0.0);
      for (int j = 0; j <= 3; j++) for (int i = 0; i <= 3; i++) {
        vec3 c = texture2D(tDiffuse, vUv + (o * vec2(float(i), float(j))) * uTexel).rgb;
        m += c; m2 += c * c;
      }
      m /= 16.0; m2 = m2 / 16.0 - m * m;
      float v = m2.r + m2.g + m2.b;
      if (v < bestVar) { bestVar = v; bestMean = m; }
    }
    void main() {
      vec3 best = vec3(0.0); float bv = 1e9;
      sector(vec2(-1.0, -1.0), best, bv);
      sector(vec2(1.0, -1.0), best, bv);
      sector(vec2(-1.0, 1.0), best, bv);
      sector(vec2(1.0, 1.0), best, bv);
      gl_FragColor = vec4(best, 1.0);
    }`,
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
      col = mix(vec3(l), col, 1.18);
      vec2 d = vUv - 0.5;
      col *= 1.0 - dot(d, d) * 0.55;
      gl_FragColor = vec4(col, 1.0);
    }`,
}

// ---------- Le jardin ----------

const POND = { x: 0, z: -11, rx: 9, rz: 4.2 }
const inPond = (x: number, z: number, margin = 0) =>
  ((x - POND.x) / (POND.rx + margin)) ** 2 + ((z - POND.z) / (POND.rz + margin)) ** 2 < 1
const BRIDGE_X = 1.5
const BRIDGE_Z0 = POND.z + POND.rz + 0.6
const BRIDGE_Z1 = POND.z - POND.rz - 0.6
const deckY = (z: number) => 0.35 + 1.25 * Math.sin(((z - BRIDGE_Z0) / (BRIDGE_Z1 - BRIDGE_Z0)) * Math.PI)
const onBridge = (x: number, z: number) => Math.abs(x - BRIDGE_X) < 0.72 && z <= BRIDGE_Z0 + 0.3 && z >= BRIDGE_Z1 - 0.3
/** La maison de Monet : façade rose face à l'allée, au bout du Clos normand */
const HOUSE = { z: 26.5, w: 32, d: 8, h: 7.2, ridge: 10.8 }
const HOUSE_WINDOWS: [number, number, number, number][] = [] // x, y bas, largeur, hauteur
for (const x of [-14, -11, -8, -5, -2.4, 2.4, 5, 8, 11, 14]) {
  HOUSE_WINDOWS.push([x, 1.05, 1.1, 1.9])
  HOUSE_WINDOWS.push([x, 4.25, 1.05, 1.65])
}
HOUSE_WINDOWS.push([0, 4.25, 1.05, 1.65]) // fenêtre au-dessus de la porte
const SKYLIGHTS = [-13.5, -10, -6.5, -3.2, 3.2, 6.5, 10, 13.5] // petites fenêtres de toit
const CHIMNEYS = [-6, 5, 13.5] // les trois cheminées de brique
const SIDE_STAIRS = [-11, 11] // petits escaliers verts devant les portes-fenêtres
const POTS: [number, number][] = [[-2.05, 24.75], [2.05, 24.75], [-5.6, 25.75], [5.6, 25.75], [-13.4, 25.75], [13.4, 25.75]] // vases bleu et blanc
const BENCHES: [number, number, number][] = [[-7.6, 25.55, 0], [7.6, 25.55, 0], [-6.4, 24.15, Math.PI], [6.4, 24.15, Math.PI]] // x, z, rotation
/** Un banc pour regarder les nymphéas (chapeau de paille posé dessus) ; un arrosoir oublié au bord de l'allée ; la barque */
const POND_BENCH = { x: -6.2, z: -5.4 }
const CAN = { x: 1.05, z: 4.2, rot: -0.5 }
const BOAT = { x: 7.0, z: -11.5, rot: Math.PI - 0.15 } // amarrée sous les bambous
const PROP_CLEARINGS = [
  { x: POND_BENCH.x - 0.55, z: POND_BENCH.z, r: 0.75 },
  { x: POND_BENCH.x + 0.55, z: POND_BENCH.z, r: 0.75 },
  { x: CAN.x, z: CAN.z, r: 0.42 },
]
const PERGOLA_Z = HOUSE.z - 1.6
const ALLEE_LEN = 29 // de z = -4 jusqu'au perron
/** Bord du jardin : un « super-ovale » (rectangle aux coins arrondis). k = 1 sur le bord. */
const EDGE = { rx: 21, rz: 27, cz: 1 }
const edgePoint = (a: number, k: number): [number, number] => {
  const c = Math.cos(a)
  const s = Math.sin(a)
  return [EDGE.rx * k * Math.sign(c) * Math.sqrt(Math.abs(c)), EDGE.cz + EDGE.rz * k * Math.sign(s) * Math.sqrt(Math.abs(s))]
}
/** Points du bord répartis à intervalles réguliers (par longueur), pour ne laisser aucun trou dans les haies */
const EDGE_A: number[] = (() => {
  const steps = 4000
  const pts: [number, number][] = []
  for (let i = 0; i <= steps; i++) pts.push(edgePoint((i / steps) * Math.PI * 2, 1))
  const cum = [0]
  for (let i = 1; i <= steps; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]))
  const total = cum[steps]
  const out: number[] = []
  const M = 1200
  let j = 0
  for (let m = 0; m < M; m++) {
    const target = (m / M) * total
    while (cum[j + 1] < target) j++
    out.push(((j + (target - cum[j]) / (cum[j + 1] - cum[j] || 1)) / steps) * Math.PI * 2)
  }
  return out
})()
/** u entre 0 et 1 : position le long du bord, à distance k (1 = sur le bord) */
const edgeAtU = (u: number, k: number) => edgePoint(EDGE_A[Math.floor((((u % 1) + 1) % 1) * EDGE_A.length)], k)
const behindHouse = (x: number, z: number) => Math.abs(x) < HOUSE.w / 2 + 0.4 && z > HOUSE.z - 0.3
const insideEdge = (x: number, z: number, k = 1) => (x / (EDGE.rx * k)) ** 4 + ((z - EDGE.cz) / (EDGE.rz * k)) ** 4 < 1
const WILLOWS = [
  { x: -7.5, z: -7.5, h: 5.5 },
  { x: 8.2, z: -14.5, h: 6 },
  { x: -9.5, z: -15.5, h: 6.5 },
]

function buildGarden(S: Strokes, density: number, stations: StationState[]) {
  const N = (n: number) => Math.round(n * density)
  S.clearings = stations.filter((st) => !STATIONS[st.id].water).map((st) => ({ x: STATIONS[st.id].x, z: STATIONS[st.id].z, r: 0.8 }))
  S.clearings.push(...PROP_CLEARINGS)
  let seed = 1840
  const r = () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  const col = (hex: string) => new THREE.Color(hex)
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

  // Nymphéas sur l'eau : feuilles rondes (touches vertes à plat) et fleurs roses et blanches
  for (let k = 0; k < N(70); k++) {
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
  for (let k = 0; k < N(1800); k++) {
    const a = r() * Math.PI * 2
    const d = Math.sqrt(r())
    S.add(
      v(POND.x + Math.cos(a) * POND.rx * d, 0.025, POND.z + Math.sin(a) * POND.rz * d),
      0.4 + r() * 0.5,
      0.08,
      (r() - 0.5) * 0.15,
      col(['#a9bdf2', '#cbb6e8', '#8fb5c8', '#6b5fb0', '#3f7f86', '#e9c7dc'][Math.floor(r() * 6)]),
      'stroke',
      MODE_FLAT,
    )
  }

  // Berges : herbes hautes et iris le long du bassin
  for (let k = 0; k < N(1400); k++) {
    const a = r() * Math.PI * 2
    const m = 1 + 0.05 + r() * 0.12
    const x = POND.x + Math.cos(a) * POND.rx * m
    const z = POND.z + Math.sin(a) * POND.rz * m
    const h = 0.4 + r() * 0.8
    S.add(v(x, h / 2, z), h, 0.16, Math.PI / 2 + (r() - 0.5) * 0.5, col(['#2f6e3a', '#4c8a3c', '#6fa24a', '#2b5a4a'][Math.floor(r() * 4)]), 'stroke', MODE_BILLBOARD, 0.03)
    if (r() < 0.12) S.add(v(x, h + 0.05, z), 0.16, 0.16, r() * 6, col(['#7a5cc8', '#9b7ee0', '#f3d36b'][Math.floor(r() * 3)]), 'dab')
  }

  // Le pont japonais : une arche verte au-dessus du bassin, avec sa glycine
  const bridgeX = BRIDGE_X
  const z0 = BRIDGE_Z0
  const z1 = BRIDGE_Z1
  const green = ['#3f8a5a', '#2f7a52', '#57a06c', '#2a6a4c']
  for (let k = 0; k < N(900); k++) {
    const t = r()
    const z = z0 + (z1 - z0) * t
    const side = r() < 0.5 ? -1 : 1
    const y = deckY(z)
    // quelques touches vertes sur les rambardes (le pont lui-même est un volume, voir structures.ts)
    if (k % 3 === 0) S.add(v(bridgeX + side * 0.86, y + 1.02, z), 0.26, 0.06, (r() - 0.5) * 0.2, col(green[Math.floor(r() * 4)]), 'stroke')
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
  for (let k = 0; k < N(900); k++) {
    const t = r()
    const z = z0 + (z1 - z0) * t
    const fl = r() < 0.45
    S.add(
      v(bridgeX + (r() - 0.5) * 2.2, deckY(z) + 2.55 + (r() - 0.5) * 0.3, z),
      fl ? 0.13 : 0.15,
      fl ? 0.16 : 0.1,
      r() * 6,
      col(fl ? ['#8e72d6', '#b29ae8', '#c9b6f0'][Math.floor(r() * 3)] : ['#3d6e3c', '#5a8a4a', '#7aa05a'][Math.floor(r() * 3)]),
      fl ? 'dab' : 'comma',
      MODE_BILLBOARD,
      0.02,
    )
  }

  // Saules pleureurs : tronc sombre, rideaux de touches fines qui retombent jusqu'à l'eau
  const willows = WILLOWS
  for (const w of willows) {
    for (let s = 0; s < N(160); s++) {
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

  // L'allée de gravier : touches crème au soleil, lilas et bleues dans l'ombre (comme chez Monet)
  for (let k = 0; k < N(6400); k++) {
    const z = -4 + r() * ALLEE_LEN
    const pathX = 0
    const off = (r() - 0.5) * 2.5
    const shade = Math.sin(z * 0.9 + off * 1.3) + 0.6 * Math.sin(z * 2.3 - off * 2.9 + 1.7) > 0.7
    const pal = shade ? ['#b7a8d6', '#a6a2d8', '#c9b3d0', '#9fb0d8'] : ['#efe0c4', '#f3d9b8', '#e6d3c9', '#f6ead0', '#ddc9a8']
    S.add(v(pathX + off, 0.02 + r() * 0.01, z), 0.18 + r() * 0.12, 0.07, (r() - 0.5) * 0.5, col(pal[Math.floor(r() * pal.length)]), 'stroke', MODE_FLAT)
  }
  // Capucines qui débordent sur l'allée (la Grande Allée de Giverny)
  for (let k = 0; k < N(3600); k++) {
    const z = -4 + r() * ALLEE_LEN
    const side = r() < 0.5 ? -1 : 1
    const pathX = 0
    const x = pathX + side * (0.95 + r() * 0.6)
    const flower = r() < 0.45
    S.add(
      v(x, 0.04 + r() * 0.14, z),
      flower ? 0.1 : 0.14,
      flower ? 0.09 : 0.12,
      r() * 6,
      col(flower ? ['#f07a2a', '#e8452a', '#f6b13a', '#d93a2a'][Math.floor(r() * 4)] : ['#5f9a3a', '#7ab04a', '#4a8a4a'][Math.floor(r() * 3)]),
      flower ? 'dab' : 'comma',
      MODE_BILLBOARD,
      0.01,
    )
  }
  // Arceaux de fer vert au-dessus de l'allée : un tunnel de feuillage et de roses grimpantes
  for (let i = 0; i < 12; i++) {
    const z = -2.2 + i * 2.3
    // l'arceau de fer lui-même
    for (let k = 0; k < 60; k++) {
      const t = (k / 60) * Math.PI
      S.add(v(Math.cos(t) * 1.6, Math.sin(t) * 2.9, z), 0.12, 0.06, t + Math.PI / 2, col('#2f6a4a'), 'stroke')
    }
    for (let k = 0; k < N(620); k++) {
      const t = r() * Math.PI
      const x = Math.cos(t) * 1.6 + (r() - 0.5) * 0.4
      const y = Math.sin(t) * 2.9 + (r() - 0.5) * 0.4
      const rose = r() < 0.22
      S.add(
        v(x, Math.max(0.1, y), z + (r() - 0.5) * 0.9),
        rose ? 0.12 : 0.17,
        rose ? 0.11 : 0.13,
        r() * 6,
        col(rose ? ['#f28aa8', '#e8567a', '#fbd0dc', '#d23a5a'][Math.floor(r() * 4)] : ['#3f6a3a', '#5a8a44', '#2f5040', '#6f9a4a', '#4a7a3a'][Math.floor(r() * 5)]),
        rose ? 'dab' : 'comma',
        MODE_BILLBOARD,
        0.015,
      )
    }
  }

  // Allée et massifs fleuris de chaque côté
  for (let k = 0; k < N(19000); k++) {
    const z = -4 + r() * ALLEE_LEN
    const side = r() < 0.5 ? -1 : 1
    const pathX = 0
    const x = pathX + side * (1.45 + r() * 2.9)
    if (inPond(x, z, 1.2)) continue
    const h = r() * (0.5 + 0.7 * Math.abs(x - pathX) / 4.3)
    const flower = r() < 0.55
    const palette = flower ? ['#e9668a', '#f2a0b8', '#f6d26a', '#ef8a4a', '#9a7ce0', '#fff3f6', '#d84a5a'] : ['#2f6a3a', '#4f8a3f', '#6fa04a', '#3a5f4a']
    S.add(v(x, h + 0.05, z), flower ? 0.13 : 0.2, flower ? 0.12 : 0.22, r() * 6, col(palette[Math.floor(r() * palette.length)]), flower ? 'dab' : 'stroke', MODE_BILLBOARD, 0.02)
  }

  // ---------- Le pourtour du jardin, d'après la visite : rien ne doit laisser voir le vide ----------
  // Grands arbres serrés tout autour (tilleuls, marronniers, hêtres pourpres…), bien répartis le long du bord
  const TREE_GREENS = [
    ['#355f3a', '#4e7a44', '#2c4a46', '#5d7f4a', '#3f6a52'],
    ['#4e7a44', '#6b8f56', '#7a9a6a', '#8aa86a', '#5a8a4a'],
    ['#2c4a46', '#355f3a', '#4a5f8a', '#3a5a5a', '#28403a'],
    ['#6a3a4a', '#7a4a5a', '#5a3040', '#8a5a6a', '#4a3a3a'], // hêtre pourpre
  ]
  const nTrees = 130
  for (let t = 0; t < nTrees; t++) {
    for (const row of [0, 1]) {
      const u = (t + row * 0.5 + (r() - 0.5) * 0.3) / nTrees
      const [tx, tz] = edgeAtU(u, 1.16 + row * 0.16 + r() * 0.06)
      if (behindHouse(tx, tz)) continue
      const h = 5 + r() * 5
      const rad = 2.4 + r() * 1.6
      const pal = TREE_GREENS[r() < 0.06 ? 3 : Math.floor(r() * 3)]
      for (let k = 0; k < N(190); k++) {
        const uu = r() * Math.PI * 2
        const w = Math.acos(2 * r() - 1)
        const rr = Math.cbrt(r())
        const y = h + Math.cos(w) * rr * rad * 0.85
        S.add(v(tx + Math.sin(w) * Math.cos(uu) * rr * rad, Math.max(0.3, y), tz + Math.sin(w) * Math.sin(uu) * rr * rad), 0.5, 0.4, r() * 6, col(pal[Math.floor(r() * pal.length)]), 'dab', MODE_BILLBOARD, 0.02)
      }
    }
  }
  // sous-bois : buissons bas qui remplissent le pied des arbres
  for (let k = 0; k < N(12000); k++) {
    const [x, z] = edgeAtU(r(), 1.05 + r() * 0.35)
    if (behindHouse(x, z)) continue
    S.add(v(x, r() * 3.2, z), 0.45, 0.36, r() * 6, col(['#2f5a3a', '#3f6a40', '#4e7a44', '#2a4a42', '#5d7f4a'][Math.floor(r() * 5)]), 'dab', MODE_BILLBOARD, 0.015)
  }
  // Côté Clos normand : muret de pierre surmonté de la grille verte (comme le long de la route)
  for (let k = 0; k < N(5200); k++) {
    const [x, z] = edgeAtU(r(), 1.0 + r() * 0.012)
    if (z < -3 || behindHouse(x, z)) continue
    S.add(v(x, r() * 0.9, z), 0.3, 0.12, (r() - 0.5) * 0.3, col(['#c8bfae', '#b8b0a0', '#d6cdbb', '#a89e8e'][Math.floor(r() * 4)]), 'stroke')
  }
  for (let m = 0; m < 1400; m++) {
    const [x, z] = edgeAtU(m / 1400, 1.0)
    if (z < -3 || behindHouse(x, z)) continue
    S.add(v(x, 1.5, z), 0.035, 1.2, 0, col('#2f7a4a'), 'stroke')
    if (m % 3 === 0) S.add(v(x, 2.08, z), 0.3, 0.05, 0, col('#2f7a4a'), 'stroke')
  }
  // Côté jardin d'eau : sous-bois de grandes feuilles (pétasites) et arbustes pourpres
  for (let k = 0; k < N(5000); k++) {
    const [x, z] = edgeAtU(r(), 0.97 + r() * 0.12)
    if (z > -3) continue
    const purple = r() < 0.15
    S.add(v(x, r() * (purple ? 2.4 : 1.2), z), purple ? 0.28 : 0.42, purple ? 0.24 : 0.3, r() * 6, col(purple ? ['#6a3a4a', '#8a4a5a', '#5a3040'][Math.floor(r() * 3)] : ['#4f8a3a', '#6aa04a', '#3f7a3a', '#5a9a5a'][Math.floor(r() * 4)]), 'dab', MODE_BILLBOARD, 0.015)
  }

  // Herbe : tout le sol est couvert de petites touches vertes, jaunes et bleutées
  for (let k = 0; k < N(24000); k++) {
    const [x, z] = edgePoint(r() * Math.PI * 2, Math.sqrt(r()) * 1.05)
    if (inPond(x, z, 0.25)) continue
    if (z > -4.5 && z < 25.3 && Math.abs(x) < 1.25) continue
    {
      const cx = Math.abs(x) - 5.4
      if (cx > -1 && cx < 11.5 && z > -2.3 && z < 23.3 && (cx < 0 || (cx / 2.5) % 1 > 0.6)) continue
    }
    if (z > 24.5 && Math.abs(x) < 16.6) continue
    const h = 0.05 + r() * 0.22
    S.add(
      v(x, h, z),
      0.28,
      0.11,
      Math.PI / 2 + (r() - 0.5) * 1.2,
      col(['#3e7a3a', '#5b9440', '#7aa84a', '#2f6a4a', '#9ab85a', '#4f8a6a', '#6a8a3a'][Math.floor(r() * 7)]),
      'stroke',
      MODE_BILLBOARD,
      0.01,
    )
  }

  // Buissons et rhododendrons autour du bassin et dans le pré
  for (let b = 0; b < 16; b++) {
    const a = r() * Math.PI * 2
    const far = true
    const bx = far ? POND.x + Math.cos(a) * (POND.rx + 2 + r() * 3) : (r() - 0.5) * 26
    const bz = far ? POND.z + Math.sin(a) * (POND.rz + 2 + r() * 3) : -2 + r() * 11
    const pathX = 0
    // jamais collés à l'allée ni au point de départ : sinon des touches énormes flottent devant les yeux
    if (Math.abs(bx - pathX) < (far ? 2.2 : 3.6) && bz > -5) continue
    if (inPond(bx, bz, 0.8)) continue
    const rad = 0.6 + r() * 0.9
    const bloom = r() < 0.5 ? ['#e86a9a', '#f3a6c6', '#c94a7a'] : ['#f0d070', '#f6e6a0', '#e9a04a']
    for (let k = 0; k < N(260); k++) {
      const u = r() * Math.PI * 2
      const w = Math.acos(2 * r() - 1)
      const rr = rad * Math.cbrt(r())
      const p = v(bx + Math.sin(w) * Math.cos(u) * rr, rad * 0.8 + Math.cos(w) * rr * 0.8, bz + Math.sin(w) * Math.sin(u) * rr)
      if (p.y < 0.05) continue
      const flower = r() < 0.3
      S.add(p, flower ? 0.16 : 0.26, flower ? 0.14 : 0.2, r() * 6, col(flower ? bloom[Math.floor(r() * 3)] : ['#2f5f3a', '#3f7a44', '#5a8a4a', '#2a4a5a'][Math.floor(r() * 4)]), flower ? 'dab' : 'stroke', MODE_BILLBOARD, 0.015)
    }
  }

  // ---------- Le Clos normand : massifs en bandes de couleur, comme une palette ----------
  const THEMES = [
    ['#f2a0b8', '#e9668a', '#fbd3e2', '#d84a7a'], // roses
    ['#8f7ae0', '#6f6ad8', '#b9a8f0', '#5a7ae0'], // bleus et violets
    ['#f6d26a', '#f3b23a', '#fbe8a0', '#ef8a3a'], // jaunes et orangés
    ['#e03a3a', '#c8283a', '#f06a5a', '#ff8a7a'], // rouges
    ['#fff6ee', '#f6eadf', '#fbe8f0', '#eef0ff'], // blancs
    ['#c48ad8', '#e6a6e0', '#a86ac8', '#f0c8f0'], // mauves
  ]
  for (const side of [-1, 1]) {
    for (let j = 0; j < 5; j++) {
      const x0 = side * (5.4 + j * 2.5)
      const theme = THEMES[(j * 2 + (side > 0 ? 1 : 0)) % THEMES.length]
      for (let k = 0; k < N(1250); k++) {
        const x = x0 + side * r() * 1.5
        const z = -1.5 + r() * 24
        if (!insideEdge(x, z, 0.95)) continue
        const tall = r() < 0.12 // roses trémières et dahlias au milieu de la bande
        const h = tall ? 0.7 + r() * 0.9 : r() * 0.55
        const flower = r() < 0.6
        S.add(
          v(x, h + 0.05, z),
          flower ? 0.12 : 0.18,
          flower ? 0.11 : 0.2,
          r() * 6,
          col(flower ? theme[Math.floor(r() * theme.length)] : ['#2f6a3a', '#4f8a3f', '#6fa04a', '#3a5f4a'][Math.floor(r() * 4)]),
          flower ? 'dab' : 'stroke',
          MODE_BILLBOARD,
          0.02,
        )
      }
    }
  }
  // Les vieux ifs près de la maison : tronc épais, grande couronne sombre et étalée
  for (const [yx, yz] of [[-3.9, 20.5], [4.1, 14.5]] as const) {
    for (let k = 0; k < 90; k++) S.add(v(yx + (r() - 0.5) * 0.7, (k / 90) * 3.2, yz + (r() - 0.5) * 0.7), 0.22, 0.32, (r() - 0.5) * 0.4, col(['#4a3a30', '#5e4a3a', '#3a2e28', '#6a5444'][k % 4]), 'stroke')
    for (let k = 0; k < N(1500); k++) {
      const u = r() * Math.PI * 2
      const w = Math.acos(2 * r() - 1)
      const rr = Math.cbrt(r())
      const p = v(yx + Math.sin(w) * Math.cos(u) * rr * 3.2, 4.4 + Math.cos(w) * rr * 1.9, yz + Math.sin(w) * Math.sin(u) * rr * 3.2)
      S.add(p, 0.22, 0.18, r() * 6, col(['#1f3f2e', '#2a5238', '#36603e', '#1c3a3a', '#4a6a3a'][Math.floor(r() * 5)]), 'comma', MODE_BILLBOARD, 0.02)
    }
  }
  // Arbres fruitiers au milieu des plates-bandes du Clos normand
  for (const [fx, fz] of [[-9.1, 3], [-14.1, 11], [-6.6, 17], [9.1, 6], [14.1, 15], [6.6, 0.5], [-11.6, -1], [11.6, 20]] as const) {
    for (let k = 0; k < 30; k++) S.add(v(fx + (r() - 0.5) * 0.15, (k / 30) * 1.9, fz), 0.12, 0.22, (r() - 0.5) * 0.3, col(['#5a4636', '#4a3a2e'][k % 2]), 'stroke')
    for (let k = 0; k < N(420); k++) {
      const u = r() * Math.PI * 2
      const w = Math.acos(2 * r() - 1)
      const rr = Math.cbrt(r()) * 1.3
      const blossom = r() < 0.12
      S.add(v(fx + Math.sin(w) * Math.cos(u) * rr, 2.5 + Math.cos(w) * rr * 0.8, fz + Math.sin(w) * Math.sin(u) * rr), 0.15, 0.13, r() * 6, col(blossom ? ['#fff4f4', '#fbd8e0'][k % 2] : ['#6f9a4a', '#8ab05a', '#5a8a44', '#a6c070'][Math.floor(r() * 4)]), blossom ? 'dab' : 'comma', MODE_BILLBOARD, 0.02)
    }
  }
  // Petites barrières vertes en arceaux autour des plates-bandes
  for (const side of [-1, 1])
    for (let j = 0; j < 5; j++)
      for (const edge of [0, 1.5]) {
        const ex = side * (5.4 + j * 2.5 + edge)
        for (let z = -1.5; z < 22.5; z += 0.22) S.add(v(ex, 0.22 + Math.abs(Math.sin(z * 7)) * 0.08, z), 0.2, 0.035, 0, col('#2f7a4a'), 'stroke')
      }

  // Érable du Japon rouge, au coin de la maison
  for (let k = 0; k < N(1100); k++) {
    const u = r() * Math.PI * 2
    const w = Math.acos(2 * r() - 1)
    const rr = 2.1 * Math.cbrt(r())
    const p = v(18.2 + Math.sin(w) * Math.cos(u) * rr, 3.3 + Math.cos(w) * rr * 0.7, 23.5 + Math.sin(w) * Math.sin(u) * rr)
    S.add(p, 0.17, 0.15, r() * 6, col(['#b8323a', '#d9483f', '#8e2433', '#e0704a', '#a8303e'][Math.floor(r() * 5)]), 'comma', MODE_BILLBOARD, 0.02)
  }
  for (let k = 0; k < 40; k++) S.add(v(18.2 + (r() - 0.5) * 0.2, (k / 40) * 2.6, 23.5), 0.14, 0.25, 0, col('#3b2f2a'), 'stroke')

  // ---------- Le jardin d'eau : bambous, hémérocalles, barque ----------
  for (let st = 0; st < 95; st++) {
    const bx = 10.4 + r() * 3.4
    const bz = -16.5 + r() * 10
    if (inPond(bx, bz, 0.3)) continue
    const h = 5.5 + r() * 3
    for (let i = 0; i < 26; i++) S.add(v(bx, (i / 26) * h, bz), 0.06, 0.26, (r() - 0.5) * 0.1, col(['#8aa83a', '#a6b84a', '#6f8f3a'][i % 3]), 'stroke', MODE_BILLBOARD, 0.01 + (i / 26) * 0.05)
    for (let k = 0; k < N(60); k++) {
      const t = 0.45 + r() * 0.55
      S.add(v(bx + (r() - 0.5) * 1.4 * t, t * h, bz + (r() - 0.5) * 1.4 * t), 0.2, 0.06, (r() - 0.5) * 1.2, col(['#9ab84a', '#b8c85a', '#6f9a3a', '#c8d27a'][Math.floor(r() * 4)]), 'stroke', MODE_BILLBOARD, 0.06)
    }
  }
  // Hémérocalles orange le long du chemin qui mène au pont
  for (let k = 0; k < N(1400); k++) {
    const t = r()
    const cx = 0.4 + t * 1.1
    const cz = -2.5 - t * 3.3
    const side = r() < 0.5 ? -1 : 1
    const x = cx + side * (0.75 + r() * 0.7)
    const z = cz + (r() - 0.5) * 0.4
    if (inPond(x, z, 0.2)) continue
    const flower = r() < 0.4
    S.add(
      v(x, flower ? 0.45 + r() * 0.35 : r() * 0.5, z),
      flower ? 0.13 : 0.26,
      flower ? 0.12 : 0.05,
      flower ? r() * 6 : Math.PI / 2 + (r() - 0.5) * 0.9,
      col(flower ? ['#f08a2a', '#e86a1a', '#f6a640', '#d9521a'][Math.floor(r() * 4)] : ['#4f8a3a', '#6aa04a', '#3f7a3a'][Math.floor(r() * 3)]),
      flower ? 'dab' : 'stroke',
      MODE_BILLBOARD,
      0.02,
    )
  }

  // ---------- La maison : façade rose, volets verts, perron, vigne vierge et rosiers ----------
  const fz = HOUSE.z - 0.06
  const windows = HOUSE_WINDOWS
  const inWindow = (x: number, y: number) => windows.some(([wx, wy, ww, wh]) => Math.abs(x - wx) < ww / 2 + 0.62 && y > wy - 0.05 && y < wy + wh + 0.05)
  // crépi rose
  for (let k = 0; k < N(9000); k++) {
    const x = (r() - 0.5) * HOUSE.w
    const y = r() * HOUSE.h
    if (inWindow(x, y)) continue
    if (Math.abs(x) < 1.1 && y < 3.4) continue
    S.add(v(x, y, fz), 0.34, 0.13, (r() - 0.5) * 0.5, col(['#e7a19b', '#f0b3aa', '#d98d88', '#e9aca0', '#f3c4b8', '#cf8a8a', '#e8b0c0'][Math.floor(r() * 7)]), 'stroke')
  }
  // fenêtres (vitres sombres et reflets), volets verts de chaque côté
  for (const [wx, wy, ww, wh] of windows) {
    for (let k = 0; k < N(55); k++)
      if (r() < 0.45) S.add(v(wx + (r() - 0.5) * ww * 0.85, wy + r() * wh, fz - 0.08), 0.16, 0.08, (r() - 0.5) * 0.4, col(['#56688c', '#9fb2d8', '#e8eef8', '#c9b6e8'][Math.floor(r() * 4)]), 'stroke')
    for (const sd of [-1, 1])
      for (let k = 0; k < N(45); k++)
        S.add(v(wx + sd * (ww / 2 + 0.3) + (r() - 0.5) * 0.45, wy + r() * wh, fz - 0.08), 0.42, 0.07, (r() - 0.5) * 0.1, col(['#2e9a5a', '#3aae66', '#23804a', '#4cbf78', '#1f6a40'][Math.floor(r() * 5)]), 'stroke')
  }
  // corniche et soubassement
  for (let k = 0; k < N(500); k++) S.add(v((r() - 0.5) * HOUSE.w, HOUSE.h - 0.05 + r() * 0.15, fz - 0.08), 0.4, 0.08, 0, col(['#efe6dc', '#e0d4c8'][k % 2]), 'stroke')
  for (let k = 0; k < N(500); k++) S.add(v((r() - 0.5) * HOUSE.w, r() * 0.45, fz - 0.04), 0.35, 0.1, 0, col(['#b98b86', '#a87c80', '#c79a94'][k % 3]), 'stroke')
  // toit d'ardoises, avec des lucarnes
  for (let k = 0; k < N(4200); k++) {
    const t = r()
    const x = (r() - 0.5) * (HOUSE.w + 0.8)
    const z = HOUSE.z - 0.5 + t * (HOUSE.d / 2 + 0.5)
    const y = HOUSE.h - 0.15 + t * (HOUSE.ridge - HOUSE.h + 0.15)
    S.add(v(x, y, z), 0.38, 0.12, (r() - 0.5) * 0.3, col(['#6f7591', '#7d84a3', '#5d627c', '#8b8fae', '#9a8fa8'][Math.floor(r() * 5)]), 'stroke')
  }
  // perron : marches de pierre, rampes vertes, porte verte
  for (let st = 0; st < 5; st++) {
    const y = 0.18 * (st + 1)
    const z = HOUSE.z - 1.5 + st * 0.3
    for (let k = 0; k < N(60); k++) S.add(v((r() - 0.5) * 3, y, z + (r() - 0.5) * 0.3), 0.3, 0.1, (r() - 0.5) * 0.3, col(['#d8cfc2', '#c9c0b4', '#e6ddd0'][k % 3]), 'stroke', MODE_FLAT)
  }
  for (const sd of [-1, 1])
    for (let k = 0; k < N(80); k++) {
      const t = r()
      S.add(v(sd * 1.55, 0.95 + t * 0.9 + (r() < 0.5 ? 0 : -0.45), HOUSE.z - 1.6 + t * 1.5), 0.22, 0.05, Math.atan2(0.9, 1.5), col(['#2e9a5a', '#23804a'][k % 2]), 'stroke')
    }
  // treillage vert en arc autour de la porte, couvert de vigne vierge et de roses
  for (let k = 0; k < N(900); k++) {
    const t = r() * Math.PI
    const onArch = r() < 0.6
    const x = onArch ? Math.cos(t) * 1.6 : (r() < 0.5 ? -1 : 1) * (1.55 + r() * 0.3)
    const y = onArch ? 3.4 + Math.sin(t) * 1.1 : r() * 3.4
    const rose = r() < 0.3
    S.add(v(x + (r() - 0.5) * 0.4, y + (r() - 0.5) * 0.3, fz - 0.25), rose ? 0.12 : 0.16, rose ? 0.11 : 0.13, r() * 6, col(rose ? ['#f28aa8', '#e8567a', '#fbd0dc'][Math.floor(r() * 3)] : ['#3f7a3a', '#5a8a44', '#2f6040', '#8a3a3a'][Math.floor(r() * 4)]), rose ? 'dab' : 'comma', MODE_BILLBOARD, 0.01)
  }
  // vigne vierge qui grimpe sur la façade (par plaques), rosiers grimpants entre les fenêtres
  for (let k = 0; k < N(6000); k++) {
    const x = (r() - 0.5) * HOUSE.w
    const y = r() * HOUSE.h * 0.95
    const patch = Math.sin(x * 0.55) + Math.sin(x * 1.7 + 2) * 0.5 + (1 - y / HOUSE.h) * 0.9
    if (patch < 0.7 || inWindow(x, y) || (Math.abs(x) < 1.25 && y < 3.5)) continue // jamais devant la porte
    S.add(v(x, y, fz - 0.12), 0.17, 0.14, r() * 6, col(['#3f7a3a', '#5a8a44', '#2f6040', '#6a9a4a', '#7a3a3a'][Math.floor(r() * 5)]), 'comma', MODE_BILLBOARD, 0.008)
  }
  for (let k = 0; k < N(1600); k++) {
    const x = (r() - 0.5) * (HOUSE.w - 1)
    const y = r() * 2.6
    if (inWindow(x, y) || Math.abs(x) < 2) continue
    const rose = r() < 0.45
    S.add(v(x, y, fz - 0.2), rose ? 0.12 : 0.15, rose ? 0.11 : 0.12, r() * 6, col(rose ? ['#f28aa8', '#e8567a', '#fbd0dc', '#d23a5a', '#fff0f4'][Math.floor(r() * 5)] : ['#3f6a3a', '#5a8a44', '#2f5040'][Math.floor(r() * 3)]), rose ? 'dab' : 'comma', MODE_BILLBOARD, 0.01)
  }
  // bordure de géraniums au pied de la façade
  for (let k = 0; k < N(1800); k++) {
    const x = (r() - 0.5) * (HOUSE.w - 0.5)
    if (Math.abs(x) < 1.8) continue
    const flower = r() < 0.5
    S.add(v(x, r() * 0.45 + 0.05, HOUSE.z - 0.45 - r() * 0.5), flower ? 0.11 : 0.15, flower ? 0.1 : 0.13, r() * 6, col(flower ? ['#e8323a', '#f05a6a', '#ff8aa0', '#d01a3a'][Math.floor(r() * 4)] : ['#3f7a3a', '#5a8a44'][k % 2]), flower ? 'dab' : 'comma', MODE_BILLBOARD, 0.01)
  }
  // crépi rose du fronton
  for (let k = 0; k < N(700); k++) {
    const u = r()
    const w = r()
    if (u + w > 1) continue
    const x = (u - w) * 3.1
    const y = HOUSE.h + (1 - u - w) * 2.3
    if (Math.hypot(x, y - HOUSE.h - 0.85) < 0.5) continue
    S.add(v(x, y, HOUSE.z - 0.24), 0.3, 0.12, (r() - 0.5) * 0.5, col(['#e7a19b', '#f0b3aa', '#d98d88', '#e9aca0', '#f3c4b8'][Math.floor(r() * 5)]), 'stroke')
  }
  // briques des cheminées
  for (const cx of CHIMNEYS)
    for (let k = 0; k < N(160); k++)
      S.add(v(cx + (r() - 0.5) * 1.2, HOUSE.ridge - 0.5 + r() * 2.3, HOUSE.z + HOUSE.d / 2 - 0.47), 0.16, 0.07, 0, col(['#b8664a', '#a2583f', '#c27a5a', '#8a4632'][Math.floor(r() * 4)]), 'stroke')
  // vigne vierge et roses sur la pergola, qui retombent le long des poteaux
  for (let k = 0; k < N(4200); k++) {
    const x = (r() - 0.5) * 31
    if (Math.abs(x) < 2) continue
    const onTop = r() < 0.65
    const z = onTop ? PERGOLA_Z + r() * 1.7 : PERGOLA_Z + (r() - 0.5) * 0.4
    const y = onTop ? 3.1 + (r() - 0.3) * 0.5 : 0.4 + r() * 2.8
    if (!onTop && Math.abs(((x + 15) % 2.5) - 0) > 0.6 && Math.abs(((x + 15) % 2.5) - 2.5) > 0.6) continue // le long des poteaux
    const rose = r() < 0.2
    S.add(v(x, y, z), rose ? 0.12 : 0.17, rose ? 0.11 : 0.13, r() * 6, col(rose ? ['#f6b6c8', '#e8789a', '#fbe0e8', '#ffffff'][Math.floor(r() * 4)] : ['#3f7a3a', '#5a8a44', '#2f6040', '#6a9a4a', '#4a7a3a'][Math.floor(r() * 5)]), rose ? 'dab' : 'comma', MODE_BILLBOARD, 0.01)
  }
  // motifs bleus des vases de porcelaine, et leurs plantes fleuries
  for (const [px, pz] of POTS) {
    for (let k = 0; k < 70; k++) {
      const a = r() * Math.PI * 2
      const y = 0.08 + r() * 0.42
      const rad = 0.22 + (y / 0.55) * 0.09 + 0.01
      S.add(v(px + Math.cos(a) * rad, y, pz + Math.sin(a) * rad), 0.06, 0.05, r() * 6, col(['#2f4fa0', '#4a6ac8', '#1f3a80'][k % 3]), 'dab')
    }
    for (let k = 0; k < N(160); k++) {
      const a = r() * Math.PI * 2
      const d = Math.sqrt(r()) * 0.42
      const flower = r() < 0.35
      S.add(v(px + Math.cos(a) * d, 0.6 + r() * 0.45, pz + Math.sin(a) * d), flower ? 0.09 : 0.13, flower ? 0.08 : 0.11, r() * 6, col(flower ? ['#f28aa8', '#ffffff', '#e8456a'][Math.floor(r() * 3)] : ['#3f7a3a', '#5a8a44', '#2f6040'][Math.floor(r() * 3)]), flower ? 'dab' : 'comma', MODE_BILLBOARD, 0.01)
    }
  }

  // terrasse de gravier
  for (let k = 0; k < N(2600); k++) {
    const x = (r() - 0.5) * (HOUSE.w + 1)
    const z = 24.6 + r() * 1.3
    S.add(v(x, 0.02, z), 0.2, 0.07, (r() - 0.5) * 0.5, col(['#efe0c4', '#f3d9b8', '#e6d3c9', '#c9b3d0', '#b7a8d6'][Math.floor(r() * 5)]), 'stroke', MODE_FLAT)
  }

  // ---------- Ombres et lumière : ombres bleutées sous les arbres, taches de soleil (comme Monet les peignait) ----------
  const shade = (cx: number, cz: number, rad: number, n: number, onPath = false) => {
    for (let k = 0; k < n; k++) {
      const a = r() * Math.PI * 2
      const d = Math.sqrt(r()) * rad
      const x = cx + Math.cos(a) * d + rad * 0.25 // décalée par le soleil
      const z = cz + Math.sin(a) * d * 0.8 + rad * 0.15
      if (inPond(x, z, 0.1)) continue
      const path = onPath || (Math.abs(x) < 1.3 && z > -4.5 && z < 25)
      S.add(
        v(x, 0.018 + r() * 0.01, z),
        0.34,
        0.12,
        r() * 6,
        col(path ? ['#9a8fc8', '#8a86c0', '#a49acc'][k % 3] : ['#2c4a3e', '#2f4a5a', '#3a5a4a', '#33465e'][k % 4]),
        'stroke',
        MODE_FLAT,
      )
    }
  }
  for (const w of WILLOWS) shade(w.x, w.z, 3.2, N(420))
  shade(-3.9, 20.5, 3.2, N(380))
  shade(4.1, 14.5, 3.2, N(380))
  shade(18.2, 23.5, 2.1, N(200))
  for (const [fx, fz] of [[-9.1, 3], [-14.1, 11], [-6.6, 17], [9.1, 6], [14.1, 15], [6.6, 0.5], [-11.6, -1], [11.6, 20]]) shade(fx, fz, 1.4, N(110))
  for (let i = 0; i < 12; i++) shade(0.3, -2.2 + i * 2.3, 1.0, N(60), true) // sous les arceaux de l'allée
  // pied des grands arbres du pourtour : bande d'ombre
  for (let k = 0; k < N(5000); k++) {
    const [x, z] = edgeAtU(r(), 0.93 + r() * 0.12)
    if (behindHouse(x, z) || inPond(x, z, 0.2)) continue
    S.add(v(x, 0.016, z), 0.4, 0.14, r() * 6, col(['#2c4a3e', '#2f4a5a', '#33465e'][k % 3]), 'stroke', MODE_FLAT)
  }
  // taches de soleil sur les pelouses et le gravier
  for (let k = 0; k < N(2600); k++) {
    const [x, z] = edgePoint(r() * Math.PI * 2, Math.sqrt(r()) * 0.9)
    if (inPond(x, z, 0.3) || (Math.abs(x) < 16.6 && z > 24.5)) continue
    const path = Math.abs(x) < 1.3 && z > -4.5 && z < 25
    S.add(v(x, 0.022, z), 0.22, 0.08, r() * 6, col(path ? ['#fff4d6', '#fbe9c0'][k % 2] : ['#d8e08a', '#e6dc8a', '#c8d878', '#f0e6a0'][k % 4]), 'stroke', MODE_FLAT)
  }

  // ---------- Les fleurs bleues de Sarah, cachées dans le jardin ----------
  const BLUE = ['#2e5bff', '#4f7bff', '#7da2ff', '#1f3fd8', '#a9c0ff']
  const STEM = ['#3f7a3a', '#5a8a44', '#2f6040']
  const clearings = S.clearings
  S.clearings = [] // les fleurs elles-mêmes poussent dans leur cercle
  for (const st of stations) {
    const { x: sx, z: sz, water } = STATIONS[st.id]
    const base = water ? 0.06 : 0
    const from = S.count
    drawStation(st, sx, sz, base, water)
    S.scaleRange(from, S.count, sx, 0, sz, water ? 1.5 : 1.4)
  }
  S.clearings = clearings
  function drawStation(st: StationState, sx: number, sz: number, base: number, water?: boolean) {
    // feuille de nymphéa sous la fleur d'eau
    if (water)
      for (let k = 0; k < 140; k++) {
        const a = r() * Math.PI * 2
        const d = Math.sqrt(r()) * 0.75
        if (a > 5.6) continue // l'encoche de la feuille
        S.add(v(sx + Math.cos(a) * d, 0.04, sz + Math.sin(a) * d), 0.2, 0.1, a, col(['#2e8a5a', '#1f6b4f', '#4aa36a'][k % 3]), 'stroke', MODE_FLAT)
      }
    // éclats d'étoiles qui flottent autour
    for (let k = 0; k < 26; k++)
      S.add(v(sx + (r() - 0.5) * 1.4, base + 0.3 + r() * (st.bloomed ? 1.6 : 0.9), sz + (r() - 0.5) * 1.4), 0.05, 0.05, 0, col(['#ffffff', '#cfe0ff', '#7da2ff'][k % 3]), 'dab', MODE_BILLBOARD, 0.05)
    if (!st.bloomed) {
      // bouton encore fermé : tige, sépales, goutte bleu nuit
      const h = water ? 0.25 : 0.8
      if (!water) for (let k = 0; k < 18; k++) S.add(v(sx, (k / 18) * h, sz), 0.035, 0.08, 0, col(STEM[k % 3]), 'stroke')
      for (let k = 0; k < 70; k++) {
        const t = r()
        const rad = Math.sin(t * Math.PI) * 0.09 * (1 - t * 0.4)
        const a = r() * Math.PI * 2
        S.add(v(sx + Math.cos(a) * rad, base + h + t * 0.3, sz + Math.sin(a) * rad), 0.06, 0.09, (r() - 0.5) * 0.4, col(t < 0.2 ? STEM[k % 3] : ['#1f3fd8', '#2a3f9a', '#4f7bff'][k % 3]), 'dab')
      }
      return
    }
    if (st.id === 'glaieul') {
      for (let k = 0; k < 40; k++) S.add(v(sx, (k / 40) * 1.6, sz), 0.04, 0.08, 0, col(STEM[k % 3]), 'stroke')
      for (let k = 0; k < 6; k++) S.add(v(sx + (r() - 0.5) * 0.2, 0.4 + r() * 0.5, sz), 0.05, 0.6, (r() - 0.5) * 0.3, col(STEM[k % 3]), 'stroke') // feuilles en épée
      for (let f = 0; f < 9; f++) {
        const y = 0.95 + f * 0.085
        const side = f % 2 ? 1 : -1
        const fs = 0.13 * (1 - f / 14)
        for (let k = 0; k < 26; k++) {
          const a = r() * Math.PI * 2
          const d = Math.sqrt(r()) * fs
          S.add(v(sx + side * 0.05 + Math.cos(a) * d, y + Math.sin(a) * d * 0.8, sz + (r() - 0.5) * 0.06), 0.06, 0.05, a, col(d < fs * 0.3 ? '#f4f6ff' : BLUE[k % 5]), 'dab')
        }
      }
    } else if (st.id === 'lys') {
      for (let k = 0; k < 28; k++) S.add(v(sx, (k / 28) * 1.0, sz), 0.04, 0.08, 0, col(STEM[k % 3]), 'stroke')
      for (let p6 = 0; p6 < 6; p6++) {
        const a0 = (p6 / 6) * Math.PI * 2
        for (let k = 0; k < 30; k++) {
          const t = r()
          const d = 0.05 + t * 0.26
          const lift = Math.sin(t * Math.PI * 0.9) * 0.12 - t * t * 0.08 // pétales recourbés
          S.add(v(sx + Math.cos(a0) * d, 1.02 + lift, sz + Math.sin(a0) * d), 0.06, 0.05, a0, col(t < 0.25 ? '#f4f6ff' : ['#a9c0ff', '#7da2ff', '#cfdcff', '#4f7bff'][k % 4]), 'dab')
        }
      }
      for (let k = 0; k < 8; k++) S.add(v(sx + (r() - 0.5) * 0.06, 1.12 + r() * 0.08, sz + (r() - 0.5) * 0.06), 0.03, 0.03, 0, col('#f6d26a'), 'dab') // étamines
    } else if (st.id === 'nymphea') {
      for (let ring = 0; ring < 3; ring++)
        for (let k = 0; k < 40; k++) {
          const a = r() * Math.PI * 2
          const d = 0.08 + ring * 0.07 + r() * 0.06
          S.add(v(sx + Math.cos(a) * d, base + 0.06 + (2 - ring) * 0.06 + r() * 0.03, sz + Math.sin(a) * d), 0.07, 0.05, a, col(['#a9c0ff', '#7da2ff', '#f4f6ff', '#4f7bff'][k % 4]), 'dab')
        }
      for (let k = 0; k < 10; k++) S.add(v(sx + (r() - 0.5) * 0.06, base + 0.22, sz + (r() - 0.5) * 0.06), 0.03, 0.03, 0, col('#f6d26a'), 'dab')
    } else {
      // la rose « je t'aime »
      for (let k = 0; k < 32; k++) S.add(v(sx, (k / 32) * 1.15, sz), 0.04, 0.08, 0, col(STEM[k % 3]), 'stroke')
      for (let k = 0; k < 10; k++) S.add(v(sx + (r() - 0.5) * 0.3, 0.4 + r() * 0.5, sz + (r() - 0.5) * 0.15), 0.1, 0.06, r() * 6, col(STEM[k % 3]), 'comma')
      for (let k = 0; k < 120; k++) {
        const t = k / 120
        const a = t * Math.PI * 9
        const d = 0.02 + t * 0.17
        S.add(v(sx + Math.cos(a) * d, 1.2 + (1 - t) * 0.1 + Math.sin(t * 3) * 0.02, sz + Math.sin(a) * d), 0.07, 0.06, a, col(t < 0.15 ? '#1f3fd8' : BLUE[k % 5]), 'dab')
      }
    }
  }

  // Ciel peint : grandes touches crème, bleues, roses et lilas sur la voûte
  for (let k = 0; k < N(4200); k++) {
    const a = r() * Math.PI * 2
    const el = Math.asin(0.05 + r() * 0.85)
    const R = 62
    const p = v(Math.cos(a) * Math.cos(el) * R, Math.sin(el) * R, 2 + Math.sin(a) * Math.cos(el) * R)
    const hi = el / (Math.PI / 2)
    const palette = hi > 0.45 ? ['#8fa8e8', '#a9bdf2', '#7f9ce0', '#c4cff5'] : ['#f6ead8', '#f2d7df', '#d9d0f2', '#c4d6f2', '#f8f0e4']
    S.add(p, 3.2 + r() * 2.6, 1.1 + r() * 0.8, (r() - 0.5) * 0.9, col(palette[Math.floor(r() * palette.length)]), 'stroke')
  }
}

// ---------- La balade ----------

const WALK = new THREE.CatmullRomCurve3([
  new THREE.Vector3(0, 1.6, 23.6),
  new THREE.Vector3(0, 1.6, 12),
  new THREE.Vector3(0, 1.6, 1),
  new THREE.Vector3(0.4, 1.6, -2.5),
  new THREE.Vector3(1.5, 1.75, -5.6),
  new THREE.Vector3(1.5, 3.2, -11),
  new THREE.Vector3(1.5, 1.75, -16.4),
  new THREE.Vector3(-1.5, 1.6, -17.4),
  new THREE.Vector3(-5, 1.6, -17.6),
])

function hasWebGL() {
  try {
    const c = document.createElement('canvas')
    return !!(c.getContext('webgl2') || c.getContext('webgl'))
  } catch {
    return false
  }
}

export function startGiverny(
  canvas: HTMLCanvasElement,
  opts: {
    onProgress?: (s: number) => void
    stations?: StationState[]
    onNear?: (id: StationId | null) => void
    onSpot?: (spot: GardenSpot) => void
  } = {},
): GivernyHandle | null {
  if (!hasWebGL()) return null
  let disposed = false
  let raf = 0
  const cleanups: (() => void)[] = []

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
  const large = isLargeScreen()
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  // nombre de touches de pinceau : ×1.6 sur téléphone, ×2.8 sur ordinateur (plus fines à mesure qu'elles sont nombreuses)
  // ordinateur à écran Retina (MacBook…) : la totale, beaucoup plus de touches, et plus fines
  const ultra = large && (window.devicePixelRatio || 1) >= 2
  let density = ultra ? 4.2 : large ? 2.8 : 1.6
  // build démo : densité réglable pour les tests (navigateurs de test sans carte graphique)
  if (import.meta.env.VITE_DEMO) density = Number(localStorage.getItem('stella.gvDensity')) || density
  const scene = new THREE.Scene()
  const fog = new THREE.Color('#c9cbe0')
  const camera = new THREE.PerspectiveCamera(60, 1, 0.05, 200)

  const atlas = createBrushAtlas(ultra ? 2 : 1)
  const mat = strokeMaterial(atlas.texture, fog)
  const S = new Strokes(atlas.uv, density)
  const stations = opts.stations ?? []
  buildGarden(S, density, stations)
  const strokes = S.chunks(mat)
  if (import.meta.env.VITE_DEMO) console.info('giverny strokes', S.count, 'zones', strokes.parts)
  scene.add(strokes.group)
  // Reflet du jardin dans le bassin (même touches, retournées sous l'eau)
  const mirrorMat = strokeMaterial(atlas.texture, fog, true)
  // seulement ce qui est assez près et assez haut pour se refléter : deux fois moins de travail pour le téléphone
  const reflected = S.filtered((x, y, z) => y > 0.12 && ((x - POND.x) / (POND.rx + 9)) ** 2 + ((z - POND.z) / (POND.rz + 9)) ** 2 < 1).mesh(mirrorMat)
  const mirror = reflected.mesh
  scene.add(mirror)
  // Fond du bassin : la couleur du ciel qui s'y reflète, sous les reflets
  const bedMat = new THREE.MeshBasicMaterial({ color: '#6f86a8' })
  const bed = new THREE.Mesh(new THREE.CircleGeometry(1, 64), bedMat)
  bed.rotation.x = -Math.PI / 2
  bed.scale.set(POND.rx * 1.05, POND.rz * 1.05, 1)
  bed.position.set(POND.x, -14, POND.z)
  scene.add(bed)

  // Volumes de la maison sous les touches (mur rose, toit d'ardoise) : aucun trou entre les coups de pinceau
  scene.fog = new THREE.Fog(fog, 30, 110)
  const wallMat = new THREE.MeshBasicMaterial({ color: '#d89892' })
  // la maison est creuse : façade (avec l'ouverture de la porte), côtés et arrière ; l'intérieur est dedans
  const shellGeos: THREE.BufferGeometry[] = []
  const shell = (w: number, h: number, x: number, y: number, z: number, rotY: number) => {
    const g = new THREE.PlaneGeometry(w, h)
    g.rotateY(rotY)
    shellGeos.push(g)
    const me = new THREE.Mesh(g, wallMat)
    me.position.set(x, y, z)
    scene.add(me)
  }
  const DOOR_HALF = 0.75
  shell(HOUSE.w / 2 - DOOR_HALF, HOUSE.h, -(HOUSE.w / 2 + DOOR_HALF) / 2, HOUSE.h / 2, HOUSE.z, Math.PI)
  shell(HOUSE.w / 2 - DOOR_HALF, HOUSE.h, (HOUSE.w / 2 + DOOR_HALF) / 2, HOUSE.h / 2, HOUSE.z, Math.PI)
  shell(DOOR_HALF * 2, HOUSE.h - 3.3, 0, (HOUSE.h + 3.3) / 2, HOUSE.z, Math.PI)
  shell(DOOR_HALF * 2, FLOOR_Y, 0, FLOOR_Y / 2, HOUSE.z, Math.PI)
  shell(HOUSE.d, HOUSE.h, -HOUSE.w / 2, HOUSE.h / 2, HOUSE.z + HOUSE.d / 2, -Math.PI / 2)
  shell(HOUSE.d, HOUSE.h, HOUSE.w / 2, HOUSE.h / 2, HOUSE.z + HOUSE.d / 2, Math.PI / 2)
  shell(HOUSE.w, HOUSE.h, 0, HOUSE.h / 2, HOUSE.z + HOUSE.d, 0)
  // le plancher du rez-de-chaussée vu de dehors par la porte, et l'épaisseur du seuil
  // ---------- l'intérieur de la maison, dans le même monde que le jardin ----------
  const interior = buildInterior()
  scene.add(interior.group)
  interior.lights.forEach((l) => scene.add(l))
  const roofShape = new THREE.Shape()
  roofShape.moveTo(-HOUSE.d / 2 - 0.5, 0)
  roofShape.lineTo(HOUSE.d / 2 + 0.5, 0)
  roofShape.lineTo(0, HOUSE.ridge - HOUSE.h)
  roofShape.closePath()
  const roofGeo = new THREE.ExtrudeGeometry(roofShape, { depth: HOUSE.w + 0.8, bevelEnabled: false })
  const roofMat = new THREE.MeshBasicMaterial({ color: '#6c718c' })
  const roof = new THREE.Mesh(roofGeo, roofMat)
  roof.rotation.y = Math.PI / 2
  roof.position.set(-(HOUSE.w + 0.8) / 2, HOUSE.h - 0.15, HOUSE.z + HOUSE.d / 2)
  scene.add(roof)
  // fenêtres (cadre clair, vitre sombre), volets verts, porte verte, marches, lucarnes
  const houseGeos: THREE.BufferGeometry[] = []
  const houseMats = {
    frame: new THREE.MeshBasicMaterial({ color: '#efe8de' }),
    glass: new THREE.MeshBasicMaterial({ color: '#33405c' }),
    shutter: new THREE.MeshBasicMaterial({ color: '#2f9a5a' }),
    stone: new THREE.MeshBasicMaterial({ color: '#3f9a6c' }), // les marches du perron sont peintes en vert
    green: new THREE.MeshBasicMaterial({ color: '#2f8a5a' }),
    brick: new THREE.MeshBasicMaterial({ color: '#a2583f' }),
    brickDark: new THREE.MeshBasicMaterial({ color: '#6e3a2c' }),
    porcelain: new THREE.MeshBasicMaterial({ color: '#eef2f8' }),
    dormer: new THREE.MeshBasicMaterial({ color: '#e0a29c' }),
    doorInside: new THREE.MeshBasicMaterial({ color: '#4f86a8' }),
  }
  const plane = (w: number, h: number, x: number, y: number, z: number, m: THREE.Material) => {
    const g = new THREE.PlaneGeometry(w, h)
    g.rotateY(Math.PI) // face à l'allée (vers -z)
    houseGeos.push(g)
    const mesh = new THREE.Mesh(g, m)
    mesh.position.set(x, y, z)
    scene.add(mesh)
  }
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material) => {
    const g = new THREE.BoxGeometry(w, h, d)
    houseGeos.push(g)
    const mesh = new THREE.Mesh(g, m)
    mesh.position.set(x, y, z)
    scene.add(mesh)
  }
  for (const [wx, wy, ww, wh] of HOUSE_WINDOWS) {
    plane(ww + 0.16, wh + 0.16, wx, wy + wh / 2, HOUSE.z - 0.02, houseMats.frame)
    plane(ww - 0.08, wh - 0.1, wx, wy + wh / 2, HOUSE.z - 0.03, houseMats.glass)
    plane(0.07, wh - 0.1, wx, wy + wh / 2, HOUSE.z - 0.04, houseMats.frame) // petit bois
    for (const sd of [-1, 1]) plane(0.56, wh + 0.05, wx + sd * (ww / 2 + 0.3), wy + wh / 2, HOUSE.z - 0.05, houseMats.shutter)
  }
  // la porte d'entrée verte : deux battants qui s'ouvrent vers l'intérieur quand on approche
  for (const dx of [-0.72, 0.72]) plane(0.12, 2.5, dx, FLOOR_Y + 1.25, HOUSE.z - 0.03, houseMats.frame)
  plane(1.56, 0.14, 0, FLOOR_Y + 2.45, HOUSE.z - 0.03, houseMats.frame)
  box(1.5, FLOOR_Y, 0.4, 0, FLOOR_Y / 2 - 0.004, HOUSE.z - 0.1, houseMats.stone) // le seuil, au niveau du rez-de-chaussée (s'arrête au mur intérieur)
  const outerLeaves: { pivot: THREE.Group; side: number }[] = []
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group()
    pivot.position.set(side * 0.66, 0, HOUSE.z - 0.02)
    const g = new THREE.PlaneGeometry(0.66, 2.39) // jusqu'au sol : pas de fente sous la porte
    houseGeos.push(g)
    const front = new THREE.Mesh(g, houseMats.shutter)
    front.rotation.y = Math.PI
    front.position.set(-side * 0.33, FLOOR_Y + 1.19, -0.005)
    const back = new THREE.Mesh(g, houseMats.doorInside) // côté maison : bleu, comme la porte de l'écran d'accueil
    back.position.set(-side * 0.33, FLOOR_Y + 1.19, 0.005)
    pivot.add(front, back)
    if (side === 1) {
      // battement : petite baguette qui couvre la jointure entre les deux battants
      const sg = new THREE.PlaneGeometry(0.06, 2.39)
      houseGeos.push(sg)
      const so = new THREE.Mesh(sg, houseMats.shutter)
      so.rotation.y = Math.PI
      so.position.set(-0.66, FLOOR_Y + 1.19, -0.009)
      const si = new THREE.Mesh(sg, houseMats.doorInside)
      si.position.set(-0.66, FLOOR_Y + 1.19, 0.009)
      pivot.add(so, si)
    }
    scene.add(pivot)
    outerLeaves.push({ pivot, side })
  }
  // embrasure de la porte (épaisseur du mur entre la façade et le mur intérieur) : rien ne laisse voir dehors autour des battants
  {
    const z0 = HOUSE.z + 0.005
    const z1 = HOUSE.z + 0.15
    const zc = (z0 + z1) / 2
    for (const side of [-1, 1]) box(0.165, 2.62, z1 - z0, side * 0.7375, FLOOR_Y + 1.31, zc, houseMats.doorInside)
    box(1.64, 0.25, z1 - z0, 0, FLOOR_Y + 2.495, zc, houseMats.doorInside)
    box(1.5, 0.02, 0.13, 0, FLOOR_Y - 0.009, HOUSE.z + 0.055, houseMats.doorInside) // seuil côté maison
  }
  for (let st = 0; st < 5; st++) box(3.1 - st * 0.08, 0.18 * (st + 1), 0.32, 0, 0.09 * (st + 1), HOUSE.z - 1.45 + st * 0.3, houseMats.stone)
  const boxR = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material, rx = 0, rz = 0) => {
    const g = new THREE.BoxGeometry(w, h, d)
    houseGeos.push(g)
    const mesh = new THREE.Mesh(g, m)
    mesh.position.set(x, y, z)
    mesh.rotation.set(rx, 0, rz)
    scene.add(mesh)
  }
  // fenêtres de toit (posées sur la pente)
  const slope = Math.atan2(HOUSE.ridge - HOUSE.h, HOUSE.d / 2 + 0.5)
  for (const lx of SKYLIGHTS) {
    const t = 0.32
    const z = HOUSE.z - 0.5 + t * (HOUSE.d / 2 + 0.5)
    const y = HOUSE.h - 0.15 + t * (HOUSE.ridge - HOUSE.h + 0.15)
    for (const [w, h, m, off] of [[0.85, 0.95, houseMats.frame, 0.03], [0.65, 0.75, houseMats.glass, 0.05]] as const) {
      const g = new THREE.PlaneGeometry(w, h)
      g.rotateX(-(Math.PI - (Math.PI / 2 - slope)))
      houseGeos.push(g)
      const mesh = new THREE.Mesh(g, m)
      mesh.position.set(lx, y + Math.cos(slope) * off, z - Math.sin(slope) * off)
      scene.add(mesh)
    }
  }
  // fronton triangulaire au-dessus de la porte, avec son œil-de-bœuf
  {
    const tri = new THREE.Shape()
    tri.moveTo(-3.3, 0)
    tri.lineTo(3.3, 0)
    tri.lineTo(0, 2.5)
    tri.closePath()
    const g = new THREE.ExtrudeGeometry(tri, { depth: 1.6, bevelEnabled: false })
    houseGeos.push(g)
    const mesh = new THREE.Mesh(g, wallMat)
    mesh.position.set(0, HOUSE.h - 0.1, HOUSE.z - 0.18)
    scene.add(mesh)
    const ang = Math.atan2(2.5, 3.3)
    const len = Math.hypot(3.3, 2.5) + 0.4
    boxR(len, 0.16, 1.9, -1.65, HOUSE.h - 0.1 + 1.25 + 0.08, HOUSE.z + 0.55, roofMat, 0, ang)
    boxR(len, 0.16, 1.9, 1.65, HOUSE.h - 0.1 + 1.25 + 0.08, HOUSE.z + 0.55, roofMat, 0, -ang)
    boxR(len - 0.3, 0.1, 0.06, -1.65, HOUSE.h - 0.1 + 1.25, HOUSE.z - 0.22, houseMats.frame, 0, ang)
    boxR(len - 0.3, 0.1, 0.06, 1.65, HOUSE.h - 0.1 + 1.25, HOUSE.z - 0.22, houseMats.frame, 0, -ang)
    boxR(6.8, 0.14, 0.08, 0, HOUSE.h - 0.05, HOUSE.z - 0.22, houseMats.frame)
    const ring = new THREE.RingGeometry(0.3, 0.44, 32)
    ring.rotateY(Math.PI)
    const eye = new THREE.CircleGeometry(0.3, 32)
    eye.rotateY(Math.PI)
    houseGeos.push(ring, eye)
    const r1 = new THREE.Mesh(ring, houseMats.frame)
    r1.position.set(0, HOUSE.h + 0.85, HOUSE.z - 0.2)
    const r2 = new THREE.Mesh(eye, houseMats.glass)
    r2.position.set(0, HOUSE.h + 0.85, HOUSE.z - 0.19)
    scene.add(r1, r2)
  }
  // trois grandes cheminées de brique sur le faîte
  for (const cx of CHIMNEYS) {
    const big = cx !== CHIMNEYS[2]
    box(big ? 1.3 : 0.9, 2.6, big ? 0.9 : 0.7, cx, HOUSE.ridge + 0.5, HOUSE.z + HOUSE.d / 2, houseMats.brick)
    box(big ? 1.5 : 1.1, 0.18, big ? 1.1 : 0.9, cx, HOUSE.ridge + 1.85, HOUSE.z + HOUSE.d / 2, houseMats.brickDark)
    for (const o of big ? [-0.3, 0.3] : [0]) box(0.22, 0.4, 0.22, cx + o, HOUSE.ridge + 2.1, HOUSE.z + HOUSE.d / 2, houseMats.brickDark)
  }
  // petits balcons de fer vert sous les fenêtres de l'étage
  for (const [wx, wy, ww] of HOUSE_WINDOWS) {
    if (wy < 3) continue
    boxR(ww + 0.12, 0.05, 0.05, wx, wy + 0.5, HOUSE.z - 0.14, houseMats.green)
    boxR(ww + 0.12, 0.04, 0.05, wx, wy + 0.06, HOUSE.z - 0.14, houseMats.green)
    for (let i = 0; i <= 6; i++) boxR(0.025, 0.46, 0.025, wx - ww / 2 + (i / 6) * ww, wy + 0.28, HOUSE.z - 0.14, houseMats.green)
  }
  // rampes vertes du perron (barreaux, main courante inclinée)
  const rampe = (x: number, z0: number, z1: number, h0: number, h1: number) => {
    const len = Math.hypot(z1 - z0, h1 - h0)
    const ang = Math.atan2(h1 - h0, z1 - z0)
    for (const dy of [0.9, 0.45]) boxR(0.06, 0.06, len, x, (h0 + h1) / 2 + dy, (z0 + z1) / 2, houseMats.green, -ang)
    const n = Math.round((z1 - z0) / 0.16)
    for (let i = 0; i <= n; i++) {
      const t = i / n
      boxR(0.03, 0.9, 0.03, x, h0 + (h1 - h0) * t + 0.45, z0 + (z1 - z0) * t, houseMats.green)
    }
  }
  rampe(-1.6, HOUSE.z - 1.6, HOUSE.z - 0.1, 0.18, 0.9)
  rampe(1.6, HOUSE.z - 1.6, HOUSE.z - 0.1, 0.18, 0.9)
  // petits escaliers verts devant les portes-fenêtres, avec leurs rampes
  for (const sx of SIDE_STAIRS) {
    for (let st = 0; st < 3; st++) box(1.7, 0.18 * (st + 1), 0.3, sx, 0.09 * (st + 1), HOUSE.z - 0.95 + st * 0.3, houseMats.stone)
    rampe(sx - 0.9, HOUSE.z - 1.05, HOUSE.z - 0.1, 0.18, 0.54)
    rampe(sx + 0.9, HOUSE.z - 1.05, HOUSE.z - 0.1, 0.18, 0.54)
  }
  // la longue pergola verte le long de la façade (couverte de vigne et de roses, voir les touches)
  for (let x = -15; x <= 15.01; x += 2.5) {
    if (Math.abs(x) < 2) continue
    box(0.12, 3.15, 0.12, x, 1.575, PERGOLA_Z, houseMats.green)
    boxR(0.08, 0.08, 1.7, x, 3.12, PERGOLA_Z + 0.8, houseMats.green)
  }
  for (const side of [-1, 1]) box(13.2, 0.1, 0.1, side * 8.75, 3.15, PERGOLA_Z, houseMats.green)
  // vases de porcelaine bleu et blanc, avec leurs plantes (voir les touches)
  for (const [px, pz] of POTS) {
    const g = new THREE.CylinderGeometry(0.3, 0.22, 0.55, 18)
    houseGeos.push(g)
    const mesh = new THREE.Mesh(g, houseMats.porcelain)
    mesh.position.set(px, 0.275, pz)
    scene.add(mesh)
  }
  // bancs verts sur la terrasse de gravier
  for (const [bx, bz, rot] of BENCHES) {
    const grp = new THREE.Group()
    const part = (w: number, h: number, d: number, x: number, y: number, z: number) => {
      const g = new THREE.BoxGeometry(w, h, d)
      houseGeos.push(g)
      const m = new THREE.Mesh(g, houseMats.green)
      m.position.set(x, y, z)
      grp.add(m)
    }
    for (let i = 0; i < 5; i++) part(1.8, 0.035, 0.07, 0, 0.45, -0.18 + i * 0.09)
    for (let i = 0; i < 4; i++) part(1.8, 0.07, 0.03, 0, 0.58 + i * 0.12, 0.25)
    for (const lx of [-0.82, 0.82]) {
      part(0.06, 0.45, 0.06, lx, 0.225, -0.18)
      part(0.06, 0.95, 0.06, lx, 0.475, 0.25)
      part(0.06, 0.05, 0.5, lx, 0.68, 0.02) // accoudoirs
    }
    grp.position.set(bx, 0, bz)
    grp.rotation.y = rot
    scene.add(grp)
  }
  const props = buildProps(scene, houseMats.green, { bench: POND_BENCH, can: CAN, boat: BOAT })
  const structures = buildStructures(scene, { bridge: { x: BRIDGE_X, z0: BRIDGE_Z0, z1: BRIDGE_Z1, deckY }, willows: WILLOWS })
  cleanups.push(() => {
    props.dispose()
    structures.dispose()
    shellGeos.forEach((g) => g.dispose())
    wallMat.dispose()
    interior.dispose()
    roofGeo.dispose()
    roofMat.dispose()
    houseGeos.forEach((g) => g.dispose())
    Object.values(houseMats).forEach((m) => m.dispose())
  })

  // Derrière les arbres : un rideau sombre (aucun trou vers le ciel), puis les collines de Giverny au loin
  const ribbon = (k: number, height: (u: number) => number, color: string) => {
    const M = 480
    const pos: number[] = []
    const idx: number[] = []
    for (let m = 0; m <= M; m++) {
      const [x, z] = edgeAtU(m / M, k)
      pos.push(x, 0, z, x, height(m / M), z)
      if (m < M) idx.push(m * 2, m * 2 + 1, m * 2 + 2, m * 2 + 1, m * 2 + 3, m * 2 + 2)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setIndex(idx)
    const m = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide })
    const mesh = new THREE.Mesh(g, m)
    scene.add(mesh)
    cleanups.push(() => (g.dispose(), m.dispose()))
  }
  ribbon(1.46, (u) => 6.5 + 2 * Math.sin(u * 61) + 1.2 * Math.sin(u * 137), '#33503f')
  ribbon(1.85, (u) => 13 + 5 * Math.sin(u * Math.PI * 4 + 1) + 2 * Math.sin(u * 29), '#93a6a6')

  // Halo bleu et étoile qui flotte au-dessus de chaque fleur : on les repère de loin
  const glowTex = (() => {
    const c = document.createElement('canvas')
    c.width = c.height = 128
    const g = c.getContext('2d')!
    const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64)
    grd.addColorStop(0, 'rgba(255,255,255,1)')
    grd.addColorStop(0.25, 'rgba(160,190,255,0.7)')
    grd.addColorStop(1, 'rgba(46,91,255,0)')
    g.fillStyle = grd
    g.fillRect(0, 0, 128, 128)
    return new THREE.CanvasTexture(c)
  })()
  const starTex = (() => {
    const c = document.createElement('canvas')
    c.width = c.height = 128
    const g = c.getContext('2d')!
    g.translate(64, 64)
    g.fillStyle = '#ffffff'
    g.shadowColor = '#7da2ff'
    g.shadowBlur = 18
    g.beginPath()
    for (let i = 0; i < 8; i++) {
      const rr = i % 2 ? 9 : 46
      const a = (i / 8) * Math.PI * 2 - Math.PI / 2
      g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr)
    }
    g.closePath()
    g.fill()
    return new THREE.CanvasTexture(c)
  })()
  const glows = stations.map((st) => {
    const { x, z, water } = STATIONS[st.id]
    const y = water ? 0.45 : st.bloomed ? (st.id === 'glaieul' ? 1.8 : 1.55) : 1.25
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: '#7da2ff', blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false }))
    glow.position.set(x, y, z)
    glow.scale.setScalar(st.bloomed ? 1.8 : 1.1)
    scene.add(glow)
    const star = new THREE.Sprite(new THREE.SpriteMaterial({ map: starTex, transparent: true, depthWrite: false, fog: false }))
    star.position.set(x, y + 0.9, z)
    star.scale.setScalar(st.bloomed ? 0.45 : 0.28)
    scene.add(star)
    return { st, glow, star, y, x, z }
  })
  cleanups.push(() => {
    glowTex.dispose()
    starTex.dispose()
    glows.forEach((g) => (g.glow.material.dispose(), g.star.material.dispose()))
  })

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
  // Rendu en pleine résolution, puis filtre « huile »
  const paintRatio = () => renderer.getPixelRatio()
  // résolution adaptative : si le téléphone peine, on baisse un peu la résolution (le filtre « huile » la cache bien)
  const maxRatio = Math.min(window.devicePixelRatio || 1, 2)
  const minRatio = large ? 1 : 0.75
  let ratio = maxRatio
  composer.setPixelRatio(paintRatio())
  const renderPass = new RenderPass(scene, camera)
  composer.addPass(renderPass)
  // ordinateur : rayons de soleil entre les feuilles (avant le filtre « huile », pour qu'ils soient peints aussi)
  const sunPass = large ? new ShaderPass(SunShader) : null
  if (sunPass) composer.addPass(sunPass)
  const kuwahara = new ShaderPass(KuwaharaShader)
  composer.addPass(kuwahara)
  const canvasPass = new ShaderPass(CanvasShader)
  composer.addPass(canvasPass)
  composer.addPass(new OutputPass())

  // la vie du jardin : papillons, libellules, hirondelles, ronds dans l'eau, pétales et poussières dorées
  const life = createLife(scene, { pond: POND, fog, fogNear: 30, fogFar: 110, level: ultra ? 2 : large ? 1 : 0 })
  const sunWorld = new THREE.Vector3()
  const camFwd = new THREE.Vector3()

  cleanups.push(() => {
    life.dispose()
    strokes.dispose()
    reflected.dispose()
    mat.dispose()
    mirrorMat.dispose()
    bed.geometry.dispose()
    bedMat.dispose()
    atlas.dispose()
    sky.geometry.dispose()
    ;(sky.material as THREE.Material).dispose()
    ground.geometry.dispose()
    grassMat.dispose()
    water.geometry.dispose()
    waterMat.dispose()
  })

  let baseFov = 60
  let zoom = 1.25 // champ de vision le plus large par défaut
  const fit = () => {
    const w = canvas.clientWidth || 1
    const h = canvas.clientHeight || 1
    camera.aspect = w / h
    // champ de vision : ~95° en largeur sur ordinateur (paysage), plus ouvert en hauteur sur téléphone
    const hfov = (camera.aspect >= 1 ? 95 : 82) * (Math.PI / 180)
    baseFov = THREE.MathUtils.clamp((2 * Math.atan(Math.tan(hfov / 2) / camera.aspect) * 180) / Math.PI, 52, 80)
    camera.fov = baseFov * zoom
    camera.updateProjectionMatrix()
    renderer.setSize(w, h, false)
    composer.setSize(w, h)
    const pr = paintRatio()
    kuwahara.uniforms.uTexel.value.set(1 / (w * pr), 1 / (h * pr))
    canvasPass.uniforms.uRes.value.set(w * renderer.getPixelRatio(), h * renderer.getPixelRatio())
  }
  fit()
  const ro = new ResizeObserver(fit)
  ro.observe(canvas)
  cleanups.push(() => ro.disconnect())

  // Regard libre à 360° (un doigt ou la souris), zoom en pinçant (ou à la molette),
  // flèches à l'écran ou clavier pour avancer et reculer, comme dans un jeu à la première personne.
  // Déplacement libre dans tout le jardin : joystick (téléphone) ou clavier (ordinateur).
  // « Se balader » suit l'allée jusqu'au pont, en partant du point le plus proche.
  const L = WALK.getLength()
  const start = WALK.getPointAt(0)
  const startTan = WALK.getTangentAt(0)
  const pos = new THREE.Vector3(start.x, 0, start.z)
  let s = 0 // avancement de la balade guidée
  let yaw = Math.atan2(startTan.x, startTan.z) // regard, absolu
  let pitch = -0.06
  let auto = false // plus de balade guidée : on se déplace soi-même
  let paused = false
  let lastLook = -10
  const stick = { x: 0, y: 0 }
  const keys = new Set<string>()
  const pointers = new Map<number, { x: number; y: number }>()
  let pinch = 0
  const LOOK = large ? 0.0042 : 0.0058
  const dist = () => {
    const [a, b] = [...pointers.values()]
    return Math.hypot(a.x - b.x, a.y - b.y)
  }
  const setZoom = (z: number) => {
    zoom = THREE.MathUtils.clamp(z, 0.45, 1.25)
    camera.fov = baseFov * zoom
    camera.updateProjectionMatrix()
  }
  // Souris (ordinateur) : on tourne la tête rien qu'en bougeant la souris, sans cliquer.
  // La souris est « capturée » (Pointer Lock, comme dans les jeux PC) : elle ne bute plus contre les bords
  // de l'écran et le regard ne tourne que quand on la bouge. Échap la libère.
  const fineMouse = window.matchMedia?.('(pointer: fine)').matches ?? false
  const lock = () => {
    if (!fineMouse || disposed || paused || document.pointerLockElement === canvas) return
    try {
      const p = canvas.requestPointerLock() as unknown as Promise<void> | undefined
      p?.catch?.(() => {})
    } catch {
      /* navigateur sans Pointer Lock : le regard à la souris marche quand même, sans capture */
    }
  }
  const lockChange = () => (fresh = true)
  const hover = (e: PointerEvent) => {
    // la souris qui entre dans la fenêtre fait un grand saut : on l'ignore, et on borne chaque mouvement
    if (fresh) {
      fresh = false
      return
    }
    const k = 0.0032 * zoom
    lastLook = performance.now()
    yaw -= THREE.MathUtils.clamp(e.movementX, -80, 80) * k
    pitch = THREE.MathUtils.clamp(pitch - THREE.MathUtils.clamp(e.movementY, -80, 80) * k, -1.1, 1.1)
  }
  let fresh = true
  const leave = () => (fresh = true)
  const down = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') return lock()
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    canvas.setPointerCapture(e.pointerId)
    if (pointers.size === 2) pinch = dist()
  }
  const move = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') return hover(e)
    const p = pointers.get(e.pointerId)
    if (!p) return
    const dx = e.clientX - p.x
    const dy = e.clientY - p.y
    p.x = e.clientX
    p.y = e.clientY
    if (pointers.size >= 2) {
      const d = dist()
      if (pinch > 0 && d > 0) setZoom(zoom * (pinch / d))
      pinch = d
      return
    }
    // le doigt fait tourner la tête : vers la droite on regarde à droite, vers le haut on lève les yeux
    const k = LOOK * zoom
    lastLook = performance.now()
    yaw -= dx * k
    pitch = THREE.MathUtils.clamp(pitch - dy * k, -1.1, 1.1)
  }
  const up = (e: PointerEvent) => {
    pointers.delete(e.pointerId)
    if (pointers.size < 2) pinch = 0
  }
  const wheel = (e: WheelEvent) => {
    e.preventDefault()
    setZoom(zoom * Math.exp(e.deltaY * 0.0012))
  }
  const MOVE_KEYS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyS', 'KeyA', 'KeyD', 'KeyZ', 'KeyQ']
  const keydown = (e: KeyboardEvent) => {
    if (paused || !MOVE_KEYS.includes(e.code)) return
    e.preventDefault()
    keys.add(e.code)
    lock()
    if (!['ArrowLeft', 'ArrowRight'].includes(e.code)) auto = false
  }
  const keyup = (e: KeyboardEvent) => keys.delete(e.code)
  canvas.addEventListener('pointerdown', down)
  canvas.addEventListener('pointermove', move)
  canvas.addEventListener('pointerup', up)
  canvas.addEventListener('pointercancel', up)
  canvas.addEventListener('wheel', wheel, { passive: false })
  canvas.addEventListener('pointerleave', leave)
  window.addEventListener('blur', leave)
  document.addEventListener('pointerlockchange', lockChange)
  window.addEventListener('keydown', keydown)
  window.addEventListener('keyup', keyup)
  cleanups.push(() => {
    canvas.removeEventListener('pointerdown', down)
    canvas.removeEventListener('pointermove', move)
    canvas.removeEventListener('pointerup', up)
    canvas.removeEventListener('pointercancel', up)
    canvas.removeEventListener('wheel', wheel)
    canvas.removeEventListener('pointerleave', leave)
    window.removeEventListener('blur', leave)
    document.removeEventListener('pointerlockchange', lockChange)
    if (document.pointerLockElement === canvas) document.exitPointerLock()
    window.removeEventListener('keydown', keydown)
    window.removeEventListener('keyup', keyup)
  })

  const look = new THREE.Vector3()
  const tan = new THREE.Vector3()
  const target = new THREE.Vector3()
  let prev = performance.now()
  const t0 = prev
  const WALK_SPEED = 1.8 // mètres par seconde
  const vel = new THREE.Vector2()
  let eyeY = 1.6

  // Peut-on se tenir ici ? (pas dans l'eau sauf sur le pont, pas dans les saules, pas dans les haies)
  const free = (x: number, z: number) => {
    // la maison : le perron, la porte, puis les pièces
    if (Math.abs(x) < HOUSE.w / 2 + 0.6 && z > HOUSE.z - 1.7) {
      if (z >= HOUSE.z - 0.15) return z < HOUSE.z + 0.45 ? Math.abs(x) < 0.6 : interior.free(x, z)
      return Math.abs(x) < 1.4
    }
    if (onBridge(x, z)) return true
    if (inPond(x, z, 0.35)) return false
    for (const w of WILLOWS) if ((x - w.x) ** 2 + (z - w.z) ** 2 < 0.45) return false
    if ((x + 3.9) ** 2 + (z - 20.5) ** 2 < 0.5 || (x - 4.1) ** 2 + (z - 14.5) ** 2 < 0.5) return false // troncs des ifs
    if ((x - CAN.x) ** 2 + (z - CAN.z) ** 2 < 0.06) return false // arrosoir
    if (Math.abs(x - POND_BENCH.x) < 1.05 && Math.abs(z - POND_BENCH.z) < 0.4) return false // banc du bassin
    return insideEdge(x, z, 0.97)
  }
  // sur le pont, on reste entre les rambardes
  const wasOnBridge = () => onBridge(pos.x, pos.z)
  const tryMove = (dx: number, dz: number) => {
    const bridge = wasOnBridge()
    const ok = (x: number, z: number) => free(x, z) && (!bridge || onBridge(x, z) || !inPond(x, z, 0.35))
    if (ok(pos.x + dx, pos.z + dz)) {
      pos.x += dx
      pos.z += dz
    } else if (ok(pos.x + dx, pos.z)) pos.x += dx // on glisse le long de l'obstacle
    else if (ok(pos.x, pos.z + dz)) pos.z += dz
  }
  // point de la balade le plus proche (pour reprendre la balade guidée d'où l'on est)
  const nearestS = () => {
    let best = 0
    let bd = Infinity
    for (let i = 0; i <= 200; i++) {
      WALK.getPointAt(i / 200, target)
      const d = (target.x - pos.x) ** 2 + (target.z - pos.z) ** 2
      if (d < bd) {
        bd = d
        best = i / 200
      }
    }
    return best
  }

  // ---------- la maison ouverte : porte qui s'ouvre quand on approche, petit mot dans l'entrée ----------
  let lastSpot: GardenSpot = null
  let doorT = 1
  const goToEntrance = () => {
    vel.set(0, 0)
    pos.set(interior.spawn.x, 0, interior.spawn.z)
    yaw = interior.spawn.yaw
    pitch = -0.04
    eyeY = FLOOR_Y + 1.6
  }
  goToEntrance()
  /** hauteur du sol : 0 dans le jardin, montée du perron, rez-de-chaussée à 0,9 m dans la maison */
  const floorAt = (x: number, z: number) => {
    if (Math.abs(x) < HOUSE.w / 2 && z >= HOUSE.z - 0.2) return FLOOR_Y
    if (Math.abs(x) < 1.6 && z > HOUSE.z - 1.6) return THREE.MathUtils.clamp(((z - (HOUSE.z - 1.6)) / 1.4) * FLOOR_Y, 0, FLOOR_Y)
    return 0
  }

  // limiter à 30 images/s sur téléphone (moins de chauffe, batterie qui tient), et mesurer la fluidité
  const frameMin = large ? 0 : 31
  let lastFrame = 0
  let acc = 0
  let accN = 0
  let goodWindows = 0
  const targetMs = large ? 17 : 34
  const adapt = (interval: number) => {
    acc += interval
    accN++
    if (acc < 2000) return
    const avg = acc / accN
    acc = 0
    accN = 0
    let next = ratio
    if (avg > targetMs * 1.35 && ratio > minRatio) {
      next = Math.max(minRatio, ratio - 0.2)
      goodWindows = 0
    } else if (avg < targetMs * 1.08) {
      if (++goodWindows >= 3 && ratio < maxRatio) {
        next = Math.min(maxRatio, ratio + 0.1)
        goodWindows = 0
      }
    } else goodWindows = 0
    if (next !== ratio) {
      ratio = next
      renderer.setPixelRatio(ratio)
      composer.setPixelRatio(ratio)
      fit()
    }
  }

  let lastNear: StationId | null = null
  let flyY = 0 // build démo : vue d'en haut pour vérifier le plan
  const loop = (now: number) => {
    if (disposed) return
    // le premier horodatage d'animation peut précéder performance.now() : jamais de pas nul ou négatif
    const dt = THREE.MathUtils.clamp((now - prev) / 1000, 0.001, 0.07)
    const t = (now - t0) / 1000
    if (paused) {
      prev = now
      raf = requestAnimationFrame(loop)
      return
    }
    if (frameMin && now - lastFrame < frameMin) {
      raf = requestAnimationFrame(loop)
      return
    }
    prev = now
    if (lastFrame) adapt(now - lastFrame)
    lastFrame = now

    // entrées : joystick + clavier (ZQSD / WASD / flèches)
    const kf = (keys.has('ArrowUp') || keys.has('KeyW') || keys.has('KeyZ') ? 1 : 0) - (keys.has('ArrowDown') || keys.has('KeyS') ? 1 : 0)
    const ks = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') || keys.has('KeyQ') ? 1 : 0)
    const turn = (keys.has('ArrowLeft') ? 1 : 0) - (keys.has('ArrowRight') ? 1 : 0)
    yaw += turn * dt * 1.7
    let fwd = THREE.MathUtils.clamp(stick.y + kf, -1, 1)
    let side = THREE.MathUtils.clamp(stick.x + ks, -1, 1)
    const mag = Math.hypot(fwd, side)
    if (mag > 1) {
      fwd /= mag
      side /= mag
    }
    if (mag > 0.05) auto = false

    let wantX = 0
    let wantZ = 0
    if (auto) {
      // balade guidée : on avance le long de l'allée, le regard suit doucement (sauf si on regarde ailleurs)
      s = THREE.MathUtils.clamp(s + (WALK_SPEED * 0.45 * dt) / L, 0, 1)
      WALK.getPointAt(s, target)
      WALK.getTangentAt(s, tan)
      const k = 1 - Math.exp(-dt * 2.5)
      wantX = ((target.x - pos.x) * k) / dt
      wantZ = ((target.z - pos.z) * k) / dt
      if (now - lastLook > 2500) {
        let d = Math.atan2(tan.x, tan.z) - yaw
        d = Math.atan2(Math.sin(d), Math.cos(d))
        yaw += d * (1 - Math.exp(-dt * 0.8))
      }
      if (s >= 1) auto = false
    } else {
      const fx = Math.sin(yaw)
      const fz = Math.cos(yaw)
      // à droite du regard : (-cos, sin) dans ce repère
      wantX = (fx * fwd - fz * side) * WALK_SPEED
      wantZ = (fz * fwd + fx * side) * WALK_SPEED
    }
    const kv = 1 - Math.exp(-dt * 6)
    vel.x += (wantX - vel.x) * kv
    vel.y += (wantZ - vel.y) * kv
    if (auto) {
      pos.x += vel.x * dt
      pos.z += vel.y * dt
    } else tryMove(vel.x * dt, vel.y * dt)

    // hauteur des yeux : monte et descend avec le tablier du pont
    const wantEye = onBridge(pos.x, pos.z) ? 1.25 + deckY(THREE.MathUtils.clamp(pos.z, BRIDGE_Z1, BRIDGE_Z0)) : floorAt(pos.x, pos.z) + 1.6
    eyeY += (wantEye - eyeY) * (1 - Math.exp(-dt * 8))
    const sp = vel.length()
    const bob = sp > 0.1 ? Math.sin(t * 7) * 0.02 * Math.min(1, sp / WALK_SPEED) : 0
    const camY = eyeY + bob + flyY
    camera.position.set(pos.x, camY, pos.z)
    look.set(pos.x + Math.sin(yaw) * Math.cos(pitch), camY + Math.sin(pitch), pos.z + Math.cos(yaw) * Math.cos(pitch))
    camera.lookAt(look)
    // la porte s'ouvre quand on s'en approche (de dehors comme de dedans), se referme quand on s'éloigne
    const nearDoor = Math.abs(pos.x) < 2.2 && Math.abs(pos.z - HOUSE.z) < 3.2
    const doorTo = nearDoor ? 1 : 0
    doorT += (doorTo - doorT) * (1 - Math.exp(-dt * 4))
    interior.setDoor(doorT)
    for (const { pivot, side } of outerLeaves) pivot.rotation.y = side * doorT * 1.6
    const spot: GardenSpot = interior.atNote(pos.x, pos.z) ? 'note' : null
    if (spot !== lastSpot) {
      lastSpot = spot
      opts.onSpot?.(spot)
    }
    mat.uniforms.uTime.value = t
    mirrorMat.uniforms.uTime.value = t
    grassMat.uniforms.uTime.value = t
    waterMat.uniforms.uTime.value = t
    ;(sky.material as THREE.ShaderMaterial).uniforms.uTime.value = t
    sky.position.copy(camera.position)
    life.update(t, (canvas.clientHeight || 1) * renderer.getPixelRatio())
    props.update(t)
    if (sunPass) {
      // position du soleil à l'écran ; les rayons s'effacent quand on lui tourne le dos
      camera.getWorldDirection(camFwd)
      const facing = camFwd.dot(SUN_DIR)
      sunWorld.copy(SUN_DIR).multiplyScalar(100).add(camera.position).project(camera)
      const k = THREE.MathUtils.smoothstep(facing, 0.25, 0.75) * 0.9
      sunPass.enabled = k > 0.01
      sunPass.uniforms.uStrength.value = k
      sunPass.uniforms.uSun.value.set(sunWorld.x * 0.5 + 0.5, sunWorld.y * 0.5 + 0.5)
      sunPass.uniforms.uAspect.value = camera.aspect
    }
    // fleurs : halo qui respire, étoile qui flotte ; fleur la plus proche signalée à l'interface
    let nearest: StationId | null = null
    let nd = NEAR * NEAR
    for (const g of glows) {
      const pulse = 0.5 + 0.5 * Math.sin(t * 2 + g.x)
      g.glow.material.opacity = g.st.bloomed ? 0.45 + pulse * 0.4 : 0.18 + pulse * 0.15
      g.star.position.y = g.y + 0.85 + Math.sin(t * 1.4 + g.z) * 0.12
      g.star.material.rotation = t * 0.4
      const d = (g.x - pos.x) ** 2 + (g.z - pos.z) ** 2
      if (d < nd) {
        nd = d
        nearest = g.st.id
      }
    }
    if (nearest !== lastNear) {
      lastNear = nearest
      opts.onNear?.(nearest)
    }
    composer.render()
    opts.onProgress?.(auto ? s : -1)
    raf = requestAnimationFrame(loop)
  }
  raf = requestAnimationFrame(loop)
  // Accès de test (build démo uniquement) : se placer à un endroit précis de la balade
  if (import.meta.env.VITE_DEMO) {
    ;(window as unknown as { __gvAt?: (x: number, z: number, y: number, p: number, h?: number) => void }).__gvAt = (x, z, y, p, h = 0) => {
      flyY = h
      auto = false
      vel.set(0, 0)
      pos.set(x, 0, z)
      yaw = y
      pitch = p
    }
    ;(window as unknown as { __gv?: (p: number) => void }).__gv = (p: number) => {
      auto = false
      vel.set(0, 0)
      s = p
      WALK.getPointAt(p, target)
      WALK.getTangentAt(p, tan)
      pos.set(target.x, 0, target.z)
      yaw = Math.atan2(tan.x, tan.z)
    }
  }

  return {
    setAuto: (on) => {
      if (on) {
        s = nearestS()
        if (s >= 0.99) s = 0
        if (s === 0) {
          // retour au début de l'allée
          WALK.getPointAt(0, target)
          pos.set(target.x, 0, target.z)
        }
      }
      auto = on
    },
    setPaused: (on) => {
      paused = on
      keys.clear()
      stick.x = stick.y = 0
      vel.set(0, 0)
      if (on && document.pointerLockElement === canvas) document.exitPointerLock()
      prev = performance.now()
    },
    lockPointer: () => lock(),
    setPaintings: (urls) => interior.setPaintings(urls),
    goToEntrance,
    setStick: (x, y) => {
      stick.x = x
      stick.y = y
    },
    stop: () => {
      disposed = true
      cancelAnimationFrame(raf)
      cleanups.forEach((f) => f())
      renderer.dispose()
    },
  }
}
