import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { BottomSheet } from '../components/BottomSheet'
import { IconHeart } from '../components/icons'
import { ErrorNote, Page, Skeleton } from '../components/Page'
import { useLoad } from '../hooks/useLoad'
import { useSettings } from '../context'
import { api, type Reason, type ReasonAuthor } from '../lib/api'
import { drawFromBag, emptyBag, markSeen, uniqueByText, type BagState } from '../lib/bag'
import { diffDays, todayISO } from '../lib/dates'
import { EASE_OUT, SPRING } from '../lib/motion'

// Tirages déjà faits sur cet appareil, conservés entre les visites (un sac par bocal)
const bagKey = (author: ReasonAuthor) => (author === 'him' ? 'stella.jar.seen' : 'stella.jar.seen.her')
const TAB_KEY = 'stella.jar.tab'
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])
const readBag = (author: ReasonAuthor): BagState => {
  try {
    const v = JSON.parse(localStorage.getItem(bagKey(author)) ?? 'null')
    if (Array.isArray(v)) return { seen: strings(v), cooldown: [] } // ancien format
    if (v && typeof v === 'object') return { seen: strings(v.seen), cooldown: strings(v.cooldown) }
  } catch {
    /* illisible : on repart de zéro */
  }
  return emptyBag()
}
const writeBag = (author: ReasonAuthor, state: BagState) => {
  try {
    localStorage.setItem(bagKey(author), JSON.stringify(state))
  } catch {
    /* stockage indisponible : le sac repart de zéro à la prochaine visite */
  }
}

/** Générateur pseudo-aléatoire déterministe (mulberry32). */
function rng(seed: number) {
  return () => {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Raison du jour : ordre mélangé une fois pour toutes, puis une par jour. */
function reasonOfTheDay(reasons: Reason[], seed: number): Reason {
  const order = [...reasons]
  const rand = rng(seed)
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[order[i], order[j]] = [order[j], order[i]]
  }
  const day = diffDays(todayISO(), '2026-01-01')
  return order[((day % order.length) + order.length) % order.length]
}

const readTab = (): ReasonAuthor => {
  try {
    return localStorage.getItem(TAB_KEY) === 'her' ? 'her' : 'him'
  } catch {
    return 'him'
  }
}

export function Jar() {
  const { her_name, his_name } = useSettings()
  const { data, error, loading, reload, setData } = useLoad(api.getReasons, 'reasons')
  const [author, setAuthor] = useState<ReasonAuthor>(readTab)
  const her = her_name || 'elle'
  const him = his_name || 'lui'
  const panelId = useId()

  const choose = (a: ReasonAuthor) => {
    setAuthor(a)
    try {
      localStorage.setItem(TAB_KEY, a)
    } catch {
      /* rien à retenir */
    }
  }

  // Les anciennes raisons (avant le 2e bocal) sont les siennes à lui
  const list = useMemo(() => (data ? uniqueByText(data.filter((r) => (r.author ?? 'him') === author)) : null), [data, author])

  const actions: JarActions = {
    add: async (text) => {
      const r = await api.addReason(text, author)
      setData((d) => [...(d ?? []), r])
      void reload()
    },
    update: async (id, text) => {
      await api.updateReason(id, text)
      setData((d) => (d ?? []).map((r) => (r.id === id ? { ...r, text } : r)))
      void reload()
    },
    remove: async (id) => {
      await api.deleteReason(id)
      setData((d) => (d ?? []).filter((r) => r.id !== id))
      void reload()
    },
  }

  const tabs: { id: ReasonAuthor; label: string }[] = [
    { id: 'him', label: `Pour ${her}` },
    { id: 'her', label: `Pour ${him}` },
  ]

  return (
    <Page wide eyebrow="Raisons de s’aimer" title="Le bocal" intro="Une raison par jour. Et d’autres, quand tu en as besoin.">
      <div role="tablist" aria-label="Choisir le bocal" className="glass -mt-2 mb-8 inline-flex rounded-full p-1">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`${panelId}-${t.id}`}
            aria-selected={author === t.id}
            aria-controls={panelId}
            onClick={() => choose(t.id)}
            className={`press relative rounded-full px-5 py-2 text-sm ${author === t.id ? 'text-white' : 'text-mist hover:text-starlight'}`}
          >
            {author === t.id && (
              <motion.span
                layoutId="jar-tab"
                className="absolute inset-0 rounded-full bg-electric shadow-[0_0_18px_rgb(46_91_255/0.5)]"
                transition={SPRING}
                aria-hidden
              />
            )}
            <span className="relative">{t.label}</span>
          </button>
        ))}
      </div>

      <div role="tabpanel" id={panelId} aria-labelledby={`${panelId}-${author}`}>
        {loading && <Skeleton variant="jar" />}
        {error && <ErrorNote message={error} onRetry={reload} />}
        {list && list.length === 0 && <EmptyJar author={author} owner={author === 'him' ? him : her} actions={actions} />}
        {list && list.length > 0 && <JarContent key={author} author={author} reasons={list} actions={actions} />}
      </div>
    </Page>
  )
}

