import { describe, expect, it } from 'vitest';

import { cn } from './cn';

describe('cn', () => {
  it('merges custom radius tokens', () => {
    expect(cn('rounded-button', 'rounded-full')).toBe('rounded-full');
    expect(cn('rounded-card', 'rounded-nest')).toBe('rounded-nest');
    expect(cn('rounded-t-sheet', 'rounded-t-card')).toBe('rounded-t-card');
  });

  it('keeps a custom size next to a colour', () => {
    expect(cn('text-body-sm', 'text-ink')).toBe('text-body-sm text-ink');
    expect(cn('text-body-sm', 'text-body-lg')).toBe('text-body-lg');
  });

  it('lets a later text role replace size, weight and tracking', () => {
    expect(cn('text-body-sm font-semibold tracking-eyebrow', 'type-section')).toBe('type-section');
    expect(cn('type-section', 'text-ink')).toBe('type-section text-ink');
  });

  it('merges the shadow ring token', () => {
    expect(cn('shadow-card', 'shadow-ring')).toBe('shadow-ring');
  });
});
