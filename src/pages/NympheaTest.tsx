import { useNavigate } from 'react-router-dom'
import { NympheaFlower } from '../components/NympheaFlower'

/** Page cachée (#/nymphea) pour tester le nymphéa avant de le mettre dans la collection. */
export function NympheaTest() {
  const navigate = useNavigate()
  return <NympheaFlower open onClose={() => navigate('/', { replace: true })} />
}
