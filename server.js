import express from 'express';
import { v4 as uuid } from 'uuid';
import path from 'path';
import { fileURLToPath } from 'url';
import db from './db.js';
import {
  GAME_CONFIG,
  resolveCombat,
  getActivePlayers,
  addEvent,
  advanceTurn,
  checkWinCondition,
  checkAndSkipExpiredTurn,
} from './game-engine.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ── Helpers ──────────────────────────────────────────────────────────────────

function joinCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let c = '';
  for (let i = 0; i < 4; i++) c += chars[Math.floor(Math.random() * chars.length)];
  return c;
}

function playerFromToken(token) {
  return token ? db.prepare('SELECT * FROM players WHERE token = ?').get(token) : null;
}

function requirePlayer(req, res) {
  const p = playerFromToken(req.headers['x-player-token']);
  if (!p) { res.status(401).json({ error: 'Token invalide' }); return null; }
  return p;
}

function buildState(game, myId) {
  const players = db.prepare(
    `SELECT id, name, lives, gold, tower_level, turn_order, is_eliminated
     FROM players WHERE game_id = ? ORDER BY turn_order`
  ).all(game.id);

  const active      = players.filter(p => !p.is_eliminated);
  const currentId   = game.current_player_id;
  const now         = Math.floor(Date.now() / 1000);
  const expiresAt   = game.turn_started_at
    ? game.turn_started_at + GAME_CONFIG.TURN_DURATION_HOURS * 3600
    : null;

  const events = db.prepare(
    `SELECT e.id, e.turn_number, e.event_type, e.data, e.created_at, p.name as actor_name
     FROM events e LEFT JOIN players p ON e.actor_id = p.id
     WHERE e.game_id = ? ORDER BY e.id DESC LIMIT 25`
  ).all(game.id).map(e => ({ ...e, data: e.data ? JSON.parse(e.data) : null }));

  return {
    game: {
      id: game.id,
      join_code: game.join_code,
      status: game.status,
      turn_number: game.turn_number,
      winner_id: game.winner_id,
      expires_at: expiresAt,
      secs_left: expiresAt ? Math.max(0, expiresAt - now) : null,
    },
    players: players.map(p => ({ ...p, is_current: p.id === currentId })),
    current_player_id: currentId,
    my_player_id: myId || null,
    is_my_turn: !!myId && currentId === myId,
    events,
    config: GAME_CONFIG,
  };
}

// ── Routes ────────────────────────────────────────────────────────────────────

// Create game
app.post('/api/games', (req, res) => {
  const name = req.body?.player_name?.trim();
  if (!name) return res.status(400).json({ error: 'Nom requis' });

  const gameId = uuid(), playerId = uuid(), token = uuid();
  let code, attempts = 0;
  do {
    code = joinCode(); attempts++;
  } while (
    db.prepare(`SELECT 1 FROM games WHERE join_code = ? AND status != 'finished'`).get(code)
    && attempts < 20
  );

  db.prepare('INSERT INTO games (id, join_code) VALUES (?, ?)').run(gameId, code);
  db.prepare(
    'INSERT INTO players (id, game_id, name, token, turn_order) VALUES (?, ?, ?, ?, 0)'
  ).run(playerId, gameId, name, token);
  addEvent(gameId, null, playerId, 'join', { name });

  res.json({ game_id: gameId, join_code: code, player_id: playerId, player_token: token });
});

// Join game
app.post('/api/games/:code/join', (req, res) => {
  const name = req.body?.player_name?.trim();
  if (!name) return res.status(400).json({ error: 'Nom requis' });

  const game = db.prepare(
    `SELECT * FROM games WHERE join_code = ? AND status = 'waiting'`
  ).get(req.params.code.toUpperCase());
  if (!game) return res.status(404).json({ error: 'Partie introuvable ou déjà démarrée' });

  const count = db.prepare('SELECT COUNT(*) as n FROM players WHERE game_id = ?').get(game.id).n;
  if (count >= 4) return res.status(400).json({ error: 'Partie complète (4 joueurs max)' });

  const playerId = uuid(), token = uuid();
  db.prepare(
    'INSERT INTO players (id, game_id, name, token, turn_order) VALUES (?, ?, ?, ?, ?)'
  ).run(playerId, game.id, name, token, count);
  addEvent(game.id, null, playerId, 'join', { name });

  res.json({ game_id: game.id, player_id: playerId, player_token: token });
});

// Start game
app.post('/api/games/:id/start', (req, res) => {
  const me = requirePlayer(req, res); if (!me) return;
  const game = db.prepare('SELECT * FROM games WHERE id = ?').get(req.params.id);
  if (!game) return res.status(404).json({ error: 'Partie introuvable' });
  if (game.status !== 'waiting') return res.status(400).json({ error: 'Partie déjà démarrée' });
  if (me.game_id !== game.id) return res.status(403).json({ error: 'Tu n\'es pas dans cette partie' });

  const players = db.prepare('SELECT * FROM players WHERE game_id = ? ORDER BY turn_order').all(game.id);
  if (players.length < 2) return res.status(400).json({ error: 'Minimum 2 joueurs' });

  // Shuffle turn order
  const shuffled = [...players].sort(() => Math.random() - 0.5);
  const setOrder = db.prepare('UPDATE players SET turn_order = ? WHERE id = ?');
  shuffled.forEach((p, i) => setOrder.run(i, p.id));

  // First player gets income immediately
  db.prepare('UPDATE players SET gold = gold + ? WHERE id = ?')
    .run(GAME_CONFIG.GOLD_PER_TURN, shuffled[0].id);

  db.prepare(
    `UPDATE games SET status = 'active', current_player_id = ?, turn_started_at = unixepoch() WHERE id = ?`
  ).run(shuffled[0].id, game.id);

  addEvent(game.id, 1, me.id, 'start', { player_count: players.length });

  const g = db.prepare('SELECT * FROM games WHERE id = ?').get(game.id);
  res.json(buildState(g, me.id));
});

