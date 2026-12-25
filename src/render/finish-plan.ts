import type { Clothes, Who } from "./people/cast";

/* What stands in the tents, in the cabin, on the tower and on the stage of the
 * finish, and who works there. Plain data: the tests check that nothing stands
 * in something else. Places on the floor in metres, `x` along the front, to the
 * right of who faces it from outside, `z` out of it; turns in radians. */
export type Furniture = readonly [thing: string, x: number, z: number, yaw: number];
export interface Worker {
  who: Who; x: number; z: number; yaw: number;
  /** Another gesture than their quiet one. */
  gesture?: string; clothes?: Clothes;
  /** Share of the turn toward the racer, 0 to 1. */
  watch?: number;
}
/** What is written over the tents. */
export const VALANCES = ["RACE OFFICE", "MEDIA", "TEAMS", "HOT DRINKS"] as const;
const dressed = (jacket: string, hat: string, trousers = "#17191d"): Clothes => ({ jacket, trousers, hat });
/** The organisers, and three teams that are not the player's. */
const HOST = dressed("#1d58a6", "#12233f"), GREEN = dressed("#1f6a50", "#e6e2d8"), GOLD = dressed("#b9861f", "#20232a"), NAVY = dressed("#23406e", "#c22f2f");
const OUT = 0, IN = Math.PI, LEFT = -Math.PI / 2, RIGHT = Math.PI / 2;

export const TENTS: readonly { title: typeof VALANCES[number]; things: readonly Furniture[]; crew: readonly Worker[] }[] = [
  { title: "RACE OFFICE",
    things: [["table", -.95, .55, 0], ["table", .95, .40, -.12], ["tv", 1.75, -1.75, -.35], ["case", -2.0, -2.05, .1], ["case", -1.05, -2.1, -.06], ["heater", 2.15, 1.75, 0], ["bench", .25, -2.1, 0]],
    crew: [{ who: "assistant", x: -1.05, z: -.35, yaw: OUT + .15, clothes: HOST }, { who: "coach", x: -.75, z: 1.55, yaw: IN + .2, gesture: "talk", clothes: GREEN }, { who: "starter", x: .95, z: -.55, yaw: OUT - .3, gesture: "radio" }] },
  { title: "MEDIA",
    things: [["high table", -1.35, 1.0, 0], ["high table", 1.25, .75, .8], ["high table", .1, -.85, 1.9], ["tv", -1.75, -1.75, .4], ["case", 1.95, -2.05, -.1], ["case", 1.0, -2.1, .05], ["heater", -2.15, -.35, 0]],
    crew: [{ who: "assistant", x: -1.95, z: 1.45, yaw: RIGHT + .6, gesture: "talk", clothes: NAVY }, { who: "coach", x: -.75, z: .55, yaw: LEFT + .7, clothes: GOLD }, { who: "photo", x: .75, z: 2.0, yaw: OUT, watch: .9 }] },
  { title: "TEAMS",
    things: [["rack", -1.85, -.85, 0], ["rack", 1.85, -.85, IN], ["bench", 0, -2.1, 0], ["case", -1.9, .95, 1.5], ["heater", .1, -.55, 0]],
    crew: [{ who: "physio", x: 1.35, z: 1.05, yaw: LEFT - .3, clothes: GREEN }, { who: "coach", x: .35, z: 1.45, yaw: RIGHT + .5, gesture: "talk", clothes: GREEN }] },
  { title: "HOT DRINKS",
    things: [["table", 0, 1.05, 0], ["high table", -1.6, -.45, .3], ["high table", 1.5, -.75, 1.2], ["heater", .1, -1.5, 0], ["case", 2.0, -2.1, 0], ["bench", -1.1, -2.15, 0]],
    crew: [{ who: "assistant", x: .15, z: .15, yaw: OUT, clothes: HOST }, { who: "elder", x: -.55, z: 2.05, yaw: IN + .3, clothes: dressed("#5e2338", "#7b828a"), watch: 0 }, { who: "clap", x: 1.05, z: -1.35, yaw: RIGHT - .7, clothes: dressed("#1f6473", "#d0a030"), watch: .3 }] },
  { title: "TEAMS",
    things: [["rack", 1.85, -.75, IN], ["bench", -2.0, -.4, RIGHT], ["tv", -.4, -1.95, .1], ["case", 1.5, -2.1, .05], ["heater", .2, .1, 0]],
    crew: [{ who: "coach", x: -.55, z: 1.2, yaw: RIGHT - .3, gesture: "talk", clothes: GOLD }, { who: "physio", x: .35, z: 1.55, yaw: LEFT - .35, clothes: GOLD }] },
];
/** On the stage of the best time, which waits for its racer. */
export const STAGED: readonly Furniture[] = [["armchair", 1.35, -.15, -.18], ["leader skis", -.35, -.45, .1], ["tv", 2.75, .45, -.9]];
/** Two of the jury behind the window of the timekeepers. */
export const TIMING: readonly Worker[] = [{ who: "judge", x: .78, z: .42, yaw: OUT + .1 }, { who: "starter", x: 1.72, z: .38, yaw: OUT - .1, gesture: "radio" }];
/** On the tower, beside the camera that films by itself. */
export const FILMING: readonly Worker[] = [{ who: "operator", x: -.58, z: -.05, yaw: OUT }];
