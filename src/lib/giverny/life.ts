import * as THREE from 'three'

// La vie du jardin : papillons au-dessus des massifs, libellules sur le bassin, hirondelles dans le ciel,
// ronds dans l'eau, pétales qui tombent des arceaux et de la glycine, poussières dorées dans la lumière.
// Tout est animé dans les shaders (aucun calcul par élément côté JavaScript) : léger même sur téléphone.

export interface LifeOptions {
  pond: { x: number; z: number; rx: number; rz: number }
  fog: THREE.Color
  fogNear: number
  fogFar: number
  /** 0 téléphone, 1 ordinateur, 2 écran Retina */
  level: 0 | 1 | 2
}

export interface Life {
  update(t: number, pixelHeight: number): void
  /** couleur de la lumière, et nuit (0 à 1) : la nuit, papillons, libellules et hirondelles dorment */
  setLight(tint: THREE.Vector3, night: number): void
  dispose(): void
}

const FOG_GLSL = /* glsl */ `
  uniform vec3 uFog; uniform vec2 uFogRange; uniform vec3 uTint; uniform float uVis;
  float fogK(float depth) { return smoothstep(uFogRange.x, uFogRange.y, depth); }
`

function rand(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

// ---------- Textures peintes (canvas) ----------

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  draw(c.getContext('2d')!)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/** Aile droite de papillon (le corps est au bord gauche de la texture), en niveaux de gris teintés ensuite */
const butterflyWing = () =>
  canvasTex(64, 64, (g) => {
    g.fillStyle = '#ffffff'
    g.beginPath()
    g.moveTo(0, 30)
    g.bezierCurveTo(14, -2, 60, 2, 58, 22) // aile avant
    g.bezierCurveTo(56, 32, 30, 34, 22, 33)
    g.bezierCurveTo(44, 38, 50, 58, 34, 62) // aile arrière
    g.bezierCurveTo(18, 64, 6, 46, 0, 36)
    g.closePath()
    g.fill()
    // bord sombre et taches, comme de petites touches
    g.globalCompositeOperation = 'source-atop'
    g.strokeStyle = 'rgba(40,30,40,0.55)'
    g.lineWidth = 5
    g.stroke()
    g.fillStyle = 'rgba(40,30,40,0.45)'
    for (const [x, y, r] of [[44, 14, 3.5], [36, 50, 3], [50, 22, 2.2]]) {
      g.beginPath()
      g.arc(x, y, r, 0, Math.PI * 2)
      g.fill()
    }
    g.fillStyle = 'rgba(30,24,30,0.9)'
    g.fillRect(0, 22, 3, 22) // moitié du corps
  })

/** Aile de libellule (fine, transparente, nervurée) avec la moitié du corps bleu */
const dragonflyWing = () =>
  canvasTex(64, 32, (g) => {
    g.fillStyle = 'rgba(230,240,255,0.55)'
    for (const [y, l] of [[9, 62], [22, 56]]) {
      g.beginPath()
      g.ellipse(l / 2 + 2, y, l / 2, 5, 0, 0, Math.PI * 2)
      g.fill()
    }
    g.strokeStyle = 'rgba(255,255,255,0.8)'
    g.lineWidth = 1
    g.beginPath()
    g.moveTo(2, 9)
    g.lineTo(62, 9)
    g.moveTo(2, 22)
    g.lineTo(56, 22)
    g.stroke()
    g.fillStyle = '#2e6fd8'
    g.fillRect(0, 4, 3, 24)
  })

/** Hirondelle : silhouette sombre, une aile (le corps au bord gauche) */
const birdWing = () =>
  canvasTex(64, 32, (g) => {
    g.fillStyle = '#ffffff'
    g.beginPath()
    g.moveTo(0, 12)
    g.quadraticCurveTo(30, 2, 63, 10)
    g.quadraticCurveTo(34, 12, 0, 22)
    g.closePath()
    g.fill()
    g.fillRect(0, 8, 4, 18)
  })

/** Rond dans l'eau, pétale, poussière : textures douces */
const softDot = () =>
  canvasTex(32, 32, (g) => {
    const r = g.createRadialGradient(16, 16, 0, 16, 16, 16)
    r.addColorStop(0, 'rgba(255,255,255,1)')
    r.addColorStop(0.4, 'rgba(255,255,255,0.6)')
    r.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = r
    g.fillRect(0, 0, 32, 32)
  })
const petalTex = () =>
  canvasTex(32, 32, (g) => {
    g.fillStyle = '#ffffff'
    g.beginPath()
    g.ellipse(16, 16, 13, 7, 0.6, 0, Math.PI * 2)
    g.fill()
    g.globalCompositeOperation = 'source-atop'
    g.fillStyle = 'rgba(0,0,0,0.12)'
    g.fillRect(16, 0, 16, 32)
  })

// ---------- Volants : papillons, libellules, hirondelles ----------

interface FlyerKind {
  count: number
  tex: THREE.Texture
  /** taille d'une aile (largeur, longueur) en mètres */
  size: [number, number]
  flapSpeed: number
  flapAmp: number
  /** 0 : boucles autour d'un point ; 1 : grands cercles (oiseaux) ; 2 : vol saccadé (libellules) */
  path: 0 | 1 | 2
  colors: string[]
  place: (r: () => number) => { x: number; y: number; z: number; radius: number; s1: number; s2: number }
}

function flyers(kind: FlyerKind, o: LifeOptions, seed: number) {
  const base = new THREE.BufferGeometry()
  // deux ailes (gauche = -1, droite = +1), chacune un quad : u de la reliure vers le bout, v d'avant en arrière
  const pos: number[] = []
  const uvs: number[] = []
  const idx: number[] = []
  for (const side of [-1, 1]) {
    const b = pos.length / 3
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      pos.push(side, u, v) // x = côté, y = u, z = v (déplacés dans le shader)
      uvs.push(u, v)
    }
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3)
  }
  base.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  base.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  base.setIndex(idx)

  const geo = new THREE.InstancedBufferGeometry()
  geo.setIndex(base.index)
  geo.setAttribute('position', base.getAttribute('position'))
  geo.setAttribute('uv', base.getAttribute('uv'))
  geo.instanceCount = kind.count
  const anchor = new Float32Array(kind.count * 3)
  const params = new Float32Array(kind.count * 4)
  const color = new Float32Array(kind.count * 3)
  const r = rand(seed)
  const c = new THREE.Color()
  for (let i = 0; i < kind.count; i++) {
    const p = kind.place(r)
    anchor.set([p.x, p.y, p.z], i * 3)
    params.set([p.radius, p.s1, p.s2, r() * 100], i * 4)
    c.set(kind.colors[Math.floor(r() * kind.colors.length)])
    color.set([c.r, c.g, c.b], i * 3)
  }
  geo.setAttribute('aAnchor', new THREE.InstancedBufferAttribute(anchor, 3))
  geo.setAttribute('aParams', new THREE.InstancedBufferAttribute(params, 4))
  geo.setAttribute('aColor', new THREE.InstancedBufferAttribute(color, 3))
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 400)

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uTex: { value: kind.tex },
      uSize: { value: new THREE.Vector2(...kind.size) },
      uFlap: { value: new THREE.Vector2(kind.flapSpeed, kind.flapAmp) },
      uPath: { value: kind.path },
      uPond: { value: new THREE.Vector4(o.pond.x, o.pond.z, o.pond.rx, o.pond.rz) },
      uFog: { value: o.fog },
      uFogRange: { value: new THREE.Vector2(o.fogNear, o.fogFar) },
      uTint: { value: new THREE.Vector3(1, 1, 1) },
      uVis: { value: 1 },
    },
    vertexShader: /* glsl */ `
      uniform float uTime; uniform vec2 uSize; uniform vec2 uFlap; uniform float uPath; uniform vec4 uPond;
      attribute vec3 aAnchor; attribute vec4 aParams; attribute vec3 aColor;
      varying vec2 vUv; varying vec3 vColor; varying float vDepth; varying float vShade;
      vec3 at(float t) {
        float r = aParams.x, s1 = aParams.y, s2 = aParams.z, ph = aParams.w;
        if (uPath < 0.5) {
          return aAnchor + vec3(r * sin(t * s1 + ph) + 0.4 * sin(t * 2.3 + ph * 2.0), 0.25 * sin(t * 1.7 + ph) + 0.1 * sin(t * 5.0 + ph), r * cos(t * s2 + ph * 1.3));
        } else if (uPath < 1.5) {
          return aAnchor + vec3(r * sin(t * s1 + ph), 1.5 * sin(t * 0.4 + ph), r * cos(t * s1 + ph));
        }
        // libellule : avance par à-coups au-dessus du bassin, puis fait du surplace
        float tt = t * s1 + 0.9 * sin(t * s2 + ph) + ph;
        vec2 q = vec2(sin(tt) * 0.75 + 0.15 * sin(tt * 3.1), cos(tt * 0.8 + ph) * 0.7);
        return vec3(uPond.x + q.x * uPond.z * r, aAnchor.y + 0.12 * sin(t * 3.0 + ph), uPond.y + q.y * uPond.w * r);
      }
      void main() {
        float ph = aParams.w;
        vec3 p0 = at(uTime);
        vec3 dir = at(uTime + 0.05) - p0;
        float yaw = atan(dir.x, dir.z);
        float flap = uPath > 1.5
          ? 0.15 + 0.25 * sin(uTime * uFlap.x + ph)
          : 0.25 + uFlap.y * abs(sin(uTime * uFlap.x + ph));
        float side = position.x;
        float u = position.y;
        float v = position.z - 0.5;
        // l'aile tourne autour de l'axe du corps (avant-arrière)
        vec3 local = vec3(side * u * uSize.x * cos(flap), u * uSize.x * sin(flap), v * uSize.y);
        float cy = cos(yaw), sy = sin(yaw);
        vec3 w = vec3(local.x * cy + local.z * sy, local.y, -local.x * sy + local.z * cy);
        vec4 mv = modelViewMatrix * vec4(p0 + w, 1.0);
        gl_Position = projectionMatrix * mv;
        vDepth = -mv.z;
        vUv = vec2(u, position.z); // avant de l'aile = haut de la texture
        vColor = aColor;
        vShade = 0.75 + 0.25 * cos(flap);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uTex;
      ${FOG_GLSL}
      varying vec2 vUv; varying vec3 vColor; varying float vDepth; varying float vShade;
      void main() {
        vec4 t = texture2D(uTex, vUv);
        if (t.a < 0.08) discard;
        if (uVis < 0.02) discard;
        vec3 col = t.rgb * vColor * vShade * uTint;
        col = mix(col, uFog, fogK(vDepth));
        gl_FragColor = vec4(col, t.a * uVis);
        #include <colorspace_fragment>
      }`,
  })
  const mesh = new THREE.Mesh(geo, mat)
  mesh.frustumCulled = false
  return { mesh, mat, dispose: () => (geo.dispose(), base.dispose(), mat.dispose()) }
}