interface JarActions {
  add: (text: string) => Promise<void>
  update: (id: string, text: string) => Promise<void>
  remove: (id: string) => Promise<void>
}

function EmptyJar({ author, owner, actions }: { author: ReasonAuthor; owner: string; actions: JarActions }) {
  const [writing, setWriting] = useState(false)
  return (
    <div className="flex flex-col items-center text-center">
      <JarArt count={0} author={author} />
      <p className="mt-6 max-w-[30ch] text-mist">Ce bocal attend encore la première raison de {owner}.</p>
      {author === 'her' && (
        <button type="button" className="btn-primary mt-5" onClick={() => setWriting(true)}>
          Écrire la première raison
        </button>
      )}
      <ReasonEditor open={writing} onClose={() => setWriting(false)} onSave={actions.add} />
    </div>
  )
}

function JarContent({ reasons, author, actions }: { reasons: Reason[]; author: ReasonAuthor; actions: JarActions }) {
  const today = useMemo(() => reasonOfTheDay(reasons, author === 'him' ? 46 : 47), [reasons, author])
  const ids = useMemo(() => reasons.map((r) => r.id), [reasons])
  const [currentId, setCurrentId] = useState(today.id)
  const current = reasons.find((r) => r.id === currentId) ?? today
  const [writing, setWriting] = useState(false)
  const [managing, setManaging] = useState(false)
  // Écrire et tout voir : seulement dans le bocal de Sarah (le sien garde ses surprises)
  const canEdit = author === 'her'
  // Favoris : mis à jour tout de suite à l'écran, puis enregistrés
  const [fav, setFav] = useState<Record<string, boolean>>({})
  const [favError, setFavError] = useState<string | null>(null)
  const [showFavs, setShowFavs] = useState(false)
  const isFav = (r: Reason) => fav[r.id] ?? r.favorite
  const favorites = reasons.filter(isFav)

  const toggleFav = async (r: Reason) => {
    const next = !isFav(r)
    setFav((f) => ({ ...f, [r.id]: next }))
    setFavError(null)
    try {
      await api.setReasonFavorite(r.id, next)
    } catch (e) {
      setFav((f) => ({ ...f, [r.id]: !next }))
      setFavError(e instanceof Error ? e.message : String(e))
    }
  }

  // La raison du jour compte comme déjà lue
  useEffect(() => {
    writeBag(author, markSeen(ids, readBag(author), today.id))
  }, [ids, today.id, author])

  const reduced = useReducedMotion()
  const cardRef = useRef<HTMLDivElement>(null)
  const jarRef = useRef<HTMLSpanElement>(null)
  const busy = useRef(false)
  const timers = useRef<number[]>([])
  useEffect(() => () => timers.current.forEach(clearTimeout), [])
  const later = (ms: number, f: () => void) => timers.current.push(window.setTimeout(f, ms))

  const [shake, setShake] = useState(0)
  const [lidOpen, setLidOpen] = useState(false)
  const [glow, setGlow] = useState(0)
  const [hidden, setHidden] = useState(false)
  const [flight, setFlight] = useState<Flight | null>(null)
  const [dropDelay, setDropDelay] = useState(0)
  const [added, setAdded] = useState(0)
  // Écart entre le haut du bocal et la carte : la vraie carte part de là et vole jusqu'à sa place
  const [launch, setLaunch] = useState<{ dx: number; dy: number } | null>(null)
  const [draws, setDraws] = useState(0)
  const figRef = useRef<HTMLElement>(null)

  // Le haut du bocal (là où sortent et entrent les papiers) et le centre de la carte
  const mouth = (): Point => {
    const r = jarRef.current?.getBoundingClientRect()
    return r ? { x: r.left + r.width / 2, y: r.top + r.height * 0.22 } : { x: innerWidth / 2, y: innerHeight * 0.7 }
  }
  const cardCenter = (): Point => {
    const r = cardRef.current?.getBoundingClientRect()
    return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : { x: innerWidth / 2, y: innerHeight * 0.3 }
  }

  /** Piocher : le bocal tremble, le couvercle s'ouvre, un papier s'envole et se déplie en carte. */
  const draw = () => {
    if (reasons.length < 2 || busy.current) return
    const { id, state } = drawFromBag(ids, readBag(author))
    writeBag(author, state)
    setShake((n) => n + 1)
    navigator.vibrate?.(12)
    if (reduced) {
      setCurrentId(id)
      return
    }
    busy.current = true
    setLidOpen(true)
    setHidden(true)
    later(240, () => {
      const m = mouth()
      const r = figRef.current?.getBoundingClientRect()
      const c = r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : cardCenter()
      setFlight({ from: m, to: c, dir: 'up', author })
      setLaunch({ dx: m.x - c.x, dy: m.y - c.y })
      setDraws((n) => n + 1)
      setCurrentId(id)
      setHidden(false)
    })
    later(240 + 850, () => {
      setFlight(null)
      setLaunch(null)
    })
    later(240 + 950, () => {
      setLidOpen(false)
      busy.current = false
    })
  }

  /** Ajouter : le mot se plie, file dans le bocal, le couvercle se referme et le bocal s'illumine. */
  const add = async (text: string) => {
    if (reduced) return actions.add(text)
    setDropDelay(1.05)
    await actions.add(text)
    busy.current = true
    later(180, () => {
      setLidOpen(true)
      setFlight({ from: { x: innerWidth / 2, y: innerHeight * 0.45 }, to: mouth(), dir: 'down', author, text })
    })
    later(180 + 900, () => {
      setFlight(null)
      setGlow((n) => n + 1)
      setAdded((n) => n + 1)
    })
    later(180 + 1250, () => {
      setLidOpen(false)
      busy.current = false
    })
    later(180 + 2000, () => setDropDelay(0))
  }

  const isToday = current.id === today.id

  return (
    <div className="flex flex-col items-center lg:grid lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:items-center lg:gap-16 xl:gap-24">
      <motion.div
        ref={cardRef}
        className="min-h-48 w-full [perspective:900px] lg:flex lg:min-h-[20rem] lg:items-center"
        animate={hidden ? { opacity: 0, scale: 0.94, y: 10 } : { opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: hidden ? 0.2 : 0 }}
      >
        {/* popLayout + sortie instantanée : l'ancienne raison disparaît d'un coup, la nouvelle se déplie à sa place */}
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.figure
            ref={figRef}
            key={`${current.id}${isToday ? '-today' : ''}-${draws}`}
            style={{ transformOrigin: launch ? '50% 50%' : '50% 0%', zIndex: launch ? 30 : undefined }}
            className="relative w-full rounded-[1.25rem] border border-glow/20 bg-starlight/[0.04] px-5 py-6 lg:mx-auto lg:max-w-[36rem] lg:rounded-[1.5rem] lg:px-9 lg:py-8 shadow-[0_0_50px_rgb(46_91_255/0.15)] backdrop-blur-sm"
            initial={
              launch
                ? { x: launch.dx, y: launch.dy, scale: 0.1, rotate: -16, opacity: 0 }
                : { rotateX: -90, scaleY: 0.35, opacity: 0, y: -6 }
            }
            animate={
              launch
                ? {
                    // Le billet sort du bocal, monte en arc en grandissant, puis se pose à sa place
                    x: [launch.dx, launch.dx * 0.45, 0],
                    y: [launch.dy, launch.dy * 0.5 - Math.min(110, Math.abs(launch.dy) * 0.3 + 40), 0],
                    scale: [0.1, 0.55, 1],
                    rotate: [-16, 7, 0],
                    opacity: [0, 1, 1],
                  }
                : { rotateX: 0, scaleY: 1, opacity: 1, y: 0 }
            }
            exit={{ opacity: 0, transition: { duration: 0 } }}
            transition={
              launch
                ? { duration: 0.8, ease: [0.45, 0, 0.25, 1], times: [0, 0.55, 1] }
                : { type: 'spring', damping: 16, stiffness: 150 }
            }
          >
            <figcaption className="font-display pr-10 text-lg text-glow italic lg:text-xl">
              {isToday ? 'La raison du jour' : 'Une autre raison'}
            </figcaption>
            <FavButton active={isFav(current)} onToggle={() => void toggleFav(current)} />
            <blockquote className="font-display mt-3 text-[1.55rem] leading-snug lg:mt-4 lg:text-[clamp(1.75rem,1.9vw,2.1rem)] lg:leading-[1.25]">
              {current.text}
            </blockquote>
          </motion.figure>
        </AnimatePresence>
      </motion.div>

      <button
        type="button"
        onClick={draw}
        disabled={reasons.length < 2}
        className="group mt-8 flex flex-col items-center disabled:opacity-60 lg:mt-0"
        aria-label="Tirer une autre raison"
      >
        <motion.span
          ref={jarRef}
          key={shake}
          className="relative block origin-bottom"
          animate={shake ? { rotate: [0, -7, 6, -4, 2, 0], y: [0, -6, 0, -2, 0] } : undefined}
          transition={{ duration: 0.55, ease: 'easeInOut' }}
        >
          <JarArt count={reasons.length} author={author} lidOpen={lidOpen} glow={glow} dropDelay={dropDelay} />
          <AnimatePresence>
            {added > 0 && glow === added && (
              <motion.span
                key={added}
                aria-hidden
                className="font-display pointer-events-none absolute inset-x-0 -top-2 text-center text-lg text-glow italic"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: [0, 1, 1, 0], y: -26 }}
                transition={{ duration: 1.8, ease: EASE_OUT }}
                onAnimationComplete={() => setAdded(0)}
              >
                +1 ✦
              </motion.span>
            )}
          </AnimatePresence>
        </motion.span>
        <span className="btn-ghost mt-5">Tirer une autre raison</span>
      </button>

      <div className="mt-6 flex flex-col items-center lg:col-start-2 lg:mt-0">
        <div className="flex flex-wrap justify-center gap-x-4">
          <button
            type="button"
            className="inline-flex items-center gap-2 py-2 text-sm text-mist hover:text-starlight"
            onClick={() => setShowFavs(true)}
          >
            <IconHeart width={16} height={16} filled={favorites.length > 0} className="text-rose" />
            {canEdit ? 'Préférées' : 'Mes préférées'}
            {favorites.length > 0 ? ` (${favorites.length})` : ''}
          </button>
          {canEdit && (
            <button
              type="button"
              className="inline-flex items-center gap-2 py-2 text-sm text-mist hover:text-starlight"
              onClick={() => setWriting(true)}
            >
              <span aria-hidden className="text-glow">
                ✎
              </span>{' '}
              Écrire une raison
            </button>
          )}
          <button
            type="button"
            className="inline-flex items-center gap-2 py-2 text-sm text-mist hover:text-starlight"
            onClick={() => setManaging(true)}
          >
            <span aria-hidden className="text-glow">
              ☰
            </span>{' '}
            Tout voir
          </button>
        </div>
        {favError && (
          <p role="alert" className="mt-1 text-center text-sm text-rose">
            Impossible d’enregistrer le favori : {favError}
          </p>
        )}
      </div>

      <ReasonEditor open={writing} onClose={() => setWriting(false)} onSave={add} />
      {flight && <PaperFlight flight={flight} />}
      <ManageReasons
        open={managing}
        onClose={() => setManaging(false)}
        reasons={reasons}
        actions={actions}
        canEdit={canEdit}
        isFav={isFav}
        onToggleFav={(r) => void toggleFav(r)}
      />

      <BottomSheet open={showFavs} onClose={() => setShowFavs(false)} label="Mes raisons préférées">
        <h2 className="font-display text-3xl font-medium">Mes préférées</h2>
        {favorites.length === 0 ? (
          <p className="mt-3 text-mist">Touche le cœur d’une raison pour la garder ici et la relire quand tu veux.</p>
        ) : (
          <ul className="mt-5 space-y-3">
            {favorites.map((r) => (
              <li key={r.id} className="relative rounded-[1rem] border border-glow/15 bg-starlight/[0.04] py-4 pr-14 pl-5">
                <p className="font-display text-[1.25rem] leading-snug">{r.text}</p>
                <FavButton active onToggle={() => void toggleFav(r)} />
              </li>
            ))}
          </ul>
        )}
      </BottomSheet>
    </div>
  )
}

