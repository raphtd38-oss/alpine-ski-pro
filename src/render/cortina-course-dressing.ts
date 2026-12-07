import * as pc from "playcanvas";
import type { Course, Quality } from "../game/types";
import { VenetoTerrain } from "../game/veneto-terrain";
import { material, meshEntity, rng } from "./geometry";

const clamp = (x: number) => Math.max(0, Math.min(1, x));
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Material tint only: the native terrain vertices/collisions are untouched.
 * Introduce warmer limestone rubble and forest floor away from the groomed lane. */
export function cortinaShoulderTint(edge: number, elevation: number, slope: number,
  broad: number, grain: number): [number, number, number] {
  const shoulder = smooth(4, 39, edge);
  const deposits = smooth(.18, .86, broad * .78 + grain * .22);
  const uphill = smooth(1860, 2170, elevation);
  const scree = smooth(.24, .93, slope);
  const earth = shoulder * deposits * (.25 + uphill * .32 + scree * .35);
  const frost = shoulder * (1 - deposits) * .1;
  return [1 - earth * .22 - frost * .13, 1 - earth * .36 - frost * .065,
    1 - earth * .49 - frost * .018];
}

/** Locally placed talus, not surveyed rocks. Every base vertex is buried in
 * the native terrain at its own coordinate; no discs, cards or extra cliffs. */
export function buildCortinaTalus(course: Course, quality: Quality, terrain: VenetoTerrain) {
  const rand = rng(261202);
  const p: number[] = [], indices: number[] = [], colors: number[] = [], uv: number[] = [];
  const centers: {x: number, z: number, extent: number}[] = [];
  const attempts = {low: 360, medium: 560, high: 760, ultra: 940}[quality];
  for (let k = 0; k < attempts; k++) {
    const z = 55 + rand() * (course.length - 235);
    const side = rand() > .5 ? 1 : -1;
    const field = .5 + .5 * Math.sin(z * .023 + side);
    if (rand() > .45 + field * .48) continue;
    const x = terrain.center(z) + side * (course.width / 2 + 5 + rand() * 40);
    const extent = .6 + rand() ** 2 * 4.8;
    const height = extent * (.29 + rand() * .28);
    if (Math.abs(x - terrain.center(z)) - course.width / 2 < extent + 2 ||
      !terrain.contains(x - extent, z - extent) || !terrain.contains(x + extent, z + extent) ||
      !terrain.contains(x + extent, z - extent) || !terrain.contains(x - extent, z + extent)) continue;
    const y = terrain.height(x, z);
    const base = p.length / 3, angle = rand() * Math.PI * 2;
    const light = .65 + rand() * .28;
    const vertex = (xx: number, yy: number, zz: number, top: boolean) => {
      p.push(xx, yy, zz);
      uv.push(xx / 4 + yy / 12, zz / 4 + yy / 15);
      const n = light * (.89 + rand() * .16);
      colors.push(n, n * (top ? 1 : .91), n * (top ? .98 : .82), 1);
    };
    for (let ring = 0; ring < 2; ring++) for (let i = 0; i < 7; i++) {
      const a = angle + i * Math.PI * 2 / 7 + ring * .15;
      const r = extent * (ring ? .68 : 1) * (.77 + rand() * .23);
      const xx = x + Math.cos(a) * r;
      const zz = z + Math.sin(a) * r;
      const ground = terrain.height(xx, zz);
      vertex(xx, ground + (ring ? height * (.38 + rand() * .45) : -.28), zz, ring > 0);
    }
    const crown = p.length / 3;
    vertex(x + .15 * extent, y + height, z, true);
    for (let i = 0; i < 7; i++) {
      const j = (i + 1) % 7;
      indices.push(base+i,base+7+i,base+j,base+j,base+7+i,base+7+j,
        base+7+i,crown,base+7+j);
    }
    centers.push({x,z,extent});
  }
  return {p, indices, colors, uv, centers};
}

export function addCortinaTalus(app: pc.Application, root: pc.Entity, course: Course,
  quality: Quality, terrain: VenetoTerrain, applyRock: (material: pc.StandardMaterial) => void) {
  const mesh = buildCortinaTalus(course, quality, terrain);
  if (!mesh.indices.length) return undefined;
  const rock = material("Grounded warm Dolomite talus", "#bbaa93", 0, .13);
  rock.diffuseVertexColor = true;
  applyRock(rock);
  rock.update();
  const entity = meshEntity(app.graphicsDevice, root, "Terrain-anchored Cortina talus",
    mesh.p, mesh.indices, rock, mesh.colors, mesh.uv);
  entity.render!.castShadows = false;
  return rock;
}