// ---------- Ronds dans l'eau ----------

function ripples(count: number, o: LifeOptions) {
  const base = new THREE.PlaneGeometry(1, 1)
  base.rotateX(-Math.PI / 2)
  const geo = new THREE.InstancedBufferGeometry()
  geo.setIndex(base.index)
  geo.setAttribute('position', base.getAttribute('position'))
  geo.setAttribute('uv', base.getAttribute('uv'))
  geo.instanceCount = count
  const seeds = new Float32Array(count * 2)
  const r = rand(77)
  for (let i = 0; i < count; i++) seeds.set([r() * 50, 3 + r() * 4], i * 2)
  geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 2))
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(o.pond.x, 0, o.pond.z), 20)
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uPond: { value: new THREE.Vector4(o.pond.x, o.pond.z, o.pond.rx, o.pond.rz) },
      uFog: { value: o.fog },
      uFogRange: { value: new THREE.Vector2(o.fogNear, o.fogFar) },
      uTint: { value: new THREE.Vector3(1, 1, 1) },
      uVis: { value: 1 },
    },
    vertexShader: /* glsl */ `
      uniform float uTime; uniform vec4 uPond; attribute vec2 aSeed;
      varying vec2 vUv; varying float vLife; varying float vDepth;
      float hash(float n) { return fract(sin(n) * 43758.5453); }
      void main() {
        float k = (uTime + aSeed.x) / aSeed.y;
        float cycle = floor(k);
        vLife = fract(k);
        // nouveau rond, nouvel endroit (dans le bassin, loin des bords)
        float a = hash(cycle * 12.9 + aSeed.x) * 6.2832;
        float d = sqrt(hash(cycle * 7.3 + aSeed.x * 3.1)) * 0.75;
        vec3 c = vec3(uPond.x + cos(a) * d * uPond.z, 0.03, uPond.y + sin(a) * d * uPond.w);
        float s = 0.2 + vLife * 1.6;
        vec4 mv = modelViewMatrix * vec4(c + position * s, 1.0);
        gl_Position = projectionMatrix * mv;
        vUv = uv;
        vDepth = -mv.z;
      }`,
    fragmentShader: /* glsl */ `
      ${FOG_GLSL}
      varying vec2 vUv; varying float vLife; varying float vDepth;
      void main() {
        float d = length(vUv - 0.5) * 2.0;
        float ring = smoothstep(0.78, 0.9, d) * (1.0 - smoothstep(0.92, 1.0, d)) + 0.5 * smoothstep(0.5, 0.58, d) * (1.0 - smoothstep(0.6, 0.68, d));
        float a = ring * (1.0 - vLife) * 0.55 * (1.0 - fogK(vDepth));
        if (a < 0.01) discard;
        gl_FragColor = vec4(vec3(0.93, 0.95, 1.0) * uTint, a);
        #include <colorspace_fragment>
      }`,
  })
  const mesh = new THREE.Mesh(geo, mat)
  mesh.renderOrder = 2
  return { mesh, mat, dispose: () => (geo.dispose(), base.dispose(), mat.dispose()) }
}

