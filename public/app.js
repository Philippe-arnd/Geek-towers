// ─────────────────────────────────────────────────────────────────────────────
// Geek Tower — Frontend SPA
// ─────────────────────────────────────────────────────────────────────────────

// ── Config (mirrors server) ───────────────────────────────────────────────────
const CFG = {
  MONSTERS: {
    goblin: { name: 'Goblin',  cost: 10, hp: 3,  lives_damage: 1, icon: '👺' },
    orc:    { name: 'Orc',     cost: 25, hp: 7,  lives_damage: 2, icon: '👹' },
    dragon: { name: 'Dragon',  cost: 60, hp: 15, lives_damage: 4, icon: '🐉' },
  },
  TOWER: [
    null,
    { name: 'Wooden Keep',   defense: 6,  upgrade_cost: 30  },
    { name: 'Stone Fort',    defense: 14, upgrade_cost: 55  },
    { name: 'Iron Citadel',  defense: 25, upgrade_cost: 80  },
    { name: 'Crystal Spire', defense: 40, upgrade_cost: 110 },
    { name: 'Golden Throne', defense: 60, upgrade_cost: null },
  ],
  PLAYER_COLORS: ['#ff6b6b', '#4ecdc4', '#ffd93d', '#c77dff'],
  TOWER_COLORS:  ['#8B5E3C', '#7d8c8c', '#5b7fa6', '#9b59b6', '#d4af37'],
};

// ── State ─────────────────────────────────────────────────────────────────────
const S = {
  screen:      'home',
  name:        localStorage.getItem('gt_name') || '',
  playerId:    localStorage.getItem('gt_pid')  || null,
  token:       localStorage.getItem('gt_tok')  || null,
  gameId:      localStorage.getItem('gt_gid')  || null,
  gs:          null,   // latest game state from server
  pollTimer:   null,
  // attack modal
  modal:       false,
  target:      null,
  counts:      { goblin: 0, orc: 0, dragon: 0 },
};

// ── Persistence ───────────────────────────────────────────────────────────────
function saveSession(gameId, playerId, token, name) {
  Object.assign(S, { gameId, playerId, token, name });
  localStorage.setItem('gt_gid',  gameId);
  localStorage.setItem('gt_pid',  playerId);
  localStorage.setItem('gt_tok',  token);
  localStorage.setItem('gt_name', name);
}
function clearSession() {
  S.gameId = S.playerId = S.token = null;
  ['gt_gid','gt_pid','gt_tok'].forEach(k => localStorage.removeItem(k));
}

// ── API ───────────────────────────────────────────────────────────────────────
async function api(method, path, body) {
  const headers = { 'Content-Type': 'application/json' };
  if (S.token) headers['X-Player-Token'] = S.token;
  const r = await fetch(path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const d = await r.json();
  if (!r.ok) throw new Error(d.error || 'Erreur réseau');
  return d;
}

// ── Toast ─────────────────────────────────────────────────────────────────────
function toast(msg, ms = 2800) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), ms);
}

// ── Pixel-art Canvas ──────────────────────────────────────────────────────────
const P = 3; // pixel scale

function hexDarken(hex, f = 0.6) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.round(((n >> 16) & 255) * f);
  const g = Math.round(((n >> 8)  & 255) * f);
  const b = Math.round((n         & 255) * f);
  return `rgb(${r},${g},${b})`;
}

/**
 * Draw a pixel-art tower.
 * x, baseY = bottom-left pixel coord of the tower base.
 */
