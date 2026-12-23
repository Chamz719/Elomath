import test from 'node:test';
import assert from 'node:assert/strict';
import { WebSocket } from 'ws';
import { createApp } from '../server/app.js';

const SET = [1, 2, 3].map((n) => ({ id: `p${n}`, topic: 'Algebra', rating: 500, text: `Type ${n}`, answer: [n, 1], solution: `It is ${n}.` }));

async function boot(t, arena = {}) {
  const app = createApp({ dbFile: ':memory:', arena: { countdownMs: 20, graceMs: 80, tickMs: 20, makeSet: () => SET, secondsFor: () => 30, ...arena } });
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  t.after(() => app.close());
  const host = `127.0.0.1:${app.server.address().port}`;
  const post = async (path, body, cookie = '') => {
    const res = await fetch(`http://${host}/api/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', cookie }, body: JSON.stringify(body) });
    return { status: res.status, data: await res.json(), cookie: res.headers.get('set-cookie')?.split(';')[0] };
  };
  const me = async (cookie) => (await fetch(`http://${host}/api/me`, { headers: { cookie } })).json();
  const register = (username) => post('register', { username, password: 'password1', confirm: 'password1' });
  const live = (cookie, origin = `http://${host}`, extra = {}) => new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://${host}/live`, { headers: { cookie, origin, ...extra } });
    const log = [], waiters = [];
    ws.on('message', (raw) => { log.push(JSON.parse(raw)); waiters.splice(0).forEach((w) => w()); });
    ws.on('open', () => resolve({
      ws, log, say: (m) => ws.send(JSON.stringify(m)),
      async next(type) {
        for (;;) {
          const i = log.findIndex((m) => m.type === type);
          if (i >= 0) return log.splice(i, 1)[0];
          await new Promise((r, no) => { const timer = setTimeout(() => no(new Error(`no ${type} message`)), 3000); waiters.push(() => { clearTimeout(timer); r(); }); });
        }
      },
    }));
    ws.on('error', reject);
  });
  async function pair() {
    const a = await register('ann'), b = await register('bob');
    const A = await live(a.cookie), B = await live(b.cookie);
    A.say({ type: 'queue' }); B.say({ type: 'queue' });
    const [state] = await Promise.all([A.next('match'), B.next('match')]);
    return { a, b, A, B, state };
  }
  return { app, host, post, me, register, live, pair };
}

test('accounts: create, sign in, sign out, and refuse bad input', async (t) => {
  const { post, me, register } = await boot(t);
  const made = await register('Ann_1');
  assert.equal(made.status, 200);
  assert.deepEqual(made.data, { username: 'Ann_1', rating: 500, rank: 1, players: 1, recent: [] });
  assert.equal((await me(made.cookie)).username, 'Ann_1');
  assert.equal((await register('ann_1')).status, 409);
  assert.equal((await post('register', { username: 'new', password: 'password1', confirm: 'other' })).data.field, 'confirm');
  assert.equal((await post('register', { username: 'new', password: 'short', confirm: 'short' })).data.field, 'password');
  assert.equal((await post('register', { username: '<b>', password: 'password1', confirm: 'password1' })).data.field, 'username');
  assert.equal((await post('signin', { username: 'ann_1', password: 'password1' })).status, 200);
  assert.equal((await post('signin', { username: 'nobody', password: 'password1' })).status, 401);
  await post('signout', {}, made.cookie);
  assert.equal(await me(made.cookie), null);
});

test('repeated wrong passwords are blocked', async (t) => {
  const { post, register } = await boot(t);
  await register('ann');
  const tries = await Promise.all(Array.from({ length: 12 }, () => post('signin', { username: 'ann', password: 'wrong' })));
  assert.equal(tries.filter((r) => r.status === 429).length, 2);
});

test('the live connection needs a session and the same origin', async (t) => {
  const { live, register } = await boot(t);
  const { cookie } = await register('ann');
  await assert.rejects(live(''));
  await assert.rejects(live(cookie, 'https://evil.example'));
  const proxied = { 'x-forwarded-host': 'elomath.example' };
  await assert.rejects(live(cookie, 'https://evil.example', proxied));
  const ok = await live(cookie, 'https://elomath.example', proxied);
  assert.equal((await ok.next('hello')).username, 'ann');
});

