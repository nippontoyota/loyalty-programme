// OTP codes are never stored in plaintext (brief section 4). scrypt is
// Node's built-in, no extra dependency needed for a 6-digit-code hash.

import { randomBytes, randomInt, scryptSync, timingSafeEqual } from 'crypto';

export function generateOtpCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, '0');
}

export function hashOtpCode(code: string): { hash: string; salt: string } {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(code, salt, 64).toString('hex');
  return { hash, salt };
}

export function verifyOtpCode(code: string, salt: string, expectedHash: string): boolean {
  const actual = scryptSync(code, salt, 64);
  const expected = Buffer.from(expectedHash, 'hex');
  if (actual.length !== expected.length) return false;
  return timingSafeEqual(actual, expected);
}
