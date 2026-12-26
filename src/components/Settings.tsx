import { useState, type ReactNode } from 'react'
import { useSettings, useShowWelcome } from '../context'
import { setSnow, snowEnabled } from '../lib/advent'
import type { ReasonAuthor } from '../lib/api'
import { readMe, writeMe } from '../lib/me'
import { BackupPanel } from './Backup'
import { BottomSheet } from './BottomSheet'

// Réglages de la page « Nous » (petit ⚙︎ en haut à droite) : tout ce qui sert rarement.

const TUTO_KEYS = ['stella.cahier.tuto', 'stella.gardenVisits']

export function SettingsButton({ className = '' }: { className?: string }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Réglages"
        className={`press flex h-11 w-11 items-center justify-center rounded-full text-mist/70 hover:bg-white/5 hover:text-starlight ${className}`}
      >
        <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
        </svg>
      </button>
      <BottomSheet open={open} onClose={() => setOpen(false)} label="Réglages">
        {open && <SettingsPanel onClose={() => setOpen(false)} />}
      </BottomSheet>
    </>
  )
}

function SettingsPanel({ onClose }: { onClose: () => void }) {
  const { her_name, his_name, welcome } = useSettings()
  const showWelcome = useShowWelcome()
  const [me, setMe] = useState<ReasonAuthor | null>(readMe)
  const [snow, setSnowState] = useState(snowEnabled)
  const [reset, setReset] = useState(false)

  return (
    <div className="space-y-7">
      <h2 className="font-display text-3xl font-medium">Réglages</h2>

      <Section title="Ce téléphone est à">
        <div className="flex gap-2">
          {(['him', 'her'] as const).map((a) => (
            <button
              key={a}
              type="button"
              aria-pressed={me === a}
              onClick={() => {
                writeMe(a)
                setMe(a)
              }}
              className={`press flex-1 rounded-full border px-4 py-2.5 text-sm ${me === a ? 'border-glow bg-glow/15 text-starlight' : 'border-white/15 text-mist'}`}
            >
              {a === 'him' ? his_name : her_name}
            </button>
          ))}
        </div>
        <p className="mt-2 text-xs text-mist/80">Sert aux dédicaces, aux vœux et aux nouveautés.</p>
      </Section>

      <Section title="Affichage">
        <Toggle
          label="Neige en hiver"
          on={snow}
          onChange={(v) => {
            setSnow(v)
            setSnowState(v)
          }}
        />
      </Section>

      <Section title="Revoir">
        <div className="flex flex-col gap-2">
          {welcome && (
            <RowButton
              onClick={() => {
                onClose()
                window.setTimeout(showWelcome, 250)
              }}
            >
              Relire mon mot
            </RowButton>
          )}
          <RowButton
            onClick={() => {
              try {
                for (const k of TUTO_KEYS) localStorage.removeItem(k)
              } catch {
                // stockage indisponible
              }
              setReset(true)
            }}
          >
            {reset ? 'C’est fait ✦ les tutos réapparaîtront' : 'Revoir les tutos (jardin, cahier)'}
          </RowButton>
        </div>
      </Section>

      <div className="border-t border-white/10 pt-6">
        <BackupPanel />
      </div>
    </div>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <p className="mb-2.5 text-[0.68rem] tracking-[0.32em] text-mist/80 uppercase">{title}</p>
      {children}
    </section>
  )
}

function RowButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="press rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-left text-sm hover:bg-white/10">
      {children}
    </button>
  )
}

function Toggle({ label, on, onChange }: { label: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => onChange(!on)}
      className="press flex w-full items-center justify-between rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-left text-sm"
    >
      {label}
      <span className={`relative h-6 w-11 rounded-full transition-colors ${on ? 'bg-glow' : 'bg-white/15'}`}>
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-starlight transition-all ${on ? 'left-[1.375rem]' : 'left-0.5'}`} />
      </span>
    </button>
  )
}
