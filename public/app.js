import { TOPICS, pickProblem, parseAnswer, sameAnswer, showAnswer } from '/problems.js';

const $top = document.getElementById('top'), $main = document.getElementById('main'), $toasts = document.getElementById('toasts');
let me = null; // profile, or null when signed out
let guest = sessionStorage.getItem('guest') === '1';
let ws = null, online = 0, retry = 0, retryTimer = 0;
let game = null; // { phase: 'connecting' | 'queue' | 'found' | 'live' | 'over', ... }
let ui = {}; // elements of the current screen that update in place
let solo = { topic: '', level: '', solved: 0, tried: 0, recent: [], problem: null };

/** Builds an element. Text children are always inserted as text, never markup. */
function h(tag, props, ...children) {
  const [name, ...classes] = tag.split('.');
  const el = document.createElement(name || 'div');
  el.className = classes.join(' ');
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat().filter((c) => c != null && c !== false));
  return el;
}
const screen = (...nodes) => $main.replaceChildren(...nodes);
const go = (hash) => { if (location.hash === hash) render(); else location.hash = hash; };
const change = (n) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

function toast(text) {
  const el = h('.toast', null, text);
  while ($toasts.children.length > 1) $toasts.firstChild.remove();
  $toasts.append(el);
  setTimeout(() => el.remove(), 4500);
}

