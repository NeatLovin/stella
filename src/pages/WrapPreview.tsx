import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Recap } from '../components/Recap'
import { todayISO } from '../lib/dates'

/** Aperçu caché du Wrap (lien temporaire, à retirer après le Nouvel An) : ne compte pas comme « vu » */
export function WrapPreview() {
  const navigate = useNavigate()
  const [open, setOpen] = useState(true)
  const today = todayISO()
  const year = today.slice(5, 7) === '12' ? Number(today.slice(0, 4)) : Number(today.slice(0, 4)) - 1
  return (
    <div className="flex min-h-[60dvh] flex-col items-center justify-center gap-4 text-center">
      <p className="text-mist">Aperçu du Wrap {year}</p>
      <button type="button" className="btn-primary" onClick={() => setOpen(true)}>
        Relancer
      </button>
      <Recap
        year={year}
        open={open}
        preview
        onClose={() => {
          setOpen(false)
          navigate('/')
        }}
      />
    </div>
  )
}
