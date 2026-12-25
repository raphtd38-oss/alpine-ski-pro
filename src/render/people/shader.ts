import * as pc from "playcanvas";

/* The parts of the engine's shader that people change, for WebGL2 (GLSL) and
 * WebGPU (WGSL). Each person is one instance:
 *   line1  feet, heading
 *   line2  first motion: its first row, its rows, its delay · second motion: its first row
 *   line3  second motion: its rows, its delay · how much of it is seen · how much the person
 *          turns to the racer
 *   line4  colours of the jacket, of the trousers and of the hat, size
 * A share of the second motion below zero, -(reach + own), lets the person
 * cheer alone: from `reach` metres as the racer comes, `own` being the hurry
 * of each one. */
export const PEOPLE_BOX = { size: 2.8, low: [-1.4, -.1, -1.4] } as const;
const f = (n: number) => n.toFixed(4), LOW = PEOPLE_BOX.low.map(f).join(", "), SIZE = f(PEOPLE_BOX.size);

const BODY_GLSL = `
attribute vec4 instance_line1;
attribute vec4 instance_line2;
attribute vec4 instance_line3;
attribute vec4 instance_line4;
attribute vec4 vertex_boneIndices;
attribute vec4 vertex_boneWeights;
attribute vec2 people_own;
uniform highp sampler2D people_motion;
uniform float people_time;
uniform vec3 people_racer;
#ifdef FORWARD_PASS
	varying vec3 vPeopleJacket;
	varying vec3 vPeopleTrousers;
	varying vec3 vPeopleHat;
	varying float vPeopleRough;
	vec3 peopleColour(float c) {
		vec3 k = vec3(floor(c / 65536.0), mod(floor(c / 256.0), 256.0), mod(c, 256.0)) / 255.0;
		return k * k;
	}
#endif
uniform float people_rest;
// Rows of the two motions to read, how far between that image and the next, and the share of the second.
int peopleRow[2];
float peopleNext[2];
float peopleOther;
void peoplePlay(int k, float first, float rows, float delay) {
	float at = mod(people_time + delay, rows), image = min(floor(at), rows - 1.0);
	peopleRow[k] = int(first + image + 0.5);
	peopleNext[k] = at - image;
}
vec4 peopleRead(int k, int x) {
	return mix(texelFetch(people_motion, ivec2(x, peopleRow[k]), 0), texelFetch(people_motion, ivec2(x, peopleRow[k] + 1), 0), peopleNext[k]);
}
// Turns are quaternions. How a bone turns in each of the two motions.
void peopleTurns(int bone, out vec4 one, out vec4 two) {
	one = peopleOther < 1.0 ? normalize(peopleRead(0, bone * 2)) : vec4(0.0);
	two = peopleOther > 0.0 ? normalize(peopleRead(1, bone * 2)) : one;
	if (peopleOther >= 1.0) one = two;
}
vec4 peopleBlend(vec4 one, vec4 two) { return normalize(mix(one, dot(one, two) < 0.0 ? -two : two, peopleOther)); }
vec4 peopleTimes(vec4 a, vec4 b) { return vec4(a.w * b.xyz + b.w * a.xyz + cross(a.xyz, b.xyz), a.w * b.w - dot(a.xyz, b.xyz)); }
// What takes one turn to the other.
vec4 peopleSince(vec4 a, vec4 b) { return peopleTimes(vec4(-a.xyz, a.w), b); }
mat3 peopleMatrix(vec4 q) {
	vec3 d = 2.0 * q.xyz, x = d * q.x, w = d * q.w;
	float yy = d.y * q.y, yz = d.y * q.z, zz = d.z * q.z;
	return mat3(1.0 - yy - zz, x.y + w.z, x.z - w.y, x.y - w.z, 1.0 - x.x - zz, yz + w.x, x.z + w.y, yz - w.x, 1.0 - x.x - yy);
}
vec3 peopleJoint(int bone) {
	vec3 a = peopleOther < 1.0 ? peopleRead(0, bone * 2 + 1).xyz : vec3(0.0);
	return peopleOther > 0.0 ? mix(a, peopleRead(1, bone * 2 + 1).xyz, peopleOther) : a;
}
vec3 peopleModelled(int bone) { return texelFetch(people_motion, ivec2(bone * 2 + 1, int(people_rest + 0.5)), 0).xyz; }
// A bone turns about its joint. Forearms, hands, shins and feet hang from the limb:
// while one gesture gives way to another they stay joined to it, and each joint goes
// from one bend to the other the short way, as an elbow does.
void peopleBone(int bone, out mat3 turn, out vec3 place) {
	int part = bone < 6 ? 0 : (bone - 6) % 8, up = part < 4 ? max(part - 1, 0) : part - 4, b = bone - up;
	vec3 from = peopleModelled(b), joint = peopleJoint(b);
	vec4 one, two, next1, next2;
	peopleTurns(b, one, two);
	vec4 q = peopleBlend(one, two);
	turn = peopleMatrix(q);
	for (int i = 0; i < up; i++) {
		b++;
		vec3 next = peopleModelled(b);
		joint += turn * (next - from);
		from = next;
		peopleTurns(b, next1, next2);
		q = peopleTimes(q, peopleBlend(peopleSince(one, next1), peopleSince(two, next2)));
		turn = peopleMatrix(q);
		one = next1;
		two = next2;
	}
	place = joint - turn * from;
}
float peopleCheer(float share, float away) {
	if (share >= 0.0) return share;
	float reach = floor(-share), own = fract(-share);
	return smoothstep(own * 0.7, own * 0.7 + 0.3, people_racer.z * (1.0 - smoothstep(reach * 0.72, reach, away)));
}
mat4 getModelMatrix() {
	vec2 way = people_racer.xy - instance_line1.xz;
	float away = length(way);
	peopleOther = peopleCheer(instance_line3.z, away);
	peoplePlay(0, instance_line2.x, instance_line2.y, instance_line2.z);
	peoplePlay(1, instance_line2.w, instance_line3.x, instance_line3.y);
	vec4 bones = vertex_boneIndices, weights = vertex_boneWeights;
	mat3 turned = mat3(0.0);
	vec3 moved = vec3(0.0);
	for (int i = 0; i < 4; i++) {
		if (weights[i] <= 0.0) break;
		mat3 turn;
		vec3 place;
		peopleBone(int(bones[i] + 0.5), turn, place);
		turned += turn * weights[i];
		moved += place * weights[i];
	}
	float look = mod(atan(way.x, way.y) - instance_line1.w + 9.42477796, 6.28318531) - 3.14159265;
	look = clamp(look, -1.15, 1.15) * (1.0 - smoothstep(2.0, 2.9, abs(look))) * (1.0 - smoothstep(70.0, 120.0, away)) * instance_line3.w * people_own.x;
	float c = cos(instance_line1.w + look) * instance_line4.w, s = sin(instance_line1.w + look) * instance_line4.w;
	mat3 stand = mat3(c, 0.0, -s, 0.0, instance_line4.w, 0.0, s, 0.0, c);
	vec3 feet = instance_line1.xyz + stand * (turned * vec3(${LOW}) + moved);
	mat3 body = stand * turned * ${SIZE};
	return matrix_model * mat4(vec4(body[0], 0.0), vec4(body[1], 0.0), vec4(body[2], 0.0), vec4(feet, 1.0));
}
`, BODY_WGSL = `
attribute instance_line1: vec4f;
attribute instance_line2: vec4f;
attribute instance_line3: vec4f;
attribute instance_line4: vec4f;
attribute vertex_boneIndices: vec4f;
attribute vertex_boneWeights: vec4f;
attribute people_own: vec2f;
var people_motion: texture_2d<uff>;
uniform people_time: f32;
uniform people_racer: vec3f;
#ifdef FORWARD_PASS
	varying vPeopleJacket: vec3f;
	varying vPeopleTrousers: vec3f;
	varying vPeopleHat: vec3f;
	varying vPeopleRough: f32;
	fn peopleColour(c: f32) -> vec3f {
		let k = vec3f(floor(c / 65536.0), floor(c / 256.0) % 256.0, c % 256.0) / 255.0;
		return k * k;
	}
#endif
uniform people_rest: f32;
// Rows of the two motions to read, how far between that image and the next, and the share of the second.
var<private> peopleRow: array<i32, 2>;
var<private> peopleNext: array<f32, 2>;
var<private> peopleOther: f32;
fn peopleMod(a: f32, b: f32) -> f32 { return a - b * floor(a / b); }
fn peoplePlay(k: i32, first: f32, rows: f32, delay: f32) {
	let at = peopleMod(uniform.people_time + delay, rows);
	let image = min(floor(at), rows - 1.0);
	peopleRow[k] = i32(first + image + 0.5);
	peopleNext[k] = at - image;
}
fn peopleRead(k: i32, x: i32) -> vec4f {
	return mix(textureLoad(people_motion, vec2i(x, peopleRow[k]), 0), textureLoad(people_motion, vec2i(x, peopleRow[k] + 1), 0), peopleNext[k]);
}
// Turns are quaternions. How a bone turns in each of the two motions.
struct PeopleTurns { one: vec4f, two: vec4f }
fn peopleTurns(bone: i32) -> PeopleTurns {
	var one = vec4f(0.0);
	if (peopleOther < 1.0) { one = normalize(peopleRead(0, bone * 2)); }
	var two = one;
	if (peopleOther > 0.0) { two = normalize(peopleRead(1, bone * 2)); }
	if (peopleOther >= 1.0) { one = two; }
	return PeopleTurns(one, two);
}
fn peopleBlend(one: vec4f, two: vec4f) -> vec4f { return normalize(mix(one, select(two, -two, dot(one, two) < 0.0), peopleOther)); }
fn peopleTimes(a: vec4f, b: vec4f) -> vec4f { return vec4f(a.w * b.xyz + b.w * a.xyz + cross(a.xyz, b.xyz), a.w * b.w - dot(a.xyz, b.xyz)); }
// What takes one turn to the other.
fn peopleSince(a: vec4f, b: vec4f) -> vec4f { return peopleTimes(vec4f(-a.xyz, a.w), b); }
fn peopleMatrix(q: vec4f) -> mat3x3f {
	let d = 2.0 * q.xyz;
	let x = d * q.x;
	let w = d * q.w;
	let yy = d.y * q.y;
	let yz = d.y * q.z;
	let zz = d.z * q.z;
	return mat3x3f(1.0 - yy - zz, x.y + w.z, x.z - w.y, x.y - w.z, 1.0 - x.x - zz, yz + w.x, x.z + w.y, yz - w.x, 1.0 - x.x - yy);
}
fn peopleJoint(bone: i32) -> vec3f {
	var a = vec3f(0.0);
	if (peopleOther < 1.0) { a = peopleRead(0, bone * 2 + 1).xyz; }
	if (peopleOther > 0.0) { a = mix(a, peopleRead(1, bone * 2 + 1).xyz, peopleOther); }
	return a;
}
fn peopleModelled(bone: i32) -> vec3f { return textureLoad(people_motion, vec2i(bone * 2 + 1, i32(uniform.people_rest + 0.5)), 0).xyz; }
struct PeopleBone { turn: mat3x3f, place: vec3f }
// A bone turns about its joint. Forearms, hands, shins and feet hang from the limb:
// while one gesture gives way to another they stay joined to it, and each joint goes
// from one bend to the other the short way, as an elbow does.
fn peopleBone(bone: i32) -> PeopleBone {
	let part = select((bone - 6) % 8, 0, bone < 6);
	let up = select(part - 4, max(part - 1, 0), part < 4);
	var b = bone - up;
	var origin = peopleModelled(b);
	var joint = peopleJoint(b);
	var before = peopleTurns(b);
	var q = peopleBlend(before.one, before.two);
	var turn = peopleMatrix(q);
	for (var i = 0; i < up; i++) {
		b++;
		let next = peopleModelled(b);
		joint = joint + turn * (next - origin);
		origin = next;
		let now = peopleTurns(b);
		q = peopleTimes(q, peopleBlend(peopleSince(before.one, now.one), peopleSince(before.two, now.two)));
		turn = peopleMatrix(q);
		before = now;
	}
	return PeopleBone(turn, joint - turn * origin);
}
fn peopleCheer(share: f32, away: f32) -> f32 {
	if (share >= 0.0) { return share; }
	let reach = floor(-share);
	let own = fract(-share);
	return smoothstep(own * 0.7, own * 0.7 + 0.3, uniform.people_racer.z * (1.0 - smoothstep(reach * 0.72, reach, away)));
}
fn getModelMatrix() -> mat4x4f {
	let way = uniform.people_racer.xy - instance_line1.xz;
	let away = length(way);
	peopleOther = peopleCheer(instance_line3.z, away);
	peoplePlay(0, instance_line2.x, instance_line2.y, instance_line2.z);
	peoplePlay(1, instance_line2.w, instance_line3.x, instance_line3.y);
	var bones = vertex_boneIndices;
	var weights = vertex_boneWeights;
	var turned = mat3x3f(0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0);
	var moved = vec3f(0.0);
	for (var i = 0; i < 4; i++) {
		if (weights[i] <= 0.0) { break; }
		let b = peopleBone(i32(bones[i] + 0.5));
		turned = turned + b.turn * weights[i];
		moved = moved + b.place * weights[i];
	}
	var look = peopleMod(atan2(way.x, way.y) - instance_line1.w + 9.42477796, 6.28318531) - 3.14159265;
	look = clamp(look, -1.15, 1.15) * (1.0 - smoothstep(2.0, 2.9, abs(look))) * (1.0 - smoothstep(70.0, 120.0, away)) * instance_line3.w * people_own.x;
	let c = cos(instance_line1.w + look) * instance_line4.w;
	let s = sin(instance_line1.w + look) * instance_line4.w;
	let stand = mat3x3f(c, 0.0, -s, 0.0, instance_line4.w, 0.0, s, 0.0, c);
	let feet = instance_line1.xyz + stand * (turned * vec3f(${LOW}) + moved);
	let body = stand * turned * ${SIZE};
	return uniform.matrix_model * mat4x4f(vec4f(body[0], 0.0), vec4f(body[1], 0.0), vec4f(body[2], 0.0), vec4f(feet, 1.0));
}
`;
const given = (output: string) => `
#ifdef FORWARD_PASS
	${output}vPeopleJacket = peopleColour(instance_line4.x);
	${output}vPeopleTrousers = peopleColour(instance_line4.y);
	${output}vPeopleHat = peopleColour(instance_line4.z);
	${output}vPeopleRough = people_own.y;
#endif
`;
/* The cloth is painted in grey: the sheet of tints tells which part takes which colour of the person. */
const DYE_GLSL = `
uniform sampler2D people_tint;
varying vec3 vPeopleJacket;
varying vec3 vPeopleTrousers;
varying vec3 vPeopleHat;
varying float vPeopleRough;
STOCK
void getAlbedo() {
	peopleAlbedo();
	vec3 part = texture2D(people_tint, {STD_DIFFUSE_TEXTURE_UV}).rgb;
	dAlbedo *= max(1.0 - part.r - part.g - part.b, 0.0) + part.r * vPeopleJacket + part.g * vPeopleTrousers + part.b * vPeopleHat;
}
`, DYE_WGSL = `
var people_tint: texture_2d<f32>;
var people_tintSampler: sampler;
varying vPeopleJacket: vec3f;
varying vPeopleTrousers: vec3f;
varying vPeopleHat: vec3f;
varying vPeopleRough: f32;
STOCK
fn getAlbedo() {
	peopleAlbedo();
	let part = textureSample(people_tint, people_tintSampler, {STD_DIFFUSE_TEXTURE_UV}).rgb;
	dAlbedo = dAlbedo * (vec3f(max(1.0 - part.r - part.g - part.b, 0.0)) + part.r * vPeopleJacket + part.g * vPeopleTrousers + part.b * vPeopleHat);
}
`;
const GLOSS_GLSL = `
void getGlossiness() { dGlossiness = 1.0 - vPeopleRough; }
`, GLOSS_WGSL = `
fn getGlossiness() { dGlossiness = 1.0 - vPeopleRough; }
`;

