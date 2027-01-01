'use strict';

const { oversToBalls, ballsToOvers } = require('./db');

const VALID_FORMATS = ['Test', 'ODI', 'T20I'];

function round(val, digits = 2) {
  if (!Number.isFinite(val)) return 0;
  const f = 10 ** digits;
  return Math.round(val * f) / f;
}

function buildFilterClauses({ format, season, role, team, q } = {}, alias = { p: 'p', m: 'm', t: 't' }) {
  const where = [];
  const params = [];

  if (format && format !== 'ALL' && VALID_FORMATS.includes(format)) {
    where.push(`${alias.m}.format = ?`);
    params.push(format);
  }
  if (season && season !== 'ALL' && /^\d{4}$/.test(String(season))) {
    where.push(`${alias.m}.season = ?`);
    params.push(Number(season));
  }
  if (role && role !== 'ALL') {
    where.push(`${alias.p}.role = ?`);
    params.push(role);
  }
  if (team && team !== 'ALL') {
    where.push(`${alias.t}.code = ?`);
    params.push(String(team).toUpperCase());
  }
  if (q && String(q).trim()) {
    where.push(`LOWER(${alias.p}.name) LIKE ?`);
    params.push(`%${String(q).trim().toLowerCase()}%`);
  }
  return { where, params };
}

function aggregateRows(rows) {
  let matches = 0;
  let innings = 0;
  let notOuts = 0;
  let runs = 0;
  let ballsFaced = 0;
  let fours = 0;
  let sixes = 0;
  let highScore = 0;
  let highScoreNotOut = false;
  let fifties = 0;
  let hundreds = 0;
  let bowlInnings = 0;
  let ballsBowled = 0;
  let runsConceded = 0;
  let wickets = 0;
  let maidens = 0;
  let bestWkts = 0;
  let bestRuns = 999;
  let threeWktHauls = 0;
  let fiveWktHauls = 0;
  let catches = 0;

  for (const r of rows) {
    matches++;
    catches += r.catches || 0;
    if (r.did_bat) {
      innings++;
      if (r.not_out) notOuts++;
      const sc = r.runs_scored || 0;
      runs += sc;
      ballsFaced += r.balls_faced || 0;
      fours += r.fours || 0;
      sixes += r.sixes || 0;
      if (sc > highScore || (sc === highScore && r.not_out && !highScoreNotOut)) {
        highScore = sc;
        highScoreNotOut = Boolean(r.not_out);
      }
      if (sc >= 100) hundreds++;
      else if (sc >= 50) fifties++;
    }
    if (r.did_bowl) {
      bowlInnings++;
      ballsBowled += oversToBalls(r.overs_bowled || 0);
      runsConceded += r.runs_conceded || 0;
      const w = r.wickets || 0;
      wickets += w;
      maidens += r.maidens || 0;
      if (w > bestWkts || (w === bestWkts && w > 0 && r.runs_conceded < bestRuns)) {
        bestWkts = w;
        bestRuns = r.runs_conceded;
      }
      if (w >= 5) fiveWktHauls++;
      else if (w >= 3) threeWktHauls++;
    }
  }

  const dismissals = innings - notOuts;
  const batAvg = dismissals > 0 ? runs / dismissals : runs;
  const strikeRate = ballsFaced > 0 ? (runs / ballsFaced) * 100 : 0;
  const boundaryRuns = fours * 4 + sixes * 6;
  const boundaryPct = runs > 0 ? (boundaryRuns / runs) * 100 : 0;
  const oversDecimal = ballsBowled / 6;
  const economy = oversDecimal > 0 ? runsConceded / oversDecimal : 0;
  const bowlAvg = wickets > 0 ? runsConceded / wickets : 0;
  const bowlSr = wickets > 0 ? ballsBowled / wickets : 0;

  return {
    matches,
    batting: {
      innings,
      notOuts,
      runs,
      ballsFaced,
      average: round(batAvg, 2),
      strikeRate: round(strikeRate, 2),
      highScore,
      highScoreDisplay: innings > 0 ? `${highScore}${highScoreNotOut ? '*' : ''}` : '-',
      fours,
      sixes,
      boundaryPct: round(boundaryPct, 1),
      fifties,
      hundreds,
    },
    bowling: {
      innings: bowlInnings,
      overs: ballsToOvers(ballsBowled),
      balls: ballsBowled,
      runsConceded,
      wickets,
      maidens,
      economy: round(economy, 2),
      average: round(bowlAvg, 2),
      strikeRate: round(bowlSr, 1),
      bestFigures: bestWkts > 0 ? `${bestWkts}/${bestRuns}` : '-',
      threeWktHauls,
      fiveWktHauls,
    },
    catches,
  };
}

