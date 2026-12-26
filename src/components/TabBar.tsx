import { motion } from 'motion/react'
import { useLayoutEffect, useRef, useState, type MouseEvent } from 'react'
import { SPRING, SPRING_POP } from '../lib/motion'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import { useAdventBadge } from './Advent'
import { isGardenOpen } from '../lib/flowers'
import { SECTION_OF_PATH, useNewBadges } from '../lib/newness'
import { IconConstellation, IconFilm, IconFlower, IconGift, IconJar, IconMoon, IconStar } from './icons'

// « Nous » au milieu : 3 onglets à gauche, 3 à droite. « Jardin » juste à gauche de « Nous ».
const tabs = [
  { to: '/timeline', label: 'Timeline', Icon: IconConstellation },
  { to: '/bocal', label: 'Bocal', Icon: IconJar },
  { to: '/jardin', label: 'Jardin', Icon: IconFlower },
  { to: '/', label: 'Nous', Icon: IconStar },
  { to: '/wishlist', label: 'Wishlist', Icon: IconGift },
  { to: '/cine', label: 'Ciné', Icon: IconFilm },
  { to: '/cycle', label: 'Cycle', Icon: IconMoon },
]

/** Barre d'onglets flottante en verre, en bas de l'écran sur téléphone comme sur ordinateur. */
export function TabBar() {
  const location = useLocation()
  const navigate = useNavigate()
  const adventBadge = useAdventBadge()
  const newBadges = useNewBadges(location.pathname)
  const reselect = (to: string) => (e: MouseEvent) => {
    const here = to === '/' ? location.pathname === '/' : location.pathname.startsWith(to)
    if (!here) return
    e.preventDefault()
    window.dispatchEvent(new CustomEvent('stella:tab-reselect', { detail: to }))
    if (location.search) navigate(to, { replace: true })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  return (
    <nav aria-label="Navigation" className="tabbar-dock pointer-events-none fixed inset-x-0 z-40 flex justify-center px-3">
      <div className="pointer-events-auto relative w-full max-w-[32rem]">
      <GlassHump />
      <ul className="relative flex h-[var(--tabbar-h)] w-full items-stretch rounded-full p-1.5">
        {tabs.map(({ to, label, Icon }) =>
          to === '/jardin' && !isGardenOpen() ? (
            // avant le 24 décembre : un « ? » mystère, sans nom ni lien
            <li key={to} className="flex-1">
              <span
                role="img"
                aria-label="Une surprise, bientôt"
                className="relative flex h-full flex-col items-center justify-center rounded-full text-mist/70"
              >
                <span className="mystery-tab flex h-7 w-7 items-center justify-center rounded-full font-display text-lg leading-none italic ring-1 ring-glow/35">
                  ?
                </span>
              </span>
            </li>
          ) : (
          <li key={to} className={to === '/' ? 'w-[4.8rem] flex-none' : 'flex-1'}>
            <NavLink
              to={to}
              end={to === '/'}
              onClick={reselect(to)}
              className={({ isActive }) =>
                `press relative flex flex-col items-center justify-center gap-0.5 rounded-full text-[0.68rem] tracking-wide transition-colors duration-300 ${
                  to === '/' ? 'home-tab -mt-[var(--hump)] h-[calc(100%+var(--hump))]' : 'h-full'
                } ${isActive ? 'text-starlight' : 'text-mist/75 hover:text-starlight'}`
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <motion.span
                      layoutId="tab-bubble"
                      className="tab-bubble absolute inset-0 rounded-full"
                      transition={{ type: 'spring', damping: 26, stiffness: 320 }}
                      aria-hidden
                    />
                  )}
                  <motion.span
                    className="relative"
                    animate={isActive ? { y: -1, scale: 1.12, rotate: [0, -10, 0] } : { y: 0, scale: 1, rotate: 0 }}
                    transition={isActive ? { ...SPRING_POP, rotate: { duration: 0.45 } } : SPRING}
                  >
                    <Icon
                      width={to === '/' ? 30 : 22}
                      height={to === '/' ? 30 : 22}
                      className={isActive ? 'text-glow drop-shadow-[0_0_8px_rgb(125_162_255/0.9)]' : ''}
                    />
                  </motion.span>
                  <span className={`relative ${to === '/' ? 'text-[0.72rem] font-medium sm:text-[0.78rem]' : 'text-[0.62rem] sm:text-[0.68rem]'}`}>{label}</span>
                  {SECTION_OF_PATH[to] && newBadges[SECTION_OF_PATH[to]] && (
                    <span
                      aria-label="Du nouveau ici"
                      className="absolute top-1.5 right-[calc(50%-1rem)] h-2 w-2 rounded-full bg-gold shadow-[0_0_8px_#ffd98a]"
                    />
                  )}
                  {to === '/' && (adventBadge || newBadges.projets) && (
                    <span
                      aria-label="Du nouveau sur la page Nous"
                      className="absolute top-3 right-[calc(50%-1.35rem)] h-2.5 w-2.5 rounded-full bg-gold shadow-[0_0_8px_#ffd98a]"
                    />
                  )}
                </>
              )}
            </NavLink>
          </li>
          ),
        )}
      </ul>
      </div>
    </nav>
  )
}

