import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useSettings } from '../context'
import { useDialog } from '../hooks/useDialog'
import type { RoseHandle, RoseTick } from '../lib/rose/scene'
import { TypedMessage } from './LilyEgg'

// Rose cachée : une rose en 3D faite de « je t'aime » dans 117 langues, puis une carte à ouvrir.
// three.js n'est chargé qu'à l'ouverture (le reste du site ne s'alourdit pas).

const prefersReduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
const fmt = new Intl.NumberFormat('fr-CH')

export function LoveRose({ open, onClose }: { open: boolean; onClose: () => void }) {
  const root = useRef<HTMLDivElement>(null)
  useDialog(open, root, onClose)

  useEffect(() => {
    if (!open) return
    document.body.dataset.playing = '1'
    const html = document.documentElement
    const prev = [html.style.overflow, document.body.style.overflow]
    html.style.overflow = 'hidden'
    document.body.style.overflow = 'hidden'
    return () => {
      delete document.body.dataset.playing
      html.style.overflow = prev[0]
      document.body.style.overflow = prev[1]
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
          aria-label="Une rose pour toi"
          className="fixed inset-0 z-[65] overflow-hidden bg-[#010208] outline-none"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.6 }}
        >
          <Rose onClose={onClose} />
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}

function Rose({ onClose }: { onClose: () => void }) {
  const { her_name, flower_message } = useSettings()
  const canvas = useRef<HTMLCanvasElement>(null)
  const rose = useRef<RoseHandle | null>(null)
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState(false)
  const [done, setDone] = useState(false)
  const [card, setCard] = useState(false)
  const [tick, setTick] = useState<RoseTick | null>(null)

  useEffect(() => {
    let cancelled = false
    let handle: RoseHandle | null = null
    import('../lib/rose/scene')
      .then(({ startRose }) => {
        if (cancelled || !canvas.current) return
        handle = startRose(canvas.current, {
          reduced: prefersReduced(),
          onReady: () => setReady(true),
          onTick: setTick,
          onDone: () => setDone(true),
        })
        if (!handle) {
          setFailed(true)
          setDone(true)
        }
        rose.current = handle
      })
      .catch(() => {
        setFailed(true)
        setDone(true)
      })
    return () => {
      cancelled = true
      handle?.stop()
      rose.current = null
    }
  }, [])

  const paragraphs = flower_message.split(/\n\s*\n/).filter(Boolean)
  const intro = ready && !done

  return (
    <div className="flex h-full flex-col items-center px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]">
      <div className="flex w-full flex-none items-center justify-between">
        {intro ? (
          <button type="button" onClick={() => rose.current?.skip()} className="py-2 text-sm text-mist hover:text-starlight">
            Passer
          </button>
        ) : done && !failed ? (
          <button
            type="button"
            onClick={() => {
              setCard(false)
              setDone(false)
              rose.current?.replay()
            }}
            className="py-2 text-sm text-mist hover:text-starlight"
          >
            Revoir l’éclosion
          </button>
        ) : (
          <span />
        )}
        <button
          type="button"
          onClick={onClose}
          aria-label="Fermer"
          className="flex h-11 w-11 items-center justify-center rounded-full bg-white/10 text-2xl leading-none text-starlight backdrop-blur"
        >
          ×
        </button>
      </div>

      <div className="relative min-h-0 w-full max-w-[44rem] flex-1">
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(closest-side_at_50%_45%,rgb(46_91_255/0.2),transparent)]" />
        <canvas
          ref={canvas}
          role="img"
          aria-label="Une rose bleue faite de « je t’aime » écrits dans 117 langues, qui s’ouvre. Glisse le doigt pour la faire tourner, pince pour zoomer."
          className="relative block h-full w-full touch-none"
        />
        {!ready && !failed && (
          <p className="absolute inset-x-0 top-1/2 -translate-y-1/2 animate-pulse text-center font-display text-xl italic text-mist">
            La rose se prépare…
          </p>
        )}
        {failed && <p className="absolute inset-x-0 top-1/3 px-6 text-center text-5xl">🌹</p>}

        {/* Compteurs pendant l'éclosion */}
        {intro && tick && (
          <div aria-hidden className="pointer-events-none absolute inset-x-0 top-2 text-center">
            <p className="font-display text-3xl tabular-nums text-starlight">{fmt.format(tick.phrases)}</p>
            <p className="text-xs tracking-wide text-mist">
              « je t’aime » · {tick.languages} langue{tick.languages > 1 ? 's' : ''}
            </p>
          </div>
        )}

        <AnimatePresence>
          {done && !failed && !card && (
            <motion.p
              className="pointer-events-none absolute inset-x-0 bottom-2 px-6 text-center font-display text-[clamp(1.05rem,0.6rem+1.4vh,1.4rem)] italic leading-snug text-starlight/90"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 1.2 }}
            >
              22 186 fois « je t’aime », dans 117 langues.
              <br />
              <span className="text-mist">Et c’est encore loin d’être assez.</span>
            </motion.p>
          )}
        </AnimatePresence>
      </div>

      <AnimatePresence>
        {done && paragraphs.length > 0 && (
          <motion.div
            className="mt-3 w-full max-w-[34rem] flex-none"
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, delay: 0.6 }}
          >
            {!card ? (
              <button
                type="button"
                onClick={() => setCard(true)}
                className="glass mx-auto flex items-center gap-3 rounded-2xl px-6 py-4 font-display text-2xl italic shadow-[0_0_40px_rgba(46,91,255,.25)]"
              >
                Pour {her_name || 'toi'} <span className="text-glow not-italic">✦</span>
              </button>
            ) : (
              <div className="glass max-h-[56dvh] overflow-y-auto rounded-3xl px-5 py-4 lg:px-8 lg:py-6">
                <TypedMessage paragraphs={paragraphs} />
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
