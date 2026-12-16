{
// Redirect old Library tab links that now live on other pages
(function(){
  var h=decodeURIComponent(location.hash.slice(1));
  var sp=new URLSearchParams(location.search);
  var t=sp.get('tab')||h;
  if(t==='projects'){location.replace('/lab#projects');return;}
  if(t==='tools')   {location.replace('/lab#tools');   return;}
  if(t==='nook')    {location.replace('/nook');         return;}
  if(t==='train')   {location.replace('/train');        return;}
})();

const D = JSON.parse(document.getElementById('data').textContent);

// Spine colours — reference CSS variables from theme.css (no hex in JS).
const FC = {
  'Short Story':     'var(--spine-short-story)',
  'Screenplay':      'var(--spine-screenplay)',
  'Poem':            'var(--spine-poem)',
  'Rap':             'var(--spine-rap)',
  'Essay':           'var(--spine-essay)',
  'Memoir':          'var(--spine-memoir)',
  'Newsletter Post': 'var(--spine-post)',
  'StagePlay':       'var(--spine-rap)',
  'Song':            'var(--spine-rap)',
  'Anthology':       'var(--spine-rap)',
};
const DEWEY_LABELS = { '100': 'Philosophy & Meaning', '808': 'Writing & Learning', '650': 'Work & Business', '600': 'Technology' };

const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const $ = id => document.getElementById(id);

const seen = {};
const uid = base => { let id = base, n = 2; while (seen[id]) id = base + '-' + n++; seen[id] = 1; return id; };
const stories = D.stories.map(s => ({ ...s, id: uid('s-' + (s.w || slug(s.t))) }));
const posts = D.posts.map(p => ({ ...p, id: uid('p-' + slug(p.url.split('/p/')[1] || p.t)), yr: p.d.slice(0, 4) }));
const tools = D.tools.map(t => ({ ...t, id: uid('t-' + slug(t.t)) }));
const projects = (D.projects || []).map(p => ({ ...p, id: uid('x-' + slug(p.t)), url: p.links[0]?.[1] || '' }));
const books = (D.books || []).map((b, i) => ({ ...b, id: 'b-' + i, yr: (b.lastRead || '').slice(0, 4) }));

// notionBooks lookup (by normalised title and by Notion page id)
const notionBooksMap = {};
const notionBooksByNid = {};
for (const nb of (D.notionBooks || [])) {
  const key = (nb.t || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  if (key) notionBooksMap[key] = nb;
  if (nb.nid) notionBooksByNid[nb.nid] = nb;
}
function getNotionBook(b) {
  const key = (b.title || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  return notionBooksMap[key] || null;
}

const span = p => {
  const f = d => new Date(d.length > 7 ? d + 'T12:00' : d + '-15T12:00').toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
  return f(p.d) + (p.ongoing ? ' – Ongoing' : p.end ? ' – ' + f(p.end) : '');
};
const stars = r => {
  if (r === null || r === undefined) return '';
  const full = Math.floor(r), half = r - full >= 0.5 ? 1 : 0, empty = 5 - full - half;
  return '<span class="stars" aria-label="' + r + ' stars">'+
    '★'.repeat(full) + (half ? '½' : '') + '<span style="opacity:.3">' + '★'.repeat(empty) + '</span></span>';
};

const TINT = s => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360; return `hsl(${h} 35% 55%)`; };
const tag = s => s ? `<span class="tag" style="--t:color-mix(in srgb,${esc(FC[s] || 'var(--accent)')} 20%,var(--bg))">${esc(s)}</span>` : '';
const thumb = (x, label, cls = '') => `<div class="th ${cls}" style="--fc:${FC[x.f] || TINT(x.t)}"><span>${esc(label)}</span>${x.img ? `<img loading="lazy" alt="" src="${esc(x.img)}" onerror="this.remove()">` : ''}</div>`;
const fmtD = d => new Date(d + 'T12:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

// ── Cross-pollination helpers ─────────────────────────────────────────────────

function crossSuggest(themes, threads, excludeIds, max) {
  if (!themes.length && !threads.length) return [];
  const scored = [];
  for (const s of stories) {
    if (excludeIds.has(s.id)) continue;
    const n = (s.themes || []).filter(t => themes.includes(t)).length
            + (s.thread  || []).filter(t => threads.includes(t)).length;
    if (n > 0) scored.push({ n, item: s, kind: 'story', mainIdea: s.mainIdea || '' });
  }
  for (const p of posts) {
    if (excludeIds.has(p.id)) continue;
    const n = (p.themes || []).filter(t => themes.includes(t)).length
            + (p.thread  || []).filter(t => threads.includes(t)).length;
    if (n > 0) scored.push({ n, item: p, kind: 'post', mainIdea: p.mainIdea || '' });
  }
  for (const b of books) {
    if (excludeIds.has(b.id)) continue;
    const nb = getNotionBook(b);
    if (!nb) continue;
    const n = (nb.themes || []).filter(t => themes.includes(t)).length
            + (nb.thread  || []).filter(t => threads.includes(t)).length;
    if (n > 0) scored.push({ n, item: b, kind: 'book', mainIdea: nb.mainIdea || '' });
  }
  scored.sort((a, b) => b.n - a.n);
  return scored.slice(0, max);
}

function buildKgStrip(label, suggestions) {
  if (!suggestions.length) return '';
  const cards = suggestions.map(({ item, kind, mainIdea, curated, kgLabel, why }) => {
    const typeLabelMap = { story: 'Story', post: 'Newsletter', book: 'Book', site: 'Project' };
    const typeLabel = typeLabelMap[kind] || 'Story';
    const title = item.t || item.title || '';
    const url = item.url || '';
    const topLine = curated && kgLabel ? `<span class="xp-kind">${esc(kgLabel)}</span>` : '';
    const bottomLine = curated && why
      ? `<span class="xp-why">${esc(why)}</span>`
      : (mainIdea ? `<span class="xp-idea">${esc(mainIdea)}</span>` : '');
    const inner = `${topLine}<span class="xp-type">${esc(typeLabel)}</span><span class="xp-title">${esc(title)}</span>${bottomLine}`;
    if (kind === 'story' && item.readOnSite && item.nid) {
      const meta = [item.f, item.wc ? item.wc.toLocaleString() + ' words' : ''].filter(Boolean).join(' · ');
      return `<button class="xp-card read-inline" data-nid="${esc(item.nid)}" data-type="story" data-t="${esc(title)}" data-meta="${esc(meta)}" data-url="${esc(url)}">${inner}</button>`;
    }
    if (url) {
      const ext = url.startsWith('http');
      return `<a class="xp-card" href="${esc(url)}"${ext ? ' target="_blank" rel="noopener noreferrer"' : ''}>${inner}</a>`;
    }
    return `<div class="xp-card">${inner}</div>`;
  }).join('');
  return `<div class="xp-strip"><p class="xp-lbl">${esc(label)}</p>${cards}</div>`;
}

function resolveRelated(nb) {
  if (!nb) return [];
  const items = [];
  for (const nid of (nb.relatedPosts || [])) {
    if (items.length >= 3) break;
    const p = posts.find(x => x.nid === nid);
    if (p) items.push({ item: p, kind: 'post', mainIdea: p.mainIdea || '' });
  }
  for (const nid of (nb.relatedStories || [])) {
    if (items.length >= 3) break;
    const s = stories.find(x => x.nid === nid);
    if (s) items.push({ item: s, kind: 'story', mainIdea: s.mainIdea || '' });
  }
  for (const nid of (nb.relatedBooks || [])) {
    if (items.length >= 3) break;
    const nbRel = notionBooksByNid[nid];
    if (!nbRel) continue;
    const key = (nbRel.t || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const bRel = books.find(bk => (bk.title || '').toLowerCase().replace(/[^a-z0-9]/g, '') === key);
    if (bRel) items.push({ item: bRel, kind: 'book', mainIdea: nbRel.mainIdea || '' });
  }
  return items;
}

// ── Curated connections ───────────────────────────────────────────────────────

const _conns = (D.connections || []);
const _connsByNid = {};
for (const c of _conns) {
  for (const ep of c.ends) {
    (_connsByNid[ep.nid] ??= []).push(c);
  }
}

function _resolveEndpoint(ep) {
  if (ep.type === 'story') return stories.find(s => s.nid === ep.nid) || null;
  if (ep.type === 'post')  return posts.find(p => p.nid === ep.nid)   || null;
  if (ep.type === 'site')  return tools.find(t => t.nid === ep.nid) || projects.find(p => p.nid === ep.nid) || null;
  if (ep.type === 'book') {
    const nb = notionBooksByNid[ep.nid];
    if (!nb) return null;
    const key = (nb.t || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    return books.find(b => (b.title || '').toLowerCase().replace(/[^a-z0-9]/g, '') === key) || null;
  }
  return null;
}

function _connKindLabel(c, viewNid) {
  if (c.kind === 'Same idea from another angle') return 'SAME IDEA, ANOTHER ANGLE';
  if (c.kind === 'Contradicts') return 'THE OTHER SIDE';
  if (c.fromHint && c.toHint) {
    const fromEp = c.ends.find(ep => {
      const item = _resolveEndpoint(ep);
      return item && (item.t || item.title || '').toLowerCase().startsWith(c.fromHint);
    });
    if (fromEp) return fromEp.nid === viewNid ? 'WHERE THIS LED' : 'WHERE THIS CAME FROM';
  }
  return 'BUILDS ON THIS';
}

function curatedForItem(nid) {
  return (_connsByNid[nid] || []).map(c => {
    const otherEp = c.ends.find(ep => ep.nid !== nid);
    if (!otherEp) return null;
    const item = _resolveEndpoint(otherEp);
    if (!item) return null;
    return { item, kind: otherEp.type, kgLabel: _connKindLabel(c, nid), why: c.why, curated: true, mainIdea: '' };
  }).filter(Boolean);
}

/* ── theme toggle ── */
(function () {
  const btn = $('theme-toggle');
  const sun  = $('icon-sun');
  const moon = $('icon-moon');
  if (!btn) return;

  function applyTheme(t) {
    document.documentElement.setAttribute('data-theme', t);
    try { localStorage.setItem('theme', t); } catch (e) {}
    const isDark = t === 'dark';
    sun.style.display  = isDark ? '' : 'none';
    moon.style.display = isDark ? 'none' : '';
    btn.setAttribute('aria-label', isDark ? 'Switch to light theme' : 'Switch to dark theme');
  }

  const current = document.documentElement.getAttribute('data-theme') ||
    (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  applyTheme(current);

  btn.addEventListener('click', () => {
    const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    applyTheme(next);
  });
})();

/* ── build tracker ── */
const made = [
  ...stories.map(s => ({ k: 'Story',      d: s.d, t: (s.w ? 'Week ' + s.w + ': ' : '') + s.t, id: s.id, url: s.url })),
  ...posts.map(p =>   ({ k: 'Newsletter',  d: p.d, t: p.t, id: p.id, url: p.url })),
  ...tools.map(t =>   ({ k: 'Tool',        d: t.d, t: t.t, id: t.id, url: t.url })),
  ...projects.map(p => ({ k: 'Project',   d: p.d, t: p.t, id: p.id, url: '#' + p.id })),
].filter(m => !!m.d);
const wk = d => { const x = new Date(d + 'T12:00'), j = new Date(x.getFullYear(), 0, 1, 12); return [x.getFullYear(), Math.min(52, Math.floor((x - j) / 864e5 / 7))]; };
const mon = d => { const x = new Date(d + 'T12:00'); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x.toISOString().slice(0, 10); };
let kind = '', selCell = '';

function tracker() {
  const items = made.filter(m => !kind || m.k === kind), by = {}, yrs = {};
  for (const m of items) { const [y, w] = wk(m.d); (by[y + '-' + w] ??= []).push(m); yrs[y] = (yrs[y] || 0) + 1; }
  const ws = [...new Set(items.map(m => mon(m.d)))].sort(); let best = 0, run = 0, prev = 0;
  for (const w of ws) { const t = new Date(w).getTime(); run = prev && t - prev < 8 * 864e5 ? run + 1 : 1; best = Math.max(best, run); prev = t; }
  const now = new Date().getFullYear(), first = Math.min(now, ...items.map(m => +m.d.slice(0, 4))), Y = [];
  for (let y = now; y >= first; y--) Y.push(y);

  $('stats').innerHTML = `<div><b>${items.length}</b><span>things made</span></div><div><b>${ws.length}</b><span>weeks with something new</span></div><div><b>${best}</b><span>longest run of weeks in a row</span></div><div><b>${yrs[now] || 0}</b><span>made in ${now}</span></div>`;

  const lvl = n => `var(--heat-${Math.min(n, 4)})`;

  $('grid').innerHTML = Y.map(y =>
    `<div class="yr"><span>${y}</span><div class="cells">${Array.from({ length: 53 }, (_, w) => {
      const a = by[y + '-' + w] || [];
      return `<button data-c="${y}-${w}" aria-pressed="${selCell === y + '-' + w}" aria-label="${y} week ${w + 1}: ${a.length} made" title="${a.length ? a.length + ' made' : ''}" style="--c:${lvl(a.length)}"></button>`;
    }).join('')}</div><span>${yrs[y] || 0}</span></div>`
  ).join('');

  const det = $('det'), a = by[selCell] || []; det.hidden = !selCell;
  if (selCell) {
    const [y, w] = selCell.split('-'); const j = new Date(+y, 0, 1 + w * 7);
    det.innerHTML = `<strong>Week of ${j.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}</strong>${a.length ? `<ul>${a.map(m => `<li><span class="k">${m.k}</span><a href="${esc(m.url || '#' + m.id)}">${esc(m.t)}</a></li>`).join('')}</ul>` : '<p style="margin:6px 0 0;color:var(--muted)">Nothing published this week.</p>'}`;
  }
}

$('grid').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; selCell = selCell === b.dataset.c ? '' : b.dataset.c; tracker(); });
$('chips').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; kind = b.dataset.k; $('chips').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); selCell = ''; tracker(); });
tracker();

// Scroll the grid so the current week column is visible
(function scrollToCurrentWeek() {
  const today = new Date().toISOString().slice(0, 10);
  const [cy, cw] = wk(today);
  const btn = document.querySelector(`.cells button[data-c="${cy}-${cw}"]`);
  if (btn) btn.scrollIntoView({ inline: 'end', block: 'nearest' });
})();

/* ── Tracker / Charts toggle ── */
function showTrackerView(which) {
  const tv = $('tracker-view'), cv = $('charts-view');
  const isCharts = which === 'charts';
  tv.hidden = isCharts;
  cv.hidden = !isCharts;
  $('tab-tracker').setAttribute('aria-pressed', !isCharts);
  $('tab-charts').setAttribute('aria-pressed', isCharts);
  if (isCharts && !cv.dataset.ready) { renderCharts(); cv.dataset.ready = '1'; }
}
document.querySelector('.trk-hd .seg').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  showTrackerView(b.id === 'tab-charts' ? 'charts' : 'tracker');
});

