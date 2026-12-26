import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { useSettings } from '../context'
import { useDialog } from '../hooks/useDialog'
import {
  adventDate,
  adventDayOf,
  adventYear,
  isDecember,
  DAYS,
  isUnlocked,
  readOpened,
  setSnow,
  snowEnabled,
  TREE_TOP,
  treeLayout,
  treeLines,
  writeOpened,
  type AdventDay,
  type AdventKind,
  type AdventState,
} from '../lib/advent'
import { api, type ReasonAuthor } from '../lib/api'
import { formatLong, todayISO, type ISODate } from '../lib/dates'
import { letterboxdUrl, posterUrl, type Film } from '../lib/films'
import { readMe, writeMe, otherOf } from '../lib/me'
import { isWishRevealed, parseWishes, recapSeen } from '../lib/newyear'
import { EASE_OUT, SPRING, SPRING_POP } from '../lib/motion'
import { DenyRun } from './DenyRun'
import { GlaieulFlower } from './GlaieulFlower'
import { LilyEgg } from './LilyEgg'
import { JudeShoot } from './JudeShoot'

// ---------- Carte de l'accueil ----------

/** Carte lumineuse sur l'accueil, tout le mois de décembre. */
export function AdventCard() {
  const today = todayISO()
  const day = adventDayOf(today)
  const [open, setOpen] = useState(false)
  const [opened, setOpened] = useState(readOpened)
  const [snow, setSnowState] = useState(snowEnabled)

  useEffect(() => {
    const sync = () => {
      setOpened(readOpened())
      setSnowState(snowEnabled())
    }
    window.addEventListener('stella:advent', sync)
    window.addEventListener('stella:snow', sync)
    return () => {
      window.removeEventListener('stella:advent', sync)
      window.removeEventListener('stella:snow', sync)
    }
  }, [])

  const year = adventYear(today)
  const count = opened.filter((d) => d.startsWith(`${year}-12-`)).length
  const todayDone = day !== null && opened.includes(adventDate(year, day))
  const subtitle =
    day === null
      ? 'Nos souvenirs de décembre'
      : todayDone
        ? `${count} étoile${count > 1 ? 's' : ''} allumée${count > 1 ? 's' : ''} sur ${DAYS}`
        : `L’étoile n° ${day} t’attend`

  return (
    <>
      <div className="mt-8 flex items-stretch gap-2 self-start">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="press glass group relative flex items-center gap-4 overflow-hidden rounded-[1.4rem] py-3 pr-5 pl-3 text-left"
        >
          <span className="relative flex h-12 w-12 flex-none items-center justify-center rounded-2xl bg-electric/25 text-2xl">
            <span aria-hidden>🎄</span>
            {day !== null && !todayDone && (
              <motion.span
                aria-hidden
                className="absolute -top-1 -right-1 h-3 w-3 rounded-full bg-gold shadow-[0_0_10px_#ffd98a]"
                animate={{ scale: [1, 1.35, 1] }}
                transition={{ duration: 1.6, repeat: Infinity }}
              />
            )}
          </span>
          <span>
            <span className="font-display block text-xl leading-tight">Calendrier de l’Avent</span>
            <span className={`block text-sm ${day !== null && !todayDone ? 'text-gold' : 'text-mist'}`}>{subtitle}</span>
          </span>
        </button>
        <button
          type="button"
          onClick={() => setSnow(!snow)}
          aria-pressed={snow}
          aria-label={snow ? 'Arrêter la neige' : 'Faire tomber la neige'}
          title={snow ? 'Arrêter la neige' : 'Faire tomber la neige'}
          className={`press glass flex w-12 flex-none items-center justify-center rounded-[1.4rem] text-lg ${snow ? 'text-starlight' : 'text-mist/50'}`}
        >
          ❄
        </button>
      </div>
      <AdventCalendar open={open} onClose={() => setOpen(false)} />
    </>
  )
}

/** Pastille sur l'onglet « Nous » tant que l'étoile du jour n'est pas ouverte */
export function useAdventBadge(): boolean {
  const { advent_live } = useSettings()
  const [, tick] = useState(0)
  useEffect(() => {
    const sync = () => tick((n) => n + 1)
    window.addEventListener('stella:advent', sync)
    return () => window.removeEventListener('stella:advent', sync)
  }, [])
  const today = todayISO()
  if (advent_live && today.slice(5) === '12-25') return !readOpened().includes(today) // la carte de Noël
  if (advent_live && today.slice(5) === '12-31') return !recapSeen(Number(today.slice(0, 4))) // le récap de l'année
  const day = adventDayOf(today)
  if (!advent_live || day === null) return false
  return !readOpened().includes(adventDate(adventYear(today), day))
}

// ---------- Le calendrier ----------

interface Data {
  days: AdventDay[]
  state: AdventState[]
}