function FavButton({ active, onToggle }: { active: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={active}
      aria-label={active ? 'Retirer des préférées' : 'Ajouter aux préférées'}
      className={`press absolute top-2 right-2 flex h-11 w-11 items-center justify-center rounded-full ${
        active ? 'text-rose' : 'text-mist/70 hover:text-rose'
      }`}
    >
      <motion.span
        key={String(active)}
        initial={{ scale: active ? 0.4 : 1 }}
        animate={{ scale: 1 }}
        transition={{ type: 'spring', damping: 9, stiffness: 320 }}
      >
        <IconHeart width={22} height={22} filled={active} className={active ? 'drop-shadow-[0_0_8px_rgb(255_107_154/0.7)]' : ''} />
      </motion.span>
      {/* Petit éclat de cœurs quand on aime */}
      <AnimatePresence initial={false}>
        {active && (
          <motion.span key="burst" aria-hidden className="pointer-events-none absolute inset-0" exit={{ opacity: 0 }}>
            {Array.from({ length: 7 }, (_, i) => {
              const a = (i / 7) * Math.PI * 2 - Math.PI / 2
              return (
                <motion.span
                  key={i}
                  className="absolute top-1/2 left-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-rose"
                  initial={{ x: 0, y: 0, opacity: 1, scale: 1 }}
                  animate={{ x: Math.cos(a) * 22, y: Math.sin(a) * 22, opacity: 0, scale: 0.4 }}
                  transition={{ duration: 0.55, ease: EASE_OUT }}
                />
              )
            })}
          </motion.span>
        )}
      </AnimatePresence>
    </button>
  )
}

