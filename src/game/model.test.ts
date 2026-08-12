import { describe, expect, it } from "vitest";
import { createRuntimeLevel, getAvailableEdits, validateEdit } from "./level";
import { cloneGameState, createGameState, stepGame } from "./model";
import { INPUT_JUMP, INPUT_RIGHT, MAX_TICKS, type GameState, type RuntimeLevel } from "./types";

function run(level: RuntimeLevel, inputAt: (state: GameState) => number, ticks = MAX_TICKS): GameState {
  let state = createGameState(level);
  for (let index = 0; index < ticks && state.outcome === "running"; index += 1) {
    state = stepGame(state, level, inputAt(state));
  }
  return state;
}

function cooperativeRoute(state: GameState): number {
  const jumping =
    (state.tick >= 18 && state.tick < 60)
    || (state.tick >= 92 && state.tick < 132)
    || (state.tick >= 145 && state.tick < 185);
  return INPUT_RIGHT | (jumping ? INPUT_JUMP : 0);
}

function wallRoute(state: GameState): number {
  const base = cooperativeRoute(state);
  const jumpingAtDoor = state.tick >= 205 && state.tick < 250;
  return base | (jumpingAtDoor ? INPUT_JUMP : 0);
}

describe("deterministic game model", () => {
  it("returns identical state for identical level and input", () => {
    const level = createRuntimeLevel([]);
    const first = run(level, cooperativeRoute, 240);
    const second = run(level, cooperativeRoute, 240);
    expect(second).toEqual(first);
  });

  it("does not mutate the source state", () => {
    const level = createRuntimeLevel([]);
    const source = createGameState(level);
    const snapshot = cloneGameState(source);
    const next = stepGame(source, level, INPUT_RIGHT);
    expect(source).toEqual(snapshot);
    expect(next).not.toBe(source);
    expect(next.player).not.toBe(source.player);
  });

  it("times out exactly at 1200 ticks", () => {
    const result = run(createRuntimeLevel([]), () => 0);
    expect(result.tick).toBe(MAX_TICKS);
    expect(result.outcome).toBe("timeout");
  });

  it("keeps the clock running when a fall respawns the player", () => {
    const level = createRuntimeLevel([]);
    const result = run(level, () => INPUT_RIGHT, 180);
    expect(result.tick).toBe(180);
    expect(result.deaths).toBeGreaterThan(0);
    expect(result.outcome).toBe("running");
  });

  it("the locked base prison blocks the route, while an opened door is escapable", () => {
    const blocked = run(createRuntimeLevel([]), cooperativeRoute, 360);
    const opened = run(
      createRuntimeLevel([{ type: "door", slot: "exit-door" }]),
      cooperativeRoute,
      360,
    );
    expect(blocked.outcome).not.toBe("escaped");
    expect(opened.outcome, `x=${opened.player.x}, y=${opened.player.y}, deaths=${opened.deaths}, tick=${opened.tick}`).toBe("escaped");
  });

  it("moving the climb wall creates a viable upper bypass", () => {
    const moved = run(
      createRuntimeLevel([{ type: "wall", slot: "climb-wall", direction: -1 }]),
      wallRoute,
      420,
    );
    expect(moved.outcome, `x=${moved.player.x}, y=${moved.player.y}, deaths=${moved.deaths}, tick=${moved.tick}`).toBe("escaped");
  });
});

describe("prison edits", () => {
  it("allows each slot once and rejects unsupported wall sabotage", () => {
    const platform = { type: "platform", slot: "gap-left" } as const;
    expect(validateEdit([], platform)).toBe(true);
    expect(validateEdit([platform], platform)).toBe(false);
    expect(validateEdit([], { type: "wall", slot: "climb-wall", direction: 1 })).toBe(false);
    expect(getAvailableEdits([platform])).not.toContainEqual(platform);
  });

  it("applies door, wall, and platform edits to the runtime level", () => {
    const level = createRuntimeLevel([
      { type: "platform", slot: "gap-left" },
      { type: "wall", slot: "climb-wall", direction: -1 },
      { type: "door", slot: "exit-door" },
    ]);
    expect(level.door).toBeNull();
    expect(level.movableWall.x).toBe(768);
    expect(level.oneWayPlatforms).toContainEqual(expect.objectContaining({ x: 160, y: 384 }));
  });
});
