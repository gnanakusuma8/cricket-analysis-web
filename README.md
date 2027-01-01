# CreaseIQ — Cricket Analytics Web App

A full-stack cricket analytics platform built with **Node.js**, **native SQLite (`node:sqlite`)**, a **REST API backend**, and a zero-dependency interactive **SVG analytics frontend**.

> **Note:** The pre-loaded international dataset (`server/seed.js`) is a deterministic sample analytics dataset stored locally in SQLite for demonstration and exploration. You can add players, log match performances, and delete entries live through **Data Studio** or the REST API.

## Features

- **Overview Dashboard**: KPI summary cards, interactive **Batting Average vs Strike Rate** scatter matrix, seasonal run trends, format breakdowns, top batters/bowlers, recent matches, and in-form leaders with sparklines.
- **Players & Form Leaderboard**: Search, filter by role/team/format/season, sort by runs, average, strike rate, wickets, economy, or composite **Form Index (0–100)**.
- **Player Profile & Form Trends**: Format splits (Test/ODI/T20I), innings-by-innings **form trend chart** with 3-match rolling average, 6-axis **skill radar**, season progression, opponent splits, and match log management.
- **Head-to-Head Comparison**: Side-by-side **Tale of the Tape**, overlaid **dual-player radar chart**, overlapping season trajectories, format comparison bars, and direct batter-vs-bowler clash tables.
- **Matchup Lab**: Filterable batter-vs-bowler tactical matchups showing runs, balls, dismissals, strike rate, dot-ball %, and edge classification.
- **Data Studio**: Live SQLite row counts, forms to create players and log new match performances (all charts update immediately), plus a REST API quick reference.
- **Dark / Light Mode** toggle with persistent preference.

## Architecture

```text
creaseiq/
├── data/
│   └── creaseiq.db        # Auto-created SQLite database (WAL mode)
├── public/
│   ├── index.html         # Single-page app shell
│   ├── styles.css         # Responsive dark/light analytics design system
│   └── js/
│       ├── api.js         # REST API client
│       ├── charts.js      # Handcrafted responsive SVG charts & tooltips
│       └── app.js         # Client router, views & form handlers
├── server/
│   ├── db.js              # SQLite schema & cricket overs math helpers
│   ├── seed.js            # Deterministic realistic seed script
│   ├── analytics.js       # SQL aggregations, form scoring, H2H comparison
│   └── index.js           # HTTP REST API & static SPA server
├── tests/
│   └── api.test.js        # Integration tests using node:test
└── package.json
```

## Quick Start

Requires **Node.js 22.5+** (built on Node.js 24's native `node:sqlite`, so no `npm install` or C++ build tools are required).

```bash
# Start server (auto-creates & seeds data/creaseiq.db on first run)
npm start

# Development auto-reload mode
npm run dev

# Reset & re-seed the SQLite database
npm run reset-db

# Run API integration tests
npm test
```

Then open **http://localhost:3000**.

## REST API Endpoints

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/health` | SQLite health & table row counts |
| `GET` | `/api/teams` | All teams with player counts |
| `GET` | `/api/overview?format=&season=` | Dashboard KPIs, scatter data, leaders, matches |
| `GET` | `/api/players?format=&season=&role=&team=&q=&sort=` | Filterable/sortable player stats leaderboard |
| `POST` | `/api/players` | Create a new player |
| `GET` | `/api/players/:id?format=&season=` | Player profile, form series, radar, splits |
| `PUT` | `/api/players/:id` | Update player details |
| `DELETE` | `/api/players/:id` | Delete player & cascaded stats |
| `GET` | `/api/compare?playerA=&playerB=&format=&season=` | Head-to-head comparison & direct matchups |
| `GET` | `/api/matchups?batterId=&bowlerId=&format=` | Batter-vs-bowler matchup lab |
| `POST` | `/api/matchups` | Record/upsert a batter-vs-bowler matchup |
| `GET` | `/api/matches?format=&season=` | Match fixtures list |
| `POST` | `/api/matches` | Create a match |
| `POST` | `/api/stats` | Log a player match performance |
| `DELETE` | `/api/stats/:id` | Delete a match stat record |
