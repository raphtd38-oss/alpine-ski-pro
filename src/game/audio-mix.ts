/** Continuous, allocation-free controls for the skiing audio layers.
 * Speed is in metres per second; these are mix gains, not measured decibels.
 * An icy edge sound is triggered by loss of grip, not by a specific weather icon.
 */
export interface SkiSoundMix {
  glide: number;
  carving: number;
  ice: number;
  /** Roar of the air on the helmet, and its hiss at the highest speeds. */
  wind: number;
  air: number;
  filterHz: number;
  windFilterHz: number;
  /** Broadband chatter of edges on frozen snow. */
  rattle: number;
  /** Soft snow hiss from deeper shoulder snow. */
  powder: number;
}
export interface SkiSoundExtra {
  chatter?: number;
  skid?: number;
  depth?: number;
  /** Snow reaction on the skis in body weights (1 = standing). The edge
   * sound swells and brightens as the pressure builds through a turn. */
  pressure?: number;
  /** Share of the tuck: the air passes a racer who hides behind his hands with
   * less roar and more hiss. */
  tuck?: number;
}
/** Speed (m/s) at which the wind is loudest: the fastest racers of the game. */
const FASTEST = 36;
const clamp = (n: number, min: number, max: number) =>
  Math.min(max, Math.max(min, n));
export function computeSkiSoundMix(
  speed: number,
  edge: number,
  slip: number,
  active: boolean,
  snowGrip = 1,
  extra: SkiSoundExtra = {},
): SkiSoundMix {
  if (!active) return {
    glide: 0, carving: 0, ice: 0, wind: 0, air: 0, filterHz: 280,
    windFilterHz: 550, rattle: 0, powder: 0,
  };
  const v = clamp(Number.isFinite(speed) ? speed : 0, 0, 70);
  const e = clamp(Number.isFinite(edge) ? Math.abs(edge) : 0, 0, 1.5);
  const s = clamp(Number.isFinite(slip) ? slip : 0, 0, 30);
  const grip = clamp(Number.isFinite(snowGrip) ? snowGrip : 1, 0.5, 1.3);
  const speedFactor = clamp(v / 10, 0, 1);
  const carving = clamp((e - 0.10) * 1.55, 0, 1) * speedFactor;
  const skid = clamp((s - 0.5) / 6, 0, 1);
  // A pressured, hardpack edge also rasps before the ski fully breaks loose.
  // This is a subtle procedural layer, not a substitute for ElevenLabs audio.
  const brittleEdge = clamp((1.035 - grip) * 3.4, 0, 1) *
    carving * 0.23;
  const ice = clamp(
    skid * speedFactor * clamp((1.3 - grip) / 0.5, 0.1, 1) +
      brittleEdge, 0, 1,
  );
  const safe = (n: number | undefined) =>
    clamp(Number.isFinite(n) ? (n as number) : 0, 0, 1);
  const rattle = safe(extra.chatter) * speedFactor *
    (0.6 + safe(extra.skid) * 0.4);
  // Without a pressure reading the mix is the historical one (gain 1).
  const pressure = Number.isFinite(extra.pressure) ? clamp(extra.pressure as number, 0, 3) : 1;
  const pressureLift = clamp(pressure - 1, -1, 1.5);
  const pressureGain = clamp(0.55 + 0.45 * pressure, 0.4, 1.5);
  // The pressure of a turbulent flow grows with the square of its speed: a
  // little less here, or the slalom would have no wind. It never stops growing
  // on the way to the highest speeds (docs/CAMERA.md).
  const rush = clamp(v / FASTEST, 0, 1), tuck = safe(extra.tuck);
  const powder = safe(extra.depth) * clamp(v / 18, 0, 1) *
    (0.5 + 0.5 * clamp(e / 0.6, 0, 1));
  return {
    rattle: clamp(rattle * 0.36, 0, 0.36),
    powder: clamp(powder * 0.40, 0, 0.40),
    glide: 0.55 * clamp(v / 30, 0, 1) ** 0.8,
    carving: clamp(carving * (1 - ice * 0.3) * pressureGain *
      (1 - safe(extra.depth) * 0.6), 0, 0.6),
    ice: clamp(ice * 0.55, 0, 0.55),
    wind: 0.52 * rush ** 1.25 * (1 - 0.15 * tuck),
    air: 0.1 * rush ** 3 * (1 + 0.6 * tuck),
    filterHz: 250 + v * 35 + s * 75 + 260 * pressureLift,
    windFilterHz: 430 + v * 30,
  };
}
