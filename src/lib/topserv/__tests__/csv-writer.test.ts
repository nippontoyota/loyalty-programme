import { describe, expect, it } from 'vitest';
import { toCsv } from '../csv-writer';

describe('toCsv', () => {
  it('quotes values containing commas, quotes, or newlines', () => {
    const csv = toCsv(['a', 'b'], [{ a: 'has,comma', b: 'has"quote' }, { a: 'line\nbreak', b: null }]);
    const lines = csv.trim().split('\r\n');
    expect(lines[0]).toBe('a,b');
    expect(lines[1]).toBe('"has,comma","has""quote"');
    expect(lines[2]).toBe('"line\nbreak",');
  });

  it('leaves plain values unquoted', () => {
    const csv = toCsv(['a'], [{ a: 'plain' }]);
    expect(csv.trim()).toBe('a\r\nplain');
  });
});
