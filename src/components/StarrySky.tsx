import { useEffect, useRef } from 'react'

// Ciel de nuit en fond fixe, en profondeur :
// - trois couches d'étoiles (lointaines, moyennes, proches) qui glissent à des vitesses différentes
//   quand on défile la page, qu'on bouge la souris ou qu'on incline le téléphone (gyroscope) ;
// - un « voyage » entre les onglets : les étoiles filent un instant dans le sens du déplacement ;
// - de temps en temps, une étoile filante.
// Statique si l'appareil demande de réduire les animations.

interface Star {
  x: number
  y: number
  r: number
  base: number
  speed: number
  phase: number
  tint: 0 | 1 | 2 // blanche, bleue, dorée
  layer: 0 | 1 | 2
}

interface Shooting {
  x: number
  y: number
  vx: number
  vy: number
  life: number
}

/** Vitesse de parallaxe de chaque couche (fraction du défilement), de la plus lointaine à la plus proche */
const DEPTH = [0.025, 0.07, 0.15] as const
/** Part des étoiles par couche */
const SHARE = [0.62, 0.28, 0.1] as const
const TINTS = ['244,246,255', '170,195,255', '255,226,170'] as const
/** Durée du voyage entre onglets (ms) */
const WARP_MS = 700

const wrap = (v: number, m: number) => ((v % m) + m) % m
const clamp = (v: number) => Math.max(-0.8, Math.min(0.8, v))

/** Réglage du gyroscope sur cet appareil : 'on' accepté, 'off' refusé (on ne redemande plus) */
const TILT_KEY = 'stella.tilt'
type OrientationPermission = { requestPermission?: () => Promise<'granted' | 'denied'> }

