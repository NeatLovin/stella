// Mis de côté : le lys 3D n'est plus affiché (remplacé par la fleur « je t'aime », LoveRose).
// Gardé pour un futur jour du calendrier ou une collection de fleurs (pas avant d'en avoir 2 visibles).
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
  const { her_name, flower_message } = useSettings()
  const canvas = useRef<HTMLCanvasElement>(null)
  const lily = useRef<ReturnType<typeof startLily>>(null)
  const [failed, setFailed] = useState(false)
  const [done, setDone] = useState(false)
  const [card, setCard] = useState(false)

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

  const paragraphs = flower_message.split(/\n\s*\n/).filter(Boolean)

  return (
    <div className="flex h-full flex-col items-center px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]">
      <div className="flex w-full flex-none items-center justify-between">
        {done && !failed ? (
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

      <div className="relative min-h-0 w-full max-w-[40rem] flex-1">
        {/* Halo bleu derrière la fleur */}
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(closest-side_at_50%_42%,rgb(46_91_255/0.22),transparent)]" />
        <canvas
          ref={canvas}
          role="img"
          aria-label="Un lys bleu fait d’étoiles, qui s’ouvre. Glisse le doigt pour le faire tourner."
          className="relative block h-full w-full touch-none"
        />
        {failed && <p className="absolute inset-x-0 top-1/3 px-6 text-center text-5xl">🌸</p>}
        {done && !failed && !card && (
          <p className="pointer-events-none absolute inset-x-0 bottom-1 text-center text-xs text-mist/70">Fais-le tourner du bout du doigt</p>
        )}
      </div>

      <AnimatePresence>
        {done && paragraphs.length > 0 && (
          <motion.div
            className="mt-3 w-full max-w-[34rem] flex-none"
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
              <div className="glass max-h-[62dvh] overflow-y-auto rounded-3xl px-5 py-4 lg:px-8 lg:py-6">
                <TypedMessage paragraphs={paragraphs} />
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

/** Le message s'écrit lettre par lettre (affiché d'un coup si les animations sont réduites). */
export function TypedMessage({ paragraphs }: { paragraphs: string[] }) {
  const full = paragraphs.join('\n\n')
  const [n, setN] = useState(() => (prefersReduced() ? full.length : 0))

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
