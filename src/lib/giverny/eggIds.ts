// Les surprises cachées dans la maison (à part, sans three.js : l'interface s'en sert aussi).

export type EggId = 'deny' | 'jude' | 'pc' | 'vinyle' | 'bolide' | 'berline'

/** Le mot qui s'affiche quand on regarde l'objet de près */
export const EGGS: { id: EggId; text: string }[] = [
  { id: 'deny', text: 'Deny monte la garde. Il t’a vue entrer.' },
  { id: 'jude', text: 'Jude est au coin. On sait tous qui l’a mis là.' },
  { id: 'pc', text: 'Une partie en cours… et c’est encore toi qui décores.' },
  { id: 'vinyle', text: 'Ton artiste préféré tourne en boucle. Même Monet bouge la tête.' },
  { id: 'bolide', text: 'Du rouge, évidemment. Forza !' },
  { id: 'berline', text: 'Ta voiture a eu droit à la meilleure place.' },
]

const KEY = 'stella.eggs'

export function readEggs(): EggId[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown
    return Array.isArray(v) ? EGGS.map((e) => e.id).filter((id) => v.includes(id)) : []
  } catch {
    return []
  }
}

/** Ajoute une surprise trouvée et rend la liste à jour */
export function foundEgg(id: EggId): EggId[] {
  const list = [...new Set([...readEggs(), id])]
  try {
    localStorage.setItem(KEY, JSON.stringify(list))
  } catch {
    // stockage indisponible : le compteur repart de zéro la prochaine fois
  }
  return list
}
