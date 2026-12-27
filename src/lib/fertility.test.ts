import { describe, expect, it } from "vitest";
import { computeCycle, type Period } from "./cycle";
import { fertileHeadsUp, fertilityOn, lateAfterCalin } from "./fertility";

const p = (start_date: string): Period => ({ id: start_date, start_date, end_date: null }) as Period;
// 3 cycles réguliers de 28 jours : bonne confiance, ovulation estimée 14 jours avant les règles
const periods = [p("2026-09-07"), p("2026-10-05"), p("2026-11-02"), p("2026-11-30")];

describe("fertilité au calendrier", () => {
  const state = computeCycle(periods, [], "2026-12-08");
  it("situe la fenêtre fertile autour de l'ovulation estimée", () => {
    expect(state.status === "ok" && state.ovulation).toBe("2026-12-14");
    expect(fertilityOn("2026-12-13", state)).toBe("haute");
    expect(fertilityOn("2026-12-14", state)).toBe("haute");
    expect(fertilityOn("2026-12-10", state)).toBe("possible");
    expect(fertilityOn("2026-12-20", state)).toBeNull();
    expect(fertilityOn("2026-12-02", state)).toBeNull();
  });

  it("prévient quelques jours avant", () => {
    expect(fertileHeadsUp(state, "2026-12-07")).toMatchObject({ kind: "soon", inDays: 2 });
    expect(fertileHeadsUp(state, "2026-12-12")).toMatchObject({ kind: "now" });
    expect(fertileHeadsUp(state, "2026-12-02")).toBeNull();
  });

  it("propose un test après 3 jours de retard s'il y a eu un ♡", () => {
    const late = computeCycle(periods, [], "2027-01-01"); // règles attendues le 28.12
    const calin = (day: string) => ({ day, items: ["calin"], flow: null, note: null });
    expect(lateAfterCalin(late, [calin("2026-12-13")], "2027-01-01")).toEqual({ delay: 4, fertile: true });
    expect(lateAfterCalin(late, [calin("2026-12-22")], "2027-01-01")).toEqual({ delay: 4, fertile: false });
    expect(lateAfterCalin(late, [], "2027-01-01")).toBeNull();
  });
});