// ---------- Pétales et poussières dorées ----------

interface Emitter {
  /** centre et demi-taille de la zone */
  c: [number, number, number]
  h: [number, number, number]
  weight: number
}

function particles(count: number, emitters: Emitter[], opts: { tex: THREE.Texture; colors: string[]; size: number; fall: number; twinkle: boolean }, o: LifeOptions, seed: number) {
  const geo = new THREE.BufferGeometry()
  const pos = new Float32Array(count * 3)
  const extra = new Float32Array(count * 4)
  const col = new Float32Array(count * 3)
  const r = rand(seed)
  const total = emitters.reduce((a, e) => a + e.weight, 0)
  const c = new THREE.Color()
  for (let i = 0; i < count; i++) {
    let pick = r() * total
    const e = emitters.find((em) => (pick -= em.weight) <= 0) ?? emitters[0]
    pos.set([e.c[0] + (r() * 2 - 1) * e.h[0], e.c[1] + (r() * 2 - 1) * e.h[1], e.c[2] + (r() * 2 - 1) * e.h[2]], i * 3)
    // hauteur de chute (boucle), phase, taille, vitesse
    extra.set([e.h[1] * 2, r() * 100, 0.6 + r() * 0.8, 0.6 + r() * 0.8], i * 4)
    c.set(opts.colors[Math.floor(r() * opts.colors.length)])
    col.set([c.r, c.g, c.b], i * 3)
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geo.setAttribute('aExtra', new THREE.BufferAttribute(extra, 4))
  geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3))
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 400)
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uTex: { value: opts.tex },
      uScale: { value: 400 },
      uSize: { value: opts.size },
      uFall: { value: opts.fall },
      uTwinkle: { value: opts.twinkle ? 1 : 0 },
      uFog: { value: o.fog },
      uFogRange: { value: new THREE.Vector2(o.fogNear, o.fogFar) },
      uTint: { value: new THREE.Vector3(1, 1, 1) },
      uVis: { value: 1 },
    },
    vertexShader: /* glsl */ `
      uniform float uTime; uniform float uScale; uniform float uSize; uniform float uFall; uniform float uTwinkle;
      attribute vec4 aExtra; attribute vec3 aColor;
      varying vec3 vColor; varying float vDepth; varying float vAlpha; varying float vRot;
      void main() {
        float ph = aExtra.y;
        vec3 p = position;
        float drop = mod(uTime * uFall * aExtra.w + ph, aExtra.x);
        p.y -= drop - aExtra.x * 0.5;
        // le vent pousse et fait tournoyer
        p.x += sin(uTime * 0.6 * aExtra.w + ph) * 0.45 + drop * 0.12 * (1.0 - uTwinkle);
        p.z += cos(uTime * 0.5 + ph * 1.7) * 0.35;
        p.y += uTwinkle * sin(uTime * 0.8 + ph) * 0.25;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        vDepth = -mv.z;
        gl_PointSize = clamp(uSize * aExtra.z * uScale / vDepth, 0.0, 48.0);
        vColor = aColor;
        float edge = smoothstep(0.0, 0.12, drop / aExtra.x) * (1.0 - smoothstep(0.85, 1.0, drop / aExtra.x));
        vAlpha = mix(edge, 0.35 + 0.65 * abs(sin(uTime * 1.3 + ph)), uTwinkle);
        vRot = uTime * (0.8 + aExtra.w) + ph;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uTex;
      ${FOG_GLSL}
      varying vec3 vColor; varying float vDepth; varying float vAlpha; varying float vRot;
      void main() {
        vec2 q = gl_PointCoord - 0.5;
        float c = cos(vRot), s = sin(vRot);
        q = mat2(c, -s, s, c) * q + 0.5;
        vec4 t = texture2D(uTex, q);
        float a = t.a * vAlpha * (1.0 - fogK(vDepth)) * uVis;
        if (a < 0.02) discard;
        gl_FragColor = vec4(mix(t.rgb * vColor * uTint, uFog, fogK(vDepth)), a);
        #include <colorspace_fragment>
      }`,
  })
  const pts = new THREE.Points(geo, mat)
  pts.frustumCulled = false
  return { mesh: pts, mat, dispose: () => (geo.dispose(), mat.dispose()) }
}