function drawTower(ctx, level, towerHex, flagHex, x, baseY) {
  const bright = towerHex;
  const mid    = hexDarken(towerHex, 0.75);
  const dark   = hexDarken(towerHex, 0.5);
  const W      = 8 * P; // tower width in canvas px

  // Each tower level = 3 pixel rows of wall
  const wallRows  = level * 3;
  const totalRows = wallRows + 2 + 2; // +2 battlements +2 base

  // Draw ground shadow
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.fillRect(x + P, baseY + P, W, P);

  // Base (2 rows)
  for (let c = 0; c < 8; c++) {
    ctx.fillStyle = c % 2 === 0 ? bright : mid;
    ctx.fillRect(x + c * P, baseY - P,     P, P);
    ctx.fillStyle = dark;
    ctx.fillRect(x + c * P, baseY,         P, P);
  }

  // Walls
  for (let row = 0; row < wallRows; row++) {
    const y = baseY - 2 * P - row * P;
    for (let c = 0; c < 8; c++) {
      // Horizontal mortar every 3rd row
      const isMortar = (row % 3 === 2);
      // Vertical joint alternating every other block row
      const blockRow  = Math.floor(row / 3);
      const isJoint   = (c === 0 || c === 4) ? blockRow % 2 === 0 : (c === 2 || c === 6) ? blockRow % 2 === 1 : false;
      ctx.fillStyle = isMortar ? dark : isJoint ? mid : bright;
      ctx.fillRect(x + c * P, y, P, P);
    }
  }

  // Battlements (2 pixel rows, alternating teeth)
  const battleY = baseY - (2 + wallRows) * P;
  for (let c = 0; c < 8; c++) {
    if (c % 2 === 0) {
      ctx.fillStyle = bright;
      ctx.fillRect(x + c * P, battleY - P, P, P);
      ctx.fillRect(x + c * P, battleY,     P, P);
    } else {
      ctx.fillStyle = mid;
      ctx.fillRect(x + c * P, battleY,     P, P);
    }
  }

  // Window (if level >= 2)
  if (level >= 2) {
    const winY = baseY - (2 + Math.floor(wallRows / 2)) * P;
    const winX = x + 3 * P;
    ctx.fillStyle = '#0a0e1a';
    ctx.fillRect(winX, winY, P * 2, P * 2);
    ctx.fillStyle = 'rgba(255,220,100,0.4)';
    ctx.fillRect(winX, winY, P * 2, P * 2);
  }

  // Flag pole
  const flagBase = battleY - P;
  ctx.fillStyle = mid;
  ctx.fillRect(x + 3 * P, flagBase - 4 * P, P, 4 * P);
  // Flag
  ctx.fillStyle = flagHex;
  ctx.fillRect(x + 4 * P, flagBase - 4 * P, 3 * P, 2 * P);
}

function renderGameCanvas(players, myId) {
  const canvas = document.getElementById('game-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');

  const n       = players.length;
  const towerW  = 8 * P;
  const BOTTOM  = canvas.height - 20;
  const sidepad = 16;
  const gap     = n > 1 ? (canvas.width - sidepad * 2 - n * towerW) / (n - 1) : 0;

  // Background
  ctx.fillStyle = '#06090f';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Ground line
  ctx.fillStyle = '#1a2a1a';
  ctx.fillRect(0, BOTTOM, canvas.width, 20);

  players.forEach((p, i) => {
    const x     = sidepad + i * (towerW + gap);
    const color = CFG.PLAYER_COLORS[p.turn_order % 4];
    const tc    = CFG.TOWER_COLORS[p.tower_level - 1];

    // Highlight glow for current turn
    if (p.is_current) {
      ctx.fillStyle = 'rgba(241,196,15,0.08)';
      ctx.fillRect(x - 6, 0, towerW + 12, canvas.height);
      ctx.strokeStyle = 'rgba(241,196,15,0.4)';
      ctx.lineWidth = 1;
      ctx.strokeRect(x - 5, 2, towerW + 10, canvas.height - 4);
    }

    // Your player border
    if (p.id === myId) {
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.strokeRect(x - 4, 2, towerW + 8, canvas.height - 4);
    }

    ctx.globalAlpha = p.is_eliminated ? 0.25 : 1;
    drawTower(ctx, p.tower_level, tc, color, x, BOTTOM);

    // Lives as pixel hearts below tower
    const HX = x, HY = BOTTOM + 4;
    for (let h = 0; h < 10; h++) {
      const hx = HX + (h % 5) * 5;
      const hy = HY + Math.floor(h / 5) * 6;
      ctx.fillStyle = h < p.lives ? '#e74c3c' : '#1f2937';
      ctx.fillRect(hx,     hy + 1, 2, 2);
      ctx.fillRect(hx + 2, hy + 1, 2, 2);
      ctx.fillRect(hx + 1, hy,     2, 2);
      ctx.fillRect(hx,     hy + 2, 4, 2);
      ctx.fillRect(hx + 1, hy + 4, 2, 1);
    }

    ctx.globalAlpha = 1;

    // Name label
    ctx.fillStyle = p.id === myId ? color : '#4a5568';
    ctx.font = `7px monospace`;
    const label = p.name.substring(0, 7);
    const lw    = ctx.measureText(label).width;
    ctx.fillText(label, x + (towerW - lw) / 2, BOTTOM - 2);
  });
}