const PAPERS: Record<ReasonAuthor, string[]> = {
  him: ['#F4F6FF', '#7DA2FF', '#FFD98A', '#C9D6FF'],
  her: ['#FF9BBE', '#FFD98A', '#F4F6FF', '#C9B6FF'],
}

function JarArt({
  count,
  author,
  lidOpen = false,
  glow = 0,
  dropDelay = 0,
}: {
  count: number
  author: ReasonAuthor
  lidOpen?: boolean
  glow?: number
  dropDelay?: number
}) {
  const papers = useMemo(() => {
    const rand = rng(7)
    const n = Math.min(count, 60)
    return Array.from({ length: n }, (_, i) => {
      const row = Math.floor(i / 6)
      return {
        x: 38 + (i % 6) * 15 + (rand() - 0.5) * 8,
        y: 196 - row * 12 + (rand() - 0.5) * 6,
        r: (rand() - 0.5) * 70,
        c: PAPERS[author][Math.floor(rand() * 4)],
      }
    })
  }, [count, author])
  // Les papiers déjà là au premier affichage ne tombent pas ; seuls les nouveaux tombent dans le bocal
  const shown = useRef(papers.length)
  useEffect(() => {
    shown.current = Math.max(shown.current, papers.length)
  }, [papers.length])

  return (
    <svg viewBox="0 0 160 230" className="h-48 w-auto overflow-visible lg:h-80 transition-transform duration-300 group-active:-rotate-6" aria-hidden>
      <defs>
        <clipPath id="jar-body">
          <path d="M40 58c-14 8-22 22-22 40v100c0 10 8 18 18 18h88c10 0 18-8 18-18V98c0-18-8-32-22-40Z" />
        </clipPath>
      </defs>
      <g clipPath="url(#jar-body)">
        {papers.map((p, i) => (
          <motion.g
            key={i}
            initial={i >= shown.current ? { y: -150, opacity: 0, rotate: 0 } : false}
            animate={{ y: 0, opacity: 1 }}
            transition={{ type: 'spring', damping: 11, stiffness: 120, delay: dropDelay }}
          >
            <rect
              x={p.x - 6}
              y={p.y - 4}
              width="12"
              height="8"
              rx="1.5"
              fill={p.c}
              opacity="0.85"
              transform={`rotate(${p.r} ${p.x} ${p.y})`}
            />
          </motion.g>
        ))}
      </g>
      <path
        d="M40 58c-14 8-22 22-22 40v100c0 10 8 18 18 18h88c10 0 18-8 18-18V98c0-18-8-32-22-40"
        fill="rgb(125 162 255 / 0.08)"
        stroke="#7DA2FF"
        strokeOpacity="0.7"
        strokeWidth="2"
      />
      {/* Le bocal s'illumine quand une raison y entre */}
      {glow > 0 && (
        <motion.path
          key={glow}
          d="M40 58c-14 8-22 22-22 40v100c0 10 8 18 18 18h88c10 0 18-8 18-18V98c0-18-8-32-22-40"
          fill="rgb(125 162 255 / 0.35)"
          stroke="#F4F6FF"
          strokeWidth="3"
          initial={{ opacity: 0 }}
          animate={{ opacity: [0, 0.9, 0] }}
          transition={{ duration: 1.1, ease: 'easeOut' }}
          style={{ filter: 'drop-shadow(0 0 10px rgb(46 91 255 / 0.9))' }}
        />
      )}
      {/* Couvercle sur charnière (côté gauche) */}
      <motion.rect
        x="44"
        y="30"
        width="72"
        height="28"
        rx="6"
        fill="#18225A"
        stroke="#7DA2FF"
        strokeOpacity="0.7"
        strokeWidth="2"
        style={{ originX: 0, originY: 1 }}
        animate={{ rotate: lidOpen ? -32 : 0 }}
        transition={lidOpen ? { type: 'spring', damping: 12, stiffness: 220 } : { type: 'spring', damping: 9, stiffness: 260 }}
      />
      <path d="M36 100c0-12 4-20 12-26" stroke="#F4F6FF" strokeOpacity="0.35" strokeWidth="3" strokeLinecap="round" fill="none" />
    </svg>
  )
}