/* ── Charts ── */
const PLURAL_MAP = { 'Short Story':'Short Stories','Essay':'Essays','Screenplay':'Screenplays','Poem':'Poems','Memoir':'Memoirs','Rap':'Raps','Story':'Stories' };
const pluralFmt = s => PLURAL_MAP[s] || s + 's';

function barChart(title, rows, fmtVal, takeaway) {
  if (!rows.length || rows.every(r => !r.val))
    return `<div class="chart"><h4>${esc(title)}</h4><p class="chart-empty">No data yet — available once word counts are synced from Notion.</p></div>`;
  const max = Math.max(...rows.map(r => r.val));
  const bars = rows.map(r => {
    const pct = max ? Math.round(r.val / max * 100) : 0;
    const col = FC[r.label] || 'var(--accent)';
    return `<div class="bar-row"><span class="bar-lbl">${esc(r.label)}</span><div class="bar-trk"><div class="bar-fill" style="width:${pct}%;background:${col}"></div><span class="bar-num">${esc(fmtVal(r.val))}</span></div></div>`;
  }).join('');
  return `<div class="chart"><h4>${esc(title)}</h4><div class="bars">${bars}</div><p class="chart-note">${takeaway}</p></div>`;
}

function renderCharts() {
  const cv = $('charts-view');
  const ss = stories.filter(s => s.f);
  const loc = n => n.toLocaleString();

  /* 1. stories by format */
  const byFmt = {};
  ss.forEach(s => { byFmt[s.f] = (byFmt[s.f] || 0) + 1; });
  const fmtRows = Object.entries(byFmt).sort((a, b) => b[1] - a[1]).map(([label, val]) => ({ label, val }));
  const topFmt = fmtRows[0];
  const c1 = barChart('Stories by format', fmtRows, n => String(n),
    topFmt ? `${pluralFmt(topFmt.label)} make up ${Math.round(topFmt.val / ss.length * 100)}% of all ${ss.length} stories.` : '');

  /* 2. words by format */
  const wByFmt = {};
  ss.forEach(s => { if (s.wc > 0) wByFmt[s.f] = (wByFmt[s.f] || 0) + s.wc; });
  const wFmtRows = Object.entries(wByFmt).sort((a, b) => b[1] - a[1]).map(([label, val]) => ({ label, val }));
  const topWFmt = wFmtRows[0];
  const totalW = wFmtRows.reduce((s, r) => s + r.val, 0);
  const c2 = barChart('Words by format', wFmtRows, loc,
    topWFmt && totalW ? `${pluralFmt(topWFmt.label)} account for ${Math.round(topWFmt.val / totalW * 100)}% of all words written.` : '');

  /* 3. words per year */
  const wByYr = {};
  ss.forEach(s => { if (s.wc > 0) { const y = s.d.slice(0, 4); wByYr[y] = (wByYr[y] || 0) + s.wc; } });
  const wYrRows = Object.entries(wByYr).sort((a, b) => a[0].localeCompare(b[0])).map(([label, val]) => ({ label, val }));
  const topWYr = wYrRows.reduce((best, r) => !best || r.val > best.val ? r : best, null);
  const c3 = barChart('Words per writing year', wYrRows, loc,
    topWYr ? `${topWYr.label} was the most productive year with ${loc(topWYr.val)} words written.` : '');

  /* 4. average story length per year */
  const sumByYr = {}, cntByYr = {};
  ss.forEach(s => { if (s.wc > 0) { const y = s.d.slice(0, 4); sumByYr[y] = (sumByYr[y] || 0) + s.wc; cntByYr[y] = (cntByYr[y] || 0) + 1; } });
  const avgYrRows = Object.entries(sumByYr).sort((a, b) => a[0].localeCompare(b[0])).map(([y, tot]) => ({ label: y, val: Math.round(tot / cntByYr[y]) }));
  const firstYr = avgYrRows[0], lastYr = avgYrRows[avgYrRows.length - 1];
  const lengthTakeaway = firstYr && lastYr && firstYr.label !== lastYr.label
    ? `Year ${firstYr.label} averaged ${loc(firstYr.val)} words. ${lastYr.label}: ${loc(lastYr.val)} — ${firstYr.val > lastYr.val ? 'shorter, sharper, still weekly.' : 'longer, richer, still weekly.'}`
    : '';
  const c4 = barChart('Average story length per year', avgYrRows, n => loc(n) + ' wds', lengthTakeaway);

  /* 5. stories by genre (top 10) */
  const byGenre = {};
  ss.forEach(s => s.g.forEach(g => { if (g && g !== s.f) byGenre[g] = (byGenre[g] || 0) + 1; }));
  const genreRows = Object.entries(byGenre).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([label, val]) => ({ label, val }));
  const topGenre = genreRows[0];
  const c5 = barChart('Stories by genre', genreRows, n => String(n),
    topGenre ? `${topGenre.label} is the most common genre, appearing in ${topGenre.val} stories.` : '');

  cv.innerHTML = `<div class="charts-grid">${c1}${c2}${c3}${c4}${c5}</div>`;
}

