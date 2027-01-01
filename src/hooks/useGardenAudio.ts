import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../lib/api'

// Musique du jardin depuis un fichier audio privé (Supabase Storage, lien signé : jamais dans le dépôt public).
// Lecture en boucle, volume réglable et mémorisé, fondu à l'entrée. Si le fichier n'est pas là, `available` reste faux.

const GARDEN_AUDIO_PATH = 'music/giverny.mp3'
const VOL_KEY = 'stella.gardenVolume'

const readVolume = () => {
  try {
    const v = Number(localStorage.getItem(VOL_KEY))
    return Number.isFinite(v) && v > 0 && v <= 1 ? v : 0.6
  } catch {
    return 0.6
  }
}

export function useGardenAudio() {
  const audio = useRef<HTMLAudioElement | null>(null)
  const [available, setAvailable] = useState<boolean | null>(null) // null : on vérifie encore
  const [muted, setMuted] = useState(false)
  const [volume, setVolumeState] = useState(readVolume)
  const mutedRef = useRef(false)
  const volRef = useRef(volume)
  const fade = useRef(0)
  const ducked = useRef(0)

  // monte doucement jusqu'au volume choisi
  const fadeIn = useCallback((a: HTMLAudioElement) => {
    cancelAnimationFrame(fade.current)
    const t0 = performance.now()
    const step = (now: number) => {
      // l'horodatage d'animation peut précéder performance.now() : jamais de volume négatif
      const k = Math.min(1, Math.max(0, (now - t0) / 2500))
      a.volume = volRef.current * k
      if (k < 1) fade.current = requestAnimationFrame(step)
    }
    a.volume = 0
    fade.current = requestAnimationFrame(step)
  }, [])

  const tryPlay = useCallback(() => {
    const a = audio.current
    if (!a || mutedRef.current || !a.paused) return
    const fresh = a.currentTime === 0
    a.play()
      .then(() => fresh && fadeIn(a))
      .catch(() => {}) // bloqué sans geste : on réessaiera au prochain toucher / clic / touche
  }, [fadeIn])

  useEffect(() => {
    let cancelled = false
    api
      .imageUrls([GARDEN_AUDIO_PATH])
      .then((u) => {
        let url = u[GARDEN_AUDIO_PATH]
        // build démo : fichier de test pour vérifier la lecture
        if (import.meta.env.VITE_DEMO) {
          url = localStorage.getItem('stella.testAudio') || url
          ;(window as unknown as { __gardenAudio?: () => HTMLAudioElement | null }).__gardenAudio = () => audio.current
        }
        if (cancelled) return
        if (!url) return setAvailable(false)
        const a = new Audio(url)
        a.loop = true
        a.preload = 'auto'
        a.volume = 0
        a.addEventListener('error', () => setAvailable(false))
        audio.current = a
        setAvailable(true)
        tryPlay() // dès l'ouverture, devant la porte (si le navigateur l'autorise)
      })
      .catch(() => !cancelled && setAvailable(false))
    return () => {
      cancelled = true
      cancelAnimationFrame(fade.current)
      audio.current?.pause()
      audio.current = null
    }
  }, [tryPlay])

  const toggle = useCallback(() => {
    const a = audio.current
    if (!a) return
    // son bloqué par le navigateur : le bouton sert d'abord à le lancer
    if (!mutedRef.current && a.paused) return tryPlay()
    mutedRef.current = !mutedRef.current
    setMuted(mutedRef.current)
    if (mutedRef.current) a.pause()
    else tryPlay()
  }, [tryPlay])

  const setVolume = useCallback((v: number) => {
    volRef.current = v
    setVolumeState(v)
    cancelAnimationFrame(fade.current)
    if (audio.current) audio.current.volume = v
    try {
      localStorage.setItem(VOL_KEY, String(v))
    } catch {
      /* rien */
    }
  }, [])

  /** baisse la musique le temps d'un autre son, puis remonte doucement */
  const duck = useCallback(
    (ms: number) => {
      const a = audio.current
      if (!a || a.paused) return
      cancelAnimationFrame(fade.current)
      window.clearTimeout(ducked.current)
      a.volume = volRef.current * 0.12
      ducked.current = window.setTimeout(() => audio.current === a && fadeIn(a), ms)
    },
    [fadeIn],
  )

  // son allumé par défaut : l'icône ne montre « coupé » que si on l'a coupé soi-même
  return { available, muted, start: tryPlay, toggle, volume, setVolume, duck }
}
