{
// D = { tools: [...], projects: [...] }
// Each item: { id, nid, t, type, cat, d, end, ongoing, one, img,
//              link1Label, link1, link2Label, link2, st, body }
// body = [{t:'p'|'h1'|'h2'|'h3'|'li'|'oli'|'q', runs:[{text,href}]}]

const D = JSON.parse(document.getElementById('lab-data').textContent);

const esc = s => String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const $ = id => document.getElementById(id);

let tab = 'tools', view = 'gallery';
let f1Val = '', f2Val = '';
let _firstNav = true;
try { view = localStorage.getItem('lb-view') || 'gallery'; } catch(e) {}

const slugify = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);
const seen = {};
const uid = base => { let id = base, n = 2; while (seen[id]) id = base + '-' + n++; seen[id] = 1; return id; };

const tools    = D.tools.map(t    => ({ ...t, id: t.id || uid('t-' + slugify(t.t)) }));
const projects = D.projects.map(p => ({ ...p, id: p.id || uid('x-' + slugify(p.t)) }));

/* ── rendering helpers ── */
const TINT = s => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360; return `hsl(${h} 35% 55%)`; };
const tag  = s => s ? `<span class="tag">${esc(s)}</span>` : '';
const fmtM = d => new Date((d.length > 7 ? d + 'T12:00' : d + '-15T12:00')).toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
const span = x => {
  const start = x.d ? fmtM(x.d) : '';
  if (!start) return '';
  if (x.ongoing) return start + ' – Ongoing';
  if (x.end) return start + ' – ' + fmtM(x.end);
  return start;
};

/* ── filter helpers ── */
const uniq = a => [...new Set(a.filter(Boolean))];

