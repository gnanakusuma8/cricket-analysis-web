'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const DATA_DIR = path.join(__dirname, '..', 'data');
const DB_PATH = process.env.CREASEIQ_DB_PATH || path.join(DATA_DIR, 'creaseiq.db');

let dbInstance = null;

function ensureDir(dirPath) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

function getDb() {
  if (dbInstance) return dbInstance;
  if (DB_PATH !== ':memory:') {
    ensureDir(path.dirname(DB_PATH));
  }
  const db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  initSchema(db);
  dbInstance = db;
  return db;
}

function closeDb() {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}

function initSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS teams (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT UNIQUE NOT NULL,
      code TEXT UNIQUE NOT NULL,
      color TEXT NOT NULL DEFAULT '#10b981'
    );

    CREATE TABLE IF NOT EXISTS players (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      team_id INTEGER NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('Batter', 'Bowler', 'All-Rounder', 'Wicketkeeper')),
      batting_style TEXT NOT NULL,
      bowling_style TEXT DEFAULT 'None',
      jersey_number INTEGER,
      debut_year INTEGER NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      bio TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE RESTRICT
    );

    CREATE TABLE IF NOT EXISTS matches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      match_date TEXT NOT NULL,
      format TEXT NOT NULL CHECK(format IN ('Test', 'ODI', 'T20I')),
      venue TEXT NOT NULL,
      season INTEGER NOT NULL,
      team_a_id INTEGER NOT NULL,
      team_b_id INTEGER NOT NULL,
      winner_team_id INTEGER,
      result_summary TEXT NOT NULL,
      FOREIGN KEY (team_a_id) REFERENCES teams(id),
      FOREIGN KEY (team_b_id) REFERENCES teams(id),
      FOREIGN KEY (winner_team_id) REFERENCES teams(id)
    );

    CREATE TABLE IF NOT EXISTS player_match_stats (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      player_id INTEGER NOT NULL,
      match_id INTEGER NOT NULL,
      opponent_team_id INTEGER NOT NULL,
      runs_scored INTEGER NOT NULL DEFAULT 0,
      balls_faced INTEGER NOT NULL DEFAULT 0,
      fours INTEGER NOT NULL DEFAULT 0,
      sixes INTEGER NOT NULL DEFAULT 0,
      not_out INTEGER NOT NULL DEFAULT 0,
      did_bat INTEGER NOT NULL DEFAULT 1,
      overs_bowled REAL NOT NULL DEFAULT 0,
      runs_conceded INTEGER NOT NULL DEFAULT 0,
      wickets INTEGER NOT NULL DEFAULT 0,
      maidens INTEGER NOT NULL DEFAULT 0,
      did_bowl INTEGER NOT NULL DEFAULT 0,
      catches INTEGER NOT NULL DEFAULT 0,
      UNIQUE(player_id, match_id),
      FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE CASCADE,
      FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE,
      FOREIGN KEY (opponent_team_id) REFERENCES teams(id)
    );

    CREATE TABLE IF NOT EXISTS batter_vs_bowler (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      batter_id INTEGER NOT NULL,
      bowler_id INTEGER NOT NULL,
      format TEXT NOT NULL CHECK(format IN ('Test', 'ODI', 'T20I')),
      innings INTEGER NOT NULL DEFAULT 0,
      runs INTEGER NOT NULL DEFAULT 0,
      balls INTEGER NOT NULL DEFAULT 0,
      dismissals INTEGER NOT NULL DEFAULT 0,
      fours INTEGER NOT NULL DEFAULT 0,
      sixes INTEGER NOT NULL DEFAULT 0,
      dots INTEGER NOT NULL DEFAULT 0,
      UNIQUE(batter_id, bowler_id, format),
      FOREIGN KEY (batter_id) REFERENCES players(id) ON DELETE CASCADE,
      FOREIGN KEY (bowler_id) REFERENCES players(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_stats_player ON player_match_stats(player_id);
    CREATE INDEX IF NOT EXISTS idx_stats_match ON player_match_stats(match_id);
    CREATE INDEX IF NOT EXISTS idx_matches_format_season ON matches(format, season);
    CREATE INDEX IF NOT EXISTS idx_bvb_batter ON batter_vs_bowler(batter_id);
    CREATE INDEX IF NOT EXISTS idx_bvb_bowler ON batter_vs_bowler(bowler_id);
  `);
}

function resetSchema(db) {
  db.exec(`
    DROP TABLE IF EXISTS batter_vs_bowler;
    DROP TABLE IF EXISTS player_match_stats;
    DROP TABLE IF EXISTS matches;
    DROP TABLE IF EXISTS players;
    DROP TABLE IF EXISTS teams;
  `);
  initSchema(db);
}

/** Convert cricket overs notation (e.g. 9.4 = 9 overs 4 balls) to decimal overs. */
function oversToDecimal(overs) {
  const whole = Math.floor(overs);
  const balls = Math.round((overs - whole) * 10);
  return whole + balls / 6;
}

/** Convert decimal overs back to cricket overs notation (e.g. 9.667 -> 9.4). */
function ballsToOvers(totalBalls) {
  const overs = Math.floor(totalBalls / 6);
  const balls = totalBalls % 6;
  return `${overs}.${balls}`;
}

function oversToBalls(overs) {
  const whole = Math.floor(overs);
  const rem = Math.round((overs - whole) * 10);
  return whole * 6 + Math.min(rem, 5);
}

module.exports = {
  DB_PATH,
  getDb,
  closeDb,
  initSchema,
  resetSchema,
  oversToDecimal,
  oversToBalls,
  ballsToOvers,
};
