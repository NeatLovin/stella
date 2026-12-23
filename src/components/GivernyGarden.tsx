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
import type { GardenSpot, GivernyHandle } from '../lib/giverny/scene'
import { GlaieulFlower } from './GlaieulFlower'
import { IconFlower } from './icons'
import { LilyEgg } from './LilyEgg'
import { LoveRose } from './LoveRose'
import { NympheaFlower } from './NympheaFlower'

const fmtDay = new Intl.DateTimeFormat('fr-CH', { day: 'numeric', month: 'long' })

function shuffle<T>(a: T[]): T[] {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

// Nombre de fois qu'on est sorti dans le jardin, sur cet appareil (porte et mode d'emploi : seulement au début)
const VISITS_KEY = 'stella.gardenVisits'
const readVisits = () => {
  try {
    return Number(localStorage.getItem(VISITS_KEY)) || 0
  } catch {
    return 0
  }
}
const addVisit = () => {
  try {
    localStorage.setItem(VISITS_KEY, String(readVisits() + 1))
  } catch {
    /* navigation privée */
  }
}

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
    // idem pour le plein écran : Échap en sort d'abord
    const g = () => {
      if (!document.fullscreenElement) unlockedAt.current = performance.now()
    }
    document.addEventListener('pointerlockchange', f)
    document.addEventListener('fullscreenchange', g)
    return () => {
      document.removeEventListener('pointerlockchange', f)
      document.removeEventListener('fullscreenchange', g)
    }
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
      // en quittant le jardin, on sort aussi du plein écran ouvert à la sortie de la maison
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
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
  const [phase, setPhase] = useState<'door' | 'opening' | 'garden' | 'interior'>('door')
  const [spot, setSpot] = useState<GardenSpot>(null)
  const [fade, setFade] = useState(false)
  const [houseHint, setHouseHint] = useState(false)
  // nos photos du mur « Nous », pour les cadres du salon-atelier
  const photoUrls = useRef<string[]>([])
  useEffect(() => {
    let cancelled = false
    api
      .getPhotos()
      .then(async (photos) => {
        const paths = shuffle([...new Set(photos.map((p) => p.image_path))]).slice(0, 12)
        if (!paths.length) return
        const urls = await api.imageUrls(paths)
        if (!cancelled) photoUrls.current = paths.map((p) => urls[p]).filter(Boolean)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])
  const [wantIn, setWantIn] = useState(false)
  const [visits] = useState(readVisits) // visites précédentes, à l'ouverture
  // « Nos fleurs » dans le jardin (la collection n'a plus de bouton sur l'accueil à partir du 24 décembre)
  const [showFlowers, setShowFlowers] = useState(false)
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
    if (!showFlowersRef.current) garden.current?.setPaused(false)
    // la fleur a retiré le drapeau « jeu en cours » en se fermant : on le remet pour le jardin
    document.body.dataset.playing = '1'
  }
  const showFlowersRef = useRef(false)
  showFlowersRef.current = showFlowers
  const toggleFlowers = (on: boolean) => {
    setShowFlowers(on)
    garden.current?.setPaused(on)
  }
  // Passer d'un monde à l'autre derrière un court fondu
  const crossfade = (then: () => void) => {
    setFade(true)
    window.setTimeout(() => {
      then()
      window.setTimeout(() => setFade(false), 60)
    }, 320)
  }
  // Visiter la maison : depuis l'écran de la porte, ou en montant le perron dans le jardin
  const enterHouse = (fromDoor: boolean) => {
    if (!ready) return
    if (fromDoor) {
      if (desktop && document.fullscreenEnabled && !document.fullscreenElement)
        document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {})
      garden.current?.lockPointer()
      music.start()
    }
    crossfade(() => {
      garden.current?.setMode('interior')
      garden.current?.setPaused(false)
      setPhase('interior')
      setHouseHint(true)
    })
  }
  // Ressortir par la porte d'entrée : on retrouve le mot sur la porte, puis le jardin
  const leaveHouse = () => {
    garden.current?.setPaused(true)
    setPhase('door')
  }
  useEffect(() => {
    if (!houseHint) return
    const t = window.setTimeout(() => setHouseHint(false), 7000)
    return () => clearTimeout(t)
  }, [houseHint])
  // Sortir de la maison : la porte s'ouvre, le jardin reprend vie, la musique commence
  const enter = () => {
    if (phase !== 'door') return
    if (!ready) {
      setWantIn(true) // le jardin finit de se préparer : on sortira dès qu'il est prêt
      music.start()
      return
    }
    garden.current?.setMode('garden')
    garden.current?.setPaused(false)
    // ordinateur : plein écran dès qu'on ouvre la porte (il faut le demander pendant le clic ou l'appui de touche)
    if (desktop && document.fullscreenEnabled && !document.fullscreenElement)
      document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {})
    garden.current?.lockPointer()
    music.start()
    setPhase('opening')
  }
  useEffect(() => {
    if (wantIn && ready && phase === 'door') {
      garden.current?.setMode('garden')
      garden.current?.setPaused(false)
      setPhase('opening')
    }
  }, [wantIn, ready, phase])
  useEffect(() => {
    if (phase !== 'opening') return
    const t = window.setTimeout(() => {
      setPhase('garden')
      addVisit()
      if (visits < 2) setHint(true) // le mode d'emploi : une fois dehors, et seulement les 2 premières visites
    }, 1900)
    return () => clearTimeout(t)
  }, [phase, visits])
  useEffect(() => {
    if (!hint) return
    const t = window.setTimeout(() => setHint(false), 9000)
    return () => clearTimeout(t)
  }, [hint])

  const keysRef = useRef({ openIt, enter, toggle: music.toggle, phase, toggleFlowers, showFlowers, spot, enterHouse, leaveHouse })
  keysRef.current = { openIt, enter, toggle: music.toggle, phase, toggleFlowers, showFlowers, spot, enterHouse, leaveHouse }
  useEffect(() => {
    // ordinateur : E ou Entrée pour sortir de la maison, puis pour ouvrir la fleur devant soi ; M pour la musique
    const onKey = (e: KeyboardEvent) => {
      const k = keysRef.current
      if (e.code === 'KeyM') return k.toggle()
      if (e.code === 'KeyF' && k.phase === 'garden') return k.toggleFlowers(!k.showFlowers) // F : Nos fleurs
      if (e.code !== 'KeyE' && e.code !== 'Enter') return
      if (k.showFlowers) return
      if (k.phase === 'door') k.enter()
      else if (k.phase === 'interior') {
        if (k.spot === 'exit') k.leaveHouse()
      } else if (k.phase === 'garden') {
        if (k.spot === 'enter') k.enterHouse(false)
        else k.openIt()
      }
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
          onSpot: setSpot,
          paintings: () => photoUrls.current,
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
        {(phase === 'door' || phase === 'opening') && (
          <HouseDoor
            key="door"
            opening={phase === 'opening'}
            ready={ready || failed}
            waiting={wantIn && !ready}
            desktop={desktop}
            returning={visits > 0}
            onEnter={enter}
            onVisit={() => enterHouse(true)}
          />
        )}
      </AnimatePresence>

      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center justify-between px-4 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <span className="font-display rounded-full bg-night/35 px-3 py-1 text-lg italic text-starlight backdrop-blur">Giverny</span>
        <span className="flex items-center gap-2">
        {phase === 'garden' && (
          <button
            type="button"
            onClick={() => toggleFlowers(true)}
            aria-label="Nos fleurs"
            title={desktop ? 'F pour ouvrir Nos fleurs' : undefined}
            className="pointer-events-auto flex h-11 items-center gap-1.5 rounded-full bg-night/40 px-3.5 text-starlight backdrop-blur"
          >
            <IconFlower width={20} height={20} />
            {desktop && (
              <>
                <span className="text-sm">Nos fleurs</span>
                <kbd className="ml-1 rounded bg-starlight/15 px-1.5 py-0.5 font-sans text-[0.7rem] text-starlight/85">F</kbd>
              </>
            )}
          </button>
        )}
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
          className={`pointer-events-auto flex h-11 items-center justify-center gap-1.5 rounded-full bg-night/40 text-starlight backdrop-blur ${desktop ? 'px-3.5' : 'w-11'}`}
        >
          <IconSound muted={music.muted} />
          {desktop && <kbd className="rounded bg-starlight/15 px-1.5 py-0.5 font-sans text-[0.7rem] text-starlight/85">M</kbd>}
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
              ? 'Bouge la souris pour regarder autour de toi · Z Q S D (ou W A S D, ou les flèches) pour te promener · molette pour zoomer · M pour la musique · F pour Nos fleurs · Échap pour libérer la souris · des fleurs bleues se cachent dans le jardin ✦'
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

      <AnimatePresence>
        {((phase === 'garden' && spot === 'enter') || (phase === 'interior' && spot === 'exit')) && !openFlower && (
          <motion.div
            key={spot}
            className="pointer-events-none absolute inset-x-0 bottom-[calc(max(1.25rem,env(safe-area-inset-bottom))+9rem)] z-20 flex justify-center px-6"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
          >
            <button
              type="button"
              onClick={() => (spot === 'enter' ? enterHouse(false) : leaveHouse())}
              className="pointer-events-auto rounded-full bg-night/55 px-5 py-3 text-starlight shadow-[0_0_30px_rgba(46,91,255,.45)] ring-1 ring-electric/50 backdrop-blur"
            >
              <span className="font-display text-lg italic">{spot === 'enter' ? 'Entrer dans la maison' : 'Sortir dans le jardin'}</span>
              <span className="ml-2 text-xs text-mist">{desktop ? '· E' : '· toucher'}</span>
            </button>
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {houseHint && phase === 'interior' && (
          <motion.p
            className="pointer-events-none absolute inset-x-6 top-24 z-20 mx-auto max-w-sm rounded-2xl bg-night/50 px-4 py-3 text-center text-sm leading-relaxed text-starlight backdrop-blur"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
          >
            Bienvenue chez Monet ✦ Visite les pièces (le salon-atelier est tout au bout à gauche), puis ressors par la porte d’entrée.
          </motion.p>
        )}
      </AnimatePresence>
      <div className="pointer-events-none absolute inset-0 z-40 bg-night transition-opacity duration-300" style={{ opacity: fade ? 1 : 0 }} />

      <FlowersSheet
        open={showFlowers}
        onClose={() => toggleFlowers(false)}
        onOpen={(id) => {
          garden.current?.setPaused(true)
          setOpenFlower(id)
        }}
      />
      <LoveRose open={openFlower === 'jetaime'} onClose={closeFlower} />
      <GlaieulFlower open={openFlower === 'glaieul'} onClose={closeFlower} />
      <LilyEgg open={openFlower === 'lys'} onClose={closeFlower} />
      <NympheaFlower open={openFlower === 'nymphea'} onClose={closeFlower} />

      {(phase === 'garden' || phase === 'interior') && !desktop && (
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
function HouseDoor({
  opening,
  ready,
  waiting,
  desktop,
  returning,
  onEnter,
  onVisit,
}: {
  opening: boolean
  ready: boolean
  waiting: boolean
  desktop: boolean
  returning: boolean
  onEnter: () => void
  onVisit: () => void
}) {
  // déjà venue : le mot est replié (on peut le relire) et un grand bouton permet de sortir tout de suite
  const [unfolded, setUnfolded] = useState(!returning)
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
      <div className="relative flex h-[min(78svh,720px)] w-[min(92vw,470px)] md:h-[min(84svh,860px)] md:w-[min(46vw,600px)] gap-[4px] rounded-t-md border-[10px] border-[#3f6f90] bg-[#2f5a78] p-[4px] shadow-[0_30px_80px_rgba(20,30,40,.45)] [perspective:1400px]">
        <div className="garden-light pointer-events-none absolute inset-0 rounded-t-sm" style={{ opacity: opening ? 1 : 0, transition: 'opacity 1.2s ease .3s' }} />
        {leaf('left')}
        {leaf('right')}

        {/* le mot collé sur la porte */}
        <div
          className="absolute left-1/2 top-[14%] z-10 w-[86%] max-w-[380px] md:top-[9%] md:w-[90%] md:max-w-[540px]"
          style={{ opacity: opening ? 0 : 1, transform: `translateX(-50%) rotate(-1.6deg) ${opening ? 'translateY(30px)' : ''}`, transition: 'opacity .5s, transform .5s' }}
          onClick={(e) => e.stopPropagation()}
        >
          <span aria-hidden className="absolute -top-3 left-1/2 z-10 h-6 w-24 -translate-x-1/2 rotate-[3deg] bg-[#9fc3ff]/55 shadow-sm" />
          {!unfolded ? (
            <button
              type="button"
              onClick={() => setUnfolded(true)}
              className="note-paper mx-auto block w-[min(100%,15rem)] rounded-[3px] px-5 pb-4 pt-6 text-center text-[#2a2620] shadow-[0_12px_30px_rgba(0,0,0,.35)]"
            >
              <span className="block font-display text-xl italic text-[#1f3fd8]">Pour {her_name || 'toi'} ✦</span>
              <span className="mt-1 block text-sm text-[#5a5248]">✉ Relire mon mot</span>
            </button>
          ) : (
          <div className="note-paper max-h-[min(52svh,470px)] overflow-y-auto rounded-[3px] px-6 pb-6 pt-7 md:max-h-[min(66svh,640px)] md:px-9 md:pb-8 md:pt-9 text-[#2a2620] shadow-[0_12px_30px_rgba(0,0,0,.35)]">
            <p className="font-display text-2xl italic text-[#1f3fd8] md:text-[2.1rem]">Pour {her_name || 'toi'} ✦</p>
            {paragraphs.map((p, i) => (
              <p key={i} className="mt-3 font-display text-[1.07rem] leading-relaxed md:mt-4 md:text-[1.38rem] md:leading-[1.65]">
                {p}
              </p>
            ))}
            {his_name && <p className="mt-4 text-right font-display text-lg italic md:text-2xl">{his_name}</p>}
          </div>
          )}
        </div>
      </div>

      {returning && ready && !waiting ? (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            onEnter()
          }}
          className="mt-5 rounded-full bg-electric px-6 py-3 font-medium text-starlight shadow-[0_0_30px_rgba(46,91,255,.6)]"
          style={{ opacity: opening ? 0 : 1, transition: 'opacity .4s' }}
        >
          Sortir directement dans le jardin ✦{desktop ? ' (E)' : ''}
        </button>
      ) : (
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
      )}
      {ready && !waiting && !opening && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            onVisit()
          }}
          className="mt-3 text-sm text-night/75 underline decoration-night/30 underline-offset-4 hover:text-night"
        >
          ou visiter d’abord la maison de Monet
        </button>
      )}
    </motion.div>
  )
}

const FRAMES = [
  'left-[5%] top-[20%] h-[30%] w-[12%]',
  'left-[19%] top-[30%] h-[20%] w-[9.5%]',
  'right-[5%] top-[20%] h-[30%] w-[12%]',
  'right-[19%] top-[30%] h-[20%] w-[9.5%]',
]

/** Quatre photos au hasard du mur de la page « Nous », peintes comme des Monet. Ordinateur seulement. */
function WallPaintings() {
  const [srcs, setSrcs] = useState<string[] | null>(null)
  useEffect(() => {
    if (!window.matchMedia('(min-width: 768px)').matches) return
    let cancelled = false
    // uniquement les photos du mur de la page d'accueil « Nous »
    api
      .getPhotos()
      .then(async (photos) => {
        const paths = [...new Set(photos.map((p) => p.image_path))]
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

/** « Nos fleurs », ouvert depuis le jardin : les fleurs écloses s'ouvrent, les autres attendent leur date */
function FlowersSheet({ open, onClose, onOpen }: { open: boolean; onClose: () => void; onOpen: (id: FlowerId) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  useDialog(open, ref, onClose)
  const found = FLOWERS.filter((f) => isBloomed(f)).length
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="absolute inset-0 z-30 flex items-end justify-center bg-night/45 px-3 pb-[max(1rem,env(safe-area-inset-bottom))] backdrop-blur-sm sm:items-center"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
        >
          <motion.div
            ref={ref}
            role="dialog"
            aria-label="Nos fleurs"
            className="glass w-full max-w-md rounded-3xl p-5"
            initial={{ y: 30 }}
            animate={{ y: 0 }}
            exit={{ y: 30 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-baseline justify-between">
              <h2 className="font-display text-2xl italic text-starlight">Nos fleurs</h2>
              <button type="button" onClick={onClose} aria-label="Fermer" className="text-xl text-mist">
                ×
              </button>
            </div>
            <p className="mt-1 text-sm text-mist">
              {found} écloses sur {FLOWERS.length} · elles poussent aussi dans le jardin, cherche le halo bleu ✦
            </p>
            <ul className="mt-4 grid grid-cols-2 gap-3">
              {FLOWERS.map((f) => {
                const bloomed = isBloomed(f)
                return (
                  <li key={f.id}>
                    <button
                      type="button"
                      disabled={!bloomed}
                      onClick={() => onOpen(f.id)}
                      className={`flex h-full w-full flex-col items-center rounded-2xl p-3 text-center ring-1 ${
                        bloomed ? 'bg-electric/15 ring-electric/50 hover:bg-electric/25' : 'bg-night/40 ring-starlight/10'
                      }`}
                    >
                      <span className="text-3xl" style={{ filter: bloomed ? f.tint : 'grayscale(1) brightness(.7)' }} aria-hidden>
                        {bloomed ? f.emoji : '🌱'}
                      </span>
                      <span className="mt-1 font-display text-lg italic text-starlight">{bloomed ? f.name : 'Un bouton fermé'}</span>
                      <span className="mt-0.5 text-xs text-mist">
                        {bloomed ? f.blurb : isSecretDate(f) ? 'Il éclora un jour, promis' : `Éclora le ${fmtDay.format(new Date(f.since + 'T12:00:00'))}`}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
