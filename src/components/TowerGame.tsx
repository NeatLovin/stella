import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { useDialog } from '../hooks/useDialog'
import { setDenyFestive } from '../lib/deny'
import { setJudeFestive } from '../lib/jude'
import type { TowerGame as Engine, TowerState } from '../lib/tower/game'
import { itemById, reach, type Item } from '../lib/tower/items'

const BEST_KEY = 'stella.tour.best'

/** Record de hauteur, en centimètres */
export function readTowerBest(): number {
  try {
    return Number(localStorage.getItem(BEST_KEY)) || 0
  } catch {
    return 0
  }
}
function writeBest(cm: number) {
  try {
    localStorage.setItem(BEST_KEY, String(cm))
  } catch {
    /* stockage indisponible : le record n'est pas gardé */
  }
}
export const meters = (cm: number) => (cm < 100 ? `${cm} cm` : `${(cm / 100).toFixed(2).replace('.', ',')} m`)

// Quoi qu'il arrive, c'est Jude.
const EXCUSES = [
  'C’est Jude. Il a soufflé dessus.',
  'Jude a éternué pile au mauvais moment.',
  'Deny a tout vu : c’est Jude qui a poussé.',
  'Jude dit que c’est le vent. Il n’y a pas de vent.',
  'Jude était à l’autre bout de la pièce. C’est quand même lui.',
  'On a retrouvé une trace de patte. Une grosse. Celle de Jude.',
  'Jude demande un avocat. C’est un aveu.',
  'Ta tour était parfaite. Jude, un peu moins.',
]
const CAUGHT = 'Pour une fois, c’est vraiment Jude.'

/** Un objet dessiné dans un petit canevas (prochain objet, vignette du menu) */
function ItemArt({ items, className = '' }: { items: { item: Item; x: number; y: number; k: number; rot?: number }[]; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = ref.current!
    const w = c.clientWidth
    const h = c.clientHeight
    if (!w) return
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    c.width = w * dpr
    c.height = h * dpr
    const g = c.getContext('2d')!
    for (const { item, x, y, k, rot = 0 } of items) {
      const s = (w * k * dpr) / 100
      g.setTransform(s, 0, 0, s, x * w * dpr, y * h * dpr)
      g.rotate(rot)
      item.draw(g)
    }
  }, [items])
  return <canvas ref={ref} aria-hidden className={className} />
}

const THUMB = [
  { item: itemById('coussin'), x: 0.5, y: 0.8, k: 0.34 },
  { item: itemById('jude'), x: 0.48, y: 0.45, k: 0.24 },
  { item: itemById('etoile'), x: 0.55, y: 0.14, k: 0.15, rot: 0.25 },
]
export const TowerThumb = ({ className }: { className?: string }) => <ItemArt items={THUMB} className={className} />

/** Mini-jeu plein écran : empiler les peluches le plus haut possible. */
export function TowerGame({ open, onClose, festive = false }: { open: boolean; onClose: () => void; festive?: boolean }) {
  // Bonnets de Noël, le temps de la partie
  useEffect(() => {
    if (!open) return
    setDenyFestive(festive)
    setJudeFestive(festive)
    return () => {
      setDenyFestive(false)
      setJudeFestive(false)
    }
  }, [open, festive])

  const root = useRef<HTMLDivElement>(null)
  useDialog(open, root, onClose)

  useEffect(() => {
    if (!open) return
    document.body.dataset.playing = '1'
    return () => {
      delete document.body.dataset.playing
    }
  }, [open])

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          ref={root}
          tabIndex={-1}
          role="dialog"
          aria-modal
          aria-label="La tour, le mini-jeu"
          className="fixed inset-0 z-[65] bg-night outline-none select-none [-webkit-touch-callout:none]"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          <Play onClose={onClose} />
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}

