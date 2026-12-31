import { AnimatePresence, animate, motion } from 'motion/react'
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useSettings } from '../context'
import { useDialog } from '../hooks/useDialog'
import { api, type BucketItem, type Dedication, type Reason, type Settings } from '../lib/api'
import { formatLong } from '../lib/dates'
import { GARDEN_OPENS } from '../lib/flowers'
import { EASE_OUT, SPRING_POP } from '../lib/motion'
import { recapSeenKey, recapStats, type RecapStats, type Wishes } from '../lib/newyear'
import { parseSpotify, spotifyEmbedUrl } from '../lib/spotify'
import { otherOf, readMe } from '../lib/me'
import { wishesFor } from '../lib/wishes'
import { beforeAfter, firstTimes, guessVerdict, monthByMonth, projectsOfYear, songOfYear, topWord, whoWroteRounds, type WhoRound } from '../lib/wrap'
import { CATEGORIES } from '../pages/Projects'

// « Notre année » (le Wrap) : un récap en stories (comme Spotify Wrapped), plein écran.
// Certaines stories se jouent : deviner un chiffre, retrouver qui a écrit une raison, écouter notre son.
// On touche à droite pour avancer, à gauche pour revenir ; on garde le doigt appuyé pour mettre en pause.

const SLIDE_MS = 7000

interface Slide {
  key: string
  /** Fond propre à chaque story */
  bg: string
  body: ReactNode
  /** Photo plein écran derrière la story */
  photo?: string
  /** Durée (ms) si différente */
  ms?: number
  /** Story à jouer : pas d'avance automatique */
  interactive?: boolean
  /** Contenu qui peut dépasser l'écran : on le fait défiler */
  scroll?: boolean
}