// Get game state
app.get('/api/games/:id', (req, res) => {
  const game = db.prepare('SELECT * FROM games WHERE id = ?').get(req.params.id);
  if (!game) return res.status(404).json({ error: 'Partie introuvable' });

  checkAndSkipExpiredTurn(game);

  const g  = db.prepare('SELECT * FROM games WHERE id = ?').get(req.params.id);
  const me = playerFromToken(req.headers['x-player-token']);
  res.json(buildState(g, me?.id));
});

// Submit action
app.post('/api/games/:id/action', (req, res) => {
  const me = requirePlayer(req, res); if (!me) return;
  const game = db.prepare('SELECT * FROM games WHERE id = ?').get(req.params.id);
  if (!game)                      return res.status(404).json({ error: 'Partie introuvable' });
  if (game.status !== 'active')   return res.status(400).json({ error: 'Partie non active' });
  if (me.game_id !== game.id)     return res.status(403).json({ error: 'Mauvaise partie' });
  if (game.current_player_id !== me.id)
    return res.status(400).json({ error: 'Ce n\'est pas ton tour' });

  const self = db.prepare('SELECT * FROM players WHERE id = ?').get(me.id);
  const { action } = req.body;

  // ── UPGRADE ──
  if (action === 'upgrade') {
    if (self.tower_level >= 5) return res.status(400).json({ error: 'Tour déjà au niveau max' });
    const cost = GAME_CONFIG.TOWER[self.tower_level].upgrade_cost;
    if (self.gold < cost)
      return res.status(400).json({ error: `Pas assez d'or (besoin: ${cost}, avoir: ${self.gold})` });

    db.prepare('UPDATE players SET gold = gold - ?, tower_level = tower_level + 1 WHERE id = ?')
      .run(cost, me.id);
    addEvent(game.id, game.turn_number, me.id, 'upgrade', {
      player: self.name,
      from: self.tower_level,
      to: self.tower_level + 1,
      tower_name: GAME_CONFIG.TOWER[self.tower_level + 1].name,
      cost,
    });

    advanceTurn(game.id);
    return res.json(buildState(db.prepare('SELECT * FROM games WHERE id = ?').get(game.id), me.id));
  }

  // ── ATTACK ──
  if (action === 'attack') {
    const { target_player_id, monsters } = req.body;
    if (!target_player_id || !monsters?.length)
      return res.status(400).json({ error: 'Données d\'attaque invalides' });

    const target = db.prepare(
      `SELECT * FROM players WHERE id = ? AND game_id = ? AND is_eliminated = 0`
    ).get(target_player_id, game.id);
    if (!target)          return res.status(400).json({ error: 'Cible invalide' });
    if (target.id === me.id) return res.status(400).json({ error: 'Tu ne peux pas t\'attaquer toi-même' });

    // Compute cost
    let totalCost = 0;
    const validMonsters = [];
    for (const { type, count } of monsters) {
      const m = GAME_CONFIG.MONSTERS[type];
      if (!m || count <= 0) continue;
      const n = Math.floor(count);
      totalCost += m.cost * n;
      validMonsters.push({ type, count: n });
    }
    if (!validMonsters.length) return res.status(400).json({ error: 'Aucun monstre sélectionné' });
    if (totalCost > self.gold)
      return res.status(400).json({ error: `Pas assez d'or (besoin: ${totalCost}, avoir: ${self.gold})` });

    const result = resolveCombat(validMonsters, target.tower_level);

    // Apply combat results
    db.prepare('UPDATE players SET gold = gold - ? WHERE id = ?').run(totalCost, me.id);
    db.prepare('UPDATE players SET gold = gold + ? WHERE id = ?').run(result.gold_earned, target.id);
    const newLives = Math.max(0, target.lives - result.lives_lost);
    db.prepare('UPDATE players SET lives = ? WHERE id = ?').run(newLives, target.id);

    let eliminated = false;
    if (newLives === 0) {
      db.prepare('UPDATE players SET is_eliminated = 1 WHERE id = ?').run(target.id);
      addEvent(game.id, game.turn_number, target.id, 'elimination', { name: target.name });
      eliminated = true;
    }

    addEvent(game.id, game.turn_number, me.id, 'attack', {
      attacker: self.name,
      defender: target.name,
      monsters: validMonsters,
      killed: result.killed.length,
      survived: result.survived.length,
      lives_lost: result.lives_lost,
      gold_earned: result.gold_earned,
      gold_spent: totalCost,
      new_lives: newLives,
      eliminated,
    });

    const winner = checkWinCondition(game.id);
    if (!winner) advanceTurn(game.id);

    const g = db.prepare('SELECT * FROM games WHERE id = ?').get(game.id);
    return res.json({ ...buildState(g, me.id), combat: result });
  }

  return res.status(400).json({ error: 'Action inconnue' });
});

// SPA fallback
app.get('*', (_req, res) =>
  res.sendFile(path.join(__dirname, 'public', 'index.html'))
);

app.listen(PORT, () => console.log(`⚔️  Geek Tower on port ${PORT}`));
