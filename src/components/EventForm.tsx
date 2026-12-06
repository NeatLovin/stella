import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { api, type TimelineEvent, type TimelineInput } from '../lib/api'
import { todayISO } from '../lib/dates'
import { compressImage } from '../lib/image'
import { IconImage } from './icons'

// Quelques icônes toutes prêtes ; on peut aussi taper n'importe quel emoji
const ICONS = ['✨', '💙', '🌟', '🎉', '🍽️', '🎬', '🚗', '✈️', '🏖️', '🎂', '🎄', '⛸️', '🏠', '🎮', '📸', '🌙']

/** Ajouter un souvenir à la constellation, ou modifier / supprimer un souvenir existant */
export function EventForm({
  event,
  imageSrc,
  onDone,
  onCancel,
}: {
  event?: TimelineEvent
  /** URL signée de la photo actuelle (modification) */
  imageSrc?: string
  /** Appelé après l'enregistrement, avec l'id du souvenir (null s'il a été supprimé) */
  onDone: (id: string | null) => void
  onCancel: () => void
}) {
  const [title, setTitle] = useState(event?.title ?? '')
  const [dateStart, setDateStart] = useState(event?.date_start ?? todayISO())
  const [multi, setMulti] = useState(Boolean(event?.date_end))
  const [dateEnd, setDateEnd] = useState(event?.date_end ?? '')
  const [description, setDescription] = useState(event?.description ?? '')
  const [icon, setIcon] = useState(event?.icon ?? '✨')
  const [highlight, setHighlight] = useState(event?.highlight ?? false)
  const [file, setFile] = useState<File | null>(null)
  const [removePhoto, setRemovePhoto] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const filePreview = useMemo(() => (file ? URL.createObjectURL(file) : null), [file])
  useEffect(() => () => void (filePreview && URL.revokeObjectURL(filePreview)), [filePreview])
  const preview = removePhoto ? null : (filePreview ?? imageSrc ?? null)

  const endInvalid = multi && Boolean(dateEnd) && dateEnd < dateStart

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!title.trim() || !dateStart || endInvalid) return
    setBusy(true)
    setError(null)
    try {
      let image_path = event?.image_path ?? null
      const old = image_path
      if (file) image_path = await api.uploadImage(await compressImage(file), 'timeline')
      else if (removePhoto) image_path = null
      const input: TimelineInput = {
        title: title.trim(),
        date_start: dateStart,
        date_end: multi && dateEnd && dateEnd !== dateStart ? dateEnd : null,
        description: description.trim(),
        icon: icon.trim() || '✨',
        highlight,
        image_path,
      }
      let id: string
      if (event) {
        await api.updateEvent(event.id, input)
        id = event.id
        // L'ancienne photo ne sert plus
        if (old && old !== image_path) await api.deleteImage(old).catch(() => {})
      } else {
        id = (await api.addEvent(input)).id
      }
      onDone(id)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!event) return
    setBusy(true)
    try {
      await api.deleteEvent(event)
      onDone(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <h2 className="font-display text-3xl font-medium">{event ? 'Modifier le souvenir' : 'Nouveau souvenir'}</h2>

      <label className="block">
        <span className="mb-1.5 block text-sm text-mist">Titre</span>
        <input
          className="field"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          required
          maxLength={80}
          placeholder="Notre soirée au…"
          data-autofocus
        />
      </label>

      <div className="space-y-3">
        <label className="block">
          <span className="mb-1.5 block text-sm text-mist">{multi ? 'Du' : 'Date'}</span>
          <input className="field" type="date" value={dateStart} onChange={(e) => setDateStart(e.target.value)} required />
        </label>
        {multi && (
          <label className="block">
            <span className="mb-1.5 block text-sm text-mist">Au</span>
            <input
              className="field"
              type="date"
              value={dateEnd}
              min={dateStart}
              onChange={(e) => setDateEnd(e.target.value)}
              aria-invalid={endInvalid}
            />
          </label>
        )}
        <label className="flex cursor-pointer items-center gap-2.5 text-sm text-mist">
          <input type="checkbox" className="h-4 w-4 accent-glow" checked={multi} onChange={(e) => setMulti(e.target.checked)} />
          Sur plusieurs jours
        </label>
        {endInvalid && <p className="text-sm text-rose">La date de fin doit venir après le début.</p>}
      </div>

      <div>
        <span className="mb-1.5 block text-sm text-mist">Icône</span>
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Icône">
          {ICONS.map((ic) => (
            <button
              key={ic}
              type="button"
              role="radio"
              aria-checked={icon === ic}
              onClick={() => setIcon(ic)}
              className={`press flex h-10 w-10 items-center justify-center rounded-xl text-xl transition-colors ${
                icon === ic ? 'bg-glow/25 ring-2 ring-glow' : 'bg-white/[0.04] hover:bg-white/[0.08]'
              }`}
            >
              {ic}
            </button>
          ))}
          <input
            className="field !h-10 !w-16 !px-2 text-center text-xl"
            value={ICONS.includes(icon) ? '' : icon}
            onChange={(e) => setIcon(e.target.value)}
            maxLength={8}
            placeholder="…"
            aria-label="Autre emoji"
          />
        </div>
      </div>

      <label className="block">
        <span className="mb-1.5 block text-sm text-mist">Le souvenir (facultatif)</span>
        <textarea
          className="field min-h-[8rem] resize-y leading-relaxed"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          maxLength={3000}
          placeholder="Raconte ce moment : ce qu'on a fait, ce qui t'a fait rire, ce que tu veux garder…"
        />
      </label>

      <div>
        <span className="mb-1.5 block text-sm text-mist">Photo (facultatif)</span>
        <div className="flex items-center gap-4">
          <div className="h-24 w-24 shrink-0 overflow-hidden rounded-xl border border-glow/20 bg-dusk/60">
            {preview ? (
              <img decoding="async" src={preview} alt="Aperçu" className="h-full w-full object-cover" />
            ) : (
              <div className="flex h-full items-center justify-center text-mist/60">
                <IconImage />
              </div>
            )}
          </div>
          <div className="flex flex-col items-start gap-2">
            <label className="btn-ghost cursor-pointer">
              {preview ? 'Changer la photo' : 'Choisir une photo'}
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (f) {
                    setFile(f)
                    setRemovePhoto(false)
                  }
                  e.target.value = ''
                }}
              />
            </label>
            {preview && (
              <button
                type="button"
                className="text-sm text-mist underline underline-offset-4"
                onClick={() => {
                  setFile(null)
                  setRemovePhoto(true)
                }}
              >
                Retirer la photo
              </button>
            )}
          </div>
        </div>
      </div>

      <label className="flex cursor-pointer items-start gap-2.5">
        <input type="checkbox" className="mt-1 h-4 w-4 accent-glow" checked={highlight} onChange={(e) => setHighlight(e.target.checked)} />
        <span>
          <span className="block">Moment fort ✦</span>
          <span className="block text-sm text-mist">Son étoile brille plus fort dans la constellation.</span>
        </span>
      </label>

      {error && (
        <p role="alert" className="text-sm text-rose">
          Enregistrement impossible : {error}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3 pt-2">
        <button type="submit" className="btn-primary" disabled={busy || !title.trim() || !dateStart || endInvalid}>
          {busy ? 'Enregistrement…' : event ? 'Enregistrer' : 'Ajouter à la constellation'}
        </button>
        <button type="button" className="btn-ghost" onClick={onCancel} disabled={busy}>
          Annuler
        </button>
      </div>

      {event && (
        <div className="border-t border-glow/10 pt-4">
          {confirmDelete ? (
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-sm text-mist">Supprimer « {event.title} » ?</span>
              <button
                type="button"
                className="rounded-full bg-rose/90 px-4 py-2 text-sm font-medium text-night"
                onClick={remove}
                disabled={busy}
              >
                Supprimer
              </button>
              <button type="button" className="text-sm text-mist underline underline-offset-4" onClick={() => setConfirmDelete(false)}>
                Garder
              </button>
            </div>
          ) : (
            <button type="button" className="text-sm text-rose" onClick={() => setConfirmDelete(true)}>
              Supprimer ce souvenir
            </button>
          )}
        </div>
      )}
    </form>
  )
}
