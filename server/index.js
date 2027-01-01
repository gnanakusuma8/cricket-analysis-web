'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { URL } = require('node:url');

const { getDb, closeDb } = require('./db');
const { seedDatabase } = require('./seed');
const {
  VALID_FORMATS,
  getPlayersLeaderboard,
  getOverviewData,
  getPlayerProfile,
  comparePlayers,
  getMatchups,
} = require('./analytics');

const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const PORT = Number(process.env.PORT || 3000);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function sendError(res, status, message) {
  sendJson(res, status, { error: message });
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > 1024 * 1024) {
        reject(new Error('Request body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf-8');
        resolve(text ? JSON.parse(text) : {});
      } catch {
        reject(new Error('Invalid JSON payload'));
      }
    });
    req.on('error', reject);
  });
}

function serveStatic(req, res, pathname) {
  let relPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const safePath = path.normalize(relPath).replace(/^(\.\.[/\\])+/, '');
  let filePath = path.join(PUBLIC_DIR, safePath);

  if (!filePath.startsWith(PUBLIC_DIR)) {
    sendError(res, 403, 'Forbidden');
    return;
  }
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    // SPA fallback for client routes
    filePath = path.join(PUBLIC_DIR, 'index.html');
  }
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  try {
    const data = fs.readFileSync(filePath);
    res.writeHead(200, { 'Content-Type': contentType });
    res.end(data);
  } catch {
    sendError(res, 404, 'Not found');
  }
}

