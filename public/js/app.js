import { api } from './api.js';
import {
  sparklineSvg,
  formGaugeSvg,
  scatterChartSvg,
  barChartSvg,
  formTrendChartSvg,
  radarChartSvg,
  dualLineChartSvg,
  groupedBarChartSvg,
} from './charts.js';

const state = {
  view: 'overview',
  format: 'ALL',
  season: 'ALL',
  playerId: null,
  playerSearch: '',
  playerRole: 'ALL',
  playerTeam: 'ALL',
  playerSort: 'runs',
  compareA: null,
  compareB: null,
  matchupBatter: '',
  matchupBowler: '',
  teams: [],
  seasons: [],
  allPlayers: [],
};

const viewContainer = document.getElementById('viewContainer');
const pageTitle = document.getElementById('pageTitle');
const pageSubtitle = document.getElementById('pageSubtitle');
const seasonFilter = document.getElementById('seasonFilter');
const globalFilters = document.getElementById('globalFilters');
const tooltipEl = document.getElementById('chartTooltip');
const toastEl = document.getElementById('toast');

function esc(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function initials(name) {
  return String(name || '')
    .split(/\s+/)
    .slice(0, 2)
    .map((s) => s[0] || '')
    .join('')
    .toUpperCase();
}

function formClass(score) {
  if (score >= 70) return 'form-high';
  if (score >= 45) return 'form-mid';
  return 'form-low';
}

function showToast(msg, isError = false) {
  toastEl.textContent = msg;
  toastEl.classList.toggle('error', isError);
  toastEl.hidden = false;
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => {
    toastEl.hidden = true;
  }, 3200);
}

function updateActiveNav(viewName) {
  document.querySelectorAll('.nav-item').forEach((btn) => {
    const active = btn.dataset.view === viewName || (viewName === 'player' && btn.dataset.view === 'players');
    btn.classList.toggle('active', active);
  });
}

function setHeader(title, subtitle, showFilters = true) {
  pageTitle.textContent = title;
  pageSubtitle.textContent = subtitle;
  globalFilters.style.display = showFilters ? 'flex' : 'none';
}

function navigate(view, opts = {}) {
  state.view = view;
  if (opts.playerId) state.playerId = Number(opts.playerId);
  if (opts.compareA) state.compareA = Number(opts.compareA);
  if (opts.compareB) state.compareB = Number(opts.compareB);
  updateActiveNav(view);
  document.getElementById('sidebar').classList.remove('open');

  const hash = view === 'player' ? `#player/${state.playerId}` : `#${view}`;
  if (location.hash !== hash) {
    history.replaceState(null, '', hash);
  }
  renderCurrentView();
}

async function hydrateReferenceData() {
  const [health, teamsRes, playersRes, overviewRes] = await Promise.all([
    api.health(),
    api.teams(),
    api.players({ sort: 'name' }),
    api.overview(),
  ]);
  state.teams = teamsRes.teams || [];
  state.allPlayers = playersRes.players || [];
  state.seasons = overviewRes.seasons || [];

  const pill = document.getElementById('dbStatusPill');
  if (pill) {
    pill.innerHTML = `<span class="dot"></span><span>SQLite · ${health.counts.stats} logs</span>`;
  }

  // Populate season dropdown
  const curSeason = state.season;
  seasonFilter.innerHTML = `<option value="ALL">All Seasons</option>` +
    state.seasons.map((s) => `<option value="${s}" ${String(s) === String(curSeason) ? 'selected' : ''}>${s}</option>`).join('');

  if (!state.compareA && state.allPlayers.length >= 2) {
    const kohli = state.allPlayers.find((p) => p.name.includes('Kohli'));
    const root = state.allPlayers.find((p) => p.name.includes('Root'));
    state.compareA = kohli ? kohli.id : state.allPlayers[0].id;
    state.compareB = root ? root.id : state.allPlayers[1].id;
  }
}

async function renderCurrentView() {
  viewContainer.innerHTML = `<div class="loading-state">Loading analytics…</div>`;
  try {
    if (state.view === 'overview') await renderOverview();
    else if (state.view === 'players') await renderPlayers();
    else if (state.view === 'player') await renderPlayerProfile(state.playerId);
    else if (state.view === 'compare') await renderCompare();
    else if (state.view === 'matchups') await renderMatchups();
    else if (state.view === 'manage') await renderManage();
  } catch (err) {
    viewContainer.innerHTML = `<div class="card"><div class="empty-state">Error: ${esc(err.message)}</div></div>`;
  }
}

