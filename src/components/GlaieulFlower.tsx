import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useSettings } from '../context'
import { useDialog } from '../hooks/useDialog'
import { api } from '../lib/api'
import type { GlaieulHandle, GlaieulTick } from '../lib/glaieul/scene'
import { TypedMessage } from './LilyEgg'

// Le glaïeul, sa fleur préférée, fait de toutes les raisons du bocal (onglet « Pour Elle »).
// Les raisons sont lues dans la base au moment d'ouvrir : chaque nouvelle raison fait grandir la fleur.
// three.js n'est chargé qu'à l'ouverture.

/** La raison lue en gros plan : celle qui parle de « l'amour de ma vie », sinon une préférée, sinon la première. */
function pickFeatured(list: { text: string; favorite: boolean }[]) {
  const norm = (t: string) => t.toLowerCase().replace(/[’`]/g, "'")
  return (list.find((r) => norm(r.text).includes("amour de ma vie")) ?? list.find((r) => r.favorite) ?? list[0])?.text ?? ''
}

const prefersReduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
const fmt = new Intl.NumberFormat('fr-CH')

export function GlaieulFlower({ open, onClose }: { open: boolean; onClose: () => void }) {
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
          aria-label="Un glaïeul pour toi"
          className="fixed inset-0 z-[65] overflow-hidden bg-[#010208] outline-none"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.6 }}
        >
          <Glaieul onClose={onClose} />
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}

function Glaieul({ onClose }: { onClose: () => void }) {
  const { her_name, glaieul_message } = useSettings()
  const canvas = useRef<HTMLCanvasElement>(null)
  const rose = useRef<GlaieulHandle | null>(null)
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState(false)
  const [done, setDone] = useState(false)
  const [card, setCard] = useState(false)
  // Une fois le mot lu, il se rouvre d'un coup (sans se réécrire lettre par lettre)
  const [read, setRead] = useState(false)
  const closeCard = () => {
    setCard(false)
    setRead(true)
  }
  const [tick, setTick] = useState<GlaieulTick | null>(null)
  const [total, setTotal] = useState(0)

  useEffect(() => {
    let cancelled = false
    let handle: GlaieulHandle | null = null
    Promise.all([import('../lib/glaieul/scene'), api.getReasons()])
      .then(([{ startGlaieul }, all]) => {
        if (cancelled || !canvas.current) return
        const mine = all.filter((r) => r.author === 'him')
        setTotal(mine.length)
        handle = startGlaieul(canvas.current, {
          reasons: mine.map((r) => r.text),
          featured: pickFeatured(mine),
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

  const paragraphs = glaieul_message.split(/\n\s*\n/).filter(Boolean)
  const intro = ready && !done

  return (
    <div className="relative h-full w-full">
      {/* La fleur prend tout l'écran ; boutons, compteurs et carte flottent par-dessus */}
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(closest-side_at_50%_45%,rgb(46_91_255/0.18),transparent)]" />
      <canvas
        ref={canvas}
        role="img"
        aria-label="Un glaïeul bleu fait de toutes les raisons du bocal, qui s’ouvre de bas en haut. Glisse le doigt pour le faire tourner, pince pour zoomer."
        className="absolute inset-0 block h-full w-full touch-none"
      />
      {!ready && !failed && (
        <p className="absolute inset-x-0 top-1/2 -translate-y-1/2 animate-pulse text-center font-display text-xl italic text-mist">
          Le glaïeul se prépare…
        </p>
      )}
      {failed && <p className="absolute inset-x-0 top-1/3 px-6 text-center text-5xl">🌸</p>}

      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between px-4 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <div className="pointer-events-auto">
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
          ) : null}
        </div>

        {/* Compteurs pendant l'éclosion */}
        {intro && tick && (
          <div aria-hidden className="pt-1 text-center [text-shadow:0_2px_10px_rgb(1_2_8),0_0_3px_rgb(1_2_8)]">
            <p className="font-display text-3xl tabular-nums text-starlight">{fmt.format(tick.reasons)}</p>
            <p className="text-xs tracking-wide text-mist">raison{tick.reasons > 1 ? 's' : ''} · 1 glaïeul</p>
          </div>
        )}

        <button
          type="button"
          onClick={onClose}
          aria-label="Fermer"
          className="pointer-events-auto flex h-11 w-11 items-center justify-center rounded-full bg-white/10 text-2xl leading-none text-starlight backdrop-blur"
        >
          ×
        </button>
      </div>

      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center gap-3 px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <AnimatePresence>
          {done && !failed && !card && (
            <motion.p
              className="px-2 text-center font-display text-[clamp(1.05rem,0.6rem+1.4vh,1.4rem)] italic leading-snug text-starlight/90 [text-shadow:0_2px_12px_rgb(1_2_8)]"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 1.2 }}
            >
              {total} raisons, une seule fleur.
              <br />
              <span className="text-mist">Et elle grandira à chaque nouvelle.</span>
            </motion.p>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {done && paragraphs.length > 0 && (
            <motion.div
              className="pointer-events-auto w-full max-w-[34rem]"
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
                <div className="glass relative max-h-[56dvh] overflow-y-auto rounded-3xl px-5 py-4 pr-12 lg:px-8 lg:py-6 lg:pr-14">
                  <button
                    type="button"
                    onClick={closeCard}
                    aria-label="Replier le mot"
                    className="absolute top-2 right-2 flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-xl leading-none text-starlight"
                  >
                    ×
                  </button>
                  <TypedMessage paragraphs={paragraphs} instant={read} />
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}
