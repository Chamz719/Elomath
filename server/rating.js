// Glicko-1, the rating family chess.com uses. Each player has a rating and a
// rating deviation (RD): how unsure we are of the rating. New or returning
// players have a high RD and move quickly; regular players move slowly.

export const START_RATING = 500;
export const START_RD = 200;
const MIN_RD = 50;
const MIN_RATING = 100;
const Q = Math.log(10) / 400;
const RD_GROWTH_PER_DAY = (START_RD ** 2 - MIN_RD ** 2) / 365; // back to fully unsure after a year away
const PROBLEM_K = 4; // most a single problem can move a rating

const g = (rd) => 1 / Math.sqrt(1 + (3 * Q * Q * rd * rd) / Math.PI ** 2);

export function currentRd(rd, lastPlayedAt, now = Date.now()) {
  if (!lastPlayedAt) return rd;
  const days = Math.max(0, now - lastPlayedAt) / 86400000;
  return Math.min(START_RD, Math.sqrt(rd * rd + RD_GROWTH_PER_DAY * days));
}

/** score: 1 win, 0.5 draw, 0 loss. Returns the unrounded change and the new RD. */
export function matchChange(me, opponent, score) {
  const gOpp = g(opponent.rd);
  const expected = 1 / (1 + 10 ** ((-gOpp * (me.rating - opponent.rating)) / 400));
  const inverseD2 = Q * Q * gOpp * gOpp * expected * (1 - expected);
  const precision = 1 / me.rd ** 2 + inverseD2;
  return { change: (Q / precision) * gOpp * (score - expected), rd: Math.max(MIN_RD, Math.sqrt(1 / precision)) };
}

/** A solved problem is a small win against the problem's own rating; a missed one is a small loss. */
export function problemChange(rating, problemRating, solved) {
  const expected = 1 / (1 + 10 ** ((problemRating - rating) / 400));
  return PROBLEM_K * ((solved ? 1 : 0) - expected);
}

/**
 * Whole-number result for one player. `problems` is [{ rating, solved }].
 * A match win always gains at least 1 point and a loss always costs at least 1,
 * whatever happened on individual problems. Ratings never drop below 100.
 */
export function settle(me, opponent, score, problems) {
  const match = matchChange(me, opponent, score);
  const solving = problems.reduce((sum, p) => sum + problemChange(me.rating, p.rating, p.solved), 0);
  let delta = Math.round(match.change + solving);
  if (score === 1) delta = Math.max(1, delta);
  if (score === 0) delta = Math.min(-1, delta);
  const rating = Math.max(MIN_RATING, me.rating + delta);
  delta = rating - me.rating;
  const problemPart = Math.round(solving);
  return { rating, rd: match.rd, delta, problemPart, matchPart: delta - problemPart };
}
