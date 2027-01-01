// Petits sons du jeu, fabriqués sur place (aucun fichier).

let ctx: AudioContext | null = null

function tone(type: OscillatorType, f0: number, f1: number, delay: number, len: number, vol: number) {
  try {
    ctx ??= new AudioContext()
    void ctx.resume()
    const t = ctx.currentTime + 0.01 + delay
    const o = ctx.createOscillator()
    const g = ctx.createGain()
    o.type = type
    o.frequency.setValueAtTime(f0, t)
    o.frequency.exponentialRampToValueAtTime(f1, t + len)
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01)
    g.gain.exponentialRampToValueAtTime(0.0001, t + len)
    o.connect(g).connect(ctx.destination)
    o.start(t)
    o.stop(t + len + 0.03)
  } catch {
    // pas d'audio : on joue en silence
  }
}

export const sounds = {
  /** « pouf » pour une peluche, « toc » pour un objet dur */
  land: (soft: boolean, force: number) => (soft ? tone('sine', 190, 70, 0, 0.16, 0.05 + force * 0.12) : tone('triangle', 330, 120, 0, 0.09, 0.04 + force * 0.1)),
  settle: (n: number) => tone('sine', 520 + Math.min(n, 20) * 22, 560 + Math.min(n, 20) * 22, 0, 0.14, 0.05),
  fall: () => tone('sine', 420, 110, 0, 0.42, 0.1),
  bonus: () => [659, 784, 988, 1319].forEach((f, i) => tone('triangle', f, f, i * 0.07, 0.22, 0.08)),
  over: () => [392, 349, 294].forEach((f, i) => tone('triangle', f, f * 0.97, i * 0.16, 0.26, 0.08)),
}
