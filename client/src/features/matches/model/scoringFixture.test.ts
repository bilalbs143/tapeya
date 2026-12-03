import { describe, expect, it } from 'vitest';

import { shortCode } from './scoringFixture';

describe('shortCode', () => {
  it("uses a club's own code, as the tournament workspace does", () => {
    expect(shortCode('QA Lions', 'QAL', false)).toBe('QAL');
    expect(shortCode('Karachi Kings', 'kng', false)).toBe('KNG');
  });

  it('uses initials for Quick Match sides, whose codes are generated', () => {
    expect(shortCode('QA Falcons', 'QAFAY66H', true)).toBe('QF');
    expect(shortCode('QA Falcons', 'QAFAY66H')).toBe('QF');
  });

  it('falls back to initials, then the name, when a club has no code', () => {
    expect(shortCode('Karachi Kings', null, false)).toBe('KK');
    expect(shortCode('Lions', '', false)).toBe('LIO');
  });
});
