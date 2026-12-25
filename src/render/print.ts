import * as pc from "playcanvas";
import { rng } from "./geometry";

/** What is printed on the fabrics, boards and screens of the race. Invented events, on real slopes. */
export const SITE_TITLES: Record<string, string> = {
  cortina: "CORTINA D'AMPEZZO", planai: "SCHLADMING", adelboden: "ADELBODEN", wengen: "WENGEN",
};
export const EVENT_TITLES: Record<string, string> = { SG: "SUPER-G", GS: "GIANT SLALOM", SL: "SLALOM", DH: "DOWNHILL" };

export type Paint = CanvasRenderingContext2D;
/** The lettering of the game, slanted on fabric and upright on screens. */
export const lettering = (size: number, slanted = true) => `${slanted ? "italic " : ""}700 ${size}px "Barlow Condensed", "Arial Narrow", Arial, sans-serif`;
/** One line of text round the height `y`, squeezed only when it is longer than `width`. */
export function write(g: Paint, s: string, x: number, y: number, size: number, colour: string, align: CanvasTextAlign = "center", width?: number, slanted = true) {
  g.font = lettering(size, slanted); g.textAlign = align; g.textBaseline = "middle"; g.fillStyle = colour;
  if (width) g.fillText(s, x, y, width); else g.fillText(s, x, y);
}
/** Ridge lines of an invented dolomite skyline. */
export function skyline(g: Paint, w: number, base: number, height: number, colour: string, seed: number) {
  const r = rng(seed);
  g.fillStyle = colour; g.beginPath(); g.moveTo(0, base + height * 2);
  let y = base - height * .3;
  for (let x = 0; x <= w; x += 16 + r() * 34) {
    y = Math.max(base - height, Math.min(base, y + (r() - .5) * height * .62));
    g.lineTo(x, y); if (r() < .28) g.lineTo(x + 9, y + height * .22);
  }
  g.lineTo(w, base); g.lineTo(w, base + height * 2); g.fill();
}

export function canvasTexture(app: pc.AppBase, name: string, canvas: HTMLCanvasElement, clamp = false) {
  const address = clamp ? pc.ADDRESS_CLAMP_TO_EDGE : pc.ADDRESS_REPEAT;
  const texture = new pc.Texture(app.graphicsDevice, { name, mipmaps: true, anisotropy: 8, minFilter: pc.FILTER_LINEAR_MIPMAP_LINEAR, addressU: address, addressV: address });
  texture.setSource(canvas);
  return texture;
}
/** A printed sheet. The lettering of the game may still be loading: the sheet is printed again then. */
export function printed(app: pc.AppBase, name: string, width: number, height: number, paint: (g: Paint) => void, clamp = false) {
  const canvas = document.createElement("canvas"), g = canvas.getContext("2d")!;
  canvas.width = width; canvas.height = height; paint(g);
  const texture = canvasTexture(app, name, canvas, clamp);
  const fonts = [lettering(100), lettering(100, false)];
  if (document.fonts && !fonts.every(font => document.fonts.check(font))) void Promise.all(fonts.map(font => document.fonts.load(font))).then(() => {
    if (!texture.device) return;
    g.clearRect(0, 0, width, height); paint(g); texture.setSource(canvas);
  }, () => undefined);
  return texture;
}
