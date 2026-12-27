import { averageCycleLength, averagePeriodLength, type Period } from "./cycle";
import { diffDays, plusDays, type ISODate } from "./dates";
import { isSymptom, SYMPTOMS, type SymptomEntry } from "./symptoms";

// Ce qu'on tire de l'historique : les écarts à surveiller, et à quel moment du cycle reviennent les symptômes.

const SIX_MONTHS = 183;

export interface Deviation {
  id: "regles-longues" | "irreguliers" | "courts" | "espaces" | "pertes";
  title: string;
  text: string;
}

const sortedPast = (periods: Period[], today: ISODate) =>
  periods
    .filter((p) => p.start_date <= today)
    .sort((a, b) => a.start_date.localeCompare(b.start_date));

/** Pour un jour donné, l'index du cycle (dans `starts`) qui le contient, ou -1 */
function cycleIndexOf(day: ISODate, starts: ISODate[]): number {
  let c = -1;
  while (c + 1 < starts.length && starts[c + 1] <= day) c++;
  return c;
}

/**
 * Écarts du cycle sur les 6 derniers mois, sur le modèle des « cycle deviations » d'Apple Santé :
 * règles de 10 jours ou plus (2 fois), cycles qui varient de 17 jours ou plus, cycles de moins de 21 jours (2 fois),
 * 2 règles ou moins en 6 mois (seulement avec 6 mois de suivi), petites pertes hors règles sur 2 cycles.
 */
export function cycleDeviations(
  periods: Period[],
  entries: SymptomEntry[],
  today: ISODate,
): Deviation[] {
  const past = sortedPast(periods, today);
  const since = plusDays(today, -SIX_MONTHS);
  const out: Deviation[] = [];

  const long = past.filter(
    (p) =>
      p.end_date &&
      p.start_date >= since &&
      diffDays(p.end_date, p.start_date) + 1 >= 10,
  );
  if (long.length >= 2)
    out.push({
      id: "regles-longues",
      title: "Règles longues",
      text: `10 jours ou plus, ${long.length} fois ces 6 derniers mois.`,
    });

  const lengths: number[] = [];
  for (let i = 0; i + 1 < past.length; i++) {
    if (past[i].start_date >= since)
      lengths.push(diffDays(past[i + 1].start_date, past[i].start_date));
  }
  const counted = lengths.filter((l) => l <= 90);
  if (counted.length >= 3) {
    const min = Math.min(...counted);
    const max = Math.max(...counted);
    if (max - min >= 17)
      out.push({
        id: "irreguliers",
        title: "Cycles irréguliers",
        text: `De ${min} à ${max} jours ces 6 derniers mois, soit ${max - min} jours d’écart.`,
      });
  }
  const short = counted.filter((l) => l < 21);
  if (short.length >= 2)
    out.push({
      id: "courts",
      title: "Cycles courts",
      text: `Moins de 21 jours, ${short.length} fois ces 6 derniers mois.`,
    });

  const tracked = past.length > 0 && past[0].start_date <= since;
  const recent = past.filter((p) => p.start_date >= since).length;
  if (tracked && recent <= 2)
    out.push({
      id: "espaces",
      title: "Règles espacées",
      text: `${recent} fois seulement en 6 mois.`,
    });

  // Petites pertes (ou flux noté) un jour hors des règles
  const periodLength = averagePeriodLength(past);
  const starts = past.map((p) => p.start_date);
  const inPeriod = (d: ISODate) =>
    past.some(
      (p) =>
        d >= p.start_date &&
        d <= (p.end_date ?? plusDays(p.start_date, periodLength - 1)),
    );
  const spottingCycles = new Set(
    entries
      .filter(
        (e) => e.flow && e.day >= since && e.day <= today && !inPeriod(e.day),
      )
      .map((e) => cycleIndexOf(e.day, starts)),
  );
  if (spottingCycles.size >= 2)
    out.push({
      id: "pertes",
      title: "Pertes entre les règles",
      text: `Sur ${spottingCycles.size} cycles ces 6 derniers mois.`,
    });

  return out;
}

/** Facteurs notés (stress, maladie…) sur les 6 derniers mois, du plus fréquent au moins fréquent */
export function recentFactors(
  entries: SymptomEntry[],
  today: ISODate,
): string[] {
  const since = plusDays(today, -SIX_MONTHS);
  const counts = new Map<string, number>();
  for (const e of entries) {
    if (e.day < since || e.day > today) continue;
    for (const id of e.items)
      if (SYMPTOMS[id]?.factor) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id);
}

