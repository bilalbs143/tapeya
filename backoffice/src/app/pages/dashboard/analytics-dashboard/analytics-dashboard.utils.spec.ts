import {
  describeDuration,
  flagEmoji,
  formatCount,
  formatDuration,
  formatShare,
  heatmapPeak,
  hourLabel,
  percentChange,
  shortDate,
  timeUntil,
  trend,
} from './analytics-dashboard.utils';

describe('analytics-dashboard utils', () => {
  it('formats counts exactly under 10k and compactly above', () => {
    expect(formatCount(2852)).toBe('2,852');
    expect(formatCount(12251)).toBe('12.3K');
    expect(formatCount(null)).toBe('—');
  });

  it('formats durations for tiles and sentences', () => {
    expect(formatDuration(2089)).toBe('34m 49s');
    expect(formatDuration(4000)).toBe('1h 6m');
    expect(formatDuration(42)).toBe('42s');
    expect(describeDuration(2089)).toBe('35 minutes');
  });

  it('treats small changes as flat and has no baseline for zero', () => {
    expect(percentChange(115, 100)).toBeCloseTo(15);
    expect(percentChange(10, 0)).toBeNull();
    expect(trend(101, 100).direction).toBe('flat');
    expect(trend(115, 100)).toEqual({ caption: '↑ 15% vs last week', tone: 'success', direction: 'up' });
    expect(trend(85, 100).tone).toBe('warning');
    expect(trend(5, 0).direction).toBe('none');
  });

  it('finds the busiest heatmap cell', () => {
    expect(
      heatmapPeak([
        [0, 2],
        [5, 1],
      ])
    ).toEqual({ day: 1, hour: 0, value: 5 });
    expect(heatmapPeak([[0, 0]])).toBeNull();
  });

  it('formats small helpers', () => {
    expect(hourLabel(0)).toBe('12 AM');
    expect(hourLabel(14)).toBe('2 PM');
    expect(formatShare(0.4)).toBe('<1%');
    expect(flagEmoji('pk')).toBe('🇵🇰');
    expect(flagEmoji(null)).toBe('🌐');
    expect(shortDate('2026-12-04', true)).toBe('Fri, Dec 4');
    expect(timeUntil('2026-12-08T08:00:00Z', Date.parse('2026-12-08T02:30:00Z'))).toBe('in 5 h 30 min');
  });
});
