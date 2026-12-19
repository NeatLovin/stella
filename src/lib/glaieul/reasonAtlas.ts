// Atlas de texte pour le glaïeul : chaque raison du bocal est découpée en petits morceaux
// (quelques mots) dessinés dans une texture, que les pétales réutilisent.
// Inspiré de l'atlas de la fleur « je t'aime » (MIT, voir src/lib/rose/LICENSE).
import * as THREE from 'three'

export interface FragmentEntry {
  /** Indice de la raison d'origine */
  reason: number
  uvRect: [number, number, number, number]
  aspect: number
}

export interface ReasonAtlas {
  texture: THREE.CanvasTexture
  entries: FragmentEntry[]
  dispose: () => void
}

// Police pleine et un peu grasse : les morceaux restent lisibles même vus de loin (texture réduite)
const FONT = '"Noto Sans", "Helvetica Neue", Arial, sans-serif'

/** Coupe une phrase en morceaux d'environ `max` caractères, sans couper les mots. */
export function splitReason(text: string, max = 24): string[] {
  const words = text.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean)
  const out: string[] = []
  let cur = ''
  for (const w of words) {
    if (cur && (cur + ' ' + w).length > max) {
      out.push(cur)
      cur = w
    } else cur = cur ? cur + ' ' + w : w
  }
  if (cur) out.push(cur)
  return out
}

export async function createReasonAtlas(renderer: THREE.WebGLRenderer, reasons: string[], maxSize = 4096): Promise<ReasonAtlas> {
  if ('fonts' in document) {
    await Promise.race([
      document.fonts.load(`600 48px ${FONT}`, 'Parce que tu es').catch(() => undefined),
      new Promise((r) => setTimeout(r, 2500)),
    ])
  }
  const maxTex = renderer.capabilities.maxTextureSize || 4096
  const size = Math.min(4096, maxTex, maxSize)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d', { alpha: true })!

  const pieces: { reason: number; text: string }[] = []
  reasons.forEach((r, i) => splitReason(r).forEach((t) => pieces.push({ reason: i, text: t })))

  // Taille de police choisie pour que tous les morceaux tiennent dans la texture
  const fit = (fs: number) => {
    const pad = fs * 0.32
    const row = Math.round(fs * 1.7)
    ctx.font = `600 ${fs}px ${FONT}`
    let x = pad
    let y = pad
    for (const p of pieces) {
      const w = Math.ceil(ctx.measureText(p.text).width + pad * 2)
      if (x + w > size) {
        x = pad
        y += row + pad
      }
      x += w + pad
    }
    return y + row + pad <= size
  }
  let fs = Math.round(80 * (size / 4096))
  const minFs = Math.round(26 * (size / 4096))
  while (fs > minFs && !fit(fs)) fs -= 2

  const pad = fs * 0.32
  const row = Math.round(fs * 1.7)
  ctx.font = `600 ${fs}px ${FONT}`
  ctx.textBaseline = 'middle'
  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = Math.max(1, fs * 0.05)
  ctx.lineJoin = 'round'
  ctx.textAlign = 'center'
  ctx.fillStyle = '#ffffff'

  const entries: FragmentEntry[] = []
  let x = pad
  let y = pad
  for (const p of pieces) {
    const tw = ctx.measureText(p.text).width
    const w = Math.ceil(tw + pad * 2)
    if (x + w > size) {
      x = pad
      y += row + pad
    }
    if (y + row > size) break
    ctx.strokeText(p.text, x + w / 2, y + row * 0.53)
    ctx.fillText(p.text, x + w / 2, y + row * 0.53)
    const inX = pad * 0.45
    const inY = row * 0.12
    entries.push({
      reason: p.reason,
      uvRect: [(x + inX) / size, 1 - (y + row - inY) / size, (x + w - inX) / size, 1 - (y + inY) / size],
      aspect: Math.max(0.8, (w - inX * 2) / (row - inY * 2)),
    })
    x += w + pad
  }

  const texture = new THREE.CanvasTexture(canvas)
  texture.generateMipmaps = true
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.magFilter = THREE.LinearFilter
  texture.anisotropy = renderer.capabilities.getMaxAnisotropy()
  texture.needsUpdate = true
  return { texture, entries, dispose: () => texture.dispose() }
}
