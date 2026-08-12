import { describe, expect, it } from "vitest";
import { appendSignedAttempt, appendVerifiedAttempt, signChain, verifySignedChainEnvelope } from "./authority";
import { createChain, encodeChain } from "./chain";
import { MAX_TICKS, type AttemptRecord } from "./types";

const SECRET = "server-only-development-secret-32-bytes-minimum";

function timeoutAttempt(overrides: Partial<AttemptRecord> = {}): AttemptRecord {
  return {
    player: "권위 테스트",
    ticks: MAX_TICKS,
    deaths: 0,
    inputs: [{ tick: 0, mask: 0 }],
    escaped: false,
    edit: { type: "platform", slot: "gap-left" },
    ...overrides,
  };
}

describe("server chain authority", () => {
  it("accepts only a deterministic append for the signed parent revision", async () => {
    const parent = createChain("authority-parent");
    const envelope = await signChain(parent, SECRET);
    const next = await appendSignedAttempt(envelope, timeoutAttempt(), SECRET);

    const verified = await verifySignedChainEnvelope(next, SECRET);
    expect(verified?.attempts).toHaveLength(1);
    expect(verified?.attempts[0].edit).toEqual({ type: "platform", slot: "gap-left" });
  });

  it("rejects forged results even when the attacker changes the final edit", async () => {
    const chain = appendVerifiedAttempt(createChain("tamper-test"), timeoutAttempt());
    const signed = await signChain(chain, SECRET);
    const tampered = JSON.parse(JSON.stringify(chain)) as typeof chain;
    tampered.attempts[0].edit = { type: "door", slot: "exit-door" };
    const forgedEnvelope = { ...signed, payload: encodeChain(tampered) };

    expect(await verifySignedChainEnvelope(forgedEnvelope, SECRET)).toBeNull();
  });

  it("rejects wrong secrets and malformed envelopes without throwing", async () => {
    const signed = await signChain(createChain("wrong-secret"), SECRET);
    expect(await verifySignedChainEnvelope(signed, "another-server-secret-that-is-long-enough")).toBeNull();
    expect(await verifySignedChainEnvelope({ v: 1, payload: signed.payload, signature: "broken" }, SECRET)).toBeNull();
    expect(await verifySignedChainEnvelope({ ...signed, extra: true }, SECRET)).toBeNull();
  });

  it("rejects secrets that are too short to use as an authority key", async () => {
    await expect(signChain(createChain("short-secret"), "too-short")).rejects.toThrow(/32 bytes/u);
  });

  it("rejects an attempt whose claimed result disagrees with the replay", () => {
    expect(() =>
      appendVerifiedAttempt(
        createChain("bad-attempt"),
        timeoutAttempt({ escaped: true, edit: undefined, ticks: 1 }),
      ),
    ).toThrow(/deterministic game simulation/u);
  });
});
