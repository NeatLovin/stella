import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useDialog } from '../hooks/useDialog'
import { FLOWERS, isBloomed, isSecretDate, type FlowerId } from '../lib/flowers'
import type { GivernyHandle } from '../lib/giverny/scene'
import { GlaieulFlower } from './GlaieulFlower'
import { LilyEgg } from './LilyEgg'
import { LoveRose } from './LoveRose'
import { NympheaFlower } from './NympheaFlower'

const fmtDay = new Intl.DateTimeFormat('fr-CH', { day: 'numeric', month: 'long' })

const large = () => Math.min(window.innerWidth, window.innerHeight) >= 700
const touch = () => window.matchMedia?.('(pointer: coarse)').matches ?? false

// Le jardin de Giverny peint en 3D, où l'on se promène. Prototype (page cachée #/giverny).
// three.js n'est chargé qu'à l'ouverture.

export function GivernyGarden({ open, onClose }: { open: boolean; onClose: () => void }) {
  const root = useRef<HTMLDivElement>(null)
  // Échap sert d'abord à libérer la souris capturée : on ne ferme pas le jardin sur ce même appui
  const unlockedAt = useRef(0)
  useEffect(() => {
    const f = () => {
      if (!document.pointerLockElement) unlockedAt.current = performance.now()
    }
    document.addEventListener('pointerlockchange', f)
    return () => document.removeEventListener('pointerlockchange', f)
  }, [])
  useDialog(open, root, () => {
    if (document.pointerLockElement || performance.now() - unlockedAt.current < 400) return
    onClose()
  })
  useEffect(() => {
    if (!open) return
    document.body.dataset.playing = '1'
    // pas de traînée d'étoiles ni de halo de souris dans le jardin
    document.body.dataset.garden = '1'
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      delete document.body.dataset.playing
      delete document.body.dataset.garden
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
  const desktop = large() && !touch()
  const autoRef = useRef(true)
  autoRef.current = auto
  // Fleurs cachées dans le jardin : la plus proche, et celle qu'on a ouverte
  const [near, setNear] = useState<FlowerId | null>(null)
  const [openFlower, setOpenFlower] = useState<FlowerId | null>(null)
  const nearFlower = FLOWERS.find((f) => f.id === near) ?? null
  const nearBloomed = nearFlower ? isBloomed(nearFlower) : false
  const openIt = () => {
    if (!nearFlower || !nearBloomed) return
    garden.current?.setPaused(true)
    setOpenFlower(nearFlower.id)
  }
  const closeFlower = () => {
    setOpenFlower(null)
    garden.current?.setPaused(false)
    // la fleur a retiré le drapeau « jeu en cours » en se fermant : on le remet pour le jardin
    document.body.dataset.playing = '1'
  }
  const openRef = useRef(openIt)
  openRef.current = openIt
  useEffect(() => {
    // ordinateur : E ou Entrée pour ouvrir la fleur devant soi
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'KeyE' || e.code === 'Enter') openRef.current()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    let cancelled = false
    let handle: GivernyHandle | null = null
    import('../lib/giverny/scene')
      .then(({ startGiverny }) => {
        if (cancelled || !canvas.current) return
        handle = startGiverny(canvas.current, {
          stations: FLOWERS.map((f) => ({ id: f.id, bloomed: isBloomed(f) })),
          onNear: setNear,
          // -1 : la balade guidée s'est arrêtée (fin de l'allée ou on a pris la main)
          onProgress: (s) => {
            if (s < 0 && autoRef.current) setAuto(false)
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

  return (
    <div className="relative h-full w-full select-none">
      <canvas
        ref={canvas}
        role="img"
        aria-label="Le jardin de Monet à Giverny, peint en 3D : le bassin aux nymphéas, le pont japonais et sa glycine, les saules pleureurs. Utilise le joystick pour te promener librement, glisse pour regarder autour de toi et pince pour zoomer."
        className="absolute inset-0 block h-full w-full cursor-none touch-none"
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
              ? 'Bouge la souris pour regarder autour de toi · Z Q S D (ou W A S D, ou les flèches) pour te promener · molette pour zoomer · Échap pour libérer la souris · des fleurs bleues se cachent dans le jardin ✦'
              : 'Joystick pour te promener où tu veux · glisse le doigt pour regarder autour de toi · pince pour zoomer · des fleurs bleues se cachent dans le jardin ✦'}
          </motion.p>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {ready && nearFlower && !openFlower && (
          <motion.div
            key={nearFlower.id}
            className="pointer-events-none absolute inset-x-0 bottom-[calc(max(1.25rem,env(safe-area-inset-bottom))+9rem)] flex justify-center px-6"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
          >
            {nearBloomed ? (
              <button
                type="button"
                onClick={openIt}
                className="pointer-events-auto flex items-center gap-2 rounded-full bg-night/55 px-5 py-3 text-starlight shadow-[0_0_30px_rgba(46,91,255,.55)] ring-1 ring-electric/60 backdrop-blur"
              >
                <span aria-hidden style={{ filter: nearFlower.tint }}>
                  {nearFlower.emoji}
                </span>
                <span className="font-display text-lg italic">{nearFlower.name}</span>
                <span className="text-xs text-mist">{desktop ? '· E pour l’ouvrir' : '· toucher pour l’ouvrir'}</span>
              </button>
            ) : (
              <p className="rounded-full bg-night/50 px-5 py-3 text-center text-sm text-starlight backdrop-blur">
                Un bouton encore fermé…{' '}
                {isSecretDate(nearFlower) ? 'il éclora un jour, promis ✦' : `il éclora le ${fmtDay.format(new Date(nearFlower.since + 'T12:00:00'))} ✦`}
              </p>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      <LoveRose open={openFlower === 'jetaime'} onClose={closeFlower} />
      <GlaieulFlower open={openFlower === 'glaieul'} onClose={closeFlower} />
      <LilyEgg open={openFlower === 'lys'} onClose={closeFlower} />
      <NympheaFlower open={openFlower === 'nymphea'} onClose={closeFlower} />

      {ready && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          {desktop ? (
            <span />
          ) : (
            <Joystick
              onChange={(x, y) => {
                garden.current?.setStick(x, y)
                if (x || y) setHint(false)
              }}
            />
          )}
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
        </div>
      )}
    </div>
  )
}

/** Joystick virtuel (comme dans les jeux mobiles) : on pousse le bouton dans la direction où l'on veut aller */
function Joystick({ onChange }: { onChange: (x: number, y: number) => void }) {
  const base = useRef<HTMLDivElement>(null)
  const [knob, setKnob] = useState({ x: 0, y: 0 })
  const R = 44
  const update = (e: React.PointerEvent) => {
    const r = base.current?.getBoundingClientRect()
    if (!r) return
    let dx = e.clientX - (r.left + r.width / 2)
    let dy = e.clientY - (r.top + r.height / 2)
    const m = Math.hypot(dx, dy)
    if (m > R) {
      dx *= R / m
      dy *= R / m
    }
    setKnob({ x: dx, y: dy })
    onChange(dx / R, -dy / R)
  }
  const release = () => {
    setKnob({ x: 0, y: 0 })
    onChange(0, 0)
  }
  return (
    <div
      ref={base}
      role="application"
      aria-label="Joystick : pousse pour te déplacer"
      className="pointer-events-auto relative h-32 w-32 touch-none rounded-full border border-starlight/25 bg-night/30 backdrop-blur"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId)
        update(e)
      }}
      onPointerMove={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) update(e)
      }}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div
        className="absolute left-1/2 top-1/2 h-14 w-14 rounded-full bg-starlight/75 shadow-lg"
        style={{ transform: `translate(calc(-50% + ${knob.x}px), calc(-50% + ${knob.y}px))` }}
      />
    </div>
  )
}
