import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useSettings } from '../context'
import { useDialog } from '../hooks/useDialog'
import { api, type ReasonAuthor, type WishReview } from '../lib/api'
import { wishesFor, type YearWishes } from '../lib/wishes'
import { toISO } from '../lib/dates'
import { readMe, otherOf, writeMe } from '../lib/me'
import { EASE_OUT, SPRING_POP } from '../lib/motion'
import {
  clock,
  endingYear,
  isWishRevealed,
  newYearAt,
  recapSeen,
  untilLabel,
  wishRevealAt,
  yearEndPhase,
  type Wishes,
} from '../lib/newyear'
import { AdventCalendar } from './Advent'
import { Fireworks, type FireworksHandle } from './Fireworks'
import { Recap } from './Recap'
import { BottomSheet } from './BottomSheet'
import { Tile } from './NousHub'

/** Premier décembre de Stella : pas d'archive avant */
const FIRST_YEAR = 2026

function useNow(ms: number) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), ms)
    return () => window.clearInterval(id)
  }, [ms])
  return now
}

/** Y a-t-il des vœux scellés pour cette année (à relire le 31) ? À partir des vœux 2027. */
function useReviewable(year: number | null) {
  const [ok, setOk] = useState(false)
  useEffect(() => {
    if (year === null || year <= FIRST_YEAR) return
    let alive = true
    wishesFor(year)
      .then((w) => alive && setOk(Boolean(w.wishes.her || w.wishes.him)))
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [year])
  return ok
}

// ---------- Carte de l'accueil ----------

/**
 * Carte « À la une » de fin d'année : le 31 décembre (récap + vœux à 23 h) et la première semaine
 * de janvier (« Bonne année »). Ensuite, c'est la tuile « Décembre » qui prend le relais.
 */
export function YearEndCard() {
  const now = useNow(15_000)
  const today = toISO(now)
  const phase = yearEndPhase(today)
  const year = endingYear(today)
  const [recap, setRecap] = useState(false)
  const [night, setNight] = useState(false)
  const [calendar, setCalendar] = useState(false)
  const [review, setReview] = useState(false)
  const [hint, setHint] = useState<string | null>(null)
  const reviewable = useReviewable(phase === 'eve' || phase === 'new' ? year : null)

  useEffect(() => {
    if (!hint) return
    const t = window.setTimeout(() => setHint(null), 3200)
    return () => window.clearTimeout(t)
  }, [hint])

  if (!phase || year < FIRST_YEAR) return null
  const revealed = isWishRevealed(year, now)
  const openWishes = () => {
    if (revealed) setNight(true)
    else setHint(`Patience… vos vœux se dévoilent à 23 h, dans ${untilLabel(wishRevealAt(year).getTime() - now.getTime())} ✦`)
  }

  const overlays = (
    <>
      <Recap year={year} open={recap} onClose={() => setRecap(false)} />
      <NewYearNight year={year} open={night} onClose={() => setNight(false)} />
      <AdventCalendar year={year} open={calendar} onClose={() => setCalendar(false)} />
      <WishReviewSheet year={year} open={review} onClose={() => setReview(false)} />
    </>
  )

  if (phase === 'archive') return null

  const eve = phase === 'eve'
  // le Wrap de l'année s'ouvre en même temps que les vœux (le 31 à 23 h) ; avant, on le laisse deviner
  const recapLocked = eve && !revealed
  const newRecap = !recapLocked && !recapSeen(year)
  return (
    <>
      <div className="relative mt-8 self-start overflow-hidden rounded-[1.5rem] border border-gold/45 bg-[radial-gradient(120%_140%_at_0%_0%,rgb(255_217_138/0.18),transparent_55%),radial-gradient(120%_140%_at_100%_100%,rgb(46_91_255/0.28),transparent_60%)] px-5 py-4 shadow-[0_0_40px_rgb(255_217_138/0.12)]">
        <p className="text-[0.68rem] tracking-[0.42em] text-gold/90 uppercase">{eve ? `✦ 31 décembre ${year}` : `✦ ${year + 1}`}</p>
        <p className="font-display mt-1 text-[1.6rem] leading-tight">
          {eve ? (
            <>
              Dernier soir <span className="title-accent italic">de {year}</span>
            </>
          ) : (
            <>
              Bonne année <span className="title-accent italic">{year + 1}</span> ✦
            </>
          )}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() =>
              recapLocked
                ? setHint(`Notre ${year} s’ouvre à 23 h avec vos vœux, dans ${untilLabel(wishRevealAt(year).getTime() - now.getTime())} ✦`)
                : setRecap(true)
            }
            className={`press relative rounded-full px-4 py-2 text-sm font-semibold ${recapLocked ? 'border border-gold/50 bg-gold/10 text-gold' : 'bg-gold text-night'}`}
          >
            ✦ Notre {year}
            {recapLocked && <span className="font-normal opacity-80"> · à 23 h</span>}
            {newRecap && (
              <motion.span
                aria-hidden
                className="absolute -top-1 -right-1 h-3 w-3 rounded-full bg-starlight shadow-[0_0_10px_#fff]"
                animate={{ scale: [1, 1.35, 1] }}
                transition={{ duration: 1.6, repeat: Infinity }}
              />
            )}
          </button>
          <button
            type="button"
            onClick={openWishes}
            className={`press rounded-full border px-4 py-2 text-sm ${revealed ? 'border-gold/60 bg-gold/10 text-gold' : 'border-white/15 text-mist'}`}
          >
            {revealed ? (eve ? '✨ Nos vœux sont prêts' : '✨ Nos vœux') : `✨ Nos vœux · à 23 h`}
          </button>
          {reviewable && (
            <button type="button" onClick={() => setReview(true)} className="press rounded-full border border-gold/60 bg-gold/10 px-4 py-2 text-sm text-gold">
              📜 Nos vœux {year}, un an après
            </button>
          )}
          {!eve && <Chip onClick={() => setCalendar(true)}>Le calendrier</Chip>}
        </div>
        {eve && !revealed && (
          <p className="mt-2 text-xs text-mist">Ils se dévoilent dans {untilLabel(wishRevealAt(year).getTime() - now.getTime())}, à lire ensemble avant minuit.</p>
        )}
        <AnimatePresence>
          {hint && (
            <motion.p
              role="status"
              className="mt-2 text-sm text-gold"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
            >
              {hint}
            </motion.p>
          )}
        </AnimatePresence>
      </div>
      {overlays}
    </>
  )
}

