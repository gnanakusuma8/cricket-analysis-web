// Handcrafted responsive SVG chart primitives with zero external dependencies.

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function niceMax(val) {
  if (val <= 0) return 10;
  const pow = 10 ** Math.floor(Math.log10(val));
  const scaled = val / pow;
  if (scaled <= 1.2) return 1.2 * pow;
  if (scaled <= 2) return 2 * pow;
  if (scaled <= 5) return 5 * pow;
  if (scaled <= 8) return 8 * pow;
  return 10 * pow;
}

/** Compact inline sparkline for leaderboard & form cards. */
export function sparklineSvg(values, color = '#10b981', width = 88, height = 26) {
  if (!values || values.length < 2) {
    return `<svg viewBox="0 0 ${width} ${height}" width="${width}" height="${height}"></svg>`;
  }
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const span = Math.max(1, max - min);
  const pad = 3;
  const pts = values.map((v, i) => {
    const x = pad + (i / (values.length - 1)) * (width - pad * 2);
    const y = height - pad - ((v - min) / span) * (height - pad * 2);
    return [x, y];
  });
  const line = pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const last = pts[pts.length - 1];
  return `
    <svg viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" aria-hidden="true">
      <path d="${line}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="2.8" fill="${color}"/>
    </svg>
  `;
}

/** Circular 0-100 form score gauge. */
export function formGaugeSvg(score = 0, size = 76) {
  const s = Math.max(0, Math.min(100, Math.round(score)));
  const r = 30;
  const circ = 2 * Math.PI * r;
  const offset = circ * (1 - s / 100);
  const color = s >= 70 ? '#10b981' : s >= 45 ? '#f59e0b' : '#f43f5e';
  return `
    <svg viewBox="0 0 76 76" width="${size}" height="${size}" aria-label="Form index ${s}">
      <circle cx="38" cy="38" r="${r}" fill="none" stroke="rgba(148,163,184,0.18)" stroke-width="7"/>
      <circle cx="38" cy="38" r="${r}" fill="none" stroke="${color}" stroke-width="7"
        stroke-linecap="round" stroke-dasharray="${circ.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}"
        transform="rotate(-90 38 38)"/>
      <text x="38" y="36" text-anchor="middle" dominant-baseline="middle" fill="var(--text)" font-size="18" font-weight="800">${s}</text>
      <text x="38" y="51" text-anchor="middle" fill="var(--text-dim)" font-size="8" font-weight="700" letter-spacing="0.06em">FORM</text>
    </svg>
  `;
}

