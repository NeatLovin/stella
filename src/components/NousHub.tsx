import { motion } from 'motion/react'
import { Children, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useSettings } from '../context'
import { useLoad } from '../hooks/useLoad'
import { api } from '../lib/api'
import { todayISO } from '../lib/dates'
import { gardenHasNews } from '../lib/giverny/update'
import { EASE_OUT } from '../lib/motion'

// Page « Nous » rangée : une seule carte « À la une » (celle du jour) et une grille « Nos coins ».

// ---------- Tuile de la grille ----------

export function Tile({
  icon,
  label,
  badge,
  onClick,
  to,
}: {
  icon: ReactNode
  label: string
  /** true : pastille dorée ; un nombre : compteur */
  badge?: boolean | number
  onClick?: () => void
  to?: string
}) {
  const inner = (
    <>
      <span className="relative flex h-14 w-14 items-center justify-center rounded-full border border-glow/25 bg-[radial-gradient(circle_at_50%_40%,#18225a,#0e1640_70%)] text-[1.75rem] shadow-[0_0_24px_rgba(46,91,255,.22)] transition-transform duration-300 group-hover:-translate-y-0.5 group-active:scale-95">
        {icon}
        {badge ? (
          typeof badge === 'number' ? (
            <span className="absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-gold px-1 text-[0.7rem] font-semibold text-night tabular-nums lining-nums">
              {badge}
            </span>
          ) : (
            <motion.span
              aria-hidden
              className="absolute -top-0.5 -right-0.5 h-3 w-3 rounded-full bg-gold shadow-[0_0_10px_#ffd98a]"
              animate={{ scale: [1, 1.35, 1] }}
              transition={{ duration: 1.6, repeat: Infinity }}
            />
          )
        ) : null}
      </span>
      <span className="text-[0.82rem] leading-tight text-starlight/90">{label}</span>
    </>
  )
  const cls = 'press group flex w-full flex-col items-center gap-2 rounded-2xl px-1 py-2 text-center hover:bg-white/[0.04]'
  return to ? (
    <Link to={to} className={cls}>
      {inner}
    </Link>
  ) : (
    <button type="button" onClick={onClick} className={cls}>
      {inner}
    </button>
  )
}

/** Grille « Nos coins » : 3 tuiles par ligne. Une tuile vide (rien à montrer) ne prend pas de place. */
export function Corners({ children }: { children: ReactNode }) {
  return (
    <section aria-label="Nos coins" className="mt-9">
      <p className="mb-2 text-[0.68rem] tracking-[0.38em] text-mist/70 uppercase">Nos coins</p>
      <div className="grid max-w-[22rem] grid-cols-3 gap-x-2 gap-y-3 [&>*:empty]:hidden">{children}</div>
    </section>
  )
}

/** Grande tuile du jardin de Giverny, en tête de « Nos coins » (une petite toile peinte) */
export function GardenTile() {
  const [fresh] = useState(gardenHasNews)
  return (
    <Link
      to="/jardin"
      className="press garden-tile group relative col-span-3 flex h-24 items-center overflow-hidden rounded-[1.4rem] border border-white/15 px-5 shadow-[0_10px_30px_rgb(0_0_0/0.35)]"
    >
      <img
        src={`${import.meta.env.BASE_URL}giverny-tile.webp`}
        alt=""
        loading="lazy"
        className="absolute inset-0 h-full w-full object-cover object-[70%_40%] transition-transform duration-700 group-hover:scale-105"
      />
      <span className="relative z-10">
        <span className="font-display block text-[1.45rem] leading-tight">
          Le jardin <span className="italic">de Giverny</span>
        </span>
        <span className="block text-sm text-starlight/80">{fresh ? 'Du nouveau chez Monet ✦' : 'Se promener chez Monet ✦'}</span>
      </span>
      <span className="relative z-10 ml-auto text-2xl transition-transform duration-300 group-hover:translate-x-1" aria-hidden>
        ›
      </span>
      {fresh && (
        <span className="absolute top-2.5 right-3 z-10 flex items-center gap-1.5 rounded-full bg-night/75 py-1 pr-2.5 pl-2 text-[0.68rem] font-medium text-gold ring-1 ring-gold/45 backdrop-blur">
          <motion.span
            aria-hidden
            className="h-2 w-2 rounded-full bg-gold shadow-[0_0_10px_#ffd98a]"
            animate={{ scale: [1, 1.35, 1] }}
            transition={{ duration: 1.6, repeat: Infinity }}
          />
          Nouveau
        </span>
      )}
    </Link>
  )
}

