# soLVLadder

A competitive math practice app for middle and high school. Two players near the same rating race through 3 to 5 problems, and their ratings move the way they do on chess.com.

## Run it

You need [Node.js](https://nodejs.org) 22.13 or newer.

```bash
npm install
npm start
```

Open http://localhost:3000. To try a match by yourself, sign in to a second account in a private window.

Run the tests with `npm test`.

## How it works

- **Accounts** use a username and password only. New accounts start at 500. There is no email, so a forgotten password cannot be reset.
- **Guests** can use solo mode. Online matches need an account.
- **Matchmaking** starts with players within 100 points and widens the longer you wait.
- **Matches** allow 3 wrong answers per problem. The match ends when someone solves everything, both players are finished, or time runs out. Most problems solved wins; if level, whoever got there first wins. If nobody solves anything it is a draw. A player who disconnects has 20 seconds to come back.
- **Ratings** use Glicko, the system chess.com uses. Beating a stronger player gains a lot and losing to a weaker one costs a lot. New accounts move faster until their rating settles. Each problem also adds or removes up to 4 points. Winning always gains at least 1 point and losing always costs at least 1. Ratings stop at 100.

## Code

| Path | What it does |
| --- | --- |
| `shared/problems.js` | Problem templates, difficulty and answer checking |
| `server/rating.js` | Rating math and its settings |
| `server/arena.js` | Matchmaking and live matches |
| `server/app.js`, `server/db.js` | Web server, accounts and SQLite storage |
| `public/` | The interface |

## Hosting

Run it as a single Node process on a host that supports WebSockets and has a persistent disk, behind HTTPS. Set `PORT` if needed and point `DATA_DIR` at the persistent disk; the database is stored there.
