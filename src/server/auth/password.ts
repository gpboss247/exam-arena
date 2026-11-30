import { compare, hash } from "bcryptjs";

/**
 * Bcrypt cost (SPEC.md D9). Bcrypt only uses the first 72 UTF-8 bytes, so the
 * validation layer rejects longer passwords instead of silently truncating.
 */
const BCRYPT_COST = 10;

export const MAX_PASSWORD_BYTES = 72;
export const MIN_PASSWORD_BYTES = 8;

/**
 * A fixed, valid bcrypt hash (cost 10) of a random string that is not, and will
 * never be, an account password. Sign-in compares against it when the email is
 * unknown so the response time does not reveal whether an account exists.
 */
const DUMMY_PASSWORD_HASH = "$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy";

export function hashPassword(password: string): Promise<string> {
  return hash(password, BCRYPT_COST);
}

export function verifyPassword(password: string, passwordHash: string): Promise<boolean> {
  return compare(password, passwordHash);
}

/** Burns the same bcrypt work as a real comparison, without authenticating anyone. */
export async function verifyDummyPassword(password: string): Promise<void> {
  await compare(password, DUMMY_PASSWORD_HASH);
}
