// Kept abstract per brief section 37 — delivery channel (SMS today,
// WhatsApp/email/push later) is an implementation detail behind this
// interface. Nothing outside src/lib/notifications/ should know which
// provider is active.

export type NotificationEvent =
  | { kind: 'otp'; mobile: string; code: string; expiresInMinutes: number }
  | { kind: 'welcome'; mobile: string; name: string }
  | { kind: 'points_earned'; mobile: string; points: number; balance: number }
  | { kind: 'tier_upgraded'; mobile: string; tierName: string }
  | { kind: 'points_expiring_soon'; mobile: string; points: number; expiresOn: string };

export interface NotificationService {
  send(event: NotificationEvent): Promise<void>;
}
