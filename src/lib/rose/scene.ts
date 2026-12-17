// Adapté de « Rose of 117 Languages » (MIT, voir LICENSE dans ce dossier).
// Rose en 3D faite de « je t'aime » dans 117 langues : les mots arrivent de partout, forment un bouton,
// la tige pousse, la rose s'ouvre, puis la caméra vient lire « Je t'aime » sur un pétale.
// Ensuite, on peut la faire tourner et zoomer du bout des doigts.

import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'

import { LANGUAGES } from './languages'
import { createLanguageTextAtlas } from './textAtlas'
import { buildRoseGeometryBuffers, PART_PETAL, TOTAL_INSTANCES, type RoseInstanceMetadata } from './roseGeometry'
import { createRoseMaterial } from './roseShaders'
import { evaluateTimeline, sampleCameraCurve } from './timeline'

export const ROSE_PHRASES = TOTAL_INSTANCES
export const ROSE_LANGUAGES = LANGUAGES.length

// 0 → 20 s : bouton, tige, éclosion, gros plans · 20.2 → 24 s : « Je t'aime » de près · puis retour à la rose entière
const ROSE_END = 20.0
const SPOT_START = 20.2
const SPOT_DUR = 3.8
const SPOT_END = SPOT_START + SPOT_DUR
const DURATION = 28.5

const clamp01 = (x: number) => Math.min(1, Math.max(0, x))
const smooth = (a: number, b: number, x: number) => {
  const k = clamp01((x - a) / (b - a))
  return k * k * (3 - 2 * k)
}

export type RoseTick = { t: number; phrases: number; languages: number; phase: 'bud' | 'stem' | 'bloom' | 'read' | 'love' }

export type RoseHandle = { replay: () => void; skip: () => void; stop: () => void }

// Les polices Noto ne sont chargées qu'à l'ouverture de la rose (pour que chaque écriture s'affiche bien)
const FONT_FAMILIES = [
  'Noto Sans', 'Noto Serif', 'Noto Sans Arabic', 'Noto Sans Armenian', 'Noto Sans Bengali', 'Noto Sans Devanagari',
  'Noto Sans Ethiopic', 'Noto Sans Georgian', 'Noto Sans Gujarati', 'Noto Sans Gurmukhi', 'Noto Sans Hebrew',
  'Noto Sans JP', 'Noto Sans KR', 'Noto Sans Kannada', 'Noto Sans Khmer', 'Noto Sans Lao', 'Noto Sans Malayalam',
  'Noto Sans Myanmar', 'Noto Sans Oriya', 'Noto Sans SC', 'Noto Sans TC', 'Noto Sans Sinhala', 'Noto Sans Tamil',
  'Noto Sans Telugu', 'Noto Sans Thai',
]
function loadFonts() {
  if (document.getElementById('rose-fonts')) return
  const link = document.createElement('link')
  link.id = 'rose-fonts'
  link.rel = 'stylesheet'
  link.href = `https://fonts.googleapis.com/css2?${FONT_FAMILIES.map((f) => `family=${f.replace(/ /g, '+')}:wght@500`).join('&')}&display=swap`
  document.head.appendChild(link)
}

/** « Je t'aime » en lumière, posé sur un vrai mot français d'un pétale */
function phraseTexture(text: string) {
  const fs = 150
  const c = document.createElement('canvas')
  const ctx = c.getContext('2d')!
  const font = `italic 500 ${fs}px "Cormorant Garamond", "Noto Serif", Georgia, serif`
  ctx.font = font
  const textW = Math.ceil(ctx.measureText(text).width)
  const padX = 260
  const H = Math.round(fs * 3.0)
  c.width = textW + padX * 2
  c.height = H
  ctx.filter = 'blur(46px)'
  ctx.fillStyle = 'rgba(2, 4, 18, 0.9)'
  ctx.fillRect(padX * 0.55, H * 0.2, c.width - padX * 1.1, H * 0.6)
  ctx.filter = 'none'
  ctx.font = font
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.shadowColor = 'rgba(70, 120, 255, 1)'
  ctx.shadowBlur = 34
  ctx.fillStyle = '#fff'
  ctx.fillText(text, c.width / 2, H * 0.53)
  ctx.shadowBlur = 0
  ctx.fillText(text, c.width / 2, H * 0.53)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 8
  return { tex, aspect: c.width / H, textFrac: textW / c.width, textH: (fs * 1.25) / H }
}