test('a full match: alerts, no leaked answers, ratings saved', async (t) => {
  const { a, b, A, B, state, me } = { ...(await boot(t).then(async (s) => ({ ...s, ...(await s.pair()) }))) };
  assert.equal(JSON.stringify(state).includes('answer'), false);
  assert.equal(JSON.stringify(state).includes('It is'), false);
  A.say({ type: 'answer', index: 0, value: 'hmm' });
  assert.equal((await A.next('answer')).result, 'unreadable');
  A.say({ type: 'answer', index: 0, value: '1' });
  assert.equal((await A.next('answer')).result, 'correct');
  assert.deepEqual(await B.next('opponentSolved'), { type: 'opponentSolved', index: 0, username: 'ann' });
  for (let i = 0; i < 4; i++) B.say({ type: 'answer', index: 0, value: '9' });
  B.say({ type: 'answer', index: 0, value: '1' }); // out of tries, ignored
  A.say({ type: 'answer', index: 1, value: '2' });
  A.say({ type: 'answer', index: 2, value: '6/2' });
  const [won, lost] = await Promise.all([A.next('over'), B.next('over')]);
  assert.equal(won.reason, 'solved');
  assert.deepEqual([won.score, lost.score, lost.solved], [1, 0, 0]);
  assert.ok(won.delta > 0 && lost.delta < 0);
  assert.equal(won.matchPart + won.problemPart, won.delta);
  const [pa, pb] = [await me(a.cookie), await me(b.cookie)];
  assert.deepEqual([pa.rating, pa.rank, pb.rating, pb.rank], [500 + won.delta, 1, 500 + lost.delta, 2]);
  assert.equal(pb.recent[0].opponent, 'ann');
});

test('equal counts go to whoever got there first', async (t) => {
  const { A, B } = await (await boot(t, { secondsFor: () => 0 })).pair();
  A.say({ type: 'answer', index: 0, value: '1' });
  await B.next('opponentSolved');
  await new Promise((r) => setTimeout(r, 10));
  B.say({ type: 'answer', index: 1, value: '2' });
  const over = await A.next('over');
  assert.deepEqual([over.reason, over.score, over.solved, over.opponentSolved], ['time', 1, 1, 1]);
});

test('no one solving anything is a draw', async (t) => {
  const { A } = await (await boot(t, { secondsFor: () => 0 })).pair();
  assert.equal((await A.next('over')).score, 0.5);
});

test('reconnecting resumes the match; staying away forfeits it', async (t) => {
  const s = await boot(t);
  const { a, A, B } = await s.pair();
  A.say({ type: 'answer', index: 0, value: '1' });
  await B.next('opponentSolved');
  A.ws.close();
  await new Promise((r) => setTimeout(r, 20));
  const again = await s.live(a.cookie);
  assert.equal((await again.next('match')).mine[0].solved, true);
  await new Promise((r) => setTimeout(r, 120));
  assert.ok(!B.log.some((m) => m.type === 'over'));
  again.ws.close();
  const over = await B.next('over');
  assert.deepEqual([over.reason, over.quit, over.score], ['forfeit', 'them', 1]);
  assert.ok(over.delta > 0);
});

test('players far apart are not matched right away', async (t) => {
  const s = await boot(t, { windowPerSecond: 0 });
  const a = await s.register('ann'), b = await s.register('bob');
  s.app.db.saveMatch([{ id: 1, opponentId: 2, score: 1, solved: 1, opponentSolved: 0, outcome: { rating: 900, rd: 60, delta: 1 } }]);
  const A = await s.live(a.cookie), B = await s.live(b.cookie);
  A.say({ type: 'queue' }); B.say({ type: 'queue' });
  await new Promise((r) => setTimeout(r, 100));
  assert.ok(!A.log.some((m) => m.type === 'found'));
});
