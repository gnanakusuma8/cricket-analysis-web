'use strict';

const { getDb, resetSchema, closeDb } = require('./db');

// Deterministic PRNG so seeding produces identical realistic analytics every time
function createRng(seed = 42027) {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function randInt(rng, min, max) {
  return min + Math.floor(rng() * (max - min + 1));
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

const TEAMS = [
  { name: 'India', code: 'IND', color: '#3b82f6' },
  { name: 'Australia', code: 'AUS', color: '#eab308' },
  { name: 'England', code: 'ENG', color: '#ef4444' },
  { name: 'New Zealand', code: 'NZ', color: '#94a3b8' },
  { name: 'South Africa', code: 'SA', color: '#10b981' },
  { name: 'Pakistan', code: 'PAK', color: '#22c55e' },
  { name: 'Afghanistan', code: 'AFG', color: '#6366f1' },
  { name: 'West Indies', code: 'WI', color: '#f43f5e' },
];

// Each profile drives realistic stat generation across Test, ODI, and T20I
const PLAYERS = [
  {
    name: 'Virat Kohli',
    team: 'IND',
    role: 'Batter',
    batting_style: 'Right-hand bat',
    bowling_style: 'Right-arm medium',
    jersey_number: 18,
    debut_year: 2008,
    bio: 'Anchor batter known for elite chase composure, running between the wickets, and consistency across formats.',
    profile: { batMean: { Test: 46, ODI: 57, T20I: 41 }, sr: { Test: 56, ODI: 94, T20I: 136 }, bowl: 0 },
  },
  {
    name: 'Rohit Sharma',
    team: 'IND',
    role: 'Batter',
    batting_style: 'Right-hand bat',
    bowling_style: 'Right-arm offbreak',
    jersey_number: 45,
    debut_year: 2007,
    bio: 'Explosive top-order opener prized for effortless pull shots and powerplay acceleration.',
    profile: { batMean: { Test: 43, ODI: 52, T20I: 36 }, sr: { Test: 64, ODI: 108, T20I: 149 }, bowl: 0 },
  },
  {
    name: 'Shubman Gill',
    team: 'IND',
    role: 'Batter',
    batting_style: 'Right-hand bat',
    bowling_style: 'Right-arm offbreak',
    jersey_number: 77,
    debut_year: 2019,
    bio: 'Classical stroke-maker building momentum across all three formats with crisp cover drives.',
    profile: { batMean: { Test: 42, ODI: 55, T20I: 34 }, sr: { Test: 58, ODI: 100, T20I: 139 }, bowl: 0 },
  },
  {
    name: 'Suryakumar Yadav',
    team: 'IND',
    role: 'Batter',
    batting_style: 'Right-hand bat',
    bowling_style: 'Right-arm medium',
    jersey_number: 63,
    debut_year: 2021,
    bio: '360-degree white-ball innovator who dominates middle and death overs with inventive boundary hitting.',
    profile: { batMean: { Test: 22, ODI: 32, T20I: 44 }, sr: { Test: 68, ODI: 106, T20I: 169 }, bowl: 0 },
  },
  {
    name: 'Jasprit Bumrah',
    team: 'IND',
    role: 'Bowler',
    batting_style: 'Right-hand bat',
    bowling_style: 'Right-arm fast',
    jersey_number: 93,
    debut_year: 2016,
    bio: 'All-phase pace spearhead with lethal yorkers, late seam movement, and world-leading economy.',
    profile: { batMean: { Test: 9, ODI: 6, T20I: 4 }, sr: { Test: 48, ODI: 65, T20I: 80 }, bowl: 2.35, econ: { Test: 2.7, ODI: 4.5, T20I: 6.4 } },
  },
  {
    name: 'Ravindra Jadeja',
    team: 'IND',
    role: 'All-Rounder',
    batting_style: 'Left-hand bat',
    bowling_style: 'Slow left-arm orthodox',
    jersey_number: 8,
    debut_year: 2009,
    bio: 'Three-dimensional all-rounder combining tight left-arm spin, sharp lower-order runs, and electric fielding.',
    profile: { batMean: { Test: 37, ODI: 31, T20I: 22 }, sr: { Test: 59, ODI: 92, T20I: 134 }, bowl: 1.65, econ: { Test: 2.5, ODI: 4.8, T20I: 7.0 } },
  },
  {
    name: 'Steve Smith',
    team: 'AUS',
    role: 'Batter',
    batting_style: 'Right-hand bat',
    bowling_style: 'Right-arm legbreak',
    jersey_number: 49,
    debut_year: 2010,
    bio: 'Unorthodox red-ball technician with remarkable concentration and gap-finding ability in tough conditions.',
    profile: { batMean: { Test: 54, ODI: 44, T20I: 26 }, sr: { Test: 53, ODI: 89, T20I: 127 }, bowl: 0 },
  },
  {
    name: 'Travis Head',
    team: 'AUS',
    role: 'Batter',
    batting_style: 'Left-hand bat',
    bowling_style: 'Right-arm offbreak',
    jersey_number: 62,
    debut_year: 2016,
    bio: 'Aggressive left-hander known for counter-attacking innings on big tournament stages.',
    profile: { batMean: { Test: 45, ODI: 46, T20I: 39 }, sr: { Test: 72, ODI: 109, T20I: 158 }, bowl: 0.35, econ: { Test: 3.6, ODI: 5.5, T20I: 8.1 } },
  },
  {
    name: 'Pat Cummins',
    team: 'AUS',
    role: 'Bowler',
    batting_style: 'Right-hand bat',
    bowling_style: 'Right-arm fast',
    jersey_number: 30,
    debut_year: 2011,
    bio: 'Relentless seam-bowling captain hitting the hard length consistently while contributing handy lower-order runs.',
    profile: { batMean: { Test: 18, ODI: 14, T20I: 11 }, sr: { Test: 52, ODI: 78, T20I: 110 }, bowl: 2.05, econ: { Test: 2.9, ODI: 5.2, T20I: 7.4 } },
  },
  {
    name: 'Mitchell Starc',
    team: 'AUS',
    role: 'Bowler',
    batting_style: 'Left-hand bat',
    bowling_style: 'Left-arm fast',
    jersey_number: 56,
    debut_year: 2010,
    bio: 'High-pace left-arm strike bowler feared for booming inswinging yorkers with the new and old ball.',
    profile: { batMean: { Test: 16, ODI: 11, T20I: 8 }, sr: { Test: 64, ODI: 85, T20I: 102 }, bowl: 2.1, econ: { Test: 3.3, ODI: 5.3, T20I: 7.9 } },
  },
  {
    name: 'Joe Root',
    team: 'ENG',
    role: 'Batter',
    batting_style: 'Right-hand bat',
    bowling_style: 'Right-arm offbreak',
    jersey_number: 66,
    debut_year: 2012,
    bio: 'Master of tempo and placement, consistently piling up long red-ball innings and versatile ODI totals.',
    profile: { batMean: { Test: 56, ODI: 48, T20I: 30 }, sr: { Test: 58, ODI: 88, T20I: 126 }, bowl: 0.4, econ: { Test: 3.2, ODI: 5.4, T20I: 7.6 } },
  },
  {
    name: 'Ben Stokes',
    team: 'ENG',
    role: 'All-Rounder',
    batting_style: 'Left-hand bat',
    bowling_style: 'Right-arm fast-medium',
    jersey_number: 55,
    debut_year: 2011,
    bio: 'Big-match all-rounder capable of turning games with counter-punching knocks and burst seam spells.',
    profile: { batMean: { Test: 38, ODI: 39, T20I: 27 }, sr: { Test: 65, ODI: 95, T20I: 133 }, bowl: 1.35, econ: { Test: 3.4, ODI: 5.7, T20I: 8.0 } },
  },
  {
    name: 'Jos Buttler',
    team: 'ENG',
    role: 'Wicketkeeper',
    batting_style: 'Right-hand bat',
    bowling_style: 'None',
    jersey_number: 63,
    debut_year: 2011,
    bio: 'Dynamic keeper-batter excelling at powerplay domination and death-over power hitting.',
    profile: { batMean: { Test: 30, ODI: 42, T20I: 41 }, sr: { Test: 55, ODI: 117, T20I: 152 }, bowl: 0 },
  },
  {
    name: 'Kane Williamson',
    team: 'NZ',
    role: 'Batter',
    batting_style: 'Right-hand bat',
    bowling_style: 'Right-arm offbreak',
    jersey_number: 22,
    debut_year: 2010,
    bio: 'Composed tactician and late ball-player who excels in seam-friendly conditions and tense chases.',
    profile: { batMean: { Test: 53, ODI: 49, T20I: 33 }, sr: { Test: 51, ODI: 83, T20I: 124 }, bowl: 0 },
  },
  {
    name: 'Trent Boult',
    team: 'NZ',
    role: 'Bowler',
    batting_style: 'Right-hand bat',
    bowling_style: 'Left-arm fast-medium',
    jersey_number: 18,
    debut_year: 2011,
    bio: 'Swing specialist who creates early breakthroughs with hooping movement across formats.',
    profile: { batMean: { Test: 10, ODI: 7, T20I: 5 }, sr: { Test: 58, ODI: 72, T20I: 95 }, bowl: 1.95, econ: { Test: 3.0, ODI: 4.9, T20I: 7.5 } },
  },
  {
    name: 'Kagiso Rabada',
    team: 'SA',
    role: 'Bowler',
    batting_style: 'Left-hand bat',
    bowling_style: 'Right-arm fast',
    jersey_number: 25,
    debut_year: 2014,
    bio: 'Explosive strike bowler with steep bounce, express pace, and elite wickets-per-match strike rate.',
    profile: { batMean: { Test: 12, ODI: 9, T20I: 6 }, sr: { Test: 60, ODI: 75, T20I: 92 }, bowl: 2.2, econ: { Test: 3.1, ODI: 5.0, T20I: 7.8 } },
  },
  {
    name: 'Babar Azam',
    team: 'PAK',
    role: 'Batter',
    batting_style: 'Right-hand bat',
    bowling_style: 'Right-arm offbreak',
    jersey_number: 56,
    debut_year: 2015,
    bio: 'Elegant timer of the cricket ball recognized for high ODI consistency and balanced technique.',
    profile: { batMean: { Test: 43, ODI: 54, T20I: 38 }, sr: { Test: 54, ODI: 89, T20I: 130 }, bowl: 0 },
  },
  {
    name: 'Shaheen Afridi',
    team: 'PAK',
    role: 'Bowler',
    batting_style: 'Left-hand bat',
    bowling_style: 'Left-arm fast',
    jersey_number: 10,
    debut_year: 2018,
    bio: 'Tall left-arm spearhead famed for first-over wickets and sharp full deliveries swinging back in.',
    profile: { batMean: { Test: 10, ODI: 9, T20I: 7 }, sr: { Test: 60, ODI: 84, T20I: 112 }, bowl: 2.0, econ: { Test: 3.1, ODI: 5.2, T20I: 7.5 } },
  },
  {
    name: 'Rashid Khan',
    team: 'AFG',
    role: 'All-Rounder',
    batting_style: 'Right-hand bat',
    bowling_style: 'Right-arm legbreak googly',
    jersey_number: 19,
    debut_year: 2015,
    bio: 'World-class wrist-spinner with deceptive wrong-uns, relentless accuracy, and fearless finishing power.',
    profile: { batMean: { Test: 18, ODI: 21, T20I: 17 }, sr: { Test: 68, ODI: 104, T20I: 148 }, bowl: 2.25, econ: { Test: 3.0, ODI: 4.3, T20I: 6.2 } },
  },
  {
    name: 'Nicholas Pooran',
    team: 'WI',
    role: 'Wicketkeeper',
    batting_style: 'Left-hand bat',
    bowling_style: 'Right-arm offbreak',
    jersey_number: 29,
    debut_year: 2016,
    bio: 'Fearless left-handed striker renowned for towering sixes against both pace and spin.',
    profile: { batMean: { Test: 0, ODI: 39, T20I: 37 }, sr: { Test: 0, ODI: 104, T20I: 162 }, bowl: 0 },
  },
];

const VENUES = [
  'Melbourne Cricket Ground',
  'Lord\'s Cricket Ground',
  'Wankhede Stadium, Mumbai',
  'Narendra Modi Stadium, Ahmedabad',
  'Eden Gardens, Kolkata',
  'Sydney Cricket Ground',
  'The Oval, London',
  'Newlands, Cape Town',
  'Basin Reserve, Wellington',
  'Gaddafi Stadium, Lahore',
  'Kensington Oval, Barbados',
  'Dubai International Stadium',
  'M. Chinnaswamy Stadium, Bengaluru',
  'Adelaide Oval',
];

const MATCH_FIXTURES = [
  // 2022 - 2026 spread across Test, ODI, T20I
  ['2022-03-14', 'Test', 'IND', 'AUS'],
  ['2022-05-20', 'ODI', 'ENG', 'NZ'],
  ['2022-07-08', 'T20I', 'IND', 'ENG'],
  ['2022-09-11', 'T20I', 'PAK', 'AFG'],
  ['2022-10-23', 'T20I', 'IND', 'PAK'],
  ['2022-11-13', 'T20I', 'ENG', 'PAK'],
  ['2022-12-09', 'Test', 'AUS', 'SA'],
  ['2023-02-17', 'Test', 'IND', 'AUS'],
  ['2023-03-19', 'ODI', 'IND', 'AUS'],
  ['2023-06-07', 'Test', 'IND', 'AUS'],
  ['2023-06-28', 'Test', 'ENG', 'AUS'],
  ['2023-08-03', 'T20I', 'WI', 'IND'],
  ['2023-09-10', 'ODI', 'IND', 'PAK'],
  ['2023-10-15', 'ODI', 'AUS', 'SA'],
  ['2023-10-22', 'ODI', 'IND', 'NZ'],
  ['2023-10-29', 'ODI', 'ENG', 'IND'],
  ['2023-11-07', 'ODI', 'AUS', 'AFG'],
  ['2023-11-15', 'ODI', 'IND', 'NZ'],
  ['2023-11-19', 'ODI', 'IND', 'AUS'],
  ['2023-12-26', 'Test', 'SA', 'IND'],
  ['2024-02-02', 'Test', 'IND', 'ENG'],
  ['2024-03-08', 'Test', 'NZ', 'AUS'],
  ['2024-06-09', 'T20I', 'IND', 'PAK'],
  ['2024-06-20', 'T20I', 'AFG', 'IND'],
  ['2024-06-22', 'T20I', 'AUS', 'AFG'],
  ['2024-06-24', 'T20I', 'IND', 'AUS'],
  ['2024-06-27', 'T20I', 'IND', 'ENG'],
  ['2024-06-29', 'T20I', 'IND', 'SA'],
  ['2024-08-21', 'Test', 'ENG', 'WI'],
  ['2024-10-16', 'Test', 'IND', 'NZ'],
  ['2024-11-22', 'Test', 'AUS', 'IND'],
  ['2024-12-26', 'Test', 'AUS', 'IND'],
  ['2025-01-03', 'Test', 'AUS', 'IND'],
  ['2025-02-09', 'ODI', 'IND', 'ENG'],
  ['2025-02-23', 'ODI', 'IND', 'PAK'],
  ['2025-03-04', 'ODI', 'IND', 'AUS'],
  ['2025-03-09', 'ODI', 'IND', 'NZ'],
  ['2025-06-14', 'Test', 'SA', 'AUS'],
  ['2025-07-10', 'Test', 'ENG', 'IND'],
  ['2025-08-22', 'T20I', 'WI', 'AUS'],
  ['2025-09-18', 'ODI', 'ENG', 'SA'],
  ['2025-11-05', 'T20I', 'NZ', 'IND'],
  ['2025-12-12', 'Test', 'AUS', 'ENG'],
  ['2026-01-16', 'ODI', 'IND', 'SA'],
  ['2026-02-20', 'T20I', 'PAK', 'AUS'],
  ['2026-03-08', 'T20I', 'IND', 'ENG'],
  ['2026-04-12', 'ODI', 'NZ', 'SA'],
  ['2026-05-15', 'T20I', 'AFG', 'WI'],
];

function generateBatting(rng, profile, format, seasonOffset) {
  const mean = profile.batMean[format] || 0;
  if (mean === 0) return { did_bat: 0, runs: 0, balls: 0, fours: 0, sixes: 0, not_out: 0 };

  const targetSr = profile.sr[format] || 85;
  // Add subtle realistic form wave per season
  const formWave = 1 + 0.14 * Math.sin(seasonOffset * 0.6);
  const adjustedMean = mean * formWave;

  // Exponential-like distribution with occasional ducks and big scores
  const roll = rng();
  let runs;
  if (roll < 0.08) {
    runs = randInt(rng, 0, 3);
  } else if (roll < 0.25) {
    runs = randInt(rng, 4, Math.max(12, Math.round(adjustedMean * 0.55)));
  } else if (roll < 0.72) {
    runs = Math.round(adjustedMean * (0.55 + rng() * 0.95));
  } else if (roll < 0.92) {
    runs = Math.round(adjustedMean * (1.35 + rng() * 0.85));
  } else {
    runs = Math.round(adjustedMean * (1.9 + rng() * 1.1));
  }

  const maxCap = format === 'T20I' ? 118 : format === 'ODI' ? 168 : 212;
  runs = clamp(runs, 0, maxCap);

  const srVariance = 0.8 + rng() * 0.42;
  const effSr = Math.max(28, targetSr * srVariance);
  let balls = runs === 0 ? randInt(rng, 1, format === 'Test' ? 8 : 4) : Math.max(1, Math.round((runs / effSr) * 100));
  if (format === 'T20I') balls = Math.min(balls, 68);
  if (format === 'ODI') balls = Math.min(balls, 152);

  const sixRate = format === 'T20I' ? 0.055 : format === 'ODI' ? 0.025 : 0.008;
  const fourRate = format === 'T20I' ? 0.095 : format === 'ODI' ? 0.085 : 0.11;
  const sixes = Math.min(Math.floor(runs / 6), Math.round(runs * sixRate * (0.6 + rng() * 0.9)));
  const remRuns = runs - sixes * 6;
  const fours = Math.min(Math.floor(remRuns / 4), Math.round(runs * fourRate * (0.65 + rng() * 0.75)));
  const notOutChance = profile.role === 'Bowler' ? 0.25 : format === 'T20I' ? 0.22 : format === 'ODI' ? 0.16 : 0.12;
  const not_out = rng() < notOutChance ? 1 : 0;

  return { did_bat: 1, runs, balls, fours, sixes, not_out };
}

function generateBowling(rng, profile, format) {
  const wktRate = profile.bowl || 0;
  if (wktRate <= 0) return { did_bowl: 0, overs: 0, runs_conceded: 0, wickets: 0, maidens: 0 };

  const econBase = profile.econ[format] || 5.2;
  let maxOvers = format === 'T20I' ? 4 : format === 'ODI' ? 10 : 28;
  const isPartTimer = wktRate < 0.7;
  let oversWhole;
  if (format === 'T20I') {
    oversWhole = isPartTimer ? randInt(rng, 1, 2) : randInt(rng, 3, 4);
  } else if (format === 'ODI') {
    oversWhole = isPartTimer ? randInt(rng, 2, 5) : randInt(rng, 7, 10);
  } else {
    oversWhole = isPartTimer ? randInt(rng, 3, 9) : randInt(rng, 14, maxOvers);
  }
  const extraBalls = oversWhole < maxOvers && rng() < 0.3 ? randInt(rng, 1, 5) : 0;
  const overs = Number(`${oversWhole}.${extraBalls}`);
  const decimalOvers = oversWhole + extraBalls / 6;

  const econ = econBase * (0.72 + rng() * 0.56);
  const runs_conceded = Math.max(0, Math.round(decimalOvers * econ));

  const avgWkts = (wktRate * decimalOvers) / (format === 'T20I' ? 4 : format === 'ODI' ? 9.2 : 18);
  const r = rng();
  let wickets = 0;
  if (r < 0.18) wickets = 0;
  else if (r < 0.5) wickets = Math.max(1, Math.round(avgWkts * 0.7));
  else if (r < 0.82) wickets = Math.max(1, Math.round(avgWkts * 1.2));
  else wickets = Math.max(2, Math.round(avgWkts * 1.9 + 0.5));
  wickets = clamp(wickets, 0, format === 'Test' ? 7 : 5);

  const maidens = format === 'T20I' ? (rng() < 0.12 ? 1 : 0) : format === 'ODI' ? (rng() < 0.35 ? randInt(rng, 1, 2) : 0) : randInt(rng, 0, Math.max(1, Math.floor(oversWhole / 5)));
  return { did_bowl: 1, overs, runs_conceded, wickets, maidens };
}

function seedDatabase({ reset = false } = {}) {
  const db = getDb();
  if (reset) {
    resetSchema(db);
  }

  const existingTeams = db.prepare('SELECT COUNT(*) AS count FROM teams').get().count;
  if (existingTeams > 0) {
    return { skipped: true, message: 'Database already seeded. Use --reset to reseed.' };
  }

  const rng = createRng(20270101);
  const teamIds = {};
  const insertTeam = db.prepare('INSERT INTO teams (name, code, color) VALUES (?, ?, ?)');
  for (const t of TEAMS) {
    const info = insertTeam.run(t.name, t.code, t.color);
    teamIds[t.code] = Number(info.lastInsertRowid);
  }

  const playerIds = {};
  const playersByTeam = {};
  const playerProfiles = {};
  const insertPlayer = db.prepare(`
    INSERT INTO players (name, team_id, role, batting_style, bowling_style, jersey_number, debut_year, active, bio)
    VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)
  `);

  for (const p of PLAYERS) {
    const info = insertPlayer.run(
      p.name,
      teamIds[p.team],
      p.role,
      p.batting_style,
      p.bowling_style,
      p.jersey_number,
      p.debut_year,
      p.bio
    );
    const id = Number(info.lastInsertRowid);
    playerIds[p.name] = id;
    playerProfiles[id] = { ...p.profile, role: p.role, team: p.team, name: p.name };
    if (!playersByTeam[p.team]) playersByTeam[p.team] = [];
    playersByTeam[p.team].push(id);
  }

  const insertMatch = db.prepare(`
    INSERT INTO matches (match_date, format, venue, season, team_a_id, team_b_id, winner_team_id, result_summary)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertStat = db.prepare(`
    INSERT INTO player_match_stats (
      player_id, match_id, opponent_team_id, runs_scored, balls_faced, fours, sixes, not_out, did_bat,
      overs_bowled, runs_conceded, wickets, maidens, did_bowl, catches
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  let matchCount = 0;
  let statCount = 0;

  for (let i = 0; i < MATCH_FIXTURES.length; i++) {
    const [date, format, codeA, codeB] = MATCH_FIXTURES[i];
    const season = Number(date.slice(0, 4));
    const venue = VENUES[i % VENUES.length];
    const teamAId = teamIds[codeA];
    const teamBId = teamIds[codeB];
    const aWon = rng() < 0.56;
    const winnerId = aWon ? teamAId : teamBId;
    const winnerCode = aWon ? codeA : codeB;
    const resultSummary =
      format === 'Test'
        ? `${winnerCode} won by ${rng() < 0.5 ? `${randInt(rng, 45, 210)} runs` : `${randInt(rng, 3, 8)} wickets`}`
        : format === 'ODI'
          ? `${winnerCode} won by ${rng() < 0.5 ? `${randInt(rng, 12, 95)} runs` : `${randInt(rng, 2, 7)} wickets`}`
          : `${winnerCode} won by ${rng() < 0.5 ? `${randInt(rng, 6, 48)} runs` : `${randInt(rng, 2, 8)} wickets`}`;

    const mInfo = insertMatch.run(date, format, venue, season, teamAId, teamBId, winnerId, resultSummary);
    const matchId = Number(mInfo.lastInsertRowid);
    matchCount++;

    const teamRosterA = playersByTeam[codeA] || [];
    const teamRosterB = playersByTeam[codeB] || [];

    for (const pid of teamRosterA) {
      const prof = playerProfiles[pid];
      if (format === 'Test' && prof.batMean.Test === 0 && prof.bowl === 0) continue;
      const bat = generateBatting(rng, prof, format, i);
      const bowl = generateBowling(rng, prof, format);
      const catches = rng() < 0.45 ? randInt(rng, 1, 2) : 0;
      insertStat.run(
        pid, matchId, teamBId, bat.runs, bat.balls, bat.fours, bat.sixes, bat.not_out, bat.did_bat,
        bowl.overs, bowl.runs_conceded, bowl.wickets, bowl.maidens, bowl.did_bowl, catches
      );
      statCount++;
    }

    for (const pid of teamRosterB) {
      const prof = playerProfiles[pid];
      if (format === 'Test' && prof.batMean.Test === 0 && prof.bowl === 0) continue;
      const bat = generateBatting(rng, prof, format, i + 2);
      const bowl = generateBowling(rng, prof, format);
      const catches = rng() < 0.45 ? randInt(rng, 1, 2) : 0;
      insertStat.run(
        pid, matchId, teamAId, bat.runs, bat.balls, bat.fours, bat.sixes, bat.not_out, bat.did_bat,
        bowl.overs, bowl.runs_conceded, bowl.wickets, bowl.maidens, bowl.did_bowl, catches
      );
      statCount++;
    }
  }

  // Generate direct Batter vs Bowler head-to-head matchups across opposing teams
  const insertMatchup = db.prepare(`
    INSERT INTO batter_vs_bowler (batter_id, bowler_id, format, innings, runs, balls, dismissals, fours, sixes, dots)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const batters = PLAYERS.filter((p) => p.role !== 'Bowler');
  const bowlers = PLAYERS.filter((p) => p.profile.bowl >= 1.2);
  let matchupCount = 0;

  for (const bat of batters) {
    for (const bowl of bowlers) {
      if (bat.team === bowl.team) continue;
      for (const format of ['Test', 'ODI', 'T20I']) {
        if (format === 'Test' && bat.profile.batMean.Test === 0) continue;
        // Include ~75% of possible cross-team pairings for realistic coverage
        if (rng() < 0.25) continue;

        const innings = format === 'Test' ? randInt(rng, 4, 14) : format === 'ODI' ? randInt(rng, 3, 12) : randInt(rng, 2, 10);
        const ballsPerInn = format === 'Test' ? randInt(rng, 14, 34) : format === 'ODI' ? randInt(rng, 8, 22) : randInt(rng, 5, 14);
        const balls = innings * ballsPerInn;
        const baseSr = bat.profile.sr[format] || 85;
        const econFactor = (bowl.profile.econ[format] || 5.2) / (format === 'Test' ? 3.0 : format === 'ODI' ? 5.0 : 7.4);
        const runs = Math.max(0, Math.round((balls * (baseSr / 100)) * (0.72 + rng() * 0.56) * econFactor));
        const dismissals = clamp(Math.round(innings * (0.14 + rng() * 0.36)), 0, Math.min(innings, 8));
        const sixes = Math.min(Math.floor(runs / 6), Math.round(runs * (format === 'T20I' ? 0.05 : format === 'ODI' ? 0.025 : 0.008) * rng() * 1.4));
        const fours = Math.min(Math.floor((runs - sixes * 6) / 4), Math.round(runs * 0.095 * (0.6 + rng() * 0.8)));
        const dotPct = format === 'Test' ? 0.68 : format === 'ODI' ? 0.48 : 0.34;
        const dots = clamp(Math.round(balls * dotPct * (0.85 + rng() * 0.3)), 0, balls);

        insertMatchup.run(
          playerIds[bat.name],
          playerIds[bowl.name],
          format,
          innings,
          runs,
          balls,
          dismissals,
          fours,
          sixes,
          dots
        );
        matchupCount++;
      }
    }
  }

  return {
    skipped: false,
    teams: TEAMS.length,
    players: PLAYERS.length,
    matches: matchCount,
    playerMatchStats: statCount,
    matchups: matchupCount,
  };
}

if (require.main === module) {
  const shouldReset = process.argv.includes('--reset');
  const result = seedDatabase({ reset: shouldReset });
  console.log('CreaseIQ seed result:', JSON.stringify(result, null, 2));
  closeDb();
}

module.exports = { seedDatabase };
