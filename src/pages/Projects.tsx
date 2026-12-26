import { AnimatePresence, motion } from 'motion/react'
import { useState, type FormEvent } from 'react'
import { IconCheck, IconPlus } from '../components/icons'
import { ErrorNote, Page, Skeleton } from '../components/Page'
import { useSettings } from '../context'
import { useLoad } from '../hooks/useLoad'
import { api, type BucketCategory, type BucketItem, type ReasonAuthor } from '../lib/api'
import { formatLong, todayISO } from '../lib/dates'
import { readMe, writeMe } from '../lib/me'
import { EASE_OUT, SPRING, SPRING_POP } from '../lib/motion'

// « Nos projets » : la liste de tout ce qu'on veut faire ensemble. Chacun ajoute ses envies,
// on coche quand c'est fait, et une idée au hasard quand on ne sait pas quoi faire.

export const CATEGORIES: { id: BucketCategory; emoji: string; label: string }[] = [
  { id: 'sortie', emoji: '🌙', label: 'Sorties' },
  { id: 'voyage', emoji: '🌍', label: 'Voyages' },
  { id: 'maison', emoji: '🏠', label: 'À la maison' },
  { id: 'defi', emoji: '🎯', label: 'Défis' },
]
const emojiOf = (c: BucketCategory) => CATEGORIES.find((x) => x.id === c)?.emoji ?? '✦'

