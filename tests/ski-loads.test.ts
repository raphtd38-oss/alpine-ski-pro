import { expect, it } from "vitest";
import { SkiLoadMeter } from "../src/game/ski-loads";
import { translator } from "../src/ui/i18n";

it("integrates impulse on each skier side, not the average of percentages", () => {
  const meter = new SkiLoadMeter();
  expect(meter.read()).toBeUndefined();
  // +X in the chase view is the skier's left.
  meter.sample({ normalForceLeft: 0, normalForceRight: 800, height: 0 });
  expect(meter.read()).toEqual({ left: 100, right: 0, newtons: 800 });
  meter.sample({ normalForceLeft: 400, normalForceRight: 0, height: 0 });
  expect(meter.read()).toEqual({ left: 67, right: 33, newtons: 600 });
  for (let i = 0; i < 8; i++)
    meter.sample({ normalForceLeft: 300, normalForceRight: 100, height: 0 });
  expect(meter.read()).toEqual({ left: 25, right: 75, newtons: 400 });
});

it("clears the previous support on flight, unloading and restart", () => {
  const meter = new SkiLoadMeter();
  meter.sample({ normalForceLeft: 100, normalForceRight: 900, height: 0 });
  meter.sample({ normalForceLeft: 0, normalForceRight: 0, height: .7 });
  expect(meter.read()).toBe("air");
  meter.sample({ normalForceLeft: 1500, normalForceRight: 500, height: 0 });
  expect(meter.read()).toEqual({ left: 25, right: 75, newtons: 2000 });
  meter.sample({ normalForceLeft: 2, normalForceRight: 3, height: 0 });
  expect(meter.read()).toBe("unloaded");
  meter.reset();
  expect(meter.read()).toBeUndefined();
  expect(translator("en")("EN VOL")).toBe("AIRBORNE");
});