/** `year` : un décembre passé à relire (archive) ; par défaut celui en cours */
export function AdventCalendar({ open, onClose, year: archived }: { open: boolean; onClose: () => void; year?: number }) {
  const root = useRef<HTMLDivElement>(null)
  const today = todayISO()
  const year = archived ?? adventYear(today)
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<AdventDay | null>(null)
  const [hint, setHint] = useState<string | null>(null)
  const [burst, setBurst] = useState<number | null>(null)
  const [reveal, setReveal] = useState<{ day: AdventDay; x: number; y: number } | null>(null)
  const [snow, setSnowState] = useState(snowEnabled)
  const [game, setGame] = useState<'deny' | 'jude' | null>(null)
  const [coupons, setCoupons] = useState(false)
  useDialog(open && !selected && !game && !coupons, root, onClose)

  useEffect(() => {
    if (!open) return
    let alive = true
    setError(null)
    Promise.all([api.getAdventDays(year), api.getAdventState(year)])
      .then(([days, state]) => {
        if (!alive) return
        setData({ days, state })
        // Le badge suit ce qui est ouvert sur n'importe quel appareil
        writeOpened([...readOpened(), ...state.filter((s) => s.opened_at).map((s) => s.date)])
      })
      .catch((e) => alive && setError(e instanceof Error ? e.message : 'Impossible de charger le calendrier'))
    return () => {
      alive = false
    }
  }, [open, year])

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

  const stars = useMemo(treeLayout, [])
  const lines = useMemo(() => treeLines(stars), [stars])
  const decor = useMemo(treeDecor, [])
  const stateOf = (date: string) => data?.state.find((s) => s.date === date)
  const openedCount = stars.filter((s) => stateOf(adventDate(year, s.day))?.opened_at).length
  const allLit = openedCount === DAYS || today >= adventDate(year, 24)
  // Les bons des étoiles déjà ouvertes (jamais ceux d'une étoile pas encore touchée)
  const myCoupons = (data?.days ?? []).filter((d) => d.kind === 'bon' && stateOf(d.date)?.opened_at).sort((a, b) => a.date.localeCompare(b.date))
  const unusedCoupons = myCoupons.filter((d) => !stateOf(d.date)?.used_at).length
  const todayDay = today.slice(0, 7) === `${year}-12` && Number(today.slice(8, 10)) <= DAYS ? Number(today.slice(8, 10)) : null
  const todayContent = todayDay ? data?.days.find((d) => d.date === adventDate(year, todayDay)) : undefined
  const todayOpened = todayDay ? Boolean(stateOf(adventDate(year, todayDay))?.opened_at) : false
  const todayStarEl = () => document.querySelector(`[data-advent-day="${todayDay}"]`) ?? undefined
  // Bonus : la carte de Noël du 25 décembre (une case en plus, hors des 24 étoiles), à relire ensuite
  const xmasDate = `${year}-12-25`
  const xmas = today >= xmasDate ? data?.days.find((d) => d.date === xmasDate) : undefined
  const xmasOpened = Boolean(stateOf(xmasDate)?.opened_at)
  const openXmas = () => {
    if (!xmas) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (!xmasOpened && !reduced) {
      setReveal({ day: xmas, x: window.innerWidth / 2, y: window.innerHeight * 0.75 })
      navigator.vibrate?.([18, 40, 18])
    } else setSelected(xmas)
    if (!xmasOpened) {
      writeOpened([...readOpened(), xmasDate])
      void patchState(xmasDate, { opened_at: new Date().toISOString() }).catch(() => undefined)
    }
  }

  const patchState = async (date: string, patch: Partial<Omit<AdventState, 'date'>>) => {
    setData((d) => {
      if (!d) return d
      const cur = d.state.find((s) => s.date === date) ?? { date, opened_at: null, used_at: null, answer: null }
      return { ...d, state: [...d.state.filter((s) => s.date !== date), { ...cur, ...patch }] }
    })
    await api.setAdventState(date, patch)
  }

  const tapStar = (day: number, el?: Element) => {
    const date = adventDate(year, day)
    if (!isUnlocked(date, today)) {
      setHint(`Patience… cette étoile s’allume le ${formatLong(date)} ✦`)
      return
    }
    const content = data?.days.find((d) => d.date === date)
    if (!content) {
      setHint('Cette étoile est encore vide… reviens un peu plus tard ✦')
      return
    }
    setHint(null)
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const first = !stateOf(date)?.opened_at
    if (first && !reduced) {
      // Première ouverture : l'étoile s'envole au centre et éclate
      const r = el?.getBoundingClientRect()
      setReveal({ day: content, x: r ? r.left + r.width / 2 : window.innerWidth / 2, y: r ? r.top + r.height / 2 : window.innerHeight / 2 })
      navigator.vibrate?.(18)
    } else {
      setBurst(day)
      window.setTimeout(
        () => {
          setBurst(null)
          setSelected(content)
        },
        reduced ? 0 : 650,
      )
    }
    if (first) {
      writeOpened([...readOpened(), date])
      void patchState(date, { opened_at: new Date().toISOString() }).catch(() => undefined)
    }
  }

  useEffect(() => {
    if (!hint) return
    const t = window.setTimeout(() => setHint(null), 3200)
    return () => window.clearTimeout(t)
  }, [hint])

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          ref={root}
          role="dialog"
          aria-modal
          aria-label="Calendrier de l’Avent"
          tabIndex={-1}
          className="fixed inset-0 z-[62] overflow-hidden bg-night/95 outline-none backdrop-blur-sm"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          <div className="mx-auto flex h-full max-w-[40rem] flex-col px-5 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[0.68rem] tracking-[0.42em] text-gold/90 uppercase">✦ Décembre {year}</p>
                <h2 className="font-display text-[1.9rem] leading-tight">
                  Calendrier <span className="title-accent italic">de l’Avent</span>
                </h2>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setSnow(!snow)
                    setSnowState(!snow)
                  }}
                  aria-pressed={snow}
                  aria-label={snow ? 'Arrêter la neige' : 'Faire tomber la neige'}
                  className={`press flex h-11 w-11 items-center justify-center rounded-full text-lg hover:bg-white/5 ${snow ? 'text-starlight' : 'text-mist/50'}`}
                >
                  ❄
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Fermer"
                  className="press flex h-11 w-11 items-center justify-center rounded-full text-2xl leading-none text-mist hover:bg-white/5 hover:text-starlight"
                >
                  ×
                </button>
              </div>
            </div>
            <div className="mt-2 flex items-center gap-3">
              <span className="flex-none rounded-full border border-gold/35 bg-gold/[0.07] px-2.5 py-1 text-xs text-gold">{countdown(today, year)}</span>
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/[0.07]" aria-hidden>
                <motion.div
                  className="h-full rounded-full bg-gradient-to-r from-glow via-[#a9c2ff] to-gold shadow-[0_0_12px_rgb(255_217_138/0.6)]"
                  initial={{ width: 0 }}
                  animate={{ width: `${(openedCount / DAYS) * 100}%` }}
                  transition={{ duration: 1.1, ease: EASE_OUT, delay: 0.2 }}
                />
              </div>
              <span className="flex-none text-xs text-mist tabular-nums">
                {openedCount}/{DAYS}
              </span>
            </div>
            <div className="mt-2 flex items-center justify-between gap-3">
              <p className="text-sm text-mist">
                {openedCount} étoile{openedCount > 1 ? 's' : ''} allumée{openedCount > 1 ? 's' : ''}. {today > `${year}-12-24` ? 'Touche une étoile pour la relire.' : 'Touche l’étoile du jour.'}
              </p>
              {myCoupons.length > 0 && (
                <button
                  type="button"
                  onClick={() => setCoupons(true)}
                  aria-label={`Mes bons : ${unusedCoupons} à utiliser sur ${myCoupons.length}`}
                  className="press flex flex-none items-center gap-1.5 rounded-full border border-gold/40 bg-gold/[0.08] px-3 py-1.5 text-sm hover:bg-gold/[0.14]"
                >
                  <span aria-hidden>🎟️</span>
                  <span>Mes bons</span>
                  {unusedCoupons > 0 && (
                    <span className="flex h-[1.15rem] min-w-[1.15rem] items-center justify-center rounded-full bg-gold px-1 text-[0.68rem] font-semibold text-night">
                      {unusedCoupons}
                    </span>
                  )}
                </button>
              )}
            </div>

            {/* Le sapin-constellation */}
            <div className="relative flex min-h-0 flex-1 items-center justify-center py-2">
              {/* Halo d'aurore derrière le sapin */}
              <div
                aria-hidden
                className="pointer-events-none absolute inset-x-[-20%] top-[8%] bottom-[5%] [mask-image:radial-gradient(ellipse_at_center,black_40%,transparent_72%)] bg-[radial-gradient(ellipse_at_50%_35%,rgb(46_91_255/0.22),transparent_60%),radial-gradient(ellipse_at_30%_75%,rgb(167_120_255/0.12),transparent_55%),radial-gradient(ellipse_at_72%_70%,rgb(255_217_138/0.08),transparent_50%)]"
              />
              {error ? (
                <p className="text-center text-rose">{error}</p>
              ) : (
                <svg
                  viewBox="0 0 300 440"
                  className="h-full max-h-[42rem] w-full overflow-visible"
                  role="group"
                  aria-label="Les 24 étoiles"
                >
                  <defs>
                    <radialGradient id="adv-glow">
                      <stop offset="0%" stopColor="#ffd98a" stopOpacity="0.9" />
                      <stop offset="100%" stopColor="#ffd98a" stopOpacity="0" />
                    </radialGradient>
                    <radialGradient id="adv-glow-blue">
                      <stop offset="0%" stopColor="#7da2ff" stopOpacity="0.8" />
                      <stop offset="100%" stopColor="#7da2ff" stopOpacity="0" />
                    </radialGradient>
                  </defs>
                  {/* Ciel étoilé qui scintille */}
                  <g aria-hidden>
                    {decor.sky.map((d, i) => (
                      <circle
                        key={i}
                        cx={d.x}
                        cy={d.y}
                        r={d.r}
                        fill="#f4f6ff"
                        className="advent-twinkle"
                        style={{ animationDelay: `${d.delay}s`, animationDuration: `${d.dur}s`, opacity: d.o }}
                      />
                    ))}
                  </g>
                  {/* Guirlandes lumineuses */}
                  <g aria-hidden>
                    {decor.garlands.map((g, i) => (
                      <g key={i}>
                        <motion.path
                          d={g.d}
                          fill="none"
                          stroke="#ffd98a"
                          strokeOpacity={0.22}
                          strokeWidth={0.7}
                          initial={{ pathLength: 0 }}
                          animate={{ pathLength: 1 }}
                          transition={{ duration: 1.1, delay: 0.5 + i * 0.15, ease: EASE_OUT }}
                        />
                        {g.lights.map((l, j) => (
                          <circle
                            key={j}
                            cx={l.x}
                            cy={l.y}
                            r={1.7}
                            fill={l.c}
                            className="advent-twinkle"
                            style={{ animationDelay: `${l.delay}s`, filter: `drop-shadow(0 0 2px ${l.c})` }}
                          />
                        ))}
                      </g>
                    ))}
                  </g>
                  {/* Cadeaux au pied du sapin */}
                  <g aria-hidden>
                    {decor.gifts.map((g, i) => (
                      <motion.g
                        key={i}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ ...SPRING_POP, delay: 0.9 + i * 0.12 }}
                      >
                        <rect x={g.x} y={g.y} width={g.w} height={g.h} rx={2} fill={g.c} fillOpacity={0.22} stroke={g.c} strokeOpacity={0.8} strokeWidth={0.8} />
                        <rect x={g.x + g.w / 2 - 1.2} y={g.y} width={2.4} height={g.h} fill={g.r} fillOpacity={0.85} />
                        <rect x={g.x} y={g.y + g.h * 0.38} width={g.w} height={2.2} fill={g.r} fillOpacity={0.85} />
                        <path
                          d={`M${g.x + g.w / 2} ${g.y} c-5 -7 -11 -2 -6 1 M${g.x + g.w / 2} ${g.y} c5 -7 11 -2 6 1`}
                          fill="none"
                          stroke={g.r}
                          strokeWidth={1.3}
                          strokeLinecap="round"
                        />
                      </motion.g>
                    ))}
                  </g>
                  {lines.map(([x1, y1, x2, y2], i) => (
                    <motion.line
                      key={i}
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      stroke="#7da2ff"
                      strokeOpacity={0.28}
                      strokeWidth={0.8}
                      initial={{ pathLength: 0 }}
                      animate={{ pathLength: 1 }}
                      transition={{ duration: 0.9, delay: 0.1 + i * 0.04, ease: EASE_OUT }}
                    />
                  ))}

                  {/* Grande étoile au sommet */}
                  <g transform={`translate(${TREE_TOP.x} ${TREE_TOP.y})`} aria-hidden>
                    {allLit && (
                      <motion.circle
                        r={36}
                        fill="url(#adv-glow)"
                        animate={{ scale: [1, 1.15, 1], opacity: [0.8, 1, 0.8] }}
                        transition={{ duration: 3, repeat: Infinity }}
                      />
                    )}
                    <path
                      d="M0 -22 L5 -7 L21 -7 L8 2 L13 18 L0 8 L-13 18 L-8 2 L-21 -7 L-5 -7 Z"
                      fill={allLit ? '#ffd98a' : 'none'}
                      stroke={allLit ? '#fff3d1' : '#7da2ff'}
                      strokeOpacity={allLit ? 1 : 0.45}
                      strokeWidth={1.2}
                      strokeLinejoin="round"
                    />
                  </g>

                  {stars.map((s) => {
                    const date = adventDate(year, s.day)
                    const unlocked = isUnlocked(date, today)
                    const isToday = date === today
                    const done = Boolean(stateOf(date)?.opened_at)
                    const r = isToday ? 9 : done ? 6.5 : unlocked ? 6 : 4
                    return (
                      <g
                        key={s.day}
                        role="button"
                        tabIndex={0}
                        aria-label={`${s.day} décembre${done ? ', déjà ouverte' : unlocked ? ', à ouvrir' : ', pas encore'}`}
                        onClick={(e) => !reveal && tapStar(s.day, e.currentTarget)}
                        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), !reveal && tapStar(s.day, e.currentTarget))}
                        data-advent-day={s.day}
                        className="cursor-pointer outline-none [&:focus-visible>circle:first-child]:stroke-starlight"
                        transform={`translate(${s.x} ${s.y})`}
                      >
                        {/* Zone de toucher confortable */}
                        <circle r={19} fill="transparent" stroke="transparent" strokeWidth={1.5} />
                        {(done || isToday || unlocked) && (
                          <motion.circle
                            r={isToday ? 26 : 16}
                            fill={done ? 'url(#adv-glow)' : 'url(#adv-glow-blue)'}
                            animate={
                              isToday && !done ? { scale: [0.8, 1.25, 0.8], opacity: [0.6, 1, 0.6] } : { opacity: done ? 0.55 : 0.4 }
                            }
                            transition={isToday && !done ? { duration: 1.8, repeat: Infinity } : { duration: 0.4 }}
                          />
                        )}
                        <motion.circle
                          r={r}
                          opacity={reveal && adventDate(year, s.day) === reveal.day.date ? 0 : 1}
                          fill={done ? '#ffe7b0' : unlocked ? '#f4f6ff' : 'rgba(125,162,255,0.25)'}
                          stroke={done ? '#fff3d1' : unlocked ? '#a9c2ff' : 'rgba(125,162,255,0.4)'}
                          strokeWidth={0.8}
                          initial={{ scale: 0 }}
                          animate={burst === s.day ? { scale: [1, 2.2, 0] } : { scale: 1 }}
                          transition={burst === s.day ? { duration: 0.6 } : { ...SPRING_POP, delay: 0.3 + s.day * 0.02 }}
                        />
                        <text
                          y={isToday ? 24 : 19}
                          textAnchor="middle"
                          fontSize={isToday ? 11 : 9}
                          fontFamily="Jost, system-ui, sans-serif"
                          fill={done ? '#ffd98a' : unlocked ? '#f4f6ff' : 'rgba(169,179,224,0.55)'}
                          fontWeight={isToday ? 600 : 400}
                        >
                          {s.day}
                        </text>
                        {burst === s.day && <Burst />}
                      </g>
                    )
                  })}
                </svg>
              )}

              <AnimatePresence>
                {hint && (
                  <motion.p
                    role="status"
                    className="glass absolute bottom-2 left-1/2 w-max max-w-[90%] -translate-x-1/2 rounded-full px-4 py-2 text-center text-sm"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 10 }}
                  >
                    {hint}
                  </motion.p>
                )}
              </AnimatePresence>
            </div>

            {/* Le 25 décembre : une case bonus, la carte de Noël */}
            {xmas && (
              <motion.div className="flex flex-none justify-center pt-1" initial={{ opacity: 0, y: 10, scale: 0.9 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ delay: 0.9, type: 'spring' }}>
                <button
                  type="button"
                  onClick={openXmas}
                  className={`press flex items-center gap-2 rounded-full px-6 py-3 font-display text-lg italic text-night shadow-[0_0_40px_rgba(255,217,138,.75)] ${xmasOpened ? 'bg-gold/85' : 'animate-pulse bg-gold'}`}
                >
                  <span aria-hidden>🎄</span> {xmasOpened ? 'Relire ma carte de Noël' : 'Joyeux Noël ! Une dernière surprise'} <span aria-hidden>✦</span>
                </button>
              </motion.div>
            )}

            {/* Raccourci vers la case du jour */}
            {todayDay && data && (
              <motion.div className="flex flex-none justify-center pt-1" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1.1 }}>
                {todayOpened ? (
                  <button
                    type="button"
                    className="press glass flex max-w-full items-center gap-2 rounded-full px-4 py-2.5 text-sm"
                    onClick={() => todayContent && setSelected(todayContent)}
                  >
                    <span aria-hidden>{KIND_ICON[todayContent?.kind ?? 'mot'] ?? '✦'}</span>
                    <span className="truncate">
                      Case du {todayDay} · <span className="text-starlight">{todayContent?.title}</span>
                    </span>
                  </button>
                ) : (
                  <button type="button" className="btn-primary" onClick={() => tapStar(todayDay, todayStarEl())}>
                    ✦ Ouvrir l’étoile du {todayDay}
                  </button>
                )}
              </motion.div>
            )}
          </div>

          {/* L'étoile qui s'ouvre pour la première fois */}
          <AnimatePresence>
            {reveal && (
              <StarReveal
                key={reveal.day.date}
                {...reveal}
                onDone={() => {
                  setSelected(reveal.day)
                  setReveal(null)
                }}
              />
            )}
          </AnimatePresence>

          {/* La liste des bons */}
          <AnimatePresence>
            {coupons && (
              <CouponList
                days={myCoupons}
                stateOf={stateOf}
                onClose={() => setCoupons(false)}
                onPick={(d) => {
                  setCoupons(false)
                  setSelected(d)
                }}
              />
            )}
          </AnimatePresence>

          {/* Le contenu de la case */}
          <AnimatePresence>
            {selected && (
              <DayCard
                key={selected.date}
                day={selected}
                state={stateOf(selected.date)}
                onClose={() => setSelected(null)}
                onPatch={(patch) => patchState(selected.date, patch)}
                onPlay={setGame}
              />
            )}
          </AnimatePresence>

          <DenyRun open={game === 'deny'} onClose={() => setGame(null)} festive />
          <JudeShoot open={game === 'jude'} onClose={() => setGame(null)} festive />
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}

