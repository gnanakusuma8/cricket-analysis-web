const JSON_HEADERS = { 'Content-Type': 'application/json' };

async function request(url, options = {}) {
  const res = await fetch(url, {
    headers: options.body ? JSON_HEADERS : undefined,
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

function buildQuery(params = {}) {
  const qs = new URLSearchParams();
  for (const [key, val] of Object.entries(params)) {
    if (val !== undefined && val !== null && val !== '') {
      qs.set(key, String(val));
    }
  }
  const str = qs.toString();
  return str ? `?${str}` : '';
}

export const api = {
  health: () => request('/api/health'),
  teams: () => request('/api/teams'),
  overview: (params) => request(`/api/overview${buildQuery(params)}`),
  players: (params) => request(`/api/players${buildQuery(params)}`),
  player: (id, params) => request(`/api/players/${id}${buildQuery(params)}`),
  createPlayer: (payload) => request('/api/players', { method: 'POST', body: JSON.stringify(payload) }),
  deletePlayer: (id) => request(`/api/players/${id}`, { method: 'DELETE' }),
  compare: (playerA, playerB, params) =>
    request(`/api/compare${buildQuery({ playerA, playerB, ...params })}`),
  matchups: (params) => request(`/api/matchups${buildQuery(params)}`),
  createMatchup: (payload) => request('/api/matchups', { method: 'POST', body: JSON.stringify(payload) }),
  matches: (params) => request(`/api/matches${buildQuery(params)}`),
  logStat: (payload) => request('/api/stats', { method: 'POST', body: JSON.stringify(payload) }),
  deleteStat: (id) => request(`/api/stats/${id}`, { method: 'DELETE' }),
};
