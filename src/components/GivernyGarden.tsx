import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useDialog } from '../hooks/useDialog'
import type { GivernyHandle } from '../lib/giverny/scene'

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

  useEffect(() => {
    let cancelled = false
    let handle: GivernyHandle | null = null
    import('../lib/giverny/scene')
      .then(({ startGiverny }) => {
        if (cancelled || !canvas.current) return
        handle = startGiverny(canvas.current)
        if (!handle) setFailed(true)
        else setReady(true)
        garden.current = handle
      })
      .catch(() => setFailed(true))
    const t = window.setTimeout(() => setHint(false), 6000)
    return () => {
      cancelled = true
      clearTimeout(t)
      handle?.stop()
      garden.current = null
    }
  }, [])

  return (
    <div className="relative h-full w-full">
      <canvas
        ref={canvas}
        role="img"
        aria-label="Le jardin de Monet à Giverny, peint en 3D : le bassin aux nymphéas, le pont japonais et sa glycine, les saules pleureurs. Glisse vers le haut pour avancer, sur les côtés pour regarder autour de toi."
        className="absolute inset-0 block h-full w-full touch-none"
        onPointerDown={() => {
          setAuto(false)
          setHint(false)
        }}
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

      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center gap-3 px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <AnimatePresence>
          {hint && ready && (
            <motion.p
              className="rounded-full bg-night/45 px-4 py-2 text-center text-sm text-starlight backdrop-blur"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
            >
              Glisse vers le haut pour avancer, sur les côtés pour regarder
            </motion.p>
          )}
        </AnimatePresence>
        {ready && (
          <button
            type="button"
            className="pointer-events-auto rounded-full bg-night/45 px-5 py-2.5 text-sm text-starlight backdrop-blur"
            onClick={() => {
              const next = !auto
              setAuto(next)
              garden.current?.setAuto(next)
            }}
          >
            {auto ? '⏸ Pause' : '▶ Se balader'}
          </button>
        )}
      </div>
    </div>
  )
}
