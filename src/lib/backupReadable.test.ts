import { describe, expect, it } from 'vitest'
import { readableFiles } from './backupReadable'

describe('sauvegarde à lire', () => {
  const files = readableFiles({
    settings: [
      { key: 'his_name', value: 'Lui' },
      { key: 'lily_message', value: 'Message du lys' },
      { key: 'giverny_message', value: 'Mot sur la porte' },
    ],
    milestone_messages: [
      { key: 'months-5', message: 'Cinq mois' },
      { key: 'days-100', message: 'Cent jours' },
    ],
    reasons: [{ text: 'Parce que test', favorite: true, author: 'him', created_at: '2026-12-25T10:00:00Z' }],
    advent_days: [{ date: '2026-12-25', kind: 'lettre', title: 'Joyeux Noël', body: 'Corps', extra: {} }],
    advent_state: [{ date: '2026-12-25', opened_at: '2026-12-25T08:00:00Z', answer: null }],
  })

  it('met chaque fleur avec sa date et son message', () => {
    expect(files['fleurs.txt']).toContain('Le lys bleu')
    expect(files['fleurs.txt']).toContain('25 décembre 2026')
    expect(files['fleurs.txt']).toContain('Message du lys')
    expect(files['fleurs.txt']).toContain('pas encore décidée')
  })

  it('range les mots, le calendrier et le bocal', () => {
    expect(files['mots.txt']).toContain('Mot sur la porte')
    expect(files['mots.txt'].indexOf('100 jours')).toBeLessThan(files['mots.txt'].indexOf('5 mois'))
    expect(files['calendrier-avent.txt']).toContain('Joyeux Noël')
    expect(files['calendrier-avent.txt']).toContain('Ouvert le 25 décembre 2026')
    expect(files['bocal.txt']).toContain('★ Parce que test  (Lui, 25 décembre 2026)')
  })
})