/* ---------------- VIEW 1: OVERVIEW ---------------- */
async function renderOverview() {
  setHeader(
    'Overview',
    `International analytics snapshot · ${state.format === 'ALL' ? 'All Formats' : state.format} · ${state.season === 'ALL' ? '2022–2026' : state.season}`
  );
  const data = await api.overview({ format: state.format, season: state.season });
  const k = data.kpis;
  const maxFmtRuns = Math.max(...data.formatBreakdown.map((f) => f.runs), 1);

  viewContainer.innerHTML = `
    <section class="grid-kpis">
      <div class="kpi-card">
        <div class="kpi-label">Matches Analyzed</div>
        <div class="kpi-value">${k.totalMatches}</div>
        <div class="kpi-foot">${k.totalPlayers} tracked players</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Total Runs</div>
        <div class="kpi-value">${k.totalRuns.toLocaleString()}</div>
        <div class="kpi-foot">${k.totalFours.toLocaleString()} fours logged</div>
      </div>
      <div class="kpi-card sky">
        <div class="kpi-label">Wickets Taken</div>
        <div class="kpi-value">${k.totalWickets.toLocaleString()}</div>
        <div class="kpi-foot">Across pace &amp; spin units</div>
      </div>
      <div class="kpi-card amber">
        <div class="kpi-label">Centuries (100s)</div>
        <div class="kpi-value">${k.totalHundreds}</div>
        <div class="kpi-foot">Elite match-defining knocks</div>
      </div>
      <div class="kpi-card amber">
        <div class="kpi-label">Boundary Sixes</div>
        <div class="kpi-value">${k.totalSixes.toLocaleString()}</div>
        <div class="kpi-foot">Power-hitting output</div>
      </div>
    </section>

    <section class="grid-asymmetric">
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Batting Impact Matrix (Avg vs Strike Rate)</h2>
            <p class="card-sub">Bubble size represents total runs · Click any player to inspect form</p>
          </div>
          <span class="badge badge-good">Interactive</span>
        </div>
        <div class="chart-box">${scatterChartSvg(data.scatterPlayers)}</div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Runs by Season</h2>
            <p class="card-sub">Scoring volume trend across seasons</p>
          </div>
        </div>
        <div class="chart-box">${barChartSvg(data.seasonSummary, { valueKey: 'runs', labelKey: 'season', suffix: ' runs' })}</div>
      </div>
    </section>

    <section class="grid-asymmetric">
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Top Run Scorers</h2>
            <p class="card-sub">Click a row to open full player analytics</p>
          </div>
          <button class="btn btn-sm" id="goPlayersBtn">View All →</button>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Player</th>
                <th class="num">Mat</th>
                <th class="num">Runs</th>
                <th class="num">Avg</th>
                <th class="num">SR</th>
                <th class="num">100s/50s</th>
                <th class="num">Form</th>
              </tr>
            </thead>
            <tbody>
              ${data.topBatters
                .map(
                  (p) => `
                  <tr class="row-clickable" data-open-player="${p.id}">
                    <td>
                      <div class="player-cell">
                        <div class="avatar-dot" style="background:${p.team.color}">${initials(p.name)}</div>
                        <div>
                          <div class="player-name">${esc(p.name)}</div>
                          <div class="player-meta">${esc(p.team.code)} · ${esc(p.role)}</div>
                        </div>
                      </div>
                    </td>
                    <td class="num">${p.matches}</td>
                    <td class="num"><strong>${p.batting.runs.toLocaleString()}</strong></td>
                    <td class="num">${p.batting.average}</td>
                    <td class="num">${p.batting.strikeRate}</td>
                    <td class="num">${p.batting.hundreds}/${p.batting.fifties}</td>
                    <td class="num"><span class="form-pill ${formClass(p.formScore)}">${p.formScore}</span></td>
                  </tr>
                `
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">In-Form Leaders (Last 5)</h2>
            <p class="card-sub">Composite form rating (0–100) weighted to recent innings</p>
          </div>
        </div>
        <div>
          ${data.formLeaders
            .map(
              (p) => `
              <div class="leader-item" data-open-player="${p.id}">
                <div class="player-cell">
                  <div class="avatar-dot" style="background:${p.team.color}">${initials(p.name)}</div>
                  <div>
                    <div class="player-name">${esc(p.name)}</div>
                    <div class="player-meta">${esc(p.team.code)} · ${p.role === 'Bowler' ? `${p.bowling.wickets} wkts` : `${p.batting.runs} runs`}</div>
                  </div>
                </div>
                <div style="display:flex;align-items:center;gap:10px">
                  ${sparklineSvg(p.formTrend.map((t) => t.value), p.formScore >= 70 ? '#10b981' : '#f59e0b')}
                  <span class="form-pill ${formClass(p.formScore)}">${p.formScore}</span>
                </div>
              </div>
            `
            )
            .join('')}
        </div>
      </div>
    </section>

    <section class="grid-2">
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Leading Wicket Takers</h2>
            <p class="card-sub">Wickets, economy rate, and best bowling figures</p>
          </div>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Bowler</th>
                <th class="num">Wkts</th>
                <th class="num">Econ</th>
                <th class="num">Avg</th>
                <th class="num">Best</th>
              </tr>
            </thead>
            <tbody>
              ${data.topBowlers
                .map(
                  (p) => `
                  <tr class="row-clickable" data-open-player="${p.id}">
                    <td>
                      <div class="player-cell">
                        <div class="avatar-dot" style="background:${p.team.color}">${initials(p.name)}</div>
                        <div>
                          <div class="player-name">${esc(p.name)}</div>
                          <div class="player-meta">${esc(p.team.code)} · ${esc(p.bowlingStyle)}</div>
                        </div>
                      </div>
                    </td>
                    <td class="num"><strong>${p.bowling.wickets}</strong></td>
                    <td class="num">${p.bowling.economy}</td>
                    <td class="num">${p.bowling.average}</td>
                    <td class="num">${esc(p.bowling.bestFigures)}</td>
                  </tr>
                `
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Format Breakdown</h2>
            <p class="card-sub">Distribution of matches, runs, and wickets</p>
          </div>
        </div>
        <div style="margin-top:8px">
          ${data.formatBreakdown
            .map((f) => {
              const pct = Math.round((f.runs / maxFmtRuns) * 100);
              const color = f.format === 'Test' ? '#f43f5e' : f.format === 'ODI' ? '#38bdf8' : '#10b981';
              return `
                <div class="bar-row">
                  <span class="badge badge-format-${f.format}">${f.format}</span>
                  <div>
                    <div class="bar-track">
                      <div class="bar-fill" style="width:${pct}%;background:${color}"></div>
                    </div>
                    <div class="player-meta" style="margin-top:4px">${f.matches} matches · ${f.wickets} wickets · ${f.sixes} sixes</div>
                  </div>
                  <div class="num"><strong>${f.runs.toLocaleString()}</strong></div>
                </div>
              `;
            })
            .join('')}
        </div>
      </div>
    </section>

    <section class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">Recent Matches</h2>
          <p class="card-sub">Latest international fixtures stored in SQLite</p>
        </div>
      </div>
      <div class="matches-grid">
        ${data.recentMatches
          .map(
            (m) => `
            <div class="match-card">
              <div class="match-top">
                <span class="badge badge-format-${m.format}">${m.format}</span>
                <span>${esc(m.date)}</span>
              </div>
              <div class="match-teams">
                <span style="color:${m.teamA.color}">${esc(m.teamA.code)}</span>
                <span style="color:var(--text-dim);font-weight:500;font-size:0.82rem">vs</span>
                <span style="color:${m.teamB.color}">${esc(m.teamB.code)}</span>
              </div>
              <div class="match-result">${esc(m.resultSummary)}</div>
              <div class="player-meta">${esc(m.venue)}</div>
              ${m.starPerformer
                ? `<div class="match-star">★ <strong>${esc(m.starPerformer.name)}</strong> (${esc(m.starPerformer.team_code)}): ${m.starPerformer.runs_scored}${m.starPerformer.not_out ? '*' : ''} (${m.starPerformer.balls_faced}b)${m.starPerformer.wickets > 0 ? ` · ${m.starPerformer.wickets}/${m.starPerformer.runs_conceded}` : ''}</div>`
                : ''}
            </div>
          `
          )
          .join('')}
      </div>
    </section>
  `;

  viewContainer.querySelector('#goPlayersBtn')?.addEventListener('click', () => navigate('players'));
  viewContainer.querySelectorAll('[data-open-player]').forEach((el) => {
    el.addEventListener('click', () => navigate('player', { playerId: el.dataset.openPlayer }));
  });
  viewContainer.querySelectorAll('.scatter-point').forEach((el) => {
    el.addEventListener('click', () => navigate('player', { playerId: el.dataset.playerId }));
  });
}