// Pre-computed WCAG text colors for each spine bg (see lib/contrast.js for ratios).
// --call-label-bg (light) or --call-label-text (dark) — whichever gives higher contrast.
const SPINE_TEXT_COLOR = {
  'var(--spine-short-story)': 'var(--call-label-bg)',   // dark blue:    8.4:1 light wins
  'var(--spine-screenplay)':  'var(--call-label-bg)',   // burnt sienna: 4.4:1 light wins
  'var(--spine-poem)':        'var(--call-label-text)', // ivory:       11.8:1 dark wins
  'var(--spine-rap)':         'var(--call-label-bg)',   // olive:        5.5:1 light wins
  'var(--spine-essay)':       'var(--call-label-bg)',   // slate:        high  light wins
  'var(--spine-memoir)':      'var(--call-label-bg)',   // brown:        5.8:1 light wins
  'var(--spine-post)':        'var(--call-label-text)', // buff orange:  7.7:1 dark wins
};

// Canvas-based spine sizing: always 14px min, widens spine for long titles, never shrinks.
// In writing-mode:vertical-rl each char's height ≈ its advance width at the given font size.
let _spineCanvas;
function spineDims(title, baseH) {
  if (!_spineCanvas) _spineCanvas = document.createElement('canvas');
  const ctx = _spineCanvas.getContext('2d');
  const h = Math.min(300, baseH);
  const avail = h - 24; // minus call-num-tag + vertical padding

  // Split "Main: Subtitle" into two parts with different sizes
  const ci = title.indexOf(': ');
  const main = ci > 0 ? title.slice(0, ci) : title;
  const sub  = ci > 0 ? title.slice(ci + 2) : '';
  const mainFs = ci > 0 ? 15 : 14;
  const mainFw = ci > 0 ? 700 : 600;

  ctx.font = `${mainFw} ${mainFs}px 'Libre Franklin', sans-serif`;
  let totalH = [...main].reduce((s, c) => s + ctx.measureText(c).width, 0) * 1.2;
  if (sub) {
    ctx.font = `400 13px 'Libre Franklin', sans-serif`;
    totalH += 13 * 1.5; // inter-segment gap
    totalH += [...sub].reduce((s, c) => s + ctx.measureText(c).width, 0) * 1.2;
  }

  // Each column is mainFs px wide; add 8px total side padding
  const colW = Math.max(mainFs, sub ? 13 : 0);
  const cols = Math.ceil(totalH / avail);
  const w = Math.max(44, Math.min(88, cols * (colW + 2) + 8));
  return { w, h };
}

