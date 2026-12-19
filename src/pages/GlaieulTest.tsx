import { useNavigate } from 'react-router-dom'
import { GlaieulFlower } from '../components/GlaieulFlower'

/** Page cachée (#/glaieul) pour tester le glaïeul avant de le mettre dans la collection. */
export function GlaieulTest() {
  const navigate = useNavigate()
  return <GlaieulFlower open onClose={() => navigate('/fleurs', { replace: true })} />
}
