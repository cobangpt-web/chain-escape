import {
  INPUT_JUMP,
  INPUT_LEFT,
  INPUT_MASK,
  INPUT_RIGHT,
  MAX_TICKS,
  type GameState,
  type PlayerState,
  type Rect,
  type RuntimeLevel,
} from "./types";

const DT = 1 / 60;
const MOVE_SPEED = 210;
const GROUND_ACCELERATION = 1_900;
const AIR_ACCELERATION = 1_100;
const FRICTION = 2_400;
const GRAVITY = 1_250;
const MAX_FALL_SPEED = 620;
const JUMP_SPEED = 430;
const JUMP_CUTOFF = 170;
const PLAYER_WIDTH = 22;
const PLAYER_HEIGHT = 30;
const COYOTE_TICKS = 6;
const JUMP_BUFFER_TICKS = 7;
const RESPAWN_TICKS = 24;

function approach(value: number, target: number, amount: number): number {
  if (value < target) return Math.min(value + amount, target);
  if (value > target) return Math.max(value - amount, target);
  return value;
}

function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

function clonePlayer(player: PlayerState): PlayerState {
  return { ...player };
}

export function cloneGameState(state: GameState): GameState {
  return { ...state, player: clonePlayer(state.player) };
}

function spawnPlayer(level: RuntimeLevel, respawnTicks = 0): PlayerState {
  return {
    x: level.spawn.x,
    y: level.spawn.y,
    width: PLAYER_WIDTH,
    height: PLAYER_HEIGHT,
    vx: 0,
    vy: 0,
    facing: 1,
    onGround: true,
    coyoteTicks: COYOTE_TICKS,
    jumpBufferTicks: 0,
    previousInput: 0,
    respawnTicks,
  };
}

export function createGameState(level: RuntimeLevel): GameState {
  return {
    tick: 0,
    outcome: "running",
    deaths: 0,
    escapedAtTick: null,
    player: spawnPlayer(level),
  };
}

function blockingSolids(level: RuntimeLevel): Rect[] {
  return [
    ...level.solids,
    ...(level.door ? [level.door] : []),
    level.movableWall,
  ];
}

function moveHorizontal(player: PlayerState, solids: readonly Rect[], amount: number): void {
  player.x += amount;
  for (const solid of solids) {
    if (!overlaps(player, solid)) continue;
    if (amount > 0) player.x = solid.x - player.width;
    else if (amount < 0) player.x = solid.x + solid.width;
    player.vx = 0;
  }
}

function moveVertical(
  player: PlayerState,
  solids: readonly Rect[],
  oneWayPlatforms: readonly Rect[],
  amount: number,
): void {
  const previousBottom = player.y + player.height;
  player.y += amount;
  player.onGround = false;

  for (const solid of solids) {
    if (!overlaps(player, solid)) continue;
    if (amount > 0) {
      player.y = solid.y - player.height;
      player.vy = 0;
      player.onGround = true;
    } else if (amount < 0) {
      player.y = solid.y + solid.height;
      player.vy = 0;
    }
  }

  if (amount < 0) return;
  for (const platform of oneWayPlatforms) {
    const horizontallyInside = player.x + player.width > platform.x && player.x < platform.x + platform.width;
    const crossedTop = previousBottom <= platform.y + 1 && player.y + player.height >= platform.y;
    if (!horizontallyInside || !crossedTop) continue;
    player.y = platform.y - player.height;
    player.vy = 0;
    player.onGround = true;
  }
}

function shouldRespawn(player: PlayerState, level: RuntimeLevel): boolean {
  return player.y > level.height + 24 || level.hazards.some((hazard) => overlaps(player, hazard));
}

function respawn(state: GameState, level: RuntimeLevel, nextTick: number): GameState {
  return {
    ...state,
    tick: nextTick,
    deaths: state.deaths + 1,
    player: spawnPlayer(level, RESPAWN_TICKS),
  };
}

export function stepGame(state: GameState, level: RuntimeLevel, rawInputMask: number): GameState {
  if (state.outcome !== "running") return cloneGameState(state);
  const inputMask = rawInputMask & INPUT_MASK;
  const nextTick = state.tick + 1;
  let player = clonePlayer(state.player);

  if (player.respawnTicks > 0) {
    player.respawnTicks -= 1;
    player.previousInput = inputMask;
    return {
      ...state,
      tick: nextTick,
      outcome: nextTick >= MAX_TICKS ? "timeout" : "running",
      player,
    };
  }

  const direction = Number((inputMask & INPUT_RIGHT) !== 0) - Number((inputMask & INPUT_LEFT) !== 0);
  const jumpPressed = (inputMask & INPUT_JUMP) !== 0 && (player.previousInput & INPUT_JUMP) === 0;
  const jumpHeld = (inputMask & INPUT_JUMP) !== 0;
  player.previousInput = inputMask;
  player.coyoteTicks = player.onGround ? COYOTE_TICKS : Math.max(0, player.coyoteTicks - 1);
  player.jumpBufferTicks = jumpPressed ? JUMP_BUFFER_TICKS : Math.max(0, player.jumpBufferTicks - 1);

  if (direction !== 0) {
    const acceleration = player.onGround ? GROUND_ACCELERATION : AIR_ACCELERATION;
    player.vx = approach(player.vx, direction * MOVE_SPEED, acceleration * DT);
    player.facing = direction as -1 | 1;
  } else {
    player.vx = approach(player.vx, 0, (player.onGround ? FRICTION : AIR_ACCELERATION * 0.35) * DT);
  }

  if (player.jumpBufferTicks > 0 && player.coyoteTicks > 0) {
    player.vy = -JUMP_SPEED;
    player.onGround = false;
    player.coyoteTicks = 0;
    player.jumpBufferTicks = 0;
  }
  if (!jumpHeld && player.vy < -JUMP_CUTOFF) player.vy = -JUMP_CUTOFF;
  player.vy = Math.min(MAX_FALL_SPEED, player.vy + GRAVITY * DT);

  const solids = blockingSolids(level);
  moveHorizontal(player, solids, player.vx * DT);
  moveVertical(player, solids, level.oneWayPlatforms, player.vy * DT);

  if (shouldRespawn(player, level)) return respawn({ ...state, player }, level, nextTick);

  if (overlaps(player, level.goal)) {
    return {
      ...state,
      tick: nextTick,
      outcome: "escaped",
      escapedAtTick: nextTick,
      player,
    };
  }

  return {
    ...state,
    tick: nextTick,
    outcome: nextTick >= MAX_TICKS ? "timeout" : "running",
    player,
  };
}
