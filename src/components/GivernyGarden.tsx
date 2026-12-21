import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useSettings } from '../context'
import { useDialog } from '../hooks/useDialog'
import { useGardenAudio } from '../hooks/useGardenAudio'
import { useSpotifyLoop } from '../hooks/useSpotifyLoop'
import { api } from '../lib/api'
import { FLOWERS, isBloomed, isSecretDate, type FlowerId } from '../lib/flowers'
import { loadImage, monetize } from '../lib/monetize'
import type { GivernyHandle } from '../lib/giverny/scene'
import { GlaieulFlower } from './GlaieulFlower'
import { LilyEgg } from './LilyEgg'
import { LoveRose } from './LoveRose'
import { NympheaFlower } from './NympheaFlower'

const fmtDay = new Intl.DateTimeFormat('fr-CH', { day: 'numeric', month: 'long' })

const large = () => Math.min(window.innerWidth, window.innerHeight) >= 700
const touch = () => window.matchMedia?.('(pointer: coarse)').matches ?? false

// Le jardin de Giverny peint en 3D, où l'on se promène. Prototype (page cachée #/giverny).
// three.js n'est chargé qu'à l'ouverture. On commence dans la maison, devant la porte d'entrée
// où un mot est collé ; on sort dans le jardin en touchant l'écran (ou E sur ordinateur).

