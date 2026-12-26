import { AnimatePresence, animate, motion } from 'motion/react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useSettings } from '../context'
import { useDialog } from '../hooks/useDialog'
import { api } from '../lib/api'
import { formatLong } from '../lib/dates'
import { GARDEN_OPENS } from '../lib/flowers'
import { EASE_OUT, SPRING_POP } from '../lib/motion'
import { recapSeenKey, recapStats, type RecapStats } from '../lib/newyear'

// « Notre année » : un récap en stories (comme Spotify Wrapped), plein écran.
// On touche à droite pour avancer, à gauche pour revenir ; on garde le doigt appuyé pour mettre en pause.

const SLIDE_MS = 7000

interface Slide {
  key: string
  /** Fond propre à chaque story */
  bg: string
  body: ReactNode
}

export function Recap({ year, open, onClose }: { year: number; open: boolean; onClose: () => void }) {
  const root = useRef<HTMLDivElement>(null)
  const settings = useSettings()
  const [stats, setStats] = useState<RecapStats | null>(null)
  const [error, setError] = useState(false)
  const [index, setIndex] = useState(0)
  const [paused, setPaused] = useState(false)
  const [progress, setProgressState] = useState(0)
  const progressRef = useRef(0)
  const setProgress = (p: number) => {
    progressRef.current = p
    setProgressState(p)
  }
  useDialog(open, root, onClose)

  useEffect(() => {
    if (!open) return
    let alive = true
    setIndex(0)
    setError(false)
    try {
      localStorage.setItem(recapSeenKey(year), '1')
    } catch {
      // stockage indisponible
    }
    window.dispatchEvent(new Event('stella:advent'))
    Promise.all([api.getReasons(), api.getTimeline(), api.getDedications(), api.getAdventDays(year), api.getAdventState(year)])
      .then(([reasons, timeline, dedications, adventDays, adventState]) => {
        if (alive) setStats(recapStats({ year, settings, reasons, timeline, dedications, adventDays, adventState }))
      })
      .catch(() => alive && setError(true))
    return () => {
      alive = false
    }
  }, [open, year, settings])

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

  const slides = useMemo(() => (stats ? buildSlides(stats, settings) : []), [stats, settings])
  const last = slides.length - 1

  // Avance automatique, sauf sur la dernière story et pendant la pause
  useEffect(() => {
    if (!open || !slides.length || index >= last || paused) return
    let start = performance.now() - progressRef.current * SLIDE_MS
    let raf = 0
    const tick = (t: number) => {
      const p = (t - start) / SLIDE_MS
      if (p >= 1) {
        setProgress(0)
        setIndex((i) => Math.min(last, i + 1))
        start = t
        return
      }
      setProgress(p)
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [open, index, paused, slides.length, last])

  const go = (d: number) => {
    setProgress(0)
    setIndex((i) => Math.max(0, Math.min(last, i + d)))
  }

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight' || e.key === ' ') go(1)
      if (e.key === 'ArrowLeft') go(-1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  // Distinguer un toucher (avancer) d'un appui long (pause)
  const down = useRef(0)
  const slide = slides[index]

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          ref={root}
          role="dialog"
          aria-modal
          aria-label={`Notre ${year}`}
          tabIndex={-1}
          className="fixed inset-0 z-[64] overflow-hidden bg-night lining-nums outline-none select-none"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          <AnimatePresence initial={false}>
            {slide && (
              <motion.div
                key={slide.key + '-bg'}
                aria-hidden
                className="absolute inset-0"
                style={{ background: slide.bg }}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.8 }}
              />
            )}
          </AnimatePresence>
          <RecapStars />

          <div className="relative mx-auto flex h-full max-w-[30rem] flex-col px-5 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]">
            {/* Barres de progression */}
            <div className="flex gap-1.5" aria-hidden>
              {slides.map((s, i) => (
                <div key={s.key} className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/20">
                  <div className="h-full rounded-full bg-starlight" style={{ width: `${i < index ? 100 : i === index ? (index === last ? 100 : progress * 100) : 0}%` }} />
                </div>
              ))}
            </div>
            <div className="mt-2 flex items-center justify-between">
              <p className="text-[0.68rem] tracking-[0.42em] text-starlight/80 uppercase">✦ Notre {year}</p>
              <button
                type="button"
                onClick={onClose}
                aria-label="Fermer"
                className="press relative z-10 -mr-2 flex h-11 w-11 items-center justify-center rounded-full text-2xl leading-none text-mist hover:bg-white/5 hover:text-starlight"
              >
                ×
              </button>
            </div>

            <div
              className="relative min-h-0 flex-1"
              onPointerDown={() => {
                down.current = performance.now()
                setPaused(true)
              }}
              onPointerUp={(e) => {
                setPaused(false)
                if ((e.target as HTMLElement).closest('button')) return
                if (performance.now() - down.current > 350) return
                const r = e.currentTarget.getBoundingClientRect()
                go(e.clientX - r.left < r.width / 3 ? -1 : 1)
              }}
              onPointerCancel={() => setPaused(false)}
              onPointerLeave={() => setPaused(false)}
            >
              {error && <p className="mt-20 text-center text-rose">Impossible de charger le récap.</p>}
              {!stats && !error && <p className="mt-20 text-center text-mist">Je rassemble nos étoiles…</p>}
              <AnimatePresence mode="wait">
                {slide && (
                  <motion.div
                    key={slide.key}
                    className="flex h-full flex-col justify-center pb-10"
                    initial={{ opacity: 0, y: 24 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -16 }}
                    transition={{ duration: 0.5, ease: EASE_OUT }}
                  >
                    {slide.body}
                    {index === last && (
                      <div className="mt-10 flex justify-center gap-3">
                        <button type="button" className="btn-ghost" onClick={() => go(-last)}>
                          Revoir
                        </button>
                        <button type="button" className="btn-primary" onClick={onClose}>
                          Fermer
                        </button>
                      </div>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
            {index === 0 && slides.length > 1 && <p className="text-center text-xs text-mist/70">Touche l’écran pour avancer</p>}
          </div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}

// ---------- Les stories ----------

const fr = new Intl.NumberFormat('fr-CH')
const s = (n: number, one: string, many: string) => (n > 1 ? many : one)
const BG = {
  blue: 'radial-gradient(120% 80% at 50% 0%, #2e5bff55, transparent 60%), radial-gradient(100% 60% at 50% 100%, #18225a, #070b24)',
  violet: 'radial-gradient(110% 70% at 20% 10%, #a78bfa44, transparent 60%), radial-gradient(90% 70% at 90% 90%, #2e5bff40, transparent 60%), #070b24',
  gold: 'radial-gradient(110% 70% at 80% 0%, #ffd98a33, transparent 55%), radial-gradient(100% 70% at 10% 100%, #2e5bff38, transparent 60%), #070b24',
  teal: 'radial-gradient(110% 70% at 10% 0%, #5ce1e633, transparent 55%), radial-gradient(100% 70% at 90% 100%, #a78bfa38, transparent 60%), #070b24',
  deep: 'radial-gradient(130% 90% at 50% 110%, #2e5bff66, transparent 60%), #050818',
}

function buildSlides(st: RecapStats, settings: { her_name: string; his_name: string; recap_message: string }): Slide[] {
  const her = settings.her_name || 'Elle'
  const his = settings.his_name || 'Lui'
  const out: Slide[] = []

  out.push({
    key: 'intro',
    bg: BG.deep,
    body: (
      <div className="text-center">
        <motion.p
          className="font-display glow-text text-[clamp(5rem,30vw,9rem)] leading-none"
          initial={{ scale: 0.7, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ ...SPRING_POP, delay: 0.15 }}
        >
          {st.year}
        </motion.p>
        <Line delay={0.6} className="font-display mt-4 text-[2rem] leading-tight">
          Notre <span className="title-accent italic">année</span>
        </Line>
        <Line delay={0.9} className="mt-2 text-mist">
          {her} &amp; {his}, en quelques étoiles.
        </Line>
      </div>
    ),
  })

  if (st.first) {
    out.push({
      key: 'first',
      bg: BG.blue,
      body: (
        <div>
          <Kicker>Là où tout a commencé</Kicker>
          <Line delay={0.2} className="font-display mt-3 text-[2.6rem] leading-[1.05]">
            {formatLong(st.first.date_start)}
          </Line>
          <Line delay={0.5} className="mt-3 text-xl">
            {st.first.icon} {st.first.title}
          </Line>
          <Line delay={1.1} className="mt-10 text-mist">
            {st.daysSinceFirst} jours plus tard…
          </Line>
          <Line delay={1.5} className="font-display mt-1 text-[2.2rem] leading-tight">
            <Count to={st.daysTogether} delay={1.5} /> jours <span className="title-accent italic">ensemble</span>
          </Line>
        </div>
      ),
    })
  }

  if (st.memories.length) {
    out.push({
      key: 'memories',
      bg: BG.violet,
      body: (
        <div>
          <Kicker>Notre timeline</Kicker>
          <Big>
            <Count to={st.memories.length} />
          </Big>
          <Line delay={0.2} className="font-display text-[2rem] leading-tight">
            {s(st.memories.length, 'souvenir', 'souvenirs')}
          </Line>
          <div className="mt-5 flex flex-wrap gap-2 text-[1.7rem]" aria-hidden>
            {st.memories.map((e, i) => (
              <motion.span key={e.id} initial={{ scale: 0, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ ...SPRING_POP, delay: 0.5 + i * 0.06 }}>
                {e.icon}
              </motion.span>
            ))}
          </div>
          {st.highlights.length > 0 && (
            <Line delay={0.8 + st.memories.length * 0.06} className="mt-6 text-mist">
              Et {st.highlights.length} {s(st.highlights.length, 'gravé', 'gravés')} d’une étoile :{' '}
              <span className="text-starlight">{st.highlights.map((e) => e.title).join(' · ')}</span>
            </Line>
          )}
        </div>
      ),
    })
  }

  if (st.reasons.total) {
    const max = Math.max(st.reasons.him, st.reasons.her, 1)
    out.push({
      key: 'jar',
      bg: BG.gold,
      body: (
        <div>
          <Kicker>Le bocal</Kicker>
          <Big>
            <Count to={st.reasons.total} />
          </Big>
          <Line delay={0.2} className="font-display text-[2rem] leading-tight">
            raisons de <span className="title-accent italic">s’aimer</span>
          </Line>
          <div className="mt-8 space-y-4">
            {(
              [
                [his, st.reasons.him],
                [her, st.reasons.her],
              ] as const
            ).map(([name, n], i) => (
              <div key={name}>
                <div className="flex justify-between text-sm">
                  <span>{name}</span>
                  <span className="text-gold tabular-nums">{n}</span>
                </div>
                <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-white/10">
                  <motion.div
                    className="h-full rounded-full bg-gradient-to-r from-electric to-gold"
                    initial={{ width: 0 }}
                    animate={{ width: `${(n / max) * 100}%` }}
                    transition={{ duration: 1.2, delay: 0.6 + i * 0.3, ease: EASE_OUT }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      ),
    })
  }

  const firsts = [
    st.reasons.firstHim && { by: his, text: st.reasons.firstHim.text },
    st.reasons.firstHer && { by: her, text: st.reasons.firstHer.text },
  ].filter(Boolean) as { by: string; text: string }[]
  if (firsts.length) {
    out.push({
      key: 'firsts',
      bg: BG.blue,
      body: (
        <div>
          <Kicker>Les toutes premières raisons</Kicker>
          <div className="mt-5 space-y-4">
            {firsts.map((f, i) => (
              <motion.figure
                key={f.by}
                className="rounded-2xl border border-white/12 bg-white/[0.04] px-5 py-4"
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.3 + i * 0.6, duration: 0.6, ease: EASE_OUT }}
              >
                <blockquote className="font-display text-[1.25rem] leading-snug">« {f.text} »</blockquote>
                <figcaption className="mt-2 text-sm text-gold">{f.by}</figcaption>
              </motion.figure>
            ))}
          </div>
        </div>
      ),
    })
  }

  if (st.words) {
    out.push({
      key: 'words',
      bg: BG.teal,
      body: (
        <div>
          <Kicker>À force d’écrire</Kicker>
          <Big>
            <Count to={st.words} />
          </Big>
          <Line delay={0.2} className="font-display text-[2rem] leading-tight">
            mots écrits <span className="title-accent italic">l’un pour l’autre</span>
          </Line>
          <Line delay={0.9} className="mt-5 text-mist">
            Des raisons, des souvenirs, des lettres, des fleurs, des vœux… et pas un de trop.
          </Line>
        </div>
      ),
    })
  }

  if (st.advent.total) {
    const a = st.advent
    out.push({
      key: 'advent',
      bg: BG.gold,
      body: (
        <div>
          <Kicker>Décembre</Kicker>
          <Big>
            <Count to={a.opened} />
            <span className="text-[0.4em] text-mist">/{a.total}</span>
          </Big>
          <Line delay={0.2} className="font-display text-[2rem] leading-tight">
            étoiles <span className="title-accent italic">allumées</span>
          </Line>
          <div className="mt-6 space-y-2 text-lg">
            {a.couponsUsed + a.couponsLeft > 0 && (
              <Line delay={0.7}>
                🎟️ {a.couponsUsed} {s(a.couponsUsed, 'bon utilisé', 'bons utilisés')}
                {a.couponsLeft > 0 && (
                  <span className="text-gold">
                    , {a.couponsLeft} encore à utiliser
                  </span>
                )}
              </Line>
            )}
            {a.wishes > 0 && (
              <Line delay={1}>
                ✨ {a.wishes} {s(a.wishes, 'vœu scellé', 'vœux scellés')} pour {st.year + 1}
              </Line>
            )}
          </div>
        </div>
      ),
    })
  }

  out.push({
    key: 'garden',
    bg: BG.violet,
    body: (
      <div>
        <Kicker>Ce qui a fleuri</Kicker>
        {st.songs > 0 && (
          <Line delay={0.2} className="font-display mt-3 text-[2rem] leading-tight">
            🎵 <Count to={st.songs} delay={0.2} /> {s(st.songs, 'chanson', 'chansons')} <span className="title-accent italic">pour notre bande-son</span>
          </Line>
        )}
        <Line delay={0.7} className="font-display mt-6 text-[2rem] leading-tight">
          🌸 {st.flowers.length} {s(st.flowers.length, 'fleur éclose', 'fleurs écloses')}
        </Line>
        <Line delay={0.9} className="mt-2 text-mist">
          {st.flowers.join(' · ')}
        </Line>
        {GARDEN_OPENS <= `${st.year}-12-31` && (
          <Line delay={1.3} className="mt-6 text-lg">
            Et un jardin à Giverny, <span className="text-glow">rien qu’à nous</span>.
          </Line>
        )}
      </div>
    ),
  })

  const words = (settings.recap_message || 'Merci pour cette année.\n\nLe meilleur reste à venir.').split(/\n\s*\n/).filter(Boolean)
  out.push({
    key: 'end',
    bg: BG.deep,
    body: (
      <div className="text-center">
        <Kicker>Bonne année {st.year + 1}</Kicker>
        <div className="mt-5 space-y-4">
          {words.map((p, i) => (
            <Line key={i} delay={0.3 + i * 0.5} className="font-display text-[1.45rem] leading-snug">
              {p.trim()}
            </Line>
          ))}
        </div>
      </div>
    ),
  })

  return out
}

function Kicker({ children }: { children: ReactNode }) {
  return <p className="text-[0.72rem] tracking-[0.38em] text-gold uppercase">{children}</p>
}

function Big({ children }: { children: ReactNode }) {
  return (
    <motion.p
      className="font-display glow-text mt-2 text-[clamp(4.5rem,26vw,7.5rem)] leading-none tabular-nums"
      initial={{ opacity: 0, scale: 0.85 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={SPRING_POP}
    >
      {children}
    </motion.p>
  )
}

function Line({ children, delay = 0, className = '' }: { children: ReactNode; delay?: number; className?: string }) {
  return (
    <motion.div className={className} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay, duration: 0.6, ease: EASE_OUT }}>
      {children}
    </motion.div>
  )
}

/** Nombre qui compte jusqu'à sa valeur */
function Count({ to, delay = 0 }: { to: number; delay?: number }) {
  const [n, setN] = useState(0)
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setN(to)
      return
    }
    const c = animate(0, to, { duration: Math.min(2, 0.8 + to / 4000), delay, ease: EASE_OUT, onUpdate: (v) => setN(Math.round(v)) })
    return () => c.stop()
  }, [to, delay])
  return <>{fr.format(n)}</>
}

/** Quelques étoiles fixes qui scintillent derrière les stories */
function RecapStars() {
  const stars = useMemo(
    () =>
      Array.from({ length: 60 }, (_, i) => ({
        x: (i * 73.1) % 100,
        y: (i * 37.7 + (i % 7) * 11) % 100,
        r: i % 9 === 0 ? 1.6 : 0.8,
        d: (i % 10) * 0.4,
      })),
    [],
  )
  return (
    <svg aria-hidden className="pointer-events-none absolute inset-0 h-full w-full">
      {stars.map((st, i) => (
        <circle key={i} cx={`${st.x}%`} cy={`${st.y}%`} r={st.r} fill="#f4f6ff" className="advent-twinkle" style={{ animationDelay: `${st.d}s` }} />
      ))}
    </svg>
  )
}
