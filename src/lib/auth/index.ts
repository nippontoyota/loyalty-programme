// OTP-based auth — dormant, not wired into the web app (see
// password.ts's header comment for why). Kept intact and exported in
// case SMS/WhatsApp delivery becomes viable later.
export { requestOtp, verifyOtp } from './otp';
export type { RequestOtpResult, VerifyOtpResult } from './otp';
export { generateOtpCode, hashOtpCode, verifyOtpCode } from './hash';
export { issueSessionForAccount } from './session';
export type { SessionTokens } from './session';

// Active customer auth mechanism.
export { registerWithPassword, loginWithPassword } from './password';
export type { SignupResult, LoginResult } from './password';