/** Max Richter – On the Nature of Daylight */
const GARDEN_TRACK = 'spotify:track:56oReVXIfUO9xkX7pHmEU0'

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
  const [hint, setHint] = useState(false)
  const desktop = large() && !touch()
  // porte de la maison → ouverture → jardin
  const [phase, setPhase] = useState<'door' | 'opening' | 'garden'>('door')
  const [wantIn, setWantIn] = useState(false)
  // musique : le fichier audio privé s'il est là (fiable, en boucle, volume réglable), sinon le lecteur Spotify
  const file = useGardenAudio()
  const spotify = useSpotifyLoop(GARDEN_TRACK, file.available === false)
  const music = file.available ? file : spotify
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
  // Sortir de la maison : la porte s'ouvre, le jardin reprend vie, la musique commence
  const enter = () => {
    if (phase !== 'door') return
    if (!ready) {
      setWantIn(true) // le jardin finit de se préparer : on sortira dès qu'il est prêt
      music.start()
      return
    }
    garden.current?.setPaused(false)
    garden.current?.lockPointer()
    music.start()
    setPhase('opening')
  }
  useEffect(() => {
    if (wantIn && ready && phase === 'door') {
      garden.current?.setPaused(false)
      setPhase('opening')
    }
  }, [wantIn, ready, phase])
  useEffect(() => {
    if (phase !== 'opening') return
    const t = window.setTimeout(() => {
      setPhase('garden')
      setHint(true) // le mode d'emploi n'apparaît qu'une fois dehors
    }, 1900)
    return () => clearTimeout(t)
  }, [phase])
  useEffect(() => {
    if (!hint) return
    const t = window.setTimeout(() => setHint(false), 9000)
    return () => clearTimeout(t)
  }, [hint])

  const keysRef = useRef({ openIt, enter, toggle: music.toggle, phase })
  keysRef.current = { openIt, enter, toggle: music.toggle, phase }
  useEffect(() => {
    // ordinateur : E ou Entrée pour sortir de la maison, puis pour ouvrir la fleur devant soi ; M pour la musique
    const onKey = (e: KeyboardEvent) => {
      const k = keysRef.current
      if (e.code === 'KeyM') return k.toggle()
      if (e.code !== 'KeyE' && e.code !== 'Enter') return
      if (k.phase === 'door') k.enter()
      else if (k.phase === 'garden') k.openIt()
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
        })
        garden.current = handle
        if (!handle) return setFailed(true)
        // dans la maison, le jardin attend derrière la porte (quelques images pour tout préparer, puis pause)
        const h = handle
        window.setTimeout(() => {
          if (!cancelled && keysRef.current.phase === 'door') h.setPaused(true)
          setReady(true)
        }, 600)
      })
      .catch(() => setFailed(true))
    return () => {
      cancelled = true
      handle?.stop()
      garden.current = null
    }
  }, [])

  return (
    // chaque premier geste (toucher, clic, touche) relance la musique si le navigateur l'avait bloquée
    <div className="relative h-full w-full select-none" onPointerDownCapture={music.start} onKeyDownCapture={music.start}>
      <canvas
        ref={canvas}
        role="img"
        aria-label="Le jardin de Monet à Giverny, peint en 3D : le bassin aux nymphéas, le pont japonais et sa glycine, les saules pleureurs. Utilise le joystick pour te promener librement, glisse pour regarder autour de toi et pince pour zoomer."
        className="absolute inset-0 block h-full w-full cursor-none touch-none"
        onPointerDown={() => setHint(false)}
      />
      {failed && phase !== 'door' && <p className="absolute inset-x-0 top-1/3 px-6 text-center text-night">Le jardin n’a pas pu s’ouvrir sur cet appareil.</p>}

      <AnimatePresence>
        {phase !== 'garden' && (
          <HouseDoor
            key="door"
            opening={phase === 'opening'}
            ready={ready || failed}
            waiting={wantIn && !ready}
            desktop={desktop}
            onEnter={enter}
          />
        )}
      </AnimatePresence>

      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center justify-between px-4 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <span className="font-display rounded-full bg-night/35 px-3 py-1 text-lg italic text-starlight backdrop-blur">Giverny</span>
        <span className="flex items-center gap-2">
        {desktop && file.available && (
          <label className="pointer-events-auto flex h-11 items-center gap-2 rounded-full bg-night/40 px-4 text-starlight backdrop-blur">
            <span className="sr-only">Volume de la musique</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={file.muted ? 0 : file.volume}
              onChange={(e) => {
                const v = Number(e.target.value)
                file.setVolume(v)
                if (v > 0 && file.muted) file.toggle()
              }}
              className="w-28 accent-electric"
            />
          </label>
        )}
        <button
          type="button"
          onClick={music.toggle}
          aria-label={music.muted ? 'Remettre la musique' : 'Couper la musique'}
          title={desktop ? 'M pour couper ou remettre la musique' : undefined}
          className="pointer-events-auto flex h-11 w-11 items-center justify-center rounded-full bg-night/40 text-starlight backdrop-blur"
        >
          <IconSound muted={music.muted} />
        </button>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fermer"
          className="pointer-events-auto flex h-11 w-11 items-center justify-center rounded-full bg-night/40 text-2xl leading-none text-starlight backdrop-blur"
        >
          ×
        </button>
        </span>
      </div>

      <AnimatePresence>
        {hint && phase === 'garden' && (
          <motion.p
            className="pointer-events-none absolute inset-x-6 top-1/2 mx-auto max-w-sm -translate-y-1/2 rounded-2xl bg-night/45 px-4 py-3 text-center text-sm leading-relaxed text-starlight backdrop-blur"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
          >
            {desktop
              ? 'Bouge la souris pour regarder autour de toi · Z Q S D (ou W A S D, ou les flèches) pour te promener · molette pour zoomer · M pour la musique · Échap pour libérer la souris · des fleurs bleues se cachent dans le jardin ✦'
              : 'Joystick pour te promener où tu veux · glisse le doigt pour regarder autour de toi · pince pour zoomer · des fleurs bleues se cachent dans le jardin ✦'}
          </motion.p>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {phase === 'garden' && nearFlower && !openFlower && (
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

      {phase === 'garden' && !desktop && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <Joystick
            onChange={(x, y) => {
              garden.current?.setStick(x, y)
              if (x || y) setHint(false)
            }}
          />
        </div>
      )}
      {spotify.host}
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

function IconSound({ muted }: { muted: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor" stroke="none" />
      {muted ? (
        <path d="m16 9.5 5 5m0-5-5 5" />
      ) : (
        <>
          <path d="M15.5 9a4 4 0 0 1 0 6" />
          <path d="M18 6.5a7.5 7.5 0 0 1 0 11" />
        </>
      )}
    </svg>
  )
}

/**
 * L'intérieur de la maison de Monet, juste derrière la porte d'entrée : murs peints, porte vitrée
 * à deux battants qui laisse deviner la lumière du jardin, et un mot pour Sarah collé dessus.
 */
function HouseDoor({ opening, ready, waiting, desktop, onEnter }: { opening: boolean; ready: boolean; waiting: boolean; desktop: boolean; onEnter: () => void }) {
  const { her_name, his_name, giverny_message } = useSettings()
  const paragraphs = (giverny_message || 'Bienvenue chez Monet.').split(/\n\s*\n/).filter(Boolean)
  const leaf = (side: 'left' | 'right') => (
    <div
      className="door-leaf relative h-full flex-1"
      style={{
        transformOrigin: side === 'left' ? 'left center' : 'right center',
        transform: opening ? `rotateY(${side === 'left' ? -105 : 105}deg)` : 'rotateY(0deg)',
        transition: 'transform 1.5s cubic-bezier(.6,.05,.3,1) .15s',
      }}
    >
      {/* vitres du haut : la lumière du jardin à travers le verre */}
      <div className="absolute inset-x-[9%] top-[5%] grid h-[52%] grid-cols-2 grid-rows-3 gap-[6px]">
        {Array.from({ length: 6 }, (_, i) => (
          <span key={i} className="door-glass rounded-[2px]" />
        ))}
      </div>
      {/* panneau du bas */}
      <div className="absolute inset-x-[12%] bottom-[5%] top-[62%] rounded-sm border-[3px] border-[#3f6f90]/60 shadow-[inset_0_0_18px_rgba(10,30,50,.25)]" />
      {/* poignée */}
      <span className={`absolute top-[57%] h-4 w-4 rounded-full bg-[#d9b35a] shadow ${side === 'left' ? 'right-[7%]' : 'left-[7%]'}`} />
    </div>
  )
  return (
    <motion.div
      className="house-wall absolute inset-0 z-10 flex flex-col items-center justify-center overflow-hidden px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-[max(4rem,env(safe-area-inset-top))]"
      initial={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.6 } }}
      onClick={() => ready && onEnter()}
      style={{ cursor: 'pointer' }}
    >
      {/* aux murs (grands écrans) : nos photos, repeintes à la manière de Monet, dans des cadres dorés */}
      <WallPaintings />
      {/* la porte à deux battants */}
      <div className="relative flex h-[min(78svh,720px)] w-[min(92vw,470px)] gap-[4px] rounded-t-md border-[10px] border-[#3f6f90] bg-[#2f5a78] p-[4px] shadow-[0_30px_80px_rgba(20,30,40,.45)] [perspective:1400px]">
        <div className="garden-light pointer-events-none absolute inset-0 rounded-t-sm" style={{ opacity: opening ? 1 : 0, transition: 'opacity 1.2s ease .3s' }} />
        {leaf('left')}
        {leaf('right')}

        {/* le mot collé sur la porte */}
        <div
          className="absolute left-1/2 top-[14%] z-10 w-[86%] max-w-[380px]"
          style={{ opacity: opening ? 0 : 1, transform: `translateX(-50%) rotate(-1.6deg) ${opening ? 'translateY(30px)' : ''}`, transition: 'opacity .5s, transform .5s' }}
          onClick={(e) => e.stopPropagation()}
        >
          <span aria-hidden className="absolute -top-3 left-1/2 z-10 h-6 w-24 -translate-x-1/2 rotate-[3deg] bg-[#9fc3ff]/55 shadow-sm" />
          <div className="note-paper max-h-[min(52svh,470px)] overflow-y-auto rounded-[3px] px-6 pb-6 pt-7 text-[#2a2620] shadow-[0_12px_30px_rgba(0,0,0,.35)]">
            <p className="font-display text-2xl italic text-[#1f3fd8]">Pour {her_name || 'toi'} ✦</p>
            {paragraphs.map((p, i) => (
              <p key={i} className="mt-3 font-display text-[1.07rem] leading-relaxed">
                {p}
              </p>
            ))}
            {his_name && <p className="mt-4 text-right font-display text-lg italic">{his_name}</p>}
          </div>
        </div>
      </div>

      <p
        className={`mt-5 rounded-full bg-night/55 px-5 py-2.5 text-center text-sm text-starlight backdrop-blur ${ready && !waiting ? 'animate-pulse' : ''}`}
        style={{ opacity: opening ? 0 : 1, transition: 'opacity .4s' }}
      >
        {!ready || waiting
          ? 'Le jardin se prépare… prends le temps de lire'
          : desktop
            ? 'Appuie sur E pour sortir dans le jardin ✦'
            : 'Touche l’écran pour sortir dans le jardin ✦'}
      </p>
    </motion.div>
  )
}

const FRAMES = [
  'left-[5%] top-[20%] h-[30%] w-[12%]',
  'left-[19%] top-[30%] h-[20%] w-[9.5%]',
  'right-[5%] top-[20%] h-[30%] w-[12%]',
  'right-[19%] top-[30%] h-[20%] w-[9.5%]',
]

/** Quatre de nos photos au hasard (mur de photos et souvenirs), peintes comme des Monet. Ordinateur seulement. */
function WallPaintings() {
  const [srcs, setSrcs] = useState<string[] | null>(null)
  useEffect(() => {
    if (!window.matchMedia('(min-width: 768px)').matches) return
    let cancelled = false
    Promise.all([api.getPhotos().catch(() => []), api.getTimeline().catch(() => [])])
      .then(async ([photos, events]) => {
        const paths = [...new Set([...photos.map((p) => p.image_path), ...events.map((e) => e.image_path).filter((p): p is string => !!p)])]
        for (let i = paths.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1))
          ;[paths[i], paths[j]] = [paths[j], paths[i]]
        }
        const pick = paths.slice(0, 4)
        if (!pick.length) return
        const urls = await api.imageUrls(pick)
        if (!cancelled) setSrcs(pick.map((p) => urls[p]).filter(Boolean))
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])
  return (
    <>
      {FRAMES.map((c, i) => {
        const src = srcs?.length ? srcs[i % srcs.length] : null
        return src ? (
          <MonetFrame key={i} src={src} seed={i + 1} className={c} />
        ) : (
          <span key={i} aria-hidden className={`print-frame absolute hidden md:block ${c}`} style={{ ['--h' as string]: `${(i * 47) % 360}deg` }} />
        )
      })}
    </>
  )
}

function MonetFrame({ src, seed, className }: { src: string; seed: number; className: string }) {
  const box = useRef<HTMLDivElement>(null)
  const [ok, setOk] = useState(true)
  useEffect(() => {
    let cancelled = false
    loadImage(src)
      .then((img) => {
        const el = box.current
        if (cancelled || !el) return
        const w = Math.round(el.clientWidth * Math.min(2, window.devicePixelRatio || 1))
        const h = Math.round(el.clientHeight * Math.min(2, window.devicePixelRatio || 1))
        if (w < 10 || h < 10) return
        const canvas = monetize(img, w, h, seed)
        canvas.className = 'h-full w-full'
        el.replaceChildren(canvas)
      })
      .catch(() => !cancelled && setOk(false))
    return () => {
      cancelled = true
    }
  }, [src, seed])
  if (!ok) return <span aria-hidden className={`print-frame absolute hidden md:block ${className}`} />
  return (
    <span aria-hidden className={`monet-frame absolute hidden md:block ${className}`}>
      <div ref={box} className="h-full w-full bg-[#c9cbe0]" />
    </span>
  )
}