/** Éclat de petites étoiles quand on ouvre une case */
function Burst() {
  return (
    <g aria-hidden>
      {Array.from({ length: 10 }, (_, i) => {
        const a = (i / 10) * Math.PI * 2
        return (
          <motion.circle
            key={i}
            r={1.8}
            fill={i % 2 ? '#ffd98a' : '#f4f6ff'}
            initial={{ x: 0, y: 0, opacity: 1 }}
            animate={{ x: Math.cos(a) * 34, y: Math.sin(a) * 34, opacity: 0 }}
            transition={{ duration: 0.6, ease: EASE_OUT }}
          />
        )
      })}
    </g>
  )
}

// ---------- Liste des bons ----------

/** Tous les bons déjà découverts : ceux qui restent en haut, les utilisés barrés en dessous */
function CouponList({
  days,
  stateOf,
  onClose,
  onPick,
}: {
  days: AdventDay[]
  stateOf: (date: string) => AdventState | undefined
  onClose: () => void
  onPick: (d: AdventDay) => void
}) {
  const sheet = useRef<HTMLDivElement>(null)
  useDialog(true, sheet, onClose)
  const sorted = [...days].sort((a, b) => Number(Boolean(stateOf(a.date)?.used_at)) - Number(Boolean(stateOf(b.date)?.used_at)))
  const left = days.filter((d) => !stateOf(d.date)?.used_at).length

  return (
    <motion.div
      className="absolute inset-0 z-10 flex items-end justify-center sm:items-center"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
    >
      <button type="button" tabIndex={-1} aria-label="Fermer" className="absolute inset-0 bg-night/70 backdrop-blur-sm" onClick={onClose} />
      <motion.div
        ref={sheet}
        role="dialog"
        aria-modal
        aria-label="Mes bons"
        tabIndex={-1}
        className="glass relative max-h-[85dvh] w-full max-w-lg overflow-y-auto rounded-t-[1.75rem] px-6 pt-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] outline-none sm:rounded-[1.75rem] sm:pb-6"
        initial={{ y: 60, opacity: 0, scale: 0.97 }}
        animate={{ y: 0, opacity: 1, scale: 1 }}
        exit={{ y: 40, opacity: 0 }}
        transition={SPRING}
      >
        <div className="flex items-center justify-between">
          <p className="text-[0.68rem] tracking-[0.42em] text-gold/90 uppercase">✦ Mes bons</p>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="press -mr-2 flex h-9 w-9 items-center justify-center rounded-full text-2xl leading-none text-mist hover:bg-white/5 hover:text-starlight"
          >
            ×
          </button>
        </div>
        <h3 className="font-display text-[1.9rem] leading-tight">
          {left > 0 ? (
            <>
              {left} bon{left > 1 ? 's' : ''} <span className="title-accent italic">à utiliser</span>
            </>
          ) : (
            <>
              Tous <span className="title-accent italic">utilisés</span>
            </>
          )}
        </h3>
        <p className="mt-1 text-sm text-mist">
          Valables jusqu’à la fin de l’hiver{days[0] ? ` (${couponDeadlineLabel(days[0].date)})` : ''}. Touche un bon pour l’ouvrir.
        </p>

        <ul className="mt-4 space-y-2.5">
          {sorted.map((d, i) => {
            const used = stateOf(d.date)?.used_at
            return (
              <motion.li key={d.date} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 + i * 0.04 }}>
                <button
                  type="button"
                  onClick={() => onPick(d)}
                  className={`press flex w-full items-center gap-3 rounded-2xl border border-dashed px-4 py-3 text-left transition-colors ${
                    used ? 'border-white/10 bg-white/[0.02]' : 'border-gold/50 bg-gold/[0.06] hover:bg-gold/[0.1]'
                  }`}
                >
                  <span className={`text-xl ${used ? 'opacity-40 grayscale' : ''}`} aria-hidden>
                    🎟️
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={`block font-display text-[1.2rem] leading-snug ${used ? 'text-mist/60 line-through decoration-rose/70' : ''}`}>
                      {d.extra?.coupon ?? d.title}
                    </span>
                    <span className="block text-xs text-mist/80">
                      {Number(d.date.slice(8, 10))} décembre
                      {used ? ` · utilisé le ${formatLong(used.slice(0, 10))}` : ''}
                    </span>
                  </span>
                  <span className={`text-sm ${used ? 'text-mist/40' : 'text-gold'}`} aria-hidden>
                    {used ? '✓' : '›'}
                  </span>
                </button>
              </motion.li>
            )
          })}
        </ul>
      </motion.div>
    </motion.div>
  )
}

