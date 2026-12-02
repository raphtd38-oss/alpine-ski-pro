import * as pc from "playcanvas";

/** Play the walk at its recorded cadence, carrying the hips' displacement
 * across clip loops. The race clock can pause, rewind or skip to any step. */
export function createPhysioPass(
  root: pc.Entity, rig: pc.Entity, hips: pc.GraphNode, walk: pc.AnimTrack,
  groundHeight: (x: number, z: number) => number,
) {
  rig.addComponent("anim", { activate: true });
  rig.anim!.assignAnimation("Walk", walk);
  const layer = rig.anim!.baseLayer!;
  layer.play("Walk");
  layer.pause();
  layer.activeStateCurrentTime = 0;
  const first = hips.getLocalPosition().clone();
  layer.activeStateCurrentTime = walk.duration;
  const travel = hips.getLocalPosition().clone().sub(first);
  const stride = Math.hypot(travel.x, travel.z);
  const yaw = Math.atan2(travel.z, travel.x) * pc.math.RAD_TO_DEG;
  root.setLocalEulerAngles(0, yaw, 0);
  root.enabled = false;

  const offset = new pc.Vec3();
  let lastTime = -1;
  return (startPhase: number | undefined) => {
    // Both ends of the rear aisle are out of frame at these camera cuts.
    const time = (startPhase ?? -Infinity) + 9.45;
    root.enabled = time >= 0 && time < 4 * walk.duration;
    if (!root.enabled) {
      lastTime = -1;
      return;
    }
    if (time === lastTime) return;
    lastTime = time;
    const cycle = Math.floor(time / walk.duration);
    layer.activeStateCurrentTime = time - cycle * walk.duration;
    const position = hips.getLocalPosition();
    offset.sub2(position, first);
    root.getLocalRotation().transformVector(offset, offset);
    const x = -1.42 + cycle * stride + offset.x;
    const z = -.82 + offset.z;
    hips.setLocalPosition(0, position.y, 0);
    root.setLocalPosition(x, groundHeight(x, z), z);
  };
}