async function api(path, body) {
  try {
    const res = await fetch(`/api/${path}`, body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const data = await res.json();
    return res.ok ? { data } : { error: data.error, field: data.field };
  } catch {
    return { error: 'Could not reach soLVLadder. Check your connection and try again.' };
  }
}

/* ---------- Live connection ---------- */

const say = (msg) => { if (ws?.readyState === 1) ws.send(JSON.stringify(msg)); };

function connect() {
  clearTimeout(retryTimer);
  if (!me || (ws && ws.readyState < 2)) return;
  const socket = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/live`);
  ws = socket;
  socket.onmessage = (e) => { if (ws === socket) receive(JSON.parse(e.data)); };
  socket.onclose = (e) => {
    if (ws !== socket) return;
    ws = null;
    if (!me) return;
    if (e.code === 4002) return accountChanged();
    if (e.code === 4001) {
      if (game && game.phase !== 'over') { game = { phase: 'elsewhere' }; if (location.hash === '#/match') renderMatch(); }
      return;
    }
    if (game && ['queue', 'live', 'found'].includes(game.phase) && !retry) toast('Connection lost. Reconnecting…');
    retryTimer = setTimeout(connect, Math.min(8000, 500 * 2 ** retry++));
  };
}

function receive(msg) {
  if (msg.type === 'hello') {
    if (msg.username !== me.username) return accountChanged();
    const wasPlaying = game && ['found', 'live'].includes(game.phase);
    retry = 0;
    if (wasPlaying && !msg.inMatch) {
      game = null;
      toast('That match ended while you were disconnected.');
      return go('#/home');
    }
    if (game && ['connecting', 'queue'].includes(game.phase) && !msg.inMatch) say({ type: 'queue' });
  } else if (msg.type === 'online') {
    online = msg.count;
    if (ui.online) ui.online.textContent = onlineText();
  } else if (msg.type === 'queued') {
    game = { phase: 'queue', since: Date.now() };
    renderMatch();
  } else if (msg.type === 'found') {
    game = { ...msg, phase: 'found', startsAt: Date.now() + msg.startsIn };
    go('#/match');
  } else if (msg.type === 'match') {
    const keep = game?.phase === 'live' ? game : { index: 0, drafts: [], notes: [] };
    game = { ...keep, ...msg, phase: 'live', endsAt: Date.now() + msg.endsIn };
    go('#/match');
  } else if (msg.type === 'answer') {
    answered(msg);
  } else if (msg.type === 'opponentSolved') {
    toast(`${msg.username} solved problem ${msg.index + 1}!`);
    if (game?.phase === 'live') { game.theirs[msg.index] = true; updateMatch(); }
  } else if (msg.type === 'over') {
    document.querySelector('dialog')?.remove();
    $toasts.replaceChildren();
    game = { ...msg, phase: 'over' };
    go('#/match');
    refreshMe();
  } else if (msg.type === 'error') {
    game = null;
    toast(msg.message);
    go('#/home');
  }
}
// Tabs in one browser share a login, so another tab can sign out or switch accounts.
async function accountChanged() {
  const { data, error } = await api('me');
  if (error) return toast(error);
  const old = ws;
  ws = null;
  old?.close();
  me = data;
  game = null;
  toast(me ? `This browser is now signed in as ${me.username}.` : 'You were signed out in another tab.');
  connect();
  go(me ? '#/home' : '#/');
}
async function refreshMe() {
  const { data } = await api('me');
  if (data && me) { me = data; if (location.hash === '#/home') renderHome(); }
}
const onlineText = () => `${plural(online, 'player')} online`;

/* ---------- Screens ---------- */

function renderTop() {
  const busy = game && ['found', 'live'].includes(game.phase);
  ui.online = me ? h('span.online', null, online ? onlineText() : '') : null;
  $top.replaceChildren(h('.wrap', null,
    busy ? h('span.logo', null, 'soLVLadder') : h('a.logo', { href: me || guest ? '#/home' : '#/' }, 'soLVLadder'),
    ui.online,
    !busy && me && h('button.plain', { onclick: signOut }, 'Sign out'),
    !busy && !me && guest && h('a', { href: '#/' }, 'Sign in or create an account')));
}

async function signOut() {
  const { error } = await api('signout', {});
  if (error) return toast(error);
  me = null; game = null; ws = null;
  go('#/');
}

// The first screen shows the actual Elo expectation curve for a 500-rated player.
function curve() {
  const NS = 'http://www.w3.org/2000/svg';
  const box = h('.curve', { role: 'img', 'aria-label': 'Curve of win chance against opponent rating. At an equal rating of 500 the chance is 50 percent.' });
  const draw = () => {
    const W = box.clientWidth, H = box.clientHeight;
    if (!W || !H) return;
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const add = (tag, attrs, text) => {
      const el = document.createElementNS(NS, tag);
      for (const k in attrs) el.setAttribute(k, attrs[k]);
      if (text) el.textContent = text;
      svg.append(el);
    };
    const step = 48;
    for (let gx = W / 2 % step; gx < W; gx += step) add('line', { class: 'grid', x1: gx, x2: gx, y1: 0, y2: H });
    for (let gy = H / 2 % step; gy < H; gy += step) add('line', { class: 'grid', x1: 0, x2: W, y1: gy, y2: gy });
    const X = (rating) => W / 2 + (rating - 500) * W / 1700, Y = (p) => H - 64 - p * (H - 128);
    const chance = (rating) => 1 / (1 + 10 ** ((rating - 500) / 400));
    let d = '';
    for (let q = -400; q <= 1400; q += 20) d += `${d ? 'L' : 'M'}${X(q).toFixed(1)} ${Y(chance(q)).toFixed(1)}`;
    add('path', { class: 'line', d });
    add('line', { class: 'drop', x1: W / 2, x2: W / 2, y1: Y(.5), y2: H - 44 });
    add('circle', { cx: W / 2, cy: Y(.5), r: 10 });
    add('text', { x: W / 2 + 22, y: Y(.5) - 14 }, 'You start at 500');
    add('text', { x: 20, y: H - 20 }, 'Weaker opponent');
    add('text', { x: W - 20, y: H - 20, 'text-anchor': 'end' }, 'Stronger opponent');
    add('text', { x: 20, y: 32 }, 'Chance of winning');
    box.replaceChildren(svg);
  };
  new ResizeObserver(draw).observe(box);
  return box;
}

function renderWelcome() {
  screen(h('.welcome', null,
    h('.copy', null,
      h('h1', null, 'Race someone your level at math.'),
      h('p.dim', null, 'Solve middle and high school problems head to head. Your Elo rating moves with every match.'),
      h('.stack', null,
        h('a.btn', { href: '#/signin' }, 'Sign in'),
        h('a.btn.ghost', { href: '#/register' }, 'Create a new account'),
        h('button.plain', { onclick: () => { guest = true; sessionStorage.setItem('guest', '1'); go('#/home'); } }, 'Continue as a guest'))),
    curve()));
}

function renderAuth(creating) {
  const field = (id, label, type, autocomplete, hint) => h('.field', null,
    h('label', { for: id }, label),
    h('input', { id, name: id, type, autocomplete, required: true, autocapitalize: 'none', spellcheck: 'false', maxlength: id === 'username' ? 16 : 200, 'aria-describedby': `${id}-note` }),
    h('span.hint', { id: `${id}-note` }, hint || ''));
  const error = h('p.error', { role: 'alert' });
  const submit = h('button', { type: 'submit' }, creating ? 'Create account' : 'Sign in');
  const form = h('form', {
    async onsubmit(e) {
      e.preventDefault();
      for (const i of form.querySelectorAll('input')) i.removeAttribute('aria-invalid');
      error.textContent = '';
      submit.disabled = true;
      const { data, error: message, field: bad } = await api(creating ? 'register' : 'signin', Object.fromEntries(new FormData(form)));
      submit.disabled = false;
      if (message) {
        error.textContent = message;
        const input = form.elements[bad || (creating ? 'username' : 'password')];
        if (bad) input.setAttribute('aria-invalid', 'true');
        return input.focus();
      }
      me = data;
      guest = false;
      sessionStorage.removeItem('guest');
      connect();
      go('#/home');
    },
  },
  field('username', 'Username', 'text', 'username', creating && '3 to 16 letters, numbers or underscores. Other players will see it, so leave out your real name.'),
  field('password', 'Password', 'password', creating ? 'new-password' : 'current-password', creating && 'At least 8 characters. It cannot be recovered if you forget it.'),
  creating && field('confirm', 'Confirm password', 'password', 'new-password'),
  error, submit);
  screen(h('.narrow', null,
    h('h1', null, creating ? 'Create a new account' : 'Sign in'),
    form,
    h('p', null, creating ? 'Already have an account? ' : 'New here? ', h('a', { href: creating ? '#/signin' : '#/register' }, creating ? 'Sign in' : 'Create a new account'))));
  form.elements.username.focus();
}

function renderHome() {
  const online = me
    ? h('button.mode.main', { onclick: findMatch }, 'Solve online', h('span', null, 'Race a player near your rating on 3 to 5 problems.'))
    : h('a.btn.mode.main', { href: '#/register' }, 'Solve online', h('span', null, 'Create an account to get a rating and play matches.'));
  const row = (label, value) => h('div', null, h('dt', null, label), h('dd', null, value));
  screen(
    h('section.profile', null, h('.wrap', null, me
      ? [h('div', null, h('h1', null, 'Your Elo'), h('.elo', null, String(me.rating))),
        h('dl', null, row('Username', me.username),
          h('div', null, h('dt', null, 'Global rank'), h('dd', null, `#${me.rank} `, h('small', null, `of ${me.players}`))))]
      : h('div', null, h('h1', null, 'Playing as a guest'), h('p', null, 'Practice as much as you like. Guests have no Elo rating or rank.')))),
    h('.wrap', null,
      h('.modes', null, online, h('a.btn.mode.ghost', { href: '#/solo' }, 'Solo mode', h('span', null, 'Practice at your own pace. Your rating stays put.'))),
      me && h('section.recent', null, h('h2', null, 'Recent matches'),
        me.recent.length
          ? h('ul', null, me.recent.map((m) => h('li', null,
            h('span', null, m.score === 1 ? 'Won' : m.score ? 'Draw' : 'Lost'),
            h('span', null, m.opponent),
            h('span.num.dim', { 'aria-label': `${m.solved} solved to ${m.opponentSolved}` }, `${m.solved}–${m.opponentSolved}`),
            h(m.delta > 0 ? 'span.num.up' : 'span.num.down', null, change(m.delta)))))
          : h('p.dim', null, 'Your results will show up here after your first match.'))));
}