/** Both versions of each part; the unit tests check that they stay in step. */
export const PEOPLE_CHUNKS = {
  body: { glsl: BODY_GLSL, wgsl: BODY_WGSL }, given: { glsl: given(""), wgsl: given("output.") },
  dye: { glsl: DYE_GLSL, wgsl: DYE_WGSL }, gloss: { glsl: GLOSS_GLSL, wgsl: GLOSS_WGSL },
};

export function shadePeople(material: pc.StandardMaterial, device: pc.GraphicsDevice) {
  for (const [language, key] of [[pc.SHADERLANGUAGE_GLSL, "glsl"], [pc.SHADERLANGUAGE_WGSL, "wgsl"]] as const) {
    const chunks = material.getShaderChunks(language), stock = pc.ShaderChunks.get(device, language).get("diffusePS")!;
    chunks.set("transformInstancingVS", PEOPLE_CHUNKS.body[key]);
    chunks.set("litUserMainEndVS", PEOPLE_CHUNKS.given[key]);
    const own = stock.replace("getAlbedo()", "peopleAlbedo()");
    if (own === stock) throw new Error("The diffuse chunk of the engine has changed: colours of the clothes");
    chunks.set("diffusePS", PEOPLE_CHUNKS.dye[key].replace("STOCK", own));
    chunks.set("glossPS", PEOPLE_CHUNKS.gloss[key]);
  }
  // An instancing part of one's own names its attributes itself.
  [pc.SEMANTIC_ATTR11, pc.SEMANTIC_ATTR12, pc.SEMANTIC_ATTR14, pc.SEMANTIC_ATTR15].forEach((semantic, k) => material.setAttribute(`instance_line${k + 1}`, semantic));
  material.setAttribute("vertex_boneIndices", pc.SEMANTIC_BLENDINDICES);
  material.setAttribute("vertex_boneWeights", pc.SEMANTIC_BLENDWEIGHT);
  material.setAttribute("people_own", pc.SEMANTIC_TEXCOORD1);
  material.shaderChunksVersion = pc.version.split(".").slice(0, 2).join(".");
}
