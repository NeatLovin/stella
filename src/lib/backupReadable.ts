import { FLOWERS, GARDEN_OPENS, isSecretDate, type FlowerId } from './flowers'
import { formatLong, formatRange } from './dates'
import { isWishRevealed, parseWishes, type Wishes } from './newyear'

// Version « à lire » de la sauvegarde : des fichiers texte qu'on ouvre sur n'importe quel téléphone,
// sans devoir fouiller dans les JSON. Les données brutes restent dans data/.

type Row = Record<string, unknown>
type Tables = Record<string, unknown[]>

const s = (v: unknown) => (typeof v === 'string' ? v : v == null ? '' : String(v))
const rows = (data: Tables, t: string) => (data[t] ?? []) as Row[]
const day = (v: unknown) => (s(v) ? formatLong(s(v).slice(0, 10)) : '')
const rule = (title: string) => `${title}\n${'─'.repeat(Math.min(48, title.length))}\n`
const block = (txt: string) => txt.trim() || '(vide)'

const FLOWER_KEY: Record<FlowerId, string> = {
  jetaime: 'flower_message',
  glaieul: 'glaieul_message',
  lys: 'lily_message',
  nymphea: 'nymphea_message',
}

const MILESTONE_LABEL = (key: string) => {
  const m = /^(days|months|years)-(\d+)$/.exec(key)
  if (!m) return key
  const n = +m[2]
  return m[1] === 'months' ? `${n} mois` : m[1] === 'years' ? `${n} an${n > 1 ? 's' : ''}` : `${n} jours`
}
const MILESTONE_ORDER = (key: string) => {
  const m = /^(days|months|years)-(\d+)$/.exec(key)
  return m ? +m[2] * (m[1] === 'years' ? 365 : m[1] === 'months' ? 30.4 : 1) : Infinity
}

const SEALED = (revealYear: number) => `(scellé jusqu’au 31 décembre ${revealYear} à 23 h)`
const REVIEW: Record<string, string> = { oui: 'réalisé ✦', partiel: 'en partie', non: 'pas encore' }

