import { courseCenterX, courseNetLine, courseNetX } from "../game/course";
import { FUNNEL_M } from "../game/finish-compound";
import type { Course } from "../game/types";

/* The safety nets down both sides of the piste, strand by strand. They stand
 * where the physics stops a racer, all along: a point every half metre of the
 * net itself and not of the course (docs/FILETS.md). */

/** Lower and upper end of a strand over the snow (m), and the first and last cord. */
const FROM = .2, TO = 1.3, FIRST_CORD = .25, LAST_CORD = 1.25;
/** Metres of net from one post to the next. */
const POSTS = 24;

/** Foot of the net on one side, a point every `step` metres. The sketched
 * courses have theirs beside the middle of the piste. */
export function netFeet(course: Course, side: number, step: number): [number, number][] {
  const end = course.length - FUNNEL_M;
  if (course.corridor) return courseNetLine(course, side, 0, end, step);
  return Array.from({ length: Math.ceil(end / step) }, (_, i) => [courseCenterX(i * step, course) + side * courseNetX(i * step, side, course), i * step]);
}

/** The strands and cords as one mesh of thin quads, and the feet of the posts. */
export function safetyNets(course: Course, ground: (x: number, z: number) => number, measured: boolean) {
  const place: number[] = [], indices: number[] = [], posts: [number, number, number][] = [];
  const step = measured ? .5 : .75, span = measured ? 4 : 8, between = measured ? .125 : .25, thick = measured ? .045 : .025, wide = measured ? .045 : .02;
  const quad = (a: readonly number[], b: readonly number[], across: readonly number[]) => {
    const n = place.length / 3;
    for (const [p, k] of [[a, 0], [a, 1], [b, 1], [b, 0]] as const) place.push(p[0] + k * across[0], p[1] + k * across[1], p[2] + k * across[2]);
    indices.push(n, n + 1, n + 2, n, n + 2, n + 3);
  };
  for (const side of [-1, 1]) {
    const feet = netFeet(course, side, step).map(([x, z]) => [x, ground(x, z), z] as [number, number, number]);
    feet.forEach((p, i) => {
      const [x, y, z] = p, next = feet[Math.min(feet.length - 1, i + 1)], back = feet[i + 1] ? p : feet[i - 1];
      const l = Math.hypot(next[0] - back[0], next[2] - back[2]) || 1, along = [(next[0] - back[0]) / l * wide, 0, (next[2] - back[2]) / l * wide];
      quad([x, y + FROM, z], [x, y + TO, z], along);
      if (i % Math.round(POSTS / step) === 0) posts.push(p);
      const far = feet[i + span];
      if (i % span === 0 && far) for (let h = FIRST_CORD; h <= LAST_CORD; h += between) quad([x, y + h, z], [far[0], far[1] + h, far[2]], [0, thick, 0]);
    });
  }
  return { place, indices, posts };
}