// ── Timer helpers ─────────────────────────────────────────────────────────────
function fmtTime(secs) {
  if (secs <= 0)   return 'EXPIRÉ';
  if (secs < 3600) return `${Math.floor(secs / 60)}m ${secs % 60}s`;
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  return `${h}h ${m}m`;
}

// ── Render: Home ──────────────────────────────────────────────────────────────
function renderHome() {
  S.screen = 'home';
  stopPolling();

  document.getElementById('app').innerHTML = `
    <div class="home-screen">
      <div class="home-logo">
        ⚔️ GEEK TOWER ⚔️
        <span>Tour par tour · Pixel art · 2–4 joueurs</span>
      </div>

      <div class="home-card">
        <h2>TON PSEUDO</h2>
        <input type="text" id="inp-name" placeholder="Entre ton pseudo…"
               maxlength="16" value="${escHtml(S.name)}" />

        <button class="btn btn-primary btn-full" id="btn-create">
          ⚔️ Créer une partie
        </button>

        <div class="home-divider">OU</div>

        <h2>REJOINDRE</h2>
        <div class="join-row">
          <input type="text" id="inp-code" placeholder="CODE" maxlength="4" />
          <button class="btn btn-secondary" id="btn-join">Rejoindre</button>
        </div>
      </div>

      ${S.gameId ? `<button class="btn btn-secondary" id="btn-resume">↩ Reprendre la partie en cours</button>` : ''}
    </div>`;

  document.getElementById('inp-name').addEventListener('input', e => {
    S.name = e.target.value.trim();
    localStorage.setItem('gt_name', S.name);
  });

  document.getElementById('btn-create').addEventListener('click', handleCreate);
  document.getElementById('btn-join').addEventListener('click', handleJoin);
  document.getElementById('inp-code').addEventListener('keydown', e => {
    if (e.key === 'Enter') handleJoin();
  });

  document.getElementById('btn-resume')?.addEventListener('click', () => {
    loadGame(S.gameId);
  });
}

// ── Render: Lobby ─────────────────────────────────────────────────────────────
function renderLobby(gs) {
  S.screen = 'lobby';
  const isCreator   = gs.players[0]?.id === S.playerId;
  const playerCount = gs.players.length;
  const canStart    = isCreator && playerCount >= 2;

  document.getElementById('app').innerHTML = `
    <div class="header">
      <div>
        <div class="header-title">GEEK TOWER</div>
        <div class="header-sub">Lobby · ${playerCount}/4 joueurs</div>
      </div>
      <div class="header-code" id="btn-copy-code" title="Copier">${gs.game.join_code}</div>
    </div>

    <div class="lobby-screen">
      <div class="lobby-code-banner">
        <p>Partage ce code à tes potes :</p>
        <div class="lobby-code">${gs.game.join_code}</div>
      </div>

      <div class="lobby-players">
        <h2>JOUEURS</h2>
        ${[0,1,2,3].map(i => {
          const p = gs.players[i];
          if (p) {
            const col = CFG.PLAYER_COLORS[i];
            return `<div class="player-slot filled">
              <div class="player-dot" style="background:${col}"></div>
              <span class="player-slot-name">${escHtml(p.name)}</span>
              ${p.id === S.playerId ? '<span class="player-slot-you">← TOI</span>' : ''}
              ${i === 0 ? '<span class="player-slot-you" style="color:var(--gold)">👑 HOST</span>' : ''}
            </div>`;
          }
          return `<div class="player-slot empty">
            <div class="player-dot" style="background:#333"></div>
            <span class="player-slot-name">En attente…</span>
          </div>`;
        }).join('')}
      </div>

      <p class="lobby-info">⏳ En attente ${canStart ? '— prêt à démarrer !' : `(min. 2 joueurs)`}</p>

      ${canStart
        ? `<button class="btn btn-green btn-full" id="btn-start">⚔️ Lancer la partie !</button>`
        : ''}

      <button class="btn btn-secondary btn-full" id="btn-quit">Quitter</button>
    </div>`;

  document.getElementById('btn-copy-code')?.addEventListener('click', () => {
    navigator.clipboard?.writeText(gs.game.join_code).catch(() => {});
    toast('Code copié !');
  });
  document.getElementById('btn-start')?.addEventListener('click', handleStart);
  document.getElementById('btn-quit')?.addEventListener('click', () => {
    clearSession(); renderHome();
  });
}

