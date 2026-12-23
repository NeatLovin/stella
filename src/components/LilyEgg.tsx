// Le lys bleu : fleur de la collection qui éclot le jour de Noël (25 décembre), dans « Nos fleurs » et dans le jardin.
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useSettings } from '../context'
import { useDialog } from '../hooks/useDialog'

import { startLily } from '../lib/lily3d'

// Lys caché : un lys en 3D fait de points lumineux qui éclot, puis une carte à ouvrir.

const prefersReduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

export function LilyEgg({ open, onClose }: { open: boolean; onClose: () => void }) {
  const root = useRef<HTMLDivElement>(null)
  useDialog(open, root, onClose)

  useEffect(() => {
    if (!open) return
    document.body.dataset.playing = '1'
    // La page derrière ne défile plus : un seul écran, sans barre de défilement en double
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
          aria-label="Un lys pour toi"
          className="fixed inset-0 z-[65] overflow-hidden bg-night outline-none"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.6 }}
        >
          <Bloom onClose={onClose} />
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}

function Bloom({ onClose }: { onClose: () => void }) {
  const { her_name, lily_message } = useSettings()
  const canvas = useRef<HTMLCanvasElement>(null)
  const lily = useRef<ReturnType<typeof startLily>>(null)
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
    if (!canvas.current) return
    const handle = startLily(canvas.current, { onBloomed: () => setDone(true), reduced: prefersReduced() })
    if (!handle) {
      // Pas de WebGL : on passe directement au message
      setFailed(true)
      setDone(true)
      return
    }
    lily.current = handle
    return () => {
      handle.stop()
      lily.current = null
    }
  }, [])

  const paragraphs = lily_message.split(/\n\s*\n/).filter(Boolean)

  return (
    <div className="relative h-full w-full">
      {/* Le lys prend tout l'écran ; boutons et carte flottent par-dessus */}
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(closest-side_at_50%_42%,rgb(46_91_255/0.22),transparent)]" />
      <canvas
        ref={canvas}
        role="img"
        aria-label="Un lys bleu fait d’étoiles, qui s’ouvre. Glisse le doigt pour le faire tourner."
        className="absolute inset-0 block h-full w-full touch-none"
      />
      {failed && <p className="absolute inset-x-0 top-1/3 px-6 text-center text-5xl">🌸</p>}

      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between px-4 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <div className="pointer-events-auto">
          {done && !failed && (
            <button
              type="button"
              onClick={() => {
                setCard(false)
                setDone(false)
                lily.current?.restart()
              }}
              className="py-2 text-sm text-mist hover:text-starlight"
            >
              Refaire éclore
            </button>
          )}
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
        {done && !failed && !card && <p className="text-center text-xs text-mist/70">Fais-le tourner du bout du doigt</p>}
        <AnimatePresence>
          {done && paragraphs.length > 0 && (
            <motion.div
              className="pointer-events-auto w-full max-w-[34rem]"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.8 }}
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
                <div className="glass relative max-h-[62dvh] overflow-y-auto rounded-3xl px-5 py-4 pr-12 lg:px-8 lg:py-6 lg:pr-14">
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

/** Le message s'écrit lettre par lettre (affiché d'un coup si les animations sont réduites). */
export function TypedMessage({ paragraphs, instant }: { paragraphs: string[]; instant?: boolean }) {
  const full = paragraphs.join('\n\n')
  const [n, setN] = useState(() => (instant || prefersReduced() ? full.length : 0))

  useEffect(() => {
    if (n >= full.length) return
    const ch = full[n - 1]
    const delay = ch === '\n' ? 380 : ch === '.' || ch === ',' || ch === ':' ? 220 : 32
    const id = window.setTimeout(() => setN((x) => x + 1), delay)
    return () => clearTimeout(id)
  }, [n, full])

  const shown = full.slice(0, n).split('\n\n')
  return (
    <div className="font-display space-y-[0.6em] text-[clamp(0.98rem,0.45rem+1.45vh,1.32rem)] leading-snug">
      {/* Texte complet pour les lecteurs d'écran, la version animée est décorative */}
      <p className="sr-only">{full}</p>
      <div aria-hidden className="space-y-[0.6em]">
        {shown.map((p, i) => (
          <p key={i}>
            {p}
            {i === shown.length - 1 && n < full.length && <span className="ml-0.5 inline-block w-[0.5ch] animate-pulse text-glow">▍</span>}
          </p>
        ))}
      </div>
      {n < full.length && (
        <button type="button" onClick={() => setN(full.length)} className="font-sans text-sm text-mist hover:text-starlight">
          Tout afficher
        </button>
      )}
    </div>
  )
}
