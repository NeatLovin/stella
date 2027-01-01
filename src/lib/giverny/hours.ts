// Les heures du jardin (à part, sans three.js : l'interface s'en sert avant que le jardin soit chargé).

export type MoodId = 'matin' | 'jour' | 'soir' | 'nuit'

/** Dans l'ordre du bouton : on part de l'après-midi, puis la journée avance */
export const MOODS: { id: MoodId; label: string }[] = [
  { id: 'jour', label: 'L’après-midi' },
  { id: 'soir', label: 'Le coucher du soleil' },
  { id: 'nuit', label: 'La nuit étoilée' },
  { id: 'matin', label: 'La brume du matin' },
]

const KEY = 'stella.gardenMood'

/** L'heure choisie la dernière fois, ou null si le bouton n'a jamais servi */
export function readMood(): MoodId | null {
  try {
    const v = localStorage.getItem(KEY)
    return MOODS.find((m) => m.id === v)?.id ?? null
  } catch {
    return null
  }
}

export function saveMood(id: MoodId) {
  try {
    localStorage.setItem(KEY, id)
  } catch {
    // stockage indisponible : l'heure revient à l'après-midi la prochaine fois
  }
}

export const nextMood = (id: MoodId): MoodId => MOODS[(MOODS.findIndex((m) => m.id === id) + 1) % MOODS.length].id