/* ── shelf / stacks rendering ── */
function spineTitle(title, fg) {
  const ci = title.indexOf(': ');
  if (ci > 0) {
    return `<span style="font-size:15px;font-weight:700;color:${fg}">${esc(title.slice(0, ci))}</span><span style="font-size:13px;font-weight:400;color:${fg}"> ${esc(title.slice(ci + 2))}</span>`;
  }
  return `<span style="font-size:14px;font-weight:600;color:${fg}">${esc(title)}</span>`;
}

function spineEl(s, idx) {
  const baseH = 150 + (idx % 3) * 8;
  const { w, h } = spineDims(s.t, baseH);
  const bg = FC[s.f] || 'var(--accent)';
  const fg = SPINE_TEXT_COLOR[bg] || 'var(--call-label-bg)';
  const prefix = s.dewey || 'FIC';
  return `<button class="spine" data-id="${s.id}" style="width:${w}px;height:${h}px;background:${bg}" title="${esc(s.t)}"><span class="spine-title">${spineTitle(s.t, fg)}</span><span class="call-num-tag">${esc(prefix)}<br>KHA<br>${esc(s.w||'—')}</span></button>`;
}

function renderShelfView(r) {
  const out = $('out');
  const byRoom = { fiction: {}, nonfiction: {} };
  for (const s of r) { const rm = s.room || 'fiction'; const sh = s.shelf || 'Other'; (byRoom[rm][sh] ??= []).push(s); }
  const cur = byRoom[room];
  const rt = `<div class="room-toggle"><button aria-pressed="${room === 'fiction'}" data-room="fiction">Fiction room</button><button aria-pressed="${room === 'nonfiction'}" data-room="nonfiction">Nonfiction room</button></div>`;
  let idx = 0;
  const html = Object.entries(cur).sort((a, b) => a[0].localeCompare(b[0])).map(([name, sp]) => {
    const count = sp.length;
    const words = sp.reduce((s, x) => s + (x.wc || 0), 0);
    const stat = count + (count === 1 ? ' story' : ' stories') + (words ? ' · ' + words.toLocaleString() + ' words' : '');
    const spines = sp.map(s => spineEl(s, idx++)).join('');
    return `<div class="shelf-section"><div class="shelf-hd"><span class="shelf-name">${esc(name)}</span><span class="shelf-stat">${esc(stat)}</span></div><div class="shelf-row">${spines}</div><div class="shelf-plank"></div></div>`;
  }).join('');
  out.innerHTML = rt + (html || '<p class="empty">No stories in this room match the current filters.</p>');
  out.querySelectorAll('.room-toggle button').forEach(btn => { btn.onclick = () => { room = btn.dataset.room; renderShelfView(r); }; });
  out.querySelectorAll('.spine[data-id]').forEach(el => { el.onclick = () => openSpinePanel(stories.find(s => s.id === el.dataset.id)); });
}

const BOOK_PALETTE = ['var(--spine-short-story)','var(--spine-screenplay)','var(--spine-essay)','var(--spine-memoir)','var(--spine-rap)'];
function bookColor(b) {
  let h = 0; for (const c of (b.title + (b.authors||''))) h = (h*31 + c.charCodeAt(0)) % BOOK_PALETTE.length;
  return BOOK_PALETTE[Math.abs(h)];
}
function bookBaseH(b) {
  // Spine height ∝ book length: Notion wc → pages → fixed default 160px.
  const wc = b.wc || 0;
  if (wc > 0) {
    if (wc < 40000)  return 130;
    if (wc < 80000)  return 155;
    if (wc < 150000) return 180;
    return 200;
  }
  const pg = b.pages || 0;
  if (pg > 0) {
    if (pg < 150) return 130;
    if (pg < 300) return 155;
    if (pg < 500) return 180;
    return 200;
  }
  return 160;
}
function bookSpineEl(b) {
  const { w, h } = spineDims(b.title, bookBaseH(b));
  const bg = bookColor(b);
  const fg = SPINE_TEXT_COLOR[bg] || 'var(--call-label-bg)';
  return `<button class="spine" data-bid="${b.id}" style="width:${w}px;height:${h}px;background:${bg}" title="${esc(b.title)}"><span class="spine-title">${spineTitle(b.title, fg)}</span>${b.rating ? `<span class="call-num-tag" style="color:${fg}">${'★'.repeat(Math.round(b.rating))}</span>` : ''}</button>`;
}

