import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useSettings } from '../context'
import { useDialog } from '../hooks/useDialog'
import { api } from '../lib/api'
import type { NympheaHandle } from '../lib/nymphea/scene'
import { TypedMessage } from './LilyEgg'

// Le nymphéa, pour la fan de Monet : un bassin peint à touches impressionnistes et une fleur
// faite de vos souvenirs (titres et textes de la timeline), lus dans la base à l'ouverture.
// three.js n'est chargé qu'à l'ouverture.

const prefersReduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

export function NympheaFlower({ open, onClose }: { open: boolean; onClose: () => void }) {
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
          aria-label="Un nymphéa pour toi"
          className="fixed inset-0 z-[65] overflow-hidden bg-[#010208] outline-none"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.6 }}
        >
          <Nymphea onClose={onClose} />
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}

function Nymphea({ onClose }: { onClose: () => void }) {
  const { her_name, nymphea_message } = useSettings()
  const canvas = useRef<HTMLCanvasElement>(null)
  const rose = useRef<NympheaHandle | null>(null)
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

  useEffect(() => {
    let cancelled = false
    let handle: NympheaHandle | null = null
    Promise.all([import('../lib/nymphea/scene'), api.getTimeline()])
      .then(([{ startNymphea }, events]) => {
        if (cancelled || !canvas.current) return
        handle = startNymphea(canvas.current, {
          texts: events.map((e) => [e.title, e.description].filter(Boolean).join(' · ')),
          reduced: prefersReduced(),
          onReady: () => setReady(true),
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

  const paragraphs = nymphea_message.split(/\n\s*\n/).filter(Boolean)
  const intro = ready && !done

  return (
    <div className="relative h-full w-full">
      {/* La fleur prend tout l'écran ; boutons, compteurs et carte flottent par-dessus */}
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(closest-side_at_50%_45%,rgb(46_91_255/0.18),transparent)]" />
      <canvas
        ref={canvas}
        role="img"
        aria-label="Un nymphéa qui s’ouvre sur un bassin peint comme une toile de Monet, fait de vos souvenirs. Glisse le doigt pour tourner autour, pince pour zoomer."
        className="absolute inset-0 block h-full w-full touch-none"
      />
      {!ready && !failed && (
        <p className="absolute inset-x-0 top-1/2 -translate-y-1/2 animate-pulse text-center font-display text-xl italic text-mist">
          Le bassin se peint…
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
              Nos souvenirs, peints comme un Monet.
              <br />
              <span className="text-mist">Et il en reste tant à peindre.</span>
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
