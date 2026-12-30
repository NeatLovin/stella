import { createClient, type Session } from '@supabase/supabase-js'
import type { Ovulation, Period } from './cycle'
import type { AdventDay, AdventState } from './advent'
import type { Film, FilmCategory, FilmInput } from './films'
import { isEmptyEntry, type SymptomEntry } from './symptoms'
import type { ISODate } from './dates'
import { createDemoApi } from './demo'

export interface Settings {
  her_name: string
  his_name: string
  couple_start: ISODate
  /** Mot d'accueil affiché après la connexion (paragraphes séparés par une ligne vide) */
  welcome: string
  /** Message de la carte de la fleur « je t'aime » (paragraphes séparés par une ligne vide) */
  flower_message: string
  /** Message de la carte du lys (paragraphes séparés par une ligne vide) */
  lily_message: string
  /** Message de la carte du glaïeul (paragraphes séparés par une ligne vide) */
  giverny_message: string
  glaieul_message: string
  /** Message de la carte du nymphéa (paragraphes séparés par une ligne vide) */
  nymphea_message: string
  /** Dernier mot du récap « Notre année » (paragraphes séparés par une ligne vide) */
  recap_message: string
  /** « Le son de notre année » dans le Wrap (lien Spotify), sinon le morceau qui revient le plus */
  wrap_song: string
  /** Notre playlist commune (lien Spotify) */
  wrap_playlist: string
  /** Calendrier de l'Avent visible (réglage « advent_live » = « oui ») ; caché tant qu'il n'est pas lancé */
  advent_live: boolean
}

export interface TimelineEvent {
  id: string
  date_start: ISODate
  date_end: ISODate | null
  title: string
  description: string
  icon: string
  highlight: boolean
  image_path: string | null
  /** Lien Spotify (morceau, album ou playlist) */
  song_url: string | null
}

/** Une chanson dédiée par l'un à l'autre */
export interface Dedication {
  id: string
  created_at: string
  author: ReasonAuthor
  song_url: string
  message: string
  /** Quand le destinataire l'a vue (null tant qu'elle attend) */
  seen_at: string | null
}

/** Ce qu'on saisit pour ajouter ou modifier un souvenir */
export type TimelineInput = Pick<TimelineEvent, 'date_start' | 'date_end' | 'title' | 'description' | 'icon' | 'highlight' | 'image_path'>

/** Qui a écrit la raison : lui (pour elle) ou elle (pour lui) */
export type ReasonAuthor = 'him' | 'her'

/** Liste d'activités à faire ensemble */
export type BucketCategory = 'voyage' | 'sortie' | 'maison' | 'defi'
export interface BucketItem {
  id: string
  title: string
  category: BucketCategory
  author: ReasonAuthor
  /** Date où on l'a fait (null : encore à faire) */
  done_at: string | null
  created_at: string
}

/** Vœux pour une année (un par personne), relus un an après */
export type WishReview = 'oui' | 'partiel' | 'non'
export interface YearWish {
  year: number
  author: ReasonAuthor
  wish: string
  review: WishReview | null
}

/** Cahier scanné : couverture, dos et pages dans l'ordre (p01, p02…) */
export interface Notebook {
  cover: string | null
  back: string | null
  pages: string[]
}

export interface Reason {
  id: string
  text: string
  favorite: boolean
  author: ReasonAuthor
  /** Date d'ajout (absente des raisons créées dans la démo) */
  created_at?: string
}

export interface Photo {
  id: string
  image_path: string
  caption: string | null
  created_at: string
}

export interface WishlistItem {
  id: string
  name: string
  url: string | null
  image_path: string | null
  created_at: string
  /** Déjà offert ou acheté : barré et rangé en bas de la liste */
  offered?: boolean
}

export type WishlistInput = { name: string; url: string | null; image_path: string | null }

export interface Api {
  getSession(): Promise<Session | null>
  onAuthChange(cb: (signedIn: boolean, event?: string) => void): () => void
  signIn(password: string): Promise<void>
  signOut(): Promise<void>