// ---------- Assemblage ----------

export function createLife(scene: THREE.Scene, o: LifeOptions): Life {
  const L = o.level
  const n = (phone: number, pc: number, ultra: number) => [phone, pc, ultra][L]
  const P = o.pond
  const textures = [butterflyWing(), dragonflyWing(), birdWing(), softDot(), petalTex()]
  const [bTex, dTex, birdTex, dotTex, pTex] = textures
  const parts: { mesh: THREE.Object3D; mat: THREE.ShaderMaterial; dispose: () => void }[] = []

  // Papillons : au-dessus des massifs du Clos normand, le long de l'allée et des berges
  parts.push(
    flyers(
      {
        count: n(12, 26, 40),
        tex: bTex,
        size: [0.13, 0.15],
        flapSpeed: 16,
        flapAmp: 1.05,
        path: 0,
        colors: ['#fff7e8', '#ffe27a', '#ffb347', '#9fc4ff', '#f6c1d8', '#ffffff'],
        place: (r) => {
          const zone = r()
          const x = zone < 0.75 ? (r() < 0.5 ? -1 : 1) * (2.5 + r() * 14) : (r() * 2 - 1) * 8
          const z = zone < 0.75 ? 1 + r() * 21 : P.z + P.rz + 0.8 + r() * 2.5
          return { x, y: 0.55 + r() * 0.7, z, radius: 0.6 + r() * 1.6, s1: 0.25 + r() * 0.35, s2: 0.2 + r() * 0.3 }
        },
      },
      o,
      11,
    ),
  )
  // Libellules bleues au ras du bassin
  parts.push(
    flyers(
      {
        count: n(4, 8, 12),
        tex: dTex,
        size: [0.07, 0.035],
        flapSpeed: 60,
        flapAmp: 0.3,
        path: 2,
        colors: ['#ffffff', '#dbe9ff'],
        place: (r) => ({ x: P.x, y: 0.35 + r() * 0.5, z: P.z, radius: 0.55 + r() * 0.4, s1: 0.35 + r() * 0.35, s2: 0.7 + r() * 0.8 }),
      },
      o,
      23,
    ),
  )
  // Hirondelles très haut dans le ciel
  parts.push(
    flyers(
      {
        count: n(3, 6, 9),
        tex: birdTex,
        size: [0.34, 0.16],
        flapSpeed: 7,
        flapAmp: 0.7,
        path: 1,
        colors: ['#3a3f58', '#4a4e66'],
        place: (r) => ({ x: (r() * 2 - 1) * 10, y: 14 + r() * 10, z: 2 + (r() * 2 - 1) * 12, radius: 10 + r() * 18, s1: (r() < 0.5 ? -1 : 1) * (0.12 + r() * 0.12), s2: 0 }),
      },
      o,
      37,
    ),
  )
  // Ronds dans l'eau
  parts.push(ripples(n(6, 10, 16), o))
  // Pétales : roses des arceaux de l'allée, glycine du pont, arbres fruitiers du Clos
  if (L > 0)
    parts.push(
      particles(
        n(0, 520, 950),
        [
          { c: [0, 1.7, 10.5], h: [1.6, 1.7, 14], weight: 4 },
          { c: [1.5, 2.1, P.z], h: [1.2, 1.7, P.rz + 0.6], weight: 2 },
          { c: [-9, 1.3, 12], h: [6, 1.3, 9], weight: 1.5 },
          { c: [9, 1.3, 12], h: [6, 1.3, 9], weight: 1.5 },
        ],
        { tex: pTex, colors: ['#f7c6d6', '#fde7ef', '#ffffff', '#d8b4f0', '#f4a7b9'], size: 0.06, fall: 0.35, twinkle: false },
        o,
        51,
      ),
    )
  // Poussières dorées qui flottent dans la lumière (ordinateur)
  if (L > 0)
    parts.push(
      particles(
        n(0, 300, 600),
        [
          { c: [0, 1.6, 8], h: [10, 1.2, 14], weight: 3 },
          { c: [0, 1.4, P.z], h: [P.rx, 1, P.rz + 2], weight: 1.5 },
        ],
        { tex: dotTex, colors: ['#fff3c4', '#ffe9a8', '#ffffff'], size: 0.035, fall: 0.02, twinkle: true },
        o,
        63,
      ),
    )
  for (const p of parts) scene.add(p.mesh)
  // ce qui reste la nuit : les ronds dans l'eau (4e) et les pétales (5e)
  const staysAtNight = (i: number) => i === 3 || i === 4

  return {
    setLight(tint, night) {
      parts.forEach((p, i) => {
        ;(p.mat.uniforms.uTint.value as THREE.Vector3).copy(tint)
        const vis = staysAtNight(i) ? 1 : 1 - night
        p.mat.uniforms.uVis.value = vis
        p.mesh.visible = vis > 0.02
      })
    },
    update(t, pixelHeight) {
      for (const p of parts) {
        p.mat.uniforms.uTime.value = t
        if (p.mat.uniforms.uScale) p.mat.uniforms.uScale.value = pixelHeight * 0.6
      }
    },
    dispose() {
      for (const p of parts) {
        scene.remove(p.mesh)
        p.dispose()
      }
      textures.forEach((t) => t.dispose())
    },
  }
}