/** Batting Average vs Strike Rate Scatter Plot (bubbles sized by runs). */
export function scatterChartSvg(points) {
  if (!points || !points.length) {
    return `<div class="empty-state">No batting scatter data for this filter.</div>`;
  }
  const W = 620;
  const H = 290;
  const pad = { top: 20, right: 24, bottom: 42, left: 48 };
  const innerW = W - pad.left - pad.right;
  const innerH = H - pad.top - pad.bottom;

  const minAvg = Math.max(0, Math.floor(Math.min(...points.map((p) => p.average)) / 10) * 10 - 5);
  const maxAvg = Math.ceil(Math.max(...points.map((p) => p.average), 40) / 10) * 10 + 5;
  const minSr = Math.max(0, Math.floor(Math.min(...points.map((p) => p.strikeRate)) / 20) * 20 - 10);
  const maxSr = Math.ceil(Math.max(...points.map((p) => p.strikeRate), 120) / 20) * 20 + 10;
  const maxRuns = Math.max(...points.map((p) => p.runs), 100);

  const sx = (v) => pad.left + ((v - minAvg) / Math.max(1, maxAvg - minAvg)) * innerW;
  const sy = (v) => pad.top + innerH - ((v - minSr) / Math.max(1, maxSr - minSr)) * innerH;

  let grid = '';
  for (let i = 0; i <= 4; i++) {
    const yVal = minSr + ((maxSr - minSr) * i) / 4;
    const y = sy(yVal);
    grid += `<line x1="${pad.left}" y1="${y}" x2="${W - pad.right}" y2="${y}" stroke="var(--border)" stroke-dasharray="3 4"/>`;
    grid += `<text x="${pad.left - 8}" y="${y + 4}" text-anchor="end" fill="var(--text-dim)" font-size="11">${Math.round(yVal)}</text>`;
  }
  for (let i = 0; i <= 5; i++) {
    const xVal = minAvg + ((maxAvg - minAvg) * i) / 5;
    const x = sx(xVal);
    grid += `<line x1="${x}" y1="${pad.top}" x2="${x}" y2="${H - pad.bottom}" stroke="var(--border)" stroke-dasharray="3 4"/>`;
    grid += `<text x="${x}" y="${H - pad.bottom + 18}" text-anchor="middle" fill="var(--text-dim)" font-size="11">${Math.round(xVal)}</text>`;
  }

  const midAvg = sx(points.reduce((s, p) => s + p.average, 0) / points.length);
  const midSr = sy(points.reduce((s, p) => s + p.strikeRate, 0) / points.length);

  const bubbles = points
    .map((p) => {
      const cx = sx(p.average);
      const cy = sy(p.strikeRate);
      const r = 6 + Math.sqrt(p.runs / maxRuns) * 14;
      const tip = `${p.name} (${p.teamCode})|Avg: ${p.average} · SR: ${p.strikeRate} · Runs: ${p.runs}`;
      return `
        <g class="scatter-point" data-player-id="${p.id}" data-tip="${esc(tip)}" style="cursor:pointer">
          <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r.toFixed(1)}" fill="${p.color}" fill-opacity="0.72" stroke="#fff" stroke-opacity="0.65" stroke-width="1.3"/>
          <text x="${cx.toFixed(1)}" y="${(cy - r - 4).toFixed(1)}" text-anchor="middle" fill="var(--text-muted)" font-size="10" font-weight="600">${esc(p.name.split(' ').slice(-1)[0])}</text>
        </g>
      `;
    })
    .join('');

  return `
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Batting Average versus Strike Rate scatter chart">
      ${grid}
      <line x1="${midAvg}" y1="${pad.top}" x2="${midAvg}" y2="${H - pad.bottom}" stroke="var(--accent)" stroke-opacity="0.35" stroke-dasharray="5 5"/>
      <line x1="${pad.left}" y1="${midSr}" x2="${W - pad.right}" y2="${midSr}" stroke="var(--accent)" stroke-opacity="0.35" stroke-dasharray="5 5"/>
      <text x="${pad.left + innerW / 2}" y="${H - 8}" text-anchor="middle" fill="var(--text-muted)" font-size="11" font-weight="700">Batting Average</text>
      <text x="14" y="${pad.top + innerH / 2}" text-anchor="middle" fill="var(--text-muted)" font-size="11" font-weight="700" transform="rotate(-90 14 ${pad.top + innerH / 2})">Strike Rate</text>
      ${bubbles}
    </svg>
  `;
}

/** Season Runs Bar Chart. */
export function barChartSvg(items, { valueKey = 'runs', labelKey = 'season', color = '#10b981', suffix = '' } = {}) {
  if (!items || !items.length) {
    return `<div class="empty-state">No data available for chart.</div>`;
  }
  const W = 500;
  const H = 250;
  const pad = { top: 22, right: 16, bottom: 36, left: 48 };
  const innerW = W - pad.left - pad.right;
  const innerH = H - pad.top - pad.bottom;

  const maxV = niceMax(Math.max(...items.map((d) => Number(d[valueKey]) || 0), 1));
  const step = innerW / items.length;
  const barW = Math.min(44, step * 0.58);

  let grid = '';
  for (let i = 0; i <= 4; i++) {
    const val = (maxV * i) / 4;
    const y = pad.top + innerH - (i / 4) * innerH;
    grid += `<line x1="${pad.left}" y1="${y}" x2="${W - pad.right}" y2="${y}" stroke="var(--border)" stroke-dasharray="3 4"/>`;
    grid += `<text x="${pad.left - 8}" y="${y + 4}" text-anchor="end" fill="var(--text-dim)" font-size="11">${Math.round(val)}</text>`;
  }

  const bars = items
    .map((d, i) => {
      const val = Number(d[valueKey]) || 0;
      const h = (val / maxV) * innerH;
      const x = pad.left + i * step + (step - barW) / 2;
      const y = pad.top + innerH - h;
      const tip = `${d[labelKey]}|${val.toLocaleString()}${suffix} (${d.matches || 0} matches)`;
      return `
        <g data-tip="${esc(tip)}" style="cursor:pointer">
          <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(2, h).toFixed(1)}" rx="6" fill="${color}" fill-opacity="0.88"/>
          <text x="${(x + barW / 2).toFixed(1)}" y="${Math.max(12, y - 6).toFixed(1)}" text-anchor="middle" fill="var(--text-muted)" font-size="10.5" font-weight="700">${val.toLocaleString()}</text>
          <text x="${(x + barW / 2).toFixed(1)}" y="${H - 14}" text-anchor="middle" fill="var(--text-dim)" font-size="11" font-weight="600">${esc(d[labelKey])}</text>
        </g>
      `;
    })
    .join('');

  return `
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Season bar chart">
      ${grid}
      ${bars}
    </svg>
  `;
}

