// What a carved turn costs in speed.
/** Snow cut by a carving ski. An edge that cuts snow at an angle to its travel
 * is pushed back along it: Komissarov (2022) uses this cutting force, instead
 * of a high friction, for the slowing measured by Sahashi and Ichino in
 * skidded and wedge turns. This game applies the idea to a carved turn, which
 * is an assumption of its own: the shovel, which the sidecut sets at an angle
 * to the travel, cuts the groove the rest of the ski runs in. That angle is
 * half the running length over the sidecut radius: large for a slalom ski,
 * short and very curved, small for a downhill ski. The resistance is a share
 * of the edge's side force that grows with it, faster than in proportion (a
 * wider angle also cuts deeper).
 *
 * Factor and exponent are a calibration, not a measurement: with them, and in
 * the air measured on racers, a very good player who never brakes takes 3 to
 * 5 % less than the winners of the real races (docs/VITESSE_REELLE.md). */
export const GROOVE_CUT = 4.6, GROOVE_EXPONENT = 1;
/** Resistance along the ski, as a share of the edge's side force. */
const GROOVE_MOST = .17;
export const turnLoss = (length: number, sidecutRadius: number) => Math.min(GROOVE_MOST, GROOVE_CUT * (length / (2 * sidecutRadius)) ** GROOVE_EXPONENT);