export function Recap({ year, open, onClose, preview = false }: { year: number; open: boolean; onClose: () => void; preview?: boolean }) {
  const root = useRef<HTMLDivElement>(null)
  const settings = useSettings()
  const [data, setData] = useState<WrapData | null>(null)
  const [error, setError] = useState(false)
  const [index, setIndex] = useState(0)
  const [paused, setPaused] = useState(false)
  // Photo agrandie en plein écran (la story attend)
  const [zoom, setZoom] = useState<string | null>(null)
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
    // un aperçu ne compte pas comme « vu »
    if (!preview) {
      try {
        localStorage.setItem(recapSeenKey(year), '1')
      } catch {
        // stockage indisponible
      }
      window.dispatchEvent(new Event('stella:advent'))
    }
    loadWrap(year, settings)
      .then((d) => alive && setData(d))
      .catch(() => alive && setError(true))
    return () => {
      alive = false
    }
  }, [open, year, settings, preview])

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

  const slides = useMemo(() => (data ? buildSlides(data, settings) : []), [data, settings])
  const last = slides.length - 1
  const slide = slides[index]
  const ms = slide?.ms ?? SLIDE_MS
  // Les stories à jouer (deviner, répondre, écouter) attendent qu'on avance soi-même
  const waits = !!slide?.interactive

  // Avance automatique, sauf sur la dernière story, les stories à jouer et pendant la pause
  useEffect(() => {
    if (!open || !slides.length || index >= last || paused || waits || zoom) return
    let start = performance.now() - progressRef.current * ms
    let raf = 0
    const tick = (t: number) => {
      const p = (t - start) / ms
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
  }, [open, index, paused, slides.length, last, waits, ms, zoom])

  const go = (d: number) => {
    setZoom(null)
    setProgress(0)
    setIndex((i) => Math.max(0, Math.min(last, i + d)))
  }

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest?.('input')) return
      if (e.key === 'ArrowRight' || e.key === ' ') go(1)
      if (e.key === 'ArrowLeft') go(-1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  // Distinguer un toucher (avancer) d'un appui long (pause)
  const down = useRef(0)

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
          <ZoomContext.Provider value={setZoom}>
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
              >
                {slide.photo && (
                  <motion.img
                    src={slide.photo}
                    alt=""
                    className="absolute inset-0 h-full w-full object-cover"
                    initial={{ scale: 1.12 }}
                    animate={{ scale: 1 }}
                    transition={{ duration: (slide.ms ?? SLIDE_MS) / 1000 + 1, ease: 'linear' }}
                  />
                )}
                {slide.photo && <div className="absolute inset-0 bg-[linear-gradient(180deg,rgb(5_8_24/0.55)_0%,rgb(5_8_24/0.1)_35%,rgb(5_8_24/0.85)_75%,rgb(5_8_24/0.95)_100%)]" />}
              </motion.div>
            )}
          </AnimatePresence>
          {!slide?.photo && <RecapStars />}

          <div className="wrap-col relative mx-auto flex h-full max-w-[30rem] flex-col px-5 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]">
            {/* Barres de progression */}
            <div className="flex gap-1" aria-hidden>
              {slides.map((s, i) => (
                <div key={s.key} className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/20">
                  <div
                    className="h-full rounded-full bg-starlight"
                    style={{ width: `${i < index ? 100 : i === index ? (index === last || waits ? 100 : progress * 100) : 0}%` }}
                  />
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
              onPointerDown={(e) => {
                if (isControl(e.target)) return
                down.current = performance.now()
                setPaused(true)
              }}
              onPointerUp={(e) => {
                setPaused(false)
                if (isControl(e.target)) return
                if (performance.now() - down.current > 350) return
                if (index === last) return // le mot de fin se lit (et se fait défiler) tranquillement
                const r = e.currentTarget.getBoundingClientRect()
                go(e.clientX - r.left < r.width / 3 ? -1 : 1)
              }}
              onPointerCancel={() => setPaused(false)}
              onPointerLeave={() => setPaused(false)}
            >
              {error && <p className="mt-20 text-center text-rose">Impossible de charger le récap.</p>}
              {!data && !error && <p className="mt-20 text-center text-mist">Je rassemble nos étoiles…</p>}
              <AnimatePresence mode="wait">
                {slide && (
                  <motion.div
                    key={slide.key}
                    className={`flex h-full flex-col pb-10 ${slide.scroll ? 'wrap-scroll overflow-y-auto overscroll-contain pt-4' : slide.photo ? 'justify-end' : 'justify-center'}`}
                    initial={{ opacity: 0, y: 24 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -16 }}
                    transition={{ duration: 0.5, ease: EASE_OUT }}
                  >
                    <div className={slide.scroll ? 'my-auto' : ''}>{slide.body}</div>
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
            {waits && index < last && <p className="text-center text-xs text-mist/70">Touche à droite pour continuer →</p>}
          </div>
          </ZoomContext.Provider>
          <AnimatePresence>
            {zoom && (
              <motion.button
                type="button"
                aria-label="Fermer la photo"
                className="fixed inset-0 z-[66] flex items-center justify-center bg-black/92 p-3"
                onClick={() => setZoom(null)}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
              >
                <motion.img src={zoom} alt="" className="max-h-full max-w-full rounded-lg object-contain" initial={{ scale: 0.94 }} animate={{ scale: 1 }} transition={{ duration: 0.3, ease: EASE_OUT }} />
              </motion.button>
            )}
          </AnimatePresence>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}

const ZoomContext = createContext<(src: string) => void>(() => {})

/** Une photo qu'on peut toucher pour la voir en grand (en entier, pour lire une capture par exemple) */
function Zoomable({ src, className }: { src: string; className: string }) {
  const zoom = useContext(ZoomContext)
  return (
    <button type="button" className="press block w-full" onClick={() => zoom(src)} aria-label="Voir la photo en grand">
      <img src={src} alt="" className={className} />
    </button>
  )
}

/** Les boutons, curseurs et lecteurs d'une story ne font pas avancer */
const isControl = (t: EventTarget) => !!(t as HTMLElement).closest?.('button, input, a, iframe, audio, label')

// ---------- Les données ----------

interface WrapData {
  stats: RecapStats
  /** Liens signés des photos des souvenirs */
  photos: Record<string, string>
  reasons: Reason[]
  dedications: Dedication[]
  bucket: BucketItem[]
  notebookPages: number
  /** Nos vœux pour l'année qui commence (dévoilés le 31 à 23 h) */
  nextWishes: Wishes
}

async function loadWrap(year: number, settings: Settings): Promise<WrapData> {
  const soft = <T,>(p: Promise<T>, fallback: T) => p.catch(() => fallback)
  const [reasons, timeline, dedications, adventDays, adventState, bucket, notebook, next] = await Promise.all([
    api.getReasons(),
    api.getTimeline(),
    api.getDedications(),
    api.getAdventDays(year),
    api.getAdventState(year),
    soft(api.getBucket(), [] as BucketItem[]),
    soft(api.getNotebook(), null),
    soft(wishesFor(year + 1), null),
  ])
  const stats = recapStats({ year, settings, reasons, timeline, dedications, adventDays, adventState })
  const paths = stats.memories.map((e) => e.image_path).filter((x): x is string => !!x)
  const photos = paths.length ? await soft(api.imageUrls(paths), {} as Record<string, string>) : {}
  return {
    stats,
    photos,
    reasons: reasons.filter((r) => !r.created_at || r.created_at.startsWith(String(year))),
    dedications: dedications.filter((d) => d.created_at.startsWith(String(year))),
    bucket,
    notebookPages: notebook?.pages.length ?? 0,
    nextWishes: next?.wishes ?? {},
  }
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

const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']
const short = (t: string, n = 150) => (t.length > n ? t.slice(0, n).replace(/\s+\S*$/, '') + '…' : t)
const dayMonth = (iso: string) => new Intl.DateTimeFormat('fr-CH', { day: 'numeric', month: 'long' }).format(new Date(iso + 'T12:00:00'))

function buildSlides(d: WrapData, settings: Settings): Slide[] {
  const st = d.stats
  const her = settings.her_name || 'Elle'
  const his = settings.his_name || 'Lui'
  const out: Slide[] = []
  const photo = (path: string | null | undefined) => (path ? d.photos[path] : undefined)

  // ---- Intro
  out.push({
    key: 'intro',
    bg: BG.deep,
    ms: 5000,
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

  // ---- Là où tout a commencé, puis « devine » les jours ensemble
  if (st.first) {
    out.push({
      key: 'first',
      bg: BG.blue,
      photo: photo(st.first.image_path),
      body: (
        <div>
          <Kicker>Là où tout a commencé</Kicker>
          <Line delay={0.2} className="font-display mt-3 text-[2.6rem] leading-[1.05]">
            {formatLong(st.first.date_start)}
          </Line>
          <Line delay={0.5} className="mt-3 text-xl">
            {st.first.icon} {st.first.title}
          </Line>
          <Line delay={1.2} className="font-display mt-8 text-[1.8rem] leading-tight">
            Depuis, <Count to={st.daysSinceFirst} delay={1.2} /> jours <span className="title-accent italic">ont passé</span>
          </Line>
        </div>
      ),
    })
  }
  if (st.daysTogether) {
    out.push({
      key: 'guess-days',
      bg: BG.violet,
      interactive: true,
      body: (
        <Guess
          question={
            <>
              Combien de jours <span className="title-accent italic">ensemble</span> en {st.year} ?
            </>
          }
          truth={st.daysTogether}
          max={Math.max(200, Math.ceil((st.daysTogether * 1.8) / 10) * 10)}
          unit={s(st.daysTogether, 'jour ensemble', 'jours ensemble')}
          after={`Depuis le ${dayMonth(settings.couple_start)}, et chacun compte.`}
        />
      ),
    })
  }

  // ---- Nos premières fois
  const firsts = firstTimes(st.memories)
  if (firsts.length >= 2) {
    out.push({
      key: 'first-times',
      bg: BG.gold,
      ms: 6000 + firsts.length * 900,
      body: (
        <div>
          <Kicker>Nos premières fois</Kicker>
          <ol className="relative mt-6 space-y-5 border-l border-gold/40 pl-6">
            {firsts.map((e, i) => (
              <motion.li
                key={e.id}
                className="relative"
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.3 + i * 0.7, duration: 0.6, ease: EASE_OUT }}
              >
                <span aria-hidden className="absolute top-1.5 -left-[1.95rem] h-3 w-3 rounded-full bg-gold shadow-[0_0_12px_rgb(255_217_138/0.8)]" />
                <p className="text-sm tracking-wide text-gold">{dayMonth(e.date_start)}</p>
                <p className="font-display text-[1.45rem] leading-tight">
                  {e.icon} {e.title}
                </p>
              </motion.li>
            ))}
          </ol>
        </div>
      ),
    })
  }

  // ---- Nos souvenirs, puis un par mois
  if (st.memories.length) {
    out.push({
      key: 'memories',
      bg: BG.violet,
      ms: 5500,
      body: (
        <div>
          <Kicker>Notre timeline</Kicker>
          <Big>
            <Count to={st.memories.length} />
          </Big>
          <Line delay={0.2} className="font-display text-[2rem] leading-tight">
            {s(st.memories.length, 'souvenir', 'souvenirs')}, <span className="title-accent italic">mois par mois</span>
          </Line>
          <div className="mt-5 flex flex-wrap gap-2 text-[1.7rem]" aria-hidden>
            {st.memories.map((e, i) => (
              <motion.span key={e.id} initial={{ scale: 0, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ ...SPRING_POP, delay: 0.5 + i * 0.05 }}>
                {e.icon}
              </motion.span>
            ))}
          </div>
        </div>
      ),
    })
    for (const m of monthByMonth(st.memories)) {
      // tous les souvenirs du mois (sauf le tout premier, qui a déjà sa story) : titres et photos
      const items = st.memories.filter((e) => e.id !== st.first?.id && Number(e.date_start.slice(5, 7)) - 1 === m.month)
      if (!items.length) continue
      const single = items.length === 1 ? items[0] : null
      const cols = items.length > 6 ? 'grid-cols-3' : 'grid-cols-2'
      out.push({
        key: `month-${m.month}`,
        bg: [BG.blue, BG.violet, BG.teal, BG.gold][m.month % 4],
        ms: 4500 + items.length * 1100,
        scroll: true,
        body: (
          <div>
            <motion.p
              className="font-display glow-text text-[clamp(3rem,15vw,4.6rem)] leading-none capitalize"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.7, ease: EASE_OUT }}
            >
              {MONTHS[m.month]}
            </motion.p>
            <Line delay={0.25} className="mt-1 text-sm text-mist">
              {items.length} {s(items.length, 'souvenir', 'souvenirs')}
            </Line>
            {single ? (
              <motion.div className="mt-5" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.4, duration: 0.6, ease: EASE_OUT }}>
                {photo(single.image_path) && <Zoomable src={photo(single.image_path)!} className="max-h-[56dvh] w-full rounded-xl object-contain" />}
                <p className="font-display mt-3 text-[1.6rem] leading-tight">
                  {single.icon} {single.title}
                </p>
              </motion.div>
            ) : (
              <div className={`mt-5 grid ${cols} gap-x-3 gap-y-4`}>
                {items.map((e, k) => (
                  <motion.div
                    key={e.id}
                    initial={{ opacity: 0, y: 12, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={{ delay: 0.4 + k * 0.35, duration: 0.5, ease: EASE_OUT }}
                  >
                    {photo(e.image_path) ? (
                      <Zoomable src={photo(e.image_path)!} className="aspect-[4/3] w-full rounded-lg object-cover shadow-[0_8px_20px_rgb(0_0_0/0.35)]" />
                    ) : (
                      <div className="flex aspect-[4/3] w-full items-center justify-center rounded-lg border border-white/10 bg-white/[0.05] text-[2.2rem]" aria-hidden>
                        {e.icon}
                      </div>
                    )}
                    <p className="mt-1.5 line-clamp-2 text-[0.92rem] leading-snug">
                      {e.icon} {e.title}
                    </p>
                  </motion.div>
                ))}
              </div>
            )}
          </div>
        ),
      })
    }
  }

  // ---- Avant / après
  const ba = beforeAfter(st.memories)
  if (ba && photo(ba[0].image_path) && photo(ba[1].image_path)) {
    out.push({
      key: 'before-after',
      bg: BG.teal,
      body: (
        <div>
          <Kicker>Avant · après</Kicker>
          <div className="relative mt-8 h-[22rem]">
            {ba.map((e, i) => (
              <motion.figure
                key={e.id}
                className={`absolute w-[62%] rounded-sm bg-[#f4efe6] p-2.5 pb-10 shadow-[0_18px_40px_rgb(0_0_0/0.45)] ${i === 0 ? 'top-0 left-0' : 'right-0 bottom-0'}`}
                initial={{ opacity: 0, rotate: i === 0 ? -14 : 14, y: 30 }}
                animate={{ opacity: 1, rotate: i === 0 ? -6 : 5, y: 0 }}
                transition={{ delay: 0.3 + i * 0.9, duration: 0.8, ease: EASE_OUT }}
              >
                <img src={photo(e.image_path)} alt="" className="aspect-square w-full object-cover" />
                <figcaption className="font-display absolute right-0 bottom-2 left-0 text-center text-[1.05rem] text-night">
                  {dayMonth(e.date_start)}
                </figcaption>
              </motion.figure>
            ))}
          </div>
        </div>
      ),
    })
  }

  // ---- Le bocal : devine, puis ses coups de cœur et le mot qui revient
  if (st.reasons.total) {
    const max = Math.max(st.reasons.him, st.reasons.her, 1)
    out.push({
      key: 'guess-jar',
      bg: BG.gold,
      interactive: true,
      body: (
        <Guess
          question={
            <>
              Combien de raisons dans <span className="title-accent italic">le bocal</span> ?
            </>
          }
          truth={st.reasons.total}
          max={Math.max(60, Math.ceil((st.reasons.total * 2) / 10) * 10)}
          unit={s(st.reasons.total, 'raison de s’aimer', 'raisons de s’aimer')}
          after={
            <div className="mt-6 space-y-4">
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
                      transition={{ duration: 1.2, delay: 0.5 + i * 0.3, ease: EASE_OUT }}
                    />
                  </div>
                </div>
              ))}
            </div>
          }
        />
      ),
    })
  }
  const liked = d.reasons.filter((r) => r.author === 'him' && r.favorite)
  const word = topWord(
    d.reasons.map((r) => r.text),
    [her, his],
  )
  if (liked.length || word) {
    const pick = liked.length ? liked[(st.year * 31) % liked.length] : null
    out.push({
      key: 'jar-love',
      bg: BG.blue,
      ms: 8000,
      body: (
        <div>
          {liked.length > 0 && (
            <>
              <Kicker>Tes coups de cœur</Kicker>
              <Line delay={0.2} className="font-display mt-3 text-[2rem] leading-tight">
                ♥ <Count to={liked.length} delay={0.2} /> {s(liked.length, 'raison gardée', 'raisons gardées')} <span className="title-accent italic">près du cœur</span>
              </Line>
              {pick && (
                <motion.blockquote
                  className="font-display mt-5 rounded-2xl border border-white/12 bg-white/[0.04] px-5 py-4 text-[1.2rem] leading-snug"
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.9, duration: 0.6, ease: EASE_OUT }}
                >
                  « {short(pick.text, 170)} »
                </motion.blockquote>
              )}
            </>
          )}
          {word && (
            <Line delay={liked.length ? 1.8 : 0.2} className={liked.length ? 'mt-10' : ''}>
              <Kicker>Le mot qui revient le plus</Kicker>
              <p className="font-display glow-text mt-2 text-[clamp(2.8rem,14vw,4.2rem)] leading-none">« {word.word} »</p>
              <p className="mt-2 text-mist">
                {word.count} fois dans le bocal
              </p>
            </Line>
          )}
        </div>
      ),
    })
  }

  // ---- Qui a écrit ça ?
  const rounds = whoWroteRounds(d.reasons, st.year)
  if (rounds.length >= 2 && st.reasons.him && st.reasons.her) {
    out.push({ key: 'who', bg: BG.violet, interactive: true, body: <WhoWrote rounds={rounds} his={his} her={her} /> })
  }

  // ---- Les mots écrits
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

  // ---- Notre son
  const song = parseSpotify(songOfYear(settings.wrap_song, st.memories, d.dedications))
  if (song || st.songs) {
    out.push({
      key: 'music',
      bg: BG.deep,
      interactive: !!song,
      body: (
        <div>
          <Kicker>Notre bande-son</Kicker>
          {st.songs > 0 && (
            <Line delay={0.2} className="font-display mt-3 text-[2rem] leading-tight">
              🎵 <Count to={st.songs} delay={0.2} /> {s(st.songs, 'chanson', 'chansons')} <span className="title-accent italic">dédiées et gardées</span>
            </Line>
          )}
          {song && (
            <Line delay={0.7} className="mt-8">
              <p className="text-sm tracking-wide text-gold">Le son de notre année</p>
              <iframe
                title="Le son de notre année"
                src={spotifyEmbedUrl(song)}
                className="mt-2 h-[152px] w-full rounded-xl border-0"
                allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
                loading="lazy"
              />
            </Line>
          )}
        </div>
      ),
    })
  }

  // ---- Nos projets
  const proj = projectsOfYear(d.bucket, st.year)
  if (proj.done.length) {
    const emoji = (c: BucketItem['category']) => CATEGORIES.find((x) => x.id === c)?.emoji ?? '✦'
    out.push({
      key: 'projects',
      bg: BG.gold,
      ms: 6000 + Math.min(proj.done.length, 6) * 600,
      body: (
        <div>
          <Kicker>Ce qu’on a osé</Kicker>
          <Line delay={0.2} className="font-display mt-3 text-[2.2rem] leading-tight">
            <Count to={proj.done.length} delay={0.2} /> {s(proj.done.length, 'projet', 'projets')} <span className="title-accent italic">cochés</span>
          </Line>
          <ul className="mt-5 space-y-2">
            {proj.done.slice(0, 6).map((p, i) => (
              <motion.li
                key={p.id}
                className="flex items-center gap-3 text-lg"
                initial={{ opacity: 0, x: -8 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.6 + i * 0.35, duration: 0.5, ease: EASE_OUT }}
              >
                <span className="text-gold">✓</span> {emoji(p.category)} {p.title}
              </motion.li>
            ))}
          </ul>
          {proj.left > 0 && (
            <Line delay={1 + Math.min(proj.done.length, 6) * 0.35} className="mt-6 text-mist">
              Et encore {proj.left} {s(proj.left, 'envie', 'envies')} qui {s(proj.left, 'attend', 'attendent')} {st.year + 1}.
            </Line>
          )}
        </div>
      ),
    })
  }

  // ---- Décembre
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
          {a.couponsUsed + a.couponsLeft > 0 && (
            <Line delay={0.7} className="mt-6 text-lg">
              🎟️ {a.couponsUsed} {s(a.couponsUsed, 'bon utilisé', 'bons utilisés')}
              {a.couponsLeft > 0 && (
                <span className="text-gold">
                  , {a.couponsLeft} encore à utiliser
                </span>
              )}
            </Line>
          )}
        </div>
      ),
    })
  }

  // ---- Ce qui a fleuri : fleurs, jardin, cahier
  const visits = gardenVisits()
  out.push({
    key: 'garden',
    bg: BG.violet,
    body: (
      <div>
        <Kicker>Ce qui a fleuri</Kicker>
        <Line delay={0.2} className="font-display mt-3 text-[2rem] leading-tight">
          🌸 {st.flowers.length} {s(st.flowers.length, 'fleur éclose', 'fleurs écloses')}
        </Line>
        <Line delay={0.4} className="mt-2 text-mist">
          {st.flowers.join(' · ')}
        </Line>
        {GARDEN_OPENS <= `${st.year}-12-31` && (
          <Line delay={0.9} className="mt-6 text-lg">
            🪷 Un jardin à Giverny, <span className="text-glow">rien qu’à nous</span>
            {visits > 0 && <span className="text-mist"> · {visits} {s(visits, 'promenade', 'promenades')}</span>}
          </Line>
        )}
        {d.notebookPages > 0 && (
          <Line delay={1.3} className="mt-3 text-lg">
            📖 {d.notebookPages} {s(d.notebookPages, 'page', 'pages')} de ton cahier, <span className="text-glow">et la suite à écrire</span>
          </Line>
        )}
      </div>
    ),
  })

  // ---- Nos vœux pour l'année qui commence (scellés en décembre, dévoilés ici)
  const wishes = d.nextWishes
  if (wishes.her || wishes.him) {
    const me = readMe() ?? 'her'
    const order = [me, otherOf(me)].filter((a) => wishes[a])
    out.push({
      key: 'wishes',
      bg: BG.teal,
      interactive: true,
      scroll: true,
      body: (
        <div>
          <Kicker>Nos vœux pour {st.year + 1}</Kicker>
          <Line delay={0.2} className="mt-2 text-mist">
            Scellés en décembre, enfin dévoilés ✦
          </Line>
          <div className="mt-6 space-y-4">
            {order.map((a, i) => (
              <motion.div
                key={a}
                className="rounded-2xl border border-gold/40 bg-night/50 px-5 py-5"
                initial={{ opacity: 0, y: 16, rotateX: 50 }}
                animate={{ opacity: 1, y: 0, rotateX: 0 }}
                transition={{ delay: 0.6 + i * 1.1, duration: 0.8, ease: EASE_OUT }}
              >
                <p className="text-sm tracking-wide text-gold">{a === 'her' ? her : his}</p>
                <p className="font-display mt-2 text-[1.25rem] leading-snug whitespace-pre-line">{wishes[a]}</p>
              </motion.div>
            ))}
          </div>
          <Line delay={0.9 + order.length * 1.1} className="mt-6 text-center text-mist">
            On les relira ensemble le 31 décembre {st.year + 1}, pour voir ce qu’on en a fait.
          </Line>
        </div>
      ),
    })
  }

  // ---- Le mot de fin
  const words = (settings.recap_message || 'Merci pour cette année.\n\nLe meilleur reste à venir.').split(/\n\s*\n/).filter(Boolean)
  const long = words.join(' ').length > 420
  out.push({
    key: 'end',
    bg: BG.deep,
    scroll: true,
    body: (
      <div className="text-center">
        <Kicker>Bonne année {st.year + 1}</Kicker>
        <div className={`mt-5 ${long ? 'space-y-3' : 'space-y-4'}`}>
          {words.map((p, i) => (
            <Line key={i} delay={0.3 + i * 0.45} className={`font-display ${long ? 'text-[1.12rem] leading-relaxed' : 'text-[1.45rem] leading-snug'}`}>
              {p.trim()}
            </Line>
          ))}
        </div>
      </div>
    ),
  })

  return out
}