  getSettings(): Promise<Settings>
  /** Message écrit pour un jalon ('days-100', 'months-4', 'years-1'…), ou null */
  getMilestoneMessage(key: string): Promise<string | null>
  getTimeline(): Promise<TimelineEvent[]>
  addEvent(input: TimelineInput): Promise<TimelineEvent>
  updateEvent(id: string, input: TimelineInput): Promise<void>
  deleteEvent(event: TimelineEvent): Promise<void>
  setEventImage(id: string, image_path: string | null): Promise<void>
  setEventSong(id: string, song_url: string | null): Promise<void>
  getDedications(): Promise<Dedication[]>
  addDedication(author: ReasonAuthor, song_url: string, message: string): Promise<void>
  markDedicationSeen(id: string): Promise<void>
  deleteDedication(id: string): Promise<void>
  getReasons(): Promise<Reason[]>
  setReasonFavorite(id: string, favorite: boolean): Promise<void>
  addReason(text: string, author: ReasonAuthor): Promise<Reason>
  updateReason(id: string, text: string): Promise<void>
  deleteReason(id: string): Promise<void>

  getPhotos(): Promise<Photo[]>
  addPhoto(image_path: string, caption: string | null): Promise<void>
  deletePhoto(photo: Photo): Promise<void>

  getWishlist(): Promise<WishlistItem[]>
  addWish(input: WishlistInput): Promise<void>
  updateWish(id: string, input: WishlistInput): Promise<void>
  deleteWish(item: WishlistItem): Promise<void>
  setWishOffered(id: string, offered: boolean): Promise<void>
  uploadImage(blob: Blob, folder?: 'wishlist' | 'timeline' | 'photos'): Promise<string>
  deleteImage(path: string): Promise<void>
  imageUrls(paths: string[]): Promise<Record<string, string>>

  getPeriods(): Promise<Period[]>
  addPeriod(start: ISODate, end?: ISODate | null): Promise<void>
  updatePeriod(id: string, patch: Partial<Pick<Period, 'start_date' | 'end_date'>>): Promise<void>
  deletePeriod(id: string): Promise<void>
  getOvulations(): Promise<Ovulation[]>
  addOvulation(date: ISODate): Promise<void>
  deleteOvulation(id: string): Promise<void>
  /** Cases déjà ouvertes à la date du jour (Supabase ne renvoie jamais les suivantes) */
  getAdventDays(year: number): Promise<AdventDay[]>
  getAdventState(year: number): Promise<AdventState[]>
  setAdventState(date: string, patch: Partial<Omit<AdventState, 'date'>>): Promise<void>
  /** Sauvegarde : toutes les lignes de chaque table (les tables absentes sont ignorées) */
  exportTables(tables: readonly string[]): Promise<{ data: Record<string, unknown[]>; missing: string[] }>
  /** Sauvegarde : chemins de tous les fichiers du stockage privé */
  listFiles(): Promise<string[]>
  getYearWishes(year: number): Promise<YearWish[]>
  saveYearWish(year: number, author: ReasonAuthor, patch: { wish?: string; review?: WishReview | null }): Promise<void>
  getBucket(): Promise<BucketItem[]>
  addBucket(item: Pick<BucketItem, 'title' | 'category' | 'author'>): Promise<void>
  updateBucket(id: string, patch: Partial<Pick<BucketItem, 'title' | 'category' | 'done_at'>>): Promise<void>
  deleteBucket(id: string): Promise<void>
  /** Son cahier scanné (stockage privé, dossier cahier/) : liens signés, ou null s'il n'y est pas */
  getNotebook(): Promise<Notebook | null>
  /** Vocal du mot de fin du Wrap (fichier privé wrap/vocal.*), ou null */
  getWrapVoice(): Promise<string | null>
  downloadFile(path: string): Promise<Blob>
  getFilmCategories(): Promise<FilmCategory[]>
  getFilms(): Promise<Film[]>
  addFilm(f: FilmInput): Promise<Film>
  updateFilm(id: string, patch: Partial<FilmInput>): Promise<void>
  deleteFilm(id: string): Promise<void>
  addFilmCategory(c: Omit<FilmCategory, 'id'>): Promise<FilmCategory>
  updateFilmCategory(id: string, patch: Partial<Omit<FilmCategory, 'id'>>): Promise<void>
  /** Supprime la catégorie et ses films */
  deleteFilmCategory(id: string): Promise<void>
  /** Jeton TMDB rangé dans les réglages (jamais dans le code), ou null */
  getTmdbToken(): Promise<string | null>
  getSymptoms(): Promise<SymptomEntry[]>
  /** Enregistre la journée (la supprime si plus rien n'est noté). */
  saveSymptoms(entry: SymptomEntry): Promise<void>
}

const BUCKET = 'wishlist'

function check<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message)
  return res.data
}

