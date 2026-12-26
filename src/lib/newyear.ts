import { differenceInCalendarDays } from 'date-fns'
import type { AdventDay, AdventState } from './advent'
import type { Dedication, Reason, ReasonAuthor, Settings, TimelineEvent } from './api'
import { parse, type ISODate } from './dates'
import { FLOWERS } from './flowers'

// Fin d'année : les vœux du calendrier se dévoilent le 31 décembre à 23 h (« juste avant minuit »),
// puis compte à rebours et feu d'artifice à minuit. Et le récap « Notre année ».

/** Les vœux scellés se lisent à partir du 31 décembre, 23 h */
export const wishRevealAt = (year: number) => new Date(year, 11, 31, 23, 0, 0)
export const newYearAt = (year: number) => new Date(year + 1, 0, 1, 0, 0, 0)
export const isWishRevealed = (year: number, now: Date = new Date()) => now >= wishRevealAt(year)

/** Année qui se termine : en décembre, l'année en cours ; ensuite, la précédente */
export const endingYear = (today: ISODate) => {
  const [y, m] = today.split('-').map(Number)
  return m === 12 ? y : y - 1
}

/**
 * Période de la carte de fin d'année sur l'accueil :
 * 'eve' le 31 décembre, 'new' du 1er au 7 janvier, 'archive' ensuite (jusqu'à fin novembre), sinon null.
 */
export function yearEndPhase(today: ISODate): 'eve' | 'new' | 'archive' | null {
  const [, m, d] = today.split('-').map(Number)
  if (m === 12) return d === 31 ? 'eve' : null
  if (m === 1 && d <= 7) return 'new'
  return 'archive'
}

/** « 5 h 12 », « 42 min », « 18 s » */
export function untilLabel(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  if (h > 0) return `${h} h ${String(m).padStart(2, '0')}`
  if (m > 0) return `${m} min`
  return `${s} s`
}

/** « 00:42:17 » */
export function clock(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000))
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(Math.floor(s / 3600))}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`
}

/** Les deux vœux d'une case : stockés ensemble (JSON) dans la réponse. Ancien format = texte seul, écrit par elle. */
export type Wishes = Partial<Record<ReasonAuthor, string>>
export function parseWishes(raw?: string | null): Wishes {
  if (!raw) return {}
  if (raw.trim().startsWith('{')) {
    try {
      const o = JSON.parse(raw) as Wishes
      if (o && typeof o === 'object') return { her: o.her || undefined, him: o.him || undefined }
    } catch {
      // pas du JSON : ancien format
    }
  }
  return { her: raw }
}

// ---------- Récap « Notre année » ----------

export interface RecapInput {
  year: number
  settings: Settings
  reasons: Reason[]
  timeline: TimelineEvent[]
  dedications: Dedication[]
  adventDays: AdventDay[]
  adventState: AdventState[]
}

export interface RecapStats {
  year: number
  /** Premier souvenir de l'année (la rencontre) */
  first: TimelineEvent | null
  daysSinceFirst: number
  /** N-ième jour ensemble au 31 décembre */
  daysTogether: number
  memories: TimelineEvent[]
  highlights: TimelineEvent[]
  reasons: { total: number; him: number; her: number; firstHim: Reason | null; firstHer: Reason | null }
  words: number
  advent: { opened: number; total: number; couponsUsed: number; couponsLeft: number; wishes: number }
  songs: number
  flowers: string[]
}

const words = (s: string) => (s.match(/[\p{L}\p{N}'’-]+/gu) ?? []).length

export function recapStats(input: RecapInput): RecapStats {
  const { year, settings, adventDays, adventState } = input
  const inYear = (iso: string | null | undefined) => !!iso && iso.slice(0, 4) === String(year)
  const end = `${year}-12-31`

  const memories = input.timeline.filter((e) => inYear(e.date_start)).sort((a, b) => a.date_start.localeCompare(b.date_start))
  const first = memories[0] ?? null
  // Les raisons arrivent déjà dans l'ordre d'ajout
  const reasons = input.reasons.filter((r) => !r.created_at || inYear(r.created_at))
  const byAuthor = (a: ReasonAuthor) => reasons.filter((r) => r.author === a)

  const stateOf = (date: string) => adventState.find((s) => s.date === date)
  const coupons = adventDays.filter((d) => d.kind === 'bon' && stateOf(d.date)?.opened_at)
  const wishDay = adventDays.find((d) => d.kind === 'voeu')
  const wishes = parseWishes(wishDay ? stateOf(wishDay.date)?.answer : null)

  const texts = [
    ...reasons.map((r) => r.text),
    ...memories.map((e) => e.description),
    ...adventDays.map((d) => d.body),
    ...input.dedications.filter((d) => inYear(d.created_at)).map((d) => d.message),
    settings.welcome,
    settings.flower_message,
    settings.glaieul_message,
    settings.lily_message,
    settings.giverny_message,
    wishes.her ?? '',
    wishes.him ?? '',
  ]

  return {
    year,
    first,
    daysSinceFirst: first ? differenceInCalendarDays(parse(end), parse(first.date_start)) : 0,
    daysTogether: settings.couple_start <= end ? differenceInCalendarDays(parse(end), parse(settings.couple_start)) + 1 : 0,
    memories,
    highlights: memories.filter((e) => e.highlight),
    reasons: {
      total: reasons.length,
      him: byAuthor('him').length,
      her: byAuthor('her').length,
      firstHim: byAuthor('him')[0] ?? null,
      firstHer: byAuthor('her')[0] ?? null,
    },
    words: texts.reduce((n, t) => n + words(t ?? ''), 0),
    advent: {
      opened: adventDays.filter((d) => stateOf(d.date)?.opened_at).length,
      total: adventDays.length,
      couponsUsed: coupons.filter((d) => stateOf(d.date)?.used_at).length,
      couponsLeft: coupons.filter((d) => !stateOf(d.date)?.used_at).length,
      wishes: (wishes.her ? 1 : 0) + (wishes.him ? 1 : 0),
    },
    songs: memories.filter((e) => e.song_url).length + input.dedications.filter((d) => inYear(d.created_at)).length,
    flowers: FLOWERS.filter((f) => !f.since || f.since <= end).map((f) => f.name),
  }
}

/** Le récap s'ouvre une fois tout seul : retenu par appareil */
export const recapSeenKey = (year: number) => `stella.recap.${year}`
export const recapSeen = (year: number) => {
  try {
    return localStorage.getItem(recapSeenKey(year)) === '1'
  } catch {
    return true
  }
}