/* ---------------- VIEW 2: PLAYERS LEADERBOARD ---------------- */
let playersRequestSeq = 0;

function renderPlayersTableRows(players) {
  if (!players.length) {
    return `<tr><td colspan="11" class="empty-state">No players match your filters.</td></tr>`;
  }
  return players
    .map(
      (p) => `
      <tr class="row-clickable" data-open-player="${p.id}">
        <td>
          <div class="player-cell">
            <div class="avatar-dot" style="background:${p.team.color}">${initials(p.name)}</div>
            <div>
              <div class="player-name">${esc(p.name)}</div>
              <div class="player-meta">${esc(p.team.name)} · #${p.jerseyNumber ?? '-'}</div>
            </div>
          </div>
        </td>
        <td><span class="badge badge-team">${esc(p.role)}</span></td>
        <td class="num">${p.matches}</td>
        <td class="num"><strong>${p.batting.runs.toLocaleString()}</strong></td>
        <td class="num">${p.batting.average}</td>
        <td class="num">${p.batting.strikeRate}</td>
        <td class="num">${p.bowling.wickets}</td>
        <td class="num">${p.bowling.balls > 0 ? p.bowling.economy : '-'}</td>
        <td>${sparklineSvg(p.formTrend.map((t) => t.value), p.team.color)}</td>
        <td class="num"><span class="form-pill ${formClass(p.formScore)}">${p.formScore}</span></td>
        <td class="num">
          <button class="btn btn-sm" data-compare-id="${p.id}" title="Compare player">Compare</button>
        </td>
      </tr>
    `
    )
    .join('');
}

async function updatePlayersTable() {
  const tbody = viewContainer.querySelector('#playersTableBody');
  const countBadge = viewContainer.querySelector('#playersCountBadge');
  if (!tbody) {
    await renderPlayers();
    return;
  }

  const seq = ++playersRequestSeq;
  try {
    const res = await api.players({
      format: state.format,
      season: state.season,
      role: state.playerRole,
      team: state.playerTeam,
      q: state.playerSearch,
      sort: state.playerSort,
    });
    if (seq !== playersRequestSeq) return; // Ignore stale response

    tbody.innerHTML = renderPlayersTableRows(res.players);
    if (countBadge) countBadge.textContent = `${res.total} players`;

    tbody.querySelectorAll('[data-open-player]').forEach((row) => {
      row.addEventListener('click', (e) => {
        if (e.target.closest('[data-compare-id]')) return;
        navigate('player', { playerId: row.dataset.openPlayer });
      });
    });
    tbody.querySelectorAll('[data-compare-id]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const chosen = Number(btn.dataset.compareId);
        const other = state.allPlayers.find((p) => p.id !== chosen);
        navigate('compare', { compareA: chosen, compareB: other ? other.id : state.compareB });
      });
    });
  } catch (err) {
    if (seq !== playersRequestSeq) return;
    tbody.innerHTML = `<tr><td colspan="11" class="empty-state">Error: ${esc(err.message)}</td></tr>`;
  }
}

async function renderPlayers() {
  setHeader(
    'Players & Form',
    'Filter, sort, and launch player profiles or head-to-head comparisons'
  );

  // Build toolbar shell once so the search input keeps continuous focus across updates
  viewContainer.innerHTML = `
    <div class="card">
      <div class="toolbar">
        <input id="playerSearchInput" type="search" class="input-control search-input" placeholder="Search player name…" value="${esc(state.playerSearch)}" autocomplete="off" />
        <select id="roleFilterSelect" class="select-control">
          <option value="ALL" ${state.playerRole === 'ALL' ? 'selected' : ''}>All Roles</option>
          <option value="Batter" ${state.playerRole === 'Batter' ? 'selected' : ''}>Batter</option>
          <option value="Bowler" ${state.playerRole === 'Bowler' ? 'selected' : ''}>Bowler</option>
          <option value="All-Rounder" ${state.playerRole === 'All-Rounder' ? 'selected' : ''}>All-Rounder</option>
          <option value="Wicketkeeper" ${state.playerRole === 'Wicketkeeper' ? 'selected' : ''}>Wicketkeeper</option>
        </select>
        <select id="teamFilterSelect" class="select-control">
          <option value="ALL">All Teams</option>
          ${state.teams.map((t) => `<option value="${t.code}" ${state.playerTeam === t.code ? 'selected' : ''}>${esc(t.name)} (${t.code})</option>`).join('')}
        </select>
        <select id="sortSelect" class="select-control">
          <option value="runs" ${state.playerSort === 'runs' ? 'selected' : ''}>Sort: Runs</option>
          <option value="average" ${state.playerSort === 'average' ? 'selected' : ''}>Sort: Batting Avg</option>
          <option value="strikeRate" ${state.playerSort === 'strikeRate' ? 'selected' : ''}>Sort: Strike Rate</option>
          <option value="wickets" ${state.playerSort === 'wickets' ? 'selected' : ''}>Sort: Wickets</option>
          <option value="economy" ${state.playerSort === 'economy' ? 'selected' : ''}>Sort: Economy</option>
          <option value="form" ${state.playerSort === 'form' ? 'selected' : ''}>Sort: Form Index</option>
          <option value="name" ${state.playerSort === 'name' ? 'selected' : ''}>Sort: Name</option>
        </select>
        <span id="playersCountBadge" class="badge badge-muted">…</span>
      </div>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Player</th>
              <th>Role</th>
              <th class="num">Mat</th>
              <th class="num">Runs</th>
              <th class="num">Avg</th>
              <th class="num">SR</th>
              <th class="num">Wkts</th>
              <th class="num">Econ</th>
              <th>Recent Trend</th>
              <th class="num">Form</th>
              <th class="num">Actions</th>
            </tr>
          </thead>
          <tbody id="playersTableBody">
            <tr><td colspan="11" class="loading-state">Loading players…</td></tr>
          </tbody>
        </table>
      </div>
    </div>
  `;

  let debounce;
  const searchInput = viewContainer.querySelector('#playerSearchInput');
  searchInput.addEventListener('input', (e) => {
    state.playerSearch = e.target.value;
    clearTimeout(debounce);
    debounce = setTimeout(() => updatePlayersTable(), 180);
  });
  searchInput.addEventListener('search', (e) => {
    state.playerSearch = e.target.value;
    clearTimeout(debounce);
    updatePlayersTable();
  });
  viewContainer.querySelector('#roleFilterSelect').addEventListener('change', (e) => {
    state.playerRole = e.target.value;
    updatePlayersTable();
  });
  viewContainer.querySelector('#teamFilterSelect').addEventListener('change', (e) => {
    state.playerTeam = e.target.value;
    updatePlayersTable();
  });
  viewContainer.querySelector('#sortSelect').addEventListener('change', (e) => {
    state.playerSort = e.target.value;
    updatePlayersTable();
  });

  await updatePlayersTable();
}

