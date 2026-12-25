import { courseSite } from "../game/course";
import type { Course } from "../game/types";
import { VALANCES } from "./finish-plan";
import type { Rect } from "./mesh-batch";
import { EVENT_TITLES, type Paint, SITE_TITLES, skyline, write } from "./print";

/* Everything printed at the finish, on one sheet: the header of the arch, the
 * skirts of the stands, the valances of the tents, signs and backdrop. Invented
 * event, no real sponsor. */
export const LIME = "#a9cb3c", ICE = "#8fc4e6";
const NAVY = "#16315f", BLUE = "#1d58a6", WHITE = "#eef2f5";
/** The printed sheet, and where each print is on it. */
export const SHEET = { width: 2048, height: 1536 } as const;
const px = (x: number, y: number, w: number, h: number, edge = 2): Rect => [(x + edge) / SHEET.width, (y + edge) / SHEET.height, (x + w - edge) / SHEET.width, (y + h - edge) / SHEET.height];
/** The print of the arch is twice as long as the sheet: its second half lies under the first. */
const ARCH_PRINT = { width: 4096, height: 222 } as const;
/** The print over a tent. */
export const valance = (title: typeof VALANCES[number]) => { const k = VALANCES.indexOf(title); return px(k % 2 * 1024, 859 + Math.floor(k / 2) * 79, 1024, 79); };
const AT = { skirt: [0, 444, 2048, 179], sign: [0, 623, 2048, 157], cabin: [1024, 780, 760, 73], blank: [1800, 784, 240, 68],
  backdrop: [0, 1017, 1100, 480], tower: [1104, 1017, 460, 212], pad: [1568, 1017, 476, 340], flank: [1104, 1361, 940, 121] } as const;
export const PRINTS: Readonly<Record<string, Rect>> = {
  "front web": px(...AT.skirt), "side web": px(...AT.flank), "cabin sign": px(...AT.cabin), backdrop: px(...AT.backdrop), "tower pad": px(...AT.pad), "tower web": px(...AT.tower),
};
export const BLANK = px(...AT.blank);
/** Half of a rectangle of the sheet, or another share of its width. */
const part = ([a, b, c, d]: Rect, from: number, to: number): Rect => [a + (c - a) * from, b, a + (c - a) * to, d];
/** The panel of the arch that goes from share `a` to share `b` of its width. */
export const archPanel = (a: number, b: number) => { const row = a < .5 - 1e-6 ? 0 : 1; return part(px(0, row * ARCH_PRINT.height, 2048, ARCH_PRINT.height), 2 * a - row, 2 * b - row); };
/** The sign under the giant screen: its left or its right half. */
export const screenSign = (right: boolean) => part(px(...AT.sign), right ? .5 : 0, right ? 1 : .5);

