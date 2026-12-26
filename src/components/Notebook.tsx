import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useDialog } from '../hooks/useDialog'
import { api, type Notebook } from '../lib/api'
import { readMe } from '../lib/me'
import { EASE_OUT } from '../lib/motion'
import type { BookHandle, BookState } from '../lib/notebook3d'
import { IconChevron } from './icons'

// Son cahier : un vrai carnet en 3D, à ouvrir (élastique), feuilleter et lire en grand.

const SEEN_KEY = 'stella.cahier.tuto'

export function NotebookCard() {
  const [book, setBook] = useState<Notebook | null>(null)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    let alive = true
    api
      .getNotebook()
      .then((b) => alive && setBook(b))
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [])

  if (!book) return null
  const me = readMe()
  const title = me === 'her' ? 'Ton cahier' : me === 'him' ? 'Son cahier' : 'Le cahier'

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="press group mt-8 flex items-center gap-4 self-start rounded-full py-1 pr-5 pl-1 text-left hover:bg-white/5"
      >
        <span className="relative flex h-16 w-16 items-center justify-center">
          <span className="absolute inset-0 rounded-full bg-gold/10 blur-md transition-opacity group-hover:opacity-100" aria-hidden />
          {book.cover ? (
            <img
              src={book.cover}
              alt=""
              className="relative h-[3.6rem] w-auto -rotate-6 rounded-[3px] shadow-[0_6px_16px_rgb(0_0_0/0.5)] transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:-rotate-2"
            />
          ) : (
            <span className="relative text-3xl">📖</span>
          )}
        </span>
        <span>
          <span className="block font-display text-xl leading-tight">{title}</span>
          <span className="block text-sm text-mist">À feuilleter en 3D</span>
        </span>
      </button>
      <NotebookViewer book={book} open={open} onClose={() => setOpen(false)} />
    </>
  )
}

function NotebookViewer({ book, open, onClose }: { book: Notebook; open: boolean; onClose: () => void }) {
  const root = useRef<HTMLDivElement>(null)
  useDialog(open, root, onClose)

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

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          ref={root}
          role="dialog"
          aria-modal
          aria-label="Le cahier"
          tabIndex={-1}
          className="fixed inset-0 z-[64] overflow-hidden bg-[radial-gradient(ellipse_at_50%_30%,#18225a,#070b24_75%)] outline-none select-none"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          <Book book={book} onClose={onClose} />
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}

