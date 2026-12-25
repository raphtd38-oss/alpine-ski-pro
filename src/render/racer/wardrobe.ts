import * as pc from "playcanvas";

/* Colours of the racer: the bib with its number, and the tint of the suit. */

const FONT = "'Barlow Condensed', 'Arial Narrow', Arial, sans-serif";
const NAVY = "#13244f", ORANGE = "#ff4a22";

/** Front and back of a race bib side by side, as unfolded on the model: 53 cm
 * high and about 45 wide each (scripts/racer/assemble.py). */
export function drawBib(canvas: HTMLCanvasElement, bib: number, place: string, accent = ORANGE, dark = NAVY) {
  canvas.width = 2048; canvas.height = 1024;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#f3f5f7"; ctx.fillRect(0, 0, 2048, 1024);
  const line = (text: string, x: number, y: number, size: number, weight: number, width: number, colour: string) => {
    ctx.font = `${weight} ${size}px ${FONT}`; ctx.textAlign = "center"; ctx.textBaseline = "alphabetic"; ctx.fillStyle = colour;
    // The sheet is a sixth wider than the cloth it is printed on.
    const wide = 1.17, k = Math.min(1, width / (ctx.measureText(text).width * wide));
    ctx.save(); ctx.translate(x, y); ctx.scale(wide * k, 1); ctx.fillText(text, 0, 0); ctx.restore();
  };
  for (const x of [512, 1536]) {
    ctx.fillStyle = dark; ctx.fillRect(x - 512, 0, 1024, 196); ctx.fillRect(x - 512, 868, 1024, 156);
    ctx.fillStyle = accent; ctx.fillRect(x - 512, 196, 1024, 15); ctx.fillRect(x - 512, 853, 1024, 15);
    line(place.toUpperCase(), x, 300, 86, 700, 460, dark);
    line(String(bib), x, 722, 500, 800, 470, "#0b1220");
    line("ALPINE SKI PRO", x, 962, 82, 800, 520, "#ffffff");
  }
}
export function bibTexture(app: pc.AppBase, bib: number, place: string) {
  const canvas = document.createElement("canvas");
  drawBib(canvas, bib, place);
  const texture = new pc.Texture(app.graphicsDevice, { name: "Race bib " + bib, width: 2048, height: 1024, format: pc.PIXELFORMAT_SRGBA8, mipmaps: true, flipY: false,
    addressU: pc.ADDRESS_CLAMP_TO_EDGE, addressV: pc.ADDRESS_CLAMP_TO_EDGE, minFilter: pc.FILTER_LINEAR_MIPMAP_LINEAR, magFilter: pc.FILTER_LINEAR });
  texture.anisotropy = 8;
  texture.setSource(canvas);
  // The lettering of the game may still be loading: print it again then.
  void document.fonts?.load(`800 100px 'Barlow Condensed'`).then(() => { if (texture.device) { drawBib(canvas, bib, place); texture.setSource(canvas); } }, () => undefined);
  return texture;
}

/** The accent of the authored textures, a full orange, takes the colour of the
 * suit chosen in the settings. Nothing else in them is that saturated. */
const ACCENT_GLSL = `
uniform vec3 material_accent;
vec3 accented(vec3 c) {
	return mix(c, material_accent * min(1.0, c.r * 1.04), smoothstep(0.30, 0.62, c.r - max(c.g * 1.15, c.b * 1.6)));
}
`, ACCENT_WGSL = `
uniform material_accent: vec3f;
fn accented(c: vec3f) -> vec3f {
	return mix(c, uniform.material_accent * min(1.0, c.r * 1.04), smoothstep(0.30, 0.62, c.r - max(c.g * 1.15, c.b * 1.6)));
}
`;
export function takeAccent(material: pc.StandardMaterial, device: pc.GraphicsDevice) {
  for (const [language, code] of [[pc.SHADERLANGUAGE_GLSL, ACCENT_GLSL], [pc.SHADERLANGUAGE_WGSL, ACCENT_WGSL]] as const) {
    const chunks = material.getShaderChunks(language), stock = pc.ShaderChunks.get(device, language).get("diffusePS")!;
    const body = stock.replace(/dAlbedo \*= albedoTexture;/, "dAlbedo *= accented(albedoTexture);").replace(/dAlbedo = dAlbedo \* albedoTexture;/, "dAlbedo = dAlbedo * accented(albedoTexture);");
    if (body === stock) throw new Error("The diffuse chunk of the engine has changed: accent of the racer");
    chunks.set("diffusePS", code + body);
  }
  material.shaderChunksVersion = pc.version.split(".").slice(0, 2).join(".");
}
/** A red keeps no more blue than green: in the sun, the tone curve of the
 * picture would turn it pink. */
export function accentOf(colour: string) {
  const c = new pc.Color().fromString(colour).linear(), red = c.r > 4 * Math.max(c.g, c.b);
  return [c.r, c.g, red ? Math.min(c.b, 1.1 * c.g) : c.b];
}
export function setAccent(material: pc.StandardMaterial, colour: string) { material.setParameter("material_accent", accentOf(colour)); }