/**
 * Form index (0 - 100) based on the player's last 5 appearances.
 * Weights recent innings higher and adapts to batting vs bowling roles.
 */
function computeFormScore(recentRows, role) {
  if (!recentRows.length) return 0;
  const slice = recentRows.slice(-5);
  let weightedSum = 0;
  let totalWeight = 0;

  slice.forEach((r, idx) => {
    const weight = idx + 1;
    let batScore = 0;
    let bowlScore = 0;
    if (r.did_bat) {
      const sr = r.balls_faced > 0 ? (r.runs_scored / r.balls_faced) * 100 : 0;
      const runPart = Math.min(82, (r.runs_scored / (r.format === 'T20I' ? 52 : r.format === 'ODI' ? 68 : 78)) * 68);
      const srPart = Math.min(20, (sr / (r.format === 'T20I' ? 145 : r.format === 'ODI' ? 105 : 62)) * 16);
      batScore = Math.min(100, runPart + srPart);
    }
    if (r.did_bowl) {
      const balls = oversToBalls(r.overs_bowled || 0);
      const econ = balls > 0 ? (r.runs_conceded / (balls / 6)) : 10;
      const wktPart = Math.min(72, (r.wickets || 0) * 26);
      const targetEcon = r.format === 'T20I' ? 7.2 : r.format === 'ODI' ? 5.0 : 3.0;
      const econPart = Math.max(0, Math.min(28, (targetEcon / Math.max(econ, 1)) * 19));
      bowlScore = Math.min(100, wktPart + econPart);
    }

    let matchScore;
    if (role === 'Bowler') {
      matchScore = bowlScore > 0 ? bowlScore : batScore * 0.6;
    } else if (role === 'All-Rounder') {
      matchScore = Math.min(100, batScore * 0.58 + bowlScore * 0.58);
    } else {
      matchScore = batScore;
    }
    weightedSum += matchScore * weight;
    totalWeight += weight;
  });

  return Math.round(weightedSum / totalWeight);
}

function getPlayersLeaderboard(db, filters = {}) {
  const playerWhere = [];
  const playerParams = [];
  if (filters.role && filters.role !== 'ALL') {
    playerWhere.push('p.role = ?');
    playerParams.push(filters.role);
  }
  if (filters.team && filters.team !== 'ALL') {
    playerWhere.push('t.code = ?');
    playerParams.push(String(filters.team).toUpperCase());
  }
  if (filters.q && String(filters.q).trim()) {
    playerWhere.push('LOWER(p.name) LIKE ?');
    playerParams.push(`%${String(filters.q).trim().toLowerCase()}%`);
  }

  const playersSql = `
    SELECT p.*, t.name AS team_name, t.code AS team_code, t.color AS team_color
    FROM players p
    JOIN teams t ON t.id = p.team_id
    ${playerWhere.length ? `WHERE ${playerWhere.join(' AND ')}` : ''}
    ORDER BY p.name ASC
  `;
  const players = db.prepare(playersSql).all(...playerParams);

  const matchWhere = [];
  const matchParams = [];
  if (filters.format && filters.format !== 'ALL' && VALID_FORMATS.includes(filters.format)) {
    matchWhere.push('m.format = ?');
    matchParams.push(filters.format);
  }
  if (filters.season && filters.season !== 'ALL' && /^\d{4}$/.test(String(filters.season))) {
    matchWhere.push('m.season = ?');
    matchParams.push(Number(filters.season));
  }

  const statsSql = `
    SELECT s.*, m.match_date, m.format, m.season
    FROM player_match_stats s
    JOIN matches m ON m.id = s.match_id
    ${matchWhere.length ? `WHERE ${matchWhere.join(' AND ')}` : ''}
    ORDER BY m.match_date ASC, m.id ASC
  `;
  const allStats = db.prepare(statsSql).all(...matchParams);
  const byPlayer = new Map();
  for (const row of allStats) {
    if (!byPlayer.has(row.player_id)) byPlayer.set(row.player_id, []);
    byPlayer.get(row.player_id).push(row);
  }

  const results = players.map((p) => {
    const rows = byPlayer.get(p.id) || [];
    const agg = aggregateRows(rows);
    const recent = rows.slice(-6);
    const formScore = computeFormScore(rows, p.role);
    const formTrend = recent.map((r) => ({
      date: r.match_date,
      format: r.format,
      runs: r.runs_scored,
      wickets: r.wickets,
      notOut: Boolean(r.not_out),
      value: p.role === 'Bowler' ? r.wickets : r.runs_scored,
    }));

    return {
      id: p.id,
      name: p.name,
      role: p.role,
      battingStyle: p.batting_style,
      bowlingStyle: p.bowling_style,
      jerseyNumber: p.jersey_number,
      debutYear: p.debut_year,
      bio: p.bio,
      team: { id: p.team_id, name: p.team_name, code: p.team_code, color: p.team_color },
      ...agg,
      formScore,
      formTrend,
    };
  });

  const sortKey = filters.sort || 'runs';
  const sorters = {
    runs: (a, b) => b.batting.runs - a.batting.runs,
    average: (a, b) => b.batting.average - a.batting.average,
    strikeRate: (a, b) => b.batting.strikeRate - a.batting.strikeRate,
    wickets: (a, b) => b.bowling.wickets - a.bowling.wickets,
    economy: (a, b) => (a.bowling.balls > 0 ? a.bowling.economy : 99) - (b.bowling.balls > 0 ? b.bowling.economy : 99),
    form: (a, b) => b.formScore - a.formScore,
    matches: (a, b) => b.matches - a.matches,
    name: (a, b) => a.name.localeCompare(b.name),
  };
  results.sort(sorters[sortKey] || sorters.runs);
  return results;
}