// ── Render: Game ──────────────────────────────────────────────────────────────
function renderGame(gs) {
  S.screen = 'game';
  const { game, players, is_my_turn, current_player_id, my_player_id } = gs;
  const me = players.find(p => p.id === my_player_id);

  if (game.status === 'finished') {
    renderWinner(gs); return;
  }

  const currentPlayer = players.find(p => p.id === current_player_id);
  const timerPct = game.secs_left != null
    ? Math.round((game.secs_left / (24 * 3600)) * 100)
    : 100;
  const urgent   = game.secs_left != null && game.secs_left < 3600;

  document.getElementById('app').innerHTML = `
    <div class="header">
      <div>
        <div class="header-title">GEEK TOWER</div>
        <div class="header-sub">Tour ${game.turn_number} · ${players.filter(p=>!p.is_eliminated).length} restants</div>
      </div>
      <div class="header-code" id="btn-copy-code" title="Copier">${game.join_code}</div>
    </div>

    <div class="game-screen">
      <div class="game-canvas-wrap">
        <canvas id="game-canvas" width="320" height="160"></canvas>
      </div>

      <div class="game-status">
        <div class="game-status-left">
          ${is_my_turn
            ? `<span class="turn-badge yours">⚔️ TON TOUR</span>`
            : `<span class="turn-badge theirs">⏳ ${escHtml(currentPlayer?.name || '?')}</span>`}
        </div>
        <div class="game-status-right">
          ${game.secs_left != null ? fmtTime(game.secs_left) : ''}
        </div>
      </div>

      ${game.secs_left != null ? `
        <div class="timer-bar">
          <div class="timer-fill ${urgent ? 'urgent' : ''}" style="width:${timerPct}%"></div>
        </div>` : ''}

      <div class="game-body">
        <div class="players-grid">
          ${players.map(p => {
            const col = CFG.PLAYER_COLORS[p.turn_order % 4];
            const tc  = CFG.TOWER[p.tower_level];
            return `<div class="player-card ${p.is_current ? 'current-turn' : ''} ${p.id === my_player_id ? 'you-card' : ''} ${p.is_eliminated ? 'eliminated' : ''}"
                         style="${p.is_current ? `border-color:${col}` : p.id === my_player_id ? `border-color:${col}` : ''}">
              <div class="player-card-name" style="color:${col}">
                ${p.is_eliminated ? '💀 ' : p.is_current ? '⚔️ ' : ''}${escHtml(p.name)}
                ${p.id === my_player_id ? ' ← toi' : ''}
              </div>
              <div class="player-card-stats">
                <div class="stat-row"><span>Tour</span><span class="stat-val">${tc.name}</span></div>
                <div class="stat-row"><span>Défense</span><span class="stat-val">${tc.defense} ⚔</span></div>
                <div class="stat-row"><span>Or</span><span class="stat-val" style="color:var(--gold)">💰 ${p.gold}</span></div>
                <div class="hearts">
                  ${Array.from({length:10},(_,i)=>`<div class="heart ${i<p.lives?'':'dead'}"></div>`).join('')}
                </div>
              </div>
            </div>`;
          }).join('')}
        </div>

        ${is_my_turn && me ? renderActionsPanel(me) : `
          <div class="actions-panel">
            <p class="waiting-msg">⏳ En attente de <strong>${escHtml(currentPlayer?.name || '?')}</strong>…</p>
            <p class="waiting-msg" style="font-size:7px;color:var(--muted)">
              Rafraîchissement auto toutes les 10s
            </p>
          </div>`}

        <div class="game-log">
          <h2>JOURNAL</h2>
          ${gs.events.slice(0, 10).map(renderLogEntry).join('')}
        </div>
      </div>
    </div>

    ${S.modal ? renderAttackModal(gs) : ''}`;

  // Draw canvas
  renderGameCanvas(players, my_player_id);

  // Event listeners
  document.getElementById('btn-copy-code')?.addEventListener('click', () => {
    navigator.clipboard?.writeText(game.join_code).catch(() => {});
    toast('Code copié !');
  });

  if (is_my_turn) bindActionButtons(me, gs);
  if (S.modal)    bindModalButtons(gs);
}

