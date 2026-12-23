import test from 'node:test';
import assert from 'node:assert/strict';
import { TEMPLATES, TOPICS, pickSet, pickProblem, parseAnswer, sameAnswer, showAnswer } from '../shared/problems.js';

// Each solver works out the answer from the wording alone, by a different
// route from the template wherever possible (mostly brute force).
const count = (n, ok) => { let c = 0; for (let i = 0; i < n; i++) if (ok(i)) c++; return c; };
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const find = (a, b, ok) => range(a, b).find(ok);
const bits = (i) => i.toString(2).replace(/0/g, '').length;
const SUPS = '⁰¹²³⁴⁵⁶⁷⁸⁹';
const powers = (t) => [...t.matchAll(/(\d+)([⁰¹²³⁴⁵⁶⁷⁸⁹]+)/g)].map((m) => [Number(m[1]), Number([...m[2]].map((c) => SUPS.indexOf(c)).join(''))]);
const powmod = (a, n, m) => Number(BigInt(a) ** BigInt(n) % BigInt(m));
const heron = (a, b, c) => { const s = (a + b + c) / 2; return Math.sqrt(s * (s - a) * (s - b) * (s - c)); };
const partitions = (n, k) => (k === 1 ? (n >= 1 ? 1 : 0) : range(1, n).reduce((s, i) => s + partitions(n - i, k - 1), 0));
const paths = (a, b) => (a && b ? paths(a - 1, b) + paths(a, b - 1) : 1);
const arrangements = (w) => { const seen = new Set(); (function go(p, rest) { if (!rest) seen.add(p); for (let i = 0; i < rest.length; i++) if (rest.indexOf(rest[i]) === i) go(p + rest[i], rest.slice(0, i) + rest.slice(i + 1)); })('', w); return seen.size; };
const bisect = (f, lo, hi) => { for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if (f(m) < 0) lo = m; else hi = m; } return lo; };

const SOLVE = {
  'order-ops': ([a, b, c, d]) => a + b * c - d,
  'percent-of': ([p, n]) => n * p / 100,
  'add-fractions': ([a, b, c, d]) => a / b + c / d,
  ratio: ([a, b, n]) => find(1, n, (v) => v * b === (n - v) * a),
  'average-next': ([n, m, t]) => find(0, 100, (s) => Math.abs((n * m + s) / (n + 1) - t) < 1e-9),
  'double-discount': ([p, a, b]) => p * (1 - a / 100) * (1 - b / 100),
  'work-rate': ([a, b]) => 1 / (1 / a + 1 / b),
  linear: ([a, b, c]) => find(-50, 50, (v) => a * v + b === c),
  'linear-both': ([a, b, c, d]) => find(-50, 50, (v) => a * v + b === c * v + d),
  'sum-difference': ([s, d]) => find(0, 200, (v) => v - (s - v) === d),
  'arith-term': ([a, b, , n]) => { let v = a; for (let i = 1; i < n; i++) v += b - a; return v; },
  composition: ([a, b, , c, k]) => a * (k * k + c) + b,
  system: ([a, b, e, c, d, f]) => { const s = new Set(); for (const p of range(0, 30)) for (const q of range(0, 30)) if (a * p + b * q === e && c * p + d * q === f) s.add(p + q); assert.equal(s.size, 1); return [...s][0]; },
  quadratic: ([, p, q]) => Math.max(...range(0, 50).filter((v) => v * v - p * v + q === 0)),
  'exponent-eq': (_, t) => powers(t).reduce((s, [b, e]) => s + e * Math.log2(b), 0),
  'arith-sum': ([n, a, b]) => { let s = 0; for (let i = 0; i < n; i++) s += a + i * (b - a); return s; },
  log: ([a, e], t) => find(1, 1000, (v) => Math.abs(Math.log(v - a) / Math.log('₀₁₂₃₄₅'.indexOf(t.match(/log(.)/)[1])) - e) < 1e-9),
  vertex: ([, b, c]) => Math.min(...range(0, 50).map((v) => v * v - b * v + c)),
  'root-squares': ([, s, p]) => range(1, 50).filter((v) => v * v - s * v + p === 0).reduce((t, v) => t + v * v, 0),
  'reciprocal-sq': ([, k]) => { const v = (k + Math.sqrt(k * k - 4)) / 2; return v ** 2 + v ** -2; },
  geometric: ([a, b]) => { let s = 0; for (let i = 0; i < 200; i++) s += a * (b / a) ** i; return s; },
  'reciprocal-cube': ([, k]) => { const v = (k + Math.sqrt(k * k - 4)) / 2; return v ** 3 + v ** -3; },
  'triangle-angle': ([a, b]) => 180 - a - b,
  'rect-area': ([p, w]) => w * (p / 2 - w),
  pythagoras: ([a, b]) => Math.hypot(a, b),
  circle: ([A]) => 2 * Math.sqrt(A),
  'polygon-angle': ([n]) => 180 - 360 / n,
  distance: ([a, b, c, d]) => Math.hypot(a - c, b - d),
  'similar-area': ([a, b, A]) => A * (b / a) ** 2,
  'box-diagonal': ([a, b, c]) => Math.hypot(a, b, c),
  tangent: ([d, R]) => Math.sqrt(d * d - R * R),
  heron: ([a, b, c]) => heron(a, b, c),
  inradius: ([a, b]) => heron(a, b, Math.hypot(a, b)) / ((a + b + Math.hypot(a, b)) / 2),
  gcd: ([a, b]) => Math.max(...range(1, a).filter((v) => a % v === 0 && b % v === 0)),
  lcm: ([a, b]) => find(1, a * b, (v) => v % a === 0 && v % b === 0),
  'largest-prime': ([n]) => Math.max(...range(2, n).filter((v) => n % v === 0 && !range(2, v - 1).some((w) => v % w === 0))),
  'units-digit': (_, t) => powmod(...powers(t)[0], 10),
  divisors: ([n]) => range(1, n).filter((v) => n % v === 0).length,
  'power-mod': (nums, t) => powmod(...powers(t)[0], nums.at(-1)),
  crt: ([a, p, b, q]) => find(1, 200, (v) => v % p === a && v % q === b),
  'trailing-zeros': ([n]) => { let f = 1n, z = 0; for (let i = 1n; i <= n; i++) f *= i; while (f % 10n === 0n) { f /= 10n; z++; } return z; },
  outfits: ([a, b, c]) => a * b * c,
  handshakes: ([n]) => count(n * n, (i) => Math.floor(i / n) < i % n),
  'dice-sum': ([s]) => count(36, (i) => Math.floor(i / 6) + (i % 6) + 2 === s) / 36,
  letters: (_, t) => arrangements(t.match(/letters of ([A-Z]+)/)[1]),
  committee: ([k, n]) => count(2 ** n, (i) => bits(i) === k),
  'coin-heads': ([n, k]) => count(2 ** n, (i) => bits(i) === k) / 2 ** n,
  'same-color': ([a, b]) => { const n = a + b; return count(n * n, (i) => { const p = Math.floor(i / n), q = i % n; return p !== q && (p < a) === (q < a); }) / (n * (n - 1)); },
  'grid-paths': ([, , a, b]) => paths(a, b),
  candies: ([n, k]) => partitions(n, k),
};