function buildChips(id, allLabel, vals, currentVal, counts) {
  const container = $(id); if (!container) return;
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
  tools:    { f1: 'Category', f2: 'Stage'  },
  projects: { f1: 'Area',     f2: 'Status' },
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
    const cats = uniq(tools.map(t => t.cat));
    const cc = {}; for (const t of tools) if (t.cat) cc[t.cat] = (cc[t.cat] || 0) + 1;
    buildChips('f1', 'All categories', cats, f1Val, cc);
    const stages = uniq(tools.map(t => t.st));
    const sc = {}; for (const t of tools) if (t.st) sc[t.st] = (sc[t.st] || 0) + 1;
    buildChips('f2', 'All stages', stages, f2Val, sc);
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
  const sp = new URLSearchParams(location.search);
  sp.delete('open');
  if (f1Val) sp.set('f1', f1Val); else sp.delete('f1');
  if (f2Val) sp.set('f2', f2Val); else sp.delete('f2');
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

/* ── row filtering ── */
function rows() {
  const q = ($('q')?.value || '').trim().toLowerCase(), a = f1Val, b = f2Val;
  const m = x => !q || x.t.toLowerCase().includes(q);
  if (tab === 'tools')    return tools.filter(t => m(t) && (!a || t.cat === a) && (!b || t.st === b));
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
  const r = rows(), out = $('out'); if (!out) return;
  const total = tab === 'tools' ? tools.length : projects.length;
  const countEl = $('count');
  if (countEl) countEl.textContent = 'Showing ' + r.length + ' of ' + total;
  if (!r.length) { out.innerHTML = '<p class="empty">Nothing here yet. Try another filter.</p>'; return; }

  if (view === 'table') {
    if (tab === 'tools')
      out.innerHTML = `<table class="stack"><thead><tr><th>Name</th><th>Category</th><th>Stage</th><th></th></tr></thead><tbody>${
        r.map(t => `<tr id="${t.id}"><td class="ttl"><button class="card-open-btn ttl-btn" data-id="${t.id}">${esc(t.t)}</button>${t.one ? `<span class="award" style="color:var(--muted)">${esc(t.one)}</span>` : ''}</td><td>${tag(t.cat)}</td><td>${tag(t.st)}</td><td><button class="sh" data-id="${t.id}">Copy link</button></td></tr>`).join('')
      }</tbody></table>`;
    if (tab === 'projects')
      out.innerHTML = `<table class="stack"><thead><tr><th>Project</th><th>When</th><th>Area</th><th></th></tr></thead><tbody>${
        r.map(p => `<tr id="${p.id}"><td class="ttl"><button class="card-open-btn ttl-btn" data-id="${p.id}">${esc(p.t)}</button><span class="award" style="color:var(--muted)">${esc(p.one)}</span></td><td class="wk">${span(p)}</td><td>${tag(p.cat)}</td><td><button class="sh" data-id="${p.id}">Copy link</button></td></tr>`).join('')
      }</tbody></table>`;
    return;
  }

  // Gallery
  out.innerHTML = '<div class="grid">' + r.map(x => {
    if (tab === 'tools')
      return `<article class="card" id="${x.id}"><button class="card-open-btn card-open-cover" data-id="${x.id}" aria-label="Read about ${esc(x.t)}"></button>${x.img ? `<div class="th" style="--fc:${TINT(x.t)}"><img loading="lazy" alt="" src="${esc(x.img)}" onerror="this.remove()"></div>` : ''}<h3>${esc(x.t)}</h3>${x.one ? `<p style="margin:0;color:var(--muted)">${esc(x.one)}</p>` : ''}<div>${tag(x.cat)}${tag(x.st)}</div><div class="foot"><span></span><button class="sh" data-id="${x.id}">Copy link</button></div></article>`;
    if (tab === 'projects')
      return `<article class="card" id="${x.id}"><button class="card-open-btn card-open-cover" data-id="${x.id}" aria-label="Read about ${esc(x.t)}"></button><div class="th" style="--fc:${TINT(x.cat)}"><img loading="lazy" alt="" src="${esc(x.img)}" onerror="this.remove()"></div><span class="wk">${span(x)}</span><h3>${esc(x.t)}</h3><p style="margin:0;color:var(--muted)">${esc(x.one)}</p><div>${tag(x.cat)}</div><div class="foot"><span></span><button class="sh" data-id="${x.id}">Copy link</button></div></article>`;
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

  document.querySelectorAll('.lb-tab-nav a').forEach(a =>
    a.toggleAttribute('aria-current', a.getAttribute('href') === '#' + tab)
  );

  setView(view);
}

/* ── Reader panel ──────────────────────────────────────────────────────────────
   Opens via card-open-btn click or ?open=<id> on page load.
   Closes via close button, Escape key, or browser Back.
   Pushes one history entry; Back pops it → popstate → closeReader.
 */

const allItems = [...tools, ...projects];
const itemById = id => allItems.find(x => x.id === id);

let readerOpen = false;
let readerFocusBefore = null;

function fmtDate(d) {
  if (!d) return '';
  return new Date((d.length > 7 ? d : d + '-01') + 'T12:00').toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
}

function buildMeta(item) {
  const parts = [];
  if (item.cat) parts.push(item.cat);
  const start = fmtDate(item.d);
  if (start) {
    if (item.ongoing)      parts.push(start + ' – Ongoing');
    else if (item.end)     parts.push(start + ' – ' + fmtDate(item.end));
    else                   parts.push(start);
  }
  if (item.st && item.type === 'Tool') parts.push(item.st);
  return parts.join(' · ');
}

/* Render body nodes as DOM (no innerHTML with user content) */
function renderBodyNodes(nodes, container) {
  container.innerHTML = '';
  if (!nodes || !nodes.length) return;
  for (const node of nodes) {
    let el;
    if (node.t === 'h1')       el = document.createElement('h2');
    else if (node.t === 'h2')  el = document.createElement('h3');
    else if (node.t === 'h3')  el = document.createElement('h4');
    else if (node.t === 'li' || node.t === 'oli') el = document.createElement('li');
    else if (node.t === 'q')   el = document.createElement('blockquote');
    else                       el = document.createElement('p');

    for (const run of (node.runs || [])) {
      if (run.href) {
        const a = document.createElement('a');
        a.href = run.href;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        const sr = document.createElement('span');
        sr.className = 'sr-only';
        sr.textContent = ' (opens in a new tab)';
        a.textContent = run.text;
        a.appendChild(sr);
        el.appendChild(a);
      } else {
        el.appendChild(document.createTextNode(run.text));
      }
    }
    container.appendChild(el);
  }
}

function openReader(id, pushState) {
  const item = itemById(id); if (!item) return;
  readerFocusBefore = document.activeElement;
  readerOpen = true;

  if (pushState !== false) {
    const sp = new URLSearchParams(location.search);
    sp.set('open', id);
    history.pushState({ open: id }, '', '?' + sp.toString() + (location.hash || ''));
  }

  // Image
  const imgWrap = $('reader-img-wrap');
  imgWrap.innerHTML = '';
  if (item.img) {
    const img = document.createElement('img');
    img.src = item.img;
    img.alt = '';
    img.className = 'reader-img';
    img.onerror = () => imgWrap.hidden = true;
    imgWrap.hidden = false;
    imgWrap.appendChild(img);
  } else {
    imgWrap.hidden = true;
  }

  // Title
  const titleEl = $('reader-title');
  titleEl.textContent = item.t;

  // Meta
  $('reader-meta').textContent = buildMeta(item);

  // Body
  const bodyEl = $('reader-body');
  const hasBody = item.body && item.body.length > 0;
  if (hasBody) {
    renderBodyNodes(item.body, bodyEl);
  } else {
    bodyEl.innerHTML = '';
    if (item.one) {
      const p = document.createElement('p');
      p.className = 'reader-oneliner';
      p.textContent = item.one;
      bodyEl.appendChild(p);
    }
  }

  // Action buttons
  const actionsEl = $('reader-actions');
  actionsEl.innerHTML = '';
  if (item.link1 && item.link1Label) {
    const a = document.createElement('a');
    a.href = item.link1;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.className = 'reader-btn reader-btn--primary';
    a.textContent = item.link1Label;
    const sr = document.createElement('span');
    sr.className = 'sr-only';
    sr.textContent = ' (opens in a new tab)';
    a.appendChild(sr);
    actionsEl.appendChild(a);
  }
  if (item.link2 && item.link2Label) {
    const a = document.createElement('a');
    a.href = item.link2;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.className = 'reader-btn reader-btn--secondary';
    a.textContent = item.link2Label;
    const sr = document.createElement('span');
    sr.className = 'sr-only';
    sr.textContent = ' (opens in a new tab)';
    a.appendChild(sr);
    actionsEl.appendChild(a);
  }
  // Copy link button
  const copyBtn = document.createElement('button');
  copyBtn.className = 'sh reader-copy-btn';
  copyBtn.textContent = 'Copy link';
  copyBtn.onclick = async () => {
    const url = location.origin + '/lab?open=' + id;
    try { await navigator.clipboard.writeText(url); toast('Link copied — send it to someone'); }
    catch { toast(url); }
  };
  actionsEl.appendChild(copyBtn);

  // Next question block
  const nqEl = $('reader-nq');
  if (nqEl) {
    const nq = item.nextQuestion || '';
    if (nq) {
      nqEl.innerHTML = '<p class="reader-nq-lbl">A QUESTION TO TAKE WITH YOU</p>'
        + '<p class="reader-nq-q">' + nq.replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])) + '</p>';
      nqEl.hidden = false;
    } else {
      nqEl.innerHTML = '';
      nqEl.hidden = true;
    }
  }

  // Show panel
  const panel = $('reader-panel');
  panel.hidden = false;
  document.body.style.overflow = 'hidden';
  setTimeout(() => {
    panel.classList.add('reader-panel--open');
    $('reader-close')?.focus();
  }, 10);
}

