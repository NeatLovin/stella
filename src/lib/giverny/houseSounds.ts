import type { EggId } from './eggIds'

// Petits sons de la maison, fabriqués sur place (aucun fichier, aucun morceau existant).

let ctx: AudioContext | null = null

function out(volume: number) {
  ctx ??= new AudioContext()
  void ctx.resume()
  const g = ctx.createGain()
  g.gain.value = volume
  g.connect(ctx.destination)
  return { c: ctx, g, t: ctx.currentTime + 0.03 }
}

/** note simple : fréquence de départ et d'arrivée, attaque nette, extinction douce */
function tone(c: AudioContext, dest: AudioNode, type: OscillatorType, f0: number, f1: number, at: number, len: number, vol: number) {
  const o = c.createOscillator()
  const g = c.createGain()
  o.type = type
  o.frequency.setValueAtTime(f0, at)
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), at + len)
  g.gain.setValueAtTime(0.0001, at)
  g.gain.exponentialRampToValueAtTime(vol, at + 0.008)
  g.gain.exponentialRampToValueAtTime(0.0001, at + len)
  o.connect(g).connect(dest)
  o.start(at)
  o.stop(at + len + 0.02)
}

function hiss(c: AudioContext, dest: AudioNode, at: number, len: number, freq: number, vol: number) {
  const b = c.createBuffer(1, Math.ceil(c.sampleRate * len), c.sampleRate)
  const d = b.getChannelData(0)
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 2
  const s = c.createBufferSource()
  s.buffer = b
  const f = c.createBiquadFilter()
  f.type = 'bandpass'
  f.frequency.value = freq
  const g = c.createGain()
  g.gain.value = vol
  s.connect(f).connect(g).connect(dest)
  s.start(at)
}

export function playEgg(id: EggId) {
  try {
    if (id === 'vinyle') {
      // deux mesures d'un rythme de fête (grosse caisse sur chaque temps, contretemps qui balance) et une basse
      const { c, g, t } = out(0.32)
      const s16 = 60 / 94 / 4
      hiss(c, g, t, 0.5, 3000, 0.12) // le diamant qui se pose
      const t0 = t + 0.45
      for (let bar = 0; bar < 3; bar++) {
        const b = t0 + bar * 16 * s16
        for (const k of [0, 4, 8, 12]) tone(c, g, 'sine', 130, 42, b + k * s16, 0.2, 0.9)
        for (const k of [3, 6, 11, 14]) {
          hiss(c, g, b + k * s16, 0.11, 1900, 0.55)
          tone(c, g, 'triangle', 240, 170, b + k * s16, 0.08, 0.3)
        }
        const root = [55, 65.4, 49][bar]
        for (const [k, m] of [[0, 1], [3, 1], [6, 1.5], [8, 1], [11, 1], [14, 1.5]]) tone(c, g, 'triangle', root * m, root * m, b + k * s16, 0.2, 0.55)
        for (const [k, m] of [[2, 6], [5, 7.2], [10, 8], [13, 6]]) tone(c, g, 'sine', root * m, root * m, b + k * s16, 0.28, 0.16)
      }
    } else if (id === 'bolide') {
      // le moteur monte dans les tours, deux fois, puis retombe
      const { c, g, t } = out(0.16)
      const f = c.createBiquadFilter()
      f.type = 'lowpass'
      f.frequency.value = 2600
      f.connect(g)
      for (const det of [1, 1.5, 2.01]) {
        const o = c.createOscillator()
        o.type = 'sawtooth'
        const v = c.createGain()
        const fr = o.frequency
        fr.setValueAtTime(70 * det, t)
        fr.exponentialRampToValueAtTime(320 * det, t + 0.55)
        fr.exponentialRampToValueAtTime(130 * det, t + 0.85)
        fr.exponentialRampToValueAtTime(430 * det, t + 1.6)
        fr.exponentialRampToValueAtTime(75 * det, t + 2.5)
        v.gain.setValueAtTime(0.0001, t)
        v.gain.exponentialRampToValueAtTime(0.4 / det, t + 0.1)
        v.gain.setValueAtTime(0.4 / det, t + 1.7)
        v.gain.exponentialRampToValueAtTime(0.0001, t + 2.6)
        o.connect(v).connect(f)
        o.start(t)
        o.stop(t + 2.7)
      }
    } else if (id === 'berline') {
      const { c, g, t } = out(0.16)
      for (const k of [0, 0.19]) for (const f of [1046, 1318]) tone(c, g, 'square', f, f, t + k, 0.09, 0.3) // bip bip
    } else if (id === 'pc') {
      const { c, g, t } = out(0.2)
      ;[523, 659, 784, 1046].forEach((f, i) => tone(c, g, 'triangle', f, f, t + i * 0.08, 0.22, 0.5))
    } else if (id === 'deny') {
      const { c, g, t } = out(0.22)
      for (const k of [0, 0.16, 0.34]) tone(c, g, 'sine', 900, 1500, t + k, 0.11, 0.6) // petit cri de suricate
    } else {
      const { c, g, t } = out(0.2)
      tone(c, g, 'sine', 420, 230, t, 0.42, 0.6) // couic de peluche vexée
      tone(c, g, 'sine', 300, 210, t + 0.5, 0.3, 0.4)
    }
  } catch {
    // pas d'audio : l'objet bouge quand même
  }
}
