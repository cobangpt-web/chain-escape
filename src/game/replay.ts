import { allEditsBeforeAttempt } from "./chain";
import { createRuntimeLevel } from "./level";
import { cloneGameState, createGameState, stepGame } from "./model";
import {
  INPUT_MASK,
  MAX_INPUT_CHANGES,
  MAX_TICKS,
  type AttemptRecord,
  type ChainState,
  type EditOperation,
  type GameState,
  type InputChange,
  type ReplayFrame,
} from "./types";

function assertTick(tick: number): void {
  if (!Number.isSafeInteger(tick) || tick < 0 || tick > MAX_TICKS) {
    throw new RangeError(`Tick must be an integer between 0 and ${MAX_TICKS}`);
  }
}

function assertMask(mask: number): void {
  if (!Number.isSafeInteger(mask) || mask < 0 || (mask & ~INPUT_MASK) !== 0) {
    throw new RangeError(`Input mask contains unsupported buttons: ${mask}`);
  }
}

function validateInputs(inputs: readonly InputChange[], maximumTick = MAX_TICKS): void {
  if (inputs.length === 0 || inputs.length > MAX_INPUT_CHANGES) {
    throw new RangeError(`Input log must contain 1-${MAX_INPUT_CHANGES} changes`);
  }
  let previousTick = -1;
  inputs.forEach((change, index) => {
    assertTick(change.tick);
    assertMask(change.mask);
    if (index === 0 && change.tick !== 0) {
      throw new Error("Input log must include the initial state at tick 0");
    }
    if (change.tick <= previousTick) {
      throw new Error("Input changes must be in strictly increasing tick order");
    }
    if (change.tick > maximumTick) {
      throw new RangeError("Input change occurs after the recorded attempt");
    }
    previousTick = change.tick;
  });
}

function copyInputs(inputs: readonly InputChange[]): InputChange[] {
  return inputs.map(({ tick, mask }) => ({ tick, mask }));
}

/** Records the compact input timeline: one tick-zero state plus actual changes. */
export class InputRecorder {
  readonly #changes: InputChange[];
  #lastObservedTick = 0;

  constructor(initialMask = 0) {
    assertMask(initialMask);
    this.#changes = [{ tick: 0, mask: initialMask }];
  }

  record(tick: number, mask: number): void {
    assertTick(tick);
    assertMask(mask);
    if (tick < this.#lastObservedTick) {
      throw new Error("Input cannot be recorded in the past");
    }
    this.#lastObservedTick = tick;

    const last = this.#changes[this.#changes.length - 1];
    if (tick === last.tick) {
      last.mask = mask;
      const previous = this.#changes[this.#changes.length - 2];
      if (previous !== undefined && previous.mask === mask) {
        this.#changes.pop();
      }
      return;
    }
    if (last.mask === mask) {
      return;
    }
    if (this.#changes.length >= MAX_INPUT_CHANGES) {
      throw new RangeError(`Input log cannot exceed ${MAX_INPUT_CHANGES} changes`);
    }
    this.#changes.push({ tick, mask });
  }