function createSupabaseApi(): Api {
  const url = import.meta.env.VITE_SUPABASE_URL
  const key = import.meta.env.VITE_SUPABASE_KEY
  const email = import.meta.env.VITE_LOGIN_EMAIL
  if (!url || !key || !email) {
    throw new Error('Configuration manquante : VITE_SUPABASE_URL, VITE_SUPABASE_KEY et VITE_LOGIN_EMAIL.')
  }
  const sb = createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true } })

  return {
    async getSession() {
      return (await sb.auth.getSession()).data.session
    },
    onAuthChange(cb) {
      const { data } = sb.auth.onAuthStateChange((event, session) => cb(Boolean(session), event))
      return () => data.subscription.unsubscribe()
    },
    async signIn(password) {
      const { error } = await sb.auth.signInWithPassword({ email, password })
      if (error) throw new Error(error.message.includes('Invalid') ? 'wrong-password' : error.message)
    },
    async signOut() {
      await sb.auth.signOut()
    },

    async getMilestoneMessage(key) {
      const rows = check(await sb.from('milestone_messages').select('message').eq('key', key).limit(1)) as { message: string }[]
      return rows[0]?.message ?? null
    },
    async getSettings() {
      const rows = check(await sb.from('settings').select('key, value')) as { key: string; value: string }[]
      const map = Object.fromEntries(rows.map((r) => [r.key, r.value]))
      return {
        her_name: map.her_name ?? '',
        his_name: map.his_name ?? '',
        couple_start: map.couple_start ?? '2026-07-30',
        welcome: map.welcome ?? '',
        flower_message: map.flower_message ?? '',
        lily_message: map.lily_message ?? '',
        glaieul_message: map.glaieul_message ?? '',
        nymphea_message: map.nymphea_message ?? '',
        giverny_message: map.giverny_message ?? '',
        recap_message: map.recap_message ?? '',
        wrap_song: map.wrap_song ?? '',
        wrap_playlist: map.wrap_playlist ?? '',
        advent_live: map.advent_live?.trim().toLowerCase() === 'oui',
      }
    },
    async getTimeline() {
      return check(await sb.from('timeline_events').select('*').order('date_start').order('created_at')) as TimelineEvent[]
    },
    async addEvent(input) {
      return check(await sb.from('timeline_events').insert(input).select().single()) as TimelineEvent
    },
    async updateEvent(id, input) {
      check(await sb.from('timeline_events').update(input).eq('id', id))
    },
    async deleteEvent(event) {
      check(await sb.from('timeline_events').delete().eq('id', event.id))
      if (event.image_path) await sb.storage.from(BUCKET).remove([event.image_path])
    },
    async setEventImage(id, image_path) {
      check(await sb.from('timeline_events').update({ image_path }).eq('id', id))
    },
    async setEventSong(id, song_url) {
      check(await sb.from('timeline_events').update({ song_url }).eq('id', id))
    },
    async getDedications() {
      return check(await sb.from('dedications').select('*').order('created_at', { ascending: false })) as Dedication[]
    },
    async addDedication(author, song_url, message) {
      check(await sb.from('dedications').insert({ author, song_url, message }))
    },
    async markDedicationSeen(id) {
      check(await sb.from('dedications').update({ seen_at: new Date().toISOString() }).eq('id', id))
    },
    async deleteDedication(id) {
      check(await sb.from('dedications').delete().eq('id', id))
    },
    async getPhotos() {
      return check(await sb.from('photos').select('*').order('created_at', { ascending: false })) as Photo[]
    },
    async addPhoto(image_path, caption) {
      check(await sb.from('photos').insert({ image_path, caption }))
    },
    async deletePhoto(photo) {
      check(await sb.from('photos').delete().eq('id', photo.id))
      await sb.storage.from(BUCKET).remove([photo.image_path])
    },
    async getReasons() {
      return check(await sb.from('reasons').select('id, text, favorite, author, created_at').order('created_at')) as Reason[]
    },
    async setReasonFavorite(id, favorite) {
      check(await sb.from('reasons').update({ favorite }).eq('id', id))
    },
    async addReason(text, author) {
      return check(await sb.from('reasons').insert({ text, author }).select('id, text, favorite, author').single()) as Reason
    },
    async updateReason(id, text) {
      check(await sb.from('reasons').update({ text }).eq('id', id))
    },
    async deleteReason(id) {
      check(await sb.from('reasons').delete().eq('id', id))
    },

    async getWishlist() {
      return check(await sb.from('wishlist_items').select('*').order('created_at', { ascending: false })) as WishlistItem[]
    },
    async addWish(input) {
      check(await sb.from('wishlist_items').insert(input))
    },
    async updateWish(id, input) {
      check(await sb.from('wishlist_items').update(input).eq('id', id))
    },
    async setWishOffered(id, offered) {
      check(await sb.from('wishlist_items').update({ offered }).eq('id', id))
    },
    async deleteWish(item) {
      check(await sb.from('wishlist_items').delete().eq('id', item.id))
      if (item.image_path) await sb.storage.from(BUCKET).remove([item.image_path])
    },
    async uploadImage(blob, folder = 'wishlist') {
      const path = `${folder}/${crypto.randomUUID()}.jpg`
      check(await sb.storage.from(BUCKET).upload(path, blob, { contentType: 'image/jpeg', upsert: false }))
      return path
    },
    async deleteImage(path) {
      await sb.storage.from(BUCKET).remove([path])
    },
    async imageUrls(paths) {
      if (!paths.length) return {}
      const data = check(await sb.storage.from(BUCKET).createSignedUrls(paths, 60 * 60 * 6)) ?? []
      const out: Record<string, string> = {}
      for (const d of data) if (d.path && d.signedUrl) out[d.path] = d.signedUrl
      return out
    },

    async getPeriods() {
      return check(await sb.from('periods').select('id, start_date, end_date').order('start_date')) as Period[]
    },
    async addPeriod(start_date, end_date = null) {
      check(await sb.from('periods').insert({ start_date, end_date }))
    },
    async updatePeriod(id, patch) {
      check(await sb.from('periods').update(patch).eq('id', id))
    },
    async deletePeriod(id) {
      check(await sb.from('periods').delete().eq('id', id))
    },
    async getOvulations() {
      return check(await sb.from('ovulations').select('id, date').order('date')) as Ovulation[]
    },
    async addOvulation(date) {
      check(await sb.from('ovulations').insert({ date }))
    },
    async deleteOvulation(id) {
      check(await sb.from('ovulations').delete().eq('id', id))
    },
    async getAdventDays(year) {
      return check(
        await sb
          .from('advent_days')
          .select('date, kind, title, body, extra')
          .gte('date', `${year}-12-01`)
          .lte('date', `${year}-12-25`) // + la carte de Noël du 25
          .order('date'),
      ) as AdventDay[]
    },
    async getAdventState(year) {
      return check(
        await sb.from('advent_state').select('date, opened_at, used_at, answer').gte('date', `${year}-12-01`).lte('date', `${year}-12-31`),
      ) as AdventState[]
    },
    async setAdventState(date, patch) {
      check(await sb.from('advent_state').upsert({ date, ...patch }))
    },
    async exportTables(tables) {
      const data: Record<string, unknown[]> = {}
      const missing: string[] = []
      for (const t of tables) {
        const rows: unknown[] = []
        // Par pages de 1000 lignes (limite de Supabase)
        for (let from = 0; ; from += 1000) {
          const { data: page, error } = await sb
            .from(t)
            .select('*')
            .range(from, from + 999)
          if (error) {
            missing.push(t)
            break
          }
          rows.push(...(page ?? []))
          if (!page || page.length < 1000) {
            data[t] = rows
            break
          }
        }
      }
      return { data, missing }
    },
    async listFiles() {
      const out: string[] = []
      const walk = async (prefix: string) => {
        for (let offset = 0; ; offset += 1000) {
          const entries =
            check(await sb.storage.from(BUCKET).list(prefix, { limit: 1000, offset, sortBy: { column: 'name', order: 'asc' } })) ?? []
          for (const e of entries) {
            const path = prefix ? `${prefix}/${e.name}` : e.name
            // Les dossiers n'ont pas d'identifiant
            if (e.id) out.push(path)
            else await walk(path)
          }
          if (entries.length < 1000) break
        }
      }
      await walk('')
      return out.filter((p) => !p.endsWith('.emptyFolderPlaceholder'))
    },
    async getYearWishes(year) {
      return check(await sb.from('year_wishes').select('year, author, wish, review').eq('year', year)) as YearWish[]
    },
    async saveYearWish(year, author, patch) {
      check(await sb.from('year_wishes').upsert({ year, author, ...patch }, { onConflict: 'year,author' }))
    },
    async getBucket() {
      return check(await sb.from('bucket_list').select('id, title, category, author, done_at, created_at').order('created_at')) as BucketItem[]
    },
    async addBucket(item) {
      check(await sb.from('bucket_list').insert(item))
    },
    async updateBucket(id, patch) {
      check(await sb.from('bucket_list').update(patch).eq('id', id))
    },
    async deleteBucket(id) {
      check(await sb.from('bucket_list').delete().eq('id', id))
    },
    async getWrapVoice() {
      const entries = check(await sb.storage.from(BUCKET).list('wrap', { limit: 20 })) ?? []
      const file = entries.find((e) => e.id && e.name.startsWith('vocal.'))
      if (!file) return null
      const { data } = await sb.storage.from(BUCKET).createSignedUrl(`wrap/${file.name}`, 60 * 60 * 6)
      return data?.signedUrl ?? null
    },
    async getNotebook() {
      const entries = check(await sb.storage.from(BUCKET).list('cahier', { limit: 1000, sortBy: { column: 'name', order: 'asc' } })) ?? []
      const names = entries.filter((e) => e.id).map((e) => e.name)
      const pages = names.filter((n) => /^p\d+\./.test(n)).sort((a, b) => parseInt(a.slice(1)) - parseInt(b.slice(1)))
      if (!pages.length) return null
      const cover = names.find((n) => n.startsWith('couverture.')) ?? null
      const back = names.find((n) => n.startsWith('dos.')) ?? null
      const paths = [...pages, cover, back].filter((n): n is string => !!n).map((n) => `cahier/${n}`)
      const data = check(await sb.storage.from(BUCKET).createSignedUrls(paths, 60 * 60 * 6)) ?? []
      const url = Object.fromEntries(data.map((d) => [d.path, d.signedUrl]))
      return {
        cover: cover ? (url[`cahier/${cover}`] ?? null) : null,
        back: back ? (url[`cahier/${back}`] ?? null) : null,
        pages: pages.map((n) => url[`cahier/${n}`]).filter((u): u is string => !!u),
      }
    },
    async downloadFile(path) {
      return check(await sb.storage.from(BUCKET).download(path)) as Blob
    },
    async getFilmCategories() {
      return check(
        await sb.from('film_categories').select('id, name, emoji, blurb, position').order('position').order('created_at'),
      ) as FilmCategory[]
    },
    async getFilms() {
      return check(
        await sb
          .from('films')
          .select('id, category_id, title, original_title, year, tmdb_id, poster_path, overview, runtime, letterboxd_uri, position')
          .order('position')
          .order('created_at'),
      ) as Film[]
    },
    async addFilm(f) {
      return check(await sb.from('films').insert(f).select().single()) as Film
    },
    async updateFilm(id, patch) {
      check(await sb.from('films').update(patch).eq('id', id))
    },
    async deleteFilm(id) {
      check(await sb.from('films').delete().eq('id', id))
    },
    async addFilmCategory(c) {
      return check(await sb.from('film_categories').insert(c).select('id, name, emoji, blurb, position').single()) as FilmCategory
    },
    async updateFilmCategory(id, patch) {
      check(await sb.from('film_categories').update(patch).eq('id', id))
    },
    async deleteFilmCategory(id) {
      check(await sb.from('film_categories').delete().eq('id', id))
    },
    async getTmdbToken() {
      const row = check(await sb.from('settings').select('value').eq('key', 'tmdb_token').maybeSingle()) as { value: string } | null
      return row?.value?.trim() || null
    },
    async getSymptoms() {
      return check(await sb.from('symptoms').select('day, items, flow, note').order('day')) as SymptomEntry[]
    },
    async saveSymptoms(entry) {
      if (isEmptyEntry(entry)) {
        check(await sb.from('symptoms').delete().eq('day', entry.day))
        return
      }
      const note = entry.note?.trim() || null
      check(await sb.from('symptoms').upsert({ ...entry, note, updated_at: new Date().toISOString() }))
    },
  }
}

export const isDemo = import.meta.env.VITE_DEMO === '1'

/** Message d'erreur si les variables Supabase manquent au build (affiché par App au lieu d'une page blanche). */
export let configError: string | null = null

function createApi(): Api {
  if (isDemo) return createDemoApi()
  try {
    return createSupabaseApi()
  } catch (e) {
    configError = e instanceof Error ? e.message : String(e)
    return new Proxy({} as Api, {
      get: () => () => Promise.reject(new Error(configError!)),
    })
  }
}

export const api: Api = createApi()