function renderBookSpines(r) {
  const out = $('out');
  const topRated = books.filter(b => b.rating >= 4).length;
  const summary = `<p class="books-summary"><strong>${books.length}</strong> books read · <strong>${topRated}</strong> rated 4★ or above</p>`;
  const toggle = `<div class="seg books-grp" role="group" aria-label="Group books by"><button class="books-grp-btn" data-group="year" aria-pressed="${booksGroupBy === 'year'}">By year</button><button class="books-grp-btn" data-group="theme" aria-pressed="${booksGroupBy === 'theme'}">By theme</button></div>`;

  let shelves;
  if (booksGroupBy === 'theme') {
    shelves = buildBookShelvesByTheme(r);
  } else {
    const byYear = {};
    for (const b of r) { const yr = b.yr || 'Undated'; (byYear[yr] ??= []).push(b); }
    shelves = Object.entries(byYear).sort((a, b) => b[0].localeCompare(a[0])).map(([yr, yb]) =>
      `<div class="shelf-section"><div class="shelf-name">${esc(yr)}</div><div class="shelf-row">${yb.map(bookSpineEl).join('')}</div><div class="shelf-plank"></div></div>`
    ).join('');
  }

  out.innerHTML = summary + toggle + shelves;
  out.querySelectorAll('.spine[data-bid]').forEach(el => { el.onclick = () => openBookPanel(books.find(b => b.id === el.dataset.bid)); });
  out.querySelectorAll('.books-grp-btn').forEach(btn => {
    btn.onclick = () => { booksGroupBy = btn.dataset.group; renderBookSpines(rows()); };
  });
}

function buildBookShelvesByTheme(r) {
  const byTheme = {};
  for (const b of r) {
    const nb = getNotionBook(b);
    const themes = nb?.themes || [];
    if (!themes.length) {
      (byTheme['Not sorted yet'] ??= []).push(b);
    } else {
      for (const th of themes) (byTheme[th] ??= []).push(b);
    }
  }
  const sorted = Object.keys(byTheme).filter(t => t !== 'Not sorted yet').sort();
  if (byTheme['Not sorted yet']) sorted.push('Not sorted yet');
  return sorted.map(th => {
    const yb = byTheme[th];
    return `<div class="shelf-section"><div class="shelf-name">${esc(th)}</div><div class="shelf-row">${yb.map(bookSpineEl).join('')}</div><div class="shelf-plank"></div></div>`;
  }).join('');
}

function postSpineEl(p, idx) {
  const baseH = 150 + (idx % 3) * 8;
  const { w, h } = spineDims(p.t, baseH);
  const bg = 'var(--spine-post)';
  const fg = SPINE_TEXT_COLOR[bg] || 'var(--call-label-text)';
  return `<button class="spine" data-pid="${p.id}" style="width:${w}px;height:${h}px;background:${bg}" title="${esc(p.t)}"><span class="spine-title">${spineTitle(p.t, fg)}</span><span class="call-num-tag">${esc(p.dewey||'650')}<br>KHA<br>${esc(p.yr||'—')}</span></button>`;
}

function renderNewsletterShelfView(r) {
  const out = $('out');
  const byYear = {};
  for (const p of r) { const yr = p.yr || 'Unknown'; (byYear[yr] ??= []).push(p); }
  let idx = 0;
  const shelves = Object.entries(byYear).sort((a, b) => b[0].localeCompare(a[0])).map(([yr, yp]) => {
    const count = yp.length;
    const stat = count + (count === 1 ? ' post' : ' posts');
    const spines = yp.map(p => postSpineEl(p, idx++)).join('');
    return `<div class="shelf-section"><div class="shelf-hd"><span class="shelf-name">${esc(yr)}</span><span class="shelf-stat">${esc(stat)}</span></div><div class="shelf-row">${spines}</div><div class="shelf-plank"></div></div>`;
  }).join('');
  out.innerHTML = shelves || '<p class="empty">No posts match the current filters.</p>';
  out.querySelectorAll('.spine[data-pid]').forEach(el => { el.onclick = () => openPostPanel(posts.find(p => p.id === el.dataset.pid)); });
}

function openPostPanel(p) {
  if (!p) return;
  if (p.readOnSite && p.nid && window.Reader) {
    window.Reader.open({ nid: p.nid, type: 'post', t: p.t, meta: fmtD(p.d), url: p.url });
    return;
  }
  const panel = ensurePanel();
  const cb = `${p.dewey || '650'} KHA ${p.yr || '—'}`;
  panel.innerHTML = `<button class="spine-panel-close" aria-label="Close">×</button><span class="call-badge">${esc(cb)}</span><h2>${esc(p.t)}</h2><p class="meta">${fmtD(p.d)}</p><div class="spine-actions">${p.url ? `<a href="${esc(p.url)}" target="_blank" rel="noopener noreferrer">Read<span class="sr-only"> (opens in a new tab)</span></a>` : ''}<button class="copy-link-btn" data-u="${esc(location.href.split('#')[0])}#${p.id}">Copy link</button></div>`;
  panel.removeAttribute('hidden');
  document.querySelectorAll('.spine.pulled').forEach(el => el.classList.remove('pulled'));
  const sp = document.querySelector(`.spine[data-pid="${p.id}"]`); if (sp) sp.classList.add('pulled');
  panel.querySelector('.spine-panel-close').onclick = closeSpinePanel;
  panel.querySelector('.copy-link-btn').onclick = async e => { try { await navigator.clipboard.writeText(e.currentTarget.dataset.u); toast('Link copied — send it to someone'); } catch(err) { toast(e.currentTarget.dataset.u); } };
}

function ensurePanel() {
  let p = $('spine-panel');
  if (!p) { p = document.createElement('div'); p.id = 'spine-panel'; p.className = 'spine-panel'; p.setAttribute('hidden', ''); document.body.appendChild(p); }
  return p;
}

