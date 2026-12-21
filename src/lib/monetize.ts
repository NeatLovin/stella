// Transforme une photo en « tableau de Monet » : un fond flou aux couleurs de la photo, puis des milliers
// de petites touches de pinceau orientées le long des formes, avec les ombres tirées vers le lilas
// et les lumières vers le crème, comme chez les impressionnistes. Tout se fait dans le navigateur.

const clamp = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v)

/** Charge une image (lien signé Supabase ou adresse locale) en autorisant la lecture de ses pixels */
export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = reject
    img.src = src
  })
}

/**
 * Peint l'image dans un canevas de taille w × h (recadrée au centre).
 * `seed` change le placement des touches d'un tableau à l'autre.
 */
export function monetize(img: HTMLImageElement, w: number, h: number, seed = 1): HTMLCanvasElement {
  let s = seed * 9301 + 49297
  const rnd = () => {
    s = (s * 16807) % 2147483647
    return s / 2147483647
  }
  // 1. source recadrée à petite taille (lecture des couleurs et des contours)
  const sw = 240
  const sh = Math.round((sw * h) / w)
  const src = document.createElement('canvas')
  src.width = sw
  src.height = sh
  const sx = src.getContext('2d', { willReadFrequently: true })!
  const ir = img.width / img.height
  const tr = w / h
  let cw = img.width
  let ch = img.height
  if (ir > tr) cw = img.height * tr
  else ch = img.width / tr
  sx.drawImage(img, (img.width - cw) / 2, (img.height - ch) / 2, cw, ch, 0, 0, sw, sh)
  const px = sx.getImageData(0, 0, sw, sh).data
  const at = (x: number, y: number) => {
    const i = (Math.min(sh - 1, Math.max(0, y | 0)) * sw + Math.min(sw - 1, Math.max(0, x | 0))) * 4
    return [px[i], px[i + 1], px[i + 2]]
  }
  const lum = (x: number, y: number) => {
    const [r, g, b] = at(x, y)
    return 0.299 * r + 0.587 * g + 0.114 * b
  }

  // 2. le tableau : fond flou et un peu saturé
  const out = document.createElement('canvas')
  out.width = w
  out.height = h
  const ctx = out.getContext('2d')!
  ctx.drawImage(src, 0, 0, w, h)
  ctx.filter = `blur(${Math.max(2, w / 120)}px) saturate(1.25)`
  ctx.drawImage(src, 0, 0, w, h)
  ctx.filter = 'none'

  // 3. les touches : grandes d'abord, puis de plus en plus fines
  const scale = w / sw
  const u = w / 300 // taille des touches relative au tableau
  const passes = [
    { n: 900, len: 16 * u, wid: 7 * u, detail: false },
    { n: 2200, len: 10 * u, wid: 4.2 * u, detail: false },
    { n: 3800, len: 6 * u, wid: 2.6 * u, detail: true },
    { n: 3400, len: 3.4 * u, wid: 1.6 * u, detail: true }, // petites touches sur les détails (visages, contours)
  ]
  ctx.lineCap = 'round'
  for (const p of passes) {
    for (let k = 0; k < p.n; k++) {
      const x = rnd() * sw
      const y = rnd() * sh
      if (p.detail) {
        const e = Math.abs(lum(x + 1, y) - lum(x - 1, y)) + Math.abs(lum(x, y + 1) - lum(x, y - 1))
        if (e < 18 && rnd() > 0.35) continue
      }
      let [r, g, b] = at(x, y)
      const l = (0.299 * r + 0.587 * g + 0.114 * b) / 255
      // ombres lilas, lumières crème, un peu plus de couleur
      if (l < 0.38) {
        const k2 = (0.38 - l) * 0.9
        r = r + (110 - r) * k2
        g = g + (95 - g) * k2
        b = b + (165 - b) * k2
      } else if (l > 0.7) {
        const k2 = (l - 0.7) * 0.6
        r = r + (255 - r) * k2
        g = g + (238 - g) * k2
        b = b + (205 - b) * k2
      }
      const m = (r + g + b) / 3
      const jit = (rnd() - 0.5) * 28
      r = clamp(m + (r - m) * 1.3 + jit)
      g = clamp(m + (g - m) * 1.3 + jit)
      b = clamp(m + (b - m) * 1.3 + jit)
      // la touche suit les formes : perpendiculaire au contour
      const gx = lum(x + 1, y) - lum(x - 1, y)
      const gy = lum(x, y + 1) - lum(x, y - 1)
      const a = Math.atan2(gy, gx) + Math.PI / 2 + (rnd() - 0.5) * 0.6
      const len = p.len * (0.6 + rnd() * 0.8)
      const X = x * scale
      const Y = y * scale
      ctx.strokeStyle = `rgba(${r | 0},${g | 0},${b | 0},0.86)`
      ctx.lineWidth = p.wid * (0.7 + rnd() * 0.6)
      ctx.beginPath()
      ctx.moveTo(X - (Math.cos(a) * len) / 2, Y - (Math.sin(a) * len) / 2)
      ctx.lineTo(X + (Math.cos(a) * len) / 2, Y + (Math.sin(a) * len) / 2)
      ctx.stroke()
    }
  }
  return out
}
