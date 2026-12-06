import { AnimatePresence, motion } from 'motion/react'
import { useState, type FormEvent } from 'react'
import { useSettings } from '../context'
import { useLoad } from '../hooks/useLoad'
import { api, type Dedication, type ReasonAuthor } from '../lib/api'
import { formatShort } from '../lib/dates'
import { otherOf, readMe, writeMe } from '../lib/me'
import { SPRING } from '../lib/motion'
import { parseSpotify } from '../lib/spotify'
import { BottomSheet } from './BottomSheet'
import { SongPlayer } from './SongPlayer'

// Dédicaces : l'un envoie une chanson Spotify et un petit mot, l'autre la découvre sur l'accueil.

const MEDAL =
  'relative flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-glow/30 bg-[radial-gradient(circle_at_50%_40%,#18225a,#0e1640_70%)] shadow-[0_0_28px_rgba(46,91,255,.25)]'

const useNames = () => {
  const { his_name, her_name } = useSettings()
  return (a: ReasonAuthor) => (a === 'him' ? his_name || 'Lui' : her_name || 'Elle')
}

const day = (iso: string) => formatShort(iso.slice(0, 10))

/** Sur l'accueil : la dédicace qui attend la personne qui tient le téléphone */
export function DedicationInbox() {
  const { data, reload } = useLoad(api.getDedications, 'dedications')
  const name = useNames()
  const [me, setMe] = useState(readMe)
  const [busy, setBusy] = useState(false)
  // La plus ancienne d'abord : on les découvre dans l'ordre d'envoi
  const waiting = (data ?? []).filter((d) => !d.seen_at && d.author !== me).reverse()
  const d = waiting[0]

  const thanks = async () => {
    if (!d) return
    setBusy(true)
    try {
      if (!me) {
        writeMe(otherOf(d.author))
        setMe(otherOf(d.author))
      }
      await api.markDedicationSeen(d.id)
      await reload()
    } finally {
      setBusy(false)
    }
  }

  return (
    <AnimatePresence mode="wait">
      {d && (
        <motion.article
          key={d.id}
          initial={{ opacity: 0, y: 16, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -10, scale: 0.98 }}
          transition={SPRING}
          className="glass mt-8 rounded-[1.75rem] p-5 shadow-[0_0_50px_rgba(46,91,255,.18)]"
          aria-label={`Dédicace de ${name(d.author)}`}
        >
          <p className="text-[0.68rem] tracking-[0.42em] text-gold/90 uppercase">✦ Dédicace · {day(d.created_at)}</p>
          <h2 className="font-display mt-1 text-[1.7rem] leading-tight">
            💌 {name(d.author)} <span className="title-accent italic">t’a dédié une chanson</span>
          </h2>
          {d.message && <p className="font-display mt-3 text-xl leading-snug whitespace-pre-line text-starlight/90 italic">« {d.message} »</p>}
          <SongPlayer url={d.song_url} label={`Chanson dédiée par ${name(d.author)}`} className="mt-4" />
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
            <button type="button" className="btn-primary" onClick={() => void thanks()} disabled={busy}>
              Merci 💙
            </button>
            {waiting.length > 1 && <span className="text-sm text-mist">et {waiting.length - 1} autre{waiting.length > 2 ? 's' : ''} après</span>}
            {!me && (
              <button
                type="button"
                className="text-sm text-mist underline underline-offset-4 hover:text-starlight"
                onClick={() => {
                  writeMe(d.author)
                  setMe(d.author)
                }}
              >
                C’est moi qui l’ai envoyée
              </button>
            )}
          </div>
        </motion.article>
      )}
    </AnimatePresence>
  )
}

/** Bouton de l'accueil : dédier une chanson, et revoir toutes les dédicaces */
export function DedicationsButton() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="press group mt-4 flex items-center gap-4 self-start rounded-full py-1 pr-5 pl-1 text-left hover:bg-white/5"
      >
        <span className={`${MEDAL} h-16 w-16 text-3xl transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:-rotate-6`} aria-hidden>
          💌
        </span>
        <span>
          <span className="block font-display text-xl leading-tight">Dédicaces</span>
          <span className="block text-sm text-mist">Dédier une chanson</span>
        </span>
      </button>
      <BottomSheet open={open} onClose={() => setOpen(false)} label="Dédicaces">
        {open && <DedicationsPanel />}
      </BottomSheet>
    </>
  )
}