function makeSpot(metadata: RoseInstanceMetadata[], group: THREE.Group, langIndex: number, wantAz: number) {
  let best: THREE.Vector3 | null = null
  let bestScore = -Infinity
  for (const m of metadata) {
    if (m.languageIndex !== langIndex || m.partType !== PART_PETAL) continue
    const p = m.bloomPos
    const rh = Math.hypot(p.x, p.z)
    if (p.y < -0.1 || rh < 0.6) continue
    let d = Math.abs(Math.atan2(p.z, p.x) - wantAz) % (Math.PI * 2)
    if (d > Math.PI) d = Math.PI * 2 - d
    const score = rh * 0.8 + p.y * 0.3 - d * 0.7
    if (score > bestScore) {
      bestScore = score
      best = p
    }
  }
  const at = best ?? new THREE.Vector3(1, 0.5, 0)
  const normal = new THREE.Vector3(at.x, 0, at.z)
  if (normal.lengthSq() < 1e-6) normal.set(1, 0, 0)
  normal.normalize()
  normal.y = 0.45
  normal.normalize()
  const { tex, aspect, textFrac, textH } = phraseTexture(LANGUAGES[langIndex].phrase)
  let tw = 0.5
  const th = (tw / textFrac / aspect) * textH
  if (th > 0.15) tw *= 0.15 / th
  const w = tw / textFrac
  const h = w / aspect
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, color: new THREE.Color('#e3ebff'), opacity: 0 }),
  )
  mesh.position.copy(at).addScaledVector(normal, 0.05)
  mesh.lookAt(mesh.position.clone().add(normal))
  mesh.renderOrder = 10
  mesh.visible = false
  group.add(mesh)
  return { mesh, normal, frame: tw / 0.43 }
}

function hasWebGL() {
  try {
    const c = document.createElement('canvas')
    return !!(c.getContext('webgl2') || c.getContext('webgl'))
  } catch {
    return false
  }
}

/**
 * Lance la rose dans `canvas`. Renvoie null sans WebGL.
 * `onReady` : la rose est prête (polices + atlas), `onTick` : compteurs pour l'interface,
 * `onDone` : l'intro est finie, la rose se manipule.
 */
