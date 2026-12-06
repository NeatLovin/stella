import { useState } from 'react'
import { parseSpotify, spotifyEmbedUrl, spotifyOpenUrl } from '../lib/spotify'
import { IconExternal } from './icons'

/** Lecteur Spotify intégré : écoute complète si Sarah est connectée à son compte, sinon extrait de 30 s. */
export function SongPlayer({ url, label, className = 'mt-6' }: { url: string | null; label: string; className?: string }) {
  const ref = parseSpotify(url)
  const [loaded, setLoaded] = useState(false)
  if (!ref) return null
  const tall = ref.kind !== 'track' && ref.kind !== 'episode'
  return (
    <section aria-label="Chanson" className={className}>
      <div className={`relative overflow-hidden rounded-[0.9rem] bg-dusk/70 ${tall ? 'h-[352px]' : 'h-[152px]'}`}>
        {!loaded && <span className="shimmer absolute inset-0" aria-hidden />}
        <iframe
          title={label}
          src={spotifyEmbedUrl(ref)}
          width="100%"
          height="100%"
          loading="lazy"
          allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
          className={`relative block border-0 [color-scheme:light] transition-opacity duration-500 ${loaded ? 'opacity-100' : 'opacity-0'}`}
          onLoad={() => setLoaded(true)}
        />
      </div>
      <a
        href={spotifyOpenUrl(ref)}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-2 inline-flex items-center gap-1.5 py-1 text-sm text-mist hover:text-starlight"
      >
        Ouvrir dans Spotify
        <IconExternal width={14} height={14} />
      </a>
    </section>
  )
}
