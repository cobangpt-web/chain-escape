import { describe, expect, it } from "vitest";
import {
  allEditsBeforeAttempt,
  appendAttempt,
  buildShareUrl,
  createChain,
  decodeChain,
  encodeChain,
  readChainFromLocation,
  sanitizePlayerName,
  sanitizeRoomTitle,
} from "./chain";
import { MAX_ATTEMPTS, MAX_INPUT_CHANGES, MAX_TICKS, type AttemptRecord } from "./types";

function failedAttempt(overrides: Partial<AttemptRecord> = {}): AttemptRecord {
  return {
    player: "림",
    ticks: MAX_TICKS,
    deaths: 1,
    inputs: [
      { tick: 0, mask: 0 },
      { tick: 20, mask: 2 },
      { tick: 80, mask: 0 },
    ],
    escaped: false,
    edit: { type: "platform", slot: "gap-left" },
    ...overrides,
  };
}

function rawPayload(value: unknown): string {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/u, "");
}

describe("chain state", () => {
  it("normalizes room titles for a readable room header", () => {
    expect(sanitizeRoomTitle("  야간   교도소\nA동  ")).toBe("야간 교도소 A동");
    expect(sanitizeRoomTitle(42)).toBe("새 감옥");
    expect(createChain("room-title", "  작업장 감옥  ").title).toBe("작업장 감옥");
  });
  it("normalizes display names without splitting Unicode characters", () => {
    expect(sanitizePlayerName("  Ａlice\n\t김   철수  ")).toBe("Alice 김 철수");
    expect(sanitizePlayerName("12345678901😀extra")).toBe("12345678901😀");
    expect(sanitizePlayerName("\u202e\u0000  ")).toBe("탈옥수");
  });

  it("appends attempts immutably and uses only earlier edits for a revision", () => {
    const original = createChain("test_chain");
    const first = failedAttempt();
    const afterFirst = appendAttempt(original, first);
    first.inputs[0].mask = 7;
    (first.edit as { type: "platform"; slot: "gap-left" }).slot = "gap-left";

    const afterSecond = appendAttempt(
      afterFirst,
      failedAttempt({
        player: "  민수  ",
        edit: { type: "door", slot: "exit-door" },
      }),
    );

    expect(original.attempts).toEqual([]);
    expect(afterFirst.attempts[0].inputs[0].mask).toBe(0);
    expect(afterSecond.attempts).toHaveLength(2);
    expect(afterSecond.attempts[1].player).toBe("민수");
    expect(allEditsBeforeAttempt(afterSecond, 0)).toEqual([]);
    expect(allEditsBeforeAttempt(afterSecond, 1)).toEqual([
      { type: "platform", slot: "gap-left" },
    ]);
    expect(allEditsBeforeAttempt(afterSecond, 2)).toEqual([
      { type: "platform", slot: "gap-left" },
      { type: "door", slot: "exit-door" },
    ]);
  });

  it("round-trips Unicode through canonical URL-safe base64", () => {
    const failed = appendAttempt(createChain("chain-ABC_123"), failedAttempt({ player: "김철수😀" }));
    const complete = appendAttempt(failed, {
      player: "박영희",
      ticks: 497,
      deaths: 0,
      inputs: [
        { tick: 0, mask: 2 },
        { tick: 44, mask: 6 },
        { tick: 45, mask: 2 },
      ],
      escaped: true,
    });

    const payload = encodeChain(complete);
    expect(payload).toMatch(/^[A-Za-z0-9_-]+$/u);
    expect(decodeChain(payload)).toEqual(complete);
  });

  it("builds share links containing only the chain payload", () => {
    const chain = createChain("share-me");
    const href = buildShareUrl(
      chain,
      "https://example.test/play?access_token=SECRET&utm=friend#id_token=FRAGMENT_SECRET",
    );
    const url = new URL(href);

    expect([...url.searchParams.keys()]).toEqual(["c"]);
    expect(url.hash).toBe("");
    expect(href).not.toContain("SECRET");
    expect(readChainFromLocation(url)).toEqual(chain);
    expect(readChainFromLocation({ search: "?c=broken" })).toBeNull();
    expect(readChainFromLocation({ search: "", hash: `#c=${encodeChain(chain)}` })).toBeNull();
  });

  it("keeps a typical four-turn chain within a practical share-link budget", () => {
    const edits = [
      { type: "platform", slot: "gap-left" } as const,
      { type: "platform", slot: "landing-low" } as const,
      { type: "door", slot: "exit-door" } as const,
    ];
    let chain = createChain("four-turns");
    edits.forEach((edit, index) => {
      chain = appendAttempt(chain, failedAttempt({ player: `친구${index + 1}`, edit }));
    });
    chain = appendAttempt(chain, {
      player: "탈출수",
      ticks: 268,
      deaths: 0,
      inputs: [
        { tick: 0, mask: 2 },
        { tick: 18, mask: 6 },
        { tick: 60, mask: 2 },
      ],
      escaped: true,
    });
    expect(buildShareUrl(chain, "https://example.test/play").length).toBeLessThan(4_000);
  });
});

