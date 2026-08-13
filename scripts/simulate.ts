// Standalone proof that Transaction -> Rule -> Points -> Ledger -> Balance
// works end-to-end, before any of this touches a real Supabase instance.
// Run: npx tsc && node dist/scripts/simulate.js

import { calculatePoints, RuleConflictError } from '../src/lib/loyalty/calculate';
import { buildLedgerEntry } from '../src/lib/loyalty/ledger';
import type { LoyaltyRule, Transaction } from '../src/lib/loyalty/types';

const baseRateRule: LoyaltyRule = {
  id: 'rule-1',
  eventType: 'service_billing',
  department: null,
  category: null,
  calculationType: 'rate',
  baseRate: 100,
  flatPoints: null,
  minAmount: null,
  maxAmount: null,
  defaultTierMultiplier: 1.0,
  defaultCampaignMultiplier: 1.0,
  version: 1,
  status: 'published',
  effectiveFrom: '2026-01-01T00:00:00Z',
  effectiveTo: null,
};

function makeTxn(overrides: Partial<Transaction>): Transaction {
  return {
    id: 'txn-' + Math.random().toString(36).slice(2, 8),
    customerId: 'cust-1',
    vehicleId: 'veh-1',
    dealerId: 'dealer-1',
    department: 'counter',
    transactionType: 'service_billing',
    category: null,
    amount: 0,
    status: 'posted',
    occurredAt: '2026-08-13T10:00:00Z',
    ...overrides,
  };
}

function run(label: string, txn: Transaction, rules: LoyaltyRule[]) {
  console.log(`\n--- ${label} ---`);
  try {
    const result = calculatePoints(txn, rules);
    console.log('eligible:', result.eligible);
    if (!result.eligible) {
      console.log('reason:', result.reason);
      return;
    }
    console.log('breakdown:', result.breakdown);
    console.log('finalPoints:', result.finalPoints);

    const entry = buildLedgerEntry(txn, result);
    console.log('ledger entry:', entry);
  } catch (err) {
    if (err instanceof RuleConflictError) {
      console.log('BLOCKED — rule conflict, routed to exception handling:');
      console.log(err.message);
    } else {
      throw err;
    }
  }
}

// 1. Normal case: ₹1490 service bill -> floor(1490/100) = 14 points
run('Normal service billing', makeTxn({ amount: 1490 }), [baseRateRule]);

// 2. Sub-₹100 transaction -> 0 points, no ledger row, but explainable
run('Sub-minimum amount', makeTxn({ amount: 45 }), [baseRateRule]);

// 3. No matching rule (wrong event type) -> not eligible, explicit reason
run(
  'No matching rule',
  makeTxn({ transactionType: 'utrust_exchange', department: 'utrust' }),
  [baseRateRule]
);

// 4. Two published, overlapping, matching rules -> must NOT silently pick one
const duplicateRule: LoyaltyRule = { ...baseRateRule, id: 'rule-2', version: 2 };
run('Conflicting published rules', makeTxn({ amount: 1000 }), [
  baseRateRule,
  duplicateRule,
]);

// 5. Reversed transaction -> not eligible regardless of amount
run(
  'Reversed transaction',
  makeTxn({ amount: 5000, status: 'reversed' }),
  [baseRateRule]
);

// 6. Running balance across multiple postings for one customer
console.log('\n--- Running balance simulation ---');
const txns = [makeTxn({ amount: 1490 }), makeTxn({ amount: 3000 }), makeTxn({ amount: 250 })];
let balance = 0;
for (const t of txns) {
  const result = calculatePoints(t, [baseRateRule]);
  const entry = buildLedgerEntry(t, result);
  if (entry) balance += entry.points;
  console.log(`  txn amount=${t.amount} -> +${result.finalPoints} pts (running balance: ${balance})`);
}
console.log('Final balance:', balance);
