// Le nymphéa, pour la grande fan de Monet : un bassin peint à touches impressionnistes,
// des feuilles rondes qui flottent et une fleur qui s'ouvre à plat sur l'eau, faite de vos souvenirs.
// Moteur repris de la fleur « je t'aime » (MIT, voir src/lib/rose/LICENSE).

import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'

import { createRoseMaterial } from '../rose/roseShaders'
import type { Buffers } from '../glaieul/geometry'
import { createReasonAtlas } from '../glaieul/reasonAtlas'
import { buildNymphea } from './geometry'

const clamp01 = (x: number) => Math.min(1, Math.max(0, x))
const smooth = (a: number, b: number, x: number) => {
  const k = clamp01((x - a) / (b - a))
  return k * k * (3 - 2 * k)
}

const DURATION = 19
export type NympheaTick = { t: number; phase: 'gather' | 'bloom' | 'love' }
export type NympheaHandle = { replay: () => void; skip: () => void; stop: () => void }

// Caméra : d'abord au-dessus du bassin, puis elle descend en tournant autour de la fleur
const KEYS: [number, [number, number, number], [number, number, number]][] = [
  [0, [0, 10, 0.6], [0, 0, 0]],
  [3.5, [0.4, 6.5, 3.2], [0, 0, 0]],
  [7.5, [3.2, 2.6, 3.0], [0, 0.25, 0]],
  [11.5, [-2.6, 1.9, 2.8], [0, 0.3, 0]],
  [15, [0, 4.4, 5.4], [0, 0.1, 0]],
]
const FINAL_POS = new THREE.Vector3(0, 4.4, 5.4)
const FINAL_TARGET = new THREE.Vector3(0, 0.1, 0)

function sampleCamera(t: number, pos: THREE.Vector3, target: THREE.Vector3) {
  for (let i = 0; i < KEYS.length - 1; i++) {
    const [t0, p0, g0] = KEYS[i]
    const [t1, p1, g1] = KEYS[i + 1]
    if (t <= t1) {
      const k = smooth(t0, t1, Math.max(t, t0))
      pos.set(p0[0] + (p1[0] - p0[0]) * k, p0[1] + (p1[1] - p0[1]) * k, p0[2] + (p1[2] - p0[2]) * k)
      target.set(g0[0] + (g1[0] - g0[0]) * k, g0[1] + (g1[1] - g0[1]) * k, g0[2] + (g1[2] - g0[2]) * k)
      return
    }
  }
  pos.copy(FINAL_POS)
  target.copy(FINAL_TARGET)
}

/** L'eau du bassin, peinte à petites touches comme une toile de Monet (bleus, violets, verts, reflets roses) */
function pondMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vXZ;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vXZ = w.xz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vXZ;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
      }
      float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * noise(p); p *= 2.03; a *= 0.5; } return s; }
      // Une couche de touches de pinceau horizontales : chaque cellule = un coup de pinceau allongé
      float strokes(vec2 p, float scale, float seed) {
        vec2 q = p * vec2(scale * 0.45, scale * 1.6);
        vec2 id = floor(q);
        vec2 f = fract(q) - 0.5;
        float h = hash(id + seed);
        f.x += (h - 0.5) * 0.5;
        float d = length(f * vec2(0.9, 2.6));
        return smoothstep(0.5, 0.15, d) * step(0.35, h);
      }
      void main() {
        vec2 p = vXZ + vec2(uTime * 0.05, uTime * 0.02);
        float n = fbm(p * 0.35);
        vec3 deep = vec3(0.07, 0.11, 0.32);
        vec3 violet = vec3(0.26, 0.2, 0.5);
        vec3 teal = vec3(0.12, 0.36, 0.42);
        vec3 sky = vec3(0.55, 0.65, 0.95);
        vec3 rose = vec3(0.85, 0.6, 0.78);
        vec3 col = mix(deep, violet, smoothstep(0.35, 0.7, n));
        col = mix(col, teal, smoothstep(0.55, 0.8, fbm(p * 0.6 + 7.0)) * 0.7);
        // touches claires (reflet du ciel) et roses (reflet des fleurs)
        float s1 = strokes(p + vec2(fbm(p) * 0.6, 0.0), 2.2, 1.0);
        float s2 = strokes(p * 1.3 + 3.0, 2.6, 5.0);
        col = mix(col, sky, s1 * 0.26 * smoothstep(0.3, 0.75, n));
        col = mix(col, rose, s2 * 0.16 * smoothstep(0.5, 0.9, fbm(p * 0.5 + 11.0)));
        // le bassin se fond dans la nuit vers les bords
        float d = length(vXZ) / 11.0;
        col *= 0.62;
        col *= mix(1.0, 0.06, smoothstep(0.3, 0.95, d));
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  })
}