/* ---------- Matches ---------- */

function findMatch() {
  game = { phase: 'connecting' };
  if (ws?.readyState === 1) say({ type: 'queue' });
  else connect();
  go('#/match');
}

function renderMatch() {
  if (location.hash !== '#/match') return;
  ui = {};
  renderTop();
  const { phase } = game;
  if (phase === 'connecting' || phase === 'queue') {
    ui.wait = h('p.dim', null, 'Searching near your rating.');
    screen(h('.center.wrap', null, h('.scan'), h('h1', null, 'Finding an opponent'), ui.wait,
      h('button.ghost', { onclick: () => go('#/home') }, 'Cancel')));
  } else if (phase === 'elsewhere') {
    screen(h('.center.wrap', null, h('h1', null, `${me.username} is open in another tab`), h('p.dim', null, 'Each account can play in one place at a time. To play against yourself, use a private window or another browser and sign in to a different account there.'),
      h('button', { onclick: () => { game = null; connect(); go('#/home'); } }, 'Use this tab')));
  } else if (phase === 'found') {
    const side = (name, rating) => h('.side', null, h('b', null, name), h('span', null, String(rating)));
    ui.count = h('span');
    screen(h('.versus', null, side(me.username, me.rating), side(game.opponent.username, game.opponent.rating),
      h('p.go', null, `${game.count} problems. Starting in `, ui.count)));
  } else if (phase === 'live') renderLive();
  else renderOver();
  tick();
}

