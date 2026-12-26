import type { Notebook } from './api'

// Cahier de démonstration : pages dessinées à la volée (aucun contenu personnel dans le dépôt public).

const W = 900
const H = 1400

function page(draw: (c: CanvasRenderingContext2D, rnd: () => number) => void, seed: number, bg = '#f2e8ce'): string {
  const cv = document.createElement('canvas')
  cv.width = W
  cv.height = H
  const c = cv.getContext('2d')!
  let s = seed * 9301 + 49297
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647)
  c.fillStyle = bg
  c.fillRect(0, 0, W, H)
  // grain du papier
  for (let i = 0; i < 2500; i++) {
    c.fillStyle = `rgba(120,100,60,${rnd() * 0.05})`
    c.fillRect(rnd() * W, rnd() * H, 2, 2)
  }
  c.strokeStyle = '#2a2530'
  c.fillStyle = '#2a2530'
  c.lineCap = 'round'
  draw(c, rnd)
  return cv.toDataURL('image/jpeg', 0.85)
}

/** Lignes d'« écriture » : des vagues qui ressemblent à une écriture manuscrite */
function writing(c: CanvasRenderingContext2D, rnd: () => number, top: number, lines: number) {
  c.lineWidth = 2.2
  for (let l = 0; l < lines; l++) {
    if (rnd() < 0.12) continue // paragraphe
    const y = top + l * 52
    let x = 90
    const end = 810 - rnd() * (l % 5 === 4 ? 400 : 60)
    while (x < end) {
      const wlen = 30 + rnd() * 70
      c.beginPath()
      for (let t = 0; t <= wlen; t += 3) {
        const yy = y + Math.sin((x + t) * 0.45 + rnd()) * 7 - (rnd() < 0.05 ? 14 : 0)
        if (t === 0) c.moveTo(x + t, yy)
        else c.lineTo(x + t, yy)
      }
      c.stroke()
      x += wlen + 16
    }
  }
}

function star(c: CanvasRenderingContext2D, x: number, y: number, r: number) {
  c.beginPath()
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5
    const rr = i % 2 ? r * 0.42 : r
    c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr)
  }
  c.closePath()
}

export function demoNotebook(): Notebook {
  const pages: string[] = []
  for (let i = 0; i < 12; i++) {
    pages.push(
      page((c, rnd) => {
        if (i % 3 === 1) {
          // un « dessin » : étoiles et cercles
          c.lineWidth = 4
          for (let k = 0; k < 6; k++) {
            star(c, 180 + rnd() * 540, 260 + rnd() * 880, 50 + rnd() * 110)
            c.stroke()
          }
          c.beginPath()
          c.arc(450, 700, 230, 0, Math.PI * 2)
          c.stroke()
        } else {
          writing(c, rnd, 150, 21)
        }
        c.font = 'italic 28px serif'
        c.fillText(`Page de démonstration ${i + 1}`, 90, 1320)
      }, i + 1),
    )
  }
  const cover = page(
    (c) => {
      c.fillStyle = '#1b1a1d'
      c.fillRect(0, 0, W, H)
      c.fillStyle = '#c9a06a'
      c.fillRect(44, 22, W - 64, H - 44)
      c.fillStyle = '#3a2a1c'
      c.font = '64px serif'
      c.fillText('Cahier de', 300, 640)
      c.fillText('démonstration', 250, 720)
      star(c, 220, 260, 90)
      c.fill()
    },
    99,
  )
  const back = page(
    (c) => {
      c.fillStyle = '#1b1a1d'
      c.fillRect(0, 0, W, H)
    },
    98,
  )
  return { cover, back, pages }
}
