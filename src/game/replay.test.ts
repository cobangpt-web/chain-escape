import { describe, expect, it } from "vitest";
import { appendAttempt, createChain } from "./chain";
import { createReplayFrames, inputAtTick, InputRecorder, simulateAttempt, verifyChainIntegrity } from "./replay";
import { INPUT_JUMP, INPUT_RIGHT, MAX_INPUT_CHANGES, type AttemptRecord } from "./types";

function recordedAttempt(overrides: Partial<AttemptRecord> = {}): AttemptRecord {
  return {
    player: "리플레이",
    ticks: 1200,
    deaths: 0,
    inputs: [
      { tick: 0, mask: INPUT_RIGHT },
      { tick: 30, mask: INPUT_RIGHT | INPUT_JUMP },
      { tick: 31, mask: INPUT_RIGHT },
      { tick: 90, mask: 0 },
    ],
    escaped: false,
    edit: { type: "platform", slot: "gap-left" },
    ...overrides,
  };
}

describe("InputRecorder", () => {
  it("always starts at tick zero and stores state changes only", () => {
    const recorder = new InputRecorder();
    expect(recorder.toArray()).toEqual([{ tick: 0, mask: 0 }]);

    recorder.record(0, INPUT_RIGHT);
    recorder.record(1, INPUT_RIGHT);
    recorder.record(5, INPUT_RIGHT | INPUT_JUMP);
    recorder.record(5, INPUT_RIGHT);
    recorder.record(8, 0);
    recorder.record(9, 0);

    expect(recorder.finish()).toEqual([
      { tick: 0, mask: INPUT_RIGHT },
      { tick: 8, mask: 0 },
    ]);
  });

  it("returns defensive snapshots and rejects invalid chronology or excessive changes", () => {
    const recorder = new InputRecorder();
    const snapshot = recorder.changes;
    snapshot[0].mask = INPUT_RIGHT;
    expect(recorder.inputs).toEqual([{ tick: 0, mask: 0 }]);

    recorder.record(3, INPUT_RIGHT);
    expect(() => recorder.record(2, 0)).toThrow(/past/u);

    const busy = new InputRecorder();
    for (let tick = 1; tick < MAX_INPUT_CHANGES; tick += 1) {
      busy.record(tick, tick % 2);
    }
    expect(busy.toArray()).toHaveLength(MAX_INPUT_CHANGES);
    expect(() => busy.record(MAX_INPUT_CHANGES, MAX_INPUT_CHANGES % 2)).toThrow(/exceed/u);
  });

  it("records rapid alternating input for a full 20-second round without stopping the loop", () => {
    const recorder = new InputRecorder();
    for (let tick = 1; tick < MAX_INPUT_CHANGES; tick += 1) {
      recorder.record(tick, tick % 2 === 1 ? INPUT_RIGHT : 0);
    }
    expect(recorder.finish()).toHaveLength(MAX_INPUT_CHANGES);
    expect(recorder.finish().at(-1)).toEqual({
      tick: MAX_INPUT_CHANGES - 1,
      mask: (MAX_INPUT_CHANGES - 1) % 2 === 1 ? INPUT_RIGHT : 0,
    });
  });
});

describe("inputAtTick", () => {
  const inputs = [
    { tick: 0, mask: 0 },
    { tick: 4, mask: INPUT_RIGHT },
    { tick: 10, mask: INPUT_RIGHT | INPUT_JUMP },
    { tick: 11, mask: INPUT_RIGHT },
  ];

  it.each([
    [0, 0],
    [3, 0],
    [4, INPUT_RIGHT],
    [9, INPUT_RIGHT],
    [10, INPUT_RIGHT | INPUT_JUMP],
    [11, INPUT_RIGHT],
    [100, INPUT_RIGHT],
  ])("uses the active state at tick %i", (tick, expected) => {
    expect(inputAtTick(inputs, tick)).toBe(expected);
  });

  it("treats an empty optional log as neutral input", () => {
    expect(inputAtTick([], 20)).toBe(0);
  });
});

describe("deterministic replay", () => {
  it("re-simulates the same input into identical states and immutable frames", () => {
    const attempt = recordedAttempt();
    const first = simulateAttempt(attempt, []);
    const second = simulateAttempt(attempt, []);
    const frames = createReplayFrames(attempt, []);

    expect(second).toEqual(first);
    expect(frames[0].tick).toBe(0);
    expect(frames.at(-1)).toMatchObject({
      tick: first.tick,
      player: first.player,
      outcome: first.outcome,
    });
    const originalX = frames[1].player.x;
    frames[0].player.x = -999;
    expect(frames[1].player.x).toBe(originalX);
  });

  it("uses the edit revision from before each historical attempt", () => {
    const firstAttempt = recordedAttempt();
    const afterFirst = appendAttempt(createChain("revision-test"), firstAttempt);
    const secondAttempt = recordedAttempt({
      player: "두번째",
      edit: { type: "door", slot: "exit-door" },
    });
    const chain = appendAttempt(afterFirst, secondAttempt);

    expect(simulateAttempt(chain, 0)).toEqual(simulateAttempt(firstAttempt, []));
    expect(simulateAttempt(chain, 1)).toEqual(
      simulateAttempt(secondAttempt, [{ type: "platform", slot: "gap-left" }]),
    );
    expect(createReplayFrames(chain, 1)).toEqual(
      createReplayFrames(secondAttempt, [{ type: "platform", slot: "gap-left" }]),
    );
  });

  it("rejects a chain whose claimed outcome is not produced by its inputs", () => {
    const honest = appendAttempt(createChain("integrity-test"), recordedAttempt({
      ticks: 1200,
      inputs: [{ tick: 0, mask: 0 }],
    }));
    expect(verifyChainIntegrity(honest)).toBe(true);

    const forged = {
      ...honest,
      attempts: [{ ...honest.attempts[0], escaped: true, edit: undefined, ticks: 12 }],
      completed: true,
    };
    expect(verifyChainIntegrity(forged)).toBe(false);
  });
});
