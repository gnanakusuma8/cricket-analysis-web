'use strict';

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');

// Isolate test database in temp dir
const testDbPath = path.join(os.tmpdir(), `creaseiq-test-${Date.now()}.db`);
process.env.CREASEIQ_DB_PATH = testDbPath;

const { createServer } = require('../server/index');
const { closeDb } = require('../server/db');

let server;
let baseUrl;

before(async () => {
  server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  closeDb();
  for (const suffix of ['', '-wal', '-shm']) {
    const f = `${testDbPath}${suffix}`;
    if (fs.existsSync(f)) fs.unlinkSync(f);
  }
});

describe('CreaseIQ REST API', () => {
  test('GET /api/health returns seeded counts', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.status, 'ok');
    assert.equal(body.counts.teams, 8);
    assert.equal(body.counts.players, 20);
    assert.ok(body.counts.matches >= 40);
    assert.ok(body.counts.stats >= 150);
    assert.ok(body.counts.matchups >= 50);
  });

  test('GET /api/overview supports format and season filters', async () => {
    const allRes = await fetch(`${baseUrl}/api/overview`);
    const allData = await allRes.json();
    assert.equal(allRes.status, 200);
    assert.ok(allData.topBatters.length > 0);
    assert.ok(allData.topBowlers.length > 0);
    assert.ok(allData.formLeaders.length > 0);

    const t20Res = await fetch(`${baseUrl}/api/overview?format=T20I&season=2024`);
    const t20Data = await t20Res.json();
    assert.equal(t20Res.status, 200);
    assert.ok(t20Data.kpis.totalMatches < allData.kpis.totalMatches);
  });

  test('GET /api/players filters by role, team, and search query', async () => {
    const res = await fetch(`${baseUrl}/api/players?role=Bowler&team=IND&sort=wickets`);
    const data = await res.json();
    assert.equal(res.status, 200);
    assert.ok(data.players.length >= 1);
    assert.ok(data.players.every((p) => p.role === 'Bowler' && p.team.code === 'IND'));
  });

  test('GET /api/players/:id returns profile, formSeries, formatSplits, and radar', async () => {
    const listRes = await fetch(`${baseUrl}/api/players`);
    const { players } = await listRes.json();
    const id = players[0].id;

    const res = await fetch(`${baseUrl}/api/players/${id}?format=ALL`);
    const profile = await res.json();
    assert.equal(res.status, 200);
    assert.equal(profile.player.id, id);
    assert.equal(profile.formatSplits.length, 3);
    assert.equal(profile.radar.length, 6);
    assert.ok(profile.formSeries.length > 0);
    assert.ok(profile.formScore >= 0 && profile.formScore <= 100);
  });

  test('GET /api/compare compares two players with radar and season comparison', async () => {
    const listRes = await fetch(`${baseUrl}/api/players`);
    const { players } = await listRes.json();
    const a = players.find((p) => p.role === 'Batter');
    const b = players.find((p) => p.role === 'Batter' && p.id !== a.id);

    const res = await fetch(`${baseUrl}/api/compare?playerA=${a.id}&playerB=${b.id}`);
    const cmp = await res.json();
    assert.equal(res.status, 200);
    assert.equal(cmp.playerA.id, a.id);
    assert.equal(cmp.playerB.id, b.id);
    assert.equal(cmp.playerA.radar.length, 6);
    assert.ok(cmp.seasonComparison.length > 0);
    assert.ok(['Even', a.name, b.name].includes(cmp.verdict.leader));
  });

  test('GET /api/matchups returns batter-vs-bowler analytics', async () => {
    const res = await fetch(`${baseUrl}/api/matchups?format=ODI`);
    const data = await res.json();
    assert.equal(res.status, 200);
    assert.ok(data.matchups.length > 0);
    assert.ok(data.matchups.every((m) => m.format === 'ODI'));
  });

  test('Full CRUD flow: create player -> log stat -> verify -> delete stat -> delete player', async () => {
    const teamsRes = await fetch(`${baseUrl}/api/teams`);
    const { teams } = await teamsRes.json();

    // 1. Create player
    const createRes = await fetch(`${baseUrl}/api/players`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Test Rookie',
        teamId: teams[0].id,
        role: 'Batter',
        battingStyle: 'Left-hand bat',
        jerseyNumber: 99,
        debutYear: 2026,
      }),
    });
    assert.equal(createRes.status, 201);
    const created = await createRes.json();
    const playerId = created.id;

    // 2. Log stat
    const statRes = await fetch(`${baseUrl}/api/stats`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        playerId,
        format: 'T20I',
        opponentTeamId: teams[1].id,
        matchDate: '2026-07-01',
        venue: 'Test Oval',
        runsScored: 82,
        ballsFaced: 46,
        fours: 8,
        sixes: 4,
        notOut: true,
      }),
    });
    assert.equal(statRes.status, 201);
    const stat = await statRes.json();

    // 3. Verify updated stats
    const profRes = await fetch(`${baseUrl}/api/players/${playerId}`);
    const prof = await profRes.json();
    assert.equal(prof.summary.batting.runs, 82);
    assert.equal(prof.summary.batting.notOuts, 1);

    // 4. Delete stat
    const delStatRes = await fetch(`${baseUrl}/api/stats/${stat.statId}`, { method: 'DELETE' });
    assert.equal(delStatRes.status, 200);

    // 5. Delete player
    const delPlayerRes = await fetch(`${baseUrl}/api/players/${playerId}`, { method: 'DELETE' });
    assert.equal(delPlayerRes.status, 200);
  });

  test('Static SPA index.html is served', async () => {
    const res = await fetch(`${baseUrl}/`);
    assert.equal(res.status, 200);
    const html = await res.text();
    assert.ok(html.includes('CreaseIQ'));
  });
});
