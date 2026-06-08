import db from './db.js';

export const GAME_CONFIG = {
  STARTING_LIVES: 10,
  STARTING_GOLD: 30,
  GOLD_PER_TURN: 15,
  TURN_DURATION_HOURS: 24,

  MONSTERS: {
    goblin: { name: 'Goblin', cost: 10, hp: 3, lives_damage: 1, kill_gold: 3 },
    orc:    { name: 'Orc',    cost: 25, hp: 7, lives_damage: 2, kill_gold: 7 },
    dragon: { name: 'Dragon', cost: 60, hp: 15, lives_damage: 4, kill_gold: 15 },
  },

  // index = tower level (1-5)
  TOWER: [
    null,
    { name: 'Wooden Keep',   defense: 6,   upgrade_cost: 30  },
    { name: 'Stone Fort',    defense: 14,  upgrade_cost: 55  },
    { name: 'Iron Citadel',  defense: 25,  upgrade_cost: 80  },
    { name: 'Crystal Spire', defense: 40,  upgrade_cost: 110 },
    { name: 'Golden Throne', defense: 60,  upgrade_cost: null },
  ],

  PLAYER_COLORS: ['#ff6b6b', '#4ecdc4', '#ffd93d', '#c77dff'],
  TOWER_COLORS:  ['#8B5E3C', '#7d8c8c', '#5b7fa6', '#9b59b6', '#d4af37'],
};

// ── Combat ──────────────────────────────────────────────────────────────────

export function resolveCombat(monsters, defenderTowerLevel) {
  const cfg = GAME_CONFIG;
  let power = cfg.TOWER[defenderTowerLevel].defense;

  // Flatten + sort weakest-first so tower kills cheapest monsters first
  const list = [];
  for (const { type, count } of monsters) {
    const m = cfg.MONSTERS[type];
    if (!m || count <= 0) continue;
    for (let i = 0; i < Math.floor(count); i++) list.push({ type, ...m });
  }
  list.sort((a, b) => a.hp - b.hp);

  const killed = [];
  const survived = [];
  for (const m of list) {
    if (power >= m.hp) { power -= m.hp; killed.push(m); }
    else                { survived.push(m); }
  }

  return {
    killed,
    survived,
    lives_lost:  survived.reduce((s, m) => s + m.lives_damage, 0),
    gold_earned: killed.reduce((s, m) => s + m.kill_gold, 0),
  };
}

// ── Queries ──────────────────────────────────────────────────────────────────

export function getActivePlayers(game_id) {
  return db.prepare(
    `SELECT * FROM players WHERE game_id = ? AND is_eliminated = 0 ORDER BY turn_order`
  ).all(game_id);
}

export function addEvent(game_id, turn_number, actor_id, event_type, data) {
  db.prepare(
    `INSERT INTO events (game_id, turn_number, actor_id, event_type, data)
     VALUES (?, ?, ?, ?, ?)`
  ).run(game_id, turn_number, actor_id, event_type, JSON.stringify(data));
}

// ── Turn management ───────────────────────────────────────────────────────────

export function advanceTurn(game_id) {
  const game    = db.prepare('SELECT * FROM games WHERE id = ?').get(game_id);
  const active  = getActivePlayers(game_id);
  if (active.length <= 1) { checkWinCondition(game_id); return; }

  const cur  = active.findIndex(p => p.id === game.current_player_id);
  const next = (cur + 1) % active.length;
  const nextPlayer = active[next];

  // Income at start of each player's turn
  db.prepare('UPDATE players SET gold = gold + ? WHERE id = ?')
    .run(GAME_CONFIG.GOLD_PER_TURN, nextPlayer.id);

  // Increment turn_number each full round (when wrapping back to player 0)
  const turnIncr = next === 0 ? 1 : 0;

  db.prepare(
    `UPDATE games SET current_player_id = ?, turn_number = turn_number + ?,
     turn_started_at = unixepoch() WHERE id = ?`
  ).run(nextPlayer.id, turnIncr, game_id);
}

export function checkWinCondition(game_id) {
  const active = getActivePlayers(game_id);
  if (active.length === 1) {
    db.prepare(`UPDATE games SET status = 'finished', winner_id = ? WHERE id = ?`)
      .run(active[0].id, game_id);
    addEvent(game_id, null, active[0].id, 'game_over', { winner: active[0].name });
    return active[0];
  }
  if (active.length === 0) {
    // Draw — no one left
    db.prepare(`UPDATE games SET status = 'finished' WHERE id = ?`).run(game_id);
    return null;
  }
  return null;
}

export function checkAndSkipExpiredTurn(game) {
  if (game.status !== 'active' || !game.turn_started_at) return false;
  const now      = Math.floor(Date.now() / 1000);
  const limit    = GAME_CONFIG.TURN_DURATION_HOURS * 3600;
  if (now - game.turn_started_at <= limit) return false;

  const active  = getActivePlayers(game.id);
  const current = active.find(p => p.id === game.current_player_id);
  if (current) {
    addEvent(game.id, game.turn_number, current.id, 'skip', { reason: 'timeout' });
    advanceTurn(game.id);
  }
  return true;
}
