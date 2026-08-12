import {
  INPUT_MASK,
  MAX_ATTEMPTS,
  MAX_INPUT_CHANGES,
  MAX_TICKS,
  type AttemptRecord,
  type ChainState,
  type EditOperation,
  type InputChange,
  type PlatformSlotId,
} from "./types";

const PLAYER_NAME_LIMIT = 12;
const ROOM_TITLE_LIMIT = 32;
const CHAIN_ID_LIMIT = 64;
const MAX_ENCODED_CHAIN_LENGTH = 128_000;
const MAX_DECODED_CHAIN_LENGTH = 96_000;
const DEFAULT_PLAYER_NAME = "탈옥수";

const CHAIN_ID_PATTERN = /^[A-Za-z0-9_-]+$/;
const PLATFORM_SLOTS = new Set<PlatformSlotId>([
  "gap-left",
  "gap-middle",
  "gap-right",
  "landing-low",
  "landing-high",
  "door-step",
  "upper-left",
  "upper-right",
  "safety-net",
]);

type LocationSearch = Pick<Location, "search"> & Partial<Pick<Location, "hash">>;

function fail(message: string): never {
  throw new Error(`Invalid chain: ${message}`);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasOnlyKeys(value: Record<string, unknown>, allowed: readonly string[]): boolean {
  const allowedSet = new Set(allowed);
  return Object.keys(value).every((key) => allowedSet.has(key));
}

function isIntegerBetween(value: unknown, minimum: number, maximum: number): value is number {
  return Number.isSafeInteger(value) && (value as number) >= minimum && (value as number) <= maximum;
}

function codePointLength(value: string): number {
  return Array.from(value).length;
}

function canonicalRoomTitle(value: string): string {
  const normalized = value
    .normalize("NFKC")
    .replace(/\p{Cf}/gu, "")
    .replace(/\p{Cc}/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();
  return Array.from(normalized).slice(0, ROOM_TITLE_LIMIT).join("") || "새 감옥";
}

function cloneEdit(edit: EditOperation): EditOperation {
  if (edit.type === "wall") {
    return { type: edit.type, slot: edit.slot, direction: edit.direction };
  }
  if (edit.type === "platform") {
    return { type: "platform", slot: edit.slot };
  }
  return { type: "door", slot: "exit-door" };
}

function cloneAttempt(attempt: AttemptRecord): AttemptRecord {
  return {
    player: attempt.player,
    ticks: attempt.ticks,
    deaths: attempt.deaths,
    inputs: attempt.inputs.map(({ tick, mask }) => ({ tick, mask })),
    escaped: attempt.escaped,
    ...(attempt.edit === undefined ? {} : { edit: cloneEdit(attempt.edit) }),
  };
}

function editKey(edit: EditOperation): string {
  return `${edit.type}:${edit.slot}`;
}

function editCost(edit: EditOperation): number {
  return edit.type === "platform" ? 1 : 0;
}

function parseEdit(value: unknown): EditOperation {
  if (!isRecord(value) || typeof value.type !== "string") {
    return fail("edit must be an object");
  }

  if (value.type === "platform") {
    if (
      !hasOnlyKeys(value, ["type", "slot"]) ||
      typeof value.slot !== "string" ||
      !PLATFORM_SLOTS.has(value.slot as PlatformSlotId)
    ) {
      return fail("unknown platform edit");
    }
    return { type: "platform", slot: value.slot as PlatformSlotId };
  }

  if (value.type === "wall") {
    if (
      !hasOnlyKeys(value, ["type", "slot", "direction"]) ||
      value.slot !== "climb-wall" ||
      value.direction !== -1
    ) {
      return fail("unknown wall edit");
    }
    return { type: "wall", slot: "climb-wall", direction: -1 };
  }

  if (value.type === "door") {
    if (!hasOnlyKeys(value, ["type", "slot"]) || value.slot !== "exit-door") {
      return fail("unknown door edit");
    }
    return { type: "door", slot: "exit-door" };
  }

  return fail("unknown edit type");
}

function parseInputChanges(value: unknown, attemptTicks: number): InputChange[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_INPUT_CHANGES) {
    return fail(`inputs must contain 1-${MAX_INPUT_CHANGES} changes`);
  }

  let previousTick = -1;
  return value.map((entry, index) => {
    if (
      !isRecord(entry) ||
      !hasOnlyKeys(entry, ["tick", "mask"]) ||
      !isIntegerBetween(entry.tick, 0, attemptTicks) ||
      !isIntegerBetween(entry.mask, 0, INPUT_MASK) ||
      ((entry.mask as number) & ~INPUT_MASK) !== 0
    ) {
      return fail("invalid input change");
    }
    if (index === 0 && entry.tick !== 0) {
      return fail("inputs must start at tick 0");
    }
    if ((entry.tick as number) <= previousTick) {
      return fail("input ticks must be strictly increasing");
    }
    previousTick = entry.tick as number;
    return { tick: entry.tick as number, mask: entry.mask as number };
  });
}

function parseAttempt(value: unknown): AttemptRecord {
  if (
    !isRecord(value) ||
    !hasOnlyKeys(value, ["player", "ticks", "deaths", "inputs", "escaped", "edit"])
  ) {
    return fail("attempt must be an object with known fields");
  }
  if (
    typeof value.player !== "string" ||
    value.player.length === 0 ||
    codePointLength(value.player) > PLAYER_NAME_LIMIT ||
    sanitizePlayerName(value.player) !== value.player
  ) {
    return fail(`player names must be normalized and at most ${PLAYER_NAME_LIMIT} characters`);
  }
  if (!isIntegerBetween(value.ticks, 1, MAX_TICKS)) {
    return fail(`attempt ticks must be between 1 and ${MAX_TICKS}`);
  }
  if (!isIntegerBetween(value.deaths, 0, value.ticks as number)) {
    return fail("invalid death count");
  }
  if (typeof value.escaped !== "boolean") {
    return fail("escaped must be a boolean");
  }
  if (!value.escaped && value.ticks !== MAX_TICKS) {
    return fail(`a failed attempt must last exactly ${MAX_TICKS} ticks`);
  }

  const edit = value.edit === undefined ? undefined : parseEdit(value.edit);
  if (value.escaped && edit !== undefined) {
    return fail("an escaped attempt cannot edit the prison");
  }
  if (!value.escaped && edit === undefined) {
    return fail("a failed attempt must include exactly one edit");
  }

  return {
    player: value.player,
    ticks: value.ticks as number,
    deaths: value.deaths as number,
    inputs: parseInputChanges(value.inputs, value.ticks as number),
    escaped: value.escaped,
    ...(edit === undefined ? {} : { edit }),
  };
}

function parseChain(value: unknown): ChainState {
  if (
    !isRecord(value) ||
    !hasOnlyKeys(value, ["v", "id", "levelId", "title", "attempts", "completed"])
  ) {
    return fail("payload must be a chain object with known fields");
  }
  if (value.v !== 1) {
    return fail("unsupported version");
  }
  if (
    typeof value.id !== "string" ||
    value.id.length === 0 ||
    value.id.length > CHAIN_ID_LIMIT ||
    !CHAIN_ID_PATTERN.test(value.id)
  ) {
    return fail("invalid chain id");
  }
  if (value.levelId !== "cellblock-a") {
    return fail("unknown level");
  }
  if (value.title !== undefined && (typeof value.title !== "string" || codePointLength(value.title) > ROOM_TITLE_LIMIT || canonicalRoomTitle(value.title) !== value.title)) {
    return fail(`room titles must be normalized and at most ${ROOM_TITLE_LIMIT} characters`);
  }
  if (!Array.isArray(value.attempts) || value.attempts.length > MAX_ATTEMPTS) {
    return fail(`a chain may contain at most ${MAX_ATTEMPTS} attempts`);
  }
  if (typeof value.completed !== "boolean") {
    return fail("completed must be a boolean");
  }

  const attempts = value.attempts.map(parseAttempt);
  const usedEdits = new Set<string>();
  let platformCount = 0;
  attempts.forEach((attempt, index) => {
    if (attempt.escaped && index !== attempts.length - 1) {
      fail("only the final attempt may escape");
    }
    if (attempt.edit !== undefined) {
      const key = editKey(attempt.edit);
      if (usedEdits.has(key)) {
        fail("an edit slot may only be used once");
      }
      usedEdits.add(key);
      platformCount += editCost(attempt.edit);
    }
  });
  if (platformCount > 9 || usedEdits.size > 11) {
    fail("the prison contains more edits than allowed slots");
  }

  const escaped = attempts.length > 0 && attempts[attempts.length - 1].escaped;
  if (value.completed !== escaped) {
    return fail("completed does not match the final attempt");
  }

  return {
    v: 1,
    id: value.id,
    levelId: "cellblock-a",
    title: typeof value.title === "string" ? value.title : "새 감옥",
    attempts,
    completed: escaped,
  };
}

function encodeUtf8(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/u, "");
}