function renderActionsPanel(me) {
  const upCost = CFG.TOWER[me.tower_level]?.upgrade_cost;
  const canUpgrade = me.tower_level < 5 && me.gold >= upCost;
  return `
    <div class="actions-panel">
      <h2>TON ACTION</h2>
      <p style="font-size:7px;color:var(--muted)">Or disponible : <span style="color:var(--gold)">${me.gold} 💰</span></p>
      <div class="actions-row">
        <button class="action-btn attack-btn" id="btn-attack">
          <span class="action-icon">⚔️</span>
          ATTAQUER
          <div class="action-cost">Envoyer des monstres</div>
        </button>
        <button class="action-btn upgrade-btn" id="btn-upgrade" ${!canUpgrade ? 'disabled' : ''}>
          <span class="action-icon">🏰</span>
          AMÉLIORER
          <div class="action-cost">
            ${me.tower_level < 5
              ? `Coût: ${upCost} 💰 ${!canUpgrade ? '(pas assez)' : ''}`
              : 'Niveau MAX'}
          </div>
        </button>
      </div>
    </div>`;
}

function renderAttackModal(gs) {
  const targets = gs.players.filter(p => !p.is_eliminated && p.id !== S.playerId);
  const me      = gs.players.find(p => p.id === S.playerId);
  let totalCost = 0;
  for (const [type, cnt] of Object.entries(S.counts)) {
    totalCost += CFG.MONSTERS[type].cost * cnt;
  }
  const left = (me?.gold || 0) - totalCost;

  return `
    <div class="modal-overlay" id="modal-overlay">
      <div class="modal">
        <div class="modal-header">
          <div class="modal-title">⚔️ ATTAQUER</div>
          <button class="modal-close" id="btn-modal-close">✕</button>
        </div>

        <div>
          <p style="font-size:8px;color:var(--muted);margin-bottom:8px">CHOISIR LA CIBLE :</p>
          <div class="target-select">
            ${targets.map(t => {
              const col = CFG.PLAYER_COLORS[t.turn_order % 4];
              return `<button class="target-btn ${S.target === t.id ? 'selected' : ''}"
                              data-target="${t.id}" style="${S.target === t.id ? `border-color:${col};color:${col}` : ''}">
                ${escHtml(t.name)} (${t.lives}♥)
              </button>`;
            }).join('')}
          </div>
        </div>

        <div style="display:flex;flex-direction:column;gap:8px">
          <p style="font-size:8px;color:var(--muted)">MONSTRES À ENVOYER :</p>
          ${Object.entries(CFG.MONSTERS).map(([type, m]) => `
            <div class="monster-row">
              <span class="monster-icon">${m.icon}</span>
              <div class="monster-info">
                <div class="monster-name">${m.name}</div>
                <div class="monster-stats">${m.hp} PV · ${m.lives_damage} dégât(s) · ${m.cost} 💰</div>
              </div>
              <div class="monster-counter">
                <button class="counter-btn" data-type="${type}" data-delta="-1">−</button>
                <span class="counter-val">${S.counts[type]}</span>
                <button class="counter-btn" data-type="${type}" data-delta="1">+</button>
              </div>
              <div class="monster-cost">${m.cost * S.counts[type] > 0 ? m.cost * S.counts[type] + ' 💰' : ''}</div>
            </div>`).join('')}
        </div>

        <div class="budget-bar">
          <span class="budget-available">Budget : ${me?.gold || 0} 💰</span>
          <span class="budget-spent">Dépense : ${totalCost} 💰</span>
          <span class="budget-left" style="${left < 0 ? 'color:var(--red)' : ''}">Reste : ${left} 💰</span>
        </div>

        <button class="btn btn-danger btn-full" id="btn-confirm-attack"
                ${!S.target || totalCost === 0 || left < 0 ? 'disabled' : ''}>
          ⚔️ ATTAQUER !
        </button>
      </div>
    </div>`;
}