type Point = { x: number; y: number }
interface Flight {
  from: Point
  to: Point
  dir: 'up' | 'down'
  author: ReasonAuthor
  text?: string
}

/** Le petit papier qui vole entre le bocal et la carte (vers le haut quand on pioche, vers le bas quand on ajoute). */
function PaperFlight({ flight }: { flight: Flight }) {
  const { from, to, dir, author, text } = flight
  const dx = to.x - from.x
  const dy = to.y - from.y
  const arc = Math.min(120, Math.abs(dy) * 0.35 + 40)
  const up = dir === 'up'
  const color = PAPERS[author][0]
  // Quelques éclats d'étoile qui s'échappent du bocal
  const sparks = useMemo(() => Array.from({ length: 9 }, (_, i) => ({ a: -Math.PI / 2 + (i - 4) * 0.28, d: 40 + (i % 3) * 22 })), [])

  return createPortal(
    <div className="pointer-events-none fixed inset-0 z-[70]" aria-hidden>
      {!up && (
        <motion.div
        className="absolute h-0 w-0"
        style={{ left: from.x, top: from.y }}
        initial={{ x: 0, y: 0, scale: up ? 0.12 : 1, rotate: up ? -25 : 0, opacity: up ? 0 : 1 }}
        animate={{
          x: [0, dx * 0.45, dx],
          y: [0, dy * 0.5 - arc, dy],
          scale: up ? [0.12, 0.55, 1] : [1, 0.5, 0.06],
          rotate: up ? [-25, 12, 0] : [0, -18, 30],
          opacity: up ? [0, 1, 1] : [1, 1, 0.7],
        }}
        transition={{ duration: up ? 0.62 : 0.9, ease: [0.45, 0, 0.25, 1], times: [0, 0.55, 1] }}
      >
        <div
          className="absolute top-0 left-0 -translate-x-1/2 -translate-y-1/2 rounded-xl px-4 py-3 shadow-[0_0_30px_rgb(46_91_255/0.6)]"
          style={{ background: color, width: 230 }}
        >
          {text ? (
            <p className="font-display line-clamp-3 text-[1.05rem] leading-snug text-night">{text}</p>
          ) : (
            <div className="space-y-1.5 py-1">
              <div className="h-1.5 w-11/12 rounded-full bg-night/25" />
              <div className="h-1.5 w-9/12 rounded-full bg-night/25" />
              <div className="h-1.5 w-10/12 rounded-full bg-night/25" />
            </div>
          )}
        </div>
        </motion.div>
      )}
      {up &&
        sparks.map((sp, i) => (
          <motion.span
            key={i}
            className="absolute text-glow"
            style={{ left: from.x, top: from.y, fontSize: 10 + (i % 3) * 4 }}
            initial={{ x: 0, y: 0, opacity: 0, scale: 0.4 }}
            animate={{ x: Math.cos(sp.a) * sp.d, y: Math.sin(sp.a) * sp.d, opacity: [0, 1, 0], scale: 1 }}
            transition={{ duration: 0.7, delay: 0.02 * i, ease: 'easeOut' }}
          >
            ✦
          </motion.span>
        ))}
    </div>,
    document.body,
  )
}