/** Form trend bar + rolling average line chart for an individual player. */
export function formTrendChartSvg(series, isBowler = false) {
  if (!series || !series.length) {
    return `<div class="empty-state">No appearances recorded for the selected filter.</div>`;
  }
  const W = 680;
  const H = 265;
  const pad = { top: 24, right: 20, bottom: 42, left: 44 };
  const innerW = W - pad.left - pad.right;
  const innerH = H - pad.top - pad.bottom;

  const vals = series.map((s) => (isBowler ? s.wickets : s.runs));
  const rolling = series.map((s) => (isBowler ? s.rollingWkts : s.rollingRuns));
  const maxV = isBowler ? Math.max(5, niceMax(Math.max(...vals, 1))) : niceMax(Math.max(...vals, 20));

  const step = innerW / series.length;
  const barW = Math.min(28, step * 0.56);
  const sy = (v) => pad.top + innerH - (v / maxV) * innerH;

  let grid = '';
  for (let i = 0; i <= 4; i++) {
    const v = (maxV * i) / 4;
    const y = sy(v);
    grid += `<line x1="${pad.left}" y1="${y}" x2="${W - pad.right}" y2="${y}" stroke="var(--border)" stroke-dasharray="3 4"/>`;
    grid += `<text x="${pad.left - 8}" y="${y + 4}" text-anchor="end" fill="var(--text-dim)" font-size="11">${isBowler ? v.toFixed(1) : Math.round(v)}</text>`;
  }

  const bars = series
    .map((s, i) => {
      const v = vals[i];
      const h = (v / maxV) * innerH;
      const x = pad.left + i * step + (step - barW) / 2;
      const y = sy(v);
      const fill = isBowler
        ? v >= 3 ? '#10b981' : '#38bdf8'
        : v >= 50 ? '#10b981' : v >= 25 ? '#38bdf8' : 'rgba(148,163,184,0.45)';
      const tip = isBowler
        ? `vs ${s.opponent} (${s.format}) · ${s.date}|${s.wickets}/${s.runsConceded} in ${s.overs} ov (Econ ${s.economy})`
        : `vs ${s.opponent} (${s.format}) · ${s.date}|${s.runs}${s.notOut ? '*' : ''} (${s.balls}b) · SR ${s.strikeRate}`;
      const showLabel = series.length <= 12 || i % 2 === 0 || i === series.length - 1;
      return `
        <g data-tip="${esc(tip)}" style="cursor:pointer">
          <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(2, h).toFixed(1)}" rx="4" fill="${fill}" fill-opacity="0.86"/>
          ${showLabel ? `<text x="${(x + barW / 2).toFixed(1)}" y="${H - 18}" text-anchor="middle" fill="var(--text-dim)" font-size="10">${esc(s.opponent)}</text>` : ''}
        </g>
      `;
    })
    .join('');

  const linePts = series.map((_, i) => {
    const x = pad.left + i * step + step / 2;
    const y = sy(rolling[i]);
    return [x, y];
  });
  const pathD = linePts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const dots = linePts
    .map(([x, y], i) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.4" fill="#f59e0b" stroke="var(--bg-card)" stroke-width="1.4" data-tip="${esc(`3-match rolling avg|${rolling[i]} ${isBowler ? 'wkts' : 'runs'}`)}"/>`)
    .join('');

  return `
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Innings form trend chart">
      ${grid}
      ${bars}
      <path d="${pathD}" fill="none" stroke="#f59e0b" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
      ${dots}
    </svg>
  `;
}

/** 6-axis Radar Chart for single player or overlaid head-to-head comparison. */
export function radarChartSvg(seriesA, seriesB = null, { nameA = 'Player A', nameB = 'Player B', colorA = '#10b981', colorB = '#f59e0b' } = {}) {
  const axes = seriesA || [];
  if (!axes.length) return `<div class="empty-state">No radar metrics available.</div>`;

  const size = 340;
  const cx = size / 2;
  const cy = size / 2;
  const radius = 108;
  const n = axes.length;

  const pointAt = (idx, ratio) => {
    const angle = (Math.PI * 2 * idx) / n - Math.PI / 2;
    return [cx + Math.cos(angle) * radius * ratio, cy + Math.sin(angle) * radius * ratio];
  };

  let web = '';
  for (const level of [0.25, 0.5, 0.75, 1]) {
    const pts = axes.map((_, i) => pointAt(i, level).map((v) => v.toFixed(1)).join(',')).join(' ');
    web += `<polygon points="${pts}" fill="none" stroke="var(--border-strong)" stroke-opacity="${level === 1 ? 0.65 : 0.35}" stroke-width="1"/>`;
  }
  for (let i = 0; i < n; i++) {
    const [x, y] = pointAt(i, 1);
    const [lx, ly] = pointAt(i, 1.24);
    web += `<line x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="var(--border)" stroke-width="1"/>`;
    web += `<text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="middle" dominant-baseline="middle" fill="var(--text-muted)" font-size="11" font-weight="700">${esc(axes[i].label)}</text>`;
  }

  const buildPoly = (items, color, label) => {
    const pts = items.map((d, i) => pointAt(i, Math.max(0.05, d.value / 100)));
    const polyStr = pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
    const dots = pts
      .map(([x, y], i) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.8" fill="${color}" stroke="var(--bg-card)" stroke-width="1.3" data-tip="${esc(`${label} — ${items[i].label}|Score: ${items[i].value}/100`)}"/>`)
      .join('');
    return `
      <polygon points="${polyStr}" fill="${color}" fill-opacity="0.22" stroke="${color}" stroke-width="2.2"/>
      ${dots}
    `;
  };

  return `
    <svg viewBox="0 0 ${size} ${size}" style="max-width:360px;margin:0 auto" role="img" aria-label="Skill profile radar chart">
      ${web}
      ${buildPoly(seriesA, colorA, nameA)}
      ${seriesB ? buildPoly(seriesB, colorB, nameB) : ''}
    </svg>
  `;
}

/** Dual-series season comparison line chart. */
export function dualLineChartSvg(data, metricKey, { nameA = 'A', nameB = 'B', colorA = '#10b981', colorB = '#f59e0b', unit = '' } = {}) {
  if (!data || !data.length) {
    return `<div class="empty-state">No overlapping season data available.</div>`;
  }
  const W = 540;
  const H = 250;
  const pad = { top: 20, right: 22, bottom: 38, left: 48 };
  const innerW = W - pad.left - pad.right;
  const innerH = H - pad.top - pad.bottom;

  const valsA = data.map((d) => Number(d.a[metricKey]) || 0);
  const valsB = data.map((d) => Number(d.b[metricKey]) || 0);
  const maxV = niceMax(Math.max(...valsA, ...valsB, 1));

  const sx = (i) => data.length === 1 ? pad.left + innerW / 2 : pad.left + (i / (data.length - 1)) * innerW;
  const sy = (v) => pad.top + innerH - (v / maxV) * innerH;

  let grid = '';
  for (let i = 0; i <= 4; i++) {
    const val = (maxV * i) / 4;
    const y = sy(val);
    grid += `<line x1="${pad.left}" y1="${y}" x2="${W - pad.right}" y2="${y}" stroke="var(--border)" stroke-dasharray="3 4"/>`;
    grid += `<text x="${pad.left - 8}" y="${y + 4}" text-anchor="end" fill="var(--text-dim)" font-size="11">${Math.round(val)}</text>`;
  }
  const xLabels = data
    .map((d, i) => `<text x="${sx(i).toFixed(1)}" y="${H - 14}" text-anchor="middle" fill="var(--text-dim)" font-size="11" font-weight="600">${d.season}</text>`)
    .join('');

  const drawSeries = (vals, color, label) => {
    const path = vals.map((v, i) => `${i === 0 ? 'M' : 'L'}${sx(i).toFixed(1)},${sy(v).toFixed(1)}`).join(' ');
    const dots = vals
      .map((v, i) => `<circle cx="${sx(i).toFixed(1)}" cy="${sy(v).toFixed(1)}" r="4.5" fill="${color}" stroke="var(--bg-card)" stroke-width="1.5" data-tip="${esc(`${label} (${data[i].season})|${v}${unit}`)}" style="cursor:pointer"/>`)
      .join('');
    return `<path d="${path}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>${dots}`;
  };

  return `
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Dual player season trend chart">
      ${grid}
      ${xLabels}
      ${drawSeries(valsA, colorA, nameA)}
      ${drawSeries(valsB, colorB, nameB)}
    </svg>
  `;
}

/** Format-by-format grouped bar chart comparing two players. */
export function groupedBarChartSvg(splitsA, splitsB, metricFn, { nameA = 'A', nameB = 'B', colorA = '#10b981', colorB = '#f59e0b' } = {}) {
  const formats = ['Test', 'ODI', 'T20I'];
  const W = 500;
  const H = 240;
  const pad = { top: 20, right: 20, bottom: 38, left: 48 };
  const innerW = W - pad.left - pad.right;
  const innerH = H - pad.top - pad.bottom;

  const mapA = new Map((splitsA || []).map((s) => [s.format, metricFn(s)]));
  const mapB = new Map((splitsB || []).map((s) => [s.format, metricFn(s)]));
  const allVals = formats.flatMap((f) => [mapA.get(f) || 0, mapB.get(f) || 0]);
  const maxV = niceMax(Math.max(...allVals, 1));

  let grid = '';
  for (let i = 0; i <= 4; i++) {
    const val = (maxV * i) / 4;
    const y = pad.top + innerH - (i / 4) * innerH;
    grid += `<line x1="${pad.left}" y1="${y}" x2="${W - pad.right}" y2="${y}" stroke="var(--border)" stroke-dasharray="3 4"/>`;
    grid += `<text x="${pad.left - 8}" y="${y + 4}" text-anchor="end" fill="var(--text-dim)" font-size="11">${Math.round(val)}</text>`;
  }

  const groupW = innerW / formats.length;
  const barW = Math.min(34, groupW * 0.28);

  const bars = formats
    .map((fmt, i) => {
      const vA = mapA.get(fmt) || 0;
      const vB = mapB.get(fmt) || 0;
      const center = pad.left + i * groupW + groupW / 2;
      const hA = (vA / maxV) * innerH;
      const hB = (vB / maxV) * innerH;
      const yA = pad.top + innerH - hA;
      const yB = pad.top + innerH - hB;
      return `
        <g>
          <rect x="${(center - barW - 3).toFixed(1)}" y="${yA.toFixed(1)}" width="${barW}" height="${Math.max(2, hA).toFixed(1)}" rx="5" fill="${colorA}" data-tip="${esc(`${nameA} · ${fmt}|${vA}`)}" style="cursor:pointer"/>
          <text x="${(center - barW / 2 - 3).toFixed(1)}" y="${Math.max(12, yA - 5).toFixed(1)}" text-anchor="middle" fill="var(--text-muted)" font-size="10.5" font-weight="700">${vA}</text>
          <rect x="${(center + 3).toFixed(1)}" y="${yB.toFixed(1)}" width="${barW}" height="${Math.max(2, hB).toFixed(1)}" rx="5" fill="${colorB}" data-tip="${esc(`${nameB} · ${fmt}|${vB}`)}" style="cursor:pointer"/>
          <text x="${(center + barW / 2 + 3).toFixed(1)}" y="${Math.max(12, yB - 5).toFixed(1)}" text-anchor="middle" fill="var(--text-muted)" font-size="10.5" font-weight="700">${vB}</text>
          <text x="${center.toFixed(1)}" y="${H - 14}" text-anchor="middle" fill="var(--text-dim)" font-size="11.5" font-weight="700">${fmt}</text>
        </g>
      `;
    })
    .join('');

  return `
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Format comparison bar chart">
      ${grid}
      ${bars}
    </svg>
  `;
}
