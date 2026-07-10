import { readFileSync } from "node:fs";
import path from "node:path";
import bcrypt from "bcryptjs";
import { isTest } from "../env";

export const MIN_PASSWORD_LENGTH = 12;
export const MAX_PASSWORD_LENGTH = 128;

/**
 * bcrypt cost. 12 is the production value. The test suite hashes dozens of
 * passwords and a pure-JS bcrypt at cost 12 turns that into minutes, so the
 * cost is lowered only when NODE_ENV is test, never from a plain env var.
 */
const BCRYPT_COST = isTest ? 4 : 12;

/**
 * Top 10k passwords, bundled at server/data/common-passwords.txt. Bundled
 * rather than fetched: a password check that depends on a third party being up
 * is a password check that fails open.
 */
const commonPasswords: ReadonlySet<string> = (() => {
  const file = path.join(__dirname, "..", "..", "data", "common-passwords.txt");
  const contents = readFileSync(file, "utf8");
  return new Set(
    contents
      .split("\n")
      .map((line) => line.trim().toLowerCase())
      .filter(Boolean),
  );
})();

export function isCommonPassword(password: string): boolean {
  return commonPasswords.has(password.toLowerCase());
}

export function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_COST);
}

export function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

/**
 * A hash of a value nobody knows, generated at startup. Comparing against it
 * when the email does not exist costs the same as comparing against a real
 * hash, so response time does not reveal whether an account exists.
 */
const decoyHash = bcrypt.hashSync(
  "kanbo decoy: never a real password " + Math.random().toString(36),
  BCRYPT_COST,
);

/** Burn the time a real verification would have taken. Result is discarded. */
export async function decoyVerify(password: string): Promise<void> {
  await bcrypt.compare(password, decoyHash);
}

/** Burn the time a real registration hash would have taken. */
export async function decoyHashPassword(password: string): Promise<void> {
  await bcrypt.hash(password, BCRYPT_COST);
}