test('every template gives the right answer, checked independently', () => {
  assert.equal(new Set(TEMPLATES.map((t) => t.id)).size, TEMPLATES.length);
  for (const t of TEMPLATES) {
    assert.ok(SOLVE[t.id], `no solver for ${t.id}`);
    assert.ok(TOPICS.includes(t.topic));
    for (let i = 0; i < (t.id === 'letters' ? 40 : 200); i++) {
      const p = t.make();
      const nums = (p.text.replace(/−(?=\d)/g, '-').replace(/x²/g, 'x²').match(/-?\d+/g) || []).map(Number);
      // Quadratics list the implied exponent first so positions line up.
      const list = /x²/.test(p.text) && ['quadratic', 'vertex', 'root-squares'].includes(t.id) ? [2, ...nums.map(Math.abs)]
        : t.id === 'composition' ? [nums[0], nums[1], 2, nums[2], nums[3]] : nums;
      const got = SOLVE[t.id](t.id === 'log' ? nums.map(Math.abs) : list, p.text), want = p.answer[0] / p.answer[1];
      assert.ok(Math.abs(got - want) < 1e-6, `${t.id}: ${p.text} → ${showAnswer(p.answer)}, solver says ${got}`);
      assert.doesNotMatch(p.text + p.solution, /NaN|undefined|Infinity|\d\.\d{4}/, t.id);
      assert.ok(sameAnswer(parseAnswer(showAnswer(p.answer)), p.answer), `${t.id} answer can be typed`);
    }
  }
});

test('match sets have distinct problems near the target', () => {
  for (const target of [100, 500, 900, 1400, 2500]) for (const n of [3, 4, 5]) for (let i = 0; i < 50; i++) {
    const set = pickSet(target, n);
    assert.equal(set.length, n);
    assert.equal(new Set(set.map((p) => p.id)).size, n);
    for (const t of TOPICS) assert.ok(set.filter((p) => p.topic === t).length <= 2);
  }
  for (const topic of TOPICS) assert.equal(pickProblem({ target: 1500, topic }).topic, topic);
});

test('answers are read exactly', () => {
  const same = (a, b) => assert.deepEqual(parseAnswer(a), b, a);
  same('7', [7, 1]); same(' 1,200 ', [1200, 1]); same('6/8', [3, 4]); same('0.75', [3, 4]); same('.5', [1, 2]);
  same('−3', [-3, 1]); same('-6/4', [-3, 2]); same('$40', [40, 1]); same('x = 5', [5, 1]); same('72.50', [145, 2]); same('0', [0, 1]);
  for (const bad of ['', 'abc', '1/0', '1/2/3', '--2', '1.2/3', '.', null, {}, '9'.repeat(50)]) assert.equal(parseAnswer(bad), null, String(bad));
});
