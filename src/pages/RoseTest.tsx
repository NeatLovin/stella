import { useNavigate } from 'react-router-dom'
import { LoveRose } from '../components/LoveRose'

/** Page cachée (#/rose) pour tester la rose « je t'aime » avant de décider où la mettre. */
export function RoseTest() {
  const navigate = useNavigate()
  return <LoveRose open onClose={() => navigate('/', { replace: true })} />
}