// ---------- Ouverture d'une étoile ----------

const KIND_LABEL: Record<AdventKind, string> = {
  mot: 'Un petit mot',
  lettre: 'Une lettre',
  bon: 'Un bon pour toi',
  souvenir: 'Un souvenir',
  son: 'Une chanson',
  film: 'Un film',
  defi: 'Un défi',
  quiz: 'Un quiz',
  jeu: 'Un jeu',
  rdv: 'Un rendez-vous',
  voeu: 'Un vœu',
}

const STAR_PATH = 'M0 -22 L5 -7 L21 -7 L8 2 L13 18 L0 8 L-13 18 L-8 2 L-21 -7 L-5 -7 Z'

/** Particules de l'éclat, tirées une fois pour toutes */
const SPARKS = Array.from({ length: 34 }, (_, i) => {
  const a = (i / 34) * Math.PI * 2 + Math.sin(i * 12.9898) * 0.25
  const d = 90 + ((Math.sin(i * 78.233) * 43758.5453) % 1 + 1) % 1 * 110
  return { x: Math.cos(a) * d, y: Math.sin(a) * d, r: 2.2 + (i % 4) * 0.8, color: ['#ffd98a', '#f4f6ff', '#7da2ff', '#fff3d1'][i % 4], delay: (i % 5) * 0.025 }
})

/**
 * Première ouverture d'une étoile : elle s'envole au centre en tournant, éclate dans un flash doré
 * (onde de choc, rayons, pluie d'étincelles), puis le numéro du jour et le type de surprise apparaissent.
 * Toucher l'écran passe l'animation.
 */
