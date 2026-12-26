import { Navigate, useNavigate } from 'react-router-dom'
import { GivernyGarden } from '../components/GivernyGarden'
import { isGardenOpen } from '../lib/flowers'

/** Le jardin de Giverny (#/jardin, tuile de la page « Nous »), ouvert à partir du 24 décembre. */
export function Garden() {
  const navigate = useNavigate()
  if (!isGardenOpen()) return <Navigate to="/" replace />
  const close = () => (window.history.state?.idx > 0 ? navigate(-1) : navigate('/', { replace: true }))
  return <GivernyGarden open onClose={close} />
}