function closeReader(options) {
  if (!readerOpen) return;
  readerOpen = false;
  const panel = $('reader-panel');
  panel.classList.remove('reader-panel--open');
  document.body.style.overflow = '';

  if (options?.popHistory) {
    history.back();
  } else {
    // Remove ?open= from URL without pushing a new entry
    const sp = new URLSearchParams(location.search);
    sp.delete('open');
    const qs = sp.toString();
    history.replaceState(null, '', location.pathname + (qs ? '?' + qs : '') + (location.hash || ''));
  }

  setTimeout(() => {
    panel.hidden = true;
    if (readerFocusBefore) { try { readerFocusBefore.focus(); } catch(e) {} }
  }, 200);
}

// Keyboard: Escape closes reader
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    if (readerOpen) { closeReader({ popHistory: true }); return; }
    closeFilterPanel();
  }
});

// Backdrop click closes reader
$('reader-backdrop')?.addEventListener('click', () => {
  if (readerOpen) closeReader({ popHistory: true });
});

// Close button
$('reader-close')?.addEventListener('click', () => closeReader({ popHistory: true }));

// Browser Back: popstate closes reader
window.addEventListener('popstate', e => {
  const sp = new URLSearchParams(location.search);
  const openId = sp.get('open');
  if (openId) {
    // navigated forward to ?open=
    openReader(openId, false);
  } else if (readerOpen) {
    // navigated back past ?open= → close without pushing another state
    readerOpen = false;
    const panel = $('reader-panel');
    panel.classList.remove('reader-panel--open');
    document.body.style.overflow = '';
    setTimeout(() => {
      panel.hidden = true;
      if (readerFocusBefore) { try { readerFocusBefore.focus(); } catch(e) {} }
    }, 200);
  }
});

/* ── copy link / toast ── */
let _tt;
function toast(m) {
  const t = $('toast'); if (!t) return;
  t.textContent = m; t.classList.add('on');
  clearTimeout(_tt); _tt = setTimeout(() => t.classList.remove('on'), 1800);
}

// Delegate clicks on card-open-btn and .sh (copy) buttons in the grid
$('out').addEventListener('click', async e => {
  const openBtn = e.target.closest('.card-open-btn');
  if (openBtn) { openReader(openBtn.dataset.id); return; }

  const copyBtn = e.target.closest('.sh');
  if (copyBtn && !copyBtn.closest('#reader-actions')) {
    const id = copyBtn.dataset.id;
    const url = id ? location.origin + '/lab?open=' + id : location.href.split('#')[0];
    try { await navigator.clipboard.writeText(url); toast('Link copied — send it to someone'); }
    catch { toast(url); }
  }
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

// On page load: check for ?open= and open reader if present
const _sp = new URLSearchParams(location.search);
const _openId = _sp.get('open');

go();

if (_openId) {
  // Open reader without pushing another history entry (we're already at this URL)
  setTimeout(() => openReader(_openId, false), 0);
}
}