function renderLive() {
  const player = (name, rating) => {
    const score = h('span.dim');
    return [h('.player', null, h('b', null, `${name} (${rating})`), score), score];
  };
  const [mine, myScore] = player(me.username, me.rating);
  const [theirs, theirScore] = player(game.opponent.username, game.opponent.rating);
  const clock = h('.clock', { role: 'timer' });
  const tabs = h('nav.tabs', { 'aria-label': 'Problems' }, game.problems.map((_, i) => h('button.tab', { onclick: () => showProblem(i) }, String(i + 1), h('small'))));
  Object.assign(ui, { myScore, theirScore, clock, tabs, problem: h('section.problem') });
  screen(h('.bar', null, h('.wrap', null, mine, clock, theirs)),
    h('.wrap', null, tabs, ui.problem, h('button.plain', { onclick: confirmForfeit }, 'Give up this match')));
  showProblem(game.index);
}

const closed = (i) => game.mine[i].solved || game.mine[i].wrong >= game.attempts;

function updateMatch() {
  if (!ui.tabs) return;
  const n = game.problems.length;
  ui.myScore.textContent = `${game.mine.filter((p) => p.solved).length} of ${n} solved`;
  ui.theirScore.textContent = `${game.theirs.filter(Boolean).length} of ${n} solved`;
  [...ui.tabs.children].forEach((tab, i) => {
    tab.setAttribute('aria-current', String(i === game.index));
    tab.classList.toggle('solved', game.mine[i].solved);
    const status = [game.mine[i].solved ? 'Solved' : closed(i) ? 'No tries left' : '', game.theirs[i] ? 'They solved it' : ''].filter(Boolean);
    tab.lastChild.textContent = status.join(' · ');
    tab.setAttribute('aria-label', [`Problem ${i + 1}`, ...status].join(', '));
  });
}

function showProblem(i) {
  game.index = i;
  const p = game.problems[i], mine = game.mine[i], left = game.attempts - mine.wrong;
  const allClosed = game.problems.every((_, j) => closed(j));
  const note = game.notes[i];
  let body;
  if (closed(i)) {
    body = h('.feedback', { role: 'status' }, h('strong', null, mine.solved ? 'Solved' : 'No tries left on this one'),
      allClosed ? 'You are finished. Waiting for your opponent or the clock.' : 'Pick another problem above.');
  } else {
    body = [answerForm((value) => say({ type: 'answer', index: i, value }), game.drafts[i], (v) => { game.drafts[i] = v; }),
      h('.feedback', { role: 'status' }, note && h('strong', null, note), `${plural(left, 'try').replace('trys', 'tries')} left`)];
  }
  ui.problem.replaceChildren(h('p.meta', null, `${p.topic}, rated ${p.rating}`), h('p.text', null, p.text), ...[body].flat());
  updateMatch();
  const input = ui.problem.querySelector('input');
  if (input && matchMedia('(pointer: fine)').matches) input.focus();
}

