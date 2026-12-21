import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useDialog } from '../hooks/useDialog'
import type { GivernyHandle } from '../lib/giverny/scene'

const large = () => Math.min(window.innerWidth, window.innerHeight) >= 700

// Le jardin de Giverny peint en 3D, où l'on se promène. Prototype (page cachée #/giverny).
// three.js n'est chargé qu'à l'ouverture.

export function GivernyGarden({ open, onClose }: { open: boolean; onClose: () => void }) {
  const root = useRef<HTMLDivElement>(null)
  useDialog(open, root, onClose)
  useEffect(() => {
    if (!open) return
    document.body.dataset.playing = '1'
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      delete document.body.dataset.playing
      document.body.style.overflow = prev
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
          aria-label="Le jardin de Giverny"
          className="fixed inset-0 z-[65] bg-[#c9cbe0] outline-none"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.8 }}
        >
          <Garden onClose={onClose} />
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}

function Garden({ onClose }: { onClose: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const garden = useRef<GivernyHandle | null>(null)
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState(false)
  const [auto, setAuto] = useState(true)
  const [hint, setHint] = useState(true)
  const [atEnd, setAtEnd] = useState(false)
  const desktop = large()

  useEffect(() => {
    let cancelled = false
    let handle: GivernyHandle | null = null
    import('../lib/giverny/scene')
      .then(({ startGiverny }) => {
        if (cancelled || !canvas.current) return
        handle = startGiverny(canvas.current, {
          onProgress: (s) => {
            const end = s >= 0.999
            setAtEnd((was) => (was === end ? was : end))
          },
        })
        if (!handle) setFailed(true)
        else setReady(true)
        garden.current = handle
      })
      .catch(() => setFailed(true))
    const t = window.setTimeout(() => setHint(false), 8000)
    return () => {
      cancelled = true
      clearTimeout(t)
      handle?.stop()
      garden.current = null
    }
  }, [])

  useEffect(() => {
    if (atEnd) setAuto(false)
  }, [atEnd])

  const hold = (dir: -1 | 1) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.currentTarget.setPointerCapture(e.pointerId)
      garden.current?.setMove(dir)
      setAuto(false)
      setHint(false)
    },
    onPointerUp: () => garden.current?.setMove(0),
    onPointerCancel: () => garden.current?.setMove(0),
    onLostPointerCapture: () => garden.current?.setMove(0),
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  })

  return (
    <div className="relative h-full w-full select-none">
      <canvas
        ref={canvas}
        role="img"
        aria-label="Le jardin de Monet à Giverny, peint en 3D : le bassin aux nymphéas, le pont japonais et sa glycine, les saules pleureurs. Glisse pour regarder autour de toi, pince pour zoomer, et utilise les flèches pour avancer ou reculer."
        className="absolute inset-0 block h-full w-full touch-none"
        onPointerDown={() => setHint(false)}
      />
      {!ready && !failed && (
        <p className="absolute inset-x-0 top-1/2 -translate-y-1/2 animate-pulse text-center font-display text-xl italic text-night/70">
          On prépare les pinceaux…
        </p>
      )}
      {failed && <p className="absolute inset-x-0 top-1/3 px-6 text-center text-night">Le jardin n’a pas pu s’ouvrir sur cet appareil.</p>}

      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between px-4 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <span className="font-display rounded-full bg-night/35 px-3 py-1 text-lg italic text-starlight backdrop-blur">Giverny</span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fermer"
          className="pointer-events-auto flex h-11 w-11 items-center justify-center rounded-full bg-night/40 text-2xl leading-none text-starlight backdrop-blur"
        >
          ×
        </button>
      </div>

      <AnimatePresence>
        {hint && ready && (
          <motion.p
            className="pointer-events-none absolute inset-x-6 top-1/2 mx-auto max-w-sm -translate-y-1/2 rounded-2xl bg-night/45 px-4 py-3 text-center text-sm leading-relaxed text-starlight backdrop-blur"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
          >
            {desktop
              ? 'Clique et glisse pour regarder autour de toi · molette pour zoomer · ↑ ↓ (ou les flèches) pour avancer et reculer'
              : 'Glisse le doigt pour regarder autour de toi · pince pour zoomer · flèches pour avancer et reculer'}
          </motion.p>
        )}
      </AnimatePresence>

      {ready && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <button
            type="button"
            className="pointer-events-auto rounded-full bg-night/45 px-5 py-2.5 text-sm text-starlight backdrop-blur"
            onClick={() => {
              const next = !auto
              setAuto(next)
              garden.current?.setAuto(next)
            }}
          >
            {auto ? '⏸ Pause' : atEnd ? '↺ Recommencer' : '▶ Se balader'}
          </button>
          <div className="pointer-events-auto flex flex-col gap-3">
            <button
              type="button"
              aria-label="Avancer"
              className="flex h-16 w-16 touch-none items-center justify-center rounded-full bg-night/45 text-starlight backdrop-blur active:scale-95 active:bg-night/65"
              {...hold(1)}
            >
              <Arrow up />
            </button>
            <button
              type="button"
              aria-label="Reculer"
              className="flex h-16 w-16 touch-none items-center justify-center rounded-full bg-night/45 text-starlight backdrop-blur active:scale-95 active:bg-night/65"
              {...hold(-1)}
            >
              <Arrow />
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

function Arrow({ up = false }: { up?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className={`h-7 w-7 ${up ? '' : 'rotate-180'}`} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M12 19V5M5.5 11.5 12 5l6.5 6.5" />
    </svg>
  )
}
