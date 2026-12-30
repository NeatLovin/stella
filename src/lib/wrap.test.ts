import { describe, expect, it } from 'vitest'
import type { BucketItem, Reason, TimelineEvent } from './api'
import { beforeAfter, firstTimes, guessVerdict, monthByMonth, projectsOfYear, songOfYear, topWord, whoWroteRounds } from './wrap'

const ev = (date: string, title: string, extra: Partial<TimelineEvent> = {}): TimelineEvent => ({
  id: date + title,
  date_start: date,
  date_end: null,
  title,
  description: '',
  icon: '✦',
  highlight: false,
  image_path: null,
  song_url: null,
  ...extra,
})
const TRACK = 'https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC'
const TRACK2 = 'https://open.spotify.com/track/7ouMYWpwJ422jRcDASZB7P'

describe('Wrap', () => {
  it('trouve nos premières fois par le titre, sinon les étoiles', () => {
    const m = [ev('2026-05-26', 'Rencontre'), ev('2026-06-02', 'Premier date'), ev('2026-07-30', 'Le premier bisou'), ev('2026-08-01', 'Plage', { highlight: true })]
    expect(firstTimes(m).map((e) => e.title)).toEqual(['Premier date', 'Le premier bisou'])
    expect(firstTimes([ev('2026-05-26', 'A', { highlight: true }), ev('2026-06-01', 'B')]).map((e) => e.title)).toEqual(['A'])
  })

  it('garde un souvenir par mois, de préférence étoilé et avec photo', () => {
    const m = [ev('2026-06-01', 'a'), ev('2026-06-10', 'b', { highlight: true, image_path: 'x' }), ev('2026-08-03', 'c')]
    const r = monthByMonth(m)
    expect(r.map((x) => [x.month, x.event.title, x.count])).toEqual([
      [5, 'b', 2],
      [7, 'c', 1],
    ])
  })

  it('avant / après : première et dernière photo', () => {
    expect(beforeAfter([ev('2026-06-01', 'a', { image_path: 'p1' })])).toBeNull()
    const r = beforeAfter([ev('2026-06-01', 'a', { image_path: 'p1' }), ev('2026-07-01', 'b'), ev('2026-12-01', 'c', { image_path: 'p2' })])
    expect(r?.map((e) => e.title)).toEqual(['a', 'c'])
  })

  it('le mot qui revient le plus, sans petits mots ni prénoms', () => {
    expect(topWord(['Parce que ton sourire', 'Parce que ton sourire et Sarah', 'Sarah Sarah Sarah'], ['Sarah'])).toEqual({ word: 'sourire', count: 2 })
    expect(topWord(['rien de répété'])).toBeNull()
  })

  it('le son de l’année : le choix des réglages, sinon le plus fréquent', () => {
    expect(songOfYear(TRACK2, [], [])).toBe(TRACK2)
    const memories = [ev('2026-06-01', 'a', { song_url: TRACK }), ev('2026-07-01', 'b', { song_url: TRACK2 })]
    const ded = [{ id: '1', created_at: '2026-08-01', author: 'him' as const, song_url: TRACK + '?si=abc', message: '', seen_at: null }]
    expect(songOfYear('', memories, ded)).toBe(TRACK)
    expect(songOfYear(null, [], [])).toBeNull()
  })

  it('projets faits dans l’année et ceux qui restent', () => {
    const b = (done_at: string | null, title = 'x'): BucketItem => ({ id: title, title, category: 'defi', author: 'him', done_at, created_at: '2026-01-01' })
    const r = projectsOfYear([b('2026-09-01', 'Aar'), b('2026-07-01', 'Surströmming'), b(null), b('2025-05-01')], 2026)
    expect(r.done.map((x) => x.title)).toEqual(['Surströmming', 'Aar'])
    expect(r.left).toBe(1)
  })

  it('« Qui a écrit ça ? » mélange les deux et reste stable', () => {
    const reasons: Reason[] = ['a', 'b', 'c', 'd'].map((t, i) => ({ id: t, text: t, favorite: false, author: i < 2 ? 'him' : 'her' }))
    const r = whoWroteRounds(reasons, 2026)
    expect(r).toHaveLength(3)
    expect(new Set(r.map((x) => x.author)).size).toBe(2)
    expect(whoWroteRounds(reasons, 2026)).toEqual(r)
  })

  it('réagit à la réponse de « Devine »', () => {
    expect(guessVerdict(155, 155)).toMatch(/Pile/)
    expect(guessVerdict(153, 155)).toMatch(/près/)
    expect(guessVerdict(80, 155)).toMatch(/plus/)
    expect(guessVerdict(250, 155)).toMatch(/moins/)
  })
})
