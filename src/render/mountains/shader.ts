import * as pc from "playcanvas";

/* The picture of the mountains is a turn of the horizon seen from one place, high over the start: Blender lit
 * everything in it (sun, sky, shadows of the mountains and of the forests), so the game only looks up in it,
 * for each pixel, the direction in which the painter saw that place. For WebGL2 (GLSL) and WebGPU (WGSL).
 *   mountainsEye    where the painter stood
 *   mountainsView   way of the course (east, north), highest angle of the picture, angle under which its rows
 *                   are twice as high (radians)
 *   mountainsScale  how many pictures in a radian of height, light of a white texel
 * The rates of change of the angles are worked out, not left to the graphics card: its own would draw a line
 * where the turn closes. */
const LIGHT_GLSL = `
uniform sampler2D mountainsMap;
uniform vec3 mountainsEye;
uniform vec4 mountainsView;
uniform vec2 mountainsScale;
vec3 mountainsCompass(vec3 d) {
	return vec3(d.z * mountainsView.x - d.x * mountainsView.y, d.y, d.x * mountainsView.x + d.z * mountainsView.y);
}
vec2 mountainsStep(vec3 d, vec3 s, float across, float low) {
	float flat2 = max(d.x * d.x + d.z * d.z, 0.000001);
	return vec2((d.z * s.x - d.x * s.z) / flat2 * 0.15915494,
		-(across * s.y - d.y * (d.x * s.x + d.z * s.z) / across) / (flat2 + d.y * d.y) * low * mountainsScale.x);
}
vec3 mountainsLight(vec3 place, vec3 stepX, vec3 stepY) {
	vec3 d = mountainsCompass(place - mountainsEye);
	float across = max(length(d.xz), 0.001), height = atan(d.y, across), low = height < -mountainsView.w ? 0.5 : 1.0;
	float row = mountainsView.z - (low < 1.0 ? (height - mountainsView.w) * 0.5 : height);
	vec2 at = vec2(atan(d.x, d.z) * 0.15915494, row * mountainsScale.x);
	return textureGrad(mountainsMap, at, mountainsStep(d, mountainsCompass(stepX), across, low),
		mountainsStep(d, mountainsCompass(stepY), across, low)).rgb * mountainsScale.y;
}
`, LIGHT_WGSL = `
var mountainsMap: texture_2d<f32>;
var mountainsMapSampler: sampler;
uniform mountainsEye: vec3f;
uniform mountainsView: vec4f;
uniform mountainsScale: vec2f;
fn mountainsCompass(d: vec3f) -> vec3f {
	return vec3f(d.z * uniform.mountainsView.x - d.x * uniform.mountainsView.y, d.y, d.x * uniform.mountainsView.x + d.z * uniform.mountainsView.y);
}
fn mountainsStep(d: vec3f, s: vec3f, across: f32, low: f32) -> vec2f {
	let flat2 = max(d.x * d.x + d.z * d.z, 0.000001);
	return vec2f((d.z * s.x - d.x * s.z) / flat2 * 0.15915494,
		-(across * s.y - d.y * (d.x * s.x + d.z * s.z) / across) / (flat2 + d.y * d.y) * low * uniform.mountainsScale.x);
}
fn mountainsLight(place: vec3f, stepX: vec3f, stepY: vec3f) -> vec3f {
	let d = mountainsCompass(place - uniform.mountainsEye);
	let across = max(length(d.xz), 0.001);
	let height = atan2(d.y, across);
	let low = select(1.0, 0.5, height < -uniform.mountainsView.w);
	let row = uniform.mountainsView.z - select(height, (height - uniform.mountainsView.w) * 0.5, low < 1.0);
	let at = vec2f(atan2(d.x, d.z) * 0.15915494, row * uniform.mountainsScale.x);
	return textureSampleGrad(mountainsMap, mountainsMapSampler, at, mountainsStep(d, mountainsCompass(stepX), across, low),
		mountainsStep(d, mountainsCompass(stepY), across, low)).rgb * uniform.mountainsScale.y;
}
`;
/** The far relief shows the picture and nothing else; the haze of the game comes over it. */
const FAR_GLSL = `
void getEmission() { dEmission = mountainsLight(vPositionW, dFdx(vPositionW), dFdy(vPositionW)); }
`, FAR_WGSL = `
fn getEmission() { dEmission = mountainsLight(vPositionW, dpdx(vPositionW), dpdy(vPositionW)); }
`;
/** The ground around the piste turns into the picture over its last stretch (`tPainted`: terrain-shading.ts). */
const NEAR_GLSL = `
void getEmission() {
	vec3 stepX = dFdx(vPositionW), stepY = dFdy(vPositionW);
	dEmission = vec3(0.0);
	if (tPainted > 0.0) dEmission = mountainsLight(vPositionW, stepX, stepY) * tPainted;
}
`, NEAR_WGSL = `
fn getEmission() {
	let stepX = dpdx(vPositionW);
	let stepY = dpdy(vPositionW);
	dEmission = vec3f(0.0);
	if (tPainted > 0.0) { dEmission = mountainsLight(vPositionW, stepX, stepY) * tPainted; }
}
`;

/** Both versions of each part; the unit tests check that they stay in step. */
export const MOUNTAINS_CHUNKS = {
  light: { glsl: LIGHT_GLSL, wgsl: LIGHT_WGSL }, far: { glsl: FAR_GLSL, wgsl: FAR_WGSL }, near: { glsl: NEAR_GLSL, wgsl: NEAR_WGSL },
};

/** `material` gives off the light of the picture: all of it (`far`), or over the edge of the near ground. */
export function shadeMountains(material: pc.StandardMaterial, where: "far" | "near") {
  for (const [language, key] of [[pc.SHADERLANGUAGE_GLSL, "glsl"], [pc.SHADERLANGUAGE_WGSL, "wgsl"]] as const)
    material.getShaderChunks(language).set("emissivePS", MOUNTAINS_CHUNKS.light[key] + MOUNTAINS_CHUNKS[where][key]);
  material.shaderChunksVersion = pc.version.split(".").slice(0, 2).join(".");
}