function Book({ book, onClose }: { book: Notebook; onClose: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const handle = useRef<BookHandle | null>(null)
  const [state, setState] = useState<BookState | null>(null)
  const [reading, setReading] = useState<number | null>(null)
  const [failed, setFailed] = useState(false)
  const [tuto, setTuto] = useState(() => {
    try {
      return localStorage.getItem(SEEN_KEY) !== '1'
    } catch {
      return false
    }
  })

  useEffect(() => {
    let alive = true
    import('../lib/notebook3d')
      .then(({ startBook }) => {
        if (!alive || !canvas.current) return
        handle.current = startBook({
          canvas: canvas.current,
          cover: book.cover,
          back: book.back,
          pages: book.pages,
          onState: (s) => alive && setState(s),
          onRead: (p) => alive && setReading(p),
        })
      })
      .catch(() => alive && setFailed(true))
    return () => {
      alive = false
      handle.current?.dispose()
      handle.current = null
    }
  }, [book])

  // Le tuto disparaît après la première page tournée
  useEffect(() => {
    if (!tuto || !state || state.spread < 1) return
    setTuto(false)
    try {
      localStorage.setItem(SEEN_KEY, '1')
    } catch {
      // stockage indisponible
    }
  }, [state, tuto])

  const opened = state?.opened ?? false
  const label = (() => {
    if (!state || !opened) return ''
    const shown = state.focus === 'left' ? [state.left] : state.focus === 'right' ? [state.right] : [state.left, state.right]
    const nums = shown.filter((p): p is number => p !== null).map((p) => p + 1)
    if (!nums.length) return 'Pages vierges'
    return nums.length === 2 ? `${nums[0]}–${nums[1]} / ${book.pages.length}` : `${nums[0]} / ${book.pages.length}`
  })()
  const readNow = () => {
    const v = handle.current?.visible() ?? []
    if (v.length) setReading(v[0])
  }

  return (
    <>
      <canvas ref={canvas} className="absolute inset-0 h-full w-full touch-none" aria-label="Cahier en 3D" />

      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between px-4 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <span />
        <button
          type="button"
          onClick={onClose}
          aria-label="Fermer"
          className="press pointer-events-auto flex h-11 w-11 items-center justify-center rounded-full text-2xl leading-none text-mist hover:bg-white/5 hover:text-starlight"
        >
          ×
        </button>
      </div>

      {failed && <p className="absolute inset-x-0 top-1/2 text-center text-rose">Impossible d’ouvrir le cahier.</p>}

      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center gap-3 px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <AnimatePresence mode="wait">
          {!opened ? (
            <Hint key="closed">Touche l’élastique pour ouvrir le cahier</Hint>
          ) : state?.blank ? (
            <Hint key="blank">Une quarantaine de pages attendent encore la suite ✦</Hint>
          ) : tuto ? (
            <Hint key="tuto">Glisse pour tourner les pages · touche deux fois pour lire en grand</Hint>
          ) : null}
        </AnimatePresence>
        {opened && (
          <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-white/10 bg-night/55 p-1 backdrop-blur-md">
            <button type="button" onClick={() => handle.current?.prev()} aria-label="Page précédente" className="press flex h-10 w-10 items-center justify-center rounded-full text-mist hover:text-starlight">
              <IconChevron dir="left" className="h-5 w-5" />
            </button>
            <span className="min-w-[5.5rem] text-center text-sm text-mist tabular-nums lining-nums">{label}</span>
            <button type="button" onClick={() => handle.current?.next()} aria-label="Page suivante" className="press flex h-10 w-10 items-center justify-center rounded-full text-mist hover:text-starlight">
              <IconChevron className="h-5 w-5" />
            </button>
            <button type="button" onClick={readNow} className="press ml-1 rounded-full bg-white/10 px-4 py-2 text-sm text-starlight hover:bg-white/15">
              Lire en grand
            </button>
          </div>
        )}
      </div>

      <PageReader pages={book.pages} index={reading} onIndex={setReading} onClose={() => setReading(null)} />
    </>
  )
}

function Hint({ children }: { children: React.ReactNode }) {
  return (
    <motion.p
      className="rounded-full bg-night/55 px-4 py-2 text-center text-sm text-starlight/90 backdrop-blur-md"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.4, ease: EASE_OUT }}
    >
      {children}
    </motion.p>
  )
}

// ---------- Lecture en grand (zoom au pincement) ----------

