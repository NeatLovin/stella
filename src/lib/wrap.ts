import type { BucketItem, Dedication, Reason, ReasonAuthor, TimelineEvent } from './api'
import { parseSpotify, spotifyOpenUrl } from './spotify'

// Le « Wrap » de l'année : ce qu'on tire des données pour raconter l'année en stories.
// Tout est calculé ici (fonctions pures, testées), les stories ne font que l'afficher.

const inYear = (year: number) => (iso: string | null | undefined) => !!iso && iso.slice(0, 4) === String(year)

/** Nos premières fois : les souvenirs dont le titre commence par « Premier / Première », sinon ceux gravés d'une étoile */
export function firstTimes(memories: TimelineEvent[], max = 5): TimelineEvent[] {
  const firsts = memories.filter((e) => /^\s*(le |la |notre |nos )?premi(er|ère|ere)s?\b/i.test(e.title))
  const list = firsts.length >= 2 ? firsts : memories.filter((e) => e.highlight)
  return list.slice(0, max)
}

export interface MonthMemory {
  /** 0 = janvier */
  month: number
  event: TimelineEvent
  count: number
}

/** Un souvenir par mois : celui gravé d'une étoile s'il y en a, sinon celui qui a une photo, sinon le premier */
export function monthByMonth(memories: TimelineEvent[]): MonthMemory[] {
  const byMonth = new Map<number, TimelineEvent[]>()
  for (const e of memories) {
    const m = Number(e.date_start.slice(5, 7)) - 1
    byMonth.set(m, [...(byMonth.get(m) ?? []), e])
  }
  return [...byMonth.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([month, list]) => ({
      month,
      count: list.length,
      event: list.find((e) => e.highlight && e.image_path) ?? list.find((e) => e.highlight) ?? list.find((e) => e.image_path) ?? list[0],
    }))
}

/** Avant / après : le premier et le dernier souvenir de l'année qui ont une photo */
export function beforeAfter(memories: TimelineEvent[]): [TimelineEvent, TimelineEvent] | null {
  const withPhoto = memories.filter((e) => e.image_path)
  if (withPhoto.length < 2) return null
  return [withPhoto[0], withPhoto[withPhoto.length - 1]]
}

const STOP = new Set(
  `parce quand avec dans pour tout toute tous toutes comme plus fait faire être avoir mais cette elle elles sont très même aussi alors encore
  quoi qu'il quelle quel quels quelles leur leurs nous vous ils lui moi toi tes mes ton mon ta ma son sa ses notre nos votre vos
  c'est cest j'ai jai m'as tu as est était sera avais avait suis es était étais fais fait faites peux peut veux veut vais va
  rien sans sous sur chez entre vers depuis pendant après avant ainsi donc puis bien beaucoup trop peu juste vraiment
  celle celui ceux celles ceci cela ça elle-même toi-même chaque autre autres une des les aux ces qui que dont où
  jamais toujours souvent parfois déjà moment fois jour jours chose choses`.split(/\s+/),
)

/** Le mot qui revient le plus dans le bocal (hors petits mots et prénoms) */
export function topWord(texts: string[], exclude: string[] = []): { word: string; count: number } | null {
  const skip = new Set(exclude.map((w) => w.toLowerCase()))
  const counts = new Map<string, number>()
  for (const t of texts) {
    for (const m of t.toLowerCase().matchAll(/[a-zàâäçéèêëîïôöùûüÿœæ]+/g)) {
      const w = m[0]
      if (w.length < 4 || STOP.has(w) || skip.has(w)) continue
      counts.set(w, (counts.get(w) ?? 0) + 1)
    }
  }
  let best: { word: string; count: number } | null = null
  for (const [word, count] of counts) if (count > 1 && (!best || count > best.count)) best = { word, count }
  return best
}

/** « Le son de notre année » : celui choisi dans les réglages, sinon le morceau qui revient le plus */
export function songOfYear(chosen: string | null | undefined, memories: TimelineEvent[], dedications: Dedication[]): string | null {
  const pick = parseSpotify(chosen)
  if (pick) return spotifyOpenUrl(pick)
  const counts = new Map<string, number>()
  for (const url of [...memories.map((e) => e.song_url), ...dedications.map((d) => d.song_url)]) {
    const ref = parseSpotify(url)
    if (ref?.kind !== 'track') continue
    const key = spotifyOpenUrl(ref)
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  let best: string | null = null
  let n = 0
  for (const [k, c] of counts) if (c > n) [best, n] = [k, c]
  return best
}

/** Projets faits dans l'année (dans l'ordre) et ce qui reste à faire */
export function projectsOfYear(items: BucketItem[], year: number) {
  const y = inYear(year)
  return {
    done: items.filter((i) => y(i.done_at)).sort((a, b) => (a.done_at ?? '').localeCompare(b.done_at ?? '')),
    left: items.filter((i) => !i.done_at).length,
  }
}

export interface WhoRound {
  text: string
  author: ReasonAuthor
}

/** « Qui a écrit ça ? » : quelques raisons courtes, en mélangeant les deux auteurs (tirage stable pour l'année) */
export function whoWroteRounds(reasons: Reason[], year: number, n = 3): WhoRound[] {
  const short = reasons.filter((r) => r.text.length <= 140)
  const pool = (a: ReasonAuthor) => short.filter((r) => r.author === a)
  let seed = year * 7919
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  const take = (list: Reason[]) => (list.length ? list.splice(Math.floor(rnd() * list.length), 1)[0] : null)
  const him = pool('him')
  const her = pool('her')
  const out: WhoRound[] = []
  for (let i = 0; i < n; i++) {
    const r = (i % 2 === 0 ? take(him) ?? take(her) : take(her) ?? take(him)) ?? null
    if (r) out.push({ text: r.text, author: r.author })
  }
  // l'ordre ne doit pas trahir la réponse
  return out.sort(() => rnd() - 0.5)
}

/** Réaction après « Devine le chiffre » */
export function guessVerdict(guess: number, truth: number): string {
  const d = Math.abs(guess - truth)
  if (d === 0) return 'Pile poil. Impressionnant ✦'
  if (d <= Math.max(2, truth * 0.05)) return `À ${d} près, presque parfait !`
  return guess < truth ? 'C’était encore plus que ça !' : 'Un peu moins que ça, en vrai !'
}