/* ---------------- VIEW 3: PLAYER PROFILE & FORM ---------------- */
async function renderPlayerProfile(id) {
  const data = await api.player(id, { format: state.format, season: state.season });
  const p = data.player;
  const s = data.summary;
  const isBowler = p.role === 'Bowler';

  setHeader(p.name, `${p.team.name} · ${p.role} · Form & Split Analytics`);

  viewContainer.innerHTML = `
    <div>
      <button class="btn btn-sm" id="backToPlayers">← Back to Players</button>
    </div>

    <section class="profile-hero" style="--hero-color:${p.team.color}">
      <div class="profile-identity">
        <div class="jersey-badge" style="background:${p.team.color}">#${p.jerseyNumber ?? '—'}</div>
        <div>
          <h2 class="profile-name">${esc(p.name)}</h2>
          <p class="profile-bio">${esc(p.bio || 'International cricketer tracked in CreaseIQ SQLite database.')}</p>
          <div class="profile-tags">
            <span class="badge badge-team">${esc(p.team.name)}</span>
            <span class="badge badge-good">${esc(p.role)}</span>
            <span class="badge badge-muted">${esc(p.battingStyle)}</span>
            ${p.bowlingStyle && p.bowlingStyle !== 'None' ? `<span class="badge badge-muted">${esc(p.bowlingStyle)}</span>` : ''}
            <span class="badge badge-muted">Debut ${p.debutYear}</span>
          </div>
        </div>
      </div>
      <div class="profile-form-box">
        ${formGaugeSvg(data.formScore, 80)}
        <button class="btn btn-primary" id="compareThisBtn">Compare H2H</button>
      </div>
    </section>

    <section class="grid-kpis">
      <div class="kpi-card">
        <div class="kpi-label">Matches</div>
        <div class="kpi-value">${s.matches}</div>
        <div class="kpi-foot">${s.batting.innings} bat inns · ${s.catches} catches</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">${isBowler ? 'Wickets' : 'Runs'}</div>
        <div class="kpi-value">${isBowler ? s.bowling.wickets : s.batting.runs.toLocaleString()}</div>
        <div class="kpi-foot">${isBowler ? `Best ${s.bowling.bestFigures}` : `HS ${s.batting.highScoreDisplay}`}</div>
      </div>
      <div class="kpi-card sky">
        <div class="kpi-label">${isBowler ? 'Economy' : 'Batting Avg'}</div>
        <div class="kpi-value">${isBowler ? s.bowling.economy : s.batting.average}</div>
        <div class="kpi-foot">${isBowler ? `${s.bowling.overs} overs bowled` : `${s.batting.notOuts} not outs`}</div>
      </div>
      <div class="kpi-card amber">
        <div class="kpi-label">${isBowler ? 'Bowling Avg' : 'Strike Rate'}</div>
        <div class="kpi-value">${isBowler ? s.bowling.average : s.batting.strikeRate}</div>
        <div class="kpi-foot">${isBowler ? `SR ${s.bowling.strikeRate}` : `Boundary ${s.batting.boundaryPct}%`}</div>
      </div>
      <div class="kpi-card amber">
        <div class="kpi-label">${isBowler ? '3W / 5W Hauls' : '100s / 50s'}</div>
        <div class="kpi-value">${isBowler ? `${s.bowling.threeWktHauls} / ${s.bowling.fiveWktHauls}` : `${s.batting.hundreds} / ${s.batting.fifties}`}</div>
        <div class="kpi-foot">${isBowler ? `${s.bowling.maidens} maidens` : `${s.batting.fours} fours · ${s.batting.sixes} sixes`}</div>
      </div>
    </section>

    <section class="grid-asymmetric">
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Innings-by-Innings Form Trend</h2>
            <p class="card-sub">${isBowler ? 'Wickets per match' : 'Runs per innings'} with 3-match rolling average</p>
          </div>
          <div class="legend">
            <span class="legend-item"><span class="legend-swatch" style="background:#10b981"></span>Peak</span>
            <span class="legend-item"><span class="legend-swatch" style="background:#f59e0b"></span>3-Match Avg</span>
          </div>
        </div>
        <div class="chart-box">${formTrendChartSvg(data.formSeries, isBowler)}</div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Skill Radar Profile</h2>
            <p class="card-sub">Normalized 0–100 benchmark index</p>
          </div>
        </div>
        ${radarChartSvg(data.radar, null, { nameA: p.name, colorA: p.team.color || '#10b981' })}
      </div>
    </section>

    <section class="grid-3">
      ${data.formatSplits
        .map(
          (f) => `
          <div class="card">
            <div class="card-header" style="margin-bottom:10px">
              <span class="badge badge-format-${f.format}">${f.format}</span>
              <span class="player-meta">${f.matches} matches</span>
            </div>
            <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:10px">
              <div><div class="kpi-label">Runs</div><div style="font-size:1.25rem;font-weight:800" class="tabular">${f.batting.runs.toLocaleString()}</div></div>
              <div><div class="kpi-label">Avg / SR</div><div style="font-size:1.05rem;font-weight:700" class="tabular">${f.batting.average} / ${f.batting.strikeRate}</div></div>
              <div><div class="kpi-label">Wickets</div><div style="font-size:1.15rem;font-weight:800" class="tabular">${f.bowling.wickets}</div></div>
              <div><div class="kpi-label">Econ / Best</div><div style="font-size:1.0rem;font-weight:700" class="tabular">${f.bowling.balls > 0 ? f.bowling.economy : '-'} / ${esc(f.bowling.bestFigures)}</div></div>
            </div>
          </div>
        `
        )
        .join('')}
    </section>

    <section class="grid-2">
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Season Progression</h2>
            <p class="card-sub">${isBowler ? 'Wickets' : 'Runs'} accumulated each year</p>
          </div>
        </div>
        <div class="chart-box">
          ${barChartSvg(data.seasonTrend, {
            valueKey: isBowler ? 'wickets' : 'runs',
            labelKey: 'season',
            color: p.team.color || '#10b981',
            suffix: isBowler ? ' wkts' : ' runs',
          })}
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Splits vs Opponent</h2>
            <p class="card-sub">Performance breakdown by opposition team</p>
          </div>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Opponent</th>
                <th class="num">Mat</th>
                <th class="num">${isBowler ? 'Wkts' : 'Runs'}</th>
                <th class="num">${isBowler ? 'Econ' : 'Avg'}</th>
                <th class="num">${isBowler ? 'Best' : 'SR'}</th>
              </tr>
            </thead>
            <tbody>
              ${data.opponentSplits
                .map(
                  (o) => `
                  <tr>
                    <td><strong style="color:${o.color}">${esc(o.opponentCode)}</strong> <span class="player-meta">${esc(o.opponentName)}</span></td>
                    <td class="num">${o.matches}</td>
                    <td class="num"><strong>${isBowler ? o.bowling.wickets : o.batting.runs}</strong></td>
                    <td class="num">${isBowler ? o.bowling.economy : o.batting.average}</td>
                    <td class="num">${isBowler ? esc(o.bowling.bestFigures) : o.batting.strikeRate}</td>
                  </tr>
                `
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </div>
    </section>

    <section class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">Recent Match Log</h2>
          <p class="card-sub">Individual match entries stored in SQLite (removable)</p>
        </div>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Format</th>
              <th>Opponent</th>
              <th class="num">Batting</th>
              <th class="num">SR</th>
              <th class="num">Bowling</th>
              <th class="num">Econ</th>
              <th>Venue</th>
              <th class="num"></th>
            </tr>
          </thead>
          <tbody>
            ${data.recentMatches
              .map(
                (m) => `
                <tr>
                  <td>${esc(m.date)}</td>
                  <td><span class="badge badge-format-${m.format}">${m.format}</span></td>
                  <td><strong>vs ${esc(m.opponent)}</strong></td>
                  <td class="num">${m.didBat ? `<strong>${m.runs}${m.notOut ? '*' : ''}</strong> (${m.balls})` : '-'}</td>
                  <td class="num">${m.didBat ? m.strikeRate : '-'}</td>
                  <td class="num">${m.didBowl ? `${m.wickets}/${m.runsConceded} (${m.overs})` : '-'}</td>
                  <td class="num">${m.didBowl ? m.economy : '-'}</td>
                  <td class="player-meta">${esc(m.venue)}</td>
                  <td class="num">
                    <button class="btn btn-sm btn-danger" data-del-stat="${m.statId}" title="Delete this stat entry">✕</button>
                  </td>
                </tr>
              `
              )
              .join('')}
          </tbody>
        </table>
      </div>
    </section>
  `;

  viewContainer.querySelector('#backToPlayers').addEventListener('click', () => navigate('players'));
  viewContainer.querySelector('#compareThisBtn').addEventListener('click', () => {
    const other = state.allPlayers.find((x) => x.id !== p.id);
    navigate('compare', { compareA: p.id, compareB: other ? other.id : p.id });
  });
  viewContainer.querySelectorAll('[data-del-stat]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        await api.deleteStat(btn.dataset.delStat);
        showToast('Match stat deleted from SQLite.');
        await hydrateReferenceData();
        renderPlayerProfile(p.id);
      } catch (err) {
        showToast(err.message, true);
      }
    });
  });
}

