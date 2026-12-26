import * as pc from "playcanvas";

/* The parts of the engine's shader that the forest changes, for WebGL2 (GLSL)
 * and WebGPU (WGSL). Each tree is one instance:
 *   distant  line1 foot, height factor · line2 its picture in the atlas (u, v, du, dv)
 *            line3 width, foot and top of the picture, how far it is drawn
 *            back along the light to throw its shadow · line4 tint, part of
 *            its height that the trees in front of it keep from the sun
 *   near     the first three lines hold its axes, their 4th terms its tint,
 *            line4 its foot
 * Blender has lit them (scripts/forest/light.py). A branch knows how much of the
 * sky it sees: the 4th term of its colour. In the second picture of the atlas a
 * distant tree has, in place of its relief, the three numbers that give the
 * light of a point for any side that the sun is on.
 */
const FAR_GLSL = `
attribute vec4 instance_line1;
attribute vec4 instance_line2;
attribute vec4 instance_line3;
attribute vec4 instance_line4;
uniform vec4 forest_eye;
uniform vec4 forest_look;
uniform float forest_rise;
uniform vec3 view_position;
bool forestNear(vec2 foot) {
	vec2 d = foot - forest_eye.xy;
	float l = length(d);
	return l < forest_eye.z && dot(d, forest_look.xy) > forest_eye.w * l - 9.0;
}
mat4 getModelMatrix() {
	vec3 foot = instance_line1.xyz;
	#ifdef SHADOW_PASS
		// It faces the sun. Drawn back along the light, its shadow stays where the
		// tree throws it, and the picture itself is not in it.
		vec2 to = forest_look.zw;
		foot -= vec3(to.x, forest_rise, to.y) * instance_line3.w;
	#else
		vec2 to = normalize(view_position.xz - foot.xz);
	#endif
	float shown = forestNear(instance_line1.xz) ? 0.0 : instance_line1.w;
	foot.y += instance_line3.y * shown;
	return matrix_model * mat4(
		vec4(vec3(to.y, 0.0, -to.x) * instance_line3.x * shown, 0.0),
		vec4(0.0, (instance_line3.z - instance_line3.y) * shown, 0.0, 0.0),
		vec4(to.x, 0.0, to.y, 0.0),
		vec4(foot, 1.0));
}
`, FAR_WGSL = `
attribute instance_line1: vec4f;
attribute instance_line2: vec4f;
attribute instance_line3: vec4f;
attribute instance_line4: vec4f;
uniform forest_eye: vec4f;
uniform forest_look: vec4f;
uniform forest_rise: f32;
uniform view_position: vec3f;
fn forestNear(foot: vec2f) -> bool {
	let d = foot - uniform.forest_eye.xy;
	let l = length(d);
	return l < uniform.forest_eye.z && dot(d, uniform.forest_look.xy) > uniform.forest_eye.w * l - 9.0;
}
fn getModelMatrix() -> mat4x4f {
	var foot = instance_line1.xyz;
	#ifdef SHADOW_PASS
		let to = uniform.forest_look.zw;
		foot = foot - vec3f(to.x, uniform.forest_rise, to.y) * instance_line3.w;
	#else
		let to = normalize(uniform.view_position.xz - foot.xz);
	#endif
	let shown = select(instance_line1.w, 0.0, forestNear(instance_line1.xz));
	foot.y = foot.y + instance_line3.y * shown;
	return uniform.matrix_model * mat4x4f(
		vec4f(vec3f(to.y, 0.0, -to.x) * instance_line3.x * shown, 0.0),
		vec4f(0.0, (instance_line3.z - instance_line3.y) * shown, 0.0, 0.0),
		vec4f(to.x, 0.0, to.y, 0.0),
		vec4f(foot, 1.0));
}
`;
const NEAR_GLSL = `
attribute vec4 instance_line1;
attribute vec4 instance_line2;
attribute vec4 instance_line3;
attribute vec4 instance_line4;
mat4 getModelMatrix() {
	return matrix_model * mat4(vec4(instance_line1.xyz, 0.0), vec4(instance_line2.xyz, 0.0), vec4(instance_line3.xyz, 0.0), instance_line4);
}
`, NEAR_WGSL = `
attribute instance_line1: vec4f;
attribute instance_line2: vec4f;
attribute instance_line3: vec4f;
attribute instance_line4: vec4f;
fn getModelMatrix() -> mat4x4f {
	return uniform.matrix_model * mat4x4f(vec4f(instance_line1.xyz, 0.0), vec4f(instance_line2.xyz, 0.0), vec4f(instance_line3.xyz, 0.0), instance_line4);
}
`;
const FAR_UV_GLSL = `
vec2 getUv0() { return instance_line2.xy + vertex_texCoord0 * instance_line2.zw; }
`, FAR_UV_WGSL = `
fn getUv0() -> vec2f { return instance_line2.xy + vertex_texCoord0 * instance_line2.zw; }
`;
const tint = (value: string, output: string, vec4: string) => `
#ifdef VERTEX_COLOR
	${output}vVertexColor = ${vec4}(${output}vVertexColor.rgb * ${value});
#endif
`;
/* The 4th term of the colour: how much of the sky a branch sees; how far over the shade a point of a distant tree stands. */
const NEAR_TINT = (vec3: string, output: string) => `${vec3}(instance_line1.w, instance_line2.w, instance_line3.w), ${output}vVertexColor.a`, FAR_TINT = "instance_line4.xyz, vertex_position.y - instance_line4.w";
/* `forestSize`: how much smaller than the atlas a tree is drawn, as a power of two. Seen from far away, a needle or a
 * twig covers a part of a texel only: without this the crowns would thin out, then vanish, in the smaller pictures of
 * the atlas. Snow lies where the light comes: the mean of the colours times the mean of the light is less than the mean
 * of both together, and `forestMean` gives the difference back. */