function openSpinePanel(s) {
  if (!s) return;
  if (s.readOnSite && s.nid && window.Reader) {
    const meta = [s.f, s.wc ? s.wc.toLocaleString() + ' words' : ''].filter(Boolean).join(' · ');
    window.Reader.open({ nid: s.nid, type: 'story', t: s.t, meta, url: s.url });
    return;
  }
  const panel = ensurePanel();
  const prefix = s.dewey || 'FIC';
  const cb = `${prefix} KHA ${s.w || '—'}`;
  const genres = (s.g || []).filter(g => g !== s.f);
  const wcLine = s.wc ? esc(s.f || '') + ' · ' + s.wc.toLocaleString() + ' words · ~' + Math.round(s.wc/238) + ' min read' : esc(s.f || '');
  panel.innerHTML = `<button class="spine-panel-close" aria-label="Close">×</button><span class="call-badge">${esc(cb)}</span><h2>${esc(s.t)}</h2><p class="meta">${wcLine}</p>${s.aw ? `<p class="award-line">${esc(s.aw)}</p>` : ''}${genres.length ? `<p class="meta">${genres.map(g => `<span class="tag">${esc(g)}</span>`).join(' ')}</p>` : ''}<div class="spine-actions">${s.url ? `<a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">Read<span class="sr-only"> (opens in a new tab)</span></a>` : ''}<a href="${esc('/train?board=' + s.id)}">Board here</a><button class="copy-link-btn" data-u="${esc(location.href.split('#')[0])}#${s.id}">Copy link</button></div>`;
  panel.removeAttribute('hidden');
  document.querySelectorAll('.spine.pulled').forEach(el => el.classList.remove('pulled'));
  const sp = document.querySelector(`.spine[data-id="${s.id}"]`); if (sp) sp.classList.add('pulled');
  panel.querySelector('.spine-panel-close').onclick = closeSpinePanel;
  panel.querySelector('.copy-link-btn').onclick = async e => { try { await navigator.clipboard.writeText(e.currentTarget.dataset.u); toast('Link copied — send it to someone'); } catch(err) { toast(e.currentTarget.dataset.u); } };
}

function openBookPanel(b) {
  if (!b) return;
  const nb = getNotionBook(b);
  const themes = nb?.themes || [];
  const thread = nb?.thread || [];
  const themeHtml = themes.length
    ? `<p class="meta">${themes.map(t => `<span class="tag">${esc(t)}</span>`).join(' ')}</p>` : '';
  const mainIdeaHtml = nb?.mainIdea
    ? `<p class="book-field"><span class="book-field-lbl">Main idea</span>${esc(nb.mainIdea)}</p>` : '';
  const whyReadHtml = nb?.whyIReadIt
    ? `<p class="book-field"><span class="book-field-lbl">Why I read it</span>${esc(nb.whyIReadIt)}</p>` : '';
  // Order: curated connections → explicit relations → crossSuggest (total 3, deduped)
  const curated = nb?.nid ? curatedForItem(nb.nid) : [];
  const curatedIds = new Set(curated.map(e => e.item.id));
  const explicit = resolveRelated(nb).filter(e => !curatedIds.has(e.item.id));
  const allSoFar = [...curated, ...explicit];
  const excludeIds = new Set([b.id, ...allSoFar.map(e => e.item.id)]);
  const autoItems = crossSuggest(themes, thread, excludeIds, Math.max(0, 3 - allSoFar.length));
  const kgItems = [...allSoFar, ...autoItems].slice(0, 3);
  const kgHtml = buildKgStrip('Keep going', kgItems);

  const panel = ensurePanel();
  panel.innerHTML = `<button class="spine-panel-close" aria-label="Close">×</button><h2>${esc(b.title)}</h2><p class="meta">${esc(b.authors)}</p>${b.rating ? `<p class="meta">${stars(b.rating)}</p>` : ''}${b.lastRead ? `<p class="meta">Read ${esc(b.lastRead.slice(0, 7))}</p>` : ''}${themeHtml}${mainIdeaHtml}${whyReadHtml}${kgHtml}`;
  panel.removeAttribute('hidden');
  document.querySelectorAll('.spine.pulled').forEach(el => el.classList.remove('pulled'));
  const sp = document.querySelector(`.spine[data-bid="${b.id}"]`); if (sp) sp.classList.add('pulled');
  panel.querySelector('.spine-panel-close').onclick = closeSpinePanel;
}

function closeSpinePanel() {
  const p = $('spine-panel'); if (p) p.setAttribute('hidden', '');
  document.querySelectorAll('.spine.pulled').forEach(el => el.classList.remove('pulled'));
}

document.addEventListener('keydown', e => { if (e.key === 'Escape') { closeSpinePanel(); closeFilterPanel(); } });
document.addEventListener('click', e => {
  const panel = $('spine-panel');
  if (panel && !panel.hidden && !panel.contains(e.target) && !e.target.closest('.spine')) closeSpinePanel();
});

/* ── database views ── */
let tab = 'writing', view = 'gallery', room = 'fiction', booksGroupBy = 'year';
let f1Val = '', f2Val = '';
let _firstNav = true;
try { view = localStorage.getItem('view') || 'gallery'; } catch (e) {}
const uniq = a => [...new Set(a.filter(Boolean))];

function buildChips(id, allLabel, vals, currentVal, counts, dotColors, labelMap) {
  const container = $(id);
  if (!container) return;
  container.className = 'fc-chips';
  container.removeAttribute('hidden');
  const total = vals.reduce((s, v) => s + (counts[v] || 0), 0);
  let html = `<button class="fc-chip" aria-pressed="${!currentVal}" data-val="">${esc(allLabel)} <span class="fc-count">${total}</span></button>`;
  for (const v of vals) {
    if ((counts[v] || 0) === 0) continue;
    const label = (labelMap && labelMap[v]) ? labelMap[v] : v;
    const dot = (dotColors && dotColors[v]) ? `<span class="fc-dot" style="--dot:${esc(dotColors[v])}"></span>` : '';
    html += `<button class="fc-chip" aria-pressed="${currentVal === v}" data-val="${esc(v)}">${dot}${esc(label)} <span class="fc-count">${counts[v]}</span></button>`;
  }
  container.innerHTML = html;
}

function pushFilterUrl() {
  const sp = new URLSearchParams();
  if (f1Val) sp.set('f1', f1Val);
  if (f2Val) sp.set('f2', f2Val);
  const qs = sp.toString();
  history.replaceState(null, '', location.pathname + (qs ? '?' + qs : '') + (location.hash || ''));
}

