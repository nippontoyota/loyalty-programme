// Which staff-award event types each narrow admin role can submit, and
// which page they land on. Confirmed mapping (Loyalty_Redemption_Plan.xlsx
// review): "Repurchase Bonus" has no trade-in component ("New car
// purchase" only) so it groups with Sales/Counter's New Car referral,
// not UTRUST's trade-in-flavored categories.

import type { StaffAwardEventType } from '../../../../src/lib/loyalty';
import type { AdminRole } from './current-admin';

export interface StaffAwardCategory {
  eventType: StaffAwardEventType;
  label: string;
  points: number;
}

export const STAFF_AWARD_ROLE_PAGES: Partial<Record<AdminRole, { path: string; label: string; categories: StaffAwardCategory[] }>> = {
  SALES_COUNTER: {
    path: '/admin/awards/sales-counter',
    label: 'Sales/Counter Awards',
    categories: [
      { eventType: 'new_car_referral', label: 'New Car referral', points: 1000 },
      { eventType: 'repurchase_bonus', label: 'Repurchase Bonus (new car purchase)', points: 1000 },
    ],
  },
  UTRUST: {
    path: '/admin/awards/utrust',
    label: 'UTRUST Awards',
    categories: [
      { eventType: 'used_car_referral_trade_in', label: 'Used Car referral — trade-in', points: 500 },
      { eventType: 'used_car_referral_retail', label: 'Used Car referral — retail', points: 500 },
      { eventType: 'repurchase_trade_in_bonus', label: 'Repurchase with trade-in Bonus', points: 1500 },
    ],
  },
  INSURANCE: {
    path: '/admin/awards/insurance',
    label: 'Insurance Awards',
    categories: [{ eventType: 'ntp_to_tp_renewal', label: 'NTP to TP Renewal', points: 200 }],
  },
};