const COVER_GLSL = `
float forestSize = 0.0;
float forestCover(float a, vec2 uv) {
	vec2 t = uv * ATLAS, x = dFdx(t), y = dFdy(t);
	forestSize = clamp(0.5 * log2(max(max(dot(x, x), dot(y, y)), 1e-6)), 0.0, 5.0);
	return a * (1.0 + 0.25 * forestSize);
}
float forestMean() { return 1.0 + SMALL * forestSize * forestSize; }
`, COVER_WGSL = `
var<private> forestSize: f32 = 0.0;
fn forestCover(a: f32, uv: vec2f) -> f32 {
	let t = uv * ATLAS;
	let x = dpdx(t);
	let y = dpdy(t);
	forestSize = clamp(0.5 * log2(max(max(dot(x, x), dot(y, y)), 1e-6)), 0.0, 5.0);
	return a * (1.0 + 0.25 * forestSize);
}
fn forestMean() -> f32 { return 1.0 + SMALL * forestSize * forestSize; }
`;
/* The light of a distant tree: c0 + c1 cos f + c2 sin f of that of the sun, at the angle f from the side of the eye, to the right. */
const LIGHT_GLSL = `
vec3 forestLight = vec3(0.0);
void getNormal() {
	forestLight = texture2DBias({STD_NORMAL_TEXTURE_NAME}, {STD_NORMAL_TEXTURE_UV}, {STD_TEXTURE_BIAS}).xyz * vec3(0.8, 1.2, 1.2) - vec3(0.0, 0.6, 0.6);
	dNormalW = dVertexNormalW;
}
`, LIGHT_WGSL = `
var<private> forestLight: vec3f = vec3f(0.0);
fn getNormal() {
	forestLight = textureSampleBias({STD_NORMAL_TEXTURE_NAME}, {STD_NORMAL_TEXTURE_NAME}Sampler, {STD_NORMAL_TEXTURE_UV}, {STD_TEXTURE_BIAS}).xyz * vec3f(0.8, 1.2, 1.2) - vec3f(0.0, 0.6, 0.6);
	dNormalW = dVertexNormalW;
}
`;
const SUN_GLSL = `
uniform float forest_dark;
float getLightDiffuse(vec3 worldNormal, vec3 viewDir, vec3 lightDirNorm) {
	vec2 eye = worldNormal.xz, sun = -lightDirNorm.xz / max(length(lightDirNorm.xz), 0.0001);
	float light = forestLight.x + forestLight.y * dot(eye, sun) + forestLight.z * (eye.y * sun.x - eye.x * sun.y);
	return max(light, 0.0) * forestMean() * (1.0 - forest_dark * (1.0 - smoothstep(-0.07, 0.07, vVertexColor.a)));
}
`, SUN_WGSL = `
uniform forest_dark: f32;
fn getLightDiffuse(worldNormal: vec3f, viewDir: vec3f, lightDirNorm: vec3f) -> f32 {
	let eye = worldNormal.xz;
	let sun = -lightDirNorm.xz / max(length(lightDirNorm.xz), 0.0001);
	let light = forestLight.x + forestLight.y * dot(eye, sun) + forestLight.z * (eye.y * sun.x - eye.x * sun.y);
	return max(light, 0.0) * forestMean() * (1.0 - uniform.forest_dark * (1.0 - smoothstep(-0.07, 0.07, vVertexColor.a)));
}
`;
/* The light of the sky, after the engine's own part, which gives it for a direction (renamed forestSky).
 * `forest_glow`: light of the sun that the snow and the other trees send back from everywhere. */
