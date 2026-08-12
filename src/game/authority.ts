import { appendAttempt, decodeChain, encodeChain } from "./chain";
import { simulateAttempt, verifyChainIntegrity } from "./replay";
import { type AttemptRecord, type ChainState } from "./types";

const AUTHORITY_DOMAIN = "chain-escape:chain:v1:";
const SIGNATURE_PATTERN = /^[A-Za-z0-9_-]{43}$/u;

export interface SignedChainEnvelope {
  v: 1;
  payload: string;
  signature: string;
}

export class AuthorityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AuthorityError";
  }
}

type AuthoritySecret = string | Uint8Array;

function toSecretBytes(secret: AuthoritySecret): Uint8Array {
  const bytes = typeof secret === "string" ? new TextEncoder().encode(secret) : new Uint8Array(secret);
  if (bytes.length < 32) {
    throw new AuthorityError("Authority secrets must contain at least 32 bytes");
  }
  return bytes;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/u, "");
}

function asBufferSource(bytes: Uint8Array): BufferSource {
  // TypeScript 6 models Uint8Array buffers as ArrayBufferLike while WebCrypto
  // accepts the concrete ArrayBuffer-backed view at runtime.
  return bytes as unknown as BufferSource;
}

function fromBase64Url(value: string): Uint8Array {
  if (!SIGNATURE_PATTERN.test(value)) {
    throw new AuthorityError("Invalid chain signature");
  }
  const padded = value.replaceAll("-", "+").replaceAll("_", "/").padEnd(44, "=");
  let binary: string;
  try {
    binary = atob(padded);
  } catch {
    throw new AuthorityError("Invalid chain signature");
  }
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

async function importSigningKey(secret: AuthoritySecret): Promise<CryptoKey> {
  return globalThis.crypto.subtle.importKey(
    "raw",
    asBufferSource(toSecretBytes(secret)),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

function signingBytes(payload: string): Uint8Array {
  return new TextEncoder().encode(`${AUTHORITY_DOMAIN}${payload}`);
}

async function signPayload(payload: string, secret: AuthoritySecret): Promise<string> {
  const key = await importSigningKey(secret);
  const signature = await globalThis.crypto.subtle.sign("HMAC", key, asBufferSource(signingBytes(payload)));
  return toBase64Url(new Uint8Array(signature));
}

function assertEnvelope(value: unknown): asserts value is SignedChainEnvelope {
  if (
    typeof value !== "object" ||
    value === null ||
    Array.isArray(value) ||
    Object.keys(value).some((key) => !["v", "payload", "signature"].includes(key))
  ) {
    throw new AuthorityError("Invalid signed chain envelope");
  }
  const envelope = value as Record<string, unknown>;
  if (
    envelope.v !== 1 ||
    typeof envelope.payload !== "string" ||
    typeof envelope.signature !== "string" ||
    !SIGNATURE_PATTERN.test(envelope.signature)
  ) {
    throw new AuthorityError("Invalid signed chain envelope");
  }
}

/**
 * Validates an append against the exact prison revision the player used.
 * This function is intentionally server-side: it proves the attempt before
 * a trusted service signs the resulting immutable chain.
 */
export function appendVerifiedAttempt(parent: ChainState, attempt: AttemptRecord): ChainState {
  const canonicalParent = decodeChain(encodeChain(parent));
  if (!verifyChainIntegrity(canonicalParent)) {
    throw new AuthorityError("Parent chain failed replay verification");
  }

  const next = appendAttempt(canonicalParent, attempt);
  const attemptIndex = canonicalParent.attempts.length;
  const state = simulateAttempt(next, attemptIndex);
  const appended = next.attempts[attemptIndex];
  const expectedOutcome = appended.escaped ? "escaped" : "timeout";
  if (state.tick !== appended.ticks || state.deaths !== appended.deaths || state.outcome !== expectedOutcome) {
    throw new AuthorityError("Attempt does not match the deterministic game simulation");
  }
  return next;
}

/** Signs a canonical, replay-verified chain. Keep the secret on the server. */
export async function signChain(chain: ChainState, secret: AuthoritySecret): Promise<SignedChainEnvelope> {
  const canonical = decodeChain(encodeChain(chain));
  if (!verifyChainIntegrity(canonical)) {
    throw new AuthorityError("Chain failed replay verification");
  }
  const payload = encodeChain(canonical);
  return { v: 1, payload, signature: await signPayload(payload, secret) };
}

/** Verifies the HMAC and replay integrity of an untrusted API response. */
export async function verifySignedChainEnvelope(
  value: unknown,
  secret: AuthoritySecret,
): Promise<ChainState | null> {
  try {
    assertEnvelope(value);
    const key = await importSigningKey(secret);
    const validSignature = await globalThis.crypto.subtle.verify(
      "HMAC",
      key,
      asBufferSource(fromBase64Url(value.signature)),
      asBufferSource(signingBytes(value.payload)),
    );
    if (!validSignature) return null;
    const chain = decodeChain(value.payload);
    return verifyChainIntegrity(chain) ? chain : null;
  } catch {
    return null;
  }
}

/** Verifies a parent envelope, appends one valid attempt, and signs the result. */
export async function appendSignedAttempt(
  parentEnvelope: unknown,
  attempt: AttemptRecord,
  secret: AuthoritySecret,
): Promise<SignedChainEnvelope> {
  const parent = await verifySignedChainEnvelope(parentEnvelope, secret);
  if (parent === null) {
    throw new AuthorityError("Parent chain signature is invalid");
  }
  return signChain(appendVerifiedAttempt(parent, attempt), secret);
}
