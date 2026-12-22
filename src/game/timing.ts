/** Shared by the race clock and the lightweight lobby. Keep the original
 * finish convention: truncate at the hundredth, never round the time up. */
export const SPLIT_INTERVAL = 5;

export function hundredths(seconds: number): number {
  return Math.floor(Math.max(0, Number.isFinite(seconds) ? seconds : 0) * 100);
}

export function formatClock(cs: number): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(Math.floor(cs / 6000))}:${pad(Math.floor((cs % 6000) / 100))}.${pad(cs % 100)}`;
}

export function formatTime(seconds: number): string {
  return formatClock(hundredths(seconds));
}
