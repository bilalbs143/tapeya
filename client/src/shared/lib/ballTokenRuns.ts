/**
 * Runs a ball display token adds to the total (tokens come from the API's
 * `BallDeliveryPresenter`). Wides and no-balls carry a 1-run penalty on top of the
 * runs shown: `WD` = 1, `2WD` = 3. Everything else is the digits it shows
 * (`4`, `2LB`, `1+W`, `W` = 0).
 */
export function ballTokenRuns(token: string | number): number {
  if (typeof token === 'number') return token;
  const shown = Number(token.replace(/\D/g, '')) || 0;
  return /wd|nb/i.test(token) ? shown + 1 : shown;
}

/** Runs across a run of ball tokens (an over, the last six…). */
export function ballTokensRuns(tokens: ReadonlyArray<string | number>): number {
  return tokens.reduce<number>((sum, token) => sum + ballTokenRuns(token), 0);
}
