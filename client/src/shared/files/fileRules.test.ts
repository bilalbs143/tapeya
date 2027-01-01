import { describe, expect, it } from 'vitest';

import { checkFile, FILE_RULES, withKnownType } from './fileRules';

const MB = 1024 * 1024;
const file = (name: string, type: string, size = 10) => new File([new Uint8Array(size)], name, { type });

describe('checkFile', () => {
  it('accepts what the rule lists, up to its limit', () => {
    expect(checkFile(file('a.jpg', 'image/jpeg', 5 * MB), FILE_RULES.photo)).toBeNull();
    expect(checkFile(file('a.pdf', 'application/pdf'), FILE_RULES.supportAttachment)).toBeNull();
    expect(checkFile(file('a.mov', 'video/quicktime'), { types: ['video/*'], label: 'a video' })).toBeNull();
  });

  it.each([
    ['wrong_type', file('a.heic', 'image/heic')],
    ['wrong_type', file('a.pdf', 'application/pdf')],
    ['empty', file('a.jpg', 'image/jpeg', 0)],
    ['too_large', file('a.jpg', 'image/jpeg', 5 * MB + 1)],
  ])('refuses: %s', (code, bad) => {
    expect(checkFile(bad, FILE_RULES.photo)?.code).toBe(code);
  });
});

describe('withKnownType', () => {
  it('fills in a type the phone left out, keeping name and contents', () => {
    expect(withKnownType(file('Clip.MP4', '', 3))).toMatchObject({ name: 'Clip.MP4', type: 'video/mp4', size: 3 });
    expect(withKnownType(file('a.pdf', 'application/octet-stream')).type).toBe('application/pdf');
    expect(withKnownType(file('a.jpg', 'image/jpg')).type).toBe('image/jpeg');
  });

  it('leaves everything else alone', () => {
    const photo = file('a.jpg', 'image/jpeg');
    expect(withKnownType(photo)).toBe(photo);
    expect(withKnownType(file('mystery', '')).type).toBe('');
  });
});