/* ---------------- VIEW 4: HEAD-TO-HEAD COMPARISON ---------------- */
async function renderCompare() {
  setHeader(
    'Head-to-Head Comparison',
    'Overlay skill profiles, compare season trajectories, and inspect direct matchups'
  );
  if (!state.allPlayers.length) {
    viewContainer.innerHTML = `<div class="card empty-state">Add players to compare.</div>`;
    return;
  }
  const idA = state.compareA || state.allPlayers[0].id;
  const idB = state.compareB || (state.allPlayers[1]?.id || idA);
  const data = await api.compare(idA, idB, { format: state.format, season: state.season });
  const a = data.playerA;
  const b = data.playerB;
  const isBowlMode = data.mode === 'bowling';

  const tapeRows = isBowlMode
    ? [
        ['Wickets', a.summary.bowling.wickets, b.summary.bowling.wickets, false],
        ['Economy', a.summary.bowling.economy, b.summary.bowling.economy, true],
        ['Bowl Average', a.summary.bowling.average, b.summary.bowling.average, true],
        ['Bowl Strike Rate', a.summary.bowling.strikeRate, b.summary.bowling.strikeRate, true],
        ['3+ Wkt Hauls', a.summary.bowling.threeWktHauls + a.summary.bowling.fiveWktHauls, b.summary.bowling.threeWktHauls + b.summary.bowling.fiveWktHauls, false],
        ['Maidens', a.summary.bowling.maidens, b.summary.bowling.maidens, false],
        ['Form Score', a.formScore, b.formScore, false],
      ]
    : [
        ['Total Runs', a.summary.batting.runs, b.summary.batting.runs, false],
        ['Batting Avg', a.summary.batting.average, b.summary.batting.average, false],
        ['Strike Rate', a.summary.batting.strikeRate, b.summary.batting.strikeRate, false],
        ['Boundary %', a.summary.batting.boundaryPct, b.summary.batting.boundaryPct, false],
        ['100s + 50s', a.summary.batting.hundreds + a.summary.batting.fifties, b.summary.batting.hundreds + b.summary.batting.fifties, false],
        ['Sixes', a.summary.batting.sixes, b.summary.batting.sixes, false],
        ['Wickets', a.summary.bowling.wickets, b.summary.bowling.wickets, false],
        ['Form Score', a.formScore, b.formScore, false],
      ];

  const playerOpts = (selectedId) =>
    state.allPlayers
      .map((pl) => `<option value="${pl.id}" ${pl.id === selectedId ? 'selected' : ''}>${esc(pl.name)} (${pl.team.code} · ${pl.role})</option>`)
      .join('');

  viewContainer.innerHTML = `
    <div class="card">
      <div class="compare-picker">
        <div class="picker-group picker-a">
          <label for="compareSelectA">Player A (Emerald)</label>
          <select id="compareSelectA" class="select-control">${playerOpts(a.id)}</select>
        </div>
        <button class="btn" id="swapCompareBtn" title="Swap players" style="height:40px">⇄ Swap</button>
        <div class="picker-group picker-b">
          <label for="compareSelectB">Player B (Amber)</label>
          <select id="compareSelectB" class="select-control">${playerOpts(b.id)}</select>
        </div>
      </div>
    </div>

    <div class="verdict-banner">
      <div class="verdict-side">
        <div class="avatar-dot" style="background:var(--accent)">${initials(a.name)}</div>
        <div>
          <strong>${esc(a.name)}</strong>
          <div class="player-meta">${esc(a.team.name)} · Form ${a.formScore}</div>
        </div>
      </div>
      <div class="verdict-center">
        <div class="label">Statistical Edge (${esc(data.mode)})</div>
        <div class="winner">${data.verdict.leader === 'Even' ? 'Even Matchup' : `${esc(data.verdict.leader)} leads ${Math.max(data.verdict.edgeScoreA, data.verdict.edgeScoreB)}–${Math.min(data.verdict.edgeScoreA, data.verdict.edgeScoreB)}`}</div>
      </div>
      <div class="verdict-side" style="flex-direction:row-reverse;text-align:right">
        <div class="avatar-dot" style="background:var(--accent-b)">${initials(b.name)}</div>
        <div>
          <strong>${esc(b.name)}</strong>
          <div class="player-meta">${esc(b.team.name)} · Form ${b.formScore}</div>
        </div>
      </div>
    </div>

    <section class="grid-asymmetric">
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Tale of the Tape</h2>
            <p class="card-sub">Mirror comparison across key ${isBowlMode ? 'bowling' : 'batting & all-round'} indicators</p>
          </div>
        </div>
        <div>
          ${tapeRows
            .map(([label, vA, vB, lowerBetter]) => {
              const max = Math.max(vA, vB, 1);
              let pctA = (vA / max) * 100;
              let pctB = (vB / max) * 100;
              if (lowerBetter && vA > 0 && vB > 0) {
                const min = Math.min(vA, vB);
                pctA = (min / vA) * 100;
                pctB = (min / vB) * 100;
              }
              return `
                <div class="tape-row">
                  <div class="tape-val left">${vA}</div>
                  <div class="tape-bar-left"><div class="tape-fill-a" style="width:${pctA.toFixed(1)}%"></div></div>
                  <div class="tape-label">${esc(label)}</div>
                  <div class="tape-bar-right"><div class="tape-fill-b" style="width:${pctB.toFixed(1)}%"></div></div>
                  <div class="tape-val right">${vB}</div>
                </div>
              `;
            })
            .join('')}
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Overlaid Skill Radar</h2>
            <p class="card-sub">Shared 6-axis comparison (0–100 normalized)</p>
          </div>
          <div class="legend">
            <span class="legend-item"><span class="legend-swatch" style="background:var(--accent)"></span>${esc(a.name.split(' ').slice(-1)[0])}</span>
            <span class="legend-item"><span class="legend-swatch" style="background:var(--accent-b)"></span>${esc(b.name.split(' ').slice(-1)[0])}</span>
          </div>
        </div>
        ${radarChartSvg(a.radar, b.radar, { nameA: a.name, nameB: b.name, colorA: '#10b981', colorB: '#f59e0b' })}
      </div>
    </section>

    <section class="grid-2">
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Season-by-Season Trajectory</h2>
            <p class="card-sub">${isBowlMode ? 'Wickets taken' : 'Batting average'} across overlapping seasons</p>
          </div>
        </div>
        <div class="chart-box">
          ${dualLineChartSvg(
            data.seasonComparison,
            isBowlMode ? 'wickets' : 'batAvg',
            { nameA: a.name, nameB: b.name, unit: isBowlMode ? ' wkts' : ' avg' }
          )}
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Format Comparison</h2>
            <p class="card-sub">${isBowlMode ? 'Wickets' : 'Runs'} across Test, ODI, and T20I</p>
          </div>
        </div>
        <div class="chart-box">
          ${groupedBarChartSvg(
            a.formatSplits,
            b.formatSplits,
            (s) => (isBowlMode ? s.bowling.wickets : s.batting.runs),
            { nameA: a.name, nameB: b.name }
          )}
        </div>
      </div>
    </section>

    ${data.directMatchups.length
      ? `
      <section class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Direct Batter vs Bowler Clash</h2>
            <p class="card-sub">Historical head-to-head deliveries between ${esc(a.name)} and ${esc(b.name)}</p>
          </div>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Matchup</th>
                <th>Format</th>
                <th class="num">Inns</th>
                <th class="num">Runs</th>
                <th class="num">Balls</th>
                <th class="num">Outs</th>
                <th class="num">Avg</th>
                <th class="num">SR</th>
                <th class="num">Dot %</th>
              </tr>
            </thead>
            <tbody>
              ${data.directMatchups
                .map(
                  (m) => `
                  <tr>
                    <td><strong>${esc(m.batterName)}</strong> <span class="player-meta">vs</span> ${esc(m.bowlerName)}</td>
                    <td><span class="badge badge-format-${m.format}">${m.format}</span></td>
                    <td class="num">${m.innings}</td>
                    <td class="num"><strong>${m.runs}</strong></td>
                    <td class="num">${m.balls}</td>
                    <td class="num">${m.dismissals}</td>
                    <td class="num">${m.average}</td>
                    <td class="num">${m.strikeRate}</td>
                    <td class="num">${m.dotPct}%</td>
                  </tr>
                `
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </section>
      `
      : ''}
  `;

  viewContainer.querySelector('#compareSelectA').addEventListener('change', (e) => {
    state.compareA = Number(e.target.value);
    renderCompare();
  });
  viewContainer.querySelector('#compareSelectB').addEventListener('change', (e) => {
    state.compareB = Number(e.target.value);
    renderCompare();
  });
  viewContainer.querySelector('#swapCompareBtn').addEventListener('click', () => {
    const tmp = state.compareA;
    state.compareA = state.compareB;
    state.compareB = tmp;
    renderCompare();
  });
}

/* ---------------- VIEW 5: MATCHUP LAB ---------------- */
async function renderMatchups() {
  setHeader(
    'Matchup Lab',
    'Explore batter-vs-bowler tactical matchups across international formats'
  );
  const res = await api.matchups({
    batterId: state.matchupBatter,
    bowlerId: state.matchupBowler,
    format: state.format,
  });

  const batters = state.allPlayers.filter((p) => p.role !== 'Bowler');
  const bowlers = state.allPlayers.filter((p) => p.role === 'Bowler' || p.role === 'All-Rounder');

  viewContainer.innerHTML = `
    <div class="card">
      <div class="toolbar">
        <select id="matchupBatterSelect" class="select-control">
          <option value="">All Batters</option>
          ${batters.map((p) => `<option value="${p.id}" ${String(p.id) === String(state.matchupBatter) ? 'selected' : ''}>${esc(p.name)} (${p.team.code})</option>`).join('')}
        </select>
        <select id="matchupBowlerSelect" class="select-control">
          <option value="">All Bowlers</option>
          ${bowlers.map((p) => `<option value="${p.id}" ${String(p.id) === String(state.matchupBowler) ? 'selected' : ''}>${esc(p.name)} (${p.team.code})</option>`).join('')}
        </select>
        <button class="btn btn-sm" id="clearMatchupFilters">Reset</button>
        <span class="badge badge-muted">${res.total} matchups</span>
      </div>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Batter</th>
              <th>Bowler</th>
              <th>Format</th>
              <th class="num">Inns</th>
              <th class="num">Runs (Balls)</th>
              <th class="num">Outs</th>
              <th class="num">Avg</th>
              <th class="num">SR</th>
              <th class="num">Dot %</th>
              <th class="num">Edge</th>
            </tr>
          </thead>
          <tbody>
            ${res.matchups.length
              ? res.matchups
                  .map((m) => {
                    const edgeCls = m.dominance === 'Batter Edge' ? 'badge-good' : m.dominance === 'Bowler Edge' ? 'badge-warn' : 'badge-muted';
                    return `
                      <tr>
                        <td><strong>${esc(m.batter.name)}</strong> <span class="player-meta">${m.batter.team}</span></td>
                        <td><strong>${esc(m.bowler.name)}</strong> <span class="player-meta">${m.bowler.team}</span></td>
                        <td><span class="badge badge-format-${m.format}">${m.format}</span></td>
                        <td class="num">${m.innings}</td>
                        <td class="num"><strong>${m.runs}</strong> <span class="player-meta">(${m.balls}b)</span></td>
                        <td class="num">${m.dismissals}</td>
                        <td class="num">${m.average}</td>
                        <td class="num">${m.strikeRate}</td>
                        <td class="num">${m.dotPct}%</td>
                        <td class="num"><span class="badge ${edgeCls}">${esc(m.dominance)}</span></td>
                      </tr>
                    `;
                  })
                  .join('')
              : `<tr><td colspan="10" class="empty-state">No matchups found for this selection.</td></tr>`}
          </tbody>
        </table>
      </div>
    </div>
  `;

  viewContainer.querySelector('#matchupBatterSelect').addEventListener('change', (e) => {
    state.matchupBatter = e.target.value;
    renderMatchups();
  });
  viewContainer.querySelector('#matchupBowlerSelect').addEventListener('change', (e) => {
    state.matchupBowler = e.target.value;
    renderMatchups();
  });
  viewContainer.querySelector('#clearMatchupFilters').addEventListener('click', () => {
    state.matchupBatter = '';
    state.matchupBowler = '';
    renderMatchups();
  });
}

/* ---------------- VIEW 6: DATA STUDIO (CRUD + API DOCS) ---------------- */
async function renderManage() {
  setHeader(
    'Data Studio',
    'Persist new players, match performances, and matchups directly into SQLite',
    false
  );
  const health = await api.health();
  const teamOpts = state.teams.map((t) => `<option value="${t.id}">${esc(t.name)} (${t.code})</option>`).join('');
  const playerOpts = state.allPlayers.map((p) => `<option value="${p.id}">${esc(p.name)} (${p.team.code})</option>`).join('');

  viewContainer.innerHTML = `
    <section class="grid-kpis">
      <div class="kpi-card"><div class="kpi-label">Teams</div><div class="kpi-value">${health.counts.teams}</div><div class="kpi-foot">teams table</div></div>
      <div class="kpi-card"><div class="kpi-label">Players</div><div class="kpi-value">${health.counts.players}</div><div class="kpi-foot">players table</div></div>
      <div class="kpi-card sky"><div class="kpi-label">Matches</div><div class="kpi-value">${health.counts.matches}</div><div class="kpi-foot">matches table</div></div>
      <div class="kpi-card amber"><div class="kpi-label">Innings Logs</div><div class="kpi-value">${health.counts.stats}</div><div class="kpi-foot">player_match_stats</div></div>
      <div class="kpi-card amber"><div class="kpi-label">H2H Matchups</div><div class="kpi-value">${health.counts.matchups}</div><div class="kpi-foot">batter_vs_bowler</div></div>
    </section>

    <section class="grid-2">
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Log Match Performance</h2>
            <p class="card-sub">Adds an innings directly to SQLite and updates all charts</p>
          </div>
        </div>
        <form id="logStatForm" class="form-grid">
          <div class="form-field full">
            <label>Player</label>
            <select name="playerId" class="select-control" required>${playerOpts}</select>
          </div>
          <div class="form-field">
            <label>Format</label>
            <select name="format" class="select-control">
              <option value="T20I">T20I</option>
              <option value="ODI">ODI</option>
              <option value="Test">Test</option>
            </select>
          </div>
          <div class="form-field">
            <label>Opponent</label>
            <select name="opponentTeamId" class="select-control">${teamOpts}</select>
          </div>
          <div class="form-field">
            <label>Match Date</label>
            <input name="matchDate" type="date" class="input-control" value="2026-06-15" required />
          </div>
          <div class="form-field">
            <label>Venue</label>
            <input name="venue" type="text" class="input-control" placeholder="e.g. Lord's Cricket Ground" value="Wankhede Stadium, Mumbai" />
          </div>
          <div class="form-field">
            <label>Runs Scored</label>
            <input name="runsScored" type="number" min="0" class="input-control" value="64" />
          </div>
          <div class="form-field">
            <label>Balls Faced</label>
            <input name="ballsFaced" type="number" min="0" class="input-control" value="42" />
          </div>
          <div class="form-field">
            <label>Fours / Sixes</label>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
              <input name="fours" type="number" min="0" class="input-control" placeholder="4s" value="6" />
              <input name="sixes" type="number" min="0" class="input-control" placeholder="6s" value="2" />
            </div>
          </div>
          <div class="form-field">
            <label>Bowling (Wkts / Runs / Overs)</label>
            <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px">
              <input name="wickets" type="number" min="0" class="input-control" placeholder="W" value="0" />
              <input name="runsConceded" type="number" min="0" class="input-control" placeholder="R" value="0" />
              <input name="oversBowled" type="number" step="0.1" min="0" class="input-control" placeholder="Ov" value="0" />
            </div>
          </div>
          <div class="form-field full">
            <label class="form-check"><input type="checkbox" name="notOut" /> Not Out</label>
          </div>
          <div class="form-field full">
            <button type="submit" class="btn btn-primary">Save Performance to SQLite</button>
          </div>
        </form>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Add New Player</h2>
            <p class="card-sub">Create a new player record in the database</p>
          </div>
        </div>
        <form id="addPlayerForm" class="form-grid">
          <div class="form-field full">
            <label>Full Name</label>
            <input name="name" type="text" class="input-control" placeholder="e.g. Yashasvi Jaiswal" required />
          </div>
          <div class="form-field">
            <label>Team</label>
            <select name="teamId" class="select-control" required>${teamOpts}</select>
          </div>
          <div class="form-field">
            <label>Role</label>
            <select name="role" class="select-control">
              <option value="Batter">Batter</option>
              <option value="Bowler">Bowler</option>
              <option value="All-Rounder">All-Rounder</option>
              <option value="Wicketkeeper">Wicketkeeper</option>
            </select>
          </div>
          <div class="form-field">
            <label>Batting Style</label>
            <input name="battingStyle" type="text" class="input-control" value="Right-hand bat" />
          </div>
          <div class="form-field">
            <label>Bowling Style</label>
            <input name="bowlingStyle" type="text" class="input-control" value="None" />
          </div>
          <div class="form-field">
            <label>Jersey #</label>
            <input name="jerseyNumber" type="number" class="input-control" value="64" />
          </div>
          <div class="form-field">
            <label>Debut Year</label>
            <input name="debutYear" type="number" class="input-control" value="2023" />
          </div>
          <div class="form-field full">
            <label>Scouting Bio</label>
            <input name="bio" type="text" class="input-control" placeholder="Short player summary…" />
          </div>
          <div class="form-field full">
            <button type="submit" class="btn btn-primary">Create Player</button>
          </div>
        </form>
      </div>
    </section>

    <section class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">REST API Reference</h2>
          <p class="card-sub">Backend engine: Node.js HTTP server + native node:sqlite (${esc(health.engine)})</p>
        </div>
      </div>
      <div class="endpoint-list">
        <div class="endpoint-item"><span class="method method-GET">GET</span><span>/api/overview?format=&amp;season=</span></div>
        <div class="endpoint-item"><span class="method method-GET">GET</span><span>/api/players?role=&amp;team=&amp;sort=&amp;q=</span></div>
        <div class="endpoint-item"><span class="method method-GET">GET</span><span>/api/players/:id?format=&amp;season=</span></div>
        <div class="endpoint-item"><span class="method method-POST">POST</span><span>/api/players</span></div>
        <div class="endpoint-item"><span class="method method-GET">GET</span><span>/api/compare?playerA=&amp;playerB=</span></div>
        <div class="endpoint-item"><span class="method method-GET">GET</span><span>/api/matchups?batterId=&amp;bowlerId=</span></div>
        <div class="endpoint-item"><span class="method method-POST">POST</span><span>/api/stats</span></div>
        <div class="endpoint-item"><span class="method method-DELETE">DELETE</span><span>/api/stats/:id</span></div>
      </div>
    </section>
  `;

  viewContainer.querySelector('#logStatForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      const payload = {
        playerId: Number(fd.get('playerId')),
        format: fd.get('format'),
        opponentTeamId: Number(fd.get('opponentTeamId')),
        matchDate: fd.get('matchDate'),
        venue: fd.get('venue'),
        runsScored: Number(fd.get('runsScored') || 0),
        ballsFaced: Number(fd.get('ballsFaced') || 0),
        fours: Number(fd.get('fours') || 0),
        sixes: Number(fd.get('sixes') || 0),
        notOut: fd.get('notOut') === 'on',
        wickets: Number(fd.get('wickets') || 0),
        runsConceded: Number(fd.get('runsConceded') || 0),
        oversBowled: Number(fd.get('oversBowled') || 0),
      };
      await api.logStat(payload);
      showToast('Performance logged into SQLite!');
      await hydrateReferenceData();
      renderManage();
    } catch (err) {
      showToast(err.message, true);
    }
  });

  viewContainer.querySelector('#addPlayerForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      const res = await api.createPlayer({
        name: fd.get('name'),
        teamId: Number(fd.get('teamId')),
        role: fd.get('role'),
        battingStyle: fd.get('battingStyle'),
        bowlingStyle: fd.get('bowlingStyle'),
        jerseyNumber: fd.get('jerseyNumber'),
        debutYear: Number(fd.get('debutYear')),
        bio: fd.get('bio'),
      });
      showToast(`Created ${res.player.name}!`);
      await hydrateReferenceData();
      renderManage();
    } catch (err) {
      showToast(err.message, true);
    }
  });
}