export function StarrySky() {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current!
    const ctx = canvas.getContext('2d')!
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    let stars: Star[] = []
    let shooting: Shooting | null = null
    let nextShot = performance.now() + 6000 + Math.random() * 8000
    let raf = 0
    let last = 0
    let w = 0
    let h = 0

    // Décalages lissés : défilement, souris, voyage
    let scrollY = window.scrollY
    let smoothScroll = scrollY
    let mouseX = 0
    let mouseY = 0
    let smoothMX = 0
    let smoothMY = 0
    let warpX = 0 // décalage horizontal accumulé par les voyages
    let warpStart = -1
    let warpDir = 0

    const resize = () => {
      w = window.innerWidth
      h = window.innerHeight
      canvas.width = w * dpr
      canvas.height = h * dpr
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      const count = Math.min(380, Math.round((w * h) / 3300))
      stars = Array.from({ length: count }, () => {
        const roll = Math.random()
        const layer = (roll < SHARE[0] ? 0 : roll < SHARE[0] + SHARE[1] ? 1 : 2) as Star['layer']
        const sizes = [
          [0.3, 0.45],
          [0.55, 0.6],
          [0.9, 1.1],
        ][layer]
        const tintRoll = Math.random()
        return {
          x: Math.random() * w,
          y: Math.random() * h,
          r: sizes[0] + Math.random() * sizes[1],
          base: [0.3, 0.5, 0.7][layer] + Math.random() * 0.3,
          speed: 0.4 + Math.random() * 1.4,
          phase: Math.random() * Math.PI * 2,
          tint: (tintRoll < 0.28 ? 1 : tintRoll < 0.34 ? 2 : 0) as Star['tint'],
          layer,
        }
      })
      stars.sort((p, q) => p.tint - q.tint)
      draw(performance.now(), 0)
    }

    const draw = (t: number, warpSpeed: number) => {
      ctx.clearRect(0, 0, w, h)
      const time = t / 1000

      // Les étoiles sont triées par couleur à la création : on ne change de couleur que rarement,
      // et l'opacité passe par globalAlpha (bien plus rapide que de recréer une couleur par étoile).
      if (warpSpeed > 0.02) {
        // Pendant le voyage : une seule traînée par couche et par couleur (9 tracés au lieu de 380)
        ctx.lineCap = 'round'
        for (let layer = 0; layer < 3; layer++) {
          const depth = DEPTH[layer]
          const len = warpSpeed * (8 + depth * 420)
          for (let tint = 0; tint < 3; tint++) {
            ctx.beginPath()
            let n = 0
            let rSum = 0
            let aSum = 0
            for (const s of stars) {
              if (s.layer !== layer || s.tint !== tint) continue
              const x = wrap(s.x - smoothMX * depth * 120 + warpX * depth * 6, w)
              const y = wrap(s.y - smoothScroll * depth - smoothMY * depth * 80, h)
              ctx.moveTo(x, y)
              ctx.lineTo(x + warpDir * len, y)
              n++
              rSum += s.r
              aSum += s.base
            }
            if (!n) continue
            ctx.globalAlpha = Math.min(1, (aSum / n) * (0.6 + warpSpeed))
            ctx.strokeStyle = `rgb(${TINTS[tint]})`
            ctx.lineWidth = (rSum / n) * 1.4
            ctx.stroke()
          }
        }
        ctx.globalAlpha = 1
      } else {
        let tint = -1
        for (const s of stars) {
          const depth = DEPTH[s.layer]
          // Position avec parallaxe (défilement + souris) et voyage, en boucle sur l'écran
          const x = wrap(s.x - smoothMX * depth * 120 + warpX * depth * 6, w)
          const y = wrap(s.y - smoothScroll * depth - smoothMY * depth * 80, h)
          const a = s.base * (reduced ? 1 : 0.6 + 0.4 * Math.sin(time * s.speed + s.phase))
          if (s.tint !== tint) {
            tint = s.tint
            ctx.fillStyle = `rgb(${TINTS[tint]})`
          }
          ctx.globalAlpha = a
          if (s.r < 0.9) {
            // Les toutes petites étoiles : un carré d'un pixel suffit, l'œil n'y voit pas de différence
            ctx.fillRect(x - s.r, y - s.r, s.r * 2, s.r * 2)
          } else {
            ctx.beginPath()
            ctx.arc(x, y, s.r, 0, Math.PI * 2)
            ctx.fill()
          }
          if (s.layer === 2 && s.r > 1.3) {
            // Croix de diffraction sur les étoiles proches et brillantes
            ctx.globalAlpha = a * 0.4
            ctx.strokeStyle = 'rgb(170,195,255)'
            ctx.lineWidth = 0.6
            ctx.beginPath()
            ctx.moveTo(x - s.r * 4.5, y)
            ctx.lineTo(x + s.r * 4.5, y)
            ctx.moveTo(x, y - s.r * 4.5)
            ctx.lineTo(x, y + s.r * 4.5)
            ctx.stroke()
          }
        }
        ctx.globalAlpha = 1
      }

      if (shooting) {
        const { x, y, vx, vy, life } = shooting
        const tail = 0.6
        const grad = ctx.createLinearGradient(x, y, x - vx * tail, y - vy * tail)
        grad.addColorStop(0, `rgba(244,246,255,${life})`)
        grad.addColorStop(1, 'rgba(125,162,255,0)')
        ctx.strokeStyle = grad
        ctx.lineWidth = 1.4
        ctx.lineCap = 'round'
        ctx.beginPath()
        ctx.moveTo(x, y)
        ctx.lineTo(x - vx * tail, y - vy * tail)
        ctx.stroke()
      }
    }

    // Cadence native de l'écran ; tout est calculé au temps écoulé
    const loop = (t: number) => {
      raf = requestAnimationFrame(loop)
      const dt = Math.min(0.05, last ? (t - last) / 1000 : 0)
      last = t

      // Lissage : le ciel suit avec un léger retard, comme s'il était loin
      const k = 1 - Math.exp(-dt * 6)
      smoothScroll += (scrollY - smoothScroll) * k
      smoothMX += (mouseX - smoothMX) * k * 0.6
      smoothMY += (mouseY - smoothMY) * k * 0.6

      // Voyage : vitesse en cloche sur WARP_MS
      let warpSpeed = 0
      if (warpStart >= 0) {
        const p = (t - warpStart) / WARP_MS
        if (p >= 1) warpStart = -1
        else {
          warpSpeed = Math.sin(Math.PI * p)
          warpX -= warpDir * warpSpeed * dt * 2600
        }
      }

      if (!shooting && t > nextShot) {
        const angle = Math.PI / 5 + Math.random() * 0.3
        shooting = {
          x: Math.random() * w * 0.7 + w * 0.2,
          y: Math.random() * h * 0.35,
          vx: -Math.cos(angle) * 270,
          vy: Math.sin(angle) * 270,
          life: 1,
        }
      }
      if (shooting) {
        shooting.x += shooting.vx * dt
        shooting.y += shooting.vy * dt
        shooting.life -= 1.05 * dt
        if (shooting.life <= 0) {
          shooting = null
          nextShot = t + 9000 + Math.random() * 12000
        }
      }
      // Un jeu ou un écran plein est ouvert par-dessus : inutile de redessiner le ciel caché
      if (document.body.dataset.playing) return
      draw(t, warpSpeed)
    }

    const onScroll = () => {
      scrollY = window.scrollY
    }
    const onPointer = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return
      mouseX = e.clientX / w - 0.5
      mouseY = e.clientY / h - 0.5
    }
    // Téléphone : le ciel suit l'inclinaison, autour de la position où on le tient (qui se recentre doucement)
    let baseBeta: number | null = null
    let baseGamma = 0
    const onTilt = (e: DeviceOrientationEvent) => {
      if (e.beta == null || e.gamma == null) return
      if (baseBeta === null) {
        baseBeta = e.beta
        baseGamma = e.gamma
      }
      baseBeta += (e.beta - baseBeta) * 0.004
      baseGamma += (e.gamma - baseGamma) * 0.004
      mouseX = clamp((e.gamma - baseGamma) / 30)
      mouseY = clamp((e.beta - baseBeta) / 30)
    }
    const listenTilt = () => window.addEventListener('deviceorientation', onTilt)
    const Orientation = (window as unknown as { DeviceOrientationEvent?: OrientationPermission }).DeviceOrientationEvent
    let asked = false
    // iPhone : l'accès au gyroscope se demande au premier toucher (une seule fois ; si refusé, plus jamais)
    const askTilt = () => {
      if (asked) return
      asked = true
      window.removeEventListener('pointerdown', askTilt)
      Orientation?.requestPermission?.()
        .then((r) => {
          try {
            localStorage.setItem(TILT_KEY, r === 'granted' ? 'on' : 'off')
          } catch {
            // stockage indisponible
          }
          if (r === 'granted') listenTilt()
        })
        .catch(() => undefined)
    }
    const startTilt = () => {
      if (finePointer || !Orientation) return
      if (!Orientation.requestPermission) return listenTilt()
      let pref: string | null = null
      try {
        pref = localStorage.getItem(TILT_KEY)
      } catch {
        // stockage indisponible
      }
      if (pref !== 'off') window.addEventListener('pointerdown', askTilt)
    }

    const onWarp = (e: Event) => {
      const d = (e as CustomEvent<number>).detail
      if (!d) return
      warpDir = d
      warpStart = performance.now()
    }
    const onVisibility = () => {
      cancelAnimationFrame(raf)
      last = 0
      if (!document.hidden && !reduced) raf = requestAnimationFrame(loop)
    }

    resize()
    window.addEventListener('resize', resize)
    document.addEventListener('visibilitychange', onVisibility)
    if (!reduced) {
      window.addEventListener('scroll', onScroll, { passive: true })
      if (finePointer) window.addEventListener('pointermove', onPointer, { passive: true })
      startTilt()
      window.addEventListener('stella:warp', onWarp)
      raf = requestAnimationFrame(loop)
    }
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', resize)
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('pointermove', onPointer)
      window.removeEventListener('deviceorientation', onTilt)
      window.removeEventListener('pointerdown', askTilt)
      window.removeEventListener('stella:warp', onWarp)
    }
  }, [])

  return <canvas ref={ref} aria-hidden className="pointer-events-none fixed inset-0 -z-10 h-full w-full" />
}