/** Fenêtre pour écrire ou corriger une raison. */
function ReasonEditor({
  open,
  onClose,
  onSave,
  initial = '',
  title = 'Écrire une raison',
}: {
  open: boolean
  onClose: () => void
  onSave: (text: string) => Promise<void>
  initial?: string
  title?: string
}) {
  const [text, setText] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const id = useId()

  useEffect(() => {
    if (open) {
      setText(initial)
      setErr(null)
    }
  }, [open, initial])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const clean = text.trim()
    if (!clean) return
    setBusy(true)
    setErr(null)
    try {
      await onSave(clean)
      onClose()
    } catch (x) {
      setErr(x instanceof Error ? x.message : String(x))
    } finally {
      setBusy(false)
    }
  }

  return (
    <BottomSheet open={open} onClose={onClose} label={title}>
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
        <h2 className="font-display text-3xl font-medium">{title}</h2>
        <label htmlFor={id} className="text-sm text-mist">
          Parce que…
        </label>
        <textarea
          id={id}
          data-autofocus
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={4}
          maxLength={400}
          placeholder="Parce que tu…"
          className="font-display w-full resize-none rounded-2xl border border-glow/25 bg-starlight/[0.04] px-4 py-3 text-[1.25rem] leading-snug text-starlight placeholder:text-mist/60 focus:border-glow focus:outline-none"
        />
        {err && (
          <p role="alert" className="text-sm text-rose">
            Impossible d’enregistrer : {err}
          </p>
        )}
        <button type="submit" disabled={busy || !text.trim()} className="btn-primary self-start disabled:opacity-50">
          {busy ? 'Enregistrement…' : 'Mettre dans le bocal'}
        </button>
      </form>
    </BottomSheet>
  )
}