export function Projects() {
  const { data, error, loading, reload, setData } = useLoad(api.getBucket, 'bucket')
  const { her_name, his_name } = useSettings()
  const name = (a: ReasonAuthor) => (a === 'her' ? her_name : his_name)
  const [filter, setFilter] = useState<BucketCategory | 'all'>('all')
  const [showDone, setShowDone] = useState(false)
  const [open, setOpen] = useState<string | null>(null)
  const [random, setRandom] = useState<BucketItem | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)

  const items = data ?? []
  const shown = items.filter((b) => filter === 'all' || b.category === filter)
  const todo = shown.filter((b) => !b.done_at).reverse() // les plus récentes en haut
  const done = shown.filter((b) => b.done_at).sort((a, b) => (b.done_at ?? '').localeCompare(a.done_at ?? ''))
  const doneCount = items.filter((b) => b.done_at).length

  const patch = async (item: BucketItem, p: Partial<BucketItem>) => {
    const before = item
    setData((d) => (d ?? []).map((b) => (b.id === item.id ? { ...b, ...p } : b)))
    setSaveError(null)
    try {
      await api.updateBucket(item.id, p)
    } catch (e) {
      setData((d) => (d ?? []).map((b) => (b.id === item.id ? before : b)))
      setSaveError(e instanceof Error ? e.message : String(e))
    }
  }
  const remove = async (item: BucketItem) => {
    setData((d) => (d ?? []).filter((b) => b.id !== item.id))
    try {
      await api.deleteBucket(item.id)
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : String(e))
      void reload()
    }
  }
  const pickRandom = () => {
    const pool = items.filter((b) => !b.done_at && (filter === 'all' || b.category === filter))
    if (!pool.length) return
    let next = pool[Math.floor(Math.random() * pool.length)]
    if (pool.length > 1 && next.id === random?.id) next = pool.find((b) => b.id !== random?.id)!
    setRandom(next)
  }

  const row = (b: BucketItem, i: number) => (
    <motion.li
      key={b.id}
      layout
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0, transition: { delay: Math.min(i, 8) * 0.04, duration: 0.4, ease: EASE_OUT } }}
      exit={{ opacity: 0, x: -20, transition: { duration: 0.2 } }}
      transition={SPRING}
      className={`glass rounded-2xl ${b.id === random?.id ? 'ring-1 ring-gold/70' : ''}`}
    >
      <div className="flex items-center gap-3 px-3 py-2.5">
        <button
          type="button"
          onClick={() => void patch(b, { done_at: b.done_at ? null : todayISO() })}
          aria-label={b.done_at ? `Remettre « ${b.title} » à faire` : `On a fait « ${b.title} »`}
          aria-pressed={!!b.done_at}
          className={`press flex h-9 w-9 flex-none items-center justify-center rounded-full border transition-colors ${
            b.done_at ? 'border-gold bg-gold text-night' : 'border-white/25 text-transparent hover:border-gold/70 hover:text-gold/60'
          }`}
        >
          <motion.span key={String(!!b.done_at)} initial={b.done_at ? { scale: 0.3 } : false} animate={{ scale: 1 }} transition={SPRING_POP}>
            <IconCheck width={18} height={18} />
          </motion.span>
        </button>
        <button type="button" onClick={() => setOpen(open === b.id ? null : b.id)} aria-expanded={open === b.id} className="flex min-w-0 flex-1 items-center gap-2.5 text-left">
          <span className="text-xl" aria-hidden>
            {emojiOf(b.category)}
          </span>
          <span className={`min-w-0 flex-1 leading-snug ${b.done_at ? 'text-mist line-through decoration-gold/60' : ''}`}>{b.title}</span>
        </button>
      </div>
      <AnimatePresence initial={false}>
        {open === b.id && <Details item={b} by={name(b.author)} onSave={(p) => void patch(b, p)} onDelete={() => void remove(b)} />}
      </AnimatePresence>
    </motion.li>
  )

  return (
    <Page eyebrow="Toi & moi" title="Nos projets" intro="Tout ce qu’on veut vivre ensemble. Chacun ajoute ses envies, on coche quand c’est fait.">
      <AddForm onAdded={reload} />

      {loading && <Skeleton variant="jar" />}
      {error && <ErrorNote message={error} onRetry={reload} />}
      {saveError && (
        <p role="alert" className="mb-4 text-sm text-rose">
          Impossible d’enregistrer : {saveError}
        </p>
      )}

      {items.length > 0 && (
        <>
          <div className="mt-8 flex flex-wrap items-center gap-2">
            {[{ id: 'all' as const, emoji: '✦', label: 'Tout' }, ...CATEGORIES].map((c) => (
              <button
                key={c.id}
                type="button"
                aria-pressed={filter === c.id}
                onClick={() => setFilter(c.id)}
                className={`press rounded-full border px-3.5 py-1.5 text-sm ${filter === c.id ? 'border-glow bg-glow/15 text-starlight' : 'border-white/12 text-mist hover:text-starlight'}`}
              >
                {c.emoji} {c.label}
              </button>
            ))}
          </div>

          <div className="mt-5 flex items-center justify-between gap-3">
            <p className="text-sm text-mist tabular-nums lining-nums">
              {items.length - doneCount} à faire · {doneCount} {doneCount > 1 ? 'réalisés' : 'réalisé'}
            </p>
            <button type="button" onClick={pickRandom} className="press rounded-full border border-gold/50 px-4 py-1.5 text-sm text-gold hover:bg-gold/10">
              Une idée au hasard ✦
            </button>
          </div>

          <AnimatePresence>
            {random && !random.done_at && (
              <motion.div
                key={random.id}
                className="mt-4 rounded-2xl border border-gold/40 bg-gold/[0.07] px-5 py-4"
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0 }}
                transition={SPRING_POP}
              >
                <p className="text-[0.68rem] tracking-[0.32em] text-gold uppercase">Et si on faisait…</p>
                <p className="font-display mt-1 text-[1.45rem] leading-snug">
                  {emojiOf(random.category)} {random.title}
                </p>
              </motion.div>
            )}
          </AnimatePresence>

          <ul className="mt-5 space-y-2.5">
            <AnimatePresence initial>{todo.map(row)}</AnimatePresence>
          </ul>
          {todo.length === 0 && <p className="mt-4 text-mist">Tout est fait ici. Il est temps de rêver plus grand ✦</p>}

          {done.length > 0 && (
            <div className="mt-8">
              <button type="button" onClick={() => setShowDone((v) => !v)} aria-expanded={showDone} className="press text-sm text-gold underline-offset-4 hover:underline">
                {showDone ? 'Cacher' : 'Voir'} ce qu’on a déjà fait ({done.length}) ✓
              </button>
              <AnimatePresence>
                {showDone && (
                  <motion.ul className="mt-3 space-y-2.5" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                    {done.map(row)}
                  </motion.ul>
                )}
              </AnimatePresence>
            </div>
          )}
        </>
      )}
      {data && items.length === 0 && <p className="mt-6 text-mist">La liste est vide. Ajoute la première envie juste au-dessus ✦</p>}
    </Page>
  )
}

