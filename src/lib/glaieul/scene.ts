// Le glaïeul, sa fleur préférée, fait de toutes les raisons du bocal.
// Les morceaux de phrases arrivent de partout, la tige pousse, les fleurs s'ouvrent de bas en haut,
// puis la caméra vient lire une raison en entier sur un pétale. Ensuite, on la fait tourner du doigt.
// Moteur repris de la fleur « je t'aime » (MIT, voir src/lib/rose/LICENSE).

import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'

import { createRoseMaterial } from '../rose/roseShaders'
import { buildGlaieul, type Buffers } from './geometry'
import { createReasonAtlas } from './reasonAtlas'

const clamp01 = (x: number) => Math.min(1, Math.max(0, x))
const smooth = (a: number, b: number, x: number) => {
  const k = clamp01((x - a) / (b - a))
  return k * k * (3 - 2 * k)
}

// 0 → 3.4 s : les mots se rassemblent · 2 → 5.2 s : la tige pousse · 5 → 14.5 s : les fleurs s'ouvrent
// 17.6 → 22.6 s : gros plan sur la raison mise en avant · puis retour sur la fleur entière
const SPOT_START = 17.6
const SPOT_DUR = 5
const SPOT_END = SPOT_START + SPOT_DUR
const DURATION = 26.5

export type GlaieulTick = { t: number; reasons: number; phase: 'gather' | 'stem' | 'bloom' | 'read' | 'love' }
export type GlaieulHandle = { replay: () => void; skip: () => void; stop: () => void }

// Images clés de la caméra : [temps, position, cible]
const KEYS: [number, [number, number, number], [number, number, number]][] = [
  [0, [0, 0.8, 16], [0, 0.4, 0]],
  [3.6, [0, 0.1, 11.5], [0, 0, 0]],
  [6.2, [2.6, -1.0, 6.2], [0, -0.2, 0.2]],
  [10.2, [-2.3, 0.9, 5.4], [0, 1.0, 0.3]],
  [14.2, [1.7, 2.7, 4.8], [0, 2.1, 0.3]],
  [17.2, [0, 0.4, 10.8], [0, 0.1, 0]],
]
const FINAL_POS = new THREE.Vector3(0, 0.35, 11.2)
const FINAL_TARGET = new THREE.Vector3(0, 0, 0)

function sampleCamera(t: number, pos: THREE.Vector3, target: THREE.Vector3) {
  if (t <= KEYS[0][0]) {
    pos.set(...KEYS[0][1])
    target.set(...KEYS[0][2])
    return
  }
  for (let i = 0; i < KEYS.length - 1; i++) {
    const [t0, p0, g0] = KEYS[i]
    const [t1, p1, g1] = KEYS[i + 1]
    if (t <= t1) {
      const k = smooth(t0, t1, t)
      pos.set(p0[0] + (p1[0] - p0[0]) * k, p0[1] + (p1[1] - p0[1]) * k, p0[2] + (p1[2] - p0[2]) * k)
      target.set(g0[0] + (g1[0] - g0[0]) * k, g0[1] + (g1[1] - g0[1]) * k, g0[2] + (g1[2] - g0[2]) * k)
      return
    }
  }
  const last = KEYS[KEYS.length - 1]
  pos.set(...last[1])
  target.set(...last[2])
}

/** La raison mise en avant, écrite en lumière sur plusieurs lignes */
function reasonTexture(text: string) {
  const fs = 96
  const maxChars = 26
  const words = text.trim().split(/\s+/)
  const lines: string[] = []
  let cur = ''
  for (const w of words) {
    if (cur && (cur + ' ' + w).length > maxChars) {
      lines.push(cur)
      cur = w
    } else cur = cur ? cur + ' ' + w : w
  }
  if (cur) lines.push(cur)
  const c = document.createElement('canvas')
  const ctx = c.getContext('2d')!
  const font = `italic 500 ${fs}px "Cormorant Garamond", "Noto Serif", Georgia, serif`
  ctx.font = font
  const textW = Math.ceil(Math.max(...lines.map((l) => ctx.measureText(l).width)))
  const lineH = fs * 1.22
  const padX = 150
  const padY = 110
  c.width = textW + padX * 2
  c.height = Math.ceil(lines.length * lineH + padY * 2)
  ctx.filter = 'blur(40px)'
  ctx.fillStyle = 'rgba(2, 4, 18, 0.88)'
  ctx.fillRect(padX * 0.5, padY * 0.5, c.width - padX, c.height - padY)
  ctx.filter = 'none'
  ctx.font = font
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  lines.forEach((l, i) => {
    const y = padY + lineH * (i + 0.5)
    ctx.shadowColor = 'rgba(70, 120, 255, 1)'
    ctx.shadowBlur = 30
    ctx.fillStyle = '#fff'
    ctx.fillText(l, c.width / 2, y)
    ctx.shadowBlur = 0
    ctx.fillText(l, c.width / 2, y)
  })
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 8
  return { tex, aspect: c.width / c.height }
}

