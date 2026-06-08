# Geek Tower — contexte projet pour Claude

## Description

Jeu de tower defense asynchrone multijoueur (2–4 joueurs). Chaque joueur joue un tour par jour max. Stack : Node.js 20 / Express / SQLite (`better-sqlite3`) / Vanilla JS frontend.

## Lancer en local

```bash
source ~/.nvm/nvm.sh && nvm use 20   # Node 24 est incompatible avec better-sqlite3 v9
npm install
node server.js                        # port 3000 par défaut
```

`better-sqlite3` compile des bindings natifs — `npm rebuild better-sqlite3` si nécessaire après changement de version Node.

## Architecture

```
server.js        — routes Express (REST API + SPA fallback)
game-engine.js   — logique de jeu (combat, tours, conditions de victoire)
db.js            — connexion SQLite + création des tables au démarrage
public/          — frontend SPA (Vanilla JS, CSS pixel art, PWA)
  app.js
  index.html
  style.css
  sw.js          — Service Worker (PWA offline)
  manifest.json
```

## Base de données

Trois tables SQLite créées automatiquement au démarrage dans `./data/geektower.db` (ou `$DATA_DIR`) :

- `games` — état de la partie (statut, tour courant, gagnant)
- `players` — joueurs (vies, or, niveau de tour, token d'auth)
- `events` — journal de tous les événements (attaques, upgrades, éliminations)

## API

Toutes les routes sont sous `/api/games`. L'authentification se fait via le header `X-Player-Token`.
Actions jouables : `upgrade` (améliorer sa tour) et `attack` (envoyer des monstres sur un adversaire).

## Règles métier clés

- Tour skipé automatiquement après 24 h d'inactivité (`checkAndSkipExpiredTurn`)
- Le combat tue les monstres les plus faibles en premier (tri par PV croissants)
- La cible reçoit de l'or pour chaque monstre qu'elle tue en défense
- Un joueur à 0 vie est éliminé ; dernier survivant = victoire

## Docker

```bash
docker compose up --build   # données persistées dans le volume geektower_data
```

Node 20 dans le Dockerfile — ne pas upgrader sans vérifier la compatibilité de `better-sqlite3`.
