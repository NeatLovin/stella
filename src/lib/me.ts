import type { ReasonAuthor } from './api'

// Qui tient ce téléphone : lui ou elle. Il n'y a qu'un compte pour deux, donc chaque appareil
// le retient pour lui (appris au premier envoi de dédicace, ou en répondant à la carte).
const KEY = 'stella.me'

export function readMe(): ReasonAuthor | null {
  try {
    const v = localStorage.getItem(KEY)
    return v === 'him' || v === 'her' ? v : null
  } catch {
    return null
  }
}

export function writeMe(me: ReasonAuthor) {
  try {
    localStorage.setItem(KEY, me)
  } catch {
    // Navigation privée : tant pis, on redemandera
  }
}

export const otherOf = (a: ReasonAuthor): ReasonAuthor => (a === 'him' ? 'her' : 'him')
