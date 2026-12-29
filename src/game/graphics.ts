import type { Quality } from "./types";
export const qualities: Quality[] = ["low", "medium", "high", "ultra"];
export const rates = [0, 30, 60, 90, 120, 144];
export const scales = [50, 65, 75, 85, 100];
export const shadows = [0, 512, 1024, 2048, 4096];
export interface Graphics {
  preset: "custom" | "minimum";
  scale: number;
  shadows: number;
  vegetation: Quality;
  snow: Quality;
  detail: Quality;
  aa: boolean;
}
export function normalizeGraphics(
  raw?: Partial<Graphics>,
): Graphics | undefined {
  if (raw?.preset === "minimum")
    return {
      preset: "minimum",
      scale: 50,
      shadows: 0,
      aa: false,
      vegetation: "low",
      snow: "low",
      detail: "low",
    };
  if (raw?.preset !== "custom") return;
  const tier = (q?: Quality) => (q && qualities.includes(q) ? q : "medium");
  return {
    preset: "custom",
    scale: scales.includes(raw.scale!) ? raw.scale! : 100,
    shadows: shadows.includes(raw.shadows!) ? raw.shadows! : 1024,
    aa: raw.aa === true,
    vegetation: tier(raw.vegetation),
    snow: tier(raw.snow),
    detail: tier(raw.detail),
  };
}
/** A render budget only. Run PlayCanvas update and the fixed clock every tick. */
export class FrameBudget {
  private elapsed = 0;
  render(dt: number, limit: number) {
    if (!limit) return true;
    const period = 1 / limit;
    this.elapsed += dt;
    if (this.elapsed + 1e-8 < period) return false;
    this.elapsed = Math.max(0, this.elapsed - period) % period;
    return true;
  }
}
