export const GAME_HZ = 60;
export const ROUND_SECONDS = 20;
export const MAX_TICKS = GAME_HZ * ROUND_SECONDS;
export const MAX_ATTEMPTS = 12;
/** At most one sampled input state per 60 Hz game tick. */
export const MAX_INPUT_CHANGES = MAX_TICKS;

export const INPUT_LEFT = 1;
export const INPUT_RIGHT = 2;
export const INPUT_JUMP = 4;
export const INPUT_MASK = INPUT_LEFT | INPUT_RIGHT | INPUT_JUMP;

export interface Point {
  x: number;
  y: number;
}

export interface Rect extends Point {
  width: number;
  height: number;
}

export type PlatformSlotId =
  | "gap-left"
  | "gap-middle"
  | "gap-right"
  | "landing-low"
  | "landing-high"
  | "door-step"
  | "upper-left"
  | "upper-right"
  | "safety-net";

export type EditOperation =
  | { type: "platform"; slot: PlatformSlotId }
  | { type: "wall"; slot: "climb-wall"; direction: -1 | 1 }
  | { type: "door"; slot: "exit-door" };

export interface EditSlot {
  id: PlatformSlotId;
  label: string;
  cell: Point;
  hint: string;
}

export interface RuntimeLevel {
  id: "cellblock-a";
  width: number;
  height: number;
  cellSize: number;
  spawn: Point;
  solids: Rect[];
  oneWayPlatforms: Rect[];
  hazards: Rect[];
  goal: Rect;
  door: Rect | null;
  movableWall: Rect;
  edits: EditOperation[];
}

export type RunOutcome = "running" | "escaped" | "timeout";

export interface PlayerState extends Rect {
  vx: number;
  vy: number;
  facing: -1 | 1;
  onGround: boolean;
  coyoteTicks: number;
  jumpBufferTicks: number;
  previousInput: number;
  respawnTicks: number;
}

export interface GameState {
  tick: number;
  outcome: RunOutcome;
  deaths: number;
  escapedAtTick: number | null;
  player: PlayerState;
}

export interface InputChange {
  tick: number;
  mask: number;
}

export interface AttemptRecord {
  player: string;
  ticks: number;
  deaths: number;
  inputs: InputChange[];
  escaped: boolean;
  edit?: EditOperation;
}

export interface ChainState {
  v: 1;
  id: string;
  levelId: "cellblock-a";
  title: string;
  attempts: AttemptRecord[];
  completed: boolean;
}

export interface ReplayFrame {
  tick: number;
  player: PlayerState;
  outcome: RunOutcome;
}
