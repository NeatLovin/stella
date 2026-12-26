import { useNavigate } from 'react-router-dom'
import { NympheaFlower } from '../components/NympheaFlower'

/**
 * Page cachée (#/nymphea) : voir le nymphéa avant sa date d'éclosion, pour le vérifier.
 * Aucun lien n'y mène depuis le site. À supprimer une fois qu'il aura éclos.
 */
export function FlowerPreview() {
  const navigate = useNavigate()
  return <NympheaFlower open onClose={() => navigate('/', { replace: true })} />
}
