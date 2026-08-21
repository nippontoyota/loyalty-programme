// Development-only stub (user decision: no SMS provider account exists
// yet — log OTPs to the server console instead). NEVER use this in
// production; it does not deliver anything to the customer's phone.

import type { NotificationEvent, NotificationService } from './types';

export class ConsoleNotificationProvider implements NotificationService {
  async send(event: NotificationEvent): Promise<void> {
    if (event.kind === 'otp') {
      // eslint-disable-next-line no-console
      console.log(
        `[DEV OTP — not sent via SMS] mobile=${event.mobile} code=${event.code} ` +
          `(expires in ${event.expiresInMinutes} min)`
      );
      return;
    }
    // eslint-disable-next-line no-console
    console.log(`[DEV notification] ${JSON.stringify(event)}`);
  }
}