/**
 * Fond en verre de la barre, avec une bosse arrondie au milieu pour le bouton « Nous » (la page d'accueil) :
 * un seul contour, qui épouse la barre et le bouton surélevé. Le flou passe par un clip-path, le liseré par un SVG.
 */
function GlassHump() {
  const ref = useRef<HTMLDivElement>(null)
  const [d, setD] = useState('')
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const build = () => {
      const W = el.clientWidth
      const total = el.clientHeight
      // hauteur de la barre = celle de la liste d'onglets ; le reste au-dessus, c'est la bosse
      const H = el.parentElement?.querySelector('ul')?.clientHeight || total
      const hump = total - H
      const r = H / 2
      const cx = W / 2
      const y0 = hump
      // la bosse épouse un cercle autour du bouton « Nous » (largeur fixe, mesurée pour coller sur tous les écrans)
      const navW = el.parentElement?.querySelector<HTMLElement>('.home-tab')?.clientWidth || 77
      const rc = navW / 2 + 6
      const f = 12 // congé entre la barre et le cercle
      const at = (y: number) => Math.sqrt(Math.max(0, rc * rc - (rc - y) ** 2))
      const yA = y0 - 7
      const d0 = at(y0)
      const dA = at(yA)
      setD(
        [
          `M ${r} ${y0}`,
          `L ${cx - d0 - f} ${y0}`,
          `Q ${cx - d0} ${y0} ${cx - dA} ${yA}`,
          `A ${rc} ${rc} 0 0 1 ${cx + dA} ${yA}`,
          `Q ${cx + d0} ${y0} ${cx + d0 + f} ${y0}`,
          `L ${W - r} ${y0}`,
          `A ${r} ${r} 0 0 1 ${W - r} ${y0 + H}`,
          `L ${r} ${y0 + H}`,
          `A ${r} ${r} 0 0 1 ${r} ${y0}`,
          'Z',
        ].join(' '),
      )
    }
    build()
    const ro = new ResizeObserver(build)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return (
    <div ref={ref} aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 top-[calc(-1*var(--hump))]">
      {d && (
        <>
          <svg className="absolute inset-0 h-full w-full overflow-visible">
            <defs>
              <filter id="hump-shadow" x="-20%" y="-50%" width="140%" height="220%">
                <feGaussianBlur stdDeviation="14" />
              </filter>
            </defs>
            <path d={d} fill="rgb(0 0 0 / 0.45)" filter="url(#hump-shadow)" transform="translate(0 10)" />
          </svg>
          <div className="glass-fill absolute inset-0" style={{ clipPath: `path('${d}')`, WebkitClipPath: `path('${d}')` }} />
          <svg className="absolute inset-0 h-full w-full overflow-visible">
            <defs>
              <linearGradient id="hump-edge" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="rgb(190 210 255 / 0.75)" />
                <stop offset="0.45" stopColor="rgb(125 162 255 / 0.22)" />
                <stop offset="1" stopColor="rgb(255 255 255 / 0.08)" />
              </linearGradient>
            </defs>
            <path d={d} fill="none" stroke="url(#hump-edge)" strokeWidth="1" />
          </svg>
        </>
      )}
    </div>
  )
}