function DedicationsPanel() {
  const { data, reload } = useLoad(api.getDedications, 'dedications')
  const name = useNames()
  const [from, setFrom] = useState<ReasonAuthor | null>(readMe)
  const [link, setLink] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState<ReasonAuthor | null>(null)
  const ref = parseSpotify(link)

  const send = async (e: FormEvent) => {
    e.preventDefault()
    if (!from || !ref) return
    setBusy(true)
    setError(null)
    try {
      await api.addDedication(from, link.trim(), message.trim())
      writeMe(from)
      setSent(otherOf(from))
      setLink('')
      setMessage('')
      await reload()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <h2 className="font-display text-3xl font-medium">Dédicaces</h2>
      <p className="mt-1 text-sm text-mist">Une chanson, un petit mot : l’autre la découvre à sa prochaine visite.</p>

      <form onSubmit={send} className="mt-5 space-y-4">
        <div>
          <span className="mb-1.5 block text-sm text-mist">De la part de</span>
          <div className="flex gap-2" role="radiogroup" aria-label="De la part de">
            {(['him', 'her'] as const).map((a) => (
              <button
                key={a}
                type="button"
                role="radio"
                aria-checked={from === a}
                onClick={() => setFrom(a)}
                className={`press rounded-full px-5 py-2 text-sm transition-colors ${
                  from === a ? 'bg-glow/25 text-white ring-2 ring-glow' : 'bg-white/[0.05] text-mist hover:text-starlight'
                }`}
              >
                {name(a)}
              </button>
            ))}
          </div>
        </div>

        <label className="block">
          <span className="mb-1.5 block text-sm text-mist">Lien Spotify</span>
          <input
            className="field"
            type="text"
            inputMode="url"
            autoCapitalize="none"
            autoCorrect="off"
            value={link}
            onChange={(e) => {
              setLink(e.target.value)
              setSent(null)
            }}
            placeholder="https://open.spotify.com/track/…"
            aria-invalid={Boolean(link.trim()) && !ref}
          />
          <span className="mt-1.5 block text-xs text-mist">
            {link.trim() && !ref ? 'Ce lien n’est pas reconnu. ' : ''}Dans Spotify : ⋯ → Partager → Copier le lien.
          </span>
        </label>
        {ref && <SongPlayer url={link} label="Aperçu de la chanson" className="mt-0" />}

        <label className="block">
          <span className="mb-1.5 block text-sm text-mist">Un petit mot (facultatif)</span>
          <textarea
            className="field min-h-[5.5rem] resize-y leading-relaxed"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            maxLength={500}
            placeholder="Pourquoi cette chanson me fait penser à toi…"
          />
        </label>

        {error && (
          <p role="alert" className="text-sm text-rose">
            Envoi impossible : {error}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" className="btn-primary" disabled={busy || !from || !ref}>
            {busy ? 'Envoi…' : 'Envoyer 💌'}
          </button>
          {sent && (
            <motion.span className="text-sm text-glow" initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} role="status">
              Envoyée ! {name(sent)} la verra à sa prochaine visite.
            </motion.span>
          )}
        </div>
      </form>

      {data && data.length > 0 && (
        <section className="mt-8 border-t border-glow/10 pt-5" aria-label="Toutes les dédicaces">
          <h3 className="text-[0.68rem] tracking-[0.42em] text-gold/90 uppercase">✦ Toutes nos dédicaces</h3>
          <ul className="mt-3 space-y-2.5">
            {data.map((d) => (
              <DedicationRow key={d.id} d={d} name={name} onChanged={reload} />
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

function DedicationRow({ d, name, onChanged }: { d: Dedication; name: (a: ReasonAuthor) => string; onChanged: () => Promise<void> }) {
  const [open, setOpen] = useState(false)
  const [confirm, setConfirm] = useState(false)
  return (
    <li className="rounded-2xl border border-glow/15 bg-white/[0.03]">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="press flex w-full items-start gap-3 px-4 py-3 text-left">
        <span className="text-xl" aria-hidden>
          {d.author === 'him' ? '💙' : '💜'}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm">
            {name(d.author)} → {name(otherOf(d.author))}
            <span className="text-mist"> · {day(d.created_at)}</span>
          </span>
          {d.message && <span className="mt-0.5 line-clamp-2 block font-display text-lg leading-snug italic">« {d.message} »</span>}
          <span className="mt-0.5 block text-xs text-mist/80">{d.seen_at ? `✓ Vue le ${day(d.seen_at)}` : 'Pas encore vue'}</span>
        </span>
        <span className="text-glow" aria-hidden>
          {open ? '▾' : '▸'}
        </span>
      </button>
      {open && (
        <div className="px-4 pb-4">
          <SongPlayer url={d.song_url} label={`Chanson dédiée par ${name(d.author)}`} className="mt-0" />
          <div className="mt-1">
            {confirm ? (
              <span className="flex flex-wrap items-center gap-3 text-sm">
                <span className="text-mist">Supprimer cette dédicace ?</span>
                <button
                  type="button"
                  className="rounded-full bg-rose/90 px-4 py-1.5 font-medium text-night"
                  onClick={async () => {
                    await api.deleteDedication(d.id)
                    await onChanged()
                  }}
                >
                  Supprimer
                </button>
                <button type="button" className="text-mist underline underline-offset-4" onClick={() => setConfirm(false)}>
                  Garder
                </button>
              </span>
            ) : (
              <button type="button" className="text-sm text-rose" onClick={() => setConfirm(true)}>
                Supprimer
              </button>
            )}
          </div>
        </div>
      )}
    </li>
  )
}
