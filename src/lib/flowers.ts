import { todayISO, type ISODate } from './dates'

// Collection de fleurs cachées. Une fleur apparaît dans « Nos fleurs » à partir de sa date
// (null = dès le début). Pour en ajouter une : une entrée ici + son composant dans pages/Flowers.tsx.

export type FlowerId = 'jetaime' | 'glaieul' | 'lys'

export interface Flower {
  id: FlowerId
  name: string
  blurb: string
  emoji: string
  /** Teinte CSS pour passer l'emoji en bleu électrique */
  tint: string
  since: ISODate | null
}

export const FLOWERS: Flower[] = [
  { id: 'jetaime', name: 'La fleur « je t’aime »', blurb: '22 186 « je t’aime », dans 117 langues', emoji: '🌹', tint: 'hue-rotate(225deg) saturate(1.6)', since: null },
  { id: 'glaieul', name: 'Le glaïeul', blurb: 'Ta fleur préférée, faite de toutes mes raisons', emoji: '🌷', tint: 'hue-rotate(215deg) saturate(1.6)', since: '2026-12-22' },
  { id: 'lys', name: 'Le lys bleu', blurb: 'Une de tes fleurs préférées', emoji: '🪷', tint: 'hue-rotate(200deg) saturate(1.5)', since: '2027-01-30' },
]

export const isBloomed = (f: Flower, today: ISODate = todayISO()) => !f.since || today >= f.since
