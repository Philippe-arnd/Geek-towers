import Database from 'better-sqlite3';
import { mkdirSync } from 'fs';
import path from 'path';

const DATA_DIR = process.env.DATA_DIR || './data';
mkdirSync(DATA_DIR, { recursive: true });

const db = new Database(path.join(DATA_DIR, 'geektower.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS games (
    id TEXT PRIMARY KEY,
    join_code TEXT UNIQUE NOT NULL,
    status TEXT DEFAULT 'waiting',
    current_player_id TEXT,
    turn_number INTEGER DEFAULT 1,
    winner_id TEXT,
    created_at INTEGER DEFAULT (unixepoch()),
    turn_started_at INTEGER
  );

  CREATE TABLE IF NOT EXISTS players (
    id TEXT PRIMARY KEY,
    game_id TEXT NOT NULL,
    name TEXT NOT NULL,
    token TEXT UNIQUE NOT NULL,
    lives INTEGER DEFAULT 10,
    gold INTEGER DEFAULT 30,
    tower_level INTEGER DEFAULT 1,
    turn_order INTEGER NOT NULL,
    is_eliminated INTEGER DEFAULT 0,
    FOREIGN KEY (game_id) REFERENCES games(id)
  );

  CREATE TABLE IF NOT EXISTS events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    game_id TEXT NOT NULL,
    turn_number INTEGER,
    actor_id TEXT,
    event_type TEXT NOT NULL,
    data TEXT,
    created_at INTEGER DEFAULT (unixepoch()),
    FOREIGN KEY (game_id) REFERENCES games(id)
  );
`);

export default db;
