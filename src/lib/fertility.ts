import { LUTEAL, type CycleState } from "./cycle";
import { diffDays, plusDays, type ISODate } from "./dates";
import { CALIN, type SymptomEntry } from "./symptoms";

// Fertilité estimée au calendrier (sans contraception hormonale, avec le retrait).
// Repères indicatifs : le calendrier ne permet jamais d'affirmer qu'il n'y a « aucun risque ».

export type Fertility = "haute" | "possible" | null;

type Ok = Extract<CycleState, { status: "ok" }>;

/** Jours de marge autour de la fenêtre, selon la fiabilité des prévisions */
const marginOf = (s: Ok) => (s.ovulationIsManual ? 0 : s.usingDefaults || s.confidence === "faible" ? 2 : s.confidence === "moyenne" ? 1 : 0);

/** Ovulations (réelle ou estimée) du cycle en cours et des 2 suivants */
const ovulations = (s: Ok) => [0, 1, 2].map((k) => (k === 0 ? s.ovulation : plusDays(s.nextPeriod, k * s.cycleLength - LUTEAL)));

/** Fenêtres fertiles : 5 jours avant l'ovulation jusqu'au lendemain (+ marge), les plus fertiles = 2 jours avant et le jour même */
export function fertileWindows(s: CycleState): { from: ISODate; to: ISODate; peakFrom: ISODate; peakTo: ISODate }[] {
  if (s.status !== "ok") return [];
  const m = marginOf(s);
  return ovulations(s).map((o) => ({
    from: plusDays(o, -5 - m),
    to: plusDays(o, 1 + m),
    peakFrom: plusDays(o, -2),
    peakTo: o,
  }));
}

export function fertilityOn(day: ISODate, s: CycleState): Fertility {
  if (s.status !== "ok" || day < s.lastStart) return null;
  for (const w of fertileWindows(s)) {
    if (day >= w.peakFrom && day <= w.peakTo) return "haute";
    if (day >= w.from && day <= w.to) return "possible";
  }
  return null;
}

/** Avertissement à l'avance : fenêtre fertile dans 1 à 3 jours, ou en cours */
export function fertileHeadsUp(s: CycleState, today: ISODate): { kind: "soon" | "now"; inDays: number; from: ISODate; to: ISODate } | null {
  for (const w of fertileWindows(s)) {
    if (today > w.to) continue;
    if (today >= w.from) return { kind: "now", inDays: 0, from: w.from, to: w.to };
    const inDays = diffDays(w.from, today);
    return inDays <= 3 ? { kind: "soon", inDays, from: w.from, to: w.to } : null;
  }
  return null;
}

/** Règles en retard (3 jours ou plus) après un ♡ ce cycle : proposer un test */
export function lateAfterCalin(s: CycleState, entries: SymptomEntry[], today: ISODate): { delay: number; fertile: boolean } | null {
  if (s.status !== "ok" || s.phase !== "retard" || s.delay < 3) return null;
  const days = entries.filter((e) => e.day >= s.lastStart && e.day <= today && e.items.includes(CALIN)).map((e) => e.day);
  if (!days.length) return null;
  return { delay: s.delay, fertile: days.some((d) => fertilityOn(d, s) !== null) };
}