  /** A defensive snapshot suitable for an AttemptRecord. */
  toArray(): InputChange[] {
    return copyInputs(this.#changes);
  }

  get changes(): InputChange[] {
    return this.toArray();
  }

  get inputs(): InputChange[] {
    return this.toArray();
  }

  finish(): InputChange[] {
    return this.toArray();
  }
}

/** Returns the input state active at a tick, including ticks after the last change. */
export function inputAtTick(inputs: readonly InputChange[], tick: number): number {
  assertTick(tick);
  if (inputs.length === 0) return 0;

  let low = 0;
  let high = inputs.length - 1;
  let active = 0;
  while (low <= high) {
    const middle = (low + high) >> 1;
    const change = inputs[middle];
    if (change.tick <= tick) {
      active = change.mask;
      low = middle + 1;
    } else {
      high = middle - 1;
    }
  }
  return active;
}

interface ResolvedReplay {
  attempt: AttemptRecord;
  edits: readonly EditOperation[];
}

function isChain(value: AttemptRecord | ChainState): value is ChainState {
  return "attempts" in value;
}

function resolveReplay(
  attemptOrChain: AttemptRecord | ChainState,
  editsOrAttemptIndex: readonly EditOperation[] | number = [],
): ResolvedReplay {
  if (isChain(attemptOrChain)) {
    if (typeof editsOrAttemptIndex !== "number" || !Number.isSafeInteger(editsOrAttemptIndex)) {
      throw new TypeError("A chain replay requires an attempt index");
    }
    const attempt = attemptOrChain.attempts[editsOrAttemptIndex];
    if (attempt === undefined) {
      throw new RangeError("Attempt index is outside the chain");
    }
    return {
      attempt,
      edits: allEditsBeforeAttempt(attemptOrChain, editsOrAttemptIndex),
    };
  }

  if (!Array.isArray(editsOrAttemptIndex)) {
    throw new TypeError("An attempt replay requires its historical edit list");
  }
  return { attempt: attemptOrChain, edits: editsOrAttemptIndex };
}

function replayStates(resolved: ResolvedReplay, onState?: (state: GameState) => void): GameState {
  const { attempt, edits } = resolved;
  if (!Number.isSafeInteger(attempt.ticks) || attempt.ticks < 1 || attempt.ticks > MAX_TICKS) {
    throw new RangeError(`Attempt ticks must be between 1 and ${MAX_TICKS}`);
  }
  validateInputs(attempt.inputs, attempt.ticks);

  const level = createRuntimeLevel(edits);
  let state = createGameState(level);
  onState?.(state);
  while (state.tick < attempt.ticks && state.outcome === "running") {
    state = stepGame(state, level, inputAtTick(attempt.inputs, state.tick));
    onState?.(state);
  }
  return cloneGameState(state);
}

export function simulateAttempt(attempt: AttemptRecord, historicalEdits?: readonly EditOperation[]): GameState;
export function simulateAttempt(chain: ChainState, attemptIndex: number): GameState;
export function simulateAttempt(
  attemptOrChain: AttemptRecord | ChainState,
  editsOrAttemptIndex: readonly EditOperation[] | number = [],
): GameState {
  return replayStates(resolveReplay(attemptOrChain, editsOrAttemptIndex));
}

function frameFromState(state: GameState): ReplayFrame {
  const snapshot = cloneGameState(state);
  return {
    tick: snapshot.tick,
    player: snapshot.player,
    outcome: snapshot.outcome,
  };
}

export function createReplayFrames(
  attempt: AttemptRecord,
  historicalEdits?: readonly EditOperation[],
): ReplayFrame[];
export function createReplayFrames(chain: ChainState, attemptIndex: number): ReplayFrame[];
export function createReplayFrames(
  attemptOrChain: AttemptRecord | ChainState,
  editsOrAttemptIndex: readonly EditOperation[] | number = [],
): ReplayFrame[] {
  const frames: ReplayFrame[] = [];
  replayStates(resolveReplay(attemptOrChain, editsOrAttemptIndex), (state) => {
    frames.push(frameFromState(state));
  });
  return frames;
}

/**
 * Replays every untrusted attempt against its historical prison revision.
 * This is not server-grade anti-cheat, but it prevents edited URLs from
 * claiming outcomes that their input logs cannot produce.
 */
export function verifyChainIntegrity(chain: ChainState): boolean {
  try {
    for (let index = 0; index < chain.attempts.length; index += 1) {
      const attempt = chain.attempts[index];
      const state = simulateAttempt(chain, index);
      if (state.tick !== attempt.ticks || state.deaths !== attempt.deaths) return false;
      if (attempt.escaped ? state.outcome !== "escaped" : state.outcome !== "timeout") return false;
    }
    return chain.completed === (chain.attempts.at(-1)?.escaped ?? false);
  } catch {
    return false;
  }
}