function getOverviewData(db, filters = {}) {
  const players = getPlayersLeaderboard(db, { format: filters.format, season: filters.season });
  const matchWhere = [];
  const matchParams = [];
  if (filters.format && filters.format !== 'ALL' && VALID_FORMATS.includes(filters.format)) {
    matchWhere.push('m.format = ?');
    matchParams.push(filters.format);
  }
  if (filters.season && filters.season !== 'ALL' && /^\d{4}$/.test(String(filters.season))) {
    matchWhere.push('m.season = ?');
    matchParams.push(Number(filters.season));
  }

  const matches = db.prepare(`
    SELECT m.*, ta.code AS team_a_code, ta.name AS team_a_name, ta.color AS team_a_color,
           tb.code AS team_b_code, tb.name AS team_b_name, tb.color AS team_b_color,
           tw.code AS winner_code
    FROM matches m
    JOIN teams ta ON ta.id = m.team_a_id
    JOIN teams tb ON tb.id = m.team_b_id
    LEFT JOIN teams tw ON tw.id = m.winner_team_id
    ${matchWhere.length ? `WHERE ${matchWhere.join(' AND ')}` : ''}
    ORDER BY m.match_date DESC, m.id DESC
  `).all(...matchParams);

  const seasons = db.prepare('SELECT DISTINCT season FROM matches ORDER BY season ASC').all().map((r) => r.season);
  const teams = db.prepare('SELECT * FROM teams ORDER BY name ASC').all();

  const totalRuns = players.reduce((s, p) => s + p.batting.runs, 0);
  const totalWickets = players.reduce((s, p) => s + p.bowling.wickets, 0);
  const totalSixes = players.reduce((s, p) => s + p.batting.sixes, 0);
  const totalFours = players.reduce((s, p) => s + p.batting.fours, 0);
  const totalHundreds = players.reduce((s, p) => s + p.batting.hundreds, 0);

  const formatBreakdown = db.prepare(`
    SELECT m.format, COUNT(DISTINCT m.id) AS matches,
           COALESCE(SUM(s.runs_scored), 0) AS runs,
           COALESCE(SUM(s.wickets), 0) AS wickets,
           COALESCE(SUM(s.sixes), 0) AS sixes
    FROM matches m
    LEFT JOIN player_match_stats s ON s.match_id = m.id
    ${filters.season && filters.season !== 'ALL' && /^\d{4}$/.test(String(filters.season)) ? 'WHERE m.season = ?' : ''}
    GROUP BY m.format
    ORDER BY CASE m.format WHEN 'Test' THEN 1 WHEN 'ODI' THEN 2 ELSE 3 END
  `).all(...(filters.season && filters.season !== 'ALL' && /^\d{4}$/.test(String(filters.season)) ? [Number(filters.season)] : []));

  const seasonSummary = db.prepare(`
    SELECT m.season, COUNT(DISTINCT m.id) AS matches,
           COALESCE(SUM(s.runs_scored), 0) AS runs,
           COALESCE(SUM(s.wickets), 0) AS wickets
    FROM matches m
    LEFT JOIN player_match_stats s ON s.match_id = m.id
    ${filters.format && filters.format !== 'ALL' && VALID_FORMATS.includes(filters.format) ? 'WHERE m.format = ?' : ''}
    GROUP BY m.season
    ORDER BY m.season ASC
  `).all(...(filters.format && filters.format !== 'ALL' && VALID_FORMATS.includes(filters.format) ? [filters.format] : []));

  const topBatters = [...players]
    .filter((p) => p.batting.innings > 0)
    .sort((a, b) => b.batting.runs - a.batting.runs)
    .slice(0, 6);

  const topBowlers = [...players]
    .filter((p) => p.bowling.wickets > 0)
    .sort((a, b) => b.bowling.wickets - a.bowling.wickets || a.bowling.economy - b.bowling.economy)
    .slice(0, 6);

  const formLeaders = [...players]
    .filter((p) => p.matches >= 2)
    .sort((a, b) => b.formScore - a.formScore)
    .slice(0, 5);

  const scatterPlayers = players
    .filter((p) => p.batting.innings >= 2 && p.role !== 'Bowler')
    .map((p) => ({
      id: p.id,
      name: p.name,
      teamCode: p.team.code,
      color: p.team.color,
      role: p.role,
      average: p.batting.average,
      strikeRate: p.batting.strikeRate,
      runs: p.batting.runs,
    }));

  const recentMatches = matches.slice(0, 6);
  const topPerfStmt = db.prepare(`
    SELECT p.name, s.runs_scored, s.balls_faced, s.not_out, s.wickets, s.runs_conceded, t.code AS team_code
    FROM player_match_stats s
    JOIN players p ON p.id = s.player_id
    JOIN teams t ON t.id = p.team_id
    WHERE s.match_id = ?
    ORDER BY (s.runs_scored + s.wickets * 24) DESC
    LIMIT 1
  `);
  const enrichedMatches = recentMatches.map((m) => ({
    id: m.id,
    date: m.match_date,
    format: m.format,
    venue: m.venue,
    season: m.season,
    teamA: { code: m.team_a_code, name: m.team_a_name, color: m.team_a_color },
    teamB: { code: m.team_b_code, name: m.team_b_name, color: m.team_b_color },
    winnerCode: m.winner_code,
    resultSummary: m.result_summary,
    starPerformer: topPerfStmt.get(m.id) || null,
  }));

  return {
    kpis: {
      totalPlayers: players.length,
      totalMatches: matches.length,
      totalRuns,
      totalWickets,
      totalSixes,
      totalFours,
      totalHundreds,
    },
    seasons,
    teams,
    formatBreakdown,
    seasonSummary,
    topBatters,
    topBowlers,
    formLeaders,
    scatterPlayers,
    recentMatches: enrichedMatches,
  };
}