function decodeUtf8(value: string): string {
  if (
    value.length === 0 ||
    value.length > MAX_ENCODED_CHAIN_LENGTH ||
    value.length % 4 === 1 ||
    !/^[A-Za-z0-9_-]+$/u.test(value)
  ) {
    return fail("payload is not canonical URL-safe base64");
  }

  const padded = value.replaceAll("-", "+").replaceAll("_", "/").padEnd(Math.ceil(value.length / 4) * 4, "=");
  let binary: string;
  try {
    binary = atob(padded);
  } catch {
    return fail("payload is not valid base64");
  }
  if (binary.length > MAX_DECODED_CHAIN_LENGTH) {
    return fail("payload is too large");
  }

  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  let decoded: string;
  try {
    decoded = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return fail("payload is not valid UTF-8");
  }
  if (encodeUtf8(decoded) !== value) {
    return fail("payload is not canonical URL-safe base64");
  }
  return decoded;
}

function generateChainId(): string {
  const bytes = new Uint8Array(6);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Converts display input into the canonical name stored in links. */
export function sanitizePlayerName(value: unknown): string {
  if (typeof value !== "string") {
    return DEFAULT_PLAYER_NAME;
  }
  const normalized = value
    .normalize("NFKC")
    .replace(/\p{Cf}/gu, "")
    .replace(/\p{Cc}/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();
  const shortened = Array.from(normalized).slice(0, PLAYER_NAME_LIMIT).join("");
  return shortened || DEFAULT_PLAYER_NAME;
}

export function sanitizeRoomTitle(value: unknown): string {
  if (typeof value !== "string") return "새 감옥";
  return canonicalRoomTitle(value);
}

export function createChain(id: string = generateChainId(), title = "새 감옥"): ChainState {
  return parseChain({ v: 1, id, levelId: "cellblock-a", title: sanitizeRoomTitle(title), attempts: [], completed: false });
}

/** Appends a defensively copied attempt without mutating either argument. */
export function appendAttempt(chain: ChainState, attempt: AttemptRecord): ChainState {
  const current = parseChain(chain);
  if (current.completed) {
    throw new Error("Cannot append an attempt to a completed chain");
  }
  if (current.attempts.length >= MAX_ATTEMPTS) {
    throw new Error(`Cannot append more than ${MAX_ATTEMPTS} attempts`);
  }

  const candidate = cloneAttempt({
    ...attempt,
    player: sanitizePlayerName(attempt.player),
  });
  return parseChain({
    ...current,
    attempts: [...current.attempts.map(cloneAttempt), candidate],
    completed: candidate.escaped,
  });
}

/** Returns the prison revision that the indexed attempt actually played. */
export function allEditsBeforeAttempt(chain: ChainState, attemptIndex: number): EditOperation[] {
  const current = parseChain(chain);
  if (!Number.isSafeInteger(attemptIndex) || attemptIndex < 0 || attemptIndex > current.attempts.length) {
    throw new RangeError("Attempt index is outside the chain");
  }
  return current.attempts
    .slice(0, attemptIndex)
    .flatMap((attempt) => (attempt.edit === undefined ? [] : [cloneEdit(attempt.edit)]));
}

export function encodeChain(chain: ChainState): string {
  const encoded = encodeUtf8(JSON.stringify(parseChain(chain)));
  if (encoded.length > MAX_ENCODED_CHAIN_LENGTH) {
    throw new Error("Chain is too large to share in a URL");
  }
  return encoded;
}

export function decodeChain(payload: string): ChainState {
  if (typeof payload !== "string") {
    return fail("payload must be a string");
  }
  let value: unknown;
  try {
    value = JSON.parse(decodeUtf8(payload));
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("Invalid chain:")) {
      throw error;
    }
    return fail("payload is not valid JSON");
  }
  return parseChain(value);
}

/** Reads an untrusted `?c=` payload. Invalid or absent links start a fresh flow. */
export function readChainFromLocation(location: LocationSearch): ChainState | null {
  const payload = new URLSearchParams(location.search).get("c");
  if (payload === null || payload === "") {
    return null;
  }
  try {
    return decodeChain(payload);
  } catch {
    return null;
  }
}

export function buildShareUrl(chain: ChainState, baseHref: string): string {
  const url = new URL(baseHref);
  // Never forward authentication codes, private state, or unrelated campaign
  // parameters from the current page into a player-to-player share link.
  url.search = "";
  url.hash = "";
  url.searchParams.set("c", encodeChain(chain));
  return url.toString();
}