function PageReader({ pages, index, onIndex, onClose }: { pages: string[]; index: number | null; onIndex: (i: number) => void; onClose: () => void }) {
  const root = useRef<HTMLDivElement>(null)
  const open = index !== null
  useDialog(open, root, onClose)
  const [view, setView] = useState({ s: 1, x: 0, y: 0 })
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const gesture = useRef<{ dist: number; s: number; x: number; y: number; cx: number; cy: number; sx: number; sy: number; t: number } | null>(null)
  const lastTap = useRef(0)

  useEffect(() => setView({ s: 1, x: 0, y: 0 }), [index])

  const go = (d: number) => {
    if (index === null) return
    const n = index + d
    if (n >= 0 && n < pages.length) onIndex(n)
  }

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
      // le cahier en dessous ne doit pas tourner ses pages en même temps
      e.stopPropagation()
      go(e.key === 'ArrowRight' ? 1 : -1)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  })

  const start = () => {
    const pts = [...pointers.current.values()]
    const cx = pts.reduce((a, p) => a + p.x, 0) / pts.length
    const cy = pts.reduce((a, p) => a + p.y, 0) / pts.length
    const dist = pts.length > 1 ? Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) : 0
    gesture.current = { dist, s: view.s, x: view.x, y: view.y, cx, cy, sx: cx, sy: cy, t: performance.now() }
  }

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          ref={root}
          role="dialog"
          aria-modal
          aria-label="Page en grand"
          tabIndex={-1}
          className="fixed inset-0 z-[66] bg-night/95 outline-none"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          <div
            className="absolute inset-0 touch-none overflow-hidden"
            onWheel={(e) => setView((v) => ({ ...v, s: Math.min(5, Math.max(1, v.s * (e.deltaY < 0 ? 1.12 : 0.9))) }))}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId)
              pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
              start()
            }}
            onPointerMove={(e) => {
              if (!pointers.current.has(e.pointerId) || !gesture.current) return
              pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
              const g = gesture.current
              const pts = [...pointers.current.values()]
              const cx = pts.reduce((a, p) => a + p.x, 0) / pts.length
              const cy = pts.reduce((a, p) => a + p.y, 0) / pts.length
              if (pts.length > 1 && g.dist > 0) {
                const s = Math.min(5, Math.max(1, (g.s * Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y)) / g.dist))
                setView({ s, x: g.x + (cx - g.cx), y: g.y + (cy - g.cy) })
              } else if (g.s > 1) {
                setView({ s: g.s, x: g.x + (cx - g.cx), y: g.y + (cy - g.cy) })
              }
            }}
            onPointerUp={(e) => {
              const g = gesture.current
              pointers.current.delete(e.pointerId)
              if (pointers.current.size) return start()
              gesture.current = null
              if (!g) return
              const dx = e.clientX - g.sx
              const moved = Math.hypot(dx, e.clientY - g.sy)
              if (view.s <= 1.02) {
                setView({ s: 1, x: 0, y: 0 })
                if (Math.abs(dx) > 60 && moved > 60) return go(dx < 0 ? 1 : -1)
              }
              if (moved < 10) {
                const now = performance.now()
                if (now - lastTap.current < 300) {
                  // double toucher : zoom sur le point touché, ou retour
                  lastTap.current = 0
                  if (view.s > 1) setView({ s: 1, x: 0, y: 0 })
                  else {
                    const r = e.currentTarget.getBoundingClientRect()
                    const px = e.clientX - (r.left + r.width / 2)
                    const py = e.clientY - (r.top + r.height / 2)
                    setView({ s: 2.6, x: -px * 1.6, y: -py * 1.6 })
                  }
                } else lastTap.current = now
              }
            }}
            onPointerCancel={(e) => {
              pointers.current.delete(e.pointerId)
              gesture.current = null
            }}
          >
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.img
                key={index}
                src={pages[index!]}
                alt={`Page ${index! + 1}`}
                draggable={false}
                className="absolute top-1/2 left-1/2 max-h-[calc(100dvh-7rem)] max-w-[calc(100vw-1.5rem)] rounded-md shadow-[0_20px_60px_rgb(0_0_0/0.6)]"
                style={{ x: '-50%', y: '-50%', translateX: view.x, translateY: view.y, scale: view.s }}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.25 }}
              />
            </AnimatePresence>
          </div>

          <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between px-4 pt-[max(0.75rem,env(safe-area-inset-top))]">
            <p className="text-sm text-mist tabular-nums lining-nums">
              Page {index! + 1} / {pages.length}
            </p>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer la page"
              className="press pointer-events-auto flex h-11 w-11 items-center justify-center rounded-full text-2xl leading-none text-mist hover:bg-white/5 hover:text-starlight"
            >
              ×
            </button>
          </div>
          <div className="pointer-events-none absolute inset-x-0 bottom-0 flex justify-center gap-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
            <button type="button" onClick={() => go(-1)} disabled={index === 0} aria-label="Page précédente" className="press pointer-events-auto flex h-11 w-11 items-center justify-center rounded-full bg-white/10 text-starlight disabled:opacity-30">
              <IconChevron dir="left" className="h-5 w-5" />
            </button>
            <p className="self-center text-xs text-mist/80">Pince pour zoomer</p>
            <button type="button" onClick={() => go(1)} disabled={index === pages.length - 1} aria-label="Page suivante" className="press pointer-events-auto flex h-11 w-11 items-center justify-center rounded-full bg-white/10 text-starlight disabled:opacity-30">
              <IconChevron className="h-5 w-5" />
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}