function getPlayerProfile(db, playerId, filters = {}) {
  const player = db.prepare(`
    SELECT p.*, t.name AS team_name, t.code AS team_code, t.color AS team_color
    FROM players p
    JOIN teams t ON t.id = p.team_id
    WHERE p.id = ?
  `).get(playerId);

  if (!player) return null;

  const allRows = db.prepare(`
    SELECT s.*, m.match_date, m.format, m.venue, m.season, m.result_summary,
           ot.code AS opponent_code, ot.name AS opponent_name, ot.color AS opponent_color
    FROM player_match_stats s
    JOIN matches m ON m.id = s.match_id
    JOIN teams ot ON ot.id = s.opponent_team_id
    WHERE s.player_id = ?
    ORDER BY m.match_date ASC, m.id ASC
  `).all(playerId);

  const filteredRows = allRows.filter((r) => {
    if (filters.format && filters.format !== 'ALL' && VALID_FORMATS.includes(filters.format) && r.format !== filters.format) {
      return false;
    }
    if (filters.season && filters.season !== 'ALL' && /^\d{4}$/.test(String(filters.season)) && r.season !== Number(filters.season)) {
      return false;
    }
    return true;
  });

  const summary = aggregateRows(filteredRows);
  const careerSummary = aggregateRows(allRows);
  const formScore = computeFormScore(filteredRows.length ? filteredRows : allRows, player.role);

  // Format splits (always across all formats for comparison)
  const formatSplits = VALID_FORMATS.map((fmt) => ({
    format: fmt,
    ...aggregateRows(allRows.filter((r) => r.format === fmt)),
  }));

  // Opponent splits (respecting current filters)
  const oppMap = new Map();
  for (const r of filteredRows) {
    if (!oppMap.has(r.opponent_code)) {
      oppMap.set(r.opponent_code, { code: r.opponent_code, name: r.opponent_name, color: r.opponent_color, rows: [] });
    }
    oppMap.get(r.opponent_code).rows.push(r);
  }
  const opponentSplits = [...oppMap.values()]
    .map((entry) => ({
      opponentCode: entry.code,
      opponentName: entry.name,
      color: entry.color,
      ...aggregateRows(entry.rows),
    }))
    .sort((a, b) => (player.role === 'Bowler' ? b.bowling.wickets - a.bowling.wickets : b.batting.runs - a.batting.runs));

  // Season trend
  const seasonMap = new Map();
  for (const r of allRows) {
    if (filters.format && filters.format !== 'ALL' && VALID_FORMATS.includes(filters.format) && r.format !== filters.format) continue;
    if (!seasonMap.has(r.season)) seasonMap.set(r.season, []);
    seasonMap.get(r.season).push(r);
  }
  const seasonTrend = [...seasonMap.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([season, rows]) => {
      const a = aggregateRows(rows);
      return {
        season,
        matches: a.matches,
        runs: a.batting.runs,
        batAvg: a.batting.average,
        strikeRate: a.batting.strikeRate,
        wickets: a.bowling.wickets,
        economy: a.bowling.economy,
      };
    });

  // Rolling innings form timeline (last 16 appearances)
  const formSeries = filteredRows.slice(-18).map((r, i, arr) => {
    const window = arr.slice(Math.max(0, i - 2), i + 1);
    const rollingRuns = round(window.reduce((s, x) => s + x.runs_scored, 0) / window.length, 1);
    const rollingWkts = round(window.reduce((s, x) => s + x.wickets, 0) / window.length, 2);
    const sr = r.balls_faced > 0 ? round((r.runs_scored / r.balls_faced) * 100, 1) : 0;
    const balls = oversToBalls(r.overs_bowled || 0);
    const econ = balls > 0 ? round(r.runs_conceded / (balls / 6), 2) : 0;
    return {
      statId: r.id,
      matchId: r.match_id,
      date: r.match_date,
      format: r.format,
      venue: r.venue,
      opponent: r.opponent_code,
      runs: r.runs_scored,
      balls: r.balls_faced,
      fours: r.fours,
      sixes: r.sixes,
      notOut: Boolean(r.not_out),
      didBat: Boolean(r.did_bat),
      strikeRate: sr,
      overs: r.overs_bowled,
      runsConceded: r.runs_conceded,
      wickets: r.wickets,
      didBowl: Boolean(r.did_bowl),
      economy: econ,
      rollingRuns,
      rollingWkts,
      resultSummary: r.result_summary,
    };
  });

  // Normalized radar metrics (0-100) for profile visualization
  const radar = computeRadarMetrics(summary, player.role);

  // Direct matchups involving this player
  const matchupsAsBatter = db.prepare(`
    SELECT b.*, p.name AS opponent_name, t.code AS opponent_team
    FROM batter_vs_bowler b
    JOIN players p ON p.id = b.bowler_id
    JOIN teams t ON t.id = p.team_id
    WHERE b.batter_id = ?
    ${filters.format && filters.format !== 'ALL' && VALID_FORMATS.includes(filters.format) ? 'AND b.format = ?' : ''}
    ORDER BY b.runs DESC
    LIMIT 8
  `).all(...(filters.format && filters.format !== 'ALL' && VALID_FORMATS.includes(filters.format) ? [playerId, filters.format] : [playerId]));

  const matchupsAsBowler = db.prepare(`
    SELECT b.*, p.name AS opponent_name, t.code AS opponent_team
    FROM batter_vs_bowler b
    JOIN players p ON p.id = b.batter_id
    JOIN teams t ON t.id = p.team_id
    WHERE b.bowler_id = ?
    ${filters.format && filters.format !== 'ALL' && VALID_FORMATS.includes(filters.format) ? 'AND b.format = ?' : ''}
    ORDER BY b.dismissals DESC, b.runs ASC
    LIMIT 8
  `).all(...(filters.format && filters.format !== 'ALL' && VALID_FORMATS.includes(filters.format) ? [playerId, filters.format] : [playerId]));

  return {
    player: {
      id: player.id,
      name: player.name,
      role: player.role,
      battingStyle: player.batting_style,
      bowlingStyle: player.bowling_style,
      jerseyNumber: player.jersey_number,
      debutYear: player.debut_year,
      active: Boolean(player.active),
      bio: player.bio,
      team: { id: player.team_id, name: player.team_name, code: player.team_code, color: player.team_color },
    },
    filters: { format: filters.format || 'ALL', season: filters.season || 'ALL' },
    summary,
    careerSummary,
    formScore,
    radar,
    formatSplits,
    opponentSplits,
    seasonTrend,
    formSeries,
    recentMatches: [...formSeries].reverse(),
    matchups: {
      asBatter: formatMatchupRows(matchupsAsBatter),
      asBowler: formatMatchupRows(matchupsAsBowler),
    },
  };
}

