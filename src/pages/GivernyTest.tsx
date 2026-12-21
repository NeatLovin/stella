import { useNavigate } from 'react-router-dom'
import { GivernyGarden } from '../components/GivernyGarden'

/** Page cachée (#/giverny) pour tester le prototype du jardin de Giverny. */
export function GivernyTest() {
  const navigate = useNavigate()
  return <GivernyGarden open onClose={() => navigate('/', { replace: true })} />
}
