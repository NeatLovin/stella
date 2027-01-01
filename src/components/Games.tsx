import { useState, type ReactNode } from 'react'
import { Tile } from './NousHub'
import { BottomSheet } from './BottomSheet'
import { DenyLogo } from './DenyLogo'
import { DenyRun, readBest } from './DenyRun'
import { JudeShoot, JudeThumb, readJude } from './JudeShoot'
import { meters, readTowerBest, TowerGame, TowerThumb } from './TowerGame'
import { STAGES } from '../lib/jude'
import { useFestive } from '../hooks/useFestive'

// Nouveau jeu : pastille sur la tuile « Jeux » et dans le menu, jusqu'à la première partie sur cet appareil.
// Au prochain jeu ajouté, il suffit de changer ce nom (et de marquer sa ligne dans le menu).
const NEWEST = 'tour'
const SEEN_KEY = 'stella.seen.jeu'
const hasNewGame = () => {
  try {
    return localStorage.getItem(SEEN_KEY) !== NEWEST
  } catch {
    return false // stockage indisponible : pas de pastille impossible à éteindre
  }
}

const MEDAL =
  'relative flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-glow/30 bg-[radial-gradient(circle_at_50%_40%,#18225a,#0e1640_70%)] shadow-[0_0_28px_rgba(46,91,255,.25)]'

function judeStatus() {
  const n = readJude().holes.length
  if (n >= STAGES.destroyed) return 'Détruit'
  if (n === 0) return 'Intact… pour l’instant'
  return `${n} ${n > 1 ? 'impacts' : 'impact'}`
}

/** Tuile « Jeux » de la page « Nous » et le menu des mini-jeux. */
export function Games() {
  const [menu, setMenu] = useState(false)
  const [game, setGame] = useState<'deny' | 'jude' | 'tour' | null>(null)
  const [fresh, setFresh] = useState(hasNewGame)
  const [version, setVersion] = useState(0) // redessine les vignettes après une partie
  const festive = useFestive() // bonnets de Noël en décembre

  const play = (g: 'deny' | 'jude' | 'tour') => {
    setMenu(false)
    setGame(g)
    if (g === NEWEST && fresh) {
      setFresh(false)
      try {
        localStorage.setItem(SEEN_KEY, NEWEST)
      } catch {
        // stockage indisponible
      }
    }
  }
  const close = () => {
    setGame(null)
    setVersion((v) => v + 1)
  }

  const overlays = (
    <>
      <BottomSheet open={menu} onClose={() => setMenu(false)} label="Jeux">
        <h2 className="font-display text-3xl font-medium">Jeux</h2>
        <div className="mt-5 flex flex-col gap-3">
          <GameRow
            title="Deny"
            subtitle={readBest() > 0 ? `Record : ${readBest()}` : 'Saute par-dessus les cactus'}
            onClick={() => play('deny')}
          >
            <DenyLogo className="h-11" festive={festive} />
          </GameRow>
          <GameRow title="Jude" subtitle={judeStatus()} onClick={() => play('jude')}>
            <JudeThumb key={version} className="h-11 w-11" festive={festive} />
          </GameRow>
          <GameRow title="La tour" subtitle={readTowerBest() > 0 ? `Record : ${meters(readTowerBest())}` : 'Empile les peluches le plus haut possible'} onClick={() => play('tour')} fresh={fresh}>
            <TowerThumb className="h-12 w-12" />
          </GameRow>
        </div>
      </BottomSheet>

      <DenyRun open={game === 'deny'} onClose={close} festive={festive} />
      <JudeShoot open={game === 'jude'} onClose={close} festive={festive} />
      <TowerGame open={game === 'tour'} onClose={close} festive={festive} />
    </>
  )

  return (
    <div>
      <Tile icon={<DenyLogo className="h-9" festive={festive} />} label="Jeux" badge={fresh} onClick={() => setMenu(true)} />
      {overlays}
    </div>
  )
}

function GameRow({ title, subtitle, onClick, fresh = false, children }: { title: string; subtitle: string; onClick: () => void; fresh?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-center gap-4 rounded-2xl border border-white/10 bg-white/5 p-3 text-left transition-colors hover:bg-white/10"
    >
      <span className={`${MEDAL} h-14 w-14`}>{children}</span>
      <span>
        <span className="flex items-center gap-2 font-display text-xl leading-tight">
          {title}
          {fresh && <span className="rounded-full bg-gold/15 px-2 py-0.5 font-sans text-[0.68rem] font-medium text-gold ring-1 ring-gold/45">Nouveau</span>}
        </span>
        <span className="block text-sm text-mist tabular-nums">{subtitle}</span>
      </span>
    </button>
  )
}