export function readableFiles(data: Tables, now: Date = new Date()): Record<string, string> {
  const settings = Object.fromEntries(rows(data, 'settings').map((r) => [s(r.key), s(r.value)]))
  const who = (a: unknown) => (a === 'her' ? settings.her_name || 'Elle' : settings.his_name || 'Lui')
  const out: Record<string, string> = {}

  // Fleurs : nom, date d'éclosion et message de chaque carte
  out['fleurs.txt'] =
    rule('Nos fleurs') +
    '\n' +
    FLOWERS.map((f) => {
      const date = !f.since ? 'dès le début' : isSecretDate(f) ? 'pas encore décidée' : formatLong(f.since)
      return `${f.emoji} ${f.name}\n${f.blurb}\nÉclosion : ${date}\n\n${block(settings[FLOWER_KEY[f.id]] ?? '')}`
    }).join('\n\n\n')

  // Mots : accueil, porte de Giverny, messages des étapes
  const milestones = rows(data, 'milestone_messages')
  out['mots.txt'] = [
    rule('Mot d’accueil') + '\n' + block(settings.welcome ?? ''),
    rule(`Le jardin de Giverny (ouvert le ${formatLong(GARDEN_OPENS)}) : le mot sur la porte`) + '\n' + block(settings.giverny_message ?? ''),
    milestones.length
      ? rule('Messages des étapes') +
        '\n' +
        milestones
          .sort((a, b) => MILESTONE_ORDER(s(a.key)) - MILESTONE_ORDER(s(b.key)))
          .map((m) => `• ${MILESTONE_LABEL(s(m.key))}\n${block(s(m.message))}`)
          .join('\n\n')
      : '',
  ]
    .filter(Boolean)
    .join('\n\n\n')

  // Calendrier de l'Avent, avec ce qui a été ouvert et répondu
  const state = Object.fromEntries(rows(data, 'advent_state').map((r) => [s(r.date), r]))
  out['calendrier-avent.txt'] =
    rule('Calendrier de l’Avent') +
    '\n' +
    rows(data, 'advent_days')
      .sort((a, b) => s(a.date).localeCompare(s(b.date)))
      .map((d) => {
        const st = state[s(d.date)]
        const extra = Object.entries((d.extra ?? {}) as Row)
          .filter(([, v]) => typeof v === 'string' || typeof v === 'number')
          .map(([k, v]) => `${k} : ${s(v)}`)
        const lines = [
          `${day(d.date)} · ${s(d.kind)} · ${s(d.title)}`,
          '',
          block(s(d.body)),
          ...(extra.length ? ['', ...extra] : []),
          ...(st?.opened_at ? ['', `Ouvert le ${day(st.opened_at)}`] : []),
          ...(st?.answer ? [d.kind === 'voeu' ? 'Réponse : voir voeux.txt' : `Réponse : ${s(st.answer)}`] : []),
        ]
        return lines.join('\n')
      })
      .join('\n\n\n')

  // Nos vœux, par année : ceux du calendrier de l'Avent (pour l'année suivante), puis ceux scellés en relisant les précédents
  const wishes = new Map<number, { wishes: Wishes; reviews: Partial<Record<'her' | 'him', string>> }>()
  const wishYear = (y: number) => wishes.get(y) ?? wishes.set(y, { wishes: {}, reviews: {} }).get(y)!
  for (const d of rows(data, 'advent_days').filter((x) => x.kind === 'voeu'))
    Object.assign(wishYear(Number(s(d.date).slice(0, 4)) + 1).wishes, parseWishes(s(state[s(d.date)]?.answer)))
  for (const w of rows(data, 'year_wishes')) {
    const a = w.author === 'her' ? 'her' : 'him'
    const y = wishYear(Number(w.year))
    if (w.wish) y.wishes[a] = s(w.wish)
    if (w.review) y.reviews[a] = s(w.review)
  }
  out['voeux.txt'] =
    rule('Nos vœux') +
    '\n' +
    ([...wishes.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([year, y]) => {
        const lines = (['her', 'him'] as const)
          .filter((a) => y.wishes[a])
          .map((a) => {
            const review = y.reviews[a] ? `\nUn an après : ${REVIEW[y.reviews[a]] ?? y.reviews[a]}` : ''
            // un vœu encore scellé ne se lit pas ici non plus
            return `${who(a)}\n${isWishRevealed(year - 1, now) ? block(s(y.wishes[a])) : SEALED(year - 1)}${review}`
          })
        return lines.length ? `Pour ${year}\n\n${lines.join('\n\n')}` : ''
      })
      .filter(Boolean)
      .join('\n\n\n') || '(aucun vœu pour l’instant)')

  // Le Wrap « Notre année » : ce qui est écrit ou choisi (le reste des stories est calculé depuis les données)
  out['wrap.txt'] =
    rule('Le Wrap « Notre année »') +
    `\nLe son de l’année : ${settings.wrap_song || '(le plus dédié)'}\n\n` +
    rule('Le mot de fin') +
    '\n' +
    block(settings.recap_message ?? '')

  // Bocal
  const reasons = rows(data, 'reasons').sort((a, b) => s(a.created_at).localeCompare(s(b.created_at)))
  out['bocal.txt'] =
    rule(`Le bocal (${reasons.length} raisons)`) +
    '\n' +
    reasons.map((r) => `${r.favorite ? '★' : '•'} ${s(r.text)}  (${who(r.author)}, ${day(r.created_at)})`).join('\n')

  // Souvenirs
  out['souvenirs.txt'] =
    rule('Nos souvenirs') +
    '\n' +
    rows(data, 'timeline_events')
      .sort((a, b) => s(a.date_start).localeCompare(s(b.date_start)))
      .map((e) =>
        [
          `${s(e.icon)} ${formatRange(s(e.date_start), s(e.date_end) || null)} · ${s(e.title)}${e.highlight ? ' ★' : ''}`,
          s(e.description).trim(),
          e.song_url ? `Musique : ${s(e.song_url)}` : '',
          e.image_path ? `Photo : fichiers/${s(e.image_path)}` : '',
        ]
          .filter(Boolean)
          .join('\n'),
      )
      .join('\n\n')

  // Photos de l'accueil
  out['photos.txt'] =
    rule('Photos de l’accueil') +
    '\n' +
    rows(data, 'photos')
      .map((p) => `• fichiers/${s(p.image_path)}${p.caption ? ` : ${s(p.caption)}` : ''}  (${day(p.created_at)})`)
      .join('\n')

  // Dédicaces
  out['dedicaces.txt'] =
    rule('Dédicaces') +
    '\n' +
    rows(data, 'dedications')
      .sort((a, b) => s(a.created_at).localeCompare(s(b.created_at)))
      .map((d) => `${day(d.created_at)} · de ${who(d.author)}\n${s(d.song_url)}${s(d.message).trim() ? `\n${s(d.message).trim()}` : ''}`)
      .join('\n\n')

  // Wishlist
  out['wishlist.txt'] =
    rule('Wishlist') +
    '\n' +
    rows(data, 'wishlist_items')
      .map((w) => `${w.offered ? '✓' : '•'} ${s(w.name)}${w.url ? `\n  ${s(w.url)}` : ''}`)
      .join('\n')

  // Nos projets
  const cat: Record<string, string> = { voyage: '🌍', sortie: '🌙', maison: '🏠', defi: '🎯' }
  const bucket = rows(data, 'bucket_list').sort((a, b) => s(a.created_at).localeCompare(s(b.created_at)))
  out['projets.txt'] =
    rule('Nos projets') +
    '\n' +
    bucket
      .map((b) => `${b.done_at ? '✓' : '•'} ${cat[s(b.category)] ?? ''} ${s(b.title)}  (${who(b.author)}${b.done_at ? `, fait le ${day(b.done_at)}` : ''})`)
      .join('\n')

  // Ciné
  const films = rows(data, 'films')
  out['films.txt'] =
    rule('Ciné') +
    '\n' +
    rows(data, 'film_categories')
      .sort((a, b) => Number(a.position) - Number(b.position))
      .map((c) => {
        const list = films
          .filter((f) => f.category_id === c.id)
          .sort((a, b) => Number(a.position) - Number(b.position))
          .map((f) => `  • ${s(f.title)}${f.year ? ` (${s(f.year)})` : ''}`)
        return `${s(c.emoji)} ${s(c.name)}${s(c.blurb) ? ` · ${s(c.blurb)}` : ''}\n${list.join('\n') || '  (vide)'}`
      })
      .join('\n\n')

  return out
}

/** Réglages propres à cet appareil (visites du jardin, volume, onglets vus…) */
export function deviceSettings(): Record<string, string> {
  const out: Record<string, string> = {}
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (k?.startsWith('stella.')) out[k] = localStorage.getItem(k) ?? ''
    }
  } catch {
    // Stockage indisponible (navigation privée)
  }
  return out
}