/* ---------------- GLOBAL EVENTS & TOOLTIP ---------------- */
document.querySelectorAll('.nav-item').forEach((btn) => {
  btn.addEventListener('click', () => navigate(btn.dataset.view));
});

document.querySelectorAll('#formatFilter .seg-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#formatFilter .seg-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    state.format = btn.dataset.format;
    if (state.view === 'players') updatePlayersTable();
    else renderCurrentView();
  });
});

seasonFilter.addEventListener('change', (e) => {
  state.season = e.target.value;
  if (state.view === 'players') updatePlayersTable();
  else renderCurrentView();
});

document.getElementById('mobileMenuBtn').addEventListener('click', () => {
  document.getElementById('sidebar').classList.toggle('open');
});

// Theme Toggle
const themeToggle = document.getElementById('themeToggle');
const savedTheme = localStorage.getItem('creaseiq-theme') || 'dark';
document.documentElement.setAttribute('data-theme', savedTheme);
function syncThemeLabel() {
  const t = document.documentElement.getAttribute('data-theme');
  document.getElementById('themeIcon').textContent = t === 'dark' ? '☀' : '☾';
  document.getElementById('themeLabel').textContent = t === 'dark' ? 'Light mode' : 'Dark mode';
}
syncThemeLabel();
themeToggle.addEventListener('click', () => {
  const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  localStorage.setItem('creaseiq-theme', next);
  syncThemeLabel();
});