function computeRadarMetrics(summary, role) {
  const clamp100 = (v) => Math.max(0, Math.min(100, Math.round(v)));
  const avgScore = clamp100((summary.batting.average / 60) * 100);
  const srScore = clamp100((summary.batting.strikeRate / 160) * 100);
  const boundaryScore = clamp100((summary.batting.boundaryPct / 70) * 100);
  const consistencyScore = clamp100(
    summary.batting.innings > 0
      ? (((summary.batting.fifties + summary.batting.hundreds * 1.6) / summary.batting.innings) * 145)
      : 0
  );
  const wicketRate = summary.bowling.innings > 0 ? summary.bowling.wickets / summary.bowling.innings : 0;
  const wicketScore = clamp100((wicketRate / 2.6) * 100);
  const economyScore = summary.bowling.balls > 0 ? clamp100(((9.0 - summary.bowling.economy) / 6.2) * 100) : 0;

  if (role === 'Bowler') {
    return [
      { label: 'Wicket Threat', value: wicketScore },
      { label: 'Economy', value: economyScore },
      { label: 'Strike Rate', value: summary.bowling.strikeRate > 0 ? clamp100(((58 - summary.bowling.strikeRate) / 42) * 100) : 0 },
      { label: 'Avg Control', value: summary.bowling.average > 0 ? clamp100(((45 - summary.bowling.average) / 30) * 100) : 0 },
      { label: 'Lower-Order Bat', value: clamp100((summary.batting.runs / 180) * 100) },
      { label: 'Impact Hauls', value: clamp100(summary.bowling.innings > 0 ? ((summary.bowling.threeWktHauls + summary.bowling.fiveWktHauls * 2) / summary.bowling.innings) * 130 : 0) },
    ];
  }

  return [
    { label: 'Batting Avg', value: avgScore },
    { label: 'Strike Rate', value: srScore },
    { label: 'Power Hitting', value: boundaryScore },
    { label: 'Consistency', value: consistencyScore },
    { label: 'Volume', value: clamp100((summary.batting.runs / Math.max(400, summary.matches * 55)) * 100) },
    { label: 'Bowling Impact', value: summary.bowling.wickets > 0 ? clamp100((wicketScore + economyScore) / 2) : 15 },
  ];
}

