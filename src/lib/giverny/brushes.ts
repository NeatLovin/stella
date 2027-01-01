// Touches de pinceau dessinées une fois dans une texture : tout le jardin est fait de ces touches.
import * as THREE from 'three'

const IDS = [
  // touches simples
  'stroke', 'dab', 'comma', 'thin',
  // fleurs et feuillages, chacun peint comme un petit motif
  'daisy', 'rose', 'tulip', 'iris',
  'glad', 'spike', 'wisteria', 'lily',
  'leaf', 'spray', 'grass', 'pad',
] as const
export type BrushId = (typeof IDS)[number]

export interface BrushAtlas {
  texture: THREE.CanvasTexture
  uv: Record<BrushId, [number, number, number, number]>
  dispose: () => void
}

/**
 * Couleur de la texture = relief de la peinture (gris), alpha = forme de la touche.
 * Le cœur des fleurs est marqué en jaune (bleu à zéro) : le shader y pose du jaune d'or quelle que soit la fleur.
 * `scale` : 2 sur un grand écran net (Mac, écran Retina) pour des touches plus fines et plus détaillées.
 */
export function createBrushAtlas(scale = 1): BrushAtlas {
  const CELL = 256
  const size = CELL * 4
  const c = document.createElement('canvas')
  c.width = c.height = size * scale
  const ctx = c.getContext('2d')!
  ctx.scale(scale, scale)
  let seed = 7
  const rnd = () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  const gray = (g: number) => `rgb(${g},${g},${g})`

  // Relief de la peinture : stries claires et sombres à l'intérieur de la touche
  const impasto = (horizontal: boolean, n = 40, alpha = 0.5) => {
    ctx.save()
    ctx.globalCompositeOperation = 'source-atop'
    for (let i = 0; i < n; i++) {
      ctx.strokeStyle = gray(Math.round(150 + rnd() * 105))
      ctx.globalAlpha = alpha
      ctx.lineWidth = 2 + rnd() * 5
      const a = rnd() * CELL
      const b = a + (rnd() - 0.5) * 6
      ctx.beginPath()
      if (horizontal) {
        ctx.moveTo(0, a)
        ctx.lineTo(CELL, b)
      } else {
        ctx.moveTo(a, 0)
        ctx.lineTo(b, CELL)
      }
      ctx.stroke()
    }
    ctx.restore()
  }
  // Poils du pinceau : stries où la peinture manque
  const bristles = (x: number, y: number, w: number, h: number) => {
    ctx.save()
    ctx.globalCompositeOperation = 'destination-out'
    for (let i = 0; i < 26; i++) {
      ctx.globalAlpha = 0.1 + rnd() * 0.35
      ctx.lineWidth = 1 + rnd() * 2.5
      const yy = y + rnd() * h
      ctx.beginPath()
      ctx.moveTo(x + rnd() * w * 0.3, yy)
      ctx.lineTo(x + w * (0.6 + rnd() * 0.4), yy + (rnd() - 0.5) * 3)
      ctx.stroke()
    }
    ctx.restore()
  }
  /** pétale : goutte partant de (x, y), dans la direction a ; bord sombre, centre clair */
  const petal = (x: number, y: number, a: number, len: number, wid: number, g: number, pointed = false) => {
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(a)
    const shape = (k: number) => {
      ctx.beginPath()
      ctx.moveTo(0, 0)
      if (pointed) {
        ctx.quadraticCurveTo(len * 0.45, -wid * k, len * k, 0)
        ctx.quadraticCurveTo(len * 0.45, wid * k, 0, 0)
      } else {
        ctx.bezierCurveTo(len * 0.3, -wid * k, len * 1.05 * k, -wid * 0.9 * k, len * k, 0)
        ctx.bezierCurveTo(len * 1.05 * k, wid * 0.9 * k, len * 0.3, wid * k, 0, 0)
      }
      ctx.fill()
    }
    ctx.fillStyle = gray(Math.round(g * 0.66))
    shape(1)
    ctx.fillStyle = gray(Math.round(g))
    shape(0.86)
    // une nervure claire, comme un coup de pinceau plus chargé
    ctx.strokeStyle = gray(Math.min(255, Math.round(g * 1.18)))
    ctx.lineWidth = Math.max(1.5, wid * 0.16)
    ctx.globalAlpha = 0.7
    ctx.beginPath()
    ctx.moveTo(len * 0.25, -wid * 0.1)
    ctx.lineTo(len * 0.78, -wid * 0.14)
    ctx.stroke()
    ctx.restore()
  }
  const heart = (x: number, y: number, rad: number) => {
    for (let i = 0; i < 26; i++) {
      const a = rnd() * 6.28
      const d = Math.sqrt(rnd()) * rad
      const g = Math.round(150 + rnd() * 105)
      ctx.fillStyle = `rgb(${g},${g},0)`
      ctx.beginPath()
      ctx.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, rad * 0.32, 0, 6.29)
      ctx.fill()
    }
  }
  const M = CELL / 2

  const paint: Record<BrushId, () => void> = {
    stroke() {
      ctx.beginPath()
      ctx.moveTo(20, M)
      ctx.bezierCurveTo(40, 38, CELL - 50, 52, CELL - 18, M - 10)
      ctx.bezierCurveTo(CELL - 8, M + 22, CELL - 60, CELL - 44, 36, CELL - 52)
      ctx.bezierCurveTo(14, CELL - 70, 10, M + 20, 20, M)
      ctx.fill()
      impasto(true)
      bristles(16, 44, CELL - 30, CELL - 96)
    },
    dab() {
      ctx.beginPath()
      for (let i = 0; i <= 24; i++) {
        const a = (i / 24) * Math.PI * 2
        const r = CELL * (0.36 + rnd() * 0.08)
        if (i) ctx.lineTo(M + Math.cos(a) * r, M + Math.sin(a) * r)
        else ctx.moveTo(M + Math.cos(a) * r, M + Math.sin(a) * r)
      }
      ctx.fill()
      impasto(true)
      bristles(24, 30, CELL - 48, CELL - 60)
    },
    comma() {
      ctx.lineCap = 'round'
      ctx.lineWidth = 46
      ctx.beginPath()
      ctx.moveTo(40, CELL * 0.75)
      ctx.quadraticCurveTo(CELL * 0.3, 30, CELL - 40, CELL * 0.35)
      ctx.stroke()
      impasto(true)
      bristles(30, 40, CELL - 60, CELL - 80)
    },
    thin() {
      ctx.beginPath()
      ctx.moveTo(M - 4, 10)
      ctx.quadraticCurveTo(M + 26, M, M + 6, CELL - 8)
      ctx.quadraticCurveTo(M - 12, M, M - 4, 10)
      ctx.fill()
      impasto(false)
    },
    // dahlia, marguerite, cosmos : deux couronnes de pétales et un cœur d'or
    daisy() {
      for (let i = 0; i < 11; i++) petal(M, M, (i / 11) * 6.283 + rnd() * 0.2, 104 + rnd() * 14, 25, 200 + rnd() * 20)
      for (let i = 0; i < 9; i++) petal(M, M, (i / 9) * 6.283 + 0.3 + rnd() * 0.2, 70 + rnd() * 10, 19, 232 + rnd() * 20)
      heart(M, M, 22)
    },
    // rose : pétales enroulés, du bord clair au cœur sombre
    rose() {
      for (let ring = 0; ring < 5; ring++) {
        const R = 96 - ring * 19
        const n = 7 - ring
        for (let i = 0; i < n; i++) {
          const a = (i / n) * 6.283 + ring * 0.7 + rnd() * 0.25
          const x = M + Math.cos(a) * R * 0.55
          const y = M + Math.sin(a) * R * 0.55
          ctx.fillStyle = gray(Math.round(118 - ring * 12))
          ctx.beginPath()
          ctx.ellipse(x, y, R * 0.56, R * 0.46, a + 1.57, 0, 6.29)
          ctx.fill()
          ctx.fillStyle = gray(Math.round(255 - ring * 30))
          ctx.beginPath()
          ctx.ellipse(x + Math.cos(a) * 4, y + Math.sin(a) * 4, R * 0.5, R * 0.37, a + 1.57, 0, 6.29)
          ctx.fill()
        }
      }
      ctx.strokeStyle = gray(105)
      ctx.lineWidth = 5
      ctx.beginPath()
      for (let t = 0; t < 9; t += 0.2) ctx.lineTo(M + Math.cos(t) * t * 2.4, M + Math.sin(t) * t * 2.1)
      ctx.stroke()
    },
    // tulipe, pavot : une coupe debout (le haut de la fleur vers le haut)
    tulip() {
      petal(M, 214, -Math.PI / 2 - 0.34, 172, 44, 190)
      petal(M, 214, -Math.PI / 2 + 0.34, 172, 44, 200)
      petal(M, 218, -Math.PI / 2, 178, 52, 238)
    },
    // iris : trois pétales dressés, trois qui retombent, une langue d'or
    iris() {
      for (const a of [-2.25, -0.9]) petal(M, 138, a, 104, 34, 215)
      petal(M, 138, -Math.PI / 2, 116, 36, 245)
      for (const a of [2.75, 0.4]) petal(M, 130, a, 104, 38, 175)
      petal(M, 128, Math.PI / 2, 112, 44, 205)
      heart(M, 158, 12)
      heart(M, 176, 8)
    },
    // glaïeul : un épi, grandes fleurs ouvertes en bas, boutons serrés en haut
    glad() {
      ctx.strokeStyle = gray(110)
      ctx.lineWidth = 7
      ctx.beginPath()
      ctx.moveTo(M, CELL - 4)
      ctx.quadraticCurveTo(M + 8, M, M + 2, 12)
      ctx.stroke()
      for (let f = 0; f < 9; f++) {
        const y = 24 + f * 25
        const s = f % 2 ? 1 : -1
        const k = 0.3 + f * 0.09
        const x = M + s * (5 + f * 3.6)
        if (f < 3) {
          petal(x, y + 12, -Math.PI / 2 + s * 0.35, 34, 10 + f * 2, 205)
          continue
        }
        for (let i = 0; i < 6; i++) petal(x, y, (i / 6) * 6.283 + 0.4 + f, 46 * k + 10, 17 * k + 4, i % 2 ? 248 : 205, true)
        heart(x, y, 4 + k * 3)
      }
    },
    // delphinium, lupin : un épi de petites fleurs serrées
    spike() {
      for (let i = 0; i < 74; i++) {
        const t = i / 74
        const y = 12 + t * 236
        const w = 10 + Math.sin(Math.min(1, t * 1.25) * 1.57) * 42
        const x = M + (rnd() - 0.5) * 2 * w
        const rad = 8 + t * 9
        ctx.fillStyle = gray(Math.round(130 + rnd() * 30))
        ctx.beginPath()
        ctx.arc(x + 2, y + 3, rad, 0, 6.29)
        ctx.fill()
        ctx.fillStyle = gray(Math.round(195 + rnd() * 60))
        ctx.beginPath()
        ctx.arc(x, y, rad * 0.8, 0, 6.29)
        ctx.fill()
      }
    },
    // glycine : une grappe qui pend (large en haut, pointue en bas)
    wisteria() {
      for (let i = 0; i < 90; i++) {
        const t = Math.pow(i / 90, 0.9)
        const y = 10 + t * 236
        const w = (1 - t) * 50 + 5
        const x = M + (rnd() - 0.5) * 2 * w + Math.sin(t * 4) * 5
        const rad = 14 - t * 7
        ctx.fillStyle = gray(Math.round(128 + rnd() * 30))
        ctx.beginPath()
        ctx.ellipse(x + 2, y + 3, rad, rad * 0.8, rnd() * 3, 0, 6.29)
        ctx.fill()
        ctx.fillStyle = gray(Math.round(185 + rnd() * 70))
        ctx.beginPath()
        ctx.ellipse(x, y, rad * 0.8, rad * 0.6, rnd() * 3, 0, 6.29)
        ctx.fill()
      }
    },
    // nymphéa vu de côté : coupe de pétales pointus, cœur d'or
    lily() {
      for (const [n, len, wid, g, y] of [[9, 118, 20, 180, 176], [8, 104, 19, 215, 180], [7, 84, 17, 248, 184]] as const)
        for (let i = 0; i < n; i++) petal(M, y, -Math.PI + ((i + 0.5) / n) * Math.PI, len, wid, g + rnd() * 7, true)
      heart(M, 158, 17)
    },
    // une feuille avec sa nervure, pointe en haut
    leaf() {
      petal(M, CELL - 12, -Math.PI / 2, CELL - 26, 74, 215, true)
      ctx.strokeStyle = gray(140)
      ctx.lineWidth = 4
      ctx.beginPath()
      ctx.moveTo(M, CELL - 14)
      ctx.lineTo(M, 40)
      for (let i = 0; i < 5; i++) {
        const y = 200 - i * 32
        ctx.moveTo(M, y)
        ctx.lineTo(M - 30 + i * 3, y - 24)
        ctx.moveTo(M, y)
        ctx.lineTo(M + 30 - i * 3, y - 24)
      }
      ctx.stroke()
    },
    // un bouquet de petites feuilles : le feuillage des arbres et des buissons
    spray() {
      for (let i = 0; i < 30; i++) {
        const a = rnd() * 6.283
        const d = Math.sqrt(rnd()) * 84
        petal(M + Math.cos(a) * d, M + Math.sin(a) * d, a + (rnd() - 0.5) * 1.8, 38 + rnd() * 16, 12 + rnd() * 5, 150 + rnd() * 100, true)
      }
    },
    // une touffe d'herbe
    grass() {
      for (let i = 0; i < 15; i++) {
        const t = (i / 14 - 0.5) * 2
        const len = 150 + rnd() * 90 - Math.abs(t) * 50
        const x = M + t * 34
        const tipX = x + t * 62 + (rnd() - 0.5) * 24
        ctx.fillStyle = gray(Math.round(140 + rnd() * 115))
        ctx.beginPath()
        ctx.moveTo(x - 7, CELL)
        ctx.quadraticCurveTo(x - 5 + t * 10, CELL - len * 0.6, tipX, CELL - len)
        ctx.quadraticCurveTo(x + 9 + t * 10, CELL - len * 0.55, x + 7, CELL)
        ctx.fill()
      }
    },
    // feuille de nymphéa : ronde, avec son encoche et son bord clair
    pad() {
      const disc = (rad: number, g: number) => {
        ctx.fillStyle = gray(g)
        ctx.beginPath()
        ctx.moveTo(M, M)
        ctx.arc(M, M, rad, 0.28, 6.283 - 0.28)
        ctx.closePath()
        ctx.fill()
      }
      disc(116, 250)
      disc(106, 190)
      ctx.strokeStyle = gray(225)
      ctx.lineWidth = 3
      for (let i = 0; i < 13; i++) {
        const a = 0.45 + (i / 12) * 5.4
        ctx.beginPath()
        ctx.moveTo(M, M)
        ctx.lineTo(M + Math.cos(a) * 98, M + Math.sin(a) * 98)
        ctx.stroke()
      }
      impasto(true, 18, 0.25)
    },
  }

  const uv = {} as BrushAtlas['uv']
  // une petite marge évite que deux motifs voisins bavent l'un sur l'autre de loin
  const pad = 3 / size
  IDS.forEach((id, i) => {
    const cx = i % 4
    const cy = Math.floor(i / 4)
    // chaque motif reste dans sa case
    ctx.save()
    ctx.setTransform(scale, 0, 0, scale, cx * CELL * scale, cy * CELL * scale)
    ctx.beginPath()
    ctx.rect(0, 0, CELL, CELL)
    ctx.clip()
    ctx.fillStyle = '#fff'
    ctx.strokeStyle = '#fff'
    paint[id]()
    ctx.restore()
    // [u0, v0, u1, v1] (v vers le haut)
    uv[id] = [cx / 4 + pad, 1 - (cy + 1) / 4 + pad, (cx + 1) / 4 - pad, 1 - cy / 4 - pad]
  })

  const texture = new THREE.CanvasTexture(c)
  texture.generateMipmaps = true
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.anisotropy = 4 * scale
  texture.needsUpdate = true
  return { texture, uv, dispose: () => texture.dispose() }
}
