import { describe, expect, it } from 'vitest';

import { timeOf } from './format';

describe('timeOf', () => {
  it('drops seconds from API wall-clock times', () => {
    expect(timeOf('16:00:00')).toBe('16:00');
    expect(timeOf('9:30')).toBe('9:30');
  });

  it('keeps already-formatted times and handles blanks', () => {
    expect(timeOf('4:00 PM')).toBe('4:00 PM');
    expect(timeOf(null)).toBeNull();
    expect(timeOf('')).toBeNull();
  });
});
