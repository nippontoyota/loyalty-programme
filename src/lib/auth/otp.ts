// Customer-portal phone verification (brief section 4). This is the
// single entry point that decides "returning customer" (reuse their
// customer_account) vs "first-time signup" (create one via
// registerAndMatch, src/lib/customer-matching/) — registerAndMatch
// itself has no concept of "already registered", it always creates a
// row, so callers must not call it directly for a login flow.
//
// Responses are deliberately uniform regardless of whether the mobile
// number is already registered — brief section 4 requires protection
// against account enumeration, so requestOtp always "succeeds" (sends
// or rate-limits) the same way whether the account is new or existing.

import type { SupabaseClient } from '@supabase/supabase-js';
import { normalizeMobile, registerAndMatch } from '../customer-matching';
import type { SignupInput } from '../customer-matching';
import type { NotificationService } from '../notifications';
import { generateOtpCode, hashOtpCode, verifyOtpCode } from './hash';

const OTP_VALIDITY_MINUTES = 5;
const RATE_LIMIT_WINDOW_MINUTES = 60;
const RATE_LIMIT_MAX_REQUESTS = 5;
const MAX_VERIFY_ATTEMPTS = 5;

export interface RequestOtpResult {
  customerAccountId: string;
  rateLimited: boolean;
}

export type VerifyOtpResult =
  | { kind: 'verified'; customerAccountId: string }
  | { kind: 'invalid' }
  | { kind: 'expired' }
  | { kind: 'too_many_attempts' };

async function getOrCreateAccountForMobile(
  db: SupabaseClient,
  input: SignupInput,
  normalizedMobile: string
): Promise<string> {
  const { data: existing, error } = await db
    .from('customer_accounts')
    .select('id')
    .eq('entered_mobile_normalized', normalizedMobile)
    .maybeSingle();
  if (error) throw new Error(`Failed to look up customer_account by mobile: ${error.message}`);
  if (existing) return existing.id;

  try {
    const result = await registerAndMatch(db, input);
    return result.customerAccountId;
  } catch (err) {
    // Race: another request for the same mobile won between our lookup
    // and this insert. The unique index on entered_mobile_normalized
    // (migration 0008) is the actual guarantee; fall back to it rather
    // than surfacing a spurious failure to a customer whose account
    // now genuinely exists.
    const message = err instanceof Error ? err.message : String(err);
    if (!message.includes('duplicate key')) throw err;

    const { data: raceWinner, error: refetchError } = await db
      .from('customer_accounts')
      .select('id')
      .eq('entered_mobile_normalized', normalizedMobile)
      .single();
    if (refetchError) throw new Error(`Failed to recover from concurrent signup race: ${refetchError.message}`);
    return raceWinner.id;
  }
}

export async function requestOtp(
  db: SupabaseClient,
  notifications: NotificationService,
  input: SignupInput
): Promise<RequestOtpResult> {
  const normalizedMobile = normalizeMobile(input.enteredMobile);
  const customerAccountId = await getOrCreateAccountForMobile(db, input, normalizedMobile);

  const since = new Date(Date.now() - RATE_LIMIT_WINDOW_MINUTES * 60_000).toISOString();
  const { count, error: countError } = await db
    .from('otp_codes')
    .select('id', { count: 'exact', head: true })
    .eq('mobile_normalized', normalizedMobile)
    .gte('created_at', since);
  if (countError) throw new Error(`Failed to check OTP rate limit: ${countError.message}`);

  if ((count ?? 0) >= RATE_LIMIT_MAX_REQUESTS) {
    return { customerAccountId, rateLimited: true };
  }

  const code = generateOtpCode();
  const { hash, salt } = hashOtpCode(code);
  const expiresAt = new Date(Date.now() + OTP_VALIDITY_MINUTES * 60_000);

  const { error: insertError } = await db.from('otp_codes').insert({
    customer_account_id: customerAccountId,
    mobile_normalized: normalizedMobile,
    code_hash: hash,
    salt,
    expires_at: expiresAt.toISOString(),
    max_attempts: MAX_VERIFY_ATTEMPTS,
  });
  if (insertError) throw new Error(`Failed to store OTP: ${insertError.message}`);

  await notifications.send({
    kind: 'otp',
    mobile: normalizedMobile,
    code,
    expiresInMinutes: OTP_VALIDITY_MINUTES,
  });

  return { customerAccountId, rateLimited: false };
}

export async function verifyOtp(db: SupabaseClient, mobile: string, code: string): Promise<VerifyOtpResult> {
  const normalizedMobile = normalizeMobile(mobile);

  const { data: otpRow, error } = await db
    .from('otp_codes')
    .select('id, customer_account_id, code_hash, salt, expires_at, attempts, max_attempts, consumed_at')
    .eq('mobile_normalized', normalizedMobile)
    .is('consumed_at', null)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`Failed to look up OTP: ${error.message}`);
  if (!otpRow) return { kind: 'invalid' };

  if (otpRow.attempts >= otpRow.max_attempts) {
    return { kind: 'too_many_attempts' };
  }

  if (new Date(otpRow.expires_at).getTime() < Date.now()) {
    return { kind: 'expired' };
  }

  const isValid = verifyOtpCode(code, otpRow.salt, otpRow.code_hash);

  if (!isValid) {
    const { error: attemptError } = await db
      .from('otp_codes')
      .update({ attempts: otpRow.attempts + 1 })
      .eq('id', otpRow.id);
    if (attemptError) throw new Error(`Failed to record OTP attempt: ${attemptError.message}`);
    return { kind: 'invalid' };
  }

  const { error: consumeError } = await db
    .from('otp_codes')
    .update({ consumed_at: new Date().toISOString() })
    .eq('id', otpRow.id);
  if (consumeError) throw new Error(`Failed to consume OTP: ${consumeError.message}`);

  return { kind: 'verified', customerAccountId: otpRow.customer_account_id };
}