/** Tuile « Décembre » (après la première semaine de janvier) : calendrier, récap et vœux à relire */
export function DecemberTile() {
  const today = toISO(new Date())
  const phase = yearEndPhase(today)
  const year = endingYear(today)
  const [menu, setMenu] = useState(false)
  const [recap, setRecap] = useState(false)
  const [night, setNight] = useState(false)
  const [calendar, setCalendar] = useState(false)
  const [review, setReview] = useState(false)
  const reviewable = useReviewable(phase === 'archive' ? year : null)
  if (phase !== 'archive' || year < FIRST_YEAR) return null
  const pick = (f: (v: boolean) => void) => {
    setMenu(false)
    f(true)
  }
  return (
    <div>
      <Tile icon="🎄" label="Décembre" onClick={() => setMenu(true)} />
      <BottomSheet open={menu} onClose={() => setMenu(false)} label={`Décembre ${year}`}>
        <h2 className="font-display text-3xl font-medium">
          Notre décembre <span className="title-accent italic">{year}</span>
        </h2>
        <div className="mt-5 flex flex-col gap-2.5">
          <Row icon="✦" title={`Notre ${year}`} subtitle="Le récap de notre année" onClick={() => pick(setRecap)} />
          <Row icon="🎄" title="Le calendrier de l’Avent" subtitle="Relire les 25 cases" onClick={() => pick(setCalendar)} />
          <Row icon="✨" title="Nos vœux" subtitle={`Pour ${year + 1}`} onClick={() => pick(setNight)} />
          {reviewable && <Row icon="📜" title={`Nos vœux ${year}`} subtitle="Relus un an après" onClick={() => pick(setReview)} />}
        </div>
      </BottomSheet>
      <Recap year={year} open={recap} onClose={() => setRecap(false)} />
      <NewYearNight year={year} open={night} onClose={() => setNight(false)} />
      <AdventCalendar year={year} open={calendar} onClose={() => setCalendar(false)} />
      <WishReviewSheet year={year} open={review} onClose={() => setReview(false)} />
    </div>
  )
}

