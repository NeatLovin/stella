import { describe, expect, it } from 'vitest'
import type { Settings } from './api'
import { clock, endingYear, isWishRevealed, parseWishes, recapStats, untilLabel, yearEndPhase } from './newyear'

const settings = {
  her_name: 'Elle',
  his_name: 'Lui',
  couple_start: '2026-07-30',
  welcome: 'Un deux trois',
  flower_message: '',
  lily_message: '',
  glaieul_message: '',
  nymphea_message: '',
  giverny_message: '',
  recap_message: '',
  wrap_song: '',
  wrap_playlist: '',
  advent_live: true,
} satisfies Settings

describe('fin d’année', () => {
  it('dévoile les vœux le 31 décembre à 23 h, pas avant', () => {
    expect(isWishRevealed(2026, new Date(2026, 11, 31, 22, 59))).toBe(false)
    expect(isWishRevealed(2026, new Date(2026, 11, 31, 23, 0))).toBe(true)
    expect(isWishRevealed(2026, new Date(2027, 0, 1, 0, 5))).toBe(true)
  })

  it('choisit la bonne carte selon le jour', () => {
    expect(yearEndPhase('2026-12-26')).toBeNull()
    expect(yearEndPhase('2026-12-31')).toBe('eve')
    expect(yearEndPhase('2027-01-01')).toBe('new')
    expect(yearEndPhase('2027-01-08')).toBe('archive')
    expect(endingYear('2026-12-31')).toBe(2026)
    expect(endingYear('2027-06-01')).toBe(2026)
  })

  it('formate les comptes à rebours', () => {
    expect(clock(42 * 60_000 + 17_000)).toBe('00:42:17')
    expect(untilLabel(5 * 3600_000 + 12 * 60_000)).toBe('5 h 12')
    expect(untilLabel(90_000)).toBe('1 min')
  })

  it('lit les vœux au nouveau et à l’ancien format', () => {
    expect(parseWishes('{"her":"A","him":"B"}')).toEqual({ her: 'A', him: 'B' })
    expect(parseWishes('texte seul')).toEqual({ her: 'texte seul' })
  })

  it('calcule le récap de l’année', () => {
    const st = recapStats({
      year: 2026,
      settings,
      reasons: [
        { id: '1', text: 'Parce que un', favorite: false, author: 'him', created_at: '2026-10-22T10:00:00Z' },
        { id: '2', text: 'Parce que deux', favorite: false, author: 'her', created_at: '2026-10-27T10:00:00Z' },
        { id: '3', text: 'Parce que trois', favorite: true, author: 'him', created_at: '2026-11-01T10:00:00Z' },
      ],
      timeline: [
        { id: 'b', date_start: '2026-07-30', date_end: null, title: 'Premier baiser', description: 'Un soir', icon: '💫', highlight: true, image_path: null, song_url: 'x' },
        { id: 'a', date_start: '2026-05-26', date_end: null, title: 'Rencontre', description: '', icon: '👋', highlight: false, image_path: null, song_url: null },
      ],
      dedications: [{ id: 'd', created_at: '2026-12-06T10:00:00Z', author: 'her', song_url: 'y', message: 'Pour toi', seen_at: null }],
      adventDays: [
        { date: '2026-12-04', kind: 'bon', title: 'Bon', body: 'Un caprice', extra: {} },
        { date: '2026-12-21', kind: 'voeu', title: 'Vœu', body: '', extra: {} },
      ],
      adventState: [
        { date: '2026-12-04', opened_at: '2026-12-04T08:00:00Z', used_at: null, answer: null },
        { date: '2026-12-21', opened_at: '2026-12-21T08:00:00Z', used_at: null, answer: '{"her":"Mon vœu","him":"Le mien"}' },
      ],
    })
    expect(st.first?.title).toBe('Rencontre')
    expect(st.daysSinceFirst).toBe(219)
    expect(st.daysTogether).toBe(155)
    expect(st.highlights.map((e) => e.title)).toEqual(['Premier baiser'])
    expect(st.reasons).toMatchObject({ total: 3, him: 2, her: 1 })
    expect(st.reasons.firstHim?.text).toBe('Parce que un')
    expect(st.advent).toMatchObject({ opened: 2, couponsLeft: 1, couponsUsed: 0, wishes: 2 })
    expect(st.songs).toBe(2)
    expect(st.words).toBeGreaterThan(10)
  })
})
