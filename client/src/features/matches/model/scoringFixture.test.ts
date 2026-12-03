import { describe, expect, it } from 'vitest';

import { shortCode } from './scoringFixture';

describe('shortCode', () => {
  it("uses a club's own code, as the tournament workspace does", () => {
    expect(shortCode('QA Lions', 'QAL', false)).toBe('QAL');
    expect(shortCode('Karachi Kings', 'kng', false)).toBe('KNG');
  });

  it('uses a 3-letter Quick Match code as stored', () => {
    expect(shortCode('QA Falcons', 'QAF', true)).toBe('QAF');
    expect(shortCode('Street Kings', 'SKE', true)).toBe('SKE');
  });

  it('keeps initials for legacy Quick Match codes that were longer random strings', () => {
    expect(shortCode('QA Falcons', 'QAFAY66H', true)).toBe('QF');
    expect(shortCode('QA Falcons', 'QAFAY66H')).toBe('QF');
  });

  it('falls back to initials, then the name, when a club has no code', () => {
    expect(shortCode('Karachi Kings', null, false)).toBe('KK');
    expect(shortCode('Lions', '', false)).toBe('LIO');
  });
});