function handleApi(db, req, res, urlObj) {
  const { pathname, searchParams } = urlObj;
  const method = req.method;

  if (method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    });
    res.end();
    return true;
  }

  // Health & DB stats
  if (method === 'GET' && pathname === '/api/health') {
    const counts = {
      teams: db.prepare('SELECT COUNT(*) AS c FROM teams').get().c,
      players: db.prepare('SELECT COUNT(*) AS c FROM players').get().c,
      matches: db.prepare('SELECT COUNT(*) AS c FROM matches').get().c,
      stats: db.prepare('SELECT COUNT(*) AS c FROM player_match_stats').get().c,
      matchups: db.prepare('SELECT COUNT(*) AS c FROM batter_vs_bowler').get().c,
    };
    sendJson(res, 200, { status: 'ok', engine: 'node:sqlite', counts });
    return true;
  }

  // Teams
  if (method === 'GET' && pathname === '/api/teams') {
    const teams = db.prepare(`
      SELECT t.*, COUNT(p.id) AS player_count
      FROM teams t
      LEFT JOIN players p ON p.team_id = t.id
      GROUP BY t.id
      ORDER BY t.name ASC
    `).all();
    sendJson(res, 200, { teams });
    return true;
  }

  // Overview dashboard
  if (method === 'GET' && pathname === '/api/overview') {
    const data = getOverviewData(db, {
      format: searchParams.get('format') || 'ALL',
      season: searchParams.get('season') || 'ALL',
    });
    sendJson(res, 200, data);
    return true;
  }

  // Players list
  if (method === 'GET' && pathname === '/api/players') {
    const players = getPlayersLeaderboard(db, {
      format: searchParams.get('format') || 'ALL',
      season: searchParams.get('season') || 'ALL',
      role: searchParams.get('role') || 'ALL',
      team: searchParams.get('team') || 'ALL',
      q: searchParams.get('q') || '',
      sort: searchParams.get('sort') || 'runs',
    });
    sendJson(res, 200, { players, total: players.length });
    return true;
  }

  // Create player
  if (method === 'POST' && pathname === '/api/players') {
    readJsonBody(req)
      .then((body) => {
        const name = String(body.name || '').trim();
        const role = String(body.role || 'Batter');
        const teamId = Number(body.teamId);
        const battingStyle = String(body.battingStyle || 'Right-hand bat').trim();
        const bowlingStyle = String(body.bowlingStyle || 'None').trim();
        const jerseyNumber = body.jerseyNumber !== undefined && body.jerseyNumber !== '' ? Number(body.jerseyNumber) : null;
        const debutYear = Number(body.debutYear || new Date().getFullYear());
        const bio = String(body.bio || '').trim();

        if (!name || name.length < 2) {
          sendError(res, 400, 'Player name is required (min 2 characters).');
          return;
        }
        if (!['Batter', 'Bowler', 'All-Rounder', 'Wicketkeeper'].includes(role)) {
          sendError(res, 400, 'Invalid role. Must be Batter, Bowler, All-Rounder, or Wicketkeeper.');
          return;
        }
        const teamExists = db.prepare('SELECT id FROM teams WHERE id = ?').get(teamId);
        if (!teamExists) {
          sendError(res, 400, 'Valid teamId is required.');
          return;
        }
        const info = db.prepare(`
          INSERT INTO players (name, team_id, role, batting_style, bowling_style, jersey_number, debut_year, active, bio)
          VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)
        `).run(name, teamId, role, battingStyle, bowlingStyle, jerseyNumber, debutYear, bio);

        const created = getPlayerProfile(db, Number(info.lastInsertRowid));
        sendJson(res, 201, { message: 'Player created', player: created.player, id: created.player.id });
      })
      .catch((err) => sendError(res, 400, err.message));
    return true;
  }

  // Player profile by id
  const playerMatch = pathname.match(/^\/api\/players\/(\d+)$/);
  if (playerMatch) {
    const id = Number(playerMatch[1]);
    if (method === 'GET') {
      const profile = getPlayerProfile(db, id, {
        format: searchParams.get('format') || 'ALL',
        season: searchParams.get('season') || 'ALL',
      });
      if (!profile) {
        sendError(res, 404, 'Player not found.');
        return true;
      }
      sendJson(res, 200, profile);
      return true;
    }
    if (method === 'PUT') {
      readJsonBody(req)
        .then((body) => {
          const existing = db.prepare('SELECT * FROM players WHERE id = ?').get(id);
          if (!existing) {
            sendError(res, 404, 'Player not found.');
            return;
          }
          const name = body.name !== undefined ? String(body.name).trim() : existing.name;
          const role = body.role !== undefined ? String(body.role) : existing.role;
          const teamId = body.teamId !== undefined ? Number(body.teamId) : existing.team_id;
          const battingStyle = body.battingStyle !== undefined ? String(body.battingStyle).trim() : existing.batting_style;
          const bowlingStyle = body.bowlingStyle !== undefined ? String(body.bowlingStyle).trim() : existing.bowling_style;
          const jerseyNumber = body.jerseyNumber !== undefined ? Number(body.jerseyNumber) : existing.jersey_number;
          const debutYear = body.debutYear !== undefined ? Number(body.debutYear) : existing.debut_year;
          const bio = body.bio !== undefined ? String(body.bio).trim() : existing.bio;

          db.prepare(`
            UPDATE players
            SET name = ?, team_id = ?, role = ?, batting_style = ?, bowling_style = ?, jersey_number = ?, debut_year = ?, bio = ?
            WHERE id = ?
          `).run(name, teamId, role, battingStyle, bowlingStyle, jerseyNumber, debutYear, bio, id);

          sendJson(res, 200, { message: 'Player updated', player: getPlayerProfile(db, id).player });
        })
        .catch((err) => sendError(res, 400, err.message));
      return true;
    }
    if (method === 'DELETE') {
      const info = db.prepare('DELETE FROM players WHERE id = ?').run(id);
      if (info.changes === 0) {
        sendError(res, 404, 'Player not found.');
        return true;
      }
      sendJson(res, 200, { message: 'Player deleted', id });
      return true;
    }
  }

  // Head-to-head player comparison
  if (method === 'GET' && pathname === '/api/compare') {
    const playerA = Number(searchParams.get('playerA'));
    const playerB = Number(searchParams.get('playerB'));
    if (!playerA || !playerB) {
      sendError(res, 400, 'Both playerA and playerB query parameters are required.');
      return true;
    }
    const comparison = comparePlayers(db, playerA, playerB, {
      format: searchParams.get('format') || 'ALL',
      season: searchParams.get('season') || 'ALL',
    });
    if (!comparison) {
      sendError(res, 404, 'One or both players were not found.');
      return true;
    }
    sendJson(res, 200, comparison);
    return true;
  }

  // Direct batter vs bowler matchups
  if (method === 'GET' && pathname === '/api/matchups') {
    const matchups = getMatchups(db, {
      batterId: searchParams.get('batterId'),
      bowlerId: searchParams.get('bowlerId'),
      format: searchParams.get('format') || 'ALL',
    });
    sendJson(res, 200, { matchups, total: matchups.length });
    return true;
  }

  if (method === 'POST' && pathname === '/api/matchups') {
    readJsonBody(req)
      .then((body) => {
        const batterId = Number(body.batterId);
        const bowlerId = Number(body.bowlerId);
        const format = String(body.format || 'T20I');
        if (!batterId || !bowlerId || batterId === bowlerId) {
          sendError(res, 400, 'Valid distinct batterId and bowlerId are required.');
          return;
        }
        if (!VALID_FORMATS.includes(format)) {
          sendError(res, 400, 'Format must be Test, ODI, or T20I.');
          return;
        }
        const innings = Math.max(1, Number(body.innings || 1));
        const runs = Math.max(0, Number(body.runs || 0));
        const balls = Math.max(1, Number(body.balls || 1));
        const dismissals = Math.max(0, Number(body.dismissals || 0));
        const fours = Math.max(0, Number(body.fours || 0));
        const sixes = Math.max(0, Number(body.sixes || 0));
        const dots = Math.max(0, Math.min(balls, Number(body.dots || 0)));

        db.prepare(`
          INSERT INTO batter_vs_bowler (batter_id, bowler_id, format, innings, runs, balls, dismissals, fours, sixes, dots)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(batter_id, bowler_id, format) DO UPDATE SET
            innings = innings + excluded.innings,
            runs = runs + excluded.runs,
            balls = balls + excluded.balls,
            dismissals = dismissals + excluded.dismissals,
            fours = fours + excluded.fours,
            sixes = sixes + excluded.sixes,
            dots = dots + excluded.dots
        `).run(batterId, bowlerId, format, innings, runs, balls, dismissals, fours, sixes, dots);

        sendJson(res, 201, { message: 'Matchup recorded' });
      })
      .catch((err) => sendError(res, 400, err.message));
    return true;
  }

  // Matches list
  if (method === 'GET' && pathname === '/api/matches') {
    const where = [];
    const params = [];
    const fmt = searchParams.get('format');
    const season = searchParams.get('season');
    if (fmt && fmt !== 'ALL' && VALID_FORMATS.includes(fmt)) {
      where.push('m.format = ?');
      params.push(fmt);
    }
    if (season && season !== 'ALL' && /^\d{4}$/.test(season)) {
      where.push('m.season = ?');
      params.push(Number(season));
    }
    const matches = db.prepare(`
      SELECT m.*, ta.code AS team_a_code, ta.name AS team_a_name,
             tb.code AS team_b_code, tb.name AS team_b_name, tw.code AS winner_code
      FROM matches m
      JOIN teams ta ON ta.id = m.team_a_id
      JOIN teams tb ON tb.id = m.team_b_id
      LEFT JOIN teams tw ON tw.id = m.winner_team_id
      ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY m.match_date DESC, m.id DESC
    `).all(...params);
    sendJson(res, 200, { matches, total: matches.length });
    return true;
  }

  // Create a match
  if (method === 'POST' && pathname === '/api/matches') {
    readJsonBody(req)
      .then((body) => {
        const matchDate = String(body.matchDate || '').trim();
        const format = String(body.format || 'T20I');
        const venue = String(body.venue || 'Neutral Ground').trim();
        const teamAId = Number(body.teamAId);
        const teamBId = Number(body.teamBId);
        const winnerTeamId = body.winnerTeamId ? Number(body.winnerTeamId) : null;
        const resultSummary = String(body.resultSummary || 'Result pending').trim();

        if (!/^\d{4}-\d{2}-\d{2}$/.test(matchDate)) {
          sendError(res, 400, 'matchDate must be YYYY-MM-DD.');
          return;
        }
        if (!VALID_FORMATS.includes(format)) {
          sendError(res, 400, 'format must be Test, ODI, or T20I.');
          return;
        }
        if (!teamAId || !teamBId || teamAId === teamBId) {
          sendError(res, 400, 'Valid distinct teamAId and teamBId are required.');
          return;
        }
        const season = Number(matchDate.slice(0, 4));
        const info = db.prepare(`
          INSERT INTO matches (match_date, format, venue, season, team_a_id, team_b_id, winner_team_id, result_summary)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `).run(matchDate, format, venue, season, teamAId, teamBId, winnerTeamId, resultSummary);

        sendJson(res, 201, { message: 'Match created', id: Number(info.lastInsertRowid) });
      })
      .catch((err) => sendError(res, 400, err.message));
    return true;
  }

  // Log a player match stat (auto-creates a match if matchId not supplied)
  if (method === 'POST' && pathname === '/api/stats') {
    readJsonBody(req)
      .then((body) => {
        const playerId = Number(body.playerId);
        const player = db.prepare('SELECT id, team_id FROM players WHERE id = ?').get(playerId);
        if (!player) {
          sendError(res, 404, 'Player not found.');
          return;
        }

        let matchId = body.matchId ? Number(body.matchId) : null;
        let opponentTeamId = body.opponentTeamId ? Number(body.opponentTeamId) : null;

        if (!matchId) {
          const matchDate = String(body.matchDate || new Date().toISOString().slice(0, 10));
          const format = String(body.format || 'T20I');
          const venue = String(body.venue || 'International Venue').trim();
          if (!VALID_FORMATS.includes(format)) {
            sendError(res, 400, 'Format must be Test, ODI, or T20I.');
            return;
          }
          if (!opponentTeamId || opponentTeamId === player.team_id) {
            const fallbackOpp = db.prepare('SELECT id FROM teams WHERE id != ? LIMIT 1').get(player.team_id);
            opponentTeamId = fallbackOpp.id;
          }
          const oppTeam = db.prepare('SELECT code FROM teams WHERE id = ?').get(opponentTeamId);
          const ownTeam = db.prepare('SELECT code FROM teams WHERE id = ?').get(player.team_id);
          const season = Number(matchDate.slice(0, 4)) || 2027;
          const resultSummary = String(body.resultSummary || `${ownTeam.code} vs ${oppTeam.code} — logged innings`).trim();

          const mInfo = db.prepare(`
            INSERT INTO matches (match_date, format, venue, season, team_a_id, team_b_id, winner_team_id, result_summary)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
          `).run(matchDate, format, venue, season, player.team_id, opponentTeamId, player.team_id, resultSummary);
          matchId = Number(mInfo.lastInsertRowid);
        } else if (!opponentTeamId) {
          const m = db.prepare('SELECT team_a_id, team_b_id FROM matches WHERE id = ?').get(matchId);
          if (!m) {
            sendError(res, 404, 'Match not found.');
            return;
          }
          opponentTeamId = m.team_a_id === player.team_id ? m.team_b_id : m.team_a_id;
        }

        const didBat = body.didBat === false ? 0 : 1;
        const runs = Math.max(0, Number(body.runsScored || 0));
        const balls = Math.max(0, Number(body.ballsFaced || 0));
        const fours = Math.max(0, Number(body.fours || 0));
        const sixes = Math.max(0, Number(body.sixes || 0));
        const notOut = body.notOut ? 1 : 0;
        const didBowl = body.didBowl ? 1 : (Number(body.oversBowled || 0) > 0 ? 1 : 0);
        const overs = Math.max(0, Number(body.oversBowled || 0));
        const runsConceded = Math.max(0, Number(body.runsConceded || 0));
        const wickets = Math.max(0, Number(body.wickets || 0));
        const maidens = Math.max(0, Number(body.maidens || 0));
        const catches = Math.max(0, Number(body.catches || 0));

        const info = db.prepare(`
          INSERT INTO player_match_stats (
            player_id, match_id, opponent_team_id, runs_scored, balls_faced, fours, sixes, not_out, did_bat,
            overs_bowled, runs_conceded, wickets, maidens, did_bowl, catches
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(player_id, match_id) DO UPDATE SET
            runs_scored = excluded.runs_scored,
            balls_faced = excluded.balls_faced,
            fours = excluded.fours,
            sixes = excluded.sixes,
            not_out = excluded.not_out,
            did_bat = excluded.did_bat,
            overs_bowled = excluded.overs_bowled,
            runs_conceded = excluded.runs_conceded,
            wickets = excluded.wickets,
            maidens = excluded.maidens,
            did_bowl = excluded.did_bowl,
            catches = excluded.catches
        `).run(playerId, matchId, opponentTeamId, runs, balls, fours, sixes, notOut, didBat, overs, runsConceded, wickets, maidens, didBowl, catches);

        sendJson(res, 201, {
          message: 'Performance recorded',
          statId: Number(info.lastInsertRowid),
          matchId,
          playerId,
        });
      })
      .catch((err) => sendError(res, 400, err.message));
    return true;
  }

  // Delete stat entry
  const statMatch = pathname.match(/^\/api\/stats\/(\d+)$/);
  if (statMatch && method === 'DELETE') {
    const id = Number(statMatch[1]);
    const info = db.prepare('DELETE FROM player_match_stats WHERE id = ?').run(id);
    if (info.changes === 0) {
      sendError(res, 404, 'Stat record not found.');
      return true;
    }
    sendJson(res, 200, { message: 'Stat entry deleted', id });
    return true;
  }

  sendError(res, 404, `API endpoint not found: ${method} ${pathname}`);
  return true;
}

function createServer() {
  const db = getDb();
  const teamCount = db.prepare('SELECT COUNT(*) AS c FROM teams').get().c;
  if (teamCount === 0) {
    const seeded = seedDatabase();
    console.log('Auto-seeded CreaseIQ SQLite database:', seeded);
  }

  return http.createServer((req, res) => {
    const urlObj = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    if (urlObj.pathname.startsWith('/api/')) {
      handleApi(db, req, res, urlObj);
      return;
    }
    serveStatic(req, res, urlObj.pathname);
  });
}

if (require.main === module) {
  const server = createServer();
  server.listen(PORT, '127.0.0.1', () => {
    console.log(`CreaseIQ server running at http://localhost:${PORT}`);
  });

  const shutdown = () => {
    server.close(() => {
      closeDb();
      process.exit(0);
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

module.exports = { createServer };
