import { useSettings } from '../context'
import { isDecember } from '../lib/advent'
import { todayISO } from '../lib/dates'

/** Mode Noël des jeux (bonnets de Deny et Jude) : tout décembre, une fois le calendrier de l'Avent lancé */
export function useFestive(): boolean {
  const { advent_live } = useSettings()
  return advent_live && isDecember(todayISO())
}
