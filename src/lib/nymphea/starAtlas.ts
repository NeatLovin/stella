// Petite texture d'étoiles pour le nymphéa : au lieu de mots, la fleur est faite d'étoiles
// (étincelle à 4 branches, étoile à 5 branches, point lumineux, petite croix).
import * as THREE from 'three'
import type { FragmentEntry } from '../glaieul/reasonAtlas'

export function createStarAtlas(renderer: THREE.WebGLRenderer) {
  const size = 512
  const cell = size / 2
  const c = document.createElement('canvas')
  c.width = c.height = size
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#fff'

  const sparkle = (cx: number, cy: number, r: number, k = 0.16) => {
    ctx.beginPath()
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2
      const b = a + Math.PI / 4
      ctx[i ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * r, cy + Math.sin(a) * r)
      ctx.quadraticCurveTo(cx + Math.cos(b) * r * k, cy + Math.sin(b) * r * k, cx + Math.cos(a + Math.PI / 2) * r, cy + Math.sin(a + Math.PI / 2) * r)
    }
    ctx.fill()
  }
  const star5 = (cx: number, cy: number, r: number) => {
    ctx.beginPath()
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5
      const rr = i % 2 ? r * 0.45 : r
      ctx[i ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * rr, cy + Math.sin(a) * rr)
    }
    ctx.closePath()
    ctx.fill()
  }
  const dot = (cx: number, cy: number, r: number) => {
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r)
    g.addColorStop(0, 'rgba(255,255,255,1)')
    g.addColorStop(0.45, 'rgba(255,255,255,0.9)')
    g.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(cx, cy, r, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#fff'
  }

  sparkle(cell * 0.5, cell * 0.5, cell * 0.46)
  star5(cell * 1.5, cell * 0.52, cell * 0.44)
  dot(cell * 0.5, cell * 1.5, cell * 0.36)
  sparkle(cell * 1.5, cell * 1.5, cell * 0.4, 0.32)

  const rect = (col: number, row: number): FragmentEntry['uvRect'] => [col / 2, 1 - (row + 1) / 2, (col + 1) / 2, 1 - row / 2]
  // Les étincelles reviennent plus souvent que les autres formes
  const entries: FragmentEntry[] = [
    { reason: 0, uvRect: rect(0, 0), aspect: 1 },
    { reason: 0, uvRect: rect(0, 0), aspect: 1 },
    { reason: 0, uvRect: rect(1, 0), aspect: 1 },
    { reason: 0, uvRect: rect(0, 1), aspect: 1 },
    { reason: 0, uvRect: rect(1, 1), aspect: 1 },
  ]
  const texture = new THREE.CanvasTexture(c)
  texture.generateMipmaps = true
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.anisotropy = renderer.capabilities.getMaxAnisotropy()
  texture.needsUpdate = true
  return { texture, entries, dispose: () => texture.dispose() }
}