describe("untrusted chain payload validation", () => {
  const base = {
    v: 1,
    id: "strict-id",
    levelId: "cellblock-a",
    attempts: [failedAttempt()],
    completed: false,
  };

  it.each([
    ["version", { ...base, v: 2 }],
    ["id characters", { ...base, id: "bad id?" }],
    ["level", { ...base, levelId: "cellblock-b" }],
    ["attempt count", { ...base, attempts: Array.from({ length: MAX_ATTEMPTS + 1 }, failedAttempt) }],
    ["name length", { ...base, attempts: [failedAttempt({ player: "1234567890123" })] }],
    ["name normalization", { ...base, attempts: [failedAttempt({ player: " name " })] }],
    ["tick range", { ...base, attempts: [failedAttempt({ ticks: MAX_TICKS + 1 })] }],
    ["short failed attempt", { ...base, attempts: [failedAttempt({ ticks: MAX_TICKS - 1 })] }],
    ["input mask", { ...base, attempts: [failedAttempt({ inputs: [{ tick: 0, mask: 8 }] })] }],
    ["sabotage wall direction", { ...base, attempts: [failedAttempt({ edit: { type: "wall", slot: "climb-wall", direction: 1 } })] }],
    [
      "input ordering",
      {
        ...base,
        attempts: [failedAttempt({ inputs: [{ tick: 0, mask: 0 }, { tick: 2, mask: 1 }, { tick: 2, mask: 0 }] })],
      },
    ],
    ["tick zero", { ...base, attempts: [failedAttempt({ inputs: [{ tick: 1, mask: 0 }] })] }],
    [
      "input count",
      {
        ...base,
        attempts: [
          failedAttempt({
            inputs: Array.from({ length: MAX_INPUT_CHANGES + 1 }, (_, tick) => ({ tick, mask: tick % 2 })),
          }),
        ],
      },
    ],
    ["escaped edit", { ...base, attempts: [failedAttempt({ escaped: true })], completed: true }],
    ["failed without edit", { ...base, attempts: [{ ...failedAttempt(), edit: undefined }] }],
    ["completed mismatch", { ...base, completed: true }],
    ["unknown field", { ...base, admin: true }],
  ])("rejects invalid %s", (_label, value) => {
    expect(() => decodeChain(rawPayload(value))).toThrow(/Invalid chain/u);
  });

  it("rejects reused edit slots and attempts after an escape", () => {
    const repeated = {
      ...base,
      attempts: [failedAttempt(), failedAttempt({ player: "둘" })],
    };
    expect(() => decodeChain(rawPayload(repeated))).toThrow(/slot/u);

    const afterEscape = {
      ...base,
      attempts: [
        { ...failedAttempt({ escaped: true }), edit: undefined },
        failedAttempt({ player: "둘", edit: { type: "door", slot: "exit-door" } }),
      ],
    };
    expect(() => decodeChain(rawPayload(afterEscape))).toThrow(/final attempt/u);
  });

  it("rejects oversized or non-canonical base64 before parsing", () => {
    expect(() => decodeChain("A".repeat(128_001))).toThrow(/base64/u);
    expect(() => decodeChain(`${rawPayload(base)}=`)).toThrow(/base64/u);
    expect(() => decodeChain("%%%%")).toThrow(/base64/u);
  });
});
