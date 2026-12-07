import { singleEndedSurfaceTokens } from './single-ended-surface';

describe('singleEndedSurfaceTokens', () => {
  it('keeps the light side of light-dark() when the value references surface scale', () => {
    const input = {
      semantic: {
        colorScheme: {
          border: 'light-dark({surface.200}, {surface.700})',
          text: 'light-dark({text.color}, {text.color})',
        },
      },
    };

    expect(singleEndedSurfaceTokens(input)).toEqual({
      semantic: {
        colorScheme: {
          border: '{surface.200}',
          text: '{text.color}',
        },
      },
    });
  });

  it('leaves status hues and non-light-dark values alone', () => {
    const input = {
      semantic: {
        success: 'light-dark({green.500}, {green.400})',
        primary: '{primary.500}',
        mix: 'color-mix(in srgb, {surface.200} 50%, transparent)',
      },
    };

    // green.* is not a flipping surface/content/text/form.field ref → unchanged (empty patch)
    // color-mix with surface still matches FLIPPING_REF but is not light-dark() → unchanged
    expect(singleEndedSurfaceTokens(input)).toEqual({});
  });

  it('handles nested light-dark parentheses', () => {
    const input = {
      shadow: 'light-dark(0 0 0 1px color-mix(in srgb, {surface.200} 80%, transparent), {surface.700})',
    };

    expect(singleEndedSurfaceTokens(input)).toEqual({
      shadow: '0 0 0 1px color-mix(in srgb, {surface.200} 80%, transparent)',
    });
  });
});