// ---------- À la une ----------

/**
 * Une seule carte à la fois, la plus importante du jour (dans l'ordre des enfants).
 * Chaque enfant décide lui-même s'il a quelque chose à montrer (sinon il ne rend rien).
 * S'il y en a plusieurs : on glisse pour passer à la suivante, avec des points en dessous.
 */
export function Featured({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const [avail, setAvail] = useState<number[]>([])
  const [pick, setPick] = useState(0)
  const swipe = useRef<{ x: number; y: number; done: boolean } | null>(null)
  const items = Children.toArray(children)

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const update = () => {
      const a = [...el.children].flatMap((c, k) => (c.childElementCount > 0 ? [k] : []))
      setAvail((prev) => (prev.length === a.length && prev.every((v, i) => v === a[i]) ? prev : a))
    }
    update()
    const mo = new MutationObserver(update)
    mo.observe(el, { childList: true, subtree: true })
    return () => mo.disconnect()
  }, [])

  const index = Math.min(pick, Math.max(0, avail.length - 1))
  const active = avail[index]
  const go = (d: number) => setPick(((index + d) % avail.length + avail.length) % avail.length)

  return (
    <section aria-label="À la une" className={avail.length ? 'mt-9' : ''}>
      {avail.length > 0 && <p className="mb-2 text-[0.68rem] tracking-[0.38em] text-mist/70 uppercase">À la une</p>}
      <div
        ref={ref}
        className="featured relative"
        onPointerDown={(e) => {
          swipe.current = { x: e.clientX, y: e.clientY, done: false }
        }}
        onPointerUp={(e) => {
          const s = swipe.current
          if (!s || avail.length < 2) return
          const dx = e.clientX - s.x
          if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(e.clientY - s.y)) {
            s.done = true
            go(dx < 0 ? 1 : -1)
          }
        }}
        onClickCapture={(e) => {
          // un glissement n'ouvre pas la carte
          if (swipe.current?.done) {
            e.stopPropagation()
            e.preventDefault()
            swipe.current = null
          }
        }}
      >
        {items.map((child, k) => (
          <motion.div
            key={k}
            className={k === active ? 'featured-slide' : 'hidden'}
            initial={false}
            animate={k === active ? { opacity: 1, x: 0 } : { opacity: 0, x: 0 }}
            transition={{ duration: 0.35, ease: EASE_OUT }}
          >
            {child}
          </motion.div>
        ))}
      </div>
      {avail.length > 1 && (
        <div className="mt-3 flex gap-1.5" role="tablist" aria-label="Cartes à la une">
          {avail.map((k, i) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={i === index}
              aria-label={`Carte ${i + 1}`}
              onClick={() => setPick(i)}
              className={`h-1.5 rounded-full transition-all ${i === index ? 'w-5 bg-starlight' : 'w-1.5 bg-white/25'}`}
            />
          ))}
        </div>
      )}
    </section>
  )
}

// ---------- Cartes du jour ----------

/** Une raison du bocal, différente chaque jour (la même toute la journée) */
export function ReasonOfTheDay() {
  const { data } = useLoad(api.getReasons, 'reasons')
  const { his_name } = useSettings()
  // seulement ses raisons à lui qu'elle a mises en favori
  const liked = (data ?? []).filter((x) => x.author === 'him' && x.favorite)
  if (!liked.length) return null
  const today = todayISO()
  let h = 0
  for (const c of today) h = (h * 31 + c.charCodeAt(0)) >>> 0
  const r = liked[h % liked.length]
  return (
    <Link to="/bocal" className="press glass block rounded-[1.4rem] px-5 py-4">
      <p className="text-[0.68rem] tracking-[0.32em] text-gold/90 uppercase">✦ Raison du jour</p>
      <p className="font-display mt-1.5 text-[1.3rem] leading-snug">{r.text}</p>
      <p className="mt-1 text-sm text-mist">{his_name}</p>
    </Link>
  )
}

/** Le jour d'une étape (100 jours, 5 mois…) */
export function MilestoneToday({ label, onOpen }: { label: string; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} className="press glass flex w-full items-center gap-4 rounded-[1.4rem] px-4 py-3.5 text-left">
      <span className="flex h-12 w-12 flex-none items-center justify-center rounded-2xl bg-gold/15 text-2xl" aria-hidden>
        🎉
      </span>
      <span>
        <span className="block text-[0.68rem] tracking-[0.32em] text-gold/90 uppercase">Aujourd’hui</span>
        <span className="font-display block text-xl leading-tight">{label} ✦</span>
      </span>
    </button>
  )
}
