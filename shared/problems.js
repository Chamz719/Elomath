// Problem templates and answer checking. Used by the server for matches and
// loaded directly by the browser for solo practice.
//
// Every template has a rating on the same scale as players, and make() returns
// { text, answer: [numerator, denominator], solution }.

const r = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const pick = (list) => list[r(0, list.length - 1)];
const gcd = (a, b) => (b ? gcd(b, a % b) : Math.abs(a));
const lcm = (a, b) => (a / gcd(a, b)) * b;
const fact = (n) => (n < 2 ? 1 : n * fact(n - 1));
const choose = (n, k) => Math.round(fact(n) / (fact(k) * fact(n - k)));
const SUP = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
const sup = (n) => String(n).replace(/./g, (c) => SUP[c]);
const signed = (n) => (n < 0 ? `− ${-n}` : `+ ${n}`);
const neg = (n) => String(n).replace('-', '−');
const ordinal = (n) => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : { 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th');

function frac(n, d = 1) {
  if (d < 0) [n, d] = [-n, -d];
  const g = gcd(n, d) || 1;
  return [n / g, d / g];
}
export const showAnswer = ([n, d]) => (d === 1 ? neg(n) : `${neg(n)}/${d}`);
const show = (n, d) => showAnswer(frac(n, d));

// Keep generating until the numbers satisfy a condition.
function until(make, ok) {
  for (;;) {
    const v = make();
    if (ok(v)) return v;
  }
}

const TRIPLES = [[3, 4, 5], [5, 12, 13], [8, 15, 17], [7, 24, 25]];
const PA = 'Pre-algebra', AL = 'Algebra', GE = 'Geometry', NT = 'Number theory', CP = 'Counting & probability';
export const TOPICS = [PA, AL, GE, NT, CP];

const T = (id, topic, rating, make) => ({ id, topic, rating, make });

export const TEMPLATES = [
  T('order-ops', PA, 300, () => {
    const a = r(5, 30), b = r(3, 12), c = r(3, 12), d = r(2, 20);
    return { text: `Evaluate ${a} + ${b} × ${c} − ${d}.`, answer: frac(a + b * c - d),
      solution: `Multiply first: ${b} × ${c} = ${b * c}. Then ${a} + ${b * c} − ${d} = ${a + b * c - d}.` };
  }),
  T('percent-of', PA, 400, () => {
    const p = pick([5, 15, 20, 25, 35, 40, 45, 60, 75, 80]), n = 20 * r(2, 20);
    return { text: `What is ${p}% of ${n}?`, answer: frac(p * n, 100),
      solution: `${p}% means ${p}/100, and ${p}/100 × ${n} = ${show(p * n, 100)}.` };
  }),
  T('add-fractions', PA, 500, () => {
    const [b, d] = until(() => [r(2, 9), r(2, 9)], ([p, q]) => p !== q);
    const a = until(() => r(1, b - 1), (v) => gcd(v, b) === 1), c = until(() => r(1, d - 1), (v) => gcd(v, d) === 1);
    const m = lcm(b, d), n1 = a * m / b, n2 = c * m / d;
    return { text: `What is ${a}/${b} + ${c}/${d}?`, answer: frac(n1 + n2, m),
      solution: `Over a common denominator of ${m}: ${n1}/${m} + ${n2}/${m} = ${n1 + n2}/${m}, which is ${show(n1 + n2, m)}.` };
  }),
  T('ratio', PA, 550, () => {
    const [a, b] = until(() => [r(2, 9), r(2, 9)], ([p, q]) => gcd(p, q) === 1), k = r(3, 12);
    return { text: `The ratio of red marbles to blue marbles in a bag is ${a} : ${b}. There are ${(a + b) * k} marbles in all, and every marble is red or blue. How many are red?`,
      answer: frac(a * k), solution: `There are ${a + b} equal parts, so each part is ${(a + b) * k} ÷ ${a + b} = ${k}. Red is ${a} × ${k} = ${a * k}.` };
  }),
  T('average-next', PA, 600, () => {
    const n = r(3, 5), m = r(70, 80), k = r(1, 3), ans = (n + 1) * (m + k) - n * m;
    return { text: `Maya's average on ${n} tests is ${m}. What must she score on the next test to raise her average to ${m + k}?`,
      answer: frac(ans), solution: `She needs ${n + 1} × ${m + k} = ${(n + 1) * (m + k)} points in total and has ${n} × ${m} = ${n * m}. The difference is ${ans}.` };
  }),
  T('double-discount', PA, 650, () => {
    const P = 100 * r(1, 5), a = pick([10, 20, 30, 40, 50]), b = pick([10, 20, 30]);
    const s = P * (100 - a) / 100, f = s * (100 - b) / 100;
    return { text: `A $${P} jacket is marked down ${a}%. A coupon then takes ${b}% off the sale price. What is the final price, in dollars?`,
      answer: frac(P * (100 - a) * (100 - b), 10000), solution: `After the markdown it costs $${s}. ${100 - b}% of $${s} is $${f}.` };
  }),
  T('work-rate', PA, 950, () => {
    const [a, b] = until(() => [r(2, 12), r(2, 12)], ([p, q]) => p < q);
    return { text: `One pipe fills a tank in ${a} hours. Another fills it in ${b} hours. With both pipes open, how many hours does it take to fill the tank?`,
      answer: frac(a * b, a + b), solution: `Together they fill 1/${a} + 1/${b} = ${show(a + b, a * b)} of the tank each hour, so it takes ${show(a * b, a + b)} hours.` };
  }),

  T('linear', AL, 400, () => {
    const a = r(2, 9), s = r(2, 15), b = r(1, 20);
    return { text: `Solve for x: ${a}x + ${b} = ${a * s + b}`, answer: frac(s),
      solution: `Subtract ${b}: ${a}x = ${a * s}. Divide by ${a}: x = ${s}.` };
  }),
  T('linear-both', AL, 600, () => {
    const [a, c] = until(() => [r(3, 12), r(2, 9)], ([p, q]) => p > q + 1);
    const s = r(2, 12), b = r(1, 20), d = (a - c) * s + b;
    return { text: `Solve for x: ${a}x + ${b} = ${c}x + ${d}`, answer: frac(s),
      solution: `Collect x on one side: ${a - c}x = ${d - b}, so x = ${s}.` };
  }),
  T('sum-difference', AL, 750, () => {
    const b = r(5, 40), a = b + r(3, 30);
    return { text: `Two numbers have a sum of ${a + b} and a difference of ${a - b}. What is the larger number?`, answer: frac(a),
      solution: `Adding the sum and difference gives twice the larger number: ${a + b} + ${a - b} = ${2 * a}. Half of that is ${a}.` };
  }),
  T('arith-term', AL, 800, () => {
    const a = r(2, 15), d = r(3, 9), n = r(15, 50);
    return { text: `An arithmetic sequence begins ${a}, ${a + d}, ${a + 2 * d}, … What is its ${ordinal(n)} term?`,
      answer: frac(a + (n - 1) * d), solution: `Start at ${a} and add ${d} a total of ${n - 1} times: ${a} + ${n - 1} × ${d} = ${a + (n - 1) * d}.` };
  }),
  T('composition', AL, 850, () => {
    const a = r(2, 6), b = r(1, 9), c = r(1, 9), k = r(2, 6), g = k * k + c;
    return { text: `If f(x) = ${a}x + ${b} and g(x) = x² + ${c}, what is f(g(${k}))?`, answer: frac(a * g + b),
      solution: `g(${k}) = ${k * k} + ${c} = ${g}. Then f(${g}) = ${a} × ${g} + ${b} = ${a * g + b}.` };
  }),
  T('system', AL, 900, () => {
    const [a, b, c, d] = until(() => [r(2, 6), r(2, 6), r(2, 6), r(2, 6)], ([p, q, s, t]) => p * t !== q * s);
    const X = r(1, 9), Y = r(1, 9);
    return { text: `If ${a}x + ${b}y = ${a * X + b * Y} and ${c}x + ${d}y = ${c * X + d * Y}, what is x + y?`, answer: frac(X + Y),
      solution: `Eliminating one variable gives x = ${X} and y = ${Y}, so x + y = ${X + Y}.` };
  }),
  T('quadratic', AL, 1000, () => {
    const p = r(2, 9), q = p + r(1, 7);
    return { text: `What is the larger solution of x² − ${p + q}x + ${p * q} = 0?`, answer: frac(q),
      solution: `It factors as (x − ${p})(x − ${q}) = 0, so the solutions are ${p} and ${q}.` };
  }),
  T('exponent-eq', AL, 1050, () => {
    const c = r(3, 9), a = r(1, 8), [base, k] = pick([[4, 2], [8, 3], [16, 4]]);
    return { text: `If 2ˣ = ${base}${sup(c)} × 2${sup(a)}, what is x?`, answer: frac(k * c + a),
      solution: `${base} = 2${sup(k)}, so ${base}${sup(c)} = 2${sup(k * c)}. Adding exponents, x = ${k * c} + ${a} = ${k * c + a}.` };
  }),
  T('arith-sum', AL, 1100, () => {
    const a = r(1, 12), d = r(2, 7), n = 2 * r(5, 15), l = a + (n - 1) * d;
    return { text: `What is the sum of the first ${n} terms of the arithmetic sequence ${a}, ${a + d}, ${a + 2 * d}, …?`, answer: frac(n * (a + l), 2),
      solution: `The last term is ${l}. The sum is ${n}/2 × (${a} + ${l}) = ${n * (a + l) / 2}.` };
  }),
  T('log', AL, 1150, () => {
    const [b, name] = pick([[2, '₂'], [3, '₃'], [5, '₅']]), e = b === 2 ? r(3, 8) : b === 3 ? r(2, 5) : r(2, 3), a = r(1, 20);
    return { text: `Solve for x: log${name}(x − ${a}) = ${e}`, answer: frac(b ** e + a),
      solution: `Rewrite it as x − ${a} = ${b}${sup(e)} = ${b ** e}, so x = ${b ** e + a}.` };
  }),
  T('vertex', AL, 1200, () => {
    const h = r(2, 10), c = r(1, 60);
    return { text: `What is the minimum value of x² − ${2 * h}x + ${c} over all real numbers x?`, answer: frac(c - h * h),
      solution: `Complete the square: (x − ${h})² ${signed(c - h * h)}. The minimum is ${neg(c - h * h)}, reached at x = ${h}.` };
  }),
  T('root-squares', AL, 1300, () => {
    const p = r(2, 9), q = p + r(1, 7), s = p + q;
    return { text: `The equation x² − ${s}x + ${p * q} = 0 has solutions r and s. What is r² + s²?`, answer: frac(p * p + q * q),
      solution: `r + s = ${s} and rs = ${p * q}, so r² + s² = (r + s)² − 2rs = ${s * s} − ${2 * p * q} = ${p * p + q * q}.` };
  }),
  T('reciprocal-sq', AL, 1400, () => {
    const k = r(3, 15);
    return { text: `If x + 1/x = ${k}, what is x² + 1/x²?`, answer: frac(k * k - 2),
      solution: `Square both sides: x² + 2 + 1/x² = ${k * k}, so x² + 1/x² = ${k * k - 2}.` };
  }),
  T('geometric', AL, 1500, () => {
    const q = r(2, 5), a = q * q * r(1, 8);
    return { text: `What is the sum of the infinite geometric series ${a} + ${a / q} + ${a / q / q} + …?`, answer: frac(a * q, q - 1),
      solution: `The common ratio is 1/${q}. The sum is ${a} ÷ (1 − 1/${q}) = ${show(a * q, q - 1)}.` };
  }),
  T('reciprocal-cube', AL, 1650, () => {
    const k = r(3, 9);
    return { text: `If x + 1/x = ${k}, what is x³ + 1/x³?`, answer: frac(k ** 3 - 3 * k),
      solution: `Cube both sides: x³ + 1/x³ + 3(x + 1/x) = ${k ** 3}. So the value is ${k ** 3} − 3 × ${k} = ${k ** 3 - 3 * k}.` };
  }),

  T('triangle-angle', GE, 350, () => {
    const a = r(25, 80), b = r(25, 80);
    return { text: `Two angles of a triangle measure ${a}° and ${b}°. What is the measure of the third angle, in degrees?`, answer: frac(180 - a - b),
      solution: `The angles add to 180°, so the third is 180 − ${a} − ${b} = ${180 - a - b}.` };
  }),
  T('rect-area', GE, 500, () => {
    const w = r(3, 15), l = w + r(1, 12);
    return { text: `A rectangle has a perimeter of ${2 * (l + w)} and a width of ${w}. What is its area?`, answer: frac(l * w),
      solution: `Length plus width is ${l + w}, so the length is ${l}. The area is ${l} × ${w} = ${l * w}.` };
  }),
  T('pythagoras', GE, 700, () => {
    const [a, b, c] = pick(TRIPLES), k = r(1, 4);
    return { text: `A right triangle has legs of length ${a * k} and ${b * k}. How long is its hypotenuse?`, answer: frac(c * k),
      solution: `${a * k}² + ${b * k}² = ${(c * k) ** 2}, and the square root of ${(c * k) ** 2} is ${c * k}.` };
  }),
  T('circle', GE, 850, () => {
    const R = r(3, 15);
    return { text: `A circle has area ${R * R}π. Its circumference is kπ. What is k?`, answer: frac(2 * R),
      solution: `πr² = ${R * R}π gives r = ${R}. The circumference is 2πr = ${2 * R}π.` };
  }),
  T('polygon-angle', GE, 900, () => {
    const n = pick([5, 6, 8, 9, 10, 12, 15, 18, 20]);
    return { text: `What is the measure of each interior angle of a regular polygon with ${n} sides, in degrees?`, answer: frac(180 * (n - 2), n),
      solution: `Each exterior angle is 360 ÷ ${n} = ${360 / n}°, so each interior angle is 180 − ${360 / n} = ${180 - 360 / n}°.` };
  }),
  T('distance', GE, 950, () => {
    const [a, b, c] = pick(TRIPLES), k = r(1, 2), x1 = r(-6, 6), y1 = r(-6, 6);
    return { text: `What is the distance between (${neg(x1)}, ${neg(y1)}) and (${neg(x1 + a * k)}, ${neg(y1 + b * k)}) in the coordinate plane?`, answer: frac(c * k),
      solution: `The points differ by ${a * k} across and ${b * k} up, and √(${a * k}² + ${b * k}²) = ${c * k}.` };
  }),
  T('similar-area', GE, 1100, () => {
    const [a, b] = until(() => [r(2, 6), r(3, 9)], ([p, q]) => p < q && gcd(p, q) === 1), k = r(1, 6);
    return { text: `Two similar triangles have corresponding sides in the ratio ${a} : ${b}. The smaller triangle has area ${a * a * k}. What is the area of the larger one?`,
      answer: frac(b * b * k), solution: `Areas scale by the square of the ratio: ${a * a * k} × ${b * b}/${a * a} = ${b * b * k}.` };
  }),
  T('box-diagonal', GE, 1200, () => {
    const [a, b, c, d] = pick([[1, 2, 2, 3], [2, 3, 6, 7], [1, 4, 8, 9], [2, 6, 9, 11], [4, 4, 7, 9]]), k = r(1, 3);
    return { text: `A rectangular box measures ${a * k} by ${b * k} by ${c * k}. How long is the diagonal from one corner to the opposite corner?`, answer: frac(d * k),
      solution: `√(${a * k}² + ${b * k}² + ${c * k}²) = √${(d * k) ** 2} = ${d * k}.` };
  }),
  T('tangent', GE, 1300, () => {
    const [a, b, c] = pick(TRIPLES), k = r(1, 3);
    return { text: `Point P is ${c * k} units from the center of a circle with radius ${a * k}. How long is a tangent segment from P to the circle?`, answer: frac(b * k),
      solution: `The radius meets the tangent at a right angle, so the length is √(${c * k}² − ${a * k}²) = ${b * k}.` };
  }),
  T('heron', GE, 1500, () => {
    const [a, b, c, A] = pick([[13, 14, 15, 84], [5, 5, 6, 12], [10, 13, 13, 60], [9, 10, 17, 36], [7, 15, 20, 42]]), k = r(1, 2);
    const s = (a + b + c) * k / 2;
    return { text: `A triangle has sides of length ${a * k}, ${b * k} and ${c * k}. What is its area?`, answer: frac(A * k * k),
      solution: `Heron's formula with s = ${s}: √(${s} × ${s - a * k} × ${s - b * k} × ${s - c * k}) = ${A * k * k}.` };
  }),
  T('inradius', GE, 1600, () => {
    const [a, b, c] = pick(TRIPLES), k = r(1, 4);
    return { text: `A circle is inscribed in a right triangle with legs ${a * k} and ${b * k}. What is the radius of the circle?`, answer: frac((a + b - c) * k, 2),
      solution: `The hypotenuse is ${c * k}. For a right triangle the inradius is (${a * k} + ${b * k} − ${c * k}) ÷ 2 = ${show((a + b - c) * k, 2)}.` };
  }),

  T('gcd', NT, 600, () => {
    const g = r(4, 15), [a, b] = until(() => [r(2, 9), r(2, 9)], ([p, q]) => p !== q && gcd(p, q) === 1);
    return { text: `What is the greatest common divisor of ${g * a} and ${g * b}?`, answer: frac(g),
      solution: `${g * a} = ${g} × ${a} and ${g * b} = ${g} × ${b}. Since ${a} and ${b} share no factors, the answer is ${g}.` };
  }),
  T('lcm', NT, 700, () => {
    const [a, b] = until(() => [r(6, 24), r(6, 24)], ([p, q]) => p < q && gcd(p, q) > 1 && q % p !== 0);
    return { text: `What is the least common multiple of ${a} and ${b}?`, answer: frac(lcm(a, b)),
      solution: `The greatest common divisor is ${gcd(a, b)}, so the least common multiple is ${a} × ${b} ÷ ${gcd(a, b)} = ${lcm(a, b)}.` };
  }),
  T('largest-prime', NT, 800, () => {
    const p = pick([7, 11, 13, 17, 19, 23]), k = pick([4, 6, 8, 9, 10, 12, 15, 18, 20]);
    return { text: `What is the largest prime factor of ${p * k}?`, answer: frac(p),
      solution: `${p * k} = ${k} × ${p}. ${p} is prime and every prime factor of ${k} is smaller, so the answer is ${p}.` };
  }),
  T('units-digit', NT, 1000, () => {
    const a = pick([2, 3, 7, 8]), n = r(20, 99), e = n % 4 || 4, u = a ** e % 10;
    return { text: `What is the units digit of ${a}${sup(n)}?`, answer: frac(u),
      solution: `Units digits of powers of ${a} repeat every 4. Since ${n} leaves remainder ${n % 4} when divided by 4, the digit matches ${a}${sup(e)}, which ends in ${u}.` };
  }),
  T('divisors', NT, 1200, () => {
    const [p, q] = pick([[2, 3], [2, 5], [3, 5], [2, 7]]), a = r(2, 4), b = r(1, 2), n = p ** a * q ** b;
    return { text: `How many positive divisors does ${n} have?`, answer: frac((a + 1) * (b + 1)),
      solution: `${n} = ${p}${sup(a)} × ${q}${b > 1 ? sup(b) : ''}. Add one to each exponent and multiply: ${a + 1} × ${b + 1} = ${(a + 1) * (b + 1)}.` };
  }),
  T('power-mod', NT, 1350, () => {
    const m = pick([7, 11, 13]), a = r(2, 5), n = r(20, 80);
    let v = 1;
    for (let i = 0; i < n; i++) v = v * a % m;
    return { text: `What is the remainder when ${a}${sup(n)} is divided by ${m}?`, answer: frac(v),
      solution: `By Fermat's little theorem ${a}${sup(m - 1)} leaves remainder 1. ${n} leaves remainder ${n % (m - 1)} when divided by ${m - 1}, so this matches ${a}${sup(n % (m - 1))}, which leaves ${v}.` };
  }),
  T('crt', NT, 1450, () => {
    const [p, q] = pick([[4, 7], [5, 7], [5, 9], [7, 9], [6, 11], [7, 11]]);
    const n = until(() => r(q + 1, p * q - 1), (v) => v % p && v % q && v % p !== v % q);
    return { text: `What is the smallest positive integer that leaves a remainder of ${n % p} when divided by ${p} and a remainder of ${n % q} when divided by ${q}?`, answer: frac(n),
      solution: `List numbers that leave ${n % q} when divided by ${q}: ${n % q}, ${n % q + q}, … The first that also leaves ${n % p} when divided by ${p} is ${n}.` };
  }),
  T('trailing-zeros', NT, 1550, () => {
    const n = r(26, 120), a = Math.floor(n / 5), b = Math.floor(n / 25);
    return { text: `How many zeros are at the end of ${n}! (${n} factorial)?`, answer: frac(a + b),
      solution: `Each zero needs a factor of 5. There are ${a} multiples of 5 and ${b} multiples of 25 up to ${n}, giving ${a} + ${b} = ${a + b}.` };
  }),

  T('outfits', CP, 400, () => {
    const a = r(3, 8), b = r(2, 6), c = r(2, 5);
    return { text: `Leo has ${a} shirts, ${b} pairs of pants and ${c} hats. How many outfits of one shirt, one pair of pants and one hat can he make?`, answer: frac(a * b * c),
      solution: `Multiply the choices: ${a} × ${b} × ${c} = ${a * b * c}.` };
  }),
  T('handshakes', CP, 750, () => {
    const n = r(6, 20);
    return { text: `${n} people are at a party, and each pair shakes hands once. How many handshakes are there?`, answer: frac(n * (n - 1), 2),
      solution: `Each of ${n} people shakes ${n - 1} hands, which counts every handshake twice: ${n} × ${n - 1} ÷ 2 = ${n * (n - 1) / 2}.` };
  }),
  T('dice-sum', CP, 900, () => {
    const s = r(3, 11), w = 6 - Math.abs(7 - s);
    return { text: `Two fair six-sided dice are rolled. What is the probability that the sum is ${s}?`, answer: frac(w, 36),
      solution: `${w} of the 36 equally likely rolls add to ${s}, so the probability is ${show(w, 36)}.` };
  }),
  T('letters', CP, 1000, () => {
    const word = pick(['MATH', 'PRIME', 'LEVEL', 'RADII', 'GEESE', 'ALGEBRA', 'DIGIT', 'ANGLE', 'BANANA']);
    const counts = Object.values([...word].reduce((o, c) => ({ ...o, [c]: (o[c] || 0) + 1 }), {})).filter((n) => n > 1);
    const ans = counts.reduce((v, n) => v / fact(n), fact(word.length));
    return { text: `How many different ways can the letters of ${word} be arranged?`, answer: frac(ans),
      solution: counts.length
        ? `${word.length}! = ${fact(word.length)}. Divide out swaps of repeated letters (${counts.map((n) => `${n}!`).join(' × ')}) to get ${ans}.`
        : `All ${word.length} letters are different, so there are ${word.length}! = ${ans} arrangements.` };
  }),
  T('committee', CP, 1050, () => {
    const n = r(6, 10), k = r(2, 4);
    return { text: `How many ways are there to choose a committee of ${k} people from a group of ${n}?`, answer: frac(choose(n, k)),
      solution: `Order does not matter, so the count is ${n}! ÷ (${k}! × ${n - k}!) = ${choose(n, k)}.` };
  }),
  T('coin-heads', CP, 1100, () => {
    const n = r(4, 6), k = r(1, n - 1);
    return { text: `A fair coin is flipped ${n} times. What is the probability of getting exactly ${k} heads?`, answer: frac(choose(n, k), 2 ** n),
      solution: `${choose(n, k)} of the ${2 ** n} equally likely sequences have exactly ${k} heads, giving ${show(choose(n, k), 2 ** n)}.` };
  }),
  T('same-color', CP, 1250, () => {
    const a = r(3, 7), b = r(2, 6), n = a + b, w = a * (a - 1) + b * (b - 1);
    return { text: `A bag holds ${a} red and ${b} blue marbles. Two are drawn at random without replacement. What is the probability that they are the same color?`, answer: frac(w, n * (n - 1)),
      solution: `Red then red: ${a * (a - 1)}/${n * (n - 1)}. Blue then blue: ${b * (b - 1)}/${n * (n - 1)}. Together: ${show(w, n * (n - 1))}.` };
  }),
  T('grid-paths', CP, 1350, () => {
    const a = r(3, 5), b = r(2, 5);
    return { text: `An ant starts at (0, 0) and walks to (${a}, ${b}) along grid lines, moving only 1 unit right or 1 unit up at a time. How many paths can it take?`, answer: frac(choose(a + b, a)),
      solution: `Every path has ${a + b} moves, and ${b} of them are up. That gives "${a + b} choose ${b}" = ${choose(a + b, b)} paths.` };
  }),
  T('candies', CP, 1600, () => {
    const k = r(3, 4), n = k + r(3, 7);
    return { text: `How many ways can ${n} identical candies be shared among ${k} children so that each child gets at least one?`, answer: frac(choose(n - 1, k - 1)),
      solution: `Line up the candies and place ${k - 1} dividers in the ${n - 1} gaps between them: "${n - 1} choose ${k - 1}" = ${choose(n - 1, k - 1)}.` };
  }),
];

const build = (t) => ({ id: t.id, topic: t.topic, rating: t.rating, ...t.make() });

/** One problem near a target rating, optionally from one topic, avoiding recent templates. */
export function pickProblem({ target, topic, avoid = [], spread = 200 }) {
  let pool = TEMPLATES.filter((t) => !topic || t.topic === topic);
  const fresh = pool.filter((t) => !avoid.includes(t.id));
  if (fresh.length) pool = fresh;
  let near = pool.filter((t) => Math.abs(t.rating - target) <= spread);
  if (near.length < 3) {
    near = [...pool].sort((a, b) => Math.abs(a.rating - target) - Math.abs(b.rating - target)).slice(0, 3);
  }
  return build(pick(near));
}

/** A match set: different templates, easiest first, at most two per topic. */
export function pickSet(target, count) {
  const set = [];
  for (let i = 0; i < count; i++) {
    const step = count > 1 ? (i / (count - 1) - 0.5) * 300 : 0;
    const full = TOPICS.filter((topic) => set.filter((p) => p.topic === topic).length >= 2);
    const avoid = TEMPLATES.filter((t) => full.includes(t.topic) || set.some((p) => p.id === t.id)).map((t) => t.id);
    set.push(pickProblem({ target: target + step, avoid }));
  }
  return set.sort((a, b) => a.rating - b.rating);
}

/** Reads "7", "-3/4", "1,200", "0.75", "$40", "x = 5". Returns [n, d], or null if unreadable. */
export function parseAnswer(input) {
  const s = String(input).slice(0, 60).replace(/[−–]/g, '-').replace(/^\s*[a-z]\s*=/i, '').replace(/[\s,$°%]/g, '');
  const m = /^(-?)(\d{1,9}(?:\.\d{0,6})?|\.\d{1,6})(?:\/(\d{1,9}))?$/.exec(s);
  if (!m) return null;
  const decimals = (m[2].split('.')[1] || '').length;
  if (m[3] !== undefined && (decimals || Number(m[3]) === 0)) return null;
  const n = Number(m[2].replace('.', '')) * (m[1] ? -1 : 1);
  return frac(n, m[3] ? Number(m[3]) : 10 ** decimals);
}

export const sameAnswer = (a, b) => a[0] === b[0] && a[1] === b[1];