function StarReveal({ day, x, y, onDone }: { day: AdventDay; x: number; y: number; onDone: () => void }) {
  const n = Number(day.date.slice(8, 10))
  const done = useRef(false)
  const onDoneRef = useRef(onDone)
  onDoneRef.current = onDone
  const finish = () => {
    if (done.current) return
    done.current = true
    onDoneRef.current()
  }
  useEffect(() => {
    const t = window.setTimeout(() => {
      if (done.current) return
      done.current = true
      onDoneRef.current()
    }, 2100)
    return () => window.clearTimeout(t)
  }, [])
  const cx = window.innerWidth / 2
  const cy = window.innerHeight * 0.42
  const BURST = 0.6 // moment où l'étoile éclate (s)

  return (
    <motion.div
      className="absolute inset-0 z-20 overflow-hidden"
      initial={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.35 } }}
      onClick={finish}
      aria-hidden
    >
      {/* Le ciel s'assombrit autour */}
      <motion.div
        className="absolute inset-0 bg-night/80"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.45 }}
      />

      <div className="absolute" style={{ left: cx, top: cy }}>
        {/* Rayons de lumière qui tournent lentement */}
        <motion.div
          className="absolute -left-[45vmax] -top-[45vmax] h-[90vmax] w-[90vmax] rounded-full"
          style={{
            background:
              'repeating-conic-gradient(from 0deg, rgb(255 217 138 / 0.16) 0deg 4deg, transparent 4deg 18deg)',
            maskImage: 'radial-gradient(closest-side, black 15%, transparent 70%)',
            WebkitMaskImage: 'radial-gradient(closest-side, black 15%, transparent 70%)',
          }}
          initial={{ opacity: 0, rotate: 0, scale: 0.4 }}
          animate={{ opacity: [0, 1, 0.7], rotate: 40, scale: 1 }}
          transition={{ delay: BURST, duration: 1.5, ease: EASE_OUT }}
        />
        {/* Flash */}
        <motion.div
          className="absolute -left-24 -top-24 h-48 w-48 rounded-full bg-[radial-gradient(closest-side,#fff8e6,rgb(255_217_138/0.7)_35%,transparent)]"
          initial={{ opacity: 0, scale: 0.2 }}
          animate={{ opacity: [0, 1, 0], scale: [0.2, 2.6, 3.4] }}
          transition={{ delay: BURST, duration: 0.8, ease: EASE_OUT, times: [0, 0.25, 1] }}
        />
        {/* Onde de choc */}
        <motion.div
          className="absolute -left-16 -top-16 h-32 w-32 rounded-full border-2 border-gold/80"
          initial={{ opacity: 0, scale: 0.2 }}
          animate={{ opacity: [0, 0.9, 0], scale: [0.2, 3.2] }}
          transition={{ delay: BURST, duration: 0.9, ease: EASE_OUT }}
        />
        {/* Étincelles */}
        <svg className="absolute -left-[220px] -top-[220px] h-[440px] w-[440px] overflow-visible" viewBox="-220 -220 440 440">
          {SPARKS.map((p, i) => (
            <motion.circle
              key={i}
              r={p.r}
              fill={p.color}
              initial={{ cx: 0, cy: 0, opacity: 0 }}
              animate={{ cx: p.x, cy: [0, p.y * 0.85, p.y + 30], opacity: [0, 1, 0] }}
              transition={{ delay: BURST + p.delay, duration: 1.2, ease: EASE_OUT }}
            />
          ))}
        </svg>
      </div>

      {/* L'étoile touchée s'envole au centre, grossit en tournant, puis éclate */}
      <motion.svg
        className="absolute -left-6 -top-6 h-12 w-12 overflow-visible"
        viewBox="-24 -24 48 48"
        initial={{ x, y, scale: 0.5, rotate: 0, opacity: 1 }}
        animate={{ x: cx, y: cy, scale: [0.5, 2.6, 3.2, 0], rotate: 220, opacity: [1, 1, 1, 0] }}
        transition={{ duration: BURST + 0.15, ease: [0.5, 0, 0.2, 1], times: [0, 0.75, 0.82, 1] }}
        style={{ filter: 'drop-shadow(0 0 10px rgb(255 217 138 / 0.9))' }}
      >
        <path d={STAR_PATH} fill="#ffd98a" stroke="#fff3d1" strokeWidth={1.2} strokeLinejoin="round" />
      </motion.svg>

      {/* Le jour et ce qui l'attend */}
      <div className="absolute inset-x-0 text-center" style={{ top: cy - 70 }}>
        <motion.p
          className="title-accent font-display text-[7rem] leading-none italic"
          initial={{ opacity: 0, scale: 0.6, filter: 'blur(12px)' }}
          animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
          transition={{ delay: BURST + 0.15, duration: 0.7, ease: EASE_OUT }}
        >
          {n}
        </motion.p>
        <motion.p
          className="mt-2 text-[0.72rem] tracking-[0.42em] text-gold/90 uppercase"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: BURST + 0.45, duration: 0.5, ease: EASE_OUT }}
        >
          ✦ {KIND_LABEL[day.kind]}
        </motion.p>
      </div>
    </motion.div>
  )
}

// ---------- Une case ----------

function DayCard({
  day,
  state,
  onClose,
  onPatch,
  onPlay,
}: {
  day: AdventDay
  state?: AdventState
  onClose: () => void
  onPatch: (patch: Partial<Omit<AdventState, 'date'>>) => Promise<void>
  onPlay: (g: 'deny' | 'jude') => void
}) {
  const card = useRef<HTMLDivElement>(null)
  useDialog(true, card, onClose)
  const n = Number(day.date.slice(8, 10))
  const letter = day.kind === 'lettre'

  return (
    <motion.div
      className="absolute inset-0 z-10 flex items-end justify-center sm:items-center"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
    >
      <button type="button" tabIndex={-1} aria-label="Fermer" className="absolute inset-0 bg-night/70 backdrop-blur-sm" onClick={onClose} />
      <motion.div
        ref={card}
        role="dialog"
        aria-modal
        aria-label={day.title}
        tabIndex={-1}
        className="glass relative max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-[1.75rem] px-6 pt-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] outline-none sm:rounded-[1.75rem] sm:pb-6"
        initial={{ y: 60, opacity: 0, scale: 0.97 }}
        animate={{ y: 0, opacity: 1, scale: 1 }}
        exit={{ y: 40, opacity: 0 }}
        transition={SPRING}
      >
        <div className="sticky top-0 z-10 -mx-6 -mt-4 mb-2 flex items-center justify-between bg-gradient-to-b from-[#0d1438] from-60% to-transparent px-6 pt-4 pb-3">
          <p className="text-[0.68rem] tracking-[0.42em] text-gold/90 uppercase">✦ {n} décembre</p>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="press -mr-2 flex h-9 w-9 items-center justify-center rounded-full text-2xl leading-none text-mist hover:bg-white/5 hover:text-starlight"
          >
            ×
          </button>
        </div>
        <h3 className={`font-display leading-tight ${letter ? 'text-[2.1rem] italic' : 'text-[1.9rem]'}`}>{day.title}</h3>
        <div className="mt-4">
          <DayContent day={day} state={state} onPatch={onPatch} onPlay={onPlay} />
        </div>
      </motion.div>
    </motion.div>
  )
}

const paragraphs = (text: string) =>
  text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean)

function Prose({ text, big }: { text: string; big?: boolean }) {
  if (!text.trim()) return null
  return (
    <div className={`font-display space-y-[0.7em] leading-relaxed text-starlight/95 ${big ? 'text-[1.3rem]' : 'text-[1.18rem]'}`}>
      {paragraphs(text).map((p, i) => (
        <motion.p
          key={i}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.15 + i * 0.12, duration: 0.5 }}
        >
          {p}
        </motion.p>
      ))}
    </div>
  )
}

function DayContent({
  day,
  state,
  onPatch,
  onPlay,
}: {
  day: AdventDay
  state?: AdventState
  onPatch: (patch: Partial<Omit<AdventState, 'date'>>) => Promise<void>
  onPlay: (g: 'deny' | 'jude') => void
}) {
  const x = day.extra ?? {}
  switch (day.kind) {
    case 'bon':
      return <Coupon day={day} state={state} onPatch={onPatch} />
    case 'souvenir':
      return (
        <div className="space-y-4">
          {x.photo && <PrivateImage path={x.photo} />}
          <Prose text={day.body} />
        </div>
      )
    case 'son':
      return (
        <div className="space-y-5">
          {x.audio ? <Player path={x.audio} title={x.track ?? day.title} /> : <p className="text-sm text-mist">Le son arrive bientôt…</p>}
          <Prose text={day.body} />
        </div>
      )
    case 'film':
      return <FilmOfTheNight day={day} />
    case 'defi':
      return (
        <div className="space-y-5">
          <Prose text={day.body} />
          <DoneToggle state={state} onPatch={onPatch} label="Défi relevé" doneLabel="Défi relevé ✓" />
        </div>
      )
    case 'quiz':
      return <Quiz day={day} />
    case 'jeu':
      return (
        <div className="space-y-5">
          <Prose text={day.body} />
          <button type="button" className="btn-primary" onClick={() => onPlay(x.game ?? 'deny')}>
            {x.game === 'jude' ? '🦌 Jouer avec Jude' : '🎅 Jouer avec Deny'}
          </button>
        </div>
      )
    case 'rdv':
      return <DateNight day={day} />
    case 'voeu':
      return <Wish day={day} state={state} onPatch={onPatch} />
    case 'lettre':
      return (
        <div className="space-y-6">
          <Prose text={day.body} big />
          <p className="font-display text-right text-xl text-glow italic">Valentino ✦</p>
        </div>
      )
    default:
      return x.flower === 'lys' || x.flower === 'glaieul' ? <FlowerReveal day={day} flower={x.flower} /> : <Prose text={day.body} big />
  }
}

/** Case qui fait éclore une fleur de la collection (glaïeul ou lys) directement depuis le calendrier. */
function FlowerReveal({ day, flower }: { day: AdventDay; flower: 'lys' | 'glaieul' }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="space-y-6">
      <Prose text={day.body} big />
      <button type="button" className="btn-primary" onClick={() => setOpen(true)}>
        {flower === 'glaieul' ? '🌷' : '🪷'} Faire éclore
      </button>
      {flower === 'glaieul' ? (
        <GlaieulFlower open={open} onClose={() => setOpen(false)} />
      ) : (
        <LilyEgg open={open} onClose={() => setOpen(false)} />
      )}
    </div>
  )
}

