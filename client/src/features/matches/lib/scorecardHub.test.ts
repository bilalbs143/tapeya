import { describe, expect, it } from 'vitest';

import { scorecardHubShowsTournamentChips } from './scorecardHub';

describe('scorecardHubShowsTournamentChips', () => {
  it('shows chips only when there is more than one tournament', () => {
    expect(scorecardHubShowsTournamentChips(0)).toBe(false);
    expect(scorecardHubShowsTournamentChips(1)).toBe(false);
    expect(scorecardHubShowsTournamentChips(2)).toBe(true);
  });
});
