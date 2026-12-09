import type { Run } from "./planai";
export type RunResult = { bib: number; status: "OK" | "DNF" | "DSQ"; time: number };
export type Standing = { bib: number; rank: number; first: number; second: number; total: number };
const valid = (r: RunResult) => r.status === "OK" && Number.isFinite(r.time) && r.time > 0;
const sorted = (a: RunResult, b: RunResult) => a.time-b.time || a.bib-b.bib;
/** Competition domain state, separate from training and SG storage.
 * Top 30 valid finishers qualify; second run starts in reverse order.
 * Boundary ties are deliberately resolved by bib pending full FIS tie review.
 * Times are integer hundredths to avoid binary rounding in cumulative rank.
 */
export class SlalomCompetition {
  private results: Record<Run, Map<number, RunResult>> = {1:new Map(),2:new Map()};
  private qualified: number[] | null = null;
  get phase(): "first" | "second" | "complete" {
    if (!this.qualified) return "first";
    return this.qualified.every(bib => this.results[2].has(bib)) ? "complete" : "second";
  }
  record(run: Run, result: RunResult) {
    if (!Number.isSafeInteger(result.bib) || result.bib <= 0 ||
      !["OK","DNF","DSQ"].includes(result.status) ||
      (result.status === "OK" && !valid(result))) throw new Error("invalid result");
    if (run === 1 && this.qualified) throw new Error("first run closed");
    if (run === 2 && !this.qualified?.includes(result.bib)) throw new Error("not qualified");
    if (this.results[run].has(result.bib)) throw new Error("duplicate result");
    this.results[run].set(result.bib, {...result, time: valid(result) ? Math.round(result.time*100)/100 : 0});
  }
  closeFirst(): number[] {
    if (!this.qualified) this.qualified = [...this.results[1].values()]
      .filter(valid).sort(sorted).slice(0,30).reverse().map(r => r.bib);
    return [...this.qualified];
  }
  standings(): Standing[] {
    if (!this.qualified) return [];
    const rows = this.qualified.flatMap(bib => {
      const first=this.results[1].get(bib)!, second=this.results[2].get(bib);
      if (!second || !valid(second)) return [];
      const total=(Math.round(first.time*100)+Math.round(second.time*100))/100;
      return [{bib,rank:0,first:first.time,second:second.time,total}];
    }).sort((a,b)=>a.total-b.total || a.bib-b.bib);
    for(let i=0;i<rows.length;i++) rows[i].rank=i>0 && rows[i].total===rows[i-1].total ? rows[i-1].rank : i+1;
    return rows;
  }
}