function hasWebGL() {
  try {
    const c = document.createElement('canvas')
    return !!(c.getContext('webgl2') || c.getContext('webgl'))
  } catch {
    return false
  }
}

export function startNymphea(
  canvas: HTMLCanvasElement,
  opts: { texts: string[]; reduced?: boolean; onReady?: () => void; onTick?: (s: NympheaTick) => void; onDone?: () => void },
): NympheaHandle | null {
  if (!hasWebGL()) return null
  const texts = opts.texts.length ? opts.texts : ['je t’aime']

  let disposed = false
  let raf = 0
  const cleanups: (() => void)[] = []

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
  const small = Math.min(window.innerWidth, window.innerHeight) < 700
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, small ? 1.75 : 2))
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 0.95

  const scene = new THREE.Scene()
  scene.background = new THREE.Color('#010208')
  const camera = new THREE.PerspectiveCamera(45, 1, 0.05, 80)
  const composer = new EffectComposer(renderer)
  composer.addPass(new RenderPass(scene, camera))
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.14, 0.35, 0.82)
  composer.addPass(bloomPass)
  composer.addPass(new OutputPass())

  const fit = () => {
    const w = canvas.clientWidth || 1
    const h = canvas.clientHeight || 1
    camera.aspect = w / h
    camera.fov = camera.aspect < 0.75 ? 52 : 44
    camera.updateProjectionMatrix()
    renderer.setSize(w, h, false)
    composer.setSize(w, h)
    bloomPass.setSize(w, h)
  }
  fit()
  const ro = new ResizeObserver(fit)
  ro.observe(canvas)
  cleanups.push(() => ro.disconnect())

  const controls = new OrbitControls(camera, canvas)
  controls.enableDamping = true
  controls.dampingFactor = 0.06
  controls.enablePan = false
  controls.minDistance = 1.2
  controls.maxDistance = 12
  controls.maxPolarAngle = Math.PI * 0.46 // on ne passe pas sous l'eau
  controls.autoRotateSpeed = 0.5
  controls.enabled = false
  cleanups.push(() => controls.dispose())

  // Le bassin
  const pondMat = pondMaterial()
  const pond = new THREE.Mesh(new THREE.PlaneGeometry(26, 26, 1, 1), pondMat)
  pond.rotation.x = -Math.PI / 2
  scene.add(pond)
  cleanups.push(() => {
    pond.geometry.dispose()
    pondMat.dispose()
  })

  const handle: NympheaHandle = {
    replay: () => {},
    skip: () => {},
    stop: () => {
      disposed = true
      cancelAnimationFrame(raf)
      cleanups.forEach((f) => f())
      renderer.dispose()
    },
  }

  void (async () => {
    const atlas = await createReasonAtlas(renderer, texts, small ? 2048 : 4096)
    if (disposed) return atlas.dispose()
    const geo = buildNymphea(atlas.entries)
    const plane = new THREE.PlaneGeometry(1, 1)
    const mk = (buf: Buffers) => {
      const g = new THREE.InstancedBufferGeometry()
      g.index = plane.index
      g.setAttribute('position', plane.getAttribute('position'))
      g.setAttribute('uv', plane.getAttribute('uv'))
      g.instanceCount = buf.count
      const set = (nm: string, a: Float32Array, k: number) => g.setAttribute(nm, new THREE.InstancedBufferAttribute(a, k))
      set('aUvRect', buf.uvRect, 4)
      set('aScatterPosScale', buf.scatterPosScale, 4)
      set('aBudPosAspect', buf.budPosAspect, 4)
      set('aBudRot', buf.budRot, 4)
      set('aBloomPosLayer', buf.bloomPosLayer, 4)
      set('aBloomRot', buf.bloomRot, 4)
      set('aColorPart', buf.colorPart, 4)
      set('aBudColorSeed', buf.budColorSeed, 4)
      set('aTiming', buf.timing, 2)
      return g
    }
    const material = createRoseMaterial(atlas.texture)
    material.fragmentShader = material.fragmentShader
      .replace('if (mask < 0.22 || vAlpha < 0.02) discard;', 'if (mask < 0.1 || vAlpha < 0.02) discard;')
      .replace('smoothstep(0.22, 0.72, mask)', 'smoothstep(0.1, 0.55, mask)')
    const group = new THREE.Group()
    // Fond vert des feuilles, sous les mots, pour qu'elles se lisent comme de vraies feuilles de nénuphar
    const padMat = new THREE.MeshBasicMaterial({ color: '#0c3a33', transparent: true, opacity: 0.0, depthWrite: false })
    for (const pd of geo.pads) {
      const gap = 0.44
      const disc = new THREE.Mesh(new THREE.CircleGeometry(pd.r, 48, pd.notch + gap / 2, Math.PI * 2 - gap), padMat)
      disc.rotation.x = -Math.PI / 2
      // CircleGeometry tourne dans le sens inverse une fois couché : on retourne l'angle
      disc.rotation.z = 0
      disc.scale.y = -1
      disc.position.set(pd.x, 0.004, pd.z)
      group.add(disc)
      cleanups.push(() => disc.geometry.dispose())
    }
    cleanups.push(() => padMat.dispose())
    const baseGeom = mk(geo.base)
    const petalGeom = mk(geo.petals)
    const baseMesh = new THREE.Mesh(baseGeom, material)
    const petalMesh = new THREE.Mesh(petalGeom, material)
    baseMesh.frustumCulled = petalMesh.frustumCulled = false
    petalMesh.renderOrder = 1
    group.add(baseMesh, petalMesh)
    scene.add(group)
    cleanups.push(() => {
      atlas.dispose()
      material.dispose()
      baseGeom.dispose()
      petalGeom.dispose()
      plane.dispose()
    })

    const desiredPos = new THREE.Vector3()
    const desiredTarget = new THREE.Vector3()
    const lookAt = new THREE.Vector3()
    let lastT: number | null = null

    const progress = (t: number) => ({
      gather: clamp01((t - 0.3) / 3.4),
      stem: clamp01((t - 1.2) / 3.6),
      bloom: clamp01((t - 4.6) / 8),
    })
    const setUniforms = (t: number, p: ReturnType<typeof progress>) => {
      const u = material.uniforms
      u.uTime.value = t
      u.uGatherProgress.value = p.gather
      u.uStemProgress.value = p.stem
      u.uBloomProgress.value = p.bloom
      u.uMacroDim.value = 0
      pondMat.uniforms.uTime.value = t
      padMat.opacity = 0.85 * p.stem
    }
    let lastTick = 0
    const tick = (t: number) => {
      const now = performance.now()
      if (now - lastTick < 120) return
      lastTick = now
      opts.onTick?.({ t, phase: t < 4.6 ? 'gather' : t < 13 ? 'bloom' : 'love' })
    }

    function renderAt(t: number) {
      const p = progress(t)
      setUniforms(t, p)
      group.rotation.y = t * 0.03
      sampleCamera(t, desiredPos, desiredTarget)
      const dt = lastT === null ? -1 : t - lastT
      if (dt <= 0 || dt > 0.25) {
        camera.position.copy(desiredPos)
        lookAt.copy(desiredTarget)
      } else {
        const k = 1 - Math.exp(-dt * 2.4)
        camera.position.lerp(desiredPos, k)
        lookAt.lerp(desiredTarget, k)
      }
      lastT = t
      camera.lookAt(lookAt)
      composer.render()
      tick(t)
    }

    let mode: 'intro' | 'explore' = 'intro'
    let start = performance.now()
    let flying = false
    const settled = progress(DURATION)

    const enterExplore = (glide: boolean) => {
      if (mode === 'explore') return
      mode = 'explore'
      if (glide) {
        controls.target.copy(lookAt)
        flying = true
      } else {
        camera.position.copy(FINAL_POS)
        controls.target.copy(FINAL_TARGET)
        controls.enabled = true
        controls.autoRotate = true
      }
      opts.onTick?.({ t: DURATION, phase: 'love' })
      opts.onDone?.()
    }
    handle.replay = () => {
      mode = 'intro'
      flying = false
      controls.enabled = false
      controls.autoRotate = false
      start = performance.now()
      lastT = null
    }
    handle.skip = () => enterExplore(true)
    const stopAuto = () => (controls.autoRotate = false)
    canvas.addEventListener('pointerdown', stopAuto)
    cleanups.push(() => canvas.removeEventListener('pointerdown', stopAuto))

    opts.onReady?.()
    if (opts.reduced) enterExplore(false)

    let prev = performance.now()
    const loop = (now: number) => {
      if (disposed) return
      const dt = Math.min(0.05, (now - prev) / 1000)
      prev = now
      if (mode === 'intro') {
        const t = (now - start) / 1000
        if (t >= DURATION) enterExplore(true)
        else renderAt(t)
      }
      if (mode === 'explore') {
        const t = DURATION + (now - start) / 1000
        setUniforms(t, settled)
        group.rotation.y = t * 0.03
        if (flying) {
          const k = 1 - Math.exp(-dt * 2.6)
          camera.position.lerp(FINAL_POS, k)
          controls.target.lerp(FINAL_TARGET, k)
          camera.lookAt(controls.target)
          if (camera.position.distanceTo(FINAL_POS) < 0.01) {
            flying = false
            controls.enabled = true
            controls.autoRotate = true
          }
        } else controls.update()
        composer.render()
      }
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
  })()

  return handle
}
