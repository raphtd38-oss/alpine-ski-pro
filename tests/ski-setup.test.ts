import { describe, expect, it } from "vitest";
import { EQUIPMENT } from "../src/game/course";
import { benchSetup } from "../src/game/setup-bench";
import { FIS_MINIMUM, SETUP_RANGES, STOCK_SKI, defaultSetup, equipmentWithSetup, isStockSetup, normalizeSetup } from "../src/game/ski-setup";
import type { Discipline } from "../src/game/types";

const ALL: Discipline[] = ["SL", "GS", "SG", "DH"];

describe("ski workshop setups", () => {
  it("starts from the race skis of course.ts", () => {
    for (const d of ALL) {
      expect(STOCK_SKI[d]).toEqual({ length: EQUIPMENT[d].length, radius: EQUIPMENT[d].radius });
      const e = equipmentWithSetup(EQUIPMENT[d], defaultSetup(d));
      for (const k of ["length", "radius", "stiffness", "grip", "stability"] as const) expect(e[k]).toBeCloseTo(EQUIPMENT[d][k], 9);
      expect(equipmentWithSetup(EQUIPMENT[d], null)).toBe(EQUIPMENT[d]);
      expect(isStockSetup(d, defaultSetup(d))).toBe(true);
    }
  });

  it("keeps every setting inside the FIS equipment rules", () => {
    for (const d of ALL) {
      const r = SETUP_RANGES[d], fis = FIS_MINIMUM[d];
      expect(r.length[0]).toBeGreaterThanOrEqual(fis.length);
      if (fis.radius) expect(r.radius[0]).toBeGreaterThanOrEqual(fis.radius);
      const low = normalizeSetup(d, { length: 1, radius: 1, flex: 10, edgeAngle: 80 });
      expect(low).toEqual({ length: r.length[0], radius: r.radius[0], flex: r.flex[0], edgeAngle: r.edgeAngle[0] });
      expect(normalizeSetup(d, { length: "x", flex: NaN })).toEqual(defaultSetup(d));
      for (const k of ["length", "radius"] as const) {
        const def = defaultSetup(d)[k];
        expect(def).toBeGreaterThanOrEqual(r[k][0]);
        expect(def).toBeLessThanOrEqual(r[k][1]);
      }
    }
  });

  it("changes what the skis do on snow, measured on the game physics", () => {
    const d: Discipline = "GS", stock = benchSetup(d, EQUIPMENT[d]);
    const long = benchSetup(d, equipmentWithSetup(EQUIPMENT[d], { ...defaultSetup(d), radius: 35 }));
    const sharp = benchSetup(d, equipmentWithSetup(EQUIPMENT[d], { ...defaultSetup(d), edgeAngle: 86 }));
    const blunt = benchSetup(d, equipmentWithSetup(EQUIPMENT[d], { ...defaultSetup(d), edgeAngle: 88 }));
    console.info("bench", JSON.stringify({ stock, long, sharp, blunt }));
    for (const r of stock) { expect(r.g).toBeGreaterThan(.3); expect(r.g).toBeLessThan(3); }
    expect(long.map(r => r.g)).not.toEqual(stock.map(r => r.g));
    expect(sharp.reduce((a, r) => a + r.g, 0)).toBeGreaterThan(blunt.reduce((a, r) => a + r.g, 0));
  }, 60000);
});
