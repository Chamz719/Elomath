// Matchmaking and live matches. Everything that decides a result (answers,
// timer, attempts) happens here; browsers only send answers and draw state.
import { pickSet, parseAnswer, sameAnswer, showAnswer } from '../shared/problems.js';
import { settle } from './rating.js';

const DEFAULTS = {
  countdownMs: 4000,
  graceMs: 20000, // time to reconnect before a dropped player forfeits
  tickMs: 1000,
  attempts: 3, // wrong answers allowed per problem
  windowStart: 100, // rating gap accepted at first
  windowPerSecond: 15, // and how fast it widens while waiting
  makeSet: (rating) => pickSet(rating, 3 + Math.floor(Math.random() * 3)),
  secondsFor: (p) => 45 + p.rating / 15,
};

export function createArena(db, options = {}) {
  const cfg = { ...DEFAULTS, ...options };
  const sockets = new Map(); // user id -> socket
  const queue = new Map(); // user id -> { player, since }
  const matches = new Map(); // user id -> match

  const send = (id, msg) => {
    const ws = sockets.get(id);
    if (ws?.readyState === 1) ws.send(JSON.stringify(msg));
  };
  const broadcastOnline = () => { for (const id of sockets.keys()) send(id, { type: 'online', count: sockets.size }); };

  const solvedCount = (side) => side.problems.filter((p) => p.solvedAt).length;
  const done = (side) => side.problems.every((p) => p.solvedAt || p.wrong >= cfg.attempts);
  const publicSide = (side) => side.problems.map((p) => ({ solved: !!p.solvedAt, wrong: p.wrong }));

  function sendState(match, id) {
    const me = match.sides.get(id), opp = match.sides.get(me.opponentId);
    const opponent = { username: opp.player.username, rating: opp.player.rating };
    if (!match.startedAt) return send(id, { type: 'found', opponent, startsIn: match.startsAt - Date.now(), count: match.set.length });
    send(id, {
      type: 'match', opponent, attempts: cfg.attempts, endsIn: match.endsAt - Date.now(),
      problems: match.set.map(({ topic, rating, text }) => ({ topic, rating, text })),
      mine: publicSide(me), theirs: opp.problems.map((p) => !!p.solvedAt),
    });
  }

  function startMatch(a, b) {
    const set = cfg.makeSet((a.rating + b.rating) / 2);
    const side = (player, opponentId) => ({ player, opponentId, problems: set.map(() => ({ solvedAt: 0, wrong: 0 })), dropTimer: null });
    const match = { set, sides: new Map([[a.id, side(a, b.id)], [b.id, side(b, a.id)]]), startsAt: Date.now() + cfg.countdownMs, startedAt: 0, over: false };
    match.timer = setTimeout(() => {
      match.startedAt = Date.now();
      const ms = Math.round(set.reduce((sum, p) => sum + cfg.secondsFor(p), 0) / 15) * 15000 || 1000;
      match.endsAt = match.startedAt + ms;
      match.timer = setTimeout(() => finish(match, 'time'), ms);
      for (const id of match.sides.keys()) sendState(match, id);
    }, cfg.countdownMs);
    for (const id of match.sides.keys()) {
      queue.delete(id);
      matches.set(id, match);
      sendState(match, id);
    }
  }

  /** reason: 'solved' | 'done' | 'time' | 'forfeit'. */
  function finish(match, reason, quitterId = null) {
    if (match.over) return;
    match.over = true;
    clearTimeout(match.timer);
    const sides = [...match.sides.values()];
    // More problems solved wins; if level, whoever reached that count first.
    const key = (s) => [solvedCount(s), -Math.max(...s.problems.map((p) => p.solvedAt))];
    const [a, b] = sides.map(key);
    const lead = solvedCount(sides[0]) || solvedCount(sides[1]) ? Math.sign(a[0] - b[0] || a[1] - b[1]) : 0;
    const entries = sides.map((s, i) => {
      const score = quitterId ? (s.player.id === quitterId ? 0 : 1) : 0.5 + (i ? -lead : lead) / 2;
      // After a forfeit the remaining player is not marked down for problems they had no time to finish.
      const counted = match.set.map((p, j) => ({ rating: p.rating, solved: !!s.problems[j].solvedAt }))
        .filter((p) => p.solved || !quitterId || s.player.id === quitterId);
      const opp = match.sides.get(s.opponentId);
      return { id: s.player.id, opponentId: s.opponentId, score, solved: solvedCount(s), opponentSolved: solvedCount(opp), outcome: settle(s.player, opp.player, score, counted) };
    });
    for (const s of sides) {
      clearTimeout(s.dropTimer);
      matches.delete(s.player.id);
    }
    try {
      db.saveMatch(entries);
    } catch (err) {
      console.error('Could not save match', err);
      for (const e of entries) send(e.id, { type: 'error', message: 'The result could not be saved, so ratings did not change.' });
      return;
    }
    for (const e of entries) {
      const side = match.sides.get(e.id), opp = match.sides.get(e.opponentId);
      send(e.id, {
        type: 'over', reason, quit: quitterId === null ? null : quitterId === e.id ? 'you' : 'them', score: e.score,
        opponent: opp.player.username, solved: e.solved, opponentSolved: e.opponentSolved,
        before: side.player.rating, ...e.outcome, rd: undefined,
        problems: match.set.map((p, i) => ({
          text: p.text, answer: showAnswer(p.answer), solution: p.solution,
          mine: !!side.problems[i].solvedAt, theirs: !!opp.problems[i].solvedAt,
        })),
      });
    }
  }

  function answer(id, index, value) {
    const match = matches.get(id);
    if (!match?.startedAt || match.over) return;
    const side = match.sides.get(id), mine = side.problems[index];
    if (!Number.isInteger(index) || !mine || mine.solvedAt || mine.wrong >= cfg.attempts) return;
    const parsed = parseAnswer(value);
    if (!parsed) return send(id, { type: 'answer', index, result: 'unreadable' });
    const correct = sameAnswer(parsed, match.set[index].answer);
    if (correct) mine.solvedAt = Date.now();
    else mine.wrong++;
    send(id, { type: 'answer', index, result: correct ? 'correct' : 'wrong', wrong: mine.wrong });
    if (correct) send(side.opponentId, { type: 'opponentSolved', index, username: side.player.username });
    if (solvedCount(side) === match.set.length) finish(match, 'solved');
    else if ([...match.sides.values()].every(done)) finish(match, 'done');
  }

  function pairUp() {
    const now = Date.now();
    const waiting = [...queue.values()].sort((a, b) => a.since - b.since);
    const gap = (e) => cfg.windowStart + ((now - e.since) / 1000) * cfg.windowPerSecond;
    const taken = new Set();
    for (const a of waiting) {
      if (taken.has(a)) continue;
      let best = null, bestDiff = Infinity;
      for (const b of waiting) {
        const diff = Math.abs(a.player.rating - b.player.rating);
        if (b !== a && !taken.has(b) && diff <= Math.min(gap(a), gap(b)) && diff < bestDiff) [best, bestDiff] = [b, diff];
      }
      if (best) {
        taken.add(a).add(best);
        startMatch(a.player, best.player);
      }
    }
  }
  const ticker = setInterval(pairUp, cfg.tickMs);

  return {
    connect(id, ws) {
      const old = sockets.get(id);
      sockets.set(id, ws);
      old?.close(4001, 'Opened somewhere else');
      queue.delete(id);
      ws.on('message', (raw) => {
        if (sockets.get(id) !== ws) return;
        let msg;
        try { msg = JSON.parse(raw); } catch { return; }
        if (msg?.type === 'queue' && !matches.has(id) && !queue.has(id)) {
          queue.set(id, { player: db.player(id), since: Date.now() });
          send(id, { type: 'queued' });
          pairUp();
        } else if (msg?.type === 'cancel') {
          queue.delete(id);
        } else if (msg?.type === 'answer') {
          answer(id, msg.index, msg.value);
        } else if (msg?.type === 'forfeit' && matches.has(id)) {
          finish(matches.get(id), 'forfeit', id);
        }
      });
      ws.on('close', () => {
        if (sockets.get(id) !== ws) return; // replaced by a newer connection
        sockets.delete(id);
        queue.delete(id);
        broadcastOnline();
        const match = matches.get(id);
        if (match) match.sides.get(id).dropTimer = setTimeout(() => finish(match, 'forfeit', id), cfg.graceMs);
      });
      const match = matches.get(id);
      if (match) clearTimeout(match.sides.get(id).dropTimer);
      send(id, { type: 'hello', username: db.player(id).username, inMatch: !!match });
      if (match) sendState(match, id);
      broadcastOnline();
    },
    disconnect: (id) => sockets.get(id)?.close(4002, 'Signed out'),
    close() {
      clearInterval(ticker);
      for (const m of matches.values()) { m.over = true; clearTimeout(m.timer); for (const s of m.sides.values()) clearTimeout(s.dropTimer); }
      for (const ws of sockets.values()) ws.terminate();
    },
  };
}