// Delegated SVG Chart Tooltip
document.addEventListener('pointermove', (e) => {
  const target = e.target.closest?.('[data-tip]');
  if (!target) {
    tooltipEl.hidden = true;
    return;
  }
  const [title, body] = target.dataset.tip.split('|');
  tooltipEl.innerHTML = `<strong>${esc(title)}</strong>${body ? `<span>${esc(body)}</span>` : ''}`;
  tooltipEl.hidden = false;
  const x = Math.min(window.innerWidth - 255, e.clientX + 14);
  const y = Math.min(window.innerHeight - 80, e.clientY + 14);
  tooltipEl.style.left = `${x}px`;
  tooltipEl.style.top = `${y}px`;
});
document.addEventListener('pointerleave', () => {
  tooltipEl.hidden = true;
});

function parseHash() {
  const hash = location.hash.replace(/^#/, '');
  if (!hash) return { view: 'overview' };
  if (hash.startsWith('player/')) {
    return { view: 'player', playerId: Number(hash.split('/')[1]) };
  }
  if (['overview', 'players', 'compare', 'matchups', 'manage'].includes(hash)) {
    return { view: hash };
  }
  return { view: 'overview' };
}

(async function bootstrap() {
  try {
    await hydrateReferenceData();
    const initial = parseHash();
    navigate(initial.view, initial);
  } catch (err) {
    viewContainer.innerHTML = `<div class="card empty-state">Failed to connect to CreaseIQ API: ${esc(err.message)}</div>`;
  }
})();
