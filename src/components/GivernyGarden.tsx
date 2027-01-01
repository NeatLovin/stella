import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useSettings } from '../context'
import { useDialog } from '../hooks/useDialog'
import { useGardenAudio } from '../hooks/useGardenAudio'
import { EGGS, foundEgg, readEggs, type EggId } from '../lib/giverny/eggIds'
import { playEgg } from '../lib/giverny/houseSounds'
import { markGardenSeen } from '../lib/giverny/update'
import { useSpotifyLoop } from '../hooks/useSpotifyLoop'
import { api } from '../lib/api'
import { FLOWERS, isBloomed, isSecretDate, type FlowerId } from '../lib/flowers'
import { MOODS, nextMood, readMood, saveMood, type MoodId } from '../lib/giverny/hours'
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

// Le jardin de Giverny peint en 3D, où l'on se promène. Page #/jardin (tuile de la page « Nous »).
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
  // l'écran de la porte (le mot) → la porte s'ouvre → le monde (maison et jardin, d'un seul tenant)
  const [phase, setPhase] = useState<'door' | 'opening' | 'garden'>('door')
  const [showNote, setShowNote] = useState(false)
  const [spot, setSpot] = useState<GardenSpot>(null)
  // nos photos pour les cadres de la maison : d'abord celles de la page « Nous », puis celles des souvenirs
  const [photoUrls, setPhotoUrls] = useState<string[] | null>(null)
  useEffect(() => {
    let cancelled = false
    Promise.all([api.getPhotos().catch(() => []), api.getTimeline().catch(() => [])])
      .then(async ([photos, events]) => {
        const home = shuffle([...new Set(photos.map((p) => p.image_path))])
        const memories = shuffle([...new Set(events.map((e) => e.image_path).filter((p): p is string => !!p && !home.includes(p)))])
        const paths = [...home, ...memories].slice(0, 60)
        if (!paths.length) return
        const urls = await api.imageUrls(paths)
        if (!cancelled) setPhotoUrls(paths.map((p) => urls[p]).filter(Boolean))
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])
  // l'heure du jour : Monet peignait la même scène du matin au soir
  const [mood, setMood] = useState<MoodId>(() => readMood() ?? 'jour')
  const [moodKnown, setMoodKnown] = useState(() => readMood() !== null)
  const [moodLabel, setMoodLabel] = useState('')
  const changeMood = () => {
    const id = nextMood(mood)
    setMood(id)
    saveMood(id)
    setMoodKnown(true)
    setMoodLabel(MOODS.find((m) => m.id === id)?.label ?? '')
    garden.current?.setMood(id)
  }
  useEffect(() => {
    if (!moodLabel) return
    const t = window.setTimeout(() => setMoodLabel(''), 2600)
    return () => clearTimeout(t)
  }, [moodLabel])
  const [wantIn, setWantIn] = useState(false)
  const [visits] = useState(readVisits) // visites précédentes, à l'ouverture
  // « Nos fleurs » dans le jardin (la collection n'a plus de bouton sur l'accueil à partir du 24 décembre)
  const [showFlowers, setShowFlowers] = useState(false)
  // musique : le fichier audio privé s'il est là (fiable, en boucle, volume réglable), sinon le lecteur Spotify
  const file = useGardenAudio()
  const spotify = useSpotifyLoop(GARDEN_TRACK, file.available === false)
  const music = file.available ? file : spotify
  // Surprises cachées dans la maison : l'objet réagit, un petit mot s'affiche
  const [eggs, setEggs] = useState(readEggs)
  const [eggSaid, setEggSaid] = useState<{ id: EggId; n: number } | null>(null)
  const egg = spot && spot !== 'note' ? spot : null
  const touchEgg = () => {
    if (!egg) return
    garden.current?.playEgg(egg)
    setEggs(foundEgg(egg))
    setEggSaid((s) => ({ id: egg, n: (s?.n ?? 0) + 1 }))
    if (music.muted) return
    file.duck(egg === 'vinyle' ? 8000 : egg === 'bolide' ? 2800 : 1300)
    playEgg(egg)
  }
  useEffect(() => {
    if (!eggSaid) return
    const t = window.setTimeout(() => setEggSaid(null), 5200)
    return () => clearTimeout(t)
  }, [eggSaid])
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
  // Sortir de la maison : la porte s'ouvre, le jardin reprend vie, la musique commence
  const enter = () => {
    if (phase !== 'door') return
    if (!ready) {
      setWantIn(true) // le jardin finit de se préparer : on sortira dès qu'il est prêt
      music.start()
      return
    }
    garden.current?.goToEntrance()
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
      garden.current?.goToEntrance()
      garden.current?.setPaused(false)
      setPhase('opening')
    }
  }, [wantIn, ready, phase])
  useEffect(() => {
    if (phase !== 'opening') return
    const t = window.setTimeout(() => {
      setPhase('garden')
      addVisit()
      markGardenSeen() // éteint la pastille « Nouveau » de la tuile
      if (visits < 2) setHint(true) // le mode d'emploi : une fois dehors, et seulement les 2 premières visites
    }, 1900)
    return () => clearTimeout(t)
  }, [phase, visits])
  useEffect(() => {
    if (!hint) return
    const t = window.setTimeout(() => setHint(false), 9000)
    return () => clearTimeout(t)
  }, [hint])

  const openNote = (on: boolean) => {
    setShowNote(on)
    garden.current?.setPaused(on)
  }
  // nos photos arrivent après le jardin : on les donne à la maison dès que les deux sont prêts
  useEffect(() => {
    if (ready && photoUrls?.length) garden.current?.setPaintings(photoUrls)
  }, [ready, photoUrls])
  const keysRef = useRef({ touchEgg, changeMood, openIt, enter, toggle: music.toggle, phase, toggleFlowers, showFlowers, spot, openNote, showNote })
  keysRef.current = { touchEgg, changeMood, openIt, enter, toggle: music.toggle, phase, toggleFlowers, showFlowers, spot, openNote, showNote }
  useEffect(() => {
    // ordinateur : E ou Entrée pour sortir de la maison, puis pour ouvrir la fleur devant soi ; M pour la musique
    const onKey = (e: KeyboardEvent) => {
      const k = keysRef.current
      if (e.code === 'KeyM') return k.toggle()
      if (e.code === 'KeyF' && k.phase === 'garden') return k.toggleFlowers(!k.showFlowers) // F : Nos fleurs
      if (e.code === 'KeyT' && !e.repeat && k.phase === 'garden' && !k.showFlowers && !k.showNote) return k.changeMood() // T : l'heure du jour
      if (e.code !== 'KeyE' && e.code !== 'Enter') return
      if (k.showFlowers) return
      if (k.phase === 'door') k.enter()
      else if (k.phase === 'garden' && !k.showNote) {
        if (k.spot === 'note') k.openNote(true)
        else if (k.spot) k.touchEgg()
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
          mood: readMood() ?? 'jour',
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
          />
        )}
      </AnimatePresence>

      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center justify-between px-4 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <span className="font-display rounded-full bg-night/35 px-3 py-1 text-lg italic text-starlight backdrop-blur">Giverny</span>
        <span className="flex items-center gap-2">
        {phase === 'garden' && (
          <button
            type="button"
            onClick={changeMood}
            aria-label={`Changer l’heure du jour (${MOODS.find((m) => m.id === mood)?.label})`}
            title={desktop ? 'T pour changer l’heure du jour' : undefined}
            className={`pointer-events-auto relative flex h-11 items-center justify-center gap-1.5 rounded-full bg-night/40 text-starlight backdrop-blur ${desktop ? 'px-3.5' : 'w-11'}`}
          >
            <IconHour mood={mood} />
            {desktop && (
              <>
                <span className="text-sm">L’heure</span>
                <kbd className="ml-1 rounded bg-starlight/15 px-1.5 py-0.5 font-sans text-[0.7rem] text-starlight/85">T</kbd>
              </>
            )}
            {!moodKnown && <span aria-hidden className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 animate-pulse rounded-full bg-gold" />}
          </button>
        )}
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
        {moodLabel && phase === 'garden' && (
          <motion.p
            key={moodLabel}
            role="status"
            className="font-display pointer-events-none absolute inset-x-6 top-[22%] text-center text-[2rem] italic text-starlight [text-shadow:0_2px_18px_rgb(5_8_24/0.85)] md:text-[2.8rem]"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.7 }}
          >
            {moodLabel}
          </motion.p>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {hint && phase === 'garden' && (
          <motion.p
            className="pointer-events-none absolute inset-x-6 top-1/2 mx-auto max-w-sm -translate-y-1/2 rounded-2xl bg-night/45 px-4 py-3 text-center text-sm leading-relaxed text-starlight backdrop-blur"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
          >
            {desktop
              ? 'Tu es chez Monet ✦ Sors par la porte pour aller au jardin, ou visite la maison (nos photos sont accrochées dans le salon-atelier, tout au bout à gauche). Souris pour regarder · Z Q S D pour marcher · molette pour zoomer · T l’heure du jour · M musique · F Nos fleurs · des fleurs bleues se cachent dehors'
              : 'Tu es chez Monet ✦ Sors par la porte pour aller au jardin, ou visite la maison (nos photos sont accrochées dans le salon-atelier, tout au bout à gauche). Joystick pour marcher · glisse pour regarder · pince pour zoomer · des fleurs bleues se cachent dehors'}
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
        {phase === 'garden' && spot === 'note' && !nearFlower && !showNote && (
          <motion.div
            key="note"
            className="pointer-events-none absolute inset-x-0 bottom-[calc(max(1.25rem,env(safe-area-inset-bottom))+9rem)] z-20 flex justify-center px-6"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
          >
            <button
              type="button"
              onClick={() => openNote(true)}
              className="pointer-events-auto rounded-full bg-night/55 px-5 py-3 text-starlight shadow-[0_0_30px_rgba(46,91,255,.45)] ring-1 ring-electric/50 backdrop-blur"
            >
              <span className="font-display text-lg italic">✉ Relire mon mot</span>
              <span className="ml-2 text-xs text-mist">{desktop ? '· E' : '· toucher'}</span>
            </button>
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {phase === 'garden' && egg && !eggSaid && !nearFlower && !showNote && !showFlowers && (
          <motion.div
            key="egg"
            className="pointer-events-none absolute inset-x-0 bottom-[calc(max(1.25rem,env(safe-area-inset-bottom))+9rem)] lg:bottom-12 z-20 flex justify-center px-6"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
          >
            <button
              type="button"
              onClick={touchEgg}
              className="pointer-events-auto rounded-full bg-night/55 px-5 py-3 text-starlight shadow-[0_0_30px_rgba(46,91,255,.45)] ring-1 ring-electric/50 backdrop-blur"
            >
              <span className="font-display text-lg italic">✦ Regarder de plus près</span>
              <span className="ml-2 text-xs text-mist">{desktop ? '· E' : '· toucher'}</span>
            </button>
          </motion.div>
        )}
        {phase === 'garden' && eggSaid && (
          <motion.div
            key={`said-${eggSaid.n}`}
            role="status"
            className="pointer-events-none absolute inset-x-0 bottom-[calc(max(1.25rem,env(safe-area-inset-bottom))+9rem)] lg:bottom-12 z-20 flex justify-center px-6"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
          >
            <div className="max-w-md rounded-3xl bg-night/70 px-5 py-3 text-center text-starlight ring-1 ring-electric/50 backdrop-blur">
              <p className="font-display text-lg italic">{EGGS.find((e) => e.id === eggSaid.id)?.text}</p>
              <p className="mt-1 text-xs text-mist">{eggs.length === EGGS.length ? '✦ Tu as trouvé toutes les surprises de la maison' : `✦ ${eggs.length} surprise${eggs.length > 1 ? 's' : ''} sur ${EGGS.length}`}</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <NoteSheet open={showNote} onClose={() => openNote(false)} />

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

/** Soleil, soleil couchant, lune ou brume, selon l'heure choisie */
function IconHour({ mood }: { mood: MoodId }) {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {mood === 'jour' && (
        <>
          <circle cx="12" cy="12" r="4" />
          <path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4" />
        </>
      )}
      {mood === 'soir' && (
        <>
          <path d="M7.5 15a4.5 4.5 0 0 1 9 0" />
          <path d="M3 15h2M19 15h2M12 6v2M5.6 8.6 7 10M18.4 8.6 17 10M4 19h16" />
        </>
      )}
      {mood === 'nuit' && (
        <>
          <path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z" />
          <path d="M17 4v3M15.5 5.5h3" />
        </>
      )}
      {mood === 'matin' && (
        <>
          <path d="M8 11a4 4 0 0 1 8 0" />
          <path d="M3 11h2M19 11h2M12 3.5v1.5M4 15h16M7 19h10" />
        </>
      )}
    </svg>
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
}: {
  opening: boolean
  ready: boolean
  waiting: boolean
  desktop: boolean
  returning: boolean
  onEnter: () => void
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
          Entrer directement chez Monet ✦{desktop ? ' (E)' : ''}
        </button>
      ) : (
      <p
        className={`mt-5 rounded-full bg-night/55 px-5 py-2.5 text-center text-sm text-starlight backdrop-blur ${ready && !waiting ? 'animate-pulse' : ''}`}
        style={{ opacity: opening ? 0 : 1, transition: 'opacity .4s' }}
      >
        {!ready || waiting
          ? 'Le jardin se prépare… prends le temps de lire'
          : desktop
            ? 'Appuie sur E pour entrer chez Monet ✦'
            : 'Touche l’écran pour entrer chez Monet ✦'}
      </p>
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

/** Le mot de la porte, relu depuis l'entrée de la maison */
function NoteSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  useDialog(open, ref, onClose)
  const { her_name, his_name, giverny_message } = useSettings()
  const paragraphs = (giverny_message || 'Bienvenue chez Monet.').split(/\n\s*\n/).filter(Boolean)
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="absolute inset-0 z-30 flex items-center justify-center bg-night/45 px-4 backdrop-blur-sm"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
        >
          <motion.div
            ref={ref}
            role="dialog"
            aria-label="Mon mot"
            className="note-paper relative max-h-[78svh] w-full max-w-[540px] -rotate-1 overflow-y-auto rounded-[3px] px-7 pb-7 pt-8 text-[#2a2620] shadow-[0_20px_50px_rgba(0,0,0,.45)] md:px-9"
            initial={{ y: 20 }}
            animate={{ y: 0 }}
            exit={{ y: 20 }}
            onClick={(e) => e.stopPropagation()}
          >
            <button type="button" onClick={onClose} aria-label="Fermer" className="absolute right-4 top-3 text-xl text-[#5a5248]">
              ×
            </button>
            <p className="font-display text-2xl italic text-[#1f3fd8] md:text-[2.1rem]">Pour {her_name || 'toi'} ✦</p>
            {paragraphs.map((p, i) => (
              <p key={i} className="mt-3 font-display text-[1.07rem] leading-relaxed md:mt-4 md:text-[1.3rem] md:leading-[1.65]">
                {p}
              </p>
            ))}
            {his_name && <p className="mt-4 text-right font-display text-lg italic md:text-2xl">{his_name}</p>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
