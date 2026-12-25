// Touches de pinceau dessinées une fois dans une petite texture : tout le jardin est fait de ces touches.
import * as THREE from 'three'

export type BrushId = 'stroke' | 'dab' | 'comma' | 'thin'

export interface BrushAtlas {
  texture: THREE.CanvasTexture
  uv: Record<BrushId, [number, number, number, number]>
  dispose: () => void
}

/** `scale` : 2 sur un grand écran net (Mac, écran Retina) pour des touches plus fines et plus détaillées */
export function createBrushAtlas(scale = 1): BrushAtlas {
  const size = 512
  const half = size / 2
  const c = document.createElement('canvas')
  c.width = c.height = size * scale
  const ctx = c.getContext('2d')!
  ctx.scale(scale, scale)
  let seed = 7
  const rnd = () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }

  // Une touche = une forme pleine + des stries de poils plus ou moins chargées de peinture
  const bristles = (x: number, y: number, w: number, h: number, horizontal: boolean) => {
    ctx.save()
    ctx.globalCompositeOperation = 'destination-out'
    for (let i = 0; i < 26; i++) {
      ctx.globalAlpha = 0.1 + rnd() * 0.35
      ctx.lineWidth = 1 + rnd() * 2.5
      ctx.beginPath()
      if (horizontal) {
        const yy = y + rnd() * h
        ctx.moveTo(x + rnd() * w * 0.3, yy)
        ctx.lineTo(x + w * (0.6 + rnd() * 0.4), yy + (rnd() - 0.5) * 3)
      } else {
        const xx = x + rnd() * w
        ctx.moveTo(xx, y + rnd() * h * 0.3)
        ctx.lineTo(xx + (rnd() - 0.5) * 3, y + h * (0.6 + rnd() * 0.4))
      }
      ctx.stroke()
    }
    ctx.restore()
  }

  // Relief de la peinture : stries claires et sombres à l'intérieur de chaque touche (couleur = relief, alpha = forme)
  const impasto = (x: number, y: number, w: number, h: number, horizontal: boolean) => {
    ctx.save()
    ctx.globalCompositeOperation = 'source-atop'
    for (let i = 0; i < 40; i++) {
      const g = Math.round(150 + rnd() * 105)
      ctx.strokeStyle = `rgb(${g},${g},${g})`
      ctx.globalAlpha = 0.5
      ctx.lineWidth = 2 + rnd() * 5
      ctx.beginPath()
      if (horizontal) {
        const yy = y + rnd() * h
        ctx.moveTo(x, yy)
        ctx.lineTo(x + w, yy + (rnd() - 0.5) * 6)
      } else {
        const xx = x + rnd() * w
        ctx.moveTo(xx, y)
        ctx.lineTo(xx + (rnd() - 0.5) * 6, y + h)
      }
      ctx.stroke()
    }
    ctx.restore()
  }

  ctx.fillStyle = '#fff'
  ctx.strokeStyle = '#fff'

  // 1. Touche allongée (cellule haut-gauche)
  ctx.beginPath()
  ctx.moveTo(20, half / 2)
  ctx.bezierCurveTo(40, 38, half - 50, 52, half - 18, half / 2 - 10)
  ctx.bezierCurveTo(half - 8, half / 2 + 22, half - 60, half - 44, 36, half - 52)
  ctx.bezierCurveTo(14, half - 70, 10, half / 2 + 20, 20, half / 2)
  ctx.fill()
  impasto(0, 0, half, half, true)
  bristles(16, 44, half - 30, half - 96, true)

  // 2. Tache ronde irrégulière (cellule haut-droite)
  ctx.beginPath()
  for (let i = 0; i <= 24; i++) {
    const a = (i / 24) * Math.PI * 2
    const r = half * (0.36 + rnd() * 0.08)
    const x = half + half / 2 + Math.cos(a) * r
    const y = half / 2 + Math.sin(a) * r
    if (i) ctx.lineTo(x, y)
    else ctx.moveTo(x, y)
  }
  ctx.fill()
  impasto(half, 0, half, half, true)
  bristles(half + 24, 30, half - 48, half - 60, true)

  // 3. Virgule courbe (cellule bas-gauche)
  ctx.lineCap = 'round'
  ctx.lineWidth = 46
  ctx.beginPath()
  ctx.moveTo(40, half + half * 0.75)
  ctx.quadraticCurveTo(half * 0.3, half + 30, half - 40, half + half * 0.35)
  ctx.stroke()
  impasto(0, half, half, half, true)
  bristles(30, half + 40, half - 60, half - 80, true)

  // 4. Touche fine et longue (cellule bas-droite), verticale : herbe, saule
  ctx.beginPath()
  ctx.moveTo(half + half / 2 - 4, half + 10)
  ctx.quadraticCurveTo(half + half / 2 + 26, half + half / 2, half + half / 2 + 6, size - 8)
  ctx.quadraticCurveTo(half + half / 2 - 12, half + half / 2, half + half / 2 - 4, half + 10)
  ctx.fill()
  impasto(half, half, half, half, false)

  const texture = new THREE.CanvasTexture(c)
  texture.generateMipmaps = true
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.anisotropy = 4 * scale
  texture.needsUpdate = true
  // [u0, v0, u1, v1] (v vers le haut)
  return {
    texture,
    uv: {
      stroke: [0, 0.5, 0.5, 1],
      dab: [0.5, 0.5, 1, 1],
      comma: [0, 0, 0.5, 0.5],
      thin: [0.5, 0, 1, 0.5],
    },
    dispose: () => texture.dispose(),
  }
}
