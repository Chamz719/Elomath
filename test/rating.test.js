import test from 'node:test';
import assert from 'node:assert/strict';
import { settle, matchChange, currentRd } from '../server/rating.js';

const p = (rating, rd = 60) => ({ rating, rd });
const even = [{ rating: 1000, solved: true }, { rating: 1000, solved: false }];

test("matches the worked example in Glickman's Glicko paper", () => {
  // Opponent 1 of the example alone: g(30) = 0.9955, E = 0.639.
  const { change } = matchChange(p(1500, 200), p(1400, 30), 1);
  const q = Math.log(10) / 400, g = 0.9955, E = 0.639;
  const want = (q / (1 / 200 ** 2 + q * q * g * g * E * (1 - E))) * g * (1 - E);
  assert.ok(Math.abs(change - want) < 0.2);
});

test('the size of a change depends on how strong the opponent is', () => {
  const d = (opp, score) => settle(p(1000), p(opp), score, even).delta;
  assert.ok(d(1400, 1) > d(1000, 1) && d(1000, 1) > d(600, 1) && d(600, 1) > 0);
  assert.ok(d(600, 0) < d(1000, 0) && d(1000, 0) < d(1400, 0) && d(1400, 0) < 0);
});

test('winners always gain, losers always drop, and 100 is the floor', () => {
  const all = (solved) => Array.from({ length: 5 }, () => ({ rating: 1000, solved }));
  assert.ok(settle(p(1000), p(200), 1, all(false)).delta >= 1);
  assert.ok(settle(p(1000), p(1900), 0, all(true)).delta <= -1);
  assert.equal(settle(p(105, 200), p(105, 200), 0, all(false)).rating, 100);
});

test('solving a problem helps and missing one hurts', () => {
  const d = (solved) => settle(p(1000), p(1000), 0.5, [{ rating: 1000, solved }]).delta;
  assert.ok(d(true) > 0 && d(false) < 0);
});

test('uncertainty shrinks with play and grows with time away', () => {
  assert.ok(settle(p(500, 200), p(500, 200), 1, []).rd < 200);
  const now = Date.now();
  assert.ok(currentRd(60, now - 90 * 86400000, now) > 100);
  assert.equal(currentRd(60, now - 4000 * 86400000, now), 200);
});
