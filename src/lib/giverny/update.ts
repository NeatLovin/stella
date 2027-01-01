// Pastille « Nouveau » sur la tuile du jardin (page « Nous ») : elle reste jusqu'à la prochaine visite.
// Pour la rallumer après une mise à jour du jardin, il suffit de changer cette version.
const GARDEN_VERSION = '2027-01-01'
const KEY = 'stella.seen.jardin'

export function gardenHasNews(): boolean {
  try {
    return localStorage.getItem(KEY) !== GARDEN_VERSION
  } catch {
    return false // stockage indisponible : mieux vaut pas de pastille qu'une pastille impossible à éteindre
  }
}

/** À appeler quand on est vraiment entré dans le jardin */
export function markGardenSeen() {
  try {
    localStorage.setItem(KEY, GARDEN_VERSION)
  } catch {
    // stockage indisponible
  }
}