function formatMatchupRows(rows) {
  return rows.map((r) => ({
    id: r.id,
    batterId: r.batter_id,
    bowlerId: r.bowler_id,
    opponentName: r.opponent_name,
    opponentTeam: r.opponent_team,
    format: r.format,
    innings: r.innings,
    runs: r.runs,
    balls: r.balls,
    dismissals: r.dismissals,
    fours: r.fours,
    sixes: r.sixes,
    dots: r.dots,
    average: r.dismissals > 0 ? round(r.runs / r.dismissals, 1) : r.runs,
    strikeRate: r.balls > 0 ? round((r.runs / r.balls) * 100, 1) : 0,
    dotPct: r.balls > 0 ? round((r.dots / r.balls) * 100, 1) : 0,
    economy: r.balls > 0 ? round(r.runs / (r.balls / 6), 2) : 0,
  }));
}

function comparePlayers(db, idA, idB, filters = {}) {
  const profileA = getPlayerProfile(db, idA, filters);
  const profileB = getPlayerProfile(db, idB, filters);
  if (!profileA || !profileB) return null;

  // Build aligned radar using shared axes depending on whether both are bowlers
  const bothBowlers = profileA.player.role === 'Bowler' && profileB.player.role === 'Bowler';
  const radarAxes = bothBowlers ? 'bowling' : 'batting';
  const computeSharedRadar = (summary) => {
    const clamp100 = (v) => Math.max(0, Math.min(100, Math.round(v)));
    if (bothBowlers) {
      const wr = summary.bowling.innings > 0 ? summary.bowling.wickets / summary.bowling.innings : 0;
      return [
        { label: 'Wickets/Inn', value: clamp100((wr / 2.6) * 100) },
        { label: 'Economy', value: summary.bowling.balls > 0 ? clamp100(((9.0 - summary.bowling.economy) / 6.2) * 100) : 0 },
        { label: 'Bowl SR', value: summary.bowling.strikeRate > 0 ? clamp100(((58 - summary.bowling.strikeRate) / 42) * 100) : 0 },
        { label: 'Bowl Avg', value: summary.bowling.average > 0 ? clamp100(((45 - summary.bowling.average) / 30) * 100) : 0 },
        { label: '3+/5+ Hauls', value: clamp100(summary.bowling.innings > 0 ? ((summary.bowling.threeWktHauls + summary.bowling.fiveWktHauls * 2) / summary.bowling.innings) * 130 : 0) },
        { label: 'Bat Utility', value: clamp100((summary.batting.runs / 180) * 100) },
      ];
    }
    const wr = summary.bowling.innings > 0 ? summary.bowling.wickets / summary.bowling.innings : 0;
    return [
      { label: 'Batting Avg', value: clamp100((summary.batting.average / 60) * 100) },
      { label: 'Strike Rate', value: clamp100((summary.batting.strikeRate / 160) * 100) },
      { label: 'Boundary %', value: clamp100((summary.batting.boundaryPct / 70) * 100) },
      { label: '50s/100s Rate', value: clamp100(summary.batting.innings > 0 ? (((summary.batting.fifties + summary.batting.hundreds * 1.6) / summary.batting.innings) * 145) : 0) },
      { label: 'Run Output', value: clamp100((summary.batting.runs / Math.max(400, Math.max(summary.matches, 1) * 55)) * 100) },
      { label: 'Bowl Threat', value: summary.bowling.wickets > 0 ? clamp100((wr / 2.2) * 100) : 12 },
    ];
  };

  // Direct batter-vs-bowler H2H (either direction)
  const fmtClause = filters.format && filters.format !== 'ALL' && VALID_FORMATS.includes(filters.format)
    ? 'AND b.format = ?'
    : '';
  const fmtArgs = fmtClause ? [filters.format] : [];

  const aBatVsBBowl = db.prepare(`
    SELECT b.*, bat.name AS batter_name, bowl.name AS bowler_name
    FROM batter_vs_bowler b
    JOIN players bat ON bat.id = b.batter_id
    JOIN players bowl ON bowl.id = b.bowler_id
    WHERE b.batter_id = ? AND b.bowler_id = ? ${fmtClause}
    ORDER BY CASE b.format WHEN 'Test' THEN 1 WHEN 'ODI' THEN 2 ELSE 3 END
  `).all(idA, idB, ...fmtArgs);

  const bBatVsABowl = db.prepare(`
    SELECT b.*, bat.name AS batter_name, bowl.name AS bowler_name
    FROM batter_vs_bowler b
    JOIN players bat ON bat.id = b.batter_id
    JOIN players bowl ON bowl.id = b.bowler_id
    WHERE b.batter_id = ? AND b.bowler_id = ? ${fmtClause}
    ORDER BY CASE b.format WHEN 'Test' THEN 1 WHEN 'ODI' THEN 2 ELSE 3 END
  `).all(idB, idA, ...fmtArgs);

  // Align seasons for dual line comparison
  const seasonSet = new Set([
    ...profileA.seasonTrend.map((s) => s.season),
    ...profileB.seasonTrend.map((s) => s.season),
  ]);
  const seasons = [...seasonSet].sort((a, b) => a - b);
  const mapA = new Map(profileA.seasonTrend.map((s) => [s.season, s]));
  const mapB = new Map(profileB.seasonTrend.map((s) => [s.season, s]));
  const seasonComparison = seasons.map((season) => ({
    season,
    a: mapA.get(season) || { runs: 0, batAvg: 0, strikeRate: 0, wickets: 0, economy: 0 },
    b: mapB.get(season) || { runs: 0, batAvg: 0, strikeRate: 0, wickets: 0, economy: 0 },
  }));

  // Compute simple edge verdict
  let scoreA = 0;
  let scoreB = 0;
  if (bothBowlers) {
    if (profileA.summary.bowling.wickets > profileB.summary.bowling.wickets) scoreA++; else if (profileB.summary.bowling.wickets > profileA.summary.bowling.wickets) scoreB++;
    if (profileA.summary.bowling.economy > 0 && (profileB.summary.bowling.economy === 0 || profileA.summary.bowling.economy < profileB.summary.bowling.economy)) scoreA++; else scoreB++;
    if (profileA.formScore > profileB.formScore) scoreA++; else if (profileB.formScore > profileA.formScore) scoreB++;
  } else {
    if (profileA.summary.batting.average > profileB.summary.batting.average) scoreA++; else if (profileB.summary.batting.average > profileA.summary.batting.average) scoreB++;
    if (profileA.summary.batting.strikeRate > profileB.summary.batting.strikeRate) scoreA++; else if (profileB.summary.batting.strikeRate > profileA.summary.batting.strikeRate) scoreB++;
    if (profileA.formScore > profileB.formScore) scoreA++; else if (profileB.formScore > profileA.formScore) scoreB++;
  }

  return {
    filters: { format: filters.format || 'ALL', season: filters.season || 'ALL' },
    mode: radarAxes,
    playerA: {
      ...profileA.player,
      summary: profileA.summary,
      formScore: profileA.formScore,
      formatSplits: profileA.formatSplits,
      radar: computeSharedRadar(profileA.summary),
    },
    playerB: {
      ...profileB.player,
      summary: profileB.summary,
      formScore: profileB.formScore,
      formatSplits: profileB.formatSplits,
      radar: computeSharedRadar(profileB.summary),
    },
    seasonComparison,
    directMatchups: [
      ...aBatVsBBowl.map((r) => ({
        batterName: r.batter_name,
        bowlerName: r.bowler_name,
        format: r.format,
        innings: r.innings,
        runs: r.runs,
        balls: r.balls,
        dismissals: r.dismissals,
        fours: r.fours,
        sixes: r.sixes,
        dots: r.dots,
        average: r.dismissals > 0 ? round(r.runs / r.dismissals, 1) : r.runs,
        strikeRate: r.balls > 0 ? round((r.runs / r.balls) * 100, 1) : 0,
        dotPct: r.balls > 0 ? round((r.dots / r.balls) * 100, 1) : 0,
      })),
      ...bBatVsABowl.map((r) => ({
        batterName: r.batter_name,
        bowlerName: r.bowler_name,
        format: r.format,
        innings: r.innings,
        runs: r.runs,
        balls: r.balls,
        dismissals: r.dismissals,
        fours: r.fours,
        sixes: r.sixes,
        dots: r.dots,
        average: r.dismissals > 0 ? round(r.runs / r.dismissals, 1) : r.runs,
        strikeRate: r.balls > 0 ? round((r.runs / r.balls) * 100, 1) : 0,
        dotPct: r.balls > 0 ? round((r.dots / r.balls) * 100, 1) : 0,
      })),
    ],
    verdict: {
      edgeScoreA: scoreA,
      edgeScoreB: scoreB,
      leader: scoreA === scoreB ? 'Even' : scoreA > scoreB ? profileA.player.name : profileB.player.name,
    },
  };
}