function gardenVisits() {
  try {
    return Number(localStorage.getItem('stella.gardenVisits')) || 0
  } catch {
    return 0
  }
}

// ---------- Les stories à jouer ----------

/** « Devine le chiffre » : un curseur, puis la vraie valeur */
function Guess({ question, truth, max, unit, after }: { question: ReactNode; truth: number; max: number; unit: string; after?: ReactNode }) {
  const [guess, setGuess] = useState(Math.round(max / 2))
  const [shown, setShown] = useState(false)
  return (
    <div>
      <Kicker>Devine</Kicker>
      <p className="font-display mt-3 text-[2rem] leading-tight">{question}</p>
      {!shown ? (
        <div className="mt-10">
          <p className="font-display glow-text text-center text-[4.5rem] leading-none tabular-nums">{guess}</p>
          <input
            type="range"
            min={0}
            max={max}
            value={guess}
            onChange={(e) => setGuess(Number(e.target.value))}
            aria-label="Ta réponse"
            className="wrap-range mt-6 w-full"
          />
          <div className="mt-1 flex justify-between text-xs text-mist">
            <span>0</span>
            <span>{max}</span>
          </div>
          <div className="mt-8 flex justify-center">
            <button type="button" className="btn-primary" onClick={() => setShown(true)}>
              Valider
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-6">
          <Big>
            <Count to={truth} />
          </Big>
          <Line delay={0.2} className="font-display text-[1.8rem] leading-tight">
            {unit}
          </Line>
          <Line delay={0.7} className="mt-3 text-gold">
            Tu as dit {guess}. {guessVerdict(guess, truth)}
          </Line>
          {after && (typeof after === 'string' ? <Line delay={1.1} className="mt-3 text-mist">{after}</Line> : <Line delay={1.1}>{after}</Line>)}
        </div>
      )}
    </div>
  )
}

