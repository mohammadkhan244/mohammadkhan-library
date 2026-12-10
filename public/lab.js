{
const D = JSON.parse(document.getElementById('lab-data').textContent);
// D = { tools: [...], projects: [...] }

const esc = s => String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const $ = id => document.getElementById(id);

let tab = 'tools', view = 'gallery';
let f1Val = '', f2Val = '';
let _firstNav = true;
try { view = localStorage.getItem('lb-view') || 'gallery'; } catch(e) {}

const slugify = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);
const seen = {};
const uid = base => { let id = base, n = 2; while (seen[id]) id = base + '-' + n++; seen[id] = 1; return id; };

const tools    = D.tools.map(t => ({ ...t, id: uid('t-' + slugify(t.t)) }));
const projects = D.projects.map(p => ({ ...p, id: uid('x-' + slugify(p.t)), url: p.links[0]?.[1] || '' }));

/* ── rendering helpers (same idiom as app.js) ── */
const TINT = s => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360; return `hsl(${h} 35% 55%)`; };
const tag  = s => s ? `<span class="tag">${esc(s)}</span>` : '';
const fmtD = d => new Date(d + 'T12:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
const fmtM = d => new Date((d.length > 7 ? d + 'T12:00' : d + '-15T12:00')).toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
const span = p => fmtM(p.d) + (p.ongoing ? ' – Ongoing' : p.end ? ' – ' + fmtM(p.end) : '');
const link = (url, inner) => {
  if (!url) return inner;
  const ext = url.startsWith('http');
  const attrs = ext ? ' target="_blank" rel="noopener noreferrer"' : '';
  const sr    = ext ? '<span class="sr-only"> (opens in a new tab)</span>' : '';
  return `<a href="${esc(url)}"${attrs}>${inner}${sr}</a>`;
};
const shareBtn = (id, url) => `<button class="sh" data-u="${esc(url || '')}" data-id="${id}">Copy link</button>`;

/* ── filter helpers ── */
const uniq = a => [...new Set(a.filter(Boolean))];

function buildChips(id, allLabel, vals, currentVal, counts) {
  const container = $(id);
  if (!container) return;
  container.className = 'fc-chips';
  container.removeAttribute('hidden');
  const total = vals.reduce((s, v) => s + (counts[v] || 0), 0);
  let html = `<button class="fc-chip" aria-pressed="${!currentVal}" data-val="">${esc(allLabel)} <span class="fc-count">${total}</span></button>`;
  for (const v of vals) {
    if ((counts[v] || 0) === 0) continue;
    html += `<button class="fc-chip" aria-pressed="${currentVal === v}" data-val="${esc(v)}">${esc(v)} <span class="fc-count">${counts[v]}</span></button>`;
  }
  container.innerHTML = html;
}

const FILTER_ROW_LABELS = {
  tools:    { f1: 'Type',  f2: 'Stage'  },
  projects: { f1: 'Area',  f2: 'Status' },
};

let filterPanelOpen = false;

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
        c.setAttribute('aria-label', 'Remove filter: ' + val);
        c.textContent = val + ' ×';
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

function setupFilters() {
  if (tab === 'tools') {
    const types = uniq(tools.map(t => t.ty));
    const tc = {}; for (const t of tools) if (t.ty) tc[t.ty] = (tc[t.ty] || 0) + 1;
    buildChips('f1', 'All types', types, f1Val, tc);
    const stages = uniq(tools.map(t => t.st));
    const stc = {}; for (const t of tools) if (t.st) stc[t.st] = (stc[t.st] || 0) + 1;
    buildChips('f2', 'All stages', stages, f2Val, stc);
  }
  if (tab === 'projects') {
    const cats = uniq(projects.map(p => p.cat)).sort();
    const cc = {}; for (const p of projects) cc[p.cat] = (cc[p.cat] || 0) + 1;
    buildChips('f1', 'All areas', cats, f1Val, cc);
    const sc = {
      'Ongoing':   projects.filter(p => p.ongoing).length,
      'Completed': projects.filter(p => !p.ongoing).length,
    };
    buildChips('f2', 'All statuses', ['Ongoing', 'Completed'], f2Val, sc);
  }
  updateFilterPanelRows();
  updateFilterUI();
}

function pushFilterUrl() {
  const sp = new URLSearchParams();
  if (f1Val) sp.set('f1', f1Val);
  if (f2Val) sp.set('f2', f2Val);
  const qs = sp.toString();
  history.replaceState(null, '', location.pathname + (qs ? '?' + qs : '') + (location.hash || ''));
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

document.addEventListener('keydown', e => { if (e.key === 'Escape') closeFilterPanel(); });

/* ── row filtering ── */
function rows() {
  const q = ($('q')?.value || '').trim().toLowerCase(), a = f1Val, b = f2Val;
  const m = x => !q || x.t.toLowerCase().includes(q);
  if (tab === 'tools') return tools.filter(t => m(t) && (!a || t.ty === a) && (!b || t.st === b));
  if (tab === 'projects') return projects.filter(p => {
    if (!m(p)) return false;
    if (a && p.cat !== a) return false;
    if (b === 'Ongoing'   && !p.ongoing) return false;
    if (b === 'Completed' &&  p.ongoing) return false;
    return true;
  });
  return [];
}

/* ── rendering ── */
function render() {
  const r = rows(), out = $('out');
  if (!out) return;
  const total = tab === 'tools' ? tools.length : projects.length;
  const countEl = $('count');
  if (countEl) countEl.textContent = 'Showing ' + r.length + ' of ' + total;
  if (!r.length) { out.innerHTML = '<p class="empty">Nothing here yet. Try another filter.</p>'; return; }

  if (view === 'table') {
    if (tab === 'tools')
      out.innerHTML = `<table class="stack"><thead><tr><th>Name</th><th>Type</th><th>Stage</th><th></th></tr></thead><tbody>${
        r.map(t => `<tr id="${t.id}"><td class="ttl">${link(t.url, esc(t.t))}${t.one ? `<span class="award" style="color:var(--muted)">${esc(t.one)}</span>` : ''}</td><td>${tag(t.ty)}</td><td>${tag(t.st)}</td><td>${shareBtn(t.id, t.url)}</td></tr>`).join('')
      }</tbody></table>`;
    if (tab === 'projects')
      out.innerHTML = `<table class="stack"><thead><tr><th>Project</th><th>When</th><th>Area</th><th>Links</th><th></th></tr></thead><tbody>${
        r.map(p => `<tr id="${p.id}"><td class="ttl">${esc(p.t)}<span class="award" style="color:var(--muted)">${esc(p.one)}</span></td><td class="wk">${span(p)}</td><td>${tag(p.cat)}</td><td>${p.links.map(([l, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(l)}<span class="sr-only"> (opens in a new tab)</span></a>`).join('<br>')}</td><td>${shareBtn(p.id)}</td></tr>`).join('')
      }</tbody></table>`;
    return;
  }

  // Gallery
  out.innerHTML = '<div class="grid">' + r.map(x => {
    if (tab === 'tools')
      return `<article class="card" id="${x.id}">${x.img ? `<div class="th" style="--fc:${TINT(x.t)}"><img loading="lazy" alt="" src="${esc(x.img)}" onerror="this.remove()"></div>` : ''}<h3>${link(x.url, esc(x.t))}</h3>${x.one ? `<p style="margin:0;color:var(--muted)">${esc(x.one)}</p>` : ''}<div>${tag(x.ty)}${tag(x.st)}</div><div class="foot"><span></span>${shareBtn(x.id, x.url)}</div></article>`;
    if (tab === 'projects')
      return `<article class="card" id="${x.id}"><div class="th" style="--fc:${TINT(x.cat)}"><img loading="lazy" alt="" src="${esc(x.img)}" onerror="this.remove()"></div><span class="wk">${span(x)}</span><h3>${esc(x.t)}</h3><p style="margin:0;color:var(--muted)">${esc(x.one)}</p><div>${tag(x.cat)}</div><div class="foot"><span>${x.links.map(([l, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(l)}<span class="sr-only"> (opens in a new tab)</span></a>`).join(' · ')}</span>${shareBtn(x.id)}</div></article>`;
    return '';
  }).join('') + '</div>';
}

function setView(v) {
  view = v;
  const vg = $('vg'), vt = $('vt');
  if (vg) vg.setAttribute('aria-pressed', v === 'gallery');
  if (vt) vt.setAttribute('aria-pressed', v === 'table');
  try { localStorage.setItem('lb-view', v); } catch(e) {}
  render();
}

/* ── tab switching ── */
function go() {
  const hash = decodeURIComponent(location.hash.slice(1));
  const sp   = new URLSearchParams(location.search);
  const qTab = sp.get('tab');
  const resolved = (['tools', 'projects'].includes(qTab)) ? qTab
    : (['tools', 'projects'].includes(hash)) ? hash
    : 'tools';

  const tabChanged = resolved !== tab || !$('f1')?.querySelector('.fc-chip');
  if (tabChanged) {
    tab = resolved;
    const qEl = $('q'); if (qEl) qEl.value = '';
    if (_firstNav) {
      f1Val = sp.get('f1') || '';
      f2Val = sp.get('f2') || '';
      _firstNav = false;
    } else {
      f1Val = ''; f2Val = '';
      pushFilterUrl();
    }
    setupFilters();
    closeFilterPanelSilent();
  }

  // Update tab nav active state
  document.querySelectorAll('.lb-tab-nav a').forEach(a =>
    a.toggleAttribute('aria-current', a.getAttribute('href') === '#' + tab)
  );

  setView(view);
}

/* ── copy link / toast ── */
let _tt;
function toast(m) {
  const t = $('toast'); if (!t) return;
  t.textContent = m; t.classList.add('on');
  clearTimeout(_tt); _tt = setTimeout(() => t.classList.remove('on'), 1800);
}
$('out').addEventListener('click', async e => {
  const b = e.target.closest('.sh'); if (!b) return;
  const url = b.dataset.u || location.href.split('#')[0] + '#' + b.dataset.id;
  try { await navigator.clipboard.writeText(url); toast('Link copied — send it to someone'); } catch(err) { toast(url); }
});

/* ── search ── */
$('q').addEventListener('input', render);

/* ── filter chips ── */
['f1', 'f2'].forEach(id => {
  const el = $(id); if (!el) return;
  el.addEventListener('click', e => {
    const btn = e.target.closest('.fc-chip'); if (!btn) return;
    const val = btn.dataset.val;
    if (id === 'f1') f1Val = val; else f2Val = val;
    el.querySelectorAll('.fc-chip').forEach(b => b.setAttribute('aria-pressed', b.dataset.val === val));
    pushFilterUrl(); updateFilterUI(); render();
  });
});

/* ── view toggle ── */
const _vg = $('vg'), _vt = $('vt');
if (_vg) _vg.onclick = () => setView('gallery');
if (_vt) _vt.onclick = () => setView('table');

/* ── filter panel button ── */
const _fb = $('filter-btn');
if (_fb) _fb.onclick = () => filterPanelOpen ? closeFilterPanel() : openFilterPanel();
const _fc = $('filter-clear');
if (_fc) _fc.onclick = () => {
  f1Val = ''; f2Val = '';
  $('f1')?.querySelectorAll('.fc-chip').forEach(b => b.setAttribute('aria-pressed', !b.dataset.val));
  $('f2')?.querySelectorAll('.fc-chip').forEach(b => b.setAttribute('aria-pressed', !b.dataset.val));
  pushFilterUrl(); updateFilterUI(); render();
};

window.addEventListener('hashchange', go);
go();
}
