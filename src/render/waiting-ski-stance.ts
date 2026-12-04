import * as pc from "playcanvas";
import type { Course } from "../game/types";
import { minimumSoleClearance, skiSurfaceRotation } from "./ski-contact-frame";
import { alignBootCuff, positionSkiLeg, type LegBones } from "./superg-race-pose-director";
import type { SkiSide } from "./superg-carve-kinematics";

/** Place the bindings once in the cabin. Flexion moves the pelvis relative
 * to them, so lowering a knee cannot translate or rotate the attached ski. */
export function createWaitingSkiStance(
  rig: pc.GraphNode, pelvis: pc.GraphNode, course: Course, yawDeg: number,
) {
  const anchors: {
    side: SkiSide; bones: LegBones; cuff: pc.GraphNode | null;
    ankle: pc.Vec3; rotation: pc.Quat;
  }[] = [];
  for (const prefix of ["Left", "Right"] as const) {
    const hip = rig.findByName(prefix + "UpLeg");
    const knee = rig.findByName(prefix + "Leg");
    const ankle = rig.findByName(prefix + "Ankle");
    const foot = rig.findByName(prefix + "Foot");
    if (!hip || !knee || !ankle || !foot) return undefined;
    const pivot = foot.getPosition().clone();
    const rotation = skiSurfaceRotation(yawDeg * pc.math.DEG_TO_RAD, pivot.x, pivot.z, course, 0);
    pivot.y += .008 - minimumSoleClearance(pivot, rotation, course);
    anchors.push({
      side: prefix === "Left" ? "L" : "R", bones: { hip, knee, ankle, foot },
      cuff: rig.findByName(prefix + " cuff hinge"), rotation,
      ankle: pivot.sub(rotation.transformVector(foot.getLocalPosition())),
    });
  }
  const rest = pelvis.getLocalPosition().clone();
  let lastDrop: number | undefined, lastRoll: number | undefined;
  return (dropM: number, rollDeg: number) => {
    if (dropM === lastDrop && rollDeg === lastRoll) return;
    lastDrop = dropM;
    lastRoll = rollDeg;
    pelvis.setLocalPosition(rest.x + rollDeg * .005, rest.y + dropM, rest.z - dropM * .28);
    pelvis.setLocalEulerAngles(0, 0, rollDeg);
    for (const anchor of anchors) {
      positionSkiLeg(pelvis, anchor.bones, anchor.ankle, anchor.rotation, anchor.side);
      alignBootCuff(anchor.bones, anchor.cuff);
    }
  };
}
