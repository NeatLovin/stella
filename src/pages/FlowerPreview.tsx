import { useNavigate } from 'react-router-dom'
import { GlaieulFlower } from '../components/GlaieulFlower'
import { LilyEgg } from '../components/LilyEgg'
import type { FlowerId } from '../lib/flowers'

/**
 * Pages cachées (#/glaieul, #/lys) : voir une fleur avant sa date d'éclosion, pour la vérifier.
 * Aucun lien n'y mène depuis le site.
 */
export function FlowerPreview({ id }: { id: Exclude<FlowerId, 'jetaime' | 'nymphea'> }) {
  const navigate = useNavigate()
  const close = () => navigate('/', { replace: true })
  return id === 'glaieul' ? <GlaieulFlower open onClose={close} /> : <LilyEgg open onClose={close} />
}