function Details({ item, by, onSave, onDelete }: { item: BucketItem; by: string; onSave: (p: Partial<BucketItem>) => void; onDelete: () => void }) {
  const [title, setTitle] = useState(item.title)
  const [confirm, setConfirm] = useState(false)
  const changed = title.trim() && title.trim() !== item.title
  return (
    <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
      <div className="space-y-3 border-t border-white/10 px-4 pt-3 pb-4">
        <p className="text-xs text-mist">
          Ajouté par {by}
          {item.created_at ? ` le ${formatLong(item.created_at.slice(0, 10))}` : ''}
          {item.done_at ? ` · fait le ${formatLong(item.done_at)}` : ''}
        </p>
        <div className="flex gap-2">
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            aria-label="Modifier"
            className="field min-w-0 flex-1 py-2 text-sm"
          />
          {changed && (
            <button type="button" className="btn-primary px-4 py-2 text-sm" onClick={() => onSave({ title: title.trim() })}>
              OK
            </button>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {CATEGORIES.map((c) => (
            <button
              key={c.id}
              type="button"
              aria-pressed={item.category === c.id}
              onClick={() => onSave({ category: c.id })}
              className={`press rounded-full border px-3 py-1 text-xs ${item.category === c.id ? 'border-glow bg-glow/15' : 'border-white/12 text-mist'}`}
            >
              {c.emoji} {c.label}
            </button>
          ))}
        </div>
        {confirm ? (
          <p className="text-sm">
            Supprimer pour de bon ?{' '}
            <button type="button" className="text-rose underline underline-offset-4" onClick={onDelete}>
              Oui
            </button>{' '}
            ·{' '}
            <button type="button" className="text-mist underline underline-offset-4" onClick={() => setConfirm(false)}>
              Non
            </button>
          </p>
        ) : (
          <button type="button" className="text-sm text-rose/90" onClick={() => setConfirm(true)}>
            Supprimer
          </button>
        )}
      </div>
    </motion.div>
  )
}

function AddForm({ onAdded }: { onAdded: () => Promise<void> }) {
  const { her_name, his_name } = useSettings()
  const [title, setTitle] = useState('')
  const [category, setCategory] = useState<BucketCategory>('sortie')
  const [me, setMe] = useState<ReasonAuthor | null>(readMe)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!title.trim() || !me || busy) return
    setBusy(true)
    setError(null)
    try {
      await api.addBucket({ title: title.trim(), category, author: me })
      setTitle('')
      await onAdded()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="glass space-y-3 rounded-[1.4rem] p-4">
      <div className="flex gap-2">
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Une envie, une idée de sortie…" aria-label="Nouvelle envie" className="field min-w-0 flex-1" />
        <button type="submit" disabled={!title.trim() || !me || busy} aria-label="Ajouter" className="btn-primary px-3.5">
          <IconPlus width={20} height={20} />
        </button>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {CATEGORIES.map((c) => (
          <button
            key={c.id}
            type="button"
            aria-pressed={category === c.id}
            onClick={() => setCategory(c.id)}
            className={`press rounded-full border px-3 py-1 text-xs ${category === c.id ? 'border-glow bg-glow/15 text-starlight' : 'border-white/12 text-mist'}`}
          >
            {c.emoji} {c.label}
          </button>
        ))}
      </div>
      {!me && (
        <div className="flex items-center gap-2 text-sm text-mist">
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
              {a === 'him' ? his_name : her_name}
            </button>
          ))}
          qui ajoute ?
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-rose">
          {error}
        </p>
      )}
    </form>
  )
}
