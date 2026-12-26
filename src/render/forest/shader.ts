import * as pc from "playcanvas";

/* The parts of the engine's shader that the forest changes, for WebGL2 (GLSL)
 * and WebGPU (WGSL). Each tree is one instance:
 *   distant  line1 foot, height factor · line2 its picture in the atlas (u, v, du, dv)
 *            line3 width, foot and top of the picture, how far it is drawn
 *            back along the light to throw its shadow · line4 tint, part of
 *            its height that the trees in front of it keep from the sun
 *   near     the first three lines hold its axes, their 4th terms its tint,
 *            line4 its foot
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
/* The 4th term of the colour, free here, tells a distant tree how far over the shade a point of it stands. */
const nearTint = (vec3: string) => `${vec3}(instance_line1.w, instance_line2.w, instance_line3.w), 1.0`, FAR_TINT = "instance_line4.xyz, vertex_position.y - instance_line4.w";
const SUN_GLSL = `
uniform float forest_dark;
float getLightDiffuse(vec3 worldNormal, vec3 viewDir, vec3 lightDirNorm) {
	return max(dot(worldNormal, -lightDirNorm), 0.0) * (1.0 - forest_dark * (1.0 - smoothstep(-0.07, 0.07, vVertexColor.a)));
}
`, SUN_WGSL = `
uniform forest_dark: f32;
fn getLightDiffuse(worldNormal: vec3f, viewDir: vec3f, lightDirNorm: vec3f) -> f32 {
	return max(dot(worldNormal, -lightDirNorm), 0.0) * (1.0 - uniform.forest_dark * (1.0 - smoothstep(-0.07, 0.07, vVertexColor.a)));
}
`;
/* Seen from far away, a needle or a twig covers a part of a texel only: without
 * this the crowns would thin out, then vanish, in the smaller pictures of the
 * atlas. */
const COVER_GLSL = `
float forestCover(float a, vec2 uv) {
	vec2 t = uv * ATLAS, x = dFdx(t), y = dFdy(t);
	return a * (1.0 + 0.125 * max(0.0, log2(max(max(dot(x, x), dot(y, y)), 1e-6))));
}
`, COVER_WGSL = `
fn forestCover(a: f32, uv: vec2f) -> f32 {
	let t = uv * ATLAS;
	let x = dpdx(t);
	let y = dpdy(t);
	return a * (1.0 + 0.125 * max(0.0, log2(max(max(dot(x, x), dot(y, y)), 1e-6))));
}
`;

/** Both versions of each part; the unit tests check that they stay in step. */
export const FOREST_CHUNKS = {
  far: { glsl: FAR_GLSL, wgsl: FAR_WGSL }, near: { glsl: NEAR_GLSL, wgsl: NEAR_WGSL },
  uv: { glsl: FAR_UV_GLSL, wgsl: FAR_UV_WGSL }, cover: { glsl: COVER_GLSL, wgsl: COVER_WGSL }, sun: { glsl: SUN_GLSL, wgsl: SUN_WGSL },
};

/** The material of the trees: `far` for their pictures turned to the eye. */
export function shadeForest(material: pc.StandardMaterial, device: pc.GraphicsDevice, far: boolean, atlas: number) {
  for (const [language, key] of [[pc.SHADERLANGUAGE_GLSL, "glsl"], [pc.SHADERLANGUAGE_WGSL, "wgsl"]] as const) {
    const chunks = material.getShaderChunks(language), wgsl = key === "wgsl", stock = pc.ShaderChunks.get(device, language).get("opacityPS")!;
    chunks.set("transformInstancingVS", FOREST_CHUNKS[far ? "far" : "near"][key]);
    if (far) { chunks.set("uv0VS", FOREST_CHUNKS.uv[key]); chunks.set("lightDiffuseLambertPS", FOREST_CHUNKS.sun[key]); }
    chunks.set("litUserMainEndVS", tint(far ? FAR_TINT : nearTint(wgsl ? "vec3f" : "vec3"), wgsl ? "output." : "", wgsl ? "vec4f" : "vec4"));
    const read = wgsl ? /dAlpha = dAlpha \* (textureSampleBias\(.*\)\.\{STD_OPACITY_TEXTURE_CHANNEL\});/ : /dAlpha \*= (texture2DBias\(.*\)\.\{STD_OPACITY_TEXTURE_CHANNEL\});/;
    const body = stock.replace(read, "dAlpha = dAlpha * forestCover($1, {STD_OPACITY_TEXTURE_UV});");
    if (body === stock) throw new Error("The opacity chunk of the engine has changed: cover of the trees");
    chunks.set("opacityPS", FOREST_CHUNKS.cover[key].replace("ATLAS", atlas.toFixed(1)) + body);
  }
  // An instancing part of one's own names its attributes itself.
  [pc.SEMANTIC_ATTR11, pc.SEMANTIC_ATTR12, pc.SEMANTIC_ATTR14, pc.SEMANTIC_ATTR15].forEach((semantic, k) => material.setAttribute(`instance_line${k + 1}`, semantic));
  material.shaderChunksVersion = pc.version.split(".").slice(0, 2).join(".");
}