/** « Qui a écrit ça ? » : une raison, deux boutons, la réponse */
function WhoWrote({ rounds, his, her }: { rounds: WhoRound[]; his: string; her: string }) {
  const [i, setI] = useState(0)
  const [answer, setAnswer] = useState<'him' | 'her' | null>(null)
  const [score, setScore] = useState(0)
  const done = i >= rounds.length
  const r = rounds[Math.min(i, rounds.length - 1)]
  const pick = (a: 'him' | 'her') => {
    if (answer) return
    setAnswer(a)
    if (a === r.author) setScore((x) => x + 1)
  }
  return (
    <div>
      <Kicker>Qui a écrit ça ?</Kicker>
      {!done ? (
        <AnimatePresence mode="wait">
          <motion.div key={i} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.4 }}>
            <p className="mt-2 text-sm text-mist">
              {i + 1} / {rounds.length}
            </p>
            <blockquote className="font-display mt-4 rounded-2xl border border-white/12 bg-white/[0.04] px-5 py-5 text-[1.3rem] leading-snug">« {r.text} »</blockquote>
            <div className="mt-6 grid grid-cols-2 gap-3">
              {(
                [
                  ['him', his],
                  ['her', her],
                ] as const
              ).map(([a, name]) => {
                const right = answer && a === r.author
                const wrong = answer === a && a !== r.author
                return (
                  <button
                    key={a}
                    type="button"
                    onClick={() => pick(a)}
                    className={`press rounded-2xl border px-4 py-3 text-lg transition-colors ${right ? 'border-gold bg-gold/20 text-gold' : wrong ? 'border-rose/60 bg-rose/10 text-rose' : 'border-white/15 bg-white/[0.04]'}`}
                  >
                    {name}
                  </button>
                )
              })}
            </div>
            {answer && (
              <motion.div className="mt-5 flex items-center justify-between" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                <p className={answer === r.author ? 'text-gold' : 'text-mist'}>{answer === r.author ? 'Bien vu ✦' : `Raté, c’était ${r.author === 'him' ? his : her}`}</p>
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={() => {
                    setAnswer(null)
                    setI((x) => x + 1)
                  }}
                >
                  {i + 1 < rounds.length ? 'Suivante' : 'Résultat'}
                </button>
              </motion.div>
            )}
          </motion.div>
        </AnimatePresence>
      ) : (
        <div className="mt-6">
          <Big>
            {score}
            <span className="text-[0.4em] text-mist">/{rounds.length}</span>
          </Big>
          <Line delay={0.3} className="font-display text-[1.8rem] leading-tight">
            {score === rounds.length ? 'Tu nous connais par cœur' : score === 0 ? 'On se ressemble trop, visiblement' : 'Pas mal du tout'}
          </Line>
        </div>
      )}
    </div>
  )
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
