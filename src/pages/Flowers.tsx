import { motion } from 'motion/react'
import { useState } from 'react'
import { GlaieulFlower } from '../components/GlaieulFlower'
import { LilyEgg } from '../components/LilyEgg'
import { LoveRose } from '../components/LoveRose'
import { NympheaFlower } from '../components/NympheaFlower'
import { Page } from '../components/Page'
import { FLOWERS, isBloomed, type FlowerId } from '../lib/flowers'

/** « Nos fleurs » : les fleurs déjà trouvées, à rouvrir quand elle veut, + un emplacement mystère s'il en reste à venir. */
export function Flowers() {
  const [open, setOpen] = useState<FlowerId | null>(null)
  const bloomed = FLOWERS.filter((f) => isBloomed(f))
  const waiting = FLOWERS.length - bloomed.length

  return (
    <Page eyebrow="Rien que pour toi" title="Nos fleurs" intro="Celles-là, elles ne faneront jamais.">
      <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        {bloomed.map((f, i) => (
          <motion.li key={f.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.08 * i }}>
            <button
              type="button"
              onClick={() => setOpen(f.id)}
              className="glass flex aspect-[3/4] w-full flex-col items-center justify-center gap-3 rounded-3xl p-4 text-center transition hover:shadow-[0_0_40px_rgba(46,91,255,.3)]"
            >
              <span aria-hidden className="text-5xl" style={{ filter: `${f.tint} drop-shadow(0 0 16px rgba(46,91,255,.8))` }}>
                {f.emoji}
              </span>
              <span className="font-display text-xl leading-tight italic">{f.name}</span>
              <span className="text-xs text-mist">{f.blurb}</span>
            </button>
          </motion.li>
        ))}
        {waiting > 0 && (
          <li>
            <div className="flex aspect-[3/4] w-full flex-col items-center justify-center gap-3 rounded-3xl border border-dashed border-white/15 p-4 text-center">
              <span aria-hidden className="font-display text-5xl text-white/25">?</span>
              <span className="text-sm text-mist">Une autre fleur éclora bientôt…</span>
            </div>
          </li>
        )}
      </ul>

      <LoveRose open={open === 'jetaime'} onClose={() => setOpen(null)} />
      <GlaieulFlower open={open === 'glaieul'} onClose={() => setOpen(null)} />
      <LilyEgg open={open === 'lys'} onClose={() => setOpen(null)} />
      <NympheaFlower open={open === 'nymphea'} onClose={() => setOpen(null)} />
    </Page>
  )
}