function answerForm(submit, draft = '', onDraft = () => {}) {
  const input = h('input', { id: 'answer', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', maxlength: 40, value: draft, 'aria-describedby': 'answer-hint', oninput: () => onDraft(input.value) });
  return h('form.answer', { onsubmit: (e) => { e.preventDefault(); if (input.value.trim()) submit(input.value); else input.focus(); } },
    h('label', { for: 'answer' }, 'Your answer'), input, h('button', { type: 'submit' }, 'Check'),
    h('span.hint', { id: 'answer-hint' }, 'Enter a number, decimal or fraction, like 12, 0.5 or 3/4.'));
}

function answered({ index, result, wrong }) {
  if (game?.phase !== 'live') return;
  const mine = game.mine[index];
  if (result === 'unreadable') game.notes[index] = 'That is not a number soLVLadder can read. It did not use up a try.';
  if (result === 'wrong') { mine.wrong = wrong; game.notes[index] = 'Not quite'; game.drafts[index] = ''; }
  if (result === 'correct') {
    mine.solved = true;
    // Move on to the next open problem, unless the player already did.
    const next = game.problems.map((_, j) => (index + 1 + j) % game.problems.length).find((j) => !closed(j));
    if (game.index === index && next !== undefined) { toast(`Correct! Problem ${index + 1} solved.`); return showProblem(next); }
  }
  if (game.index === index) showProblem(index);
  else updateMatch();
}

function confirmForfeit() {
  const dialog = h('dialog', { 'aria-labelledby': 'forfeit', onclose: () => dialog.remove() },
    h('h2', { id: 'forfeit' }, 'Give up this match?'), h('p', null, 'It counts as a loss and your rating will drop.'),
    h('.row', null, h('button', { onclick: () => dialog.close() }, 'Keep playing'), h('button.ghost', { onclick: () => { say({ type: 'forfeit' }); dialog.close(); } }, 'Give up')));
  document.body.append(dialog);
  dialog.showModal();
}

function renderOver() {
  const o = game;
  const won = o.score === 1, tied = o.solved === o.opponentSolved;
  const why = o.quit === 'you' ? 'You left the match.'
    : o.quit === 'them' ? `${o.opponent} left the match.`
      : !o.score ? `${o.opponent} solved ${o.opponentSolved} and you solved ${o.solved}${tied ? ', but they got there first' : ''}.`
        : won ? `You solved ${o.solved} and ${o.opponent} solved ${o.opponentSolved}${tied ? ', but you got there first' : ''}.`
          : 'Neither of you solved a problem.';
  screen(
    h(won ? 'section.result' : 'section.result.lost', null, h('.wrap', null,
      h('div', null, h('h1', { tabindex: -1 }, won ? `You beat ${o.opponent}` : o.score ? `You drew with ${o.opponent}` : `${o.opponent} won`), h('p', null, why)),
      h('div', null, h('.delta', { 'aria-label': `Rating change ${o.delta}` }, change(o.delta)),
        h('p', null, `Elo ${o.before} to ${o.rating}`), h('p', null, `Match ${change(o.matchPart)}, problems ${change(o.problemPart)}`)))),
    h('.wrap', null,
      h('.actions', null, h('button', { onclick: findMatch }, 'Find another match'), h('a.btn.ghost', { href: '#/home' }, 'Back to profile')),
      h('h2', null, 'Problems and solutions'),
      h('ol.review', null, o.problems.map((p, i) => h('li', null,
        h('span.dim', null, `Problem ${i + 1}. ${p.mine && p.theirs ? 'You both solved it.' : p.mine ? 'Only you solved it.' : p.theirs ? `Only ${o.opponent} solved it.` : 'Nobody solved it.'}`),
        h('span', null, p.text), h('strong', null, `Answer: ${p.answer}`), h('span.dim', null, p.solution))))));
  $main.querySelector('h1').focus();
}

function tick() {
  if (!game) return;
  if (ui.count) ui.count.textContent = String(Math.max(1, Math.ceil((game.startsAt - Date.now()) / 1000)));
  if (ui.clock) {
    const s = Math.max(0, Math.ceil((game.endsAt - Date.now()) / 1000));
    ui.clock.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    ui.clock.classList.toggle('low', s <= 30);
  }
  if (ui.wait && game.since) {
    const s = Math.floor((Date.now() - game.since) / 1000);
    ui.wait.textContent = s < 8 ? 'Searching near your rating.'
      : online < 2 ? 'No one else is online right now. Stay here to be matched when someone joins, or practice in solo mode.'
        : 'Widening the search to more ratings.';
  }
}
setInterval(tick, 250);

/* ---------- Solo ---------- */

const LEVELS = [['400', 'Easy'], ['750', 'Medium'], ['1100', 'Hard'], ['1500', 'Expert']];

function nextSolo() {
  const target = solo.level === 'mine' ? me?.rating ?? 500 : Number(solo.level);
  solo.problem = pickProblem({ target, topic: solo.topic || undefined, avoid: solo.recent });
  solo.recent = [solo.problem.id, ...solo.recent].slice(0, 4);
  solo.missed = false;
}

function renderSolo() {
  if (!solo.level || (solo.level === 'mine' && !me)) solo.level = me ? 'mine' : '400';
  if (!solo.problem) nextSolo();
  const select = (id, label, options, value) => h('.field', null, h('label', { for: id }, label),
    h('select', { id, value, onchange: (e) => { solo[id] = e.target.value; nextSolo(); draw(); } },
      options.map(([v, text]) => h('option', { value: v, selected: v === value }, text))));
  const tally = h('p.tally.num', { role: 'status' }), area = h('section.problem');
  screen(h('.wrap.solo', null, h('h1', null, 'Solo mode'),
    h('.settings', null,
      select('topic', 'Topic', [['', 'All topics'], ...TOPICS.map((t) => [t, t])], solo.topic),
      select('level', 'Level', [...(me ? [['mine', `My rating (${me.rating})`]] : []), ...LEVELS], solo.level), tally),
    area));

  function draw() {
    const p = solo.problem;
    const updateTally = () => { tally.textContent = `${solo.solved} solved of ${solo.tried}`; };
    updateTally();
    const feedback = h('.feedback', { role: 'status' });
    const finish = (solved) => {
      solo.tried++;
      if (solved) solo.solved++;
      solo.problem = null;
      updateTally();
      form.remove();
      actions.replaceChildren(h('button', { onclick: () => { nextSolo(); draw(); } }, 'Next problem'));
      feedback.replaceChildren(h('strong', null, solved ? 'Correct!' : `The answer is ${showAnswer(p.answer)}`), p.solution);
      actions.firstChild.focus();
    };
    const form = answerForm((value) => {
      const parsed = parseAnswer(value);
      if (parsed && sameAnswer(parsed, p.answer)) return finish(true);
      feedback.replaceChildren(h('strong', null, parsed ? 'Not quite' : 'That is not a number soLVLadder can read'), parsed ? 'Try again, or show the solution.' : 'Try a number like 12, 0.5 or 3/4.');
      form.querySelector('input').select();
    });
    const actions = h('.row', null, h('button.plain', { onclick: () => finish(false) }, 'Show the solution'));
    area.replaceChildren(h('p.meta', null, `${p.topic}, rated ${p.rating}`), h('p.text', null, p.text), form, feedback, actions);
    if (matchMedia('(pointer: fine)').matches) form.querySelector('input').focus();
  }
  draw();
}

/* ---------- Routing ---------- */

function render() {
  const route = location.hash || '#/';
  if (game && ['found', 'live'].includes(game.phase) && route !== '#/match') return location.replace('#/match'); // a match in progress stays on screen
  if (game && route !== '#/match') {
    if (['connecting', 'queue'].includes(game.phase)) say({ type: 'cancel' });
    game = null;
  }
  const playing = me || guest;
  if (route === '#/match' && !game) return location.replace(playing ? '#/home' : '#/');
  if (['#/home', '#/solo'].includes(route) && !playing) return location.replace('#/');
  if (['#/', '#/signin', '#/register'].includes(route) && me) return location.replace('#/home');
  ui = {};
  renderTop();
  scrollTo(0, 0);
  if (route === '#/match') renderMatch();
  else if (route === '#/signin') renderAuth(false);
  else if (route === '#/register') renderAuth(true);
  else if (route === '#/home') renderHome();
  else if (route === '#/solo') renderSolo();
  else if (route === '#/') renderWelcome();
  else location.replace(playing ? '#/home' : '#/');
}
addEventListener('hashchange', render);

const start = await api('me');
me = start.data ?? null;
if (start.error) toast(start.error);
connect();
render();