const FAR_SKY_GLSL = `
uniform vec3 forest_glow;
void addAmbient(vec3 worldNormal) {
	forestSky(vec3(0.0, 1.0, 0.0));
	dDiffuseLight = (dDiffuseLight + forest_glow) * max(SKY0 + SKY1 * forestLight.x, 0.0) * forestMean();
}
`, FAR_SKY_WGSL = `
uniform forest_glow: vec3f;
fn addAmbient(worldNormal: vec3f) {
	forestSky(vec3f(0.0, 1.0, 0.0));
	dDiffuseLight = (dDiffuseLight + uniform.forest_glow) * max(SKY0 + SKY1 * forestLight.x, 0.0) * forestMean();
}
`, NEAR_SKY_GLSL = `
uniform vec3 forest_glow;
void addAmbient(vec3 worldNormal) {
	forestSky(worldNormal);
	dDiffuseLight = (dDiffuseLight + forest_glow) * vVertexColor.a;
}
`, NEAR_SKY_WGSL = `
uniform forest_glow: vec3f;
fn addAmbient(worldNormal: vec3f) {
	forestSky(worldNormal);
	dDiffuseLight = (dDiffuseLight + uniform.forest_glow) * vVertexColor.a;
}
`;

/** Both versions of each part; the unit tests check that they stay in step. */
export const FOREST_CHUNKS = {
  far: { glsl: FAR_GLSL, wgsl: FAR_WGSL }, near: { glsl: NEAR_GLSL, wgsl: NEAR_WGSL }, uv: { glsl: FAR_UV_GLSL, wgsl: FAR_UV_WGSL }, cover: { glsl: COVER_GLSL, wgsl: COVER_WGSL },
  light: { glsl: LIGHT_GLSL, wgsl: LIGHT_WGSL }, sun: { glsl: SUN_GLSL, wgsl: SUN_WGSL }, farSky: { glsl: FAR_SKY_GLSL, wgsl: FAR_SKY_WGSL }, nearSky: { glsl: NEAR_SKY_GLSL, wgsl: NEAR_SKY_WGSL },
};

/** The material of the trees: `far` for their pictures turned to the eye. */
export function shadeForest(material: pc.StandardMaterial, device: pc.GraphicsDevice, far: boolean, atlas: number, { sky, small }: { sky: number[]; small: number }) {
  const numbers = (part: string) => part.replace("ATLAS", atlas.toFixed(1)).replace("SMALL", small.toFixed(4)).replace("SKY0", sky[0].toFixed(3)).replace("SKY1", sky[1].toFixed(3));
  for (const [language, key] of [[pc.SHADERLANGUAGE_GLSL, "glsl"], [pc.SHADERLANGUAGE_WGSL, "wgsl"]] as const) {
    const chunks = material.getShaderChunks(language), wgsl = key === "wgsl", output = wgsl ? "output." : "", stock = pc.ShaderChunks.get(device, language);
    const change = (name: string, find: RegExp | string, by: string) => {
      const whole = stock.get(name)!, body = whole.replace(find, by);
      if (body === whole) throw new Error(`The part ${name} of the engine has changed: light and cover of the trees`);
      return body;
    };
    chunks.set("transformInstancingVS", FOREST_CHUNKS[far ? "far" : "near"][key]);
    chunks.set("litUserMainEndVS", tint(far ? FAR_TINT : NEAR_TINT(wgsl ? "vec3f" : "vec3", output), output, wgsl ? "vec4f" : "vec4"));
    const read = wgsl ? /dAlpha = dAlpha \* (textureSampleBias\(.*\)\.\{STD_OPACITY_TEXTURE_CHANNEL\});/ : /dAlpha \*= (texture2DBias\(.*\)\.\{STD_OPACITY_TEXTURE_CHANNEL\});/;
    chunks.set("opacityPS", numbers(FOREST_CHUNKS.cover[key]) + change("opacityPS", read, "dAlpha = dAlpha * forestCover($1, {STD_OPACITY_TEXTURE_UV});"));
    chunks.set("ambientPS", change("ambientPS", "addAmbient(", "forestSky(") + numbers(FOREST_CHUNKS[far ? "farSky" : "nearSky"][key]));
    if (!far) continue;
    chunks.set("uv0VS", FOREST_CHUNKS.uv[key]);
    chunks.set("normalMapPS", FOREST_CHUNKS.light[key]);
    chunks.set("lightDiffuseLambertPS", FOREST_CHUNKS.sun[key]);
  }
  // An instancing part of one's own names its attributes itself.
  [pc.SEMANTIC_ATTR11, pc.SEMANTIC_ATTR12, pc.SEMANTIC_ATTR14, pc.SEMANTIC_ATTR15].forEach((semantic, k) => material.setAttribute(`instance_line${k + 1}`, semantic));
  material.shaderChunksVersion = pc.version.split(".").slice(0, 2).join(".");
}
