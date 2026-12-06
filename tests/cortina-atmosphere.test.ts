import { describe, expect, it } from "vitest";
import { COURSES } from "../src/game/course";
import {
  CORTINA_2026, CORTINA_TURN_WAYPOINTS,
  superGCenterX,
} from "../src/game/superg";

describe("Cortina race environment layout", () => {
  it("preserves the surveyed race measurements, without inventing gate GPS", () => {
    expect(CORTINA_2026.officialCourseLengthM).toBe(2105);
    expect(CORTINA_2026.verticalDropM).toBe(635);
    expect(CORTINA_TURN_WAYPOINTS).toHaveLength(24);
    expect(superGCenterX(970)).toBeGreaterThan(100);
  });

  it("sets large, sustained arcs from the start wand to the actual finish arch", () => {
    const course = COURSES.SG;
    const points = [{ x: 0, z: 3 }, ...course.gates, { x: 0, z: course.length }];
    const headings = points.slice(1).map((next, i) =>
      Math.atan2(next.x - points[i].x, next.z - points[i].z));
    const turns = headings.slice(1).map((heading, i) =>
      Math.abs(heading - headings[i]) * 180 / Math.PI);
    expect(Math.max(...turns)).toBeLessThan(26);
    expect(Math.min(...headings)).toBeLessThan(-0.55);
    expect(Math.max(...headings)).toBeGreaterThan(0.55);
    const opening = course.gates.slice(0, 5);
    expect(opening[0].width / 2 - Math.abs(opening[0].x)).toBeGreaterThan(7);
    expect(opening.some(gate => gate.x + gate.width / 2 < 0)).toBe(true);
    expect(opening.some(gate => gate.x - gate.width / 2 > 0)).toBe(true);
    for (const gate of course.gates) {
      const offset = Math.abs(gate.x - superGCenterX(gate.z));
      expect(offset + gate.width / 2 + 5).toBeLessThan(course.width / 2);
    }
  });
});