function Play({ onClose }: { onClose: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const engine = useRef<Engine | null>(null)
  const pressed = useRef(false)
  const [s, setS] = useState<TowerState | null>(null)
  const [best, setBest] = useState(readTowerBest)
  const [end, setEnd] = useState<{ cm: number; record: boolean; excuse: string } | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let alive = true
    let ended = false // une seule fin par partie
    const onState = (st: TowerState) => {
      if (!alive) return
      setS(st)
      if (st.phase !== 'over') {
        ended = false
        return setEnd(null)
      }
      if (ended) return
      ended = true
      const previous = readTowerBest()
      const record = st.best > previous
      if (record) {
        writeBest(st.best)
        setBest(st.best)
      }
      setEnd({ cm: st.best, record, excuse: st.culprit === 'jude' ? CAUGHT : EXCUSES[Math.floor(Math.random() * EXCUSES.length)] })
    }
    import('../lib/tower/game')
      .then(({ createTower }) => {
        if (!alive || !canvas.current) return
        engine.current = createTower(canvas.current, readTowerBest(), onState)
        if (import.meta.env.VITE_DEMO) (window as unknown as { __tower?: Engine }).__tower = engine.current
      })
      .catch(() => alive && setFailed(true))

    const key = (e: KeyboardEvent) => {
      const g = engine.current
      if (!g || (e.target as HTMLElement).closest?.('button')) return
      if (e.code === 'ArrowLeft') g.nudge(-0.15)
      else if (e.code === 'ArrowRight') g.nudge(0.15)
      else if ((e.code === 'ArrowUp' || e.code === 'KeyR') && !e.repeat) g.rotate()
      else if ((e.code === 'Space' || e.code === 'ArrowDown') && !e.repeat) g.drop()
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', key)
    return () => {
      alive = false
      window.removeEventListener('keydown', key)
      engine.current?.destroy()
      engine.current = null
    }
  }, [])

  // On fait glisser pour viser, on lâche pour poser. À la souris : on vise en bougeant, clic pour poser, clic droit pour tourner.
  const down = (e: PointerEvent) => {
    if ((e.target as HTMLElement).closest('button')) return
    if (e.button === 2) return engine.current?.rotate()
    if (!e.isPrimary) return
    pressed.current = true
    e.currentTarget.setPointerCapture(e.pointerId)
    engine.current?.aim(e.clientX)
  }
  const move = (e: PointerEvent) => {
    if (e.isPrimary && (pressed.current || e.pointerType === 'mouse')) engine.current?.aim(e.clientX)
  }
  const up = (e: PointerEvent) => {
    if (!pressed.current || !e.isPrimary) return
    pressed.current = false
    engine.current?.aim(e.clientX)
    engine.current?.drop()
  }

  return (
    <div
      className="absolute inset-0 touch-none"
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={() => (pressed.current = false)}
      onContextMenu={(e) => e.preventDefault()}
    >
      <canvas ref={canvas} role="img" aria-label="Une tour de peluches et d’objets posée sur un pouf, dans une chambre la nuit" className="absolute inset-0 block h-full w-full" />

      <header className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-start justify-between px-5 pt-[max(1rem,env(safe-area-inset-top))]">
        <div>
          <h2 className="font-display text-3xl font-medium tabular-nums lining-nums">{s && s.placed > 0 ? meters(s.cm) : 'La tour'}</h2>
          <p className="text-sm text-mist tabular-nums">{best > 0 ? `Record : ${meters(best)}` : 'Le plus haut possible'}</p>
          <p className="mt-1 text-lg leading-none tracking-widest" aria-label={`${s?.lives ?? 3} étoiles restantes`}>
            {[0, 1, 2].map((i) => (
              <span key={i} className={i < (s?.lives ?? 3) ? 'text-gold' : 'text-white/20'}>
                ✦
              </span>
            ))}
          </p>
        </div>
        <div className="flex items-start gap-3">
          {s && s.phase !== 'over' && (
            <div className="flex flex-col items-center rounded-2xl bg-night/50 px-2.5 pt-1.5 pb-1 ring-1 ring-white/10 backdrop-blur">
              <span className="text-[0.62rem] tracking-wider text-mist uppercase">Ensuite</span>
              <Next item={s.next} />
            </div>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer le jeu"
            className="pointer-events-auto flex h-11 w-11 items-center justify-center rounded-full bg-white/10 text-2xl leading-none text-starlight backdrop-blur"
          >
            ×
          </button>
        </div>
      </header>

      {failed && <p className="absolute inset-x-6 top-1/2 text-center text-mist">Le jeu n’a pas réussi à se charger. Vérifie ta connexion et réessaie.</p>}

      {s && s.phase !== 'over' && (
        <>
          {s.placed === 0 && s.lives === 3 && s.phase === 'aim' && (
            <p className="pointer-events-none absolute inset-x-0 top-[24%] flex justify-center px-6 text-center">
              <span className="glass rounded-full px-5 py-2.5 text-sm text-starlight">
                <span className="pointer-coarse:hidden">Vise avec la souris, clique pour poser</span>
                <span className="hidden pointer-coarse:inline">Glisse pour viser, lâche pour poser</span>
              </span>
            </p>
          )}
          <button
            type="button"
            onClick={(e) => {
              engine.current?.rotate()
              e.currentTarget.blur()
            }}
            className="absolute right-5 bottom-[max(1.5rem,env(safe-area-inset-bottom))] flex h-16 items-center gap-2 rounded-full bg-night/60 px-5 text-starlight shadow-[0_0_30px_rgba(46,91,255,.45)] ring-1 ring-electric/60 backdrop-blur active:scale-95"
          >
            <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M20 11a8 8 0 1 0-2.3 6.3M20 5v6h-6" />
            </svg>
            <span className="text-sm">Tourner</span>
            <span className="text-xs text-mist pointer-coarse:hidden">R</span>
          </button>
        </>
      )}

      {end && (
        <div aria-live="polite" className="pointer-events-none absolute inset-0 flex items-start justify-center px-6 pt-[19dvh]">
          <motion.div
            className="glass pointer-events-auto max-w-sm rounded-3xl px-7 py-6 text-center"
            initial={{ opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: 0.5 }}
          >
            <p className="font-display text-2xl leading-snug">{end.excuse}</p>
            <p className="font-display mt-3 text-4xl tabular-nums lining-nums">{meters(end.cm)}</p>
            <p className="mt-1 text-sm text-mist tabular-nums">{end.record ? 'Nouveau record ✦' : `Record : ${meters(best)}`}</p>
            <div className="mt-5 flex flex-col items-center gap-2">
              <button
                type="button"
                onClick={() => engine.current?.restart()}
                className="w-full rounded-full bg-electric px-6 py-2.5 text-sm font-medium text-white shadow-[0_0_24px_rgba(46,91,255,.45)]"
              >
                Rejouer
              </button>
              <button type="button" onClick={onClose} className="w-full rounded-full border border-white/15 bg-white/5 px-6 py-2.5 text-sm text-starlight hover:bg-white/10">
                Revenir à l’accueil
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </div>
  )
}

function Next({ item }: { item: Item }) {
  const [art, setArt] = useState([{ item, x: 0.5, y: 0.5, k: 0.5 }])
  useEffect(() => setArt([{ item, x: 0.5, y: 0.5, k: 0.46 / reach(item) }]), [item])
  return <ItemArt key={art[0].item.id} items={art} className="h-12 w-12" />
}