export function startRose(
  canvas: HTMLCanvasElement,
  opts: { reduced?: boolean; onReady?: () => void; onTick?: (s: RoseTick) => void; onDone?: () => void },
): RoseHandle | null {
  if (!hasWebGL()) return null
  loadFonts()

  let disposed = false
  let raf = 0
  const cleanups: (() => void)[] = []

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', alpha: true })
  const small = Math.min(window.innerWidth, window.innerHeight) < 700
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, small ? 1.75 : 2))
  renderer.setClearColor(0x000000, 0)
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 0.98

  const scene = new THREE.Scene()
  // Fond nuit profonde, le même que la fenêtre autour (le post-traitement ne garde pas la transparence)
  scene.background = new THREE.Color('#010208')
  const camera = new THREE.PerspectiveCamera(42, 1, 0.02, 80)
  const composer = new EffectComposer(renderer)
  composer.addPass(new RenderPass(scene, camera))
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.3, 0.45, 0.6)
  composer.addPass(bloomPass)
  composer.addPass(new OutputPass())

  const fit = () => {
    const w = canvas.clientWidth || 1
    const h = canvas.clientHeight || 1
    camera.aspect = w / h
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
  controls.minDistance = 0.6
  controls.maxDistance = 14
  controls.autoRotateSpeed = 0.6
  controls.enabled = false
  cleanups.push(() => controls.dispose())

  const handle: RoseHandle = {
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
    // Moins de texture sur téléphone : 2048 suffit et ménage la mémoire
    const atlas = await createLanguageTextAtlas(renderer, small ? 2048 : 4096)
    if (disposed) return atlas.dispose()
    const data = buildRoseGeometryBuffers(atlas.entries)
    const plane = new THREE.PlaneGeometry(1, 1)
    const mkGeom = (buf: typeof data.base) => {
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
    const group = new THREE.Group()
    const baseGeom = mkGeom(data.base)
    const petalGeom = mkGeom(data.petals)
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

    const french = LANGUAGES.findIndex((l) => l.name === 'French')
    const spot = makeSpot(data.metadata, group, french, 0.9)

    const desiredPos = new THREE.Vector3()
    const desiredTarget = new THREE.Vector3()
    const lookAt = new THREE.Vector3()
    const wp = new THREE.Vector3()
    const wn = new THREE.Vector3()
    let lastT: number | null = null

    const setFov = (fov: number) => {
      if (camera.fov !== fov) {
        camera.fov = fov
        camera.updateProjectionMatrix()
      }
    }
    // Écran en portrait : on recule un peu pour que la rose entière tienne en largeur
    const fovAt = (t: number) => {
      const base = 30 + 12 * smooth(6.0, 9.0, t) - 8 * smooth(SPOT_END, SPOT_END + 2.5, t) + 4
      return camera.aspect < 0.75 ? base + 8 - 6 * smooth(SPOT_END, SPOT_END + 2.5, t) : base
    }
    const rotAt = (t: number) => (t >= 16.5 ? (t - 16.5) * 0.068 : Math.sin(t * 0.25) * 0.03)
    const phaseAt = (t: number): RoseTick['phase'] =>
      t < 3 ? 'bud' : t < 5.5 ? 'stem' : t < ROSE_END ? 'bloom' : t < SPOT_END ? 'read' : 'love'

    const setUniforms = (t: number, snap: ReturnType<typeof evaluateTimeline>) => {
      const u = material.uniforms
      u.uTime.value = t
      u.uGatherProgress.value = snap.gatherProgress
      u.uStemProgress.value = snap.stemProgress
      u.uBloomProgress.value = snap.bloomProgress
      u.uMacroDim.value = snap.macroDim
    }

    let lastTick = 0
    const tick = (t: number, snap: ReturnType<typeof evaluateTimeline>) => {
      const now = performance.now()
      if (now - lastTick < 90) return
      lastTick = now
      opts.onTick?.({ t, phrases: snap.sentenceCount, languages: snap.languageCount, phase: phaseAt(t) })
    }

    function renderAt(t: number) {
      const snap = evaluateTimeline(Math.min(t, ROSE_END))
      setUniforms(t, snap)
      group.rotation.y = rotAt(t)
      group.updateMatrixWorld(true)
      let follow = 5.8
      if (t < ROSE_END) {
        sampleCameraCurve(t, desiredPos, desiredTarget)
      } else if (t < SPOT_END) {
        const local = clamp01((t - SPOT_START) / SPOT_DUR)
        spot.mesh.getWorldPosition(wp)
        wn.copy(spot.normal).transformDirection(group.matrixWorld)
        const dist = spot.frame * (1.12 - 0.2 * smooth(0, 1, local))
        desiredPos.copy(wp).addScaledVector(wn, dist).add(new THREE.Vector3(0, 0.04, 0))
        desiredTarget.copy(wp)
        follow = 3.6
      } else {
        sampleCameraCurve(25, desiredPos, desiredTarget)
        follow = 1.7
      }
      const a = smooth(SPOT_START - 0.15, SPOT_START + 0.6, t) * (1 - smooth(SPOT_END - 0.5, SPOT_END + 0.1, t))
      spot.mesh.visible = a > 0.001
      ;(spot.mesh.material as THREE.MeshBasicMaterial).opacity = a
      spot.mesh.scale.setScalar(0.85 + 0.15 * a)

      const dt = lastT === null ? -1 : t - lastT
      if (dt <= 0 || dt > 0.25) {
        camera.position.copy(desiredPos)
        lookAt.copy(desiredTarget)
      } else {
        const k = 1.0 - Math.exp(-dt * follow)
        camera.position.lerp(desiredPos, k)
        lookAt.lerp(desiredTarget, k)
      }
      lastT = t
      setFov(fovAt(t))
      camera.lookAt(lookAt)
      composer.render()
      tick(t, snap)
    }

    let mode: 'intro' | 'explore' = 'intro'
    let start = performance.now()
    let flying = false
    const flyPos = new THREE.Vector3()
    const flyTarget = new THREE.Vector3()
    const settled = evaluateTimeline(ROSE_END)

    const enterExplore = (glide: boolean) => {
      if (mode === 'explore') return
      mode = 'explore'
      const p0 = camera.position.clone()
      const l0 = lookAt.clone()
      renderAt(DURATION)
      spot.mesh.visible = false
      sampleCameraCurve(25, desiredPos, desiredTarget)
      if (glide) {
        camera.position.copy(p0)
        controls.target.copy(l0)
        camera.lookAt(l0)
        flyPos.copy(desiredPos)
        flyTarget.copy(desiredTarget)
        flying = true
      } else {
        camera.position.copy(desiredPos)
        controls.target.copy(desiredTarget)
        controls.enabled = true
        controls.autoRotate = true
      }
      opts.onTick?.({ t: DURATION, phrases: ROSE_PHRASES, languages: ROSE_LANGUAGES, phase: 'love' })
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

    // Dès qu'on touche la rose, elle arrête de tourner toute seule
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
          const k = 1 - Math.exp(-dt * 3.2)
          camera.position.lerp(flyPos, k)
          controls.target.lerp(flyTarget, k)
          camera.lookAt(controls.target)
          if (camera.position.distanceTo(flyPos) < 0.01 && controls.target.distanceTo(flyTarget) < 0.01) {
            flying = false
            controls.enabled = true
            controls.autoRotate = true
          }
        } else controls.update()
        setFov(fovAt(DURATION))
        composer.render()
      }
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
  })()

  return handle
}