function renderLogEntry(e) {
  let msg = '';
  const d = e.data || {};
  switch (e.event_type) {
    case 'attack':
      msg = `<span class="log-actor">${escHtml(d.attacker)}</span> attaque <span class="log-actor">${escHtml(d.defender)}</span> — ${d.monsters?.map(m=>m.count+'×'+m.type).join(', ')} → ${d.lives_lost} dégât(s), ${d.killed} tué(s), +${d.gold_earned}💰`;
      break;
    case 'upgrade':
      msg = `<span class="log-actor">${escHtml(d.player)}</span> améliore sa tour : ${d.tower_name} (niv. ${d.to})`;
      break;
    case 'elimination':
      msg = `💀 <span class="log-actor">${escHtml(d.name)}</span> est éliminé !`;
      break;
    case 'game_over':
      msg = `🏆 <span class="log-actor">${escHtml(d.winner)}</span> remporte la partie !`;
      break;
    case 'join':
      msg = `<span class="log-actor">${escHtml(d.name)}</span> a rejoint la partie`;
      break;
    case 'skip':
      msg = `⏩ Tour passé (timeout)`;
      break;
    default:
      msg = e.event_type;
  }
  return `<div class="log-entry ${e.event_type}" data-id="${e.id}">
    ${e.turn_number ? `<span style="color:var(--muted)">T${e.turn_number} </span>` : ''}${msg}
  </div>`;
}

function renderWinner(gs) {
  stopPolling();
  const winner = gs.players.find(p => p.id === gs.game.winner_id);
  const col    = winner ? CFG.PLAYER_COLORS[winner.turn_order % 4] : '#fff';
  document.getElementById('app').innerHTML = `
    <div class="header">
      <div class="header-title">GEEK TOWER</div>
    </div>
    <div class="winner-screen">
      <div class="winner-crown">👑</div>
      <div class="winner-name" style="color:${col}">${escHtml(winner?.name || 'Personne')}</div>
      <div class="winner-sub">a conquis toutes les tours !</div>
      <div class="game-log" style="width:100%;margin-top:16px">
        <h2>CLASSEMENT FINAL</h2>
        ${gs.players.sort((a,b) => b.lives - a.lives).map((p,i) => {
          const c = CFG.PLAYER_COLORS[p.turn_order % 4];
          return `<div class="log-entry" style="border-color:${c}">
            ${i===0?'🥇':i===1?'🥈':i===2?'🥉':'💀'} <span style="color:${c}">${escHtml(p.name)}</span>
            — ${p.lives} vie(s), niv. ${p.tower_level}
          </div>`;
        }).join('')}
      </div>
      <button class="btn btn-primary btn-full" id="btn-new-game">Nouvelle partie</button>
    </div>`;
  document.getElementById('btn-new-game')?.addEventListener('click', () => {
    clearSession(); renderHome();
  });
}

// ── Event handlers ────────────────────────────────────────────────────────────
async function handleCreate() {
  const name = (document.getElementById('inp-name')?.value || S.name).trim();
  if (!name) { toast('Entre ton pseudo !'); return; }
  try {
    const d = await api('POST', '/api/games', { player_name: name });
    saveSession(d.game_id, d.player_id, d.player_token, name);
    await loadGame(d.game_id);
  } catch (e) { toast('Erreur : ' + e.message); }
}

async function handleJoin() {
  const name = (document.getElementById('inp-name')?.value || S.name).trim();
  const code = document.getElementById('inp-code')?.value.trim().toUpperCase();
  if (!name) { toast('Entre ton pseudo !'); return; }
  if (!code || code.length < 4) { toast('Entre un code de 4 lettres !'); return; }
  try {
    const d = await api('POST', `/api/games/${code}/join`, { player_name: name });
    saveSession(d.game_id, d.player_id, d.player_token, name);
    await loadGame(d.game_id);
  } catch (e) { toast('Erreur : ' + e.message); }
}

async function handleStart() {
  try {
    const gs = await api('POST', `/api/games/${S.gameId}/start`);
    S.gs = gs;
    renderGame(gs);
    startPolling();
  } catch (e) { toast('Erreur : ' + e.message); }
}

function bindActionButtons(me, gs) {
  document.getElementById('btn-attack')?.addEventListener('click', () => {
    S.modal   = true;
    S.target  = null;
    S.counts  = { goblin: 0, orc: 0, dragon: 0 };
    renderGame(gs); // re-render with modal
  });

  document.getElementById('btn-upgrade')?.addEventListener('click', async () => {
    try {
      const gs2 = await api('POST', `/api/games/${S.gameId}/action`, { action: 'upgrade' });
      S.gs    = gs2;
      S.modal = false;
      renderGame(gs2);
      toast('Tour améliorée !');
    } catch (e) { toast('Erreur : ' + e.message); }
  });
}

