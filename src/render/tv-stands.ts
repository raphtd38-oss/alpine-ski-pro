import * as pc from "playcanvas";
import { terrainHeight } from "../game/course";
import { filmingPlaces, filmingPlatforms, type Platform } from "../game/tv-camera";
import type { Course } from "../game/types";
import { upright, type FinishKit } from "./finish-kit";
import { raiseTower } from "./finish-works";
import { magnified } from "./lens";
import type { V3 } from "./mesh-batch";
import type { People, Person } from "./people/people";
import { AT_THE_BARS, filmingCrew } from "./people/places";

/** Over the planks (m): where the turn and the tilt of the camera cross, as modelled in scripts/finish/cabins.py. */
const PIVOT = 1.2;
/** How far beyond his own stretch an operator follows the racer, and the most he can turn without leaning on the rail (radians). */
const BEYOND = .15, MOST = 1.15;
/** Up and down (radians). */
const TILT = [-.75, .3] as const;
/** He goes back to the top of his stretch at this speed (radians a second). Nothing on the piste passes him faster. */
const TURN = 2.5;
/** From farther than this (m), seen by the camera that follows the racer, joints and jacks are not drawn, then the operator's camera, then nothing at all. */
const DETAIL = 90, CAMERA = 160, DRAWN = 320;

interface Post {
  platform: Platform; pivot: V3; root: pc.Entity; head: pc.Entity; camera: pc.Entity; details: pc.Entity[]; operator: Person | null;
  /** Where he points: from the front of his platform, and upward (radians). */
  pan: number; tilt: number;
}

/**
 * The platforms of the television along the piste (docs/TELEVISION.md): a
 * scaffold where each operator of tv-camera.ts films from, his camera on its
 * tripod, and himself behind it. He follows the racer over his stretch. The one
 * whose picture is on the screen is not drawn: it is seen from his lens.
 */
export class TvStands {
  readonly root = new pc.Entity("Television platforms");
  readonly posts: Post[];

  constructor(app: pc.AppBase, parent: pc.Entity, course: Course, kit: FinishKit, private readonly people: People | null, castShadows: boolean) {
    parent.addChild(this.root);
    const places = filmingPlaces(course), crew = filmingCrew(course), under = ([x, , z]: V3) => terrainHeight(x, z, course);
    const model = (group: string) => { const entity = new pc.Entity(group); kit.put(group, upright([0, 0, 0])); kit.build(entity, null, castShadows, []); return entity; };
    // The same head and the same camera everywhere: they turn.
    const head = model("film head"), camera = model("film camera");
    this.posts = filmingPlatforms(course).map((platform, k) => {
      const { x, z, yaw, level, tall } = platform, [px, , pz] = places[k].eye, pivot: V3 = [px, level + PIVOT, pz], root = new pc.Entity(`Television platform ${k + 1}`), details: pc.Entity[] = [];
      raiseTower(kit, upright([x, level, z], yaw), yaw, tall, under, castShadows);
      kit.put("film legs", upright(pivot, yaw));
      kit.build(root, null, castShadows, details);
      const turns = head.clone(), nods = camera.clone(), { who, place, manner, seed, gesture } = crew[k], operator = people?.add(who, place, manner, seed) ?? null;
      turns.setLocalPosition(...pivot); turns.addChild(nods); root.addChild(turns); this.root.addChild(root);
      operator?.play(gesture!, -20 * seed);
      const post: Post = { platform, pivot, root, head: turns, camera: nods, details, operator, pan: -platform.reach, tilt: 0 };
      this.point(post);
      return post;
    });
    head.destroy(); camera.destroy();
  }

  /** `at`: the racer; `filming`: the operator whose picture is shown, -1 if none is; `eye`: the camera of the game. */
  update(dt: number, at: { x: number; y: number; z: number }, filming: number, eye: pc.Entity) {
    const from = eye.getPosition(), zoom = magnified(eye.camera!);
    this.posts.forEach((post, k) => {
      const { pivot, platform, root, head, details, operator } = post, far = Math.hypot(from.x - pivot[0], from.z - pivot[2]) / zoom, shown = k !== filming && far < DRAWN;
      if (root.enabled !== shown) root.enabled = shown;
      if (operator && operator.shown !== shown) { operator.shown = shown; this.people!.touch(); }
      for (const d of details) d.enabled = far < DETAIL;
      head.enabled = far < CAMERA;
      const dx = at.x - pivot[0], dz = at.z - pivot[2], turn = Math.atan2(dx, dz) - platform.yaw, most = Math.min(MOST, platform.reach + BEYOND), step = TURN * dt;
      const pan = Math.max(-most, Math.min(most, Math.atan2(Math.sin(turn), Math.cos(turn)))), tilt = Math.max(TILT[0], Math.min(TILT[1], Math.atan2(at.y - pivot[1], Math.hypot(dx, dz))));
      const was = post.pan, nodded = post.tilt;
      post.pan += Math.max(-step, Math.min(step, pan - was)); post.tilt += Math.max(-step, Math.min(step, tilt - nodded));
      if (shown && Math.abs(post.pan - was) + Math.abs(post.tilt - nodded) > 1e-5) this.point(post);
    });
  }
  /** Turns the camera, and the operator round it. */
  private point({ platform: { yaw, level }, pivot, head, camera, operator, pan, tilt }: Post) {
    const way = yaw + pan;
    head.setLocalEulerAngles(0, way * pc.math.RAD_TO_DEG, 0);
    camera.setLocalEulerAngles(-tilt * pc.math.RAD_TO_DEG, 0, 0);
    if (!operator) return;
    operator.move({ x: pivot[0] - Math.sin(way) * AT_THE_BARS, y: level, z: pivot[2] - Math.cos(way) * AT_THE_BARS, yaw: way });
    this.people!.touch();
  }
}