function Coupon({ day, state, onPatch }: { day: AdventDay; state?: AdventState; onPatch: (p: Partial<AdventState>) => Promise<void> }) {
  const used = state?.used_at
  return (
    <div className="space-y-5">
      <div className="relative overflow-hidden rounded-2xl border-2 border-dashed border-gold/60 bg-gold/[0.06] px-5 py-6 text-center">
        <p className="text-[0.7rem] tracking-[0.4em] text-gold uppercase">Bon pour</p>
        <p className="font-display mt-2 text-[1.9rem] leading-tight">{day.extra?.coupon ?? day.title}</p>
        <p className="mt-3 text-xs text-mist">Valable quand tu veux, jusqu’à la fin de l’hiver ({couponDeadlineLabel(day.date)})</p>
        <AnimatePresence>
          {used && (
            <motion.span
              className="absolute top-1/2 left-1/2 rounded-lg border-2 border-rose px-3 py-1 font-semibold tracking-widest text-rose uppercase"
              initial={{ scale: 2, opacity: 0, x: '-50%', y: '-50%', rotate: -18 }}
              animate={{ scale: 1, opacity: 0.9, x: '-50%', y: '-50%', rotate: -14 }}
              transition={SPRING_POP}
            >
              Utilisé
            </motion.span>
          )}
        </AnimatePresence>
      </div>
      <Prose text={day.body} />
      {used ? (
        <p className="text-sm text-mist">
          Utilisé le {formatLong(used.slice(0, 10))}.{' '}
          <button
            type="button"
            className="underline underline-offset-4 hover:text-starlight"
            onClick={() => void onPatch({ used_at: null })}
          >
            Annuler
          </button>
        </p>
      ) : (
        <button type="button" className="btn-primary" onClick={() => void onPatch({ used_at: new Date().toISOString() })}>
          Je l’utilise ✦
        </button>
      )}
    </div>
  )
}

function DoneToggle({
  state,
  onPatch,
  label,
  doneLabel,
}: {
  state?: AdventState
  onPatch: (p: Partial<AdventState>) => Promise<void>
  label: string
  doneLabel: string
}) {
  const done = Boolean(state?.used_at)
  return (
    <button
      type="button"
      aria-pressed={done}
      className={done ? 'btn-ghost border-gold/60 text-gold' : 'btn-primary'}
      onClick={() => void onPatch({ used_at: done ? null : new Date().toISOString() })}
    >
      {done ? doneLabel : label}
    </button>
  )
}

function PrivateImage({ path }: { path: string }) {
  const [src, setSrc] = useState<string | null>(null)
  useEffect(() => {
    api
      .imageUrls([path])
      .then((u) => setSrc(u[path] ?? null))
      .catch(() => setSrc(null))
  }, [path])
  return (
    <div className="overflow-hidden rounded-2xl border border-glow/20 bg-dusk/60">
      {src ? (
        <motion.img
          src={src}
          alt=""
          className="w-full object-cover"
          initial={{ opacity: 0, scale: 1.04 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.8 }}
        />
      ) : (
        <div className="aspect-[4/3] animate-pulse" />
      )}
    </div>
  )
}

/** Lecteur pour tes compositions : gros bouton, barre de progression, et des ondes qui dansent */
function Player({ path, title }: { path: string; title: string }) {
  const audio = useRef<HTMLAudioElement>(null)
  const [src, setSrc] = useState<string | null>(null)
  const [playing, setPlaying] = useState(false)
  const [progress, setProgress] = useState(0)
  const [duration, setDuration] = useState(0)

  useEffect(() => {
    api
      .imageUrls([path])
      .then((u) => setSrc(u[path] ?? null))
      .catch(() => setSrc(null))
  }, [path])

  const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

  return (
    <div className="rounded-2xl border border-glow/20 bg-electric/[0.08] p-4">
      <div className="flex items-center gap-4">
        <button
          type="button"
          disabled={!src}
          onClick={() => {
            const a = audio.current
            if (!a) return
            if (a.paused) void a.play()
            else a.pause()
          }}
          aria-label={playing ? 'Pause' : 'Écouter'}
          className="press flex h-14 w-14 flex-none items-center justify-center rounded-full bg-electric text-xl text-white shadow-[0_0_24px_rgb(46_91_255/0.55)] disabled:opacity-40"
        >
          {playing ? '❚❚' : '▶'}
        </button>
        <div className="min-w-0 flex-1">
          <p className="truncate">{title}</p>
          <p className="text-xs text-mist">Composé pour toi ✦</p>
          <div className="mt-2 flex h-6 items-end gap-[3px]" aria-hidden>
            {Array.from({ length: 28 }, (_, i) => (
              <motion.span
                key={i}
                className="w-[3px] flex-none rounded-full"
                style={{ background: i / 28 < progress ? '#7da2ff' : 'rgba(169,179,224,0.35)' }}
                animate={playing ? { height: [4, 6 + ((i * 37) % 18), 4] } : { height: 4 + ((i * 37) % 9) }}
                transition={playing ? { duration: 0.7 + (i % 5) * 0.12, repeat: Infinity } : { duration: 0.3 }}
              />
            ))}
          </div>
        </div>
      </div>
      <input
        type="range"
        min={0}
        max={1000}
        value={Math.round(progress * 1000)}
        aria-label="Position dans le morceau"
        onChange={(e) => {
          const a = audio.current
          if (a && duration) a.currentTime = (Number(e.target.value) / 1000) * duration
        }}
        className="mt-3 w-full accent-[#7da2ff]"
      />
      <div className="flex justify-between text-xs text-mist tabular-nums">
        <span>{fmt(progress * duration)}</span>
        <span>{duration ? fmt(duration) : '–:––'}</span>
      </div>
      {src && (
        <audio
          ref={audio}
          src={src}
          preload="metadata"
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => setPlaying(false)}
          onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
          onTimeUpdate={(e) => setProgress(e.currentTarget.duration ? e.currentTarget.currentTime / e.currentTarget.duration : 0)}
        />
      )}
    </div>
  )
}

