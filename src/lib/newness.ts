import { useEffect, useRef, useState } from 'react'
import { api } from './api'
import { readMe } from './me'

// Pastille de nouveauté sur les onglets : quand l'autre ajoute quelque chose (une raison dans le bocal,
// un souvenir, un vœu, un film, un projet), un point doré s'allume sur l'onglet jusqu'à ce qu'on aille voir.
// Chaque appareil retient les éléments qu'il a déjà vus (localStorage) : pas besoin de changer la base.

export type Section = 'timeline' | 'bocal' | 'wishlist' | 'cine' | 'projets'
export const SECTION_OF_PATH: Record<string, Section> = {
  '/timeline': 'timeline',
  '/bocal': 'bocal',
  '/wishlist': 'wishlist',
  '/cine': 'cine',
  '/projets': 'projets',
}

const FETCH: Record<Section, () => Promise<string[]>> = {
  timeline: () => api.getTimeline().then((l) => l.map((e) => e.id)),
  // le bocal : seulement les raisons écrites par l'autre
  bocal: () =>
    api.getReasons().then((l) => {
      const me = readMe()
      return l.filter((r) => !me || r.author !== me).map((r) => r.id)
    }),
  wishlist: () => api.getWishlist().then((l) => l.map((w) => w.id)),
  cine: () => api.getFilms().then((l) => l.map((f) => f.id)),
  // nos projets : seulement les envies ajoutées par l'autre
  projets: () =>
    api.getBucket().then((l) => {
      const me = readMe()
      return l.filter((b) => !me || b.author !== me).map((b) => b.id)
    }),
}
const SECTIONS = Object.keys(FETCH) as Section[]
const key = (s: Section) => `stella.seen.${s}`

function readSeen(s: Section): Set<string> | null {
  try {
    const v = localStorage.getItem(key(s))
    return v ? new Set(JSON.parse(v) as string[]) : null
  } catch {
    return null
  }
}
function writeSeen(s: Section, ids: string[]) {
  try {
    localStorage.setItem(key(s), JSON.stringify(ids))
  } catch {
    /* navigation privée : tant pis */
  }
}

/** Y a-t-il du nouveau dans cette rubrique ? (la toute première fois, tout ce qui existe compte comme déjà vu) */
async function hasNew(s: Section): Promise<boolean> {
  const ids = await FETCH[s]()
  const seen = readSeen(s)
  if (!seen) {
    writeSeen(s, ids)
    return false
  }
  return ids.some((id) => !seen.has(id))
}

/** Tout ce qu'il y a dans cette rubrique est maintenant vu (y compris ce qu'on vient d'ajouter soi-même) */
async function markSeen(s: Section) {
  writeSeen(s, await FETCH[s]())
}

/** Pastilles des onglets, mises à jour à l'ouverture, au retour sur l'appli, et en quittant une rubrique */
export function useNewBadges(pathname: string): Record<Section, boolean> {
  const [badges, setBadges] = useState<Record<Section, boolean>>({ timeline: false, bocal: false, wishlist: false, cine: false, projets: false })
  const current = SECTION_OF_PATH[Object.keys(SECTION_OF_PATH).find((p) => pathname.startsWith(p)) ?? ''] as Section | undefined
  const currentRef = useRef(current)
  currentRef.current = current
  const last = useRef(0)

  useEffect(() => {
    const refresh = (force = false) => {
      if (!force && Date.now() - last.current < 45_000) return
      last.current = Date.now()
      Promise.all(SECTIONS.map((s) => (s === currentRef.current ? Promise.resolve(false) : hasNew(s).catch(() => false)))).then((r) =>
        setBadges(Object.fromEntries(SECTIONS.map((s, i) => [s, r[i]])) as Record<Section, boolean>),
      )
    }
    refresh(true)
    const onShow = () => document.visibilityState === 'visible' && refresh()
    document.addEventListener('visibilitychange', onShow)
    window.addEventListener('focus', onShow)
    const t = window.setInterval(() => refresh(), 120_000)
    return () => {
      document.removeEventListener('visibilitychange', onShow)
      window.removeEventListener('focus', onShow)
      clearInterval(t)
    }
  }, [])

  // en arrivant dans une rubrique : la pastille s'éteint ; en la quittant : ce qu'on y a ajouté compte comme vu
  useEffect(() => {
    if (!current) return
    setBadges((b) => (b[current] ? { ...b, [current]: false } : b))
    markSeen(current).catch(() => {})
    return () => {
      markSeen(current).catch(() => {})
    }
  }, [current])

  return badges
}
