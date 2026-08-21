import { describe, expect, it } from 'vitest';
import { matchCustomer } from '../match';
import { nameSimilarity, normalizeMobile } from '../normalize';
import type { CustomerCandidate } from '../types';

function candidate(overrides: Partial<CustomerCandidate>): CustomerCandidate {
  return {
    id: 'cust-' + Math.random().toString(36).slice(2, 8),
    name: 'Rahul Kumar',
    primaryMobile: '9876543210',
    alternateMobile: null,
    whatsappMobile: null,
    ...overrides,
  };
}

describe('normalizeMobile', () => {
  it('strips country code / formatting to the last 10 digits', () => {
    expect(normalizeMobile('+91 98765 43210')).toBe('9876543210');
    expect(normalizeMobile('09876543210')).toBe('9876543210');
    expect(normalizeMobile('9876543210')).toBe('9876543210');
  });
});

describe('nameSimilarity', () => {
  it('scores an exact match as 1', () => {
    expect(nameSimilarity('Rahul Kumar', 'Rahul Kumar')).toBe(1);
  });

  it('is order-independent', () => {
    expect(nameSimilarity('Kumar Rahul', 'Rahul Kumar')).toBe(1);
  });

  it('scores a genuinely different name low', () => {
    expect(nameSimilarity('Rahul Kumar', 'Priya Nair')).toBe(0);
  });

  it('scores a partial/spelling variation in between', () => {
    const score = nameSimilarity('Rahul Kumar', 'Rakesh Kumar');
    expect(score).toBeGreaterThan(0);
    expect(score).toBeLessThan(1);
  });
});

describe('matchCustomer — identity resolution (brief section 3)', () => {
  it('no candidates -> no_match (safe to create a new customer)', () => {
    const outcome = matchCustomer({ enteredName: 'Rahul Kumar', enteredMobile: '9876543210' }, []);
    expect(outcome.kind).toBe('no_match');
  });

  it('single candidate, matching name -> matched (auto-link)', () => {
    const c = candidate({ name: 'Rahul Kumar' });
    const outcome = matchCustomer({ enteredName: 'Rahul Kumar', enteredMobile: '9876543210' }, [c]);
    expect(outcome).toMatchObject({ kind: 'matched', customerId: c.id });
  });

  it('single candidate, spelling variation still trusted above threshold', () => {
    const c = candidate({ name: 'Rahul  Kumar' });
    const outcome = matchCustomer({ enteredName: 'rahul kumar', enteredMobile: '9876543210' }, [c]);
    expect(outcome.kind).toBe('matched');
  });

  it('single candidate, name looks like a different person -> ambiguous, never auto-linked', () => {
    const c = candidate({ name: 'Suresh Nair' });
    const outcome = matchCustomer({ enteredName: 'Rahul Kumar', enteredMobile: '9876543210' }, [c]);
    expect(outcome.kind).toBe('ambiguous');
    if (outcome.kind === 'ambiguous') {
      expect(outcome.candidateCustomerIds).toEqual([c.id]);
    }
  });

  it('multiple candidates sharing a mobile, name narrows to exactly one -> matched', () => {
    const good = candidate({ name: 'Rahul Kumar' });
    const other = candidate({ name: 'Suresh Nair' });
    const outcome = matchCustomer({ enteredName: 'Rahul Kumar', enteredMobile: '9876543210' }, [good, other]);
    expect(outcome).toMatchObject({ kind: 'matched', customerId: good.id });
  });

  it('multiple candidates, none/multiple name matches -> ambiguous, flagged for admin review', () => {
    const a = candidate({ name: 'Rahul Kumar' });
    const b = candidate({ name: 'Rahul Kumar' }); // family sharing a number, same name
    const outcome = matchCustomer({ enteredName: 'Rahul Kumar', enteredMobile: '9876543210' }, [a, b]);
    expect(outcome.kind).toBe('ambiguous');
    if (outcome.kind === 'ambiguous') {
      expect(outcome.candidateCustomerIds.sort()).toEqual([a.id, b.id].sort());
    }
  });

  it('multiple candidates, no name similarity to any -> ambiguous with all candidates listed', () => {
    const a = candidate({ name: 'Suresh Nair' });
    const b = candidate({ name: 'Deepa Menon' });
    const outcome = matchCustomer({ enteredName: 'Rahul Kumar', enteredMobile: '9876543210' }, [a, b]);
    expect(outcome.kind).toBe('ambiguous');
    if (outcome.kind === 'ambiguous') {
      expect(outcome.candidateCustomerIds.sort()).toEqual([a.id, b.id].sort());
    }
  });
});