function hasWebGL() {
  try {
    const c = document.createElement('canvas')
    return !!(c.getContext('webgl2') || c.getContext('webgl'))
  } catch {
    return false
  }
}

export function startGlaieul(
  canvas: HTMLCanvasElement,
  opts: {
    reasons: string[]
    featured: string
    reduced?: boolean
    onReady?: () => void
    onTick?: (s: GlaieulTick) => void
    onDone?: () => void
  },
): GlaieulHandle | null {
  if (!hasWebGL() || opts.reasons.length === 0) return null

  let disposed = false
  let raf = 0
  const cleanups: (() => void)[] = []

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', alpha: true })
  const small = Math.min(window.innerWidth, window.innerHeight) < 700
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, small ? 1.75 : 2))
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 0.92

  const scene = new THREE.Scene()
  scene.background = new THREE.Color('#010208')
  const camera = new THREE.PerspectiveCamera(42, 1, 0.02, 80)
  const composer = new EffectComposer(renderer)
  composer.addPass(new RenderPass(scene, camera))
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.2, 0.4, 0.7)
  composer.addPass(bloomPass)
  composer.addPass(new OutputPass())

  const fit = () => {
    const w = canvas.clientWidth || 1
    const h = canvas.clientHeight || 1
    camera.aspect = w / h
    // En portrait, un peu plus d'angle pour que l'épi entier tienne
    camera.fov = camera.aspect < 0.75 ? 46 : 40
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
  controls.minDistance = 0.8
  controls.maxDistance = 16
  controls.autoRotateSpeed = 0.55
  controls.enabled = false
  cleanups.push(() => controls.dispose())

  const handle: GlaieulHandle = {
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
    const atlas = await createReasonAtlas(renderer, opts.reasons, small ? 2048 : 4096)
    if (disposed) return atlas.dispose()
    const geo = buildGlaieul(atlas.entries)
    const plane = new THREE.PlaneGeometry(1, 1)
    const mk = (buf: Buffers) => {
      const g = new THREE.InstancedBufferGeometry()
      g.index = plane.index
      g.setAttribute('position', plane.getAttribute('position'))
      g.setAttribute('uv', plane.getAttribute('uv'))
      g.instanceCount = buf.count
      const set = (n: string, a: Float32Array, k: number) => g.setAttribute(n, new THREE.InstancedBufferAttribute(a, k))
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
    // Seuil de transparence plus bas que pour la rose : les morceaux de phrases sont plus petits à l'écran
    material.fragmentShader = material.fragmentShader
      .replace('if (mask < 0.22 || vAlpha < 0.02) discard;', 'if (mask < 0.1 || vAlpha < 0.02) discard;')
      .replace('smoothstep(0.22, 0.72, mask)', 'smoothstep(0.1, 0.55, mask)')
    const group = new THREE.Group()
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

    // La raison mise en avant : sur un grand pétale extérieur d'une des premières fleurs, tourné vers nous
    const candidates = geo.spots.filter((s) => s.floret <= 2)
    const spotMeta = candidates.reduce((best, s) => (s.normal.z > best.normal.z ? s : best), candidates[0] ?? geo.spots[0])
    const { tex, aspect } = reasonTexture(opts.featured)
    const spotW = 0.62
    const spotMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(spotW, spotW / aspect),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, color: new THREE.Color('#e3ebff'), opacity: 0 }),
    )
    const spotNormal = spotMeta.normal.clone()
    if (spotNormal.z < 0) spotNormal.negate()
    spotNormal.lerp(new THREE.Vector3(0, 0, 1), 0.4).normalize()
    spotMesh.position.copy(spotMeta.pos).addScaledVector(spotNormal, 0.06)
    spotMesh.lookAt(spotMesh.position.clone().add(spotNormal))
    spotMesh.renderOrder = 10
    spotMesh.visible = false
    group.add(spotMesh)
    cleanups.push(() => {
      tex.dispose()
      spotMesh.geometry.dispose()
      ;(spotMesh.material as THREE.Material).dispose()
    })

    const total = opts.reasons.length
    const desiredPos = new THREE.Vector3()
    const desiredTarget = new THREE.Vector3()
    const lookAt = new THREE.Vector3()
    const wp = new THREE.Vector3()
    const wn = new THREE.Vector3()
    let lastT: number | null = null

    const progress = (t: number) => ({
      gather: clamp01((t - 0.2) / 3.2),
      stem: clamp01((t - 2.0) / 3.2),
      bloom: clamp01((t - 5.0) / 9.5),
    })
    const setUniforms = (t: number, p: ReturnType<typeof progress>) => {
      const u = material.uniforms
      u.uTime.value = t
      u.uGatherProgress.value = p.gather
      u.uStemProgress.value = p.stem
      u.uBloomProgress.value = p.bloom
      u.uMacroDim.value = 0
    }
    const rotAt = (t: number) => (t >= 15 ? (t - 15) * 0.06 : Math.sin(t * 0.25) * 0.03)
    const phaseAt = (t: number): GlaieulTick['phase'] =>
      t < 3.4 ? 'gather' : t < 5.2 ? 'stem' : t < SPOT_START ? 'bloom' : t < SPOT_END ? 'read' : 'love'

    let lastTick = 0
    const tick = (t: number, p: ReturnType<typeof progress>) => {
      const now = performance.now()
      if (now - lastTick < 90) return
      lastTick = now
      opts.onTick?.({ t, reasons: Math.round(total * p.gather), phase: phaseAt(t) })
    }

    function renderAt(t: number) {
      const p = progress(t)
      setUniforms(t, p)
      // Pendant la lecture, la fleur arrête de tourner pour que le texte reste face à nous
      group.rotation.y = t < SPOT_START ? rotAt(t) : rotAt(SPOT_START) * (1 - smooth(SPOT_END, SPOT_END + 2, t))
      group.updateMatrixWorld(true)
      let follow = 2.6
      if (t < SPOT_START - 0.3) {
        sampleCamera(t, desiredPos, desiredTarget)
      } else if (t < SPOT_END) {
        const local = clamp01((t - SPOT_START) / SPOT_DUR)
        spotMesh.getWorldPosition(wp)
        wn.copy(spotNormal).transformDirection(group.matrixWorld)
        // Recul calculé pour que la phrase entière tienne dans l'écran, même en portrait
        const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
        const fitDist = (spotW / 0.8) / (2 * half * Math.min(camera.aspect, 1.3))
        const dist = Math.min(3, Math.max(0.7, fitDist)) * (1.06 - 0.08 * smooth(0, 1, local))
        desiredPos.copy(wp).addScaledVector(wn, dist)
        desiredTarget.copy(wp)
        follow = 2.4
      } else {
        desiredPos.copy(FINAL_POS)
        desiredTarget.copy(FINAL_TARGET)
        follow = 1.5
      }
      const a = smooth(SPOT_START + 0.3, SPOT_START + 1.2, t) * (1 - smooth(SPOT_END - 0.5, SPOT_END + 0.1, t))
      spotMesh.visible = a > 0.001
      ;(spotMesh.material as THREE.MeshBasicMaterial).opacity = a

      const dt = lastT === null ? -1 : t - lastT
      if (dt <= 0 || dt > 0.25) {
        camera.position.copy(desiredPos)
        lookAt.copy(desiredTarget)
      } else {
        const k = 1 - Math.exp(-dt * follow)
        camera.position.lerp(desiredPos, k)
        lookAt.lerp(desiredTarget, k)
      }
      lastT = t
      camera.lookAt(lookAt)
      composer.render()
      tick(t, p)
    }

    let mode: 'intro' | 'explore' = 'intro'
    let start = performance.now()
    let flying = false
    const settled = progress(DURATION)

    const enterExplore = (glide: boolean) => {
      if (mode === 'explore') return
      mode = 'explore'
      const p0 = camera.position.clone()
      const l0 = lookAt.clone()
      spotMesh.visible = false
      group.rotation.y = 0
      if (glide) {
        camera.position.copy(p0)
        controls.target.copy(l0)
        camera.lookAt(l0)
        flying = true
      } else {
        camera.position.copy(FINAL_POS)
        controls.target.copy(FINAL_TARGET)
        controls.enabled = true
        controls.autoRotate = true
      }
      opts.onTick?.({ t: DURATION, reasons: total, phase: 'love' })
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
        setUniforms(DURATION + (now - start) / 1000, settled)
        if (flying) {
          const k = 1 - Math.exp(-dt * 3)
          camera.position.lerp(FINAL_POS, k)
          controls.target.lerp(FINAL_TARGET, k)
          camera.lookAt(controls.target)
          if (camera.position.distanceTo(FINAL_POS) < 0.01 && controls.target.distanceTo(FINAL_TARGET) < 0.01) {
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
