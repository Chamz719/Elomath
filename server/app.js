import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { WebSocketServer } from 'ws';
import { openDb } from './db.js';
import { createArena } from './arena.js';

const root = new URL('../', import.meta.url);
const FILES = {
  '/': ['public/index.html', 'text/html; charset=utf-8'],
  '/app.js': ['public/app.js', 'text/javascript; charset=utf-8'],
  '/style.css': ['public/style.css', 'text/css; charset=utf-8'],
  '/icon.svg': ['public/icon.svg', 'image/svg+xml'],
  '/problems.js': ['shared/problems.js', 'text/javascript; charset=utf-8'],
  '/fonts/oxanium.woff2': ['public/fonts/oxanium.woff2', 'font/woff2'],
};
const HEADERS = {
  'Content-Security-Policy': "default-src 'self'; connect-src 'self' ws: wss:; frame-ancestors 'none'; form-action 'self'; base-uri 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
};
const MAX_FAILS = 10, FAIL_WINDOW_MS = 15 * 60000;

const cookie = (req) => /(?:^|;\s*)session=([a-f0-9]{64})/.exec(req.headers.cookie || '')?.[1];

async function readJson(req) {
  if (!/^application\/json\b/.test(req.headers['content-type'] || '')) return null;
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 4000) return null;
  }
  try { return JSON.parse(body); } catch { return null; }
}

export function createApp({ dbFile, arena: arenaOptions }) {
  const db = openDb(dbFile);
  const arena = createArena(db, arenaOptions);
  const fails = new Map(); // lowercased username -> recent failed sign-in times

  function json(res, status, data, headers = {}) {
    res.writeHead(status, { ...HEADERS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers });
    res.end(JSON.stringify(data));
  }
  function setCookie(req, value, maxAge) {
    const secure = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
    return { 'Set-Cookie': `session=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}` };
  }
  const signIn = (req, res, id) => json(res, 200, db.profile(id), setCookie(req, db.createSession(id), 30 * 86400));

  async function api(req, res, route) {
    if (route === 'GET /api/me') {
      const id = db.sessionUser(cookie(req));
      return id ? json(res, 200, db.profile(id)) : json(res, 200, null);
    }
    if (!['POST /api/register', 'POST /api/signin', 'POST /api/signout'].includes(route)) return json(res, 404, { error: 'Not found.' });
    const body = await readJson(req);
    if (!body) return json(res, 400, { error: 'That request could not be read.' });

    if (route === 'POST /api/signout') {
      const id = db.sessionUser(cookie(req));
      db.endSession(cookie(req));
      if (id) arena.disconnect(id);
      return json(res, 200, null, setCookie(req, '', 0));
    }

    const username = typeof body.username === 'string' ? body.username.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    if (route === 'POST /api/register') {
      if (!/^\w{3,16}$/.test(username)) return json(res, 400, { field: 'username', error: 'Use 3 to 16 letters, numbers or underscores.' });
      if (password.length < 8) return json(res, 400, { field: 'password', error: 'Use at least 8 characters.' });
      if (password.length > 200) return json(res, 400, { field: 'password', error: 'Use 200 characters or fewer.' });
      if (password !== body.confirm) return json(res, 400, { field: 'confirm', error: 'The passwords do not match.' });
      const id = await db.createUser(username, password);
      return id ? signIn(req, res, id) : json(res, 409, { field: 'username', error: 'That username is taken. Try another.' });
    }

    const key = username.toLowerCase().slice(0, 16), now = Date.now();
    const recent = (fails.get(key) || []).filter((t) => now - t < FAIL_WINDOW_MS);
    if (recent.length >= MAX_FAILS) return json(res, 429, { error: 'Too many failed attempts. Try again in 15 minutes.' });
    // Count the attempt before the slow hash so parallel guesses cannot slip through.
    fails.set(key, [...recent, now]);
    const id = await db.checkPassword(username, password.slice(0, 200));
    if (!id) return json(res, 401, { error: 'That username and password do not match.' });
    fails.delete(key);
    return signIn(req, res, id);
  }
  const sweeper = setInterval(() => {
    for (const [key, times] of fails) if (Date.now() - times.at(-1) > FAIL_WINDOW_MS) fails.delete(key);
  }, FAIL_WINDOW_MS);
  sweeper.unref();

  const server = createServer(async (req, res) => {
    try {
      const path = req.url.split('?')[0];
      if (path.startsWith('/api/')) return await api(req, res, `${req.method} ${path}`);
      const file = Object.hasOwn(FILES, path) && FILES[path];
      if (!file || !['GET', 'HEAD'].includes(req.method)) {
        res.writeHead(404, HEADERS);
        return res.end('Not found');
      }
      const body = await readFile(new URL(file[0], root));
      res.writeHead(200, { ...HEADERS, 'Content-Type': file[1], 'Cache-Control': 'no-cache' });
      res.end(body);
    } catch (err) {
      console.error(err);
      if (!res.headersSent) json(res, 500, { error: 'Something went wrong. Try again.' });
      else res.end();
    }
  });

  const wss = new WebSocketServer({ noServer: true, maxPayload: 2000 });
  server.on('upgrade', (req, socket, head) => {
    const id = db.sessionUser(cookie(req));
    let sameSite = false;
    // Hosting proxies may rewrite Host and pass the public one along. Web pages cannot set either header.
    try { sameSite = [req.headers.host, req.headers['x-forwarded-host']].includes(new URL(req.headers.origin).host); } catch { /* missing or bad origin */ }
    if (req.url !== '/live' || !sameSite || !id) return socket.end('HTTP/1.1 401 Unauthorized\r\n\r\n');
    wss.handleUpgrade(req, socket, head, (ws) => {
      ws.alive = true;
      ws.on('pong', () => { ws.alive = true; });
      ws.on('error', () => {});
      arena.connect(id, ws);
    });
  });
  // Notice connections that vanished without closing.
  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.alive) { ws.terminate(); continue; }
      ws.alive = false;
      ws.ping();
    }
  }, 15000);

  return {
    server,
    db,
    async close() {
      clearInterval(heartbeat);
      clearInterval(sweeper);
      arena.close();
      server.closeAllConnections();
      await new Promise((done) => server.close(done));
      db.close();
    },
  };
}
