import { api, type ReasonAuthor, type WishReview } from './api'
import { parseWishes, type Wishes } from './newyear'

// Les vœux d'une année : dans la table year_wishes, ou à défaut dans la case « vœu »
// du calendrier de l'Avent du décembre précédent (les vœux pour 2027 ont été scellés en décembre 2026).

export interface YearWishes {
  wishes: Wishes
  reviews: Partial<Record<ReasonAuthor, WishReview | null>>
}

export async function wishesFor(year: number): Promise<YearWishes> {
  const rows = await api.getYearWishes(year).catch(() => [])
  const wishes: Wishes = {}
  const reviews: YearWishes['reviews'] = {}
  for (const r of rows) {
    if (r.wish) wishes[r.author] = r.wish
    reviews[r.author] = r.review
  }
  if (!wishes.her && !wishes.him) {
    const [days, state] = await Promise.all([api.getAdventDays(year - 1), api.getAdventState(year - 1)]).catch(() => [[], []] as const)
    const day = days.find((d) => d.kind === 'voeu')
    Object.assign(wishes, parseWishes(day ? state.find((s) => s.date === day.date)?.answer : null))
  }
  return { wishes, reviews }
}
