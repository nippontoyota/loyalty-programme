import { ConsoleNotificationProvider } from './console-provider';
import type { NotificationService } from './types';

export * from './types';
export { ConsoleNotificationProvider };

let cached: NotificationService | null = null;

/**
 * OTP_PROVIDER env var selects the implementation. Only 'console'
 * (dev stub) exists today — see .env.example. Swapping in a real SMS
 * provider means adding a new class here and a new case below, nothing
 * else in the codebase should need to change (see the NotificationService
 * interface).
 */
export function getNotificationService(): NotificationService {
  if (cached) return cached;

  const provider = process.env.OTP_PROVIDER ?? 'console';
  switch (provider) {
    case 'console':
      cached = new ConsoleNotificationProvider();
      return cached;
    default:
      throw new Error(
        `Unknown OTP_PROVIDER '${provider}'. Only 'console' (dev stub) is implemented — ` +
          `add a real SMS provider class in src/lib/notifications/ before setting this to anything else.`
      );
  }
}
