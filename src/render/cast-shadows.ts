import * as pc from "playcanvas";

/* The shadow maps of the sun (docs/OMBRES.md). The engine keeps a shadow away from what throws it by a share of
 * the depth of the map: with a forest a kilometre long in it, that made 25 cm. Here it is the width of one point
 * of the map, and nothing at all on the snow, that is in no map. */

/** Maps, the nearest first, and how much faster than evenly their depths grow. */
export const SHADOW_MAPS = { numCascades: 4, cascadeDistribution: .7 };
/** Defined by the materials of what throws no shadow: they read the maps just where they are. */
export const THROWS_NONE = "THROWS_NO_SHADOW";

/** Text of the engine and what takes its place, in both languages. */
const CHANGES = {
  glsl: [
    ["vec4 positionInShadowSpace = shadowTransform * vec4(surfacePosition, 1.0);", /* glsl */`float away = 0.0;
			#if LIGHT{i}TYPE == DIRECTIONAL
				surfacePosition = worldPosition;
				#ifndef ${THROWS_NONE}
					float grain = 1.0 / (shadowParams.x * length(vec3(shadowTransform[0][0], shadowTransform[1][0], shadowTransform[2][0]))), facing = dot(normal, lightDirNorm);
					surfacePosition += normal * (1.5 * grain * sqrt(max(0.0, 1.0 - facing * facing)));
					away = grain * length(vec3(shadowTransform[0][2], shadowTransform[1][2], shadowTransform[2][2]));
				#endif
			#endif
			vec4 positionInShadowSpace = shadowTransform * vec4(surfacePosition, 1.0);`],
    ["positionInShadowSpace.z = saturate(positionInShadowSpace.z) - 0.0001;", "positionInShadowSpace.z = min(positionInShadowSpace.z, 0.999999) - away;"],
  ],
  wgsl: [
    ["var positionInShadowSpace: vec4f = shadowTransform * vec4f(surfacePosition, 1.0);", /* wgsl */`var away = 0.0;
			#if LIGHT{i}TYPE == DIRECTIONAL
				surfacePosition = worldPosition;
				#ifndef ${THROWS_NONE}
					let grain = 1.0 / (shadowParams.x * length(vec3f(shadowTransform[0][0], shadowTransform[1][0], shadowTransform[2][0])));
					let facing = dot(normal, lightDirNorm);
					surfacePosition = surfacePosition + normal * (1.5 * grain * sqrt(max(0.0, 1.0 - facing * facing)));
					away = grain * length(vec3f(shadowTransform[0][2], shadowTransform[1][2], shadowTransform[2][2]));
				#endif
			#endif
			var positionInShadowSpace: vec4f = shadowTransform * vec4f(surfacePosition, 1.0);`],
    ["positionInShadowSpace.z = saturate(positionInShadowSpace.z) - 0.0001;", "positionInShadowSpace.z = min(positionInShadowSpace.z, 0.999999) - away;"],
  ],
} as const;

/** To be called before the first shader. */
export function installCastShadows(device: pc.GraphicsDevice) {
  for (const [language, key] of [[pc.SHADERLANGUAGE_GLSL, "glsl"], [pc.SHADERLANGUAGE_WGSL, "wgsl"]] as const) {
    const chunks = pc.ShaderChunks.get(device, language);
    let text = chunks.get("lightFunctionShadowPS")!;
    if (text.includes("float away") || text.includes("var away")) continue;
    for (const [stock, ours] of CHANGES[key]) {
      if (text.split(stock).length !== 2) throw new Error("The shadow function of the engine has changed: " + stock);
      text = text.replace(stock, ours);
    }
    chunks.set("lightFunctionShadowPS", text);
  }
}