function Row({ icon, title, subtitle, onClick }: { icon: string; title: string; subtitle: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="press flex items-center gap-4 rounded-2xl border border-white/10 bg-white/5 p-3 text-left hover:bg-white/10">
      <span className="flex h-11 w-11 items-center justify-center rounded-full bg-gold/10 text-xl text-gold" aria-hidden>
        {icon}
      </span>
      <span>
        <span className="block font-display text-xl leading-tight">{title}</span>
        <span className="block text-sm text-mist">{subtitle}</span>
      </span>
    </button>
  )
}

function Chip({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="press rounded-full border border-white/15 px-3 py-1.5 text-sm text-mist hover:text-starlight">
      {children}
    </button>
  )
}

// ---------- Les vœux, un an après ----------

const REVIEWS: { id: WishReview; label: string }[] = [
  { id: 'oui', label: 'Réalisé ✦' },
  { id: 'partiel', label: 'En partie' },
  { id: 'non', label: 'Pas encore' },
]

/**
 * Le soir du 31 : on relit les vœux de l'année qui se termine (réalisés ? en partie ? pas encore ?),
 * puis chacun scelle son vœu pour l'année suivante (dévoilé à 23 h avec le compte à rebours).
 */
function WishReviewSheet({ year, open, onClose }: { year: number; open: boolean; onClose: () => void }) {
  const root = useRef<HTMLDivElement>(null)
  const { her_name, his_name } = useSettings()
  const [data, setData] = useState<YearWishes | null>(null)
  const [next, setNext] = useState<Partial<Record<ReasonAuthor, boolean>>>({})
  const [me, setMe] = useState<ReasonAuthor | null>(readMe)
  const [draft, setDraft] = useState('')
  const [mine, setMine] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useDialog(open, root, onClose)
  const nameOf = (a: ReasonAuthor) => (a === 'her' ? her_name || 'Elle' : his_name || 'Lui')

  useEffect(() => {
    if (!open) return
    let alive = true
    setError(null)
    Promise.all([wishesFor(year), api.getYearWishes(year + 1)])
      .then(([w, n]) => {
        if (!alive) return
        setData(w)
        setNext(Object.fromEntries(n.filter((r) => r.wish).map((r) => [r.author, true])))
        const m = readMe()
        setMine(n.find((r) => r.author === m)?.wish || null)
      })
      .catch((e) => alive && setError(e instanceof Error ? e.message : String(e)))
    return () => {
      alive = false
    }
  }, [open, year])

  const review = async (a: ReasonAuthor, r: WishReview) => {
    if (!data) return
    const value = data.reviews[a] === r ? null : r
    setData({ ...data, reviews: { ...data.reviews, [a]: value } })
    try {
      // le texte du vœu est recopié avec la relecture (s'il venait du calendrier)
      await api.saveYearWish(year, a, { wish: data.wishes[a] ?? '', review: value })
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }
  const seal = async () => {
    if (!me || !draft.trim()) return
    setBusy(true)
    setError(null)
    try {
      await api.saveYearWish(year + 1, me, { wish: draft.trim() })
      setMine(draft.trim())
      setNext((n) => ({ ...n, [me]: true }))
      setDraft('')
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const authors = me ? ([me, otherOf(me)] as const) : (['her', 'him'] as const)
  const listed = authors.filter((a) => data?.wishes[a])
  const done = listed.filter((a) => data?.reviews[a] === 'oui').length
  const other = me ? otherOf(me) : null

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          ref={root}
          role="dialog"
          aria-modal
          aria-label={`Nos vœux ${year}, un an après`}
          tabIndex={-1}
          className="fixed inset-0 z-[64] overflow-y-auto bg-[radial-gradient(ellipse_at_50%_0%,#18225a,#070b24_70%)] outline-none"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          <div className="mx-auto flex min-h-full max-w-[34rem] flex-col px-5 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))]">
            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClose}
                aria-label="Fermer"
                className="press flex h-11 w-11 items-center justify-center rounded-full text-2xl leading-none text-mist hover:bg-white/5 hover:text-starlight"
              >
                ×
              </button>
            </div>

            <p className="text-[0.7rem] tracking-[0.42em] text-gold uppercase">✦ Un an après</p>
            <h2 className="font-display mt-2 text-[2.3rem] leading-tight">
              Nos vœux <span className="title-accent italic">{year}</span>
            </h2>
            <p className="mt-2 text-mist">Il y a un an, on avait scellé ces vœux. Alors, on les a réalisés ?</p>

            {error && <p className="mt-4 text-sm text-rose">{error}</p>}
            {!data && !error && <p className="mt-8 text-mist">On ouvre les enveloppes…</p>}
            {data && listed.length === 0 && <p className="mt-8 text-mist">Aucun vœu n’avait été scellé pour {year}.</p>}

            <div className="mt-6 space-y-4">
              {data &&
                listed.map((a, i) => (
                  <motion.div
                    key={a}
                    className="rounded-2xl border border-gold/35 bg-night/60 px-5 py-5"
                    initial={{ opacity: 0, y: 14 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.15 + i * 0.2, duration: 0.5, ease: EASE_OUT }}
                  >
                    <p className="text-xs tracking-[0.3em] text-gold uppercase">{a === me ? 'Ton vœu' : `Le vœu de ${nameOf(a)}`}</p>
                    <p className="font-display mt-2 text-[1.2rem] leading-snug whitespace-pre-line">{data.wishes[a]}</p>
                    <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Réalisé ?">
                      {REVIEWS.map((r) => (
                        <button
                          key={r.id}
                          type="button"
                          aria-pressed={data.reviews[a] === r.id}
                          onClick={() => void review(a, r.id)}
                          className={`press rounded-full border px-3.5 py-1.5 text-sm ${
                            data.reviews[a] === r.id ? (r.id === 'oui' ? 'border-gold bg-gold text-night' : 'border-glow bg-glow/15 text-starlight') : 'border-white/15 text-mist'
                          }`}
                        >
                          {r.label}
                        </button>
                      ))}
                    </div>
                  </motion.div>
                ))}
            </div>
            {listed.length > 0 && done === listed.length && (
              <motion.p className="mt-4 text-center text-gold" initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={SPRING_POP}>
                {listed.length > 1 ? 'Tous nos vœux se sont réalisés ✦' : 'Vœu réalisé ✦'}
              </motion.p>
            )}

            <div className="mt-10 border-t border-white/10 pt-8">
              <p className="text-[0.7rem] tracking-[0.42em] text-gold uppercase">✦ Et maintenant</p>
              <h3 className="font-display mt-2 text-[1.8rem] leading-tight">
                Nos vœux pour <span className="title-accent italic">{year + 1}</span>
              </h3>
              <p className="mt-2 text-sm text-mist">Chacun scelle le sien sur son téléphone. Ils se dévoilent ensemble à 23 h, avant minuit.</p>

              {!me ? (
                <div className="mt-4 flex items-center gap-2 text-sm text-mist">
                  C’est
                  {(['him', 'her'] as const).map((a) => (
                    <button
                      key={a}
                      type="button"
                      onClick={() => {
                        writeMe(a)
                        setMe(a)
                      }}
                      className="press rounded-full border border-white/15 px-3 py-1 text-starlight hover:border-glow"
                    >
                      {nameOf(a)}
                    </button>
                  ))}
                  qui écrit ?
                </div>
              ) : mine ? (
                <p className="mt-4 rounded-2xl border border-gold/35 bg-gold/[0.06] px-4 py-3 text-sm">
                  Ton vœu pour {year + 1} est scellé ✦{' '}
                  <span className="text-mist">({other && next[other] ? `${nameOf(other)} a aussi scellé le sien` : `${other ? nameOf(other) : 'L’autre'} n’a pas encore écrit le sien`})</span>
                </p>
              ) : (
                <div className="mt-4 space-y-3">
                  <textarea
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    rows={4}
                    placeholder={`Mon vœu pour ${year + 1}…`}
                    aria-label={`Ton vœu pour ${year + 1}`}
                    className="field w-full resize-none"
                  />
                  <button type="button" className="btn-primary" disabled={busy || !draft.trim()} onClick={() => void seal()}>
                    Sceller mon vœu ✦
                  </button>
                </div>
              )}
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}

// ---------- La nuit du Nouvel An ----------

/** Plein écran : les deux vœux, le compte à rebours jusqu'à minuit, puis le feu d'artifice. */
function NewYearNight({ year, open, onClose }: { year: number; open: boolean; onClose: () => void }) {
  const root = useRef<HTMLDivElement>(null)
  const fireworks = useRef<FireworksHandle>(null)
  const { her_name, his_name } = useSettings()
  const [wishes, setWishes] = useState<Wishes | null>(null)
  const [error, setError] = useState(false)
  const now = useNow(250)
  const left = newYearAt(year).getTime() - now.getTime()
  const midnight = left <= 0
  useDialog(open, root, onClose)

  useEffect(() => {
    if (!open) return
    let alive = true
    setError(false)
    wishesFor(year + 1)
      .then((w) => alive && setWishes(w.wishes))
      .catch(() => alive && setError(true))
    return () => {
      alive = false
    }
  }, [open, year])

  // Le ciel du fond se met en pause, la page ne défile plus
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

  // À minuit pile : vibration (Android)
  const wasBefore = useRef(!midnight)
  useEffect(() => {
    if (midnight && wasBefore.current) navigator.vibrate?.([30, 60, 30, 60, 80])
    wasBefore.current = !midnight
  }, [midnight])

  const me: ReasonAuthor = readMe() ?? 'her'
  const nameOf = (a: ReasonAuthor) => (a === 'her' ? her_name || 'Elle' : his_name || 'Lui')
  const finalTen = !midnight && left <= 10_000

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          ref={root}
          role="dialog"
          aria-modal
          aria-label="Nouvel An"
          tabIndex={-1}
          className="fixed inset-0 z-[64] overflow-hidden bg-[radial-gradient(ellipse_at_50%_0%,#18225a,#070b24_70%)] lining-nums outline-none"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          <Fireworks ref={fireworks} active={midnight} />
          <div
            className="relative h-full overflow-y-auto"
            onPointerDown={(e) => {
              if (midnight && (e.target as HTMLElement).closest('button, a') === null) fireworks.current?.launch(e.clientX, e.clientY)
            }}
          >
            <div className="mx-auto flex min-h-full max-w-[34rem] flex-col px-5 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))]">
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Fermer"
                  className="press flex h-11 w-11 items-center justify-center rounded-full text-2xl leading-none text-mist hover:bg-white/5 hover:text-starlight"
                >
                  ×
                </button>
              </div>

              <div className="mt-[6vh] text-center" aria-live="polite">
                {midnight ? (
                  <motion.div initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={SPRING_POP}>
                    <p className="text-[0.7rem] tracking-[0.42em] text-gold uppercase">✦ 1er janvier</p>
                    <h2 className="font-display glow-text mt-2 text-[clamp(3rem,15vw,5.5rem)] leading-[0.95]">
                      Bonne année
                      <br />
                      <span className="title-accent italic">{year + 1}</span>
                    </h2>
                  </motion.div>
                ) : finalTen ? (
                  <motion.p
                    key={Math.ceil(left / 1000)}
                    className="font-display glow-text text-[9rem] leading-none tabular-nums"
                    initial={{ scale: 1.6, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ duration: 0.45, ease: EASE_OUT }}
                  >
                    {Math.ceil(left / 1000)}
                  </motion.p>
                ) : (
                  <>
                    <p className="text-[0.7rem] tracking-[0.42em] text-gold uppercase">✦ 31 décembre {year}</p>
                    <p className="font-display mt-3 text-[clamp(3.2rem,16vw,5rem)] leading-none tabular-nums">{clock(left)}</p>
                    <p className="mt-2 text-mist">avant {year + 1}. Lisez-les ensemble ✦</p>
                  </>
                )}
              </div>

              <div className="mt-10 space-y-4">
                {error && <p className="text-center text-rose">Impossible de charger les vœux.</p>}
                {wishes && !wishes.her && !wishes.him && <p className="text-center text-mist">Pas de vœu scellé cette année.</p>}
                {wishes &&
                  ([me, otherOf(me)] as const).map((a, i) =>
                    wishes[a] ? (
                      <motion.div
                        key={a}
                        className="rounded-2xl border border-gold/40 bg-night/60 px-5 py-5 backdrop-blur-sm"
                        initial={{ opacity: 0, y: 16 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: 0.3 + i * 0.25, duration: 0.6, ease: EASE_OUT }}
                      >
                        <p className="text-center text-xs tracking-[0.3em] text-gold uppercase">
                          {a === me ? `Ton vœu pour ${year + 1}` : `Le vœu de ${nameOf(a)}`}
                        </p>
                        <p className="font-display mt-3 text-[1.2rem] leading-snug whitespace-pre-line">{wishes[a]}</p>
                      </motion.div>
                    ) : null,
                  )}
              </div>

              {midnight && (
                <button type="button" className="btn-ghost mx-auto mt-8" onClick={() => [0, 1, 2, 3].forEach((k) => window.setTimeout(() => fireworks.current?.launch(), k * 220))}>
                  Encore un feu d’artifice ✦
                </button>
              )}
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}
