import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createApp } from './app.js';

// The database keeps its original file name so existing accounts carry over.
const dir = process.env.DATA_DIR || 'data';
const port = Number(process.env.PORT) || 3000;
mkdirSync(dir, { recursive: true });
createApp({ dbFile: join(dir, 'elomath.db') }).server.listen(port, () => console.log(`soLVLadder is running at http://localhost:${port}`));
