import { describe, expect, it } from 'vitest'
import { computeCycle, predictionMargin, type Period } from './cycle'
import { cycleDeviations, factorsInCycle, recentFactors, symptomsByPhase } from './cycleInsights'
import type { SymptomEntry } from './symptoms'

const p = (start_date: string, end_date: string | null = null, id = start_date): Period => ({ id, start_date, end_date })
const e = (day: string, items: string[] = [], flow: SymptomEntry['flow'] = null): SymptomEntry => ({ day, items, flow, note: null })

describe('predictionMargin', () => {
  it('reste large et peu fiable avec moins de 2 cycles', () => {
    expect(predictionMargin([28])).toEqual({ margin: 3, confidence: 'faible' })
  })
  it('se resserre avec des cycles réguliers', () => {
    expect(predictionMargin([28, 29, 28, 28])).toEqual({ margin: 1, confidence: 'bonne' })
  })
  it('s’élargit avec des cycles variables', () => {
    const r = predictionMargin([24, 34, 27, 38])
    expect(r.margin).toBe(4)
    expect(r.confidence).toBe('faible')
  })
})

describe('computeCycle : fenêtre des prochaines règles', () => {
  it('encadre la date estimée', () => {
    const s = computeCycle([p('2026-09-01'), p('2026-09-29'), p('2026-10-27'), p('2026-11-24')], [], '2026-12-01')
    if (s.status !== 'ok') throw new Error()
    expect(s.nextPeriod).toBe('2026-12-22')
    expect(s.nextFrom).toBe('2026-12-21')
    expect(s.nextTo).toBe('2026-12-23')
    expect(s.confidence).toBe('bonne')
  })
})

describe('cycleDeviations', () => {
  it('signale des règles de 10 jours ou plus répétées', () => {
    const d = cycleDeviations([p('2026-09-01', '2026-09-11'), p('2026-09-29', '2026-10-09'), p('2026-10-27', '2026-10-31')], [], '2026-11-15')
    expect(d.map((x) => x.id)).toContain('regles-longues')
  })
  it('signale des cycles irréguliers', () => {
    const d = cycleDeviations([p('2026-06-01'), p('2026-06-23'), p('2026-08-02'), p('2026-08-26'), p('2026-09-30')], [], '2026-10-10')
    expect(d.map((x) => x.id)).toContain('irreguliers')
  })
  it('signale des pertes hors règles sur 2 cycles', () => {
    const periods = [p('2026-09-01', '2026-09-05'), p('2026-09-29', '2026-10-03'), p('2026-10-27', '2026-10-31')]
    const d = cycleDeviations(periods, [e('2026-09-15', [], 'spotting'), e('2026-10-12', [], 'spotting')], '2026-11-10')
    expect(d.map((x) => x.id)).toContain('pertes')
  })
  it('ne dit rien pour des cycles ordinaires', () => {
    const periods = [p('2026-08-04', '2026-08-08'), p('2026-09-01', '2026-09-05'), p('2026-09-29', '2026-10-03'), p('2026-10-27', '2026-10-31')]
    expect(cycleDeviations(periods, [e('2026-09-02', [], 'moyen')], '2026-11-10')).toEqual([])
  })
})

describe('facteurs', () => {
  const entries = [e('2026-10-02', ['stress', 'tete']), e('2026-10-20', ['blessure']), e('2026-11-03', ['stress'])]
  it('sont listés par fréquence', () => {
    expect(recentFactors(entries, '2026-11-10')).toEqual(['stress', 'blessure'])
  })
  it('sont rattachés au bon cycle', () => {
    expect(factorsInCycle(entries, '2026-09-29', '2026-10-27').sort()).toEqual(['blessure', 'stress'])
  })
})

describe('symptomsByPhase', () => {
  it('range chaque jour noté dans sa phase', () => {
    const periods = [p('2026-09-01', '2026-09-05'), p('2026-09-29', '2026-10-03'), p('2026-10-27', '2026-10-31')]
    const rows = symptomsByPhase(
      [e('2026-09-02', ['crampes']), e('2026-09-30', ['crampes']), e('2026-10-24', ['crampes', 'stress']), e('2026-09-15', ['tete'])],
      periods,
      '2026-11-10',
    )
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ id: 'crampes', total: 3, counts: { menstruelle: 2, luteale: 1 } })
  })
  it('tient compte de la durée des phases pour dire où un ressenti revient surtout', () => {
    const periods = [p('2026-09-01', '2026-09-03'), p('2026-09-29', '2026-10-01'), p('2026-10-27', '2026-10-29')]
    // « bien » noté à chaque jour noté : partout pareil, pas de phase dominante
    // « crampes » seulement pendant les règles
    const days = ['2026-09-01', '2026-09-02', '2026-09-08', '2026-09-20', '2026-09-24', '2026-09-29', '2026-09-30', '2026-10-06', '2026-10-21']
    const entries = days.map((d) => e(d, ['bien', ...(['2026-09-01', '2026-09-02', '2026-09-29', '2026-09-30'].includes(d) ? ['crampes'] : [])]))
    const rows = symptomsByPhase(entries, periods, '2026-11-10')
    const bien = rows.find((r) => r.id === 'bien')!
    const crampes = rows.find((r) => r.id === 'crampes')!
    expect(bien.peak).toBeNull()
    expect(crampes.peak).toBe('menstruelle')
    expect(crampes.rates.menstruelle).toBe(1)
  })
})
