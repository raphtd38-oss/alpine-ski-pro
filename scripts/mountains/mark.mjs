/** Number that stands for a plan of trees, to the decimetre: the shadows of these trees are in the painted picture of the mountains.
 * If the plan of the game changes, the pictures must be painted again (tests/mountains.test.ts). */
export function markOf(trees) {
  let mark = 0x811c9dc5;
  for (const t of trees) for (const v of [t.x, t.z, t.height]) mark = Math.imul(mark ^ Math.round(v * 10), 0x01000193) >>> 0;
  return mark;
}
