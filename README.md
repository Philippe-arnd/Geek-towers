# ⚔️ Geek Tower

> Async pixel art tower defense — jusqu'à 4 joueurs, un tour par jour.

Chaque joueur gère sa tour, dépense de l'or pour envoyer des monstres sur ses adversaires et améliore ses défenses. Le dernier joueur en vie gagne.

---

## Gameplay

### Monstres disponibles

| Monstre  | Coût (or) | PV | Dégâts (vies) | Or rapporté à la cible si tué |
|----------|-----------|----|----------------|-------------------------------|
| 👺 Goblin | 10        | 3  | 1              | 3                             |
| 🐗 Orc    | 25        | 7  | 2              | 7                             |
| 🐉 Dragon | 60        | 15 | 4              | 15                            |

### Niveaux de tour

| Niv. | Nom              | Défense | Coût d'upgrade |
|------|------------------|---------|----------------|
| 1    | Wooden Keep      | 6       | 30 or          |
| 2    | Stone Fort       | 14      | 55 or          |
| 3    | Iron Citadel     | 25      | 80 or          |
| 4    | Crystal Spire    | 40      | 110 or         |
| 5    | Golden Throne    | 60      | —              |

### Économie

| Élément           | Valeur         |
|-------------------|----------------|
| Vies de départ    | 10             |
| Or de départ      | 30             |
| Revenu par tour   | +15 or         |
| Durée d'un tour   | 24 h max       |
| Joueurs par partie| 2 – 4          |

### Combat

La défense de la tour absorbe les PV des monstres (les plus faibles en premier). Les monstres non éliminés infligent leurs dégâts en vies au défenseur. Chaque monstre tué rapporte de l'or au défenseur.

```
Attaquant envoie :  2× Goblin (PV 3) + 1× Orc (PV 7)
Défenseur niv. 2 :  défense 14

  → Goblin 1 : 14 - 3 = 11  ✓ tué  (+3 or défenseur)
  → Goblin 2 : 11 - 3 = 8   ✓ tué  (+3 or défenseur)
  → Orc      : 8  - 7 = 1   ✓ tué  (+7 or défenseur)
  → Aucun survivant → 0 vie perdue
```

---

## Lancer en local

**Prérequis :** Node.js 20 (voir `.nvmrc` ou Dockerfile)

```bash
# avec nvm
source ~/.nvm/nvm.sh && nvm use 20

npm install
node server.js
# ⚔️  Geek Tower on port 3000
```

Ouvrir [http://localhost:3000](http://localhost:3000)

## Lancer avec Docker

```bash
docker compose up --build
```

L'app est accessible sur le port défini par la variable `PORT` (défaut : 3000).

---

## API REST

| Méthode | Route                        | Description                   |
|---------|------------------------------|-------------------------------|
| POST    | `/api/games`                 | Créer une partie               |
| POST    | `/api/games/:code/join`      | Rejoindre via code à 4 lettres |
| POST    | `/api/games/:id/start`       | Démarrer la partie             |
| GET     | `/api/games/:id`             | État courant de la partie      |
| POST    | `/api/games/:id/action`      | Jouer (`upgrade` ou `attack`)  |

Authentification par header `X-Player-Token` (UUID retourné à la création/join).

---

## Stack

- **Runtime** : Node.js 20 (ESM)
- **Serveur** : Express 4
- **Base de données** : SQLite via `better-sqlite3`
- **Frontend** : Vanilla JS + CSS pixel art (`Press Start 2P`), PWA-ready
