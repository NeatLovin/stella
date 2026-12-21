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

export function useSpotifyLoop(uri: string): { muted: boolean; start: () => void; toggle: () => void; host: ReactNode } {
  const hostRef = useRef<HTMLDivElement>(null)
  const ctrl = useRef<Controller | null>(null)
  const [muted, setMuted] = useState(false)
  const mutedRef = useRef(false)
  const wanted = useRef(false) // la musique doit jouer (on est sorti dans le jardin)
  const started = useRef(false)

  useEffect(() => {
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
            if (wanted.current && !mutedRef.current && !started.current) {
              started.current = true
              c.play()
            }
          })
          // en boucle : quand le morceau (ou l'extrait) se termine, on repart du début
          c.addListener('playback_update', (e) => {
            const { isPaused, position, duration } = e.data
            if (!isPaused || mutedRef.current || !wanted.current || !started.current) return
            if (duration > 0 && (position === 0 || position >= duration - 1200)) c.play()
          })
        })
      })
      .catch(() => {})
    return () => {
      cancelled = true
      ctrl.current?.destroy()
      ctrl.current = null
    }
  }, [uri])

  const start = useCallback(() => {
    wanted.current = true
    if (mutedRef.current || started.current || !ctrl.current) return
    started.current = true
    ctrl.current.play()
  }, [])

  const toggle = useCallback(() => {
    const next = !mutedRef.current
    mutedRef.current = next
    setMuted(next)
    const c = ctrl.current
    if (!c) return
    if (next) c.pause()
    else if (!started.current) {
      started.current = true
      wanted.current = true
      c.play()
    } else c.resume()
  }, [])

  const host = <div ref={hostRef} aria-hidden className="pointer-events-none fixed bottom-0 left-0 -z-10 h-20 w-[300px] overflow-hidden opacity-0" />
  return { muted, start, toggle, host }
}
