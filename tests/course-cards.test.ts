// The lobby shows each course before its terrain is loaded, and the race shows
// the metres left. Both must be the distance really skied: the first cards gave
// the projection on the start-finish line, 466 m for a slalom of 565 m.
import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { configureMeasuredCourse, courseCenterX, COURSES, EQUIPMENT, remainingOnSnow, terrainHeight } from "../src/game/course";
import { COURSE_CARDS } from "../src/ui/course-cards";

(globalThis as { fetch: unknown }).fetch = async (u: URL) => {
  const b = readFileSync(u);
  return { ok: true, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), json: async () => JSON.parse(b.toString()) };
};
const metres = (text: string) => Number(text.replace(/[^\d,]/g, "").replace(",", "."));

describe.each(COURSE_CARDS.map(card => [card.id, card] as const))("lobby card of %s", (id, card) => {
  it("announces the length and drop of the course on the snow", async () => {
    const c = await configureMeasuredCourse(new URL("../public/terrain/", import.meta.url), id);
    expect(Math.abs(metres(card.length) - remainingOnSnow(0, c))).toBeLessThan(1);
    const height = (z: number) => terrainHeight(courseCenterX(z, c), z, c);
    expect(Math.abs(metres(card.drop) - (height(0) - height(c.length)))).toBeLessThan(2.5);
    expect(metres(card.ski) / 100).toBeCloseTo(EQUIPMENT[id].length, 2);
    expect(metres(card.radius)).toBe(EQUIPMENT[id].radius);
  });
  it("counts the metres left down to the finish line", () => {
    const c = COURSES[id];
    // Never shorter than the projection: 5 m of it are up to 24 m of snow in
    // the traverses of Cortina.
    for (let z = 5; z < c.length; z += 5)
      expect(remainingOnSnow(z - 5, c) - remainingOnSnow(z, c)).toBeGreaterThanOrEqual(5);
    expect(remainingOnSnow(c.length, c)).toBe(0);
    expect(remainingOnSnow(c.length + 30, c)).toBe(0);
  });
});