/** Liste complète d'un bocal : cœur pour les préférées ; corriger ou retirer (bocal de Sarah seulement). */
function ManageReasons({
  open,
  onClose,
  reasons,
  actions,
  canEdit,
  isFav,
  onToggleFav,
}: {
  open: boolean
  onClose: () => void
  reasons: Reason[]
  actions: JarActions
  canEdit: boolean
  isFav: (r: Reason) => boolean
  onToggleFav: (r: Reason) => void
}) {
  const [editing, setEditing] = useState<Reason | null>(null)
  const [confirm, setConfirm] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)

  const remove = async (id: string) => {
    setErr(null)
    try {
      await actions.remove(id)
      setConfirm(null)
    } catch (x) {
      setErr(x instanceof Error ? x.message : String(x))
    }
  }

  return (
    <>
      <BottomSheet open={open && !editing} onClose={onClose} label="Toutes les raisons">
        <h2 className="font-display text-3xl font-medium">Toutes les raisons</h2>
        {err && (
          <p role="alert" className="mt-2 text-sm text-rose">
            Impossible de retirer la raison : {err}
          </p>
        )}
        <ul className="mt-5 space-y-3">
          {reasons.map((r) => (
            <li key={r.id} className="relative rounded-[1rem] border border-glow/15 bg-starlight/[0.04] py-4 pr-14 pl-5">
              <p className="font-display text-[1.2rem] leading-snug">{r.text}</p>
              <FavButton active={isFav(r)} onToggle={() => onToggleFav(r)} />
              {!canEdit ? null : confirm === r.id ? (
                <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
                  <span className="text-mist">Retirer cette raison du bocal ?</span>
                  <button type="button" className="rounded-full bg-rose/90 px-4 py-1.5 text-white" onClick={() => void remove(r.id)}>
                    Oui, retirer
                  </button>
                  <button type="button" className="px-2 py-1.5 text-mist hover:text-starlight" onClick={() => setConfirm(null)}>
                    Annuler
                  </button>
                </div>
              ) : (
                <div className="mt-2 flex gap-4 text-sm">
                  <button type="button" className="py-1.5 text-glow hover:text-starlight" onClick={() => setEditing(r)}>
                    Modifier
                  </button>
                  <button type="button" className="py-1.5 text-mist hover:text-rose" onClick={() => setConfirm(r.id)}>
                    Retirer
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      </BottomSheet>
      <ReasonEditor
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        initial={editing?.text ?? ''}
        title="Modifier la raison"
        onSave={(text) => actions.update(editing!.id, text)}
      />
    </>
  )
}