function getMatchups(db, { batterId, bowlerId, format } = {}) {
  const where = [];
  const params = [];
  if (batterId) {
    where.push('b.batter_id = ?');
    params.push(Number(batterId));
  }
  if (bowlerId) {
    where.push('b.bowler_id = ?');
    params.push(Number(bowlerId));
  }
  if (format && format !== 'ALL' && VALID_FORMATS.includes(format)) {
    where.push('b.format = ?');
    params.push(format);
  }

  const rows = db.prepare(`
    SELECT b.*,
           bat.name AS batter_name, bt.code AS batter_team, bt.color AS batter_color,
           bowl.name AS bowler_name, bwt.code AS bowler_team, bwt.color AS bowler_color
    FROM batter_vs_bowler b
    JOIN players bat ON bat.id = b.batter_id
    JOIN teams bt ON bt.id = bat.team_id
    JOIN players bowl ON bowl.id = b.bowler_id
    JOIN teams bwt ON bwt.id = bowl.team_id
    ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
    ORDER BY b.runs DESC, b.dismissals DESC
    LIMIT 60
  `).all(...params);

  return rows.map((r) => ({
    id: r.id,
    batter: { id: r.batter_id, name: r.batter_name, team: r.batter_team, color: r.batter_color },
    bowler: { id: r.bowler_id, name: r.bowler_name, team: r.bowler_team, color: r.bowler_color },
    format: r.format,
    innings: r.innings,
    runs: r.runs,
    balls: r.balls,
    dismissals: r.dismissals,
    fours: r.fours,
    sixes: r.sixes,
    dots: r.dots,
    average: r.dismissals > 0 ? round(r.runs / r.dismissals, 1) : r.runs,
    strikeRate: r.balls > 0 ? round((r.runs / r.balls) * 100, 1) : 0,
    dotPct: r.balls > 0 ? round((r.dots / r.balls) * 100, 1) : 0,
    economy: r.balls > 0 ? round(r.runs / (r.balls / 6), 2) : 0,
    dominance:
      r.dismissals >= 3 && (r.balls > 0 ? (r.runs / r.balls) * 100 : 0) < 95
        ? 'Bowler Edge'
        : (r.balls > 0 ? (r.runs / r.balls) * 100 : 0) >= 130 && r.dismissals <= 2
          ? 'Batter Edge'
          : 'Balanced',
  }));
}

module.exports = {
  VALID_FORMATS,
  round,
  buildFilterClauses,
  aggregateRows,
  computeFormScore,
  getPlayersLeaderboard,
  getOverviewData,
  getPlayerProfile,
  comparePlayers,
  getMatchups,
};