/** Facteurs notés pendant le cycle qui commence à `start` (jusqu'au début du suivant) */
export function factorsInCycle(
  entries: SymptomEntry[],
  start: ISODate,
  nextStart: ISODate | null,
): string[] {
  const ids = new Set<string>();
  for (const e of entries) {
    if (e.day < start || (nextStart && e.day >= nextStart)) continue;
    for (const id of e.items) if (SYMPTOMS[id]?.factor) ids.add(id);
  }
  return [...ids];
}

export const PHASES = [
  "menstruelle",
  "folliculaire",
  "ovulation",
  "luteale",
] as const;
export type PhaseKey = (typeof PHASES)[number];

export interface PhaseRow {
  id: string;
  /** Nombre de jours notés dans chaque phase */
  counts: Record<PhaseKey, number>;
  total: number;
  /** Part des jours notés de chaque phase où ce ressenti apparaît (les phases n'ont pas la même durée) */
  rates: Record<PhaseKey, number>;
  /** La phase où il revient nettement plus souvent qu'ailleurs, s'il y en a une */
  peak: PhaseKey | null;
}

/**
 * Pour chaque symptôme noté au moins 2 fois : dans quelle phase il a été noté.
 * La phase d'un jour se lit dans son propre cycle : règles réelles (ou durée moyenne), ovulation
 * 14 jours avant les règles suivantes (± 1 jour), sinon folliculaire avant et lutéale après.
 */
export function symptomsByPhase(
  entries: SymptomEntry[],
  periods: Period[],
  today: ISODate,
): PhaseRow[] {
  const past = sortedPast(periods, today);
  if (!past.length) return [];
  const starts = past.map((p) => p.start_date);
  const avgCycle = averageCycleLength(past).length;
  const avgPeriod = averagePeriodLength(past);

  const phaseOf = (day: ISODate): PhaseKey | null => {
    const c = cycleIndexOf(day, starts);
    if (c < 0) return null;
    const p = past[c];
    const dayIdx = diffDays(day, p.start_date) + 1;
    const periodLen = p.end_date
      ? diffDays(p.end_date, p.start_date) + 1
      : avgPeriod;
    if (dayIdx <= periodLen) return "menstruelle";
    const cycleLen =
      c + 1 < past.length
        ? diffDays(past[c + 1].start_date, p.start_date)
        : avgCycle;
    const ovIdx = cycleLen - 14 + 1;
    if (Math.abs(dayIdx - ovIdx) <= 1) return "ovulation";
    return dayIdx < ovIdx ? "folliculaire" : "luteale";
  };

  const rows = new Map<string, PhaseRow>();
  const logged: Record<PhaseKey, number> = { menstruelle: 0, folliculaire: 0, ovulation: 0, luteale: 0 };
  for (const e of entries) {
    if (e.day > today) continue;
    const phase = phaseOf(e.day);
    if (!phase) continue;
    if (e.items.some((id) => isSymptom(SYMPTOMS[id]))) logged[phase]++;
    for (const id of e.items) {
      const s = SYMPTOMS[id];
      if (!s || !isSymptom(s)) continue;
      const row = rows.get(id) ?? {
        id,
        counts: { menstruelle: 0, folliculaire: 0, ovulation: 0, luteale: 0 },
        total: 0,
        rates: { menstruelle: 0, folliculaire: 0, ovulation: 0, luteale: 0 },
        peak: null,
      };
      row.counts[phase]++;
      row.total++;
      rows.set(id, row);
    }
  }
  const phases: PhaseKey[] = ["menstruelle", "folliculaire", "ovulation", "luteale"];
  for (const r of rows.values()) {
    for (const ph of phases) r.rates[ph] = logged[ph] ? r.counts[ph] / logged[ph] : 0;
    const best = phases.reduce((a, b) => (r.rates[b] > r.rates[a] ? b : a));
    const others = phases.filter((ph) => ph !== best && logged[ph] > 0);
    const avgOthers = others.length ? others.reduce((s, ph) => s + r.rates[ph], 0) / others.length : 0;
    // « Surtout » seulement si c'est net : au moins 2 jours et 1,5 fois plus fréquent que la moyenne des autres phases
    r.peak = r.counts[best] >= 2 && logged[best] >= 3 && r.rates[best] >= Math.max(0.15, avgOthers * 1.5) ? best : null;
  }
  return [...rows.values()]
    .filter((r) => r.total >= 2)
    .sort((a, b) => b.total - a.total || a.id.localeCompare(b.id));
}