function bindModalButtons(gs) {
  document.getElementById('btn-modal-close')?.addEventListener('click', () => {
    S.modal = false; renderGame(gs);
  });
  document.getElementById('modal-overlay')?.addEventListener('click', e => {
    if (e.target.id === 'modal-overlay') { S.modal = false; renderGame(gs); }
  });

  document.querySelectorAll('.target-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      S.target = btn.dataset.target;
      renderGame(gs);
    });
  });

  document.querySelectorAll('.counter-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const type  = btn.dataset.type;
      const delta = parseInt(btn.dataset.delta);
      const me    = gs.players.find(p => p.id === S.playerId);
      let totalCost = 0;
      for (const [t, cnt] of Object.entries(S.counts)) totalCost += CFG.MONSTERS[t].cost * cnt;
      const newCount = Math.max(0, S.counts[type] + delta);
      const newCost  = totalCost - CFG.MONSTERS[type].cost * S.counts[type] + CFG.MONSTERS[type].cost * newCount;
      if (delta > 0 && newCost > (me?.gold || 0)) { toast('Pas assez d\'or !'); return; }
      S.counts[type] = newCount;
      renderGame(gs);
    });
  });

  document.getElementById('btn-confirm-attack')?.addEventListener('click', async () => {
    if (!S.target) { toast('Choisis une cible !'); return; }
    const monsters = Object.entries(S.counts)
      .filter(([,cnt]) => cnt > 0)
      .map(([type, count]) => ({ type, count }));
    if (!monsters.length) { toast('Choisis des monstres !'); return; }
    try {
      const gs2 = await api('POST', `/api/games/${S.gameId}/action`, {
        action: 'attack', target_player_id: S.target, monsters,
      });
      S.gs    = gs2;
      S.modal = false;
      renderGame(gs2);
      const c = gs2.combat;
      toast(`Attaque : ${c.killed.length} tué(s), ${c.lives_lost} dégât(s) !`);
    } catch (e) { toast('Erreur : ' + e.message); }
  });
}

// ── Polling ───────────────────────────────────────────────────────────────────
function startPolling() {
  stopPolling();
  S.pollTimer = setInterval(pollGame, 10_000);
}

function stopPolling() {
  if (S.pollTimer) { clearInterval(S.pollTimer); S.pollTimer = null; }
}

async function pollGame() {
  if (!S.gameId) return;
  try {
    const gs = await api('GET', `/api/games/${S.gameId}`);
    const wasMyTurn = S.gs?.is_my_turn;
    S.gs = gs;

    // Notify if it just became our turn
    if (!wasMyTurn && gs.is_my_turn) {
      toast('⚔️ C\'est ton tour !');
      if (Notification.permission === 'granted') {
        new Notification('⚔️ Geek Tower', { body: 'C\'est ton tour !' });
      }
    }

    if (S.screen === 'game')  renderGame(gs);
    if (S.screen === 'lobby') renderLobby(gs);
    if (gs.game.status === 'active' && S.screen === 'lobby') {
      renderGame(gs); startPolling();
    }
  } catch (_) { /* ignore network errors during poll */ }
}

// ── Load existing game ────────────────────────────────────────────────────────
async function loadGame(gameId) {
  try {
    const gs = await api('GET', `/api/games/${gameId}`);
    S.gs = gs;
    if (gs.game.status === 'waiting') {
      renderLobby(gs);
      startPolling();
    } else {
      renderGame(gs);
      startPolling();
    }
  } catch (e) {
    toast('Partie introuvable, démarrage…');
    clearSession();
    renderHome();
  }
}

// ── Utils ─────────────────────────────────────────────────────────────────────
function escHtml(s) {
  return String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

// ── Init ──────────────────────────────────────────────────────────────────────
async function init() {
  // Request notification permission (best-effort)
  if ('Notification' in window && Notification.permission === 'default') {
    Notification.requestPermission().catch(() => {});
  }

  // Register service worker
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }

  // Resume session if exists
  if (S.gameId && S.token) {
    await loadGame(S.gameId);
  } else {
    renderHome();
  }
}

init();