/** What is printed for the event: its place, its race, its name. */
export function paintFinish(g: Paint, course: Course) {
  const site = SITE_TITLES[courseSite(course) ?? ""] ?? "ALPINE SKI PRO", event = EVENT_TITLES[course.id];
  const area = ([x, y, w, h]: readonly [number, number, number, number], colour: string, draw: (w: number, h: number) => void) => {
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); g.fillStyle = colour; g.fillRect(0, 0, w, h); draw(w, h); g.restore();
  };
  const slash = (x: number, width: number, h: number, colour: string) => {
    g.fillStyle = colour; g.beginPath(); g.moveTo(x + h * .42, 0); g.lineTo(x + h * .42 + width, 0); g.lineTo(x + width, h); g.lineTo(x, h); g.fill();
  };
  const field = (x: number, w: number, h: number, colour: string) => { slash(x, w, h, colour); };
  g.fillStyle = NAVY; g.fillRect(0, 0, SHEET.width, SHEET.height);
  for (const row of [0, 1]) area([0, row * ARCH_PRINT.height, 2048, ARCH_PRINT.height], BLUE, () => {
    const { width: w, height: h } = ARCH_PRINT;
    g.translate(-2048 * row, 0);
    g.fillStyle = WHITE; g.fillRect(0, 0, w * .31, h);
    skyline(g, w * .34, h * .80, 105, "#d3e4f0", 23); skyline(g, w * .34, h * .98, 72, "#b3d0e6", 9);
    field(w * .29, w * .42, h, BLUE); slash(w * .29, 92, h, LIME); slash(w * .29 + 118, 26, h, ICE);
    field(w * .69, w * .4, h, NAVY); slash(w * .69, 92, h, LIME); slash(w * .69 + 118, 26, h, ICE);
    write(g, site, w * .148, h * .53, 176, NAVY, "center", w * .27); write(g, "FINISH", w * .5 + 14, h * .55, 236, WHITE); write(g, "ALPINE SKI PRO", w * .867, h * .54, 170, WHITE, "center", w * .235);
  });
  area(AT.skirt, BLUE, (w, h) => {
    g.fillStyle = WHITE; g.fillRect(0, 0, w * .32, h); skyline(g, w * .35, h * .92, 74, "#c9deee", 41);
    field(w * .31, w * .5, h, BLUE); field(w * .645, w * .5, h, NAVY); slash(w * .31, 40, h, LIME); slash(w * .645, 40, h, LIME); slash(w * .645 + 52, 12, h, ICE);
    write(g, site, w * .158, h * .54, 122, NAVY, "center", w * .27); write(g, "ALPINE SKI PRO", w * .5, h * .55, 122, WHITE, "center", w * .28); write(g, event, w * .842, h * .55, 122, WHITE, "center", w * .26);
  });
  area(AT.sign, NAVY, (w, h) => {
    slash(-20, 60, h, LIME); slash(56, 18, h, ICE); slash(w - 130, 60, h, LIME); slash(w - 164, 18, h, ICE);
    write(g, site, w * .27, h * .55, 128, WHITE, "center", w * .38); write(g, event, w * .75, h * .55, 128, ICE, "center", w * .38);
  });
  area(AT.flank, BLUE, (w, h) => { slash(34, 54, h, LIME); slash(w - 142, 54, h, LIME); write(g, "ALPINE SKI PRO", w / 2, h * .55, 104, WHITE); });
  area(AT.cabin, NAVY, (w, h) => { write(g, "TIMING  ·  RACE CONTROL", w / 2, h * .56, 58, WHITE); g.fillStyle = LIME; g.fillRect(0, h - 7, w, 7); });
  area(AT.blank, "#d9dfe4", () => {});
  VALANCES.forEach((title, k) => area([k % 2 * 1024, 859 + Math.floor(k / 2) * 79, 1024, 79], k % 2 ? BLUE : NAVY, (w, h) => {
    write(g, title, w / 2, h * .50, 60, WHITE); for (const x of [36, w - 96]) { slash(x, 30, h, LIME); slash(x + 38, 9, h, ICE); }
  }));
  area(AT.backdrop, WHITE, (w, h) => {
    skyline(g, w, h * .99, 120, "#dbe8f1", 77);
    for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) {
      const cx = w * (x + .5) / 5, cy = h * (y + .5) / 5;
      if ((x + y) % 2) { write(g, "ALPINE", cx, cy - 13, 46, NAVY); write(g, "SKI PRO", cx, cy + 22, 33, BLUE); }
      else { g.fillStyle = BLUE; g.fillRect(cx - 88, cy - 32, 176, 64); write(g, (x + 2 * y) % 4 < 2 ? site.split(" ")[0] : event, cx, cy + 2, 40, WHITE, "center", 160); }
    }
  });
  // It goes round the tower: from the side away from the racers, by the one that they come down to, to the one along their snow, and back.
  area(AT.pad, NAVY, (w, h) => {
    for (const k of [0, 2, 4]) { g.fillStyle = BLUE; g.fillRect(w * (k / 4 - .125), 0, w / 4, h); slash(w * k / 4 - h * .21 - 24, 48, h, LIME); slash(w * k / 4 - h * .21 + 36, 13, h, ICE); }
    for (const k of [1, 3]) { g.save(); g.translate(w * k / 4 + 4, h * .5); g.rotate(-Math.PI / 2); write(g, "FINISH", 0, 0, 112, WHITE); g.restore(); }
  });
  area(AT.tower, BLUE, (w, h) => { skyline(g, w, h * .98, 70, "#2b6cbd", 5); slash(-60, 60, h, LIME); slash(w - 70, 60, h, LIME); write(g, "ALPINE", w / 2, h * .32, 84, WHITE); write(g, "SKI PRO", w / 2, h * .70, 66, ICE); });
}