function FilmOfTheNight({ day }: { day: AdventDay }) {
  const navigate = useNavigate()
  const [film, setFilm] = useState<Film | null>(null)
  const wanted = (day.extra?.film ?? '').trim().toLowerCase()
  useEffect(() => {
    if (!wanted) return
    api
      .getFilms()
      .then((all) => setFilm(all.find((f) => f.title.toLowerCase() === wanted || f.original_title?.toLowerCase() === wanted) ?? null))
      .catch(() => setFilm(null))
  }, [wanted])
  const poster = posterUrl(film?.poster_path, 'w342')
  return (
    <div className="space-y-5">
      <div className="flex gap-4">
        <div className="aspect-[2/3] w-28 flex-none overflow-hidden rounded-xl border border-glow/20 bg-dusk/60">
          {poster ? (
            <img decoding="async" src={poster} alt="" className="h-full w-full object-cover" />
          ) : (
            <div className="flex h-full items-center justify-center text-3xl">🎬</div>
          )}
        </div>
        <div className="min-w-0 pt-1">
          <p className="text-xs tracking-[0.3em] text-gold uppercase">Ce soir</p>
          <p className="font-display mt-1 text-2xl leading-tight">{film?.title ?? day.extra?.film}</p>
          {film?.year && <p className="mt-1 text-sm text-mist">{film.year}</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            {film && (
              <button type="button" className="btn-ghost px-3 py-1.5 text-sm" onClick={() => navigate(`/cine?c=${film.category_id}`)}>
                Voir dans Ciné
              </button>
            )}
            {(film || day.extra?.film) && (
              <a
                href={letterboxdUrl(film ?? { letterboxd_uri: null, tmdb_id: null, title: day.extra?.film ?? '' })}
                target="_blank"
                rel="noreferrer"
                className="btn-ghost px-3 py-1.5 text-sm"
              >
                Letterboxd
              </a>
            )}
          </div>
        </div>
      </div>
      <Prose text={day.body} />
    </div>
  )
}

function Quiz({ day }: { day: AdventDay }) {
  const questions = day.extra?.questions ?? []
  const [i, setI] = useState(0)
  const [picked, setPicked] = useState<number | null>(null)
  const [score, setScore] = useState(0)
  if (!questions.length) return <Prose text={day.body} />
  if (i >= questions.length) {
    return (
      <div className="space-y-4 text-center">
        <p className="font-display text-5xl">
          {score} / {questions.length}
        </p>
        <p className="text-mist">
          {score === questions.length
            ? 'Sans faute. Tu te souviens de tout ✦'
            : score
              ? 'Pas mal du tout !'
              : 'On va devoir créer encore plus de souvenirs…'}
        </p>
        <Prose text={day.body} />
      </div>
    )
  }
  const q = questions[i]
  return (
    <div className="space-y-4">
      <p className="text-xs text-mist">
        Question {i + 1} / {questions.length}
      </p>
      <p className="font-display text-[1.4rem] leading-snug">{q.q}</p>
      <div className="grid gap-2">
        {q.options.map((o, k) => {
          const right = picked !== null && k === q.answer
          const wrong = picked === k && k !== q.answer
          return (
            <button
              key={k}
              type="button"
              disabled={picked !== null}
              onClick={() => {
                setPicked(k)
                if (k === q.answer) setScore((s) => s + 1)
              }}
              className={`press rounded-2xl border px-4 py-3 text-left ${
                right ? 'border-gold bg-gold/15' : wrong ? 'border-rose/70 bg-rose/10' : 'border-glow/20 hover:border-glow/50'
              }`}
            >
              {o}
            </button>
          )
        })}
      </div>
      {picked !== null && (
        <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="space-y-3">
          {q.comment && <p className="text-mist">{q.comment}</p>}
          <button
            type="button"
            className="btn-primary"
            onClick={() => {
              setI(i + 1)
              setPicked(null)
            }}
          >
            {i + 1 < questions.length ? 'Question suivante' : 'Voir mon score'}
          </button>
        </motion.div>
      )}
    </div>
  )
}

/** Rendez-vous du soir : l'heure où je viens te chercher, la tenue, et des indices à dévoiler un par un */
function DateNight({ day }: { day: AdventDay }) {
  const x = day.extra ?? {}
  const clues = x.clues ?? []
  const [shown, setShown] = useState(0)
  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-rose/40 bg-rose/[0.07] px-5 py-5 text-center">
        <p className="text-[0.7rem] tracking-[0.4em] text-rose uppercase">Rendez-vous ce soir</p>
        {x.time && (
          <>
            <p className="mt-3 text-sm text-mist">Je viens te chercher à</p>
            <p className="font-display text-[3rem] leading-none tabular-nums lining-nums">{x.time}</p>
          </>
        )}
        {x.outfit && (
          <p className="mt-4">
            <span className="text-sm text-mist">Tenue : </span>
            {x.outfit}
          </p>
        )}
      </div>
      <Prose text={day.body} />
      {clues.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs tracking-[0.3em] text-gold uppercase">Indices</p>
          <ol className="space-y-2">
            {clues.slice(0, shown).map((c, k) => (
              <motion.li
                key={k}
                className="rounded-2xl border border-glow/20 px-4 py-3"
                initial={{ opacity: 0, y: 8, filter: 'blur(4px)' }}
                animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
              >
                <span className="mr-2 text-gold">{k + 1}.</span>
                {c}
              </motion.li>
            ))}
          </ol>
          {shown < clues.length ? (
            <button type="button" className="btn-ghost" onClick={() => setShown(shown + 1)}>
              {shown ? 'Indice suivant' : 'Premier indice'} ({shown + 1}/{clues.length})
            </button>
          ) : (
            <p className="text-sm text-mist">C’est tout ce que tu sauras… à ce soir ✦</p>
          )}
        </div>
      )}
    </div>
  )
}

/** Vœu pour l'année qui vient : un par personne, chacun scellé sur son téléphone, dévoilés ensemble le 31 décembre à 23 h */
function Wish({ day, state, onPatch }: { day: AdventDay; state?: AdventState; onPatch: (p: Partial<AdventState>) => Promise<void> }) {
  const { her_name, his_name } = useSettings()
  const [me, setMe] = useState<ReasonAuthor | null>(() => readMe())
  const [writing, setWriting] = useState(false)
  const year = Number(day.date.slice(0, 4))
  const reveal = isWishRevealed(year)
  const wishes = parseWishes(state?.answer)
  const nameOf = (a: ReasonAuthor) => (a === 'her' ? her_name || 'Elle' : his_name || 'Lui')

  if (!me) {
    return (
      <div className="space-y-4">
        <Prose text={day.body} />
        <p className="text-mist">Chacun écrit le sien. C’est qui, sur ce téléphone ?</p>
        <div className="flex flex-wrap gap-3">
          {(['her', 'him'] as const).map((a) => (
            <button
              key={a}
              type="button"
              className="btn-ghost"
              onClick={() => {
                writeMe(a)
                setMe(a)
              }}
            >
              {nameOf(a)}
            </button>
          ))}
        </div>
      </div>
    )
  }

  const other = otherOf(me)
  const mine = wishes[me]

  if (reveal && (wishes.her || wishes.him)) {
    return (
      <div className="space-y-5">
        <Prose text={day.body} />
        {([me, other] as const).map((a) =>
          wishes[a] ? (
            <div key={a} className="rounded-2xl border border-gold/40 bg-gold/[0.06] px-5 py-5 text-center">
              <p className="text-3xl" aria-hidden>
                ✨
              </p>
              <p className="mt-2 text-xs tracking-[0.3em] text-gold uppercase">
                {a === me ? `Ton vœu pour ${year + 1}` : `Le vœu de ${nameOf(a)}`}
              </p>
              <p className="font-display mt-2 text-[1.3rem] leading-snug whitespace-pre-line">{wishes[a]}</p>
            </div>
          ) : null,
        )}
      </div>
    )
  }

  const otherStatus = wishes[other] ? `${nameOf(other)} a scellé son vœu ✉️` : `${nameOf(other)} n’a pas encore écrit le sien.`

  if (mine) {
    return (
      <div className="space-y-5">
        <Prose text={day.body} />
        <div className="rounded-2xl border border-gold/40 bg-gold/[0.06] px-5 py-5 text-center">
          <p className="text-3xl" aria-hidden>
            ✉️
          </p>
          <p className="mt-2 text-mist">Ton vœu est scellé. Il se dévoilera le 31 décembre à 23 h, pour le lire ensemble juste avant minuit ✦</p>
        </div>
        <p className="text-center text-sm text-mist">{otherStatus}</p>
      </div>
    )
  }
  const seal = async (value: string) => {
    // On relit les vœux déjà scellés juste avant d'écrire, pour ne jamais effacer celui de l'autre
    const fresh = await api
      .getAdventState(year)
      .then((all) => all.find((x) => x.date === day.date)?.answer)
      .catch(() => state?.answer)
    await onPatch({ answer: JSON.stringify({ ...parseWishes(fresh ?? state?.answer), [me]: value }) })
  }

  return (
    <div className="space-y-4">
      <Prose text={day.body} />
      <button type="button" className="btn-primary" onClick={() => setWriting(true)}>
        Écrire mon vœu ✍️
      </button>
      <p className="text-sm text-mist">{otherStatus}</p>
      <WishEditor open={writing} year={year} onClose={() => setWriting(false)} onSeal={seal} />
    </div>
  )
}

/**
 * Éditeur plein écran pour le vœu, hors de la fiche floutée du calendrier :
 * sur iPhone, un champ texte dans un bloc avec flou d'arrière-plan bugue (curseur, copier-coller, correction).
 */
