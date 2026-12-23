import { DatabaseSync } from 'node:sqlite';
import { randomBytes, scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { START_RATING, START_RD, currentRd } from './rating.js';

const scryptAsync = promisify(scrypt);
const SESSION_MS = 30 * 86400000;
const sha = (s) => createHash('sha256').update(s).digest('hex');

async function hashPassword(password, salt = randomBytes(16)) {
  const key = await scryptAsync(password.normalize('NFKC'), salt, 32);
  return `${salt.toString('hex')}:${key.toString('hex')}`;
}

export function openDb(file) {
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password TEXT NOT NULL,
      rating INTEGER NOT NULL,
      rd REAL NOT NULL,
      last_played_at INTEGER,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS users_rating ON users(rating);
    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS results (
      id INTEGER PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      opponent_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      score REAL NOT NULL,
      solved INTEGER NOT NULL,
      opponent_solved INTEGER NOT NULL,
      delta INTEGER NOT NULL,
      played_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS results_user ON results(user_id, id);
  `);
  const q = {
    insert: db.prepare('INSERT INTO users (username, password, rating, rd, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING'),
    byName: db.prepare('SELECT * FROM users WHERE username = ?'),
    byId: db.prepare('SELECT * FROM users WHERE id = ?'),
    rank: db.prepare('SELECT COUNT(*) + 1 AS n FROM users WHERE rating > ?'),
    count: db.prepare('SELECT COUNT(*) AS n FROM users'),
    addSession: db.prepare('INSERT INTO sessions VALUES (?, ?, ?)'),
    session: db.prepare('SELECT user_id FROM sessions WHERE token = ? AND expires_at > ?'),
    endSession: db.prepare('DELETE FROM sessions WHERE token = ?'),
    prune: db.prepare('DELETE FROM sessions WHERE expires_at <= ?'),
    rate: db.prepare('UPDATE users SET rating = ?, rd = ?, last_played_at = ? WHERE id = ?'),
    result: db.prepare('INSERT INTO results (user_id, opponent_id, score, solved, opponent_solved, delta, played_at) VALUES (?, ?, ?, ?, ?, ?, ?)'),
    recent: db.prepare(`SELECT r.score, r.solved, r.opponent_solved AS opponentSolved, r.delta, u.username AS opponent
      FROM results r JOIN users u ON u.id = r.opponent_id WHERE r.user_id = ? ORDER BY r.id DESC LIMIT 5`),
  };
  const dummy = hashPassword('no such user');

  return {
    /** Returns the new user id, or null if the name is taken. */
    async createUser(username, password) {
      const { changes, lastInsertRowid } = q.insert.run(username, await hashPassword(password), START_RATING, START_RD, Date.now());
      return changes ? Number(lastInsertRowid) : null;
    },
    /** Returns the user id, or null. Takes the same time whether or not the name exists. */
    async checkPassword(username, password) {
      const user = q.byName.get(username);
      const stored = user?.password ?? (await dummy);
      const attempt = await hashPassword(password, Buffer.from(stored.split(':')[0], 'hex'));
      const ok = timingSafeEqual(Buffer.from(attempt), Buffer.from(stored));
      return user && ok ? user.id : null;
    },
    createSession(userId) {
      const token = randomBytes(32).toString('hex');
      q.prune.run(Date.now());
      q.addSession.run(sha(token), userId, Date.now() + SESSION_MS);
      return token;
    },
    sessionUser: (token) => (token ? q.session.get(sha(token), Date.now())?.user_id ?? null : null),
    endSession: (token) => { if (token) q.endSession.run(sha(token)); },
    player(id) {
      const u = q.byId.get(id);
      return { id: u.id, username: u.username, rating: u.rating, rd: currentRd(u.rd, u.last_played_at) };
    },
    profile(id) {
      const u = q.byId.get(id);
      return { username: u.username, rating: u.rating, rank: q.rank.get(u.rating).n, players: q.count.get().n, recent: q.recent.all(id) };
    },
    /** Saves both sides of a match together. entries: [{ id, opponentId, score, solved, opponentSolved, outcome }] */
    saveMatch(entries) {
      const now = Date.now();
      db.exec('BEGIN');
      try {
        for (const e of entries) {
          q.rate.run(e.outcome.rating, e.outcome.rd, now, e.id);
          q.result.run(e.id, e.opponentId, e.score, e.solved, e.opponentSolved, e.outcome.delta, now);
        }
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
    },
    close: () => db.close(),
  };
}