/* ── filter panel (Library) ── */
let filterPanelOpen = false;
const FILTER_ROW_LABELS = {
  writing:   { f1: 'Year' },
  stories:   { f1: 'Form',  f2: 'Genre' },
  bookshelf: { f1: 'Year' },
};
function getFilterDisplayVal(val) {
  if (val === '__fav') return '★ Favorites';
  if (val === '__aw') return 'Award results';
  return val;
}
function updateFilterUI() {
  const btn = $('filter-btn'); if (!btn) return;
  const cnt = $('filter-cnt'), clearBtn = $('filter-clear'), activeEl = $('active-chips');
  const active = (f1Val ? 1 : 0) + (f2Val ? 1 : 0);
  if (cnt) cnt.textContent = active > 0 ? ' · ' + active : '';
  if (clearBtn) clearBtn.hidden = active === 0;
  if (activeEl) {
    activeEl.innerHTML = '';
    if (!filterPanelOpen && active) {
      const makeChip = (val, which) => {
        const c = document.createElement('button');
        c.className = 'active-chip';
        c.setAttribute('aria-label', 'Remove filter: ' + getFilterDisplayVal(val));
        c.textContent = getFilterDisplayVal(val) + ' ×';
        c.onclick = () => {
          if (which === 'f1') f1Val = ''; else f2Val = '';
          $(which)?.querySelectorAll('.fc-chip').forEach(b => b.setAttribute('aria-pressed', !b.dataset.val));
          pushFilterUrl(); updateFilterUI(); render();
        };
        return c;
      };
      if (f1Val) activeEl.appendChild(makeChip(f1Val, 'f1'));
      if (f2Val) activeEl.appendChild(makeChip(f2Val, 'f2'));
    }
  }
}
function updateFilterPanelRows() {
  const tl = FILTER_ROW_LABELS[tab] || {};
  const f1l = $('f1-row-lbl'), f2l = $('f2-row-lbl'), f2r = $('f2-row');
  if (f1l) f1l.textContent = tl.f1 || '';
  if (f2l) f2l.textContent = tl.f2 || '';
  if (f2r) f2r.hidden = !tl.f2;
}
function openFilterPanel() {
  const btn = $('filter-btn'), panel = $('filter-panel'); if (!btn || !panel) return;
  filterPanelOpen = true; btn.setAttribute('aria-expanded', 'true'); panel.hidden = false;
  updateFilterUI();
}
function closeFilterPanel() {
  const btn = $('filter-btn'), panel = $('filter-panel');
  if (!filterPanelOpen || !btn || !panel) return;
  filterPanelOpen = false; btn.setAttribute('aria-expanded', 'false'); panel.hidden = true;
  updateFilterUI(); btn.focus();
}
function closeFilterPanelSilent() {
  const btn = $('filter-btn'), panel = $('filter-panel'); if (!btn || !panel) return;
  filterPanelOpen = false; btn.setAttribute('aria-expanded', 'false'); panel.hidden = true;
  updateFilterUI();
}

function setupFilters() {
  const f2 = $('f2');
  if (tab === 'writing') {
    const years = uniq(posts.map(p => p.yr)).sort().reverse();
    const c = {}; for (const p of posts) c[p.yr] = (c[p.yr] || 0) + 1;
    buildChips('f1', 'All years', years, f1Val, c);
    f2.className = 'fc-chips'; f2.setAttribute('hidden', '');
  }
  if (tab === 'stories') {
    const forms = uniq(stories.map(s => s.f)).sort();
    const fc = {}; for (const s of stories) if (s.f) fc[s.f] = (fc[s.f] || 0) + 1;
    buildChips('f1', 'All forms', forms, f1Val, fc, FC);
    const genres = uniq(stories.flatMap(s => s.g)).sort();
    const gc = {}; for (const s of stories) for (const g of s.g) if (g) gc[g] = (gc[g] || 0) + 1;
    const f2Vals = [...genres, '__fav', '__aw'];
    const f2Counts = { ...gc, '__fav': stories.filter(s => s.fav).length, '__aw': stories.filter(s => s.aw).length };
    buildChips('f2', 'All genres', f2Vals, f2Val, f2Counts, null, { '__fav': '★ Personal favorites', '__aw': 'Award results' });
  }
  if (tab === 'bookshelf') {
    const years = uniq(books.map(b => b.yr)).filter(Boolean).sort().reverse();
    const c = {}; for (const b of books) if (b.yr) c[b.yr] = (c[b.yr] || 0) + 1;
    buildChips('f1', 'All years', years, f1Val, c);
    f2.className = 'fc-chips'; f2.setAttribute('hidden', '');
  }
  updateFilterPanelRows(); updateFilterUI();
}