function WishEditor({
  open,
  year,
  onClose,
  onSeal,
}: {
  open: boolean
  year: number
  onClose: () => void
  onSeal: (text: string) => Promise<void>
}) {
  const root = useRef<HTMLDivElement>(null)
  useDialog(open, root, onClose)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          ref={root}
          role="dialog"
          aria-modal
          aria-label="Écrire mon vœu"
          tabIndex={-1}
          className="fixed inset-0 z-[75] flex h-[100dvh] flex-col bg-night px-5 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] outline-none"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          <div className="flex items-center justify-between">
            <p className="text-[0.68rem] tracking-[0.42em] text-gold/90 uppercase">✦ Mon vœu pour {year + 1}</p>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer"
              className="flex h-11 w-11 items-center justify-center rounded-full text-2xl leading-none text-mist"
            >
              ×
            </button>
          </div>
          <textarea
            data-autofocus
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={2400}
            autoCapitalize="sentences"
            spellCheck
            placeholder={`Ton vœu pour ${year + 1}…`}
            className="font-display mt-3 min-h-0 w-full flex-1 resize-none rounded-2xl border border-glow/25 bg-starlight/[0.04] px-4 py-3 text-[1.2rem] leading-snug text-starlight placeholder:text-mist/60 focus:border-glow focus:outline-none"
          />
          {err && (
            <p role="alert" className="mt-2 text-sm text-rose">
              Impossible de sceller : {err}
            </p>
          )}
          <div className="mt-3 flex items-center justify-between gap-3">
            <span className="text-xs text-mist tabular-nums">{text.length} / 2400</span>
            <button
              type="button"
              className="btn-primary disabled:opacity-50"
              disabled={busy || !text.trim()}
              onClick={async () => {
                setBusy(true)
                setErr(null)
                try {
                  await onSeal(text.trim())
                  onClose()
                } catch (x) {
                  setErr(x instanceof Error ? x.message : String(x))
                } finally {
                  setBusy(false)
                }
              }}
            >
              {busy ? 'Scellement…' : 'Sceller mon vœu ✦'}
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}

// ---------- Décor du sapin ----------

const KIND_ICON: Record<string, string> = {
  mot: '💌',
  lettre: '✉️',
  bon: '🎟️',
  souvenir: '📷',
  son: '🎵',
  film: '🎬',
  defi: '🎯',
  quiz: '❓',
  jeu: '🎮',
  rdv: '📍',
  voeu: '✨',
}

/** « J-3 avant Noël », puis le réveillon et Noël */
function countdown(today: string, year: number) {
  if (today > `${year}-12-31`) return `Souvenirs de décembre ${year} ✦`
  if (today < `${year}-12-01`) return 'Bientôt décembre ✦'
  const d = Number(today.slice(8, 10))
  if (today.slice(0, 7) !== `${year}-12` || d > 25) return 'Joyeux Noël 🎄'
  if (d === 25) return 'Joyeux Noël 🎄'
  if (d === 24) return 'C’est le réveillon ✨'
  return `J-${24 - d} avant le réveillon`
}

/** Ciel étoilé, guirlandes et cadeaux, calculés une fois (toujours les mêmes) */
function treeDecor() {
  let seed = 24
  const rnd = () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  // Demi-largeur du sapin à une hauteur donnée (rangées de y = 92 à 342, demi-largeur 14 → 129)
  const half = (y: number) => 14 + ((y - 92) / 50) * 23
  const sky = Array.from({ length: 46 }, () => {
    let x = 0
    let y = 0
    for (let k = 0; k < 8; k++) {
      x = rnd() * 300
      y = rnd() * 430
      // Pas d'étoile de fond dans le sapin
      if (y < 70 || y > 360 || Math.abs(x - 150) > half(Math.max(92, y)) + 16) break
    }
    return { x, y, r: 0.4 + rnd() * 0.9, o: 0.25 + rnd() * 0.45, delay: rnd() * 4, dur: 2.5 + rnd() * 3 }
  })
  const colors = ['#ffd98a', '#7da2ff', '#ffb3d1', '#f4f6ff']
  const garlands = [0, 1, 2, 3, 4].map((r) => {
    const yS = 92 + r * 50 + 17
    const yE = yS + 13
    const L = { x: 150 - half(yS) + 3, y: yS }
    const R = { x: 150 + half(yE) - 3, y: yE }
    const C = { x: (L.x + R.x) / 2, y: (yS + yE) / 2 + 13 }
    const len = R.x - L.x
    const n = Math.max(4, Math.round(len / 13))
    const lights = Array.from({ length: n }, (_, j) => {
      const t = (j + 0.5) / n
      const x = (1 - t) * (1 - t) * L.x + 2 * (1 - t) * t * C.x + t * t * R.x
      const y = (1 - t) * (1 - t) * L.y + 2 * (1 - t) * t * C.y + t * t * R.y
      return { x, y, c: colors[(j + r) % colors.length], delay: (j * 0.37 + r * 0.5) % 2.4 }
    })
    return { d: `M${L.x} ${L.y} Q${C.x} ${C.y} ${R.x} ${R.y}`, lights }
  })
  const gifts = [
    { x: 84, y: 396, w: 26, h: 22, c: '#2e5bff', r: '#ffd98a' },
    { x: 108, y: 404, w: 18, h: 14, c: '#ffb3d1', r: '#f4f6ff' },
    { x: 182, y: 400, w: 22, h: 18, c: '#ffd98a', r: '#7da2ff' },
    { x: 202, y: 392, w: 16, h: 26, c: '#7da2ff', r: '#ffb3d1' },
  ]
  return { sky, garlands, gifts }
}

// ---------- Les bons après décembre ----------

/** Les bons restent utilisables jusqu'à la fin de l'hiver : le 20 mars de l'année suivante */
export const couponDeadline = (adventDateISO: string): ISODate => `${Number(adventDateISO.slice(0, 4)) + 1}-03-20`
const couponDeadlineLabel = (adventDateISO: string) => `le ${formatLong(couponDeadline(adventDateISO))}`

/**
 * Carte « Mes bons » sur l'accueil dès le 26 décembre : tant qu'il reste des bons à utiliser
 * et jusqu'à la fin de l'hiver. Ouvre la liste des bons et chaque bon, comme dans le calendrier.
 */
export function CouponsCard() {
  const today = todayISO()
  // De janvier à mars, les bons sont ceux du décembre précédent
  const year = Number(today.slice(5, 7)) <= 3 ? Number(today.slice(0, 4)) - 1 : Number(today.slice(0, 4))
  const deadline = couponDeadline(adventDate(year, 1))
  // Dès le lendemain de Noël (le calendrier est fini), puis tout l'hiver
  const active = (!isDecember(today) || today >= `${year}-12-26`) && today <= deadline
  const [data, setData] = useState<{ days: AdventDay[]; state: AdventState[] } | null>(null)
  const [list, setList] = useState(false)
  const [selected, setSelected] = useState<AdventDay | null>(null)
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!active) return
    let alive = true
    Promise.all([api.getAdventDays(year), api.getAdventState(year)])
      .then(([days, state]) => alive && setData({ days, state }))
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [active, year])

  if (!active || !data) return null
  const stateOf = (date: string) => data.state.find((x) => x.date === date)
  const coupons = data.days.filter((d) => d.kind === 'bon' && stateOf(d.date)?.opened_at).sort((a, b) => a.date.localeCompare(b.date))
  const left = coupons.filter((d) => !stateOf(d.date)?.used_at).length
  if (left === 0 && !list && !selected) return null

  const patchState = async (date: string, patch: Partial<Omit<AdventState, 'date'>>) => {
    setData((d) => {
      if (!d) return d
      const cur = d.state.find((x) => x.date === date) ?? { date, opened_at: null, used_at: null, answer: null }
      return { ...d, state: [...d.state.filter((x) => x.date !== date), { ...cur, ...patch }] }
    })
    await api.setAdventState(date, patch)
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setList(true)}
        className="press glass mt-8 flex items-center gap-3 self-start rounded-2xl px-5 py-3.5 text-left"
      >
        <span className="text-2xl" aria-hidden>
          🎟️
        </span>
        <span>
          <span className="block font-display text-xl leading-tight">Mes bons</span>
          <span className="block text-sm text-mist">
            {left} à utiliser · jusqu’au {formatLong(deadline)}
          </span>
        </span>
      </button>
      {createPortal(
        <AnimatePresence>
          {(list || selected) && (
            <motion.div
              ref={root}
              className="fixed inset-0 z-[62] outline-none"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
            >
              <AnimatePresence>
                {list && !selected && (
                  <CouponList
                    days={coupons}
                    stateOf={stateOf}
                    onClose={() => setList(false)}
                    onPick={(d) => setSelected(d)}
                  />
                )}
              </AnimatePresence>
              <AnimatePresence>
                {selected && (
                  <DayCard
                    key={selected.date}
                    day={selected}
                    state={stateOf(selected.date)}
                    onClose={() => setSelected(null)}
                    onPatch={(patch) => patchState(selected.date, patch)}
                    onPlay={() => undefined}
                  />
                )}
              </AnimatePresence>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </>
  )
}
