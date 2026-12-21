import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'

// Musique de fond via le lecteur Spotify intégré (API « iFrame » officielle).
// Morceau complet si l'on est connecté à Spotify dans ce navigateur, sinon extrait de 30 s.
// Le morceau repart du début quand il se termine. Couper = pause, remettre = reprise.

type PlaybackEvent = { data: { isPaused: boolean; isBuffering?: boolean; position: number; duration: number } }
type Controller = {
  play: () => void
  pause: () => void
  resume: () => void
  destroy: () => void
  addListener: (event: 'ready' | 'playback_update', cb: (e: PlaybackEvent) => void) => void
}
type IFrameAPI = {
  createController: (el: HTMLElement, opts: { uri: string; width?: number | string; height?: number | string }, cb: (c: Controller) => void) => void
}

declare global {
  interface Window {
    onSpotifyIframeApiReady?: (api: IFrameAPI) => void
  }
}

let apiPromise: Promise<IFrameAPI> | null = null
function loadApi() {
  if (!apiPromise)
    apiPromise = new Promise<IFrameAPI>((resolve, reject) => {
      window.onSpotifyIframeApiReady = resolve
      const s = document.createElement('script')
      s.src = 'https://open.spotify.com/embed/iframe-api/v1'
      s.async = true
      s.onerror = () => {
        apiPromise = null
        reject(new Error('spotify'))
      }
      document.body.appendChild(s)
    })
  return apiPromise
}

export function useSpotifyLoop(uri: string, enabled = true): { muted: boolean; start: () => void; toggle: () => void; host: ReactNode } {
  const hostRef = useRef<HTMLDivElement>(null)
  const ctrl = useRef<Controller | null>(null)
  const [muted, setMuted] = useState(false)
  const [playing, setPlaying] = useState(false)
  const mutedRef = useRef(false)
  const playingRef = useRef(false)
  const wanted = useRef(true) // la musique démarre dès l'ouverture (si le navigateur le permet)
  const started = useRef(false)

  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    const holder = document.createElement('div') // remplacé par l'iframe Spotify (hors de React)
    hostRef.current?.appendChild(holder)
    loadApi()
      .then((api) => {
        if (cancelled) return
        api.createController(holder, { uri, width: 300, height: 80 }, (c) => {
          if (cancelled) return c.destroy()
          ctrl.current = c
          c.addListener('ready', () => {
            if (wanted.current && !mutedRef.current) {
              started.current = true
              c.play()
            }
          })
          c.addListener('playback_update', (e) => {
            const { isPaused, position, duration } = e.data
            playingRef.current = !isPaused
            setPlaying(!isPaused)
            // en boucle : quand le morceau (ou l'extrait) se termine, on repart du début
            if (!isPaused || mutedRef.current || !started.current) return
            if (duration > 0 && position >= duration - 1200) c.play()
          })
        })
      })
      .catch(() => {})
    return () => {
      cancelled = true
      ctrl.current?.destroy()
      ctrl.current = null
    }
  }, [uri, enabled])

  /** (Re)lance la musique si elle ne joue pas encore : à appeler à chaque geste (le navigateur bloque souvent le son sans geste) */
  const start = useCallback(() => {
    wanted.current = true
    const c = ctrl.current
    if (mutedRef.current || playingRef.current || !c) return
    if (started.current) c.resume()
    else c.play()
    started.current = true
  }, [])

  const toggle = useCallback(() => {
    const c = ctrl.current
    // le son est bloqué (pas encore de geste) : le bouton sert d'abord à le lancer
    if (!mutedRef.current && !playingRef.current) {
      mutedRef.current = false
      setMuted(false)
      if (c) {
        if (started.current) c.resume()
        else c.play()
        started.current = true
      }
      return
    }
    const next = !mutedRef.current
    mutedRef.current = next
    setMuted(next)
    if (!c) return
    if (next) c.pause()
    else {
      if (started.current) c.resume()
      else c.play()
      started.current = true
    }
  }, [])

  const host = <div ref={hostRef} aria-hidden className="pointer-events-none fixed bottom-0 left-0 -z-10 h-20 w-[300px] overflow-hidden opacity-0" />
  return { muted: muted || !playing, start, toggle, host }
}