function rows() {
  const q = $('q').value.trim().toLowerCase(), a = f1Val, b = f2Val;
  const m = x => !q || x.t.toLowerCase().includes(q);
  if (tab === 'writing') return posts.filter(p => m(p) && (!a || p.yr === a));
  if (tab === 'stories') return stories.filter(s => m(s) && (!a || s.f === a) && (!b || (b === '__fav' ? s.fav : b === '__aw' ? s.aw : s.g.includes(b))));
  if (tab === 'bookshelf') {
    return books.filter(bk => {
      if (q && !bk.title.toLowerCase().includes(q) && !bk.authors.toLowerCase().includes(q)) return false;
      if (a && bk.yr !== a) return false;
      return true;
    });
  }
  return [];
}
const shareBtn = (id, url) => `<button class="sh" data-u="${esc(url || '')}" data-id="${id}">Copy link</button>`;
const link = (url, inner) => {
  if (!url) return inner;
  const ext = url.startsWith('http');
  const attrs = ext ? ' target="_blank" rel="noopener noreferrer"' : '';
  const sr    = ext ? '<span class="sr-only"> (opens in a new tab)</span>' : '';
  return `<a href="${esc(url)}"${attrs}>${inner}${sr}</a>`;
};
const readLink = (item, type, label) => {
  if (item.readOnSite && item.nid) {
    const meta = type === 'story'
      ? [item.f, item.wc ? item.wc.toLocaleString() + ' words' : ''].filter(Boolean).join(' · ')
      : fmtD(item.d);
    return `<button class="read-inline" data-nid="${esc(item.nid)}" data-type="${type}" data-t="${esc(item.t)}" data-meta="${esc(meta)}" data-url="${esc(item.url || '')}">${label}</button>`;
  }
  return item.url ? link(item.url, label) : label;
};
function render() {
  const r = rows(), out = $('out');
  const total = tab === 'writing' ? posts.length : tab === 'stories' ? stories.length : tab === 'bookshelf' ? books.length : 0;
  $('count').textContent = 'Showing ' + r.length + ' of ' + total;
  if (!r.length) { out.innerHTML = '<p class="empty">Nothing here yet. Try another filter.</p>'; return; }

  if (tab === 'bookshelf') { renderBookSpines(r); return; }
  if (tab === 'stories' && view === 'shelf') { renderShelfView(r); return; }
  if (tab === 'writing' && view === 'shelf') { renderNewsletterShelfView(r); return; }

  if (view === 'table') {
    if (tab === 'writing') out.innerHTML = `<table class="stack"><thead><tr><th>Title</th><th>Published</th><th></th></tr></thead><tbody>${r.map(p => `<tr id="${p.id}"><td class="ttl">${readLink(p, 'post', esc(p.t))}</td><td class="wk">${fmtD(p.d)}</td><td>${shareBtn(p.id, p.url)}</td></tr>`).join('')}</tbody></table>`;
    if (tab === 'stories') out.innerHTML = `<table class="stack"><thead><tr><th>Week</th><th>Title</th><th>Form</th><th>Genre</th><th></th></tr></thead><tbody>${r.map(s => `<tr id="${s.id}"><td class="wk">${esc(s.w)}</td><td class="ttl">${s.fav ? '<span class="star" title="Personal favorite">★</span> ' : ''}${readLink(s, 'story', esc(s.t))}${s.aw ? `<span class="award">${esc(s.aw)}</span>` : ''}</td><td>${tag(s.f)}</td><td>${s.g.filter(g => g !== s.f).map(tag).join('')}</td><td>${shareBtn(s.id, s.url)}</td></tr>`).join('')}</tbody></table>`;
    return;
  }

  out.innerHTML = '<div class="grid">' + r.map(x => {
    if (tab === 'writing') return `<article class="card" id="${x.id}">${link(x.url, thumb(x, ''))}<span class="wk">${fmtD(x.d)}</span><h3>${link(x.url, esc(x.t))}</h3><div class="foot">${readLink(x, 'post', 'Read')}${shareBtn(x.id, x.url)}</div></article>`;
    if (tab === 'stories') return `<article class="card" id="${x.id}">${link(x.url, thumb(x, x.w))}<span class="wk">Week ${esc(x.w)}${x.fav ? ' <span class="star">★</span>' : ''}</span><h3>${link(x.url, esc(x.t))}</h3>${x.aw ? `<span class="award">${esc(x.aw)}</span>` : ''}<div>${tag(x.f)}${x.g.filter(g => g !== x.f).map(tag).join('')}</div><div class="foot">${readLink(x, 'story', 'Read')}${shareBtn(x.id, x.url)}</div></article>`;
    return '';
  }).join('') + '</div>';
}
function go() {
  const h = decodeURIComponent(location.hash.slice(1)) || 'writing';
  const t = h.startsWith('s-') ? 'stories' : h.startsWith('p-') ? 'writing' : h.startsWith('b-') ? 'bookshelf' : ['writing', 'stories', 'bookshelf'].includes(h) ? h : 'writing';
  const tabChanged = t !== tab || !$('f1').querySelector('.fc-chip');
  if (tabChanged) {
    tab = t; $('q').value = '';
    if (_firstNav) {
      const sp = new URLSearchParams(location.search);
      f1Val = sp.get('f1') || '';
      f2Val = sp.get('f2') || '';
      _firstNav = false;
    } else {
      f1Val = ''; f2Val = '';
      pushFilterUrl();
    }
    setupFilters();
    closeFilterPanelSilent();
    view = tab === 'stories' ? 'shelf' : (view === 'shelf' && tab !== 'writing') ? 'gallery' : view;
    closeSpinePanel();
  }
  document.querySelectorAll('.in a').forEach(a => a.toggleAttribute('aria-current', a.getAttribute('href') === '#' + tab));
  const viewToggle = $('vg').closest('.seg');
  viewToggle.style.display = tab === 'bookshelf' ? 'none' : '';
  setView(view);
  if (h.includes('-')) { const el = document.getElementById(h); if (el) el.scrollIntoView({ block: 'center' }); }
}
function setView(v) { view = v; $('vg').setAttribute('aria-pressed', v === 'gallery'); $('vs').setAttribute('aria-pressed', v === 'shelf'); $('vt').setAttribute('aria-pressed', v === 'table'); try { localStorage.setItem('view', v); } catch (e) {} render(); }
let tt; function toast(m) { const t = $('toast'); t.textContent = m; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 1800); }
$('out').addEventListener('click', async e => {
  const b = e.target.closest('.sh'); if (!b) return;
  const url = b.dataset.u || location.href.split('#')[0] + '#' + b.dataset.id;
  try { await navigator.clipboard.writeText(url); toast('Link copied — send it to someone'); } catch (err) { toast(url); }
});
$('q').addEventListener('input', render);
['f1', 'f2'].forEach(id => {
  const el = $(id); if (!el) return;
  el.addEventListener('click', e => {
    const btn = e.target.closest('.fc-chip'); if (!btn) return;
    const val = btn.dataset.val;
    if (id === 'f1') f1Val = val; else f2Val = val;
    el.querySelectorAll('.fc-chip').forEach(b => b.setAttribute('aria-pressed', b.dataset.val === val));
    pushFilterUrl(); updateFilterUI();
    render();
  });
});
$('vg').onclick = () => setView('gallery'); $('vs').onclick = () => setView('shelf'); $('vt').onclick = () => setView('table');
const _fb = $('filter-btn'); if (_fb) _fb.onclick = () => filterPanelOpen ? closeFilterPanel() : openFilterPanel();
const _fc = $('filter-clear'); if (_fc) _fc.onclick = () => { f1Val = ''; f2Val = ''; $('f1')?.querySelectorAll('.fc-chip').forEach(b => b.setAttribute('aria-pressed', !b.dataset.val)); $('f2')?.querySelectorAll('.fc-chip').forEach(b => b.setAttribute('aria-pressed', !b.dataset.val)); pushFilterUrl(); updateFilterUI(); render(); };
window.addEventListener('hashchange', go);
setView(view); go();

// ── Keep Going strip + Next Question in reader panel ─────────────────────────
// Extends window.Reader.open (set by reader.js which loads before app.js).
(function () {
  if (!window.Reader) return;
  const _origOpen = window.Reader.open;
  window.Reader.open = function (item) {
    _origOpen(item);

    // Keep Going strip
    const kgEl = $('reader-kg');
    if (kgEl) {
      kgEl.innerHTML = '';
      kgEl.hidden = true;
    }

    // Next Question block
    const nqEl = $('reader-nq');
    if (nqEl) { nqEl.innerHTML = ''; nqEl.hidden = true; }

    if (!item.nid) return;
    const matchStory = stories.find(s => s.nid === item.nid);
    const matchPost  = posts.find(p => p.nid === item.nid);
    const src = matchStory || matchPost;
    if (!src) return;

    // Order: curated connections → crossSuggest (total 3)
    const curated = curatedForItem(item.nid);
    const curatedIds = new Set(curated.map(e => e.item.id));
    const themes  = src.themes || [];
    const threads = src.thread || [];
    const autoItems = (themes.length || threads.length)
      ? crossSuggest(themes, threads, new Set([src.id, ...curatedIds]), Math.max(0, 3 - curated.length))
      : [];
    const suggestions = [...curated, ...autoItems].slice(0, 3);

    if (kgEl && suggestions.length) {
      kgEl.innerHTML = buildKgStrip('Keep going', suggestions);
      kgEl.hidden = false;
    }

    // "Next question" — shown after the body if the piece has the field
    const nq = src.nextQuestion || '';
    if (nqEl && nq) {
      nqEl.innerHTML = `<p class="reader-nq-lbl">A QUESTION TO TAKE WITH YOU</p><p class="reader-nq-q">${esc(nq)}</p>`;
      nqEl.hidden = false;
    }
  };
})();
}
