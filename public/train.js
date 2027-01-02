{
const D = JSON.parse(document.getElementById('train-data').textContent);
const { stories, towns } = D;
const journeys         = D.journeys         || [];
const journeyQuestions = D.journeyQuestions || [];
const threadQuestions  = D.threadQuestions  || {};
const trainCopy        = D.trainCopy        || {};

// ── Connections / Off-the-line ────────────────────────────────────────────────
const _trainConns     = D.connections    || [];
const _offLinePosts   = D.offLinePosts   || [];
const _offLineBooks   = D.offLineBooks   || [];
const _offLineTools   = D.offLineTools   || [];
const _offLineProjects = D.offLineProjects || [];

const _connsByNid = {};
for (const c of _trainConns) {
  for (const ep of c.ends) {
    (_connsByNid[ep.nid] ??= []).push(c);
  }
}

function _resolveOffLine(ep) {
  if (ep.type === 'post')  return _offLinePosts.find(p => p.nid === ep.nid)   || null;
  if (ep.type === 'book')  return _offLineBooks.find(b => b.nid === ep.nid)   || null;
  if (ep.type === 'site')  return _offLineTools.find(t => t.nid === ep.nid)   || _offLineProjects.find(p => p.nid === ep.nid) || null;
  return null;
}

function _pickOffLine() {
  for (const piece of carriage) {
    if (!piece.nid) continue;
    for (const c of (_connsByNid[piece.nid] || [])) {
      const otherEp = c.ends.find(ep => ep.nid !== piece.nid);
      if (!otherEp || otherEp.type === 'story') continue;
      const item = _resolveOffLine(otherEp);
      if (!item || shownOffLine.has(item.nid)) continue;
      return { item, why: c.why, type: otherEp.type };
    }
  }
  return null;
}
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const fmtWc = wc => wc ? wc.toLocaleString() + ' words' + (wc >= 100 ? ' · ~' + Math.round(wc/238) + ' min' : '') : '';

// ── theme toggle ──
(function() {
  const btn = $('train-theme'), sun = $('t-sun'), moon = $('t-moon');
  if (!btn) return;
  function apply(t) {
    document.documentElement.setAttribute('data-theme', t);
    try { localStorage.setItem('theme', t); } catch(e) {}
    sun.style.display  = t === 'dark' ? '' : 'none';
    moon.style.display = t === 'dark' ? 'none' : '';
    btn.setAttribute('aria-label', t === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
  }
  const cur = document.documentElement.getAttribute('data-theme') || (window.matchMedia('(prefers-color-scheme:dark)').matches ? 'dark' : 'light');
  apply(cur);
  btn.addEventListener('click', () => apply(document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark'));
})();

// ── state ──
let route = [];       // town IDs visited in order
let curTown = '';     // current town ID
let curStory = null;  // current story object
let carriage = [];    // picked-up stories (max 3)
let shownOffLine = new Set(); // off-line card nids shown this ride
let mode       = 'story';  // 'story' | 'journey'
let curJourney = null;
let jStep      = 0;        // 0=spark 1=trap 2=key 3=closing
let jCarriage  = [];       // {title, url, type}
let lastConnWhy = '';  // connection why text that led to current stop
let firstStoryQ = '';  // opening question computed when boarding
let passedThrough = []; // every story shown as current stop this ride
let nextAutoStory = null; // pre-computed next stop story (for question button)
let nextAutoTown  = null; // pre-computed next town

// ── helpers ──
const townById = id => towns.find(t => t.id === id);
const storiesInTown = id => stories.filter(s => s.towns.includes(id));
const storiesInBothTowns = (a, b) => stories.filter(s => s.towns.includes(a) && s.towns.includes(b));
const questionKey = (a, b) => [a, b].sort().join('|');
const pickRandom = arr => arr[Math.floor(Math.random() * arr.length)];

// ── route planning ──
function getAdjacentTowns() {
  // Towns reachable from current via shared stories
  return towns.map(t => t.id).filter(tid => tid !== curTown && storiesInBothTowns(curTown, tid).length > 0);
}

function getAutoNextTown() {
  const adj = getAdjacentTowns();
  if (!adj.length) return pickRandom(towns.filter(t => t.id !== curTown)).id;
  const unvisited = adj.filter(tid => !route.includes(tid));
  return pickRandom(unvisited.length ? unvisited : adj);
}

function getChangeLineOptions(n) {
  // n alternative towns (not the auto-next one, not current)
  const adj = getAdjacentTowns();
  const pool = adj.length >= n + 1 ? adj : [...new Set([...adj, ...towns.map(t => t.id).filter(tid => tid !== curTown)])];
  const autoNext = getAutoNextTown();
  const opts = pool.filter(tid => tid !== autoNext).slice(0, n);
  return opts.map(tid => townById(tid)).filter(Boolean);
}

// ── spine colour + contrast helpers ──
function spineColor(f) {
  const lf = (f || '').toLowerCase();
  if (lf.includes('essay')) return '#34454c';
  if (lf.includes('post') || lf.includes('newsletter') || lf.includes('column')) return '#d8a37b';
  if (lf.includes('book')) return '#71502f';
  if (lf.includes('tool') || lf.includes('project')) return '#111314';
  return '#064f6e';
}
function contrastText(bg) {
  const h = bg.replace('#', '');
  const [r, g, b] = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16));
  const lin = c => { const s = c / 255; return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); };
  const lum = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  const darkL = 0.2126 * lin(0x11) + 0.7152 * lin(0x13) + 0.0722 * lin(0x14);
  const lightL = 0.2126 * lin(0xf5) + 0.7152 * lin(0xec) + 0.0722 * lin(0xc2);
  const rD = (Math.max(lum, darkL) + 0.05) / (Math.min(lum, darkL) + 0.05);
  const rL = (Math.max(lum, lightL) + 0.05) / (Math.min(lum, lightL) + 0.05);
  return rD >= rL ? '#111314' : '#f5ecc2';
}

// ── curated next-stop candidates ──
function getCuratedNextStops(nid, forSecondStop) {
  const conns = _connsByNid[nid] || [];
  const results = [];
  for (const c of conns) {
    const otherEp = c.ends.find(ep => ep.nid !== nid);
    if (!otherEp || otherEp.type !== 'story') continue;
    if (!c.why) continue;
    const story = stories.find(s => s.nid === otherEp.nid);
    if (!story || carriage.some(x => x.id === story.id)) continue;
    results.push({ story, why: c.why, kind: c.kind || '' });
  }
  if (forSecondStop) {
    results.sort((a, b) => {
      const rank = k => k === 'Contradicts' ? 0 : k === 'Same idea from another angle' ? 1 : 2;
      return rank(a.kind) - rank(b.kind);
    });
  }
  return results;
}

// ── split-flap departures board ──
const FLAP = ' ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-:.,\'!?';
const DEST_LEN = 18;
const LINE_LEN = 10;

let boardRows = [];        // current 6 story objects shown on board
let todayTimetable = [];   // Array<{ story, time, isNew }> for the day
let timetablePointer = 0;  // index of the first visible row in todayTimetable
let departTimer = null;    // setTimeout handle for next departure

function truncDest(t) {
  const u = t.toUpperCase();
  return u.length > DEST_LEN ? u.slice(0, DEST_LEN - 3) + '...' : u;
}

function makeFlapChars(text, maxLen) {
  const str = String(text).toUpperCase();
  const padded = str.length > maxLen ? str.slice(0, maxLen) : str.padEnd(maxLen, ' ');
  return [...padded].map(c => `<span class="flap-ch">${esc(c)}</span>`).join('');
}

function animateFlapEl(el, text, maxLen, reduced) {
  if (!el) return;
  const str = String(text).toUpperCase();
  const target = str.length > maxLen ? str.slice(0, maxLen) : str.padEnd(maxLen, ' ');
  const spans = el.querySelectorAll('.flap-ch');
  spans.forEach((sp, i) => {
    const ch = target[i] || ' ';
    if (reduced) { sp.textContent = ch; return; }
    const ms = 350 + Math.random() * 250;
    const frames = Math.round(ms / 50);
    let f = 0;
    const iv = setInterval(() => {
      if (f++ < frames) sp.textContent = FLAP[Math.floor(Math.random() * FLAP.length)];
      else { sp.textContent = ch; clearInterval(iv); }
    }, 50);
  });
}

// ── timetable engine ──
function mulberry32(seed) {
  return function() {
    seed |= 0; seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

function chicagoDate() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(new Date());
}

function chicagoTimeStr() {
  return new Intl.DateTimeFormat('en-US', {
    hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Chicago',
  }).format(new Date());
}

function dateToSeed(str) {
  return str.split('-').reduce((a, n) => a * 1000 + parseInt(n, 10), 0);
}

function buildTimetable(dateStr) {
  const rand = mulberry32(dateToSeed(dateStr));
  function seededShuffle(arr) {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // 14-day cutoff relative to the requested date
  const [y, mo, d] = dateStr.split('-').map(Number);
  const ref = new Date(Date.UTC(y, mo - 1, d));
  ref.setUTCDate(ref.getUTCDate() - 14);
  const cutoff = ref.toISOString().slice(0, 10);

  const newStories = seededShuffle(stories.filter(s => s.d >= cutoff));
  const oldStories = seededShuffle(stories.filter(s => s.d < cutoff));

  const pool = [];
  const usedIds = new Set();
  const usedTowns = new Set();

  // Fill with new stories first (spread across towns)
  for (const s of newStories) {
    if (pool.length >= 24) break;
    if (usedIds.has(s.id)) continue;
    pool.push({ story: s, isNew: true });
    usedIds.add(s.id);
    s.towns.forEach(t => usedTowns.add(t));
  }

  // Fill remaining slots with old stories, preferring distinct towns
  for (const s of oldStories) {
    if (pool.length >= 24) break;
    if (usedIds.has(s.id)) continue;
    if (s.towns.some(t => usedTowns.has(t)) && pool.length < 20) continue;
    pool.push({ story: s, isNew: false });
    usedIds.add(s.id);
    s.towns.forEach(t => usedTowns.add(t));
  }

  // Pad to 24 if needed (allow town repeats)
  for (const s of oldStories) {
    if (pool.length >= 24) break;
    if (usedIds.has(s.id)) continue;
    pool.push({ story: s, isNew: false });
    usedIds.add(s.id);
  }

  // Assign real clock times from 06:00
  let mins = 6 * 60;
  return pool.slice(0, 24).map(entry => {
    const h = Math.floor(mins / 60) % 24;
    const m = mins % 60;
    const time = String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
    mins += 5 + Math.floor(rand() * 8); // 5–12 min gap
    return { ...entry, time };
  });
}

function statusForEntry(entry, rowIdx) {
  if (rowIdx === 0) return { cls: 'dr-status--boarding', text: 'BOARDING' };
  if (entry.isNew) return { cls: 'dr-status--new', text: 'NEW' };
  return { cls: '', text: 'ON TIME' };
}

function buildRowEl(entry, rowIdx, blankContent) {
  const btn = document.createElement('button');
  btn.className = 'depart-row';
  btn.setAttribute('aria-label', esc('Board: ' + entry.story.t));
  const st = statusForEntry(entry, rowIdx);
  const dest = blankContent ? makeFlapChars('', DEST_LEN) : makeFlapChars(truncDest(entry.story.t), DEST_LEN);
  const line = blankContent ? makeFlapChars('', LINE_LEN) : makeFlapChars((townById(entry.story.towns[0])?.name || '').toUpperCase(), LINE_LEN);
  btn.innerHTML =
    `<span class="dr-time">${esc(entry.time)}</span>` +
    `<span class="dr-dest">${dest}</span>` +
    `<span class="dr-line">${line}</span>` +
    `<span class="dr-status${st.cls ? ' ' + st.cls : ''}">${st.text}</span>` +
    `<span class="dr-board">BOARD →</span>`;
  btn.onclick = () => board_(entry.story);
  return btn;
}

function updateBoardStatuses() {
  const board = $('depart-rows'); if (!board) return;
  board.querySelectorAll('.depart-row').forEach((row, i) => {
    const entry = { story: boardRows[i], isNew: todayTimetable[timetablePointer + i]?.isNew || false };
    const st = statusForEntry(entry, i);
    const statusEl = row.querySelector('.dr-status');
    if (statusEl) {
      statusEl.className = 'dr-status' + (st.cls ? ' ' + st.cls : '');
      statusEl.textContent = st.text;
    }
  });
}

function buildBoard(dateStr, targetTime) {
  const board = $('depart-rows'); if (!board) return;

  const date = dateStr || chicagoDate();
  todayTimetable = buildTimetable(date);

  if (targetTime) {
    // For ?d=&t= links: find that entry and board it immediately
    const entry = todayTimetable.find(e => e.time === targetTime);
    if (entry) { board_(entry.story); return; }
  }

  // Find next 6 entries after current Chicago time
  const now = chicagoTimeStr();
  let startIdx = todayTimetable.findIndex(e => e.time >= now);
  if (startIdx < 0) startIdx = 0; // past last — wrap to start

  timetablePointer = startIdx;
  boardRows = todayTimetable.slice(startIdx, startIdx + 6).map(e => e.story);

  // Pad with entries from start if fewer than 6 remain
  if (boardRows.length < 6) {
    const need = 6 - boardRows.length;
    boardRows = boardRows.concat(todayTimetable.slice(0, need).map(e => e.story));
  }

  board.innerHTML = '';
  todayTimetable.slice(startIdx, startIdx + 6).forEach((entry, i) => {
    if (boardRows[i]) board.appendChild(buildRowEl(entry, i, false));
  });
  // fill any padded rows
  if (board.children.length < 6) {
    const need = 6 - board.children.length;
    todayTimetable.slice(0, need).forEach((entry, i) => {
      board.appendChild(buildRowEl(entry, board.children.length, false));
    });
  }

  startDepartureLoop();
}

// ── departure loop + pause logic ──
let boardPaused = false;
let touchIdleTimer = null;
let departureLoopActive = false;
let boardPauseAttached  = false;
let justDeparted = null;

function pauseBoard() { boardPaused = true; }
function unpauseBoard() {
  boardPaused = false;
  if (!departureLoopActive) startDepartureLoop();
}

function attachBoardPauseListeners() {
  if (boardPauseAttached) return; boardPauseAttached = true;
  const boardEl = $('depart-board'); if (!boardEl) return;

  boardEl.addEventListener('pointerenter', pauseBoard);
  boardEl.addEventListener('pointerleave', unpauseBoard);

  boardEl.addEventListener('focusin', e => {
    if (e.target.closest('.depart-row')) pauseBoard();
  });
  boardEl.addEventListener('focusout', e => {
    if (!boardEl.contains(e.relatedTarget)) unpauseBoard();
  });

  function touchOrScroll() {
    boardPaused = true;
    clearTimeout(touchIdleTimer);
    touchIdleTimer = setTimeout(unpauseBoard, 5000);
  }
  boardEl.addEventListener('touchstart', touchOrScroll, { passive: true });
  boardEl.addEventListener('scroll', touchOrScroll, { passive: true });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pauseBoard(); else unpauseBoard();
  });
}

function doDeparture() {
  const board = $('depart-rows');
  const boardEl = $('depart-board');
  if (!board || !boardEl) return;

  // Never move a row being pressed
  if (board.querySelector('.depart-row:active')) return;

  const topRow = board.querySelector('.depart-row');
  if (!topRow) return;

  const reduced = window.matchMedia('(prefers-reduced-motion:reduce)').matches;

  // Advance timetable pointer and pick next entry
  const nextPointer = (timetablePointer + 6) % todayTimetable.length;
  const nextEntry = todayTimetable[nextPointer];
  if (!nextEntry) return;

  // Record just-departed before modifying boardRows
  justDeparted = { story: boardRows[0], entry: todayTimetable[timetablePointer] };
  timetablePointer = (timetablePointer + 1) % todayTimetable.length;

  if (reduced) {
    // Instant swap: remove top, append new, update statuses, 250ms highlight
    boardRows.shift();
    boardRows.push(nextEntry.story);
    topRow.remove();
    const newRow = buildRowEl(nextEntry, 5, false);
    newRow.classList.add('dr-new-entry');
    board.appendChild(newRow);
    updateBoardStatuses();
    renderJustDeparted();
    newRow.addEventListener('animationend', () => newRow.classList.remove('dr-new-entry'), { once: true });
    return;
  }

  // Full animation: flip top to blank → wait → slide → flip new in
  animateFlapEl(topRow.querySelector('.dr-dest'), '', DEST_LEN, false);
  animateFlapEl(topRow.querySelector('.dr-line'), '', LINE_LEN, false);

  setTimeout(() => {
    // Build new row with blank flap content
    const newRow = buildRowEl(nextEntry, 5, true);
    board.appendChild(newRow);

    // Freeze board height so the 7th row is clipped during slide
    const frozenH = boardEl.offsetHeight;
    boardEl.style.height = frozenH + 'px';

    const rowH = topRow.getBoundingClientRect().height || 44;

    board.style.transition = 'transform 250ms ease';
    board.style.transform = `translateY(-${rowH}px)`;

    setTimeout(() => {
      board.style.transition = '';
      board.style.transform = '';
      boardEl.style.height = '';
      topRow.remove();
      boardRows.shift();
      boardRows.push(nextEntry.story);
      updateBoardStatuses();
      renderJustDeparted();

      // Flip new content into the bottom row
      animateFlapEl(newRow.querySelector('.dr-dest'), truncDest(nextEntry.story.t), DEST_LEN, false);
      animateFlapEl(newRow.querySelector('.dr-line'), (townById(nextEntry.story.towns[0])?.name || '').toUpperCase(), LINE_LEN, false);
    }, 260);
  }, 650);
}

function renderJustDeparted() {
  const el = $('depart-just-left'); if (!el || !justDeparted) return;
  const s = justDeparted.story;
  const t = justDeparted.entry?.time || '';
  const dateStr = chicagoDate();
  const href = t ? `/train?d=${dateStr}&t=${encodeURIComponent(t)}` : '#';
  el.innerHTML = `Just departed: <a class="jd-link" href="${esc(href)}">${esc(s.t)}</a> · catch it anyway →`;
  el.querySelector('.jd-link').addEventListener('click', e => {
    e.preventDefault();
    board_(s);
  });
}

// ── timetable list toggle ──
let timetableBuilt = false;
function initTimetableToggle() {
  const btn = $('depart-timetable-btn');
  const panel = $('depart-timetable');
  if (!btn || !panel) return;
  btn.addEventListener('click', () => {
    const isHidden = panel.hidden;
    panel.hidden = !isHidden;
    btn.textContent = isHidden ? 'Hide timetable' : 'Today\'s timetable';
    if (isHidden && !timetableBuilt) {
      buildTimetableList();
      timetableBuilt = true;
    }
  });
}

function buildTimetableList() {
  const inner = $('depart-timetable-inner'); if (!inner) return;
  if (!todayTimetable.length) return;
  const now = chicagoTimeStr();
  inner.innerHTML = '';
  todayTimetable.forEach(entry => {
    const past = entry.time < now;
    const statusText = past ? 'Departed' : entry.isNew ? 'NEW' : 'ON TIME';
    const btn = document.createElement('button');
    btn.className = 'tt-row' + (past ? ' tt-past' : '');
    btn.innerHTML =
      `<span class="tt-time">${esc(entry.time)}</span>` +
      `<span class="tt-dest">${esc(truncDest(entry.story.t))}</span>` +
      `<span class="tt-line">${esc((townById(entry.story.towns[0])?.name || '').toUpperCase())}</span>` +
      `<span class="tt-status">${statusText}</span>` +
      `<span class="tt-board">BOARD →</span>`;
    btn.onclick = () => board_(entry.story);
    inner.appendChild(btn);
  });
}

function startDepartureLoop() {
  if (departureLoopActive) return;
  departureLoopActive = true;
  attachBoardPauseListeners();
  schedule();
  function schedule() {
    if (!departureLoopActive) return;
    departTimer = setTimeout(() => {
      if (!boardPaused && !document.hidden) doDeparture();
      schedule();
    }, 10000 + Math.random() * 2000);
  }
}

// ── live clock (America/Chicago) ──
function startClock() {
  const el = $('depart-clock'); if (!el) return;
  function tick() {
    el.textContent = new Intl.DateTimeFormat('en-US', {
      hour: '2-digit', minute: '2-digit', hour12: false,
      timeZone: 'America/Chicago',
    }).format(new Date());
  }
  tick();
  const msToNextMinute = 60000 - (Date.now() % 60000);
  setTimeout(() => { tick(); setInterval(tick, 60000); }, msToNextMinute);
}

// ── Train landing: collapse after first ride ──
function collapseLanding() {
  var landing = $('train-landing');
  if (!landing) return;
  landing.classList.add('train-landing--collapsed');
  try { sessionStorage.setItem('trainHasRidden', '1'); } catch(e) {}
}

// ── boarding ──
function board_(story) {
  if (!story) return;
  mode = 'story';
  curStory = story;
  curTown = story.towns[0];
  route = [curTown];
  carriage = [];
  passedThrough = [story];
  shownOffLine = new Set();
  lastConnWhy = '';
  firstStoryQ = story.question
    || (story.thread || []).reduce((q, t) => q || threadQuestions[t] || '', '')
    || pickRandom(Object.values(threadQuestions).filter(Boolean))
    || '';
  const rideEl = $('train-ride');
  if (rideEl) rideEl.classList.remove('journey-mode');
  collapseLanding();
  showRide();
  renderAll();
  stopDepartureLoop();
  stopJourneyDepartureLoop();
}

function stopDepartureLoop() {
  departureLoopActive = false;
  if (departTimer) { clearTimeout(departTimer); departTimer = null; }
}

// prefer a story that has an opening question so the first stop isn't silent
function pickStoryWithQ(ss) {
  const withQ = ss.filter(s => s.question || (s.thread || []).some(t => threadQuestions[t]));
  return pickRandom(withQ.length ? withQ : ss);
}

// random boarding: pick from ALL stories to guarantee an opening question exists
function boardRandom() {
  board_(pickStoryWithQ(stories));
}

function boardTown(townId) {
  const ss = storiesInTown(townId);
  if (!ss.length) return;
  board_(pickStoryWithQ(ss));
}

$('board-random').onclick = boardRandom;

// ── show/hide lobby/ride ──
function showLobby() {
  $('train-lobby').hidden = false;
  $('train-ride').hidden = true;
  timetableBuilt = false;
  mode = 'story'; curJourney = null; jStep = 0; jCarriage = [];
  stopDepartureLoop();
  stopJourneyDepartureLoop();
  if (journeys.length >= 3) {
    buildJourneyBoard();
  } else {
    buildBoard();
  }
  startClock();
  initTimetableToggle();
}

function showRide() {
  $('train-lobby').hidden = true;
  $('train-ride').hidden = false;
}


// ── town accent colour ──
function townColor(id) {
  return ({ 'sci-fi':'#064f6e','realism':'#ae5224','philosophy':'#4f4086','horror':'#a62c37','making':'#635a3a','fable':'#71502f' })[id] || 'var(--accent)';
}

// ── route strip — visited + ghost upcoming ──
function renderRoute() {
  const bar = $('route-bar');
  if (!bar) return;

  const adj = getAdjacentTowns().filter(tid => !route.includes(tid)).slice(0, 3);
  const parts = [];

  route.forEach((tid, i) => {
    const isCur = i === route.length - 1;
    const t = townById(tid);
    const name = esc(t?.name || tid);
    if (i > 0) parts.push('<span class="rd-track" aria-hidden="true"></span>');
    parts.push(
      `<div class="rd-seg ${isCur ? 'rd-cur' : 'rd-past'}" data-town="${esc(tid)}">` +
        `<button class="rd-dot" aria-label="${isCur ? 'Current stop: ' + name : 'Back to ' + name}" ${isCur ? 'disabled' : ''}></button>` +
      `</div>`
    );
  });

  adj.forEach(tid => {
    const t = townById(tid);
    const name = esc(t?.name || tid);
    parts.push('<span class="rd-track rd-future" aria-hidden="true"></span>');
    parts.push(
      `<div class="rd-seg rd-future" data-town="${esc(tid)}">` +
        `<button class="rd-dot" aria-label="Go to ${name}"></button>` +
      `</div>`
    );
  });

  bar.innerHTML = parts.join('');

  bar.querySelectorAll('.rd-past button').forEach(btn => {
    btn.onclick = () => {
      const tid = btn.closest('[data-town]').dataset.town;
      const idx = route.indexOf(tid);
      if (idx < 0) return;
      route = route.slice(0, idx + 1);
      curTown = tid;
      const ss = storiesInTown(tid);
      if (ss.length) curStory = pickRandom(ss);
      renderAll();
    };
  });

  bar.querySelectorAll('.rd-future button').forEach(btn => {
    btn.onclick = () => moveToTown(btn.closest('[data-town]').dataset.town);
  });
}

// ── current stop card ──
function renderStop() {
  const el = $('current-stop'); if (!el) return;
  if (mode !== 'journey' && !curStory) return;

  if (mode === 'journey') { renderJourneyStop(); return; }

  const s = curStory;
  const isFirst = route.length === 1;

  // Pre-compute next stop so question button text is stable
  nextAutoTown  = getAutoNextTown();
  const nextBridge = storiesInBothTowns(curTown, nextAutoTown).filter(x => !passedThrough.some(p => p.id === x.id));
  const nextFallback = storiesInTown(nextAutoTown).filter(x => !passedThrough.some(p => p.id === x.id));
  nextAutoStory = nextBridge.length
    ? nextBridge[Math.floor(Math.random() * nextBridge.length)]
    : (nextFallback.length ? nextFallback[0] : (storiesInTown(nextAutoTown)[0] || null));

  const footerHtml = _footerHtml();

  if (isFirst) {
    // ── First stop: opening question + first sentence ──
    const qHtml = firstStoryQ
      ? esc(firstStoryQ).replace(/\?$/, '<span class="ride-q-signal">?</span>')
      : '';
    const sentHtml = (s.discovery || s.why)
      ? `<p class="stop-first-sent">${esc(s.discovery || s.why)}</p>`
      : '';
    el.innerHTML = `<div class="stop-screen-first">${qHtml ? `<p class="ride-q-text">${qHtml}</p>` : ''}${sentHtml}${footerHtml}</div>`;
    _wireFooter(el);
  } else {
    // ── Middle stop: heading (as reader link) + sentence + piece row + where I saw this ──
    const inCarriage = carriage.some(c => c.id === s.id);
    const spine = spineColor(s.f);
    const metaStr = [s.f, s.w ? 'week ' + String(s.w).padStart(3,'0') : ''].filter(Boolean).join(', ');

    let headingInner = '';
    if (s.url) {
      if (s.readOnSite && s.nid) {
        headingInner = `<button class="read-inline" data-nid="${esc(s.nid)}" data-type="story" data-t="${esc(s.t)}" data-meta="${esc(metaStr)}" data-url="${esc(s.url)}">${esc(s.t)}</button>`;
      } else {
        headingInner = `<a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.t)}<span class="sr-only"> (opens in a new tab)</span></a>`;
      }
    } else {
      headingInner = esc(s.t);
    }

    const whereText = s.why || '';
    const whereHtml = whereText
      ? `<details class="stop-where"><summary class="stop-where-sum">Where I saw this</summary><p class="stop-where-text">${esc(whereText)}</p></details>`
      : '';

    el.innerHTML = `<div class="stop-screen-mid">
      <h2 class="stop-heading" id="stop-title" tabindex="-1">${headingInner}</h2>
      ${s.discovery ? `<p class="stop-sentence">${esc(s.discovery)}</p>` : ''}
      <hr class="stop-rule" aria-hidden="true">
      <div class="stop-piece-rows">
        <div class="piece-row">
          <div class="piece-spine" style="background:${spine}" aria-hidden="true"></div>
          <div class="piece-info"><span class="piece-meta">${esc(metaStr)}</span></div>
          <button class="piece-pickup${inCarriage ? ' picked' : ''}" data-id="${esc(s.id)}">${inCarriage ? '✓ In carriage' : 'Pick up'}</button>
        </div>
      </div>${whereHtml}${footerHtml}
    </div>`;

    el.querySelector('.piece-pickup').onclick = () => toggleCarriage(s);
    _wireFooter(el);

    requestAnimationFrame(() => {
      const h = el.querySelector('#stop-title');
      if (h) h.focus({ preventScroll: true });
      ariaAnnounce(`Stop: ${s.t}`);
    });
  }

  renderStopFooter(); // clears standalone #stop-footer div
}

// ── stop footer — question button + change trains ──
// Returns the HTML fragment to embed inside .stop-screen-* divs
function _footerHtml() {
  const isFirst = route.length === 1;
  let rideQ = '';
  if (!isFirst && nextAutoStory) {
    rideQ = nextAutoStory.question || '';
    if (!rideQ && nextAutoStory.thread?.length) {
      for (const t of nextAutoStory.thread) {
        if (threadQuestions[t]) { rideQ = threadQuestions[t]; break; }
      }
    }
  }

  let btnInner = '';
  if (rideQ) {
    btnInner = `<span class="qr-question">${esc(rideQ).replace(/\?$/, '<span class="qr-signal">?</span>')}</span><span class="qr-rideon">Ride on →</span>`;
  } else {
    btnInner = `<span class="qr-rideon">Ride on →</span>`;
  }

  return `<div class="stop-footer-inner">
    <button class="btn-ride-q" id="btn-ride-q">${btnInner}</button>
    <button class="btn-change-trains" id="btn-change-trains">Change trains</button>
  </div>`;
}

// Wire footer button handlers after innerHTML is set on a container
function _wireFooter(container) {
  const rideBtn = container.querySelector('#btn-ride-q');
  if (rideBtn) rideBtn.onclick = () => {
    if (nextAutoTown && nextAutoStory) {
      if (!route.includes(nextAutoTown)) route.push(nextAutoTown);
      curTown    = nextAutoTown;
      curStory   = nextAutoStory;
      passedThrough.push(curStory);
      renderAll();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      moveToTown(getAutoNextTown());
    }
  };
  const ctBtn = container.querySelector('#btn-change-trains');
  if (ctBtn) ctBtn.onclick = openChangeTrain;
}

function renderStopFooter() {
  // Footer is now inline inside the stop container; clear the standalone div
  const el = $('stop-footer'); if (el) el.innerHTML = '';
}

// ── change trains panel ──
function openChangeTrain() {
  const panel = $('ct-panel'); if (!panel) return;
  renderChangeTrain();
  panel.hidden = false;
  requestAnimationFrame(() => {
    const first = panel.querySelector('button, a');
    if (first) first.focus();
  });
}

function closeChangeTrain() {
  const panel = $('ct-panel'); if (!panel) return;
  panel.hidden = true;
  $('btn-change-trains')?.focus();
}

function renderChangeTrain() {
  const inner = $('ct-inner'); if (!inner) return;

  // ── Journey mode: show other journeys, not stories ──
  if (mode === 'journey') {
    const others = getChangeTrainJourneys(4);
    const jCardsHtml = others.length ? `
    <p class="ct-label">Other trains</p>
    <div class="rc-cards">${others.map(j => {
      return `<button class="rc-card jct-card" data-slug="${esc(j.slug)}">
        <div class="rc-body">
          <span class="rc-title">${esc(j.question)}</span>
        </div>
      </button>`;
    }).join('')}</div>` : '';

    inner.innerHTML = `
    <div class="ct-hd">
      <span class="ct-title">Change trains</span>
      <button class="ct-close" id="ct-close" aria-label="Close change trains">✕</button>
    </div>
    ${jCardsHtml}`;

    inner.querySelector('#ct-close').onclick = closeChangeTrain;
    inner.querySelectorAll('.jct-card').forEach(card => {
      card.onclick = () => {
        const j = journeys.find(x => x.slug === card.dataset.slug);
        if (!j) return;
        closeChangeTrain();
        boardJourney(j, true);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      };
    });
    return;
  }

  const allChoices = _buildRideChoices();
  const rcHtml = allChoices.length ? `
    <p class="ct-label">Next stops</p>
    <div class="rc-cards">${allChoices.map(({ story: s, why, townId }) => {
      const spine = spineColor(s.f);
      const town = townById(townId || s.towns[0]);
      const metaStr = [s.f, town?.name || ''].filter(Boolean).join(' · ');
      return `<button class="rc-card" data-nid="${esc(s.nid)}" data-why="${esc(why)}" data-tid="${esc(townId || s.towns[0])}" style="--spine:${spine}">
        <div class="rc-spine" aria-hidden="true"></div>
        <div class="rc-body">
          <span class="rc-meta">${esc(metaStr)}</span>
          <span class="rc-title">${esc(s.t)}</span>
          ${why ? `<p class="rc-why">${esc(why)}</p>` : ''}
        </div>
      </button>`;
    }).join('')}</div>` : '';

  const adj = getAdjacentTowns();
  const autoNext = getAutoNextTown();
  const nextTown = townById(autoNext);
  const curTownName = esc(townById(curTown)?.name || curTown);
  const owCards = [];
  const usedTowns = new Set();
  for (const tid of adj) {
    if (owCards.length >= 4) break;
    if (usedTowns.has(tid)) continue;
    const bridges = storiesInBothTowns(curTown, tid);
    if (!bridges.length) continue;
    const s = pickRandom(bridges);
    owCards.push({ s, town: townById(tid) });
    usedTowns.add(tid);
  }
  const owHtml = owCards.length ? `
    <p class="ct-ow-label">Out the window · between ${curTownName} and ${esc(nextTown?.name || autoNext)}</p>
    <div class="ow-cards">${owCards.map(({ s, town }) => {
      const col = townColor(town?.id || s.towns[0]);
      const weekStr = s.w ? `Week ${String(s.w).padStart(3, '0')} · ` : '';
      return `<button class="ow-card" data-sid="${esc(s.id)}" data-tid="${esc(town?.id || s.towns[0])}">
        <div class="ow-town-bar" style="background:${col}"></div>
        <span class="ow-meta">${weekStr}${esc(s.f || '')}</span>
        <span class="ow-title">${esc(s.t)}</span>
        <span class="ow-hop">Hop off here →</span>
      </button>`;
    }).join('')}</div>` : '';

  const offLine = carriage.length ? _pickOffLine() : null;
  if (offLine) shownOffLine.add(offLine.item.nid);
  const offLineHtml = offLine ? (() => {
    const { item, why } = offLine;
    const inner2 = `<span class="otl-title">${esc(item.t)}</span><span class="otl-why">${esc(why)}</span>`;
    return item.url
      ? `<div class="otl-wrap"><a class="otl-card" href="${esc(item.url)}" target="_blank" rel="noopener noreferrer">${inner2}<span class="sr-only"> (opens in a new tab)</span></a></div>`
      : `<div class="otl-wrap"><div class="otl-card">${inner2}</div></div>`;
  })() : '';

  inner.innerHTML = `
    <div class="ct-hd">
      <span class="ct-title">Change trains</span>
      <button class="ct-close" id="ct-close" aria-label="Close change trains">✕</button>
    </div>
    ${rcHtml}${owHtml}${offLineHtml}`;

  inner.querySelector('#ct-close').onclick = closeChangeTrain;

  inner.querySelectorAll('.rc-card').forEach(card => {
    card.onclick = () => {
      const story = stories.find(s => s.nid === card.dataset.nid);
      if (!story) return;
      lastConnWhy = card.dataset.why || '';
      const nextTownId = card.dataset.tid || story.towns[0];
      if (!route.includes(nextTownId)) route.push(nextTownId);
      curTown = nextTownId;
      curStory = story;
      passedThrough.push(story);
      closeChangeTrain();
      renderAll();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };
  });

  inner.querySelectorAll('.ow-card').forEach(card => {
    card.onclick = () => {
      const sid = card.dataset.sid, tid = card.dataset.tid;
      const story = stories.find(x => x.id === sid);
      if (!story || !tid) return;
      if (!route.includes(tid)) route.push(tid);
      curTown = tid;
      curStory = story;
      passedThrough.push(story);
      closeChangeTrain();
      renderAll();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };
  });
}

// ── carriage sheet (bottom on phone, right panel on desktop) ──
function openCarriageSheet() {
  const overlay = $('cp-overlay'); if (!overlay) return;
  const sheet   = $('cp-sheet');   if (!sheet)   return;

  const itemsHtml = carriage.map(s => {
    const town = townById(s.towns[0]);
    return `<div class="cp-item">
      <div class="cp-info">
        <span class="cp-town">${esc(town?.name || s.towns[0])} · ${esc(s.f || '')}</span>
        <span class="cp-item-title">${esc(s.t)}</span>
      </div>
      <button class="cp-rm" data-id="${esc(s.id)}" aria-label="Remove ${esc(s.t)}">×</button>
    </div>`;
  }).join('');

  const sheetDiscPieces = carriage.filter(s => s.discovery);
  const sheetDiscHtml = sheetDiscPieces.length
    ? `<div class="cp-discoveries">${sheetDiscPieces.map(s => `<div class="cp-discovery" style="--disc-spine:${spineColor(s.f)}">
        <div class="cp-disc-rule" aria-hidden="true"></div>
        <p class="cp-disc-text">${esc(s.discovery)}</p>
      </div>`).join('')}</div>`
    : '';

  const count = carriage.length;
  sheet.innerHTML = `
    <div class="cp-hd">
      <span class="cp-title">Your carriage</span>
      <span class="cp-seats">${count} of 3 seats</span>
      <button class="cp-sheet-close" id="cp-sheet-close" aria-label="Close carriage">✕</button>
    </div>
    ${count === 0 ? '<p class="cp-empty">Pick up stories as you go. Up to 3 pieces travel with you.</p>' : ''}
    ${count > 0 ? `<div class="cp-items">${itemsHtml}</div>` : ''}
    ${sheetDiscHtml}
    <button class="btn-copy-ride" id="copy-ride">Copy link to this ride</button>`;

  sheet.querySelectorAll('.cp-rm').forEach(btn => {
    btn.onclick = () => {
      const s = carriage.find(c => c.id === btn.dataset.id);
      if (s) { toggleCarriage(s); openCarriageSheet(); }
    };
  });
  sheet.querySelector('#cp-sheet-close').onclick = closeCarriageSheet;

  overlay.hidden = false;
  overlay.onclick = e => { if (e.target === overlay) closeCarriageSheet(); };
  requestAnimationFrame(() => { sheet.querySelector('#cp-sheet-close')?.focus(); });
}

function closeCarriageSheet() {
  const overlay = $('cp-overlay'); if (!overlay) return;
  overlay.hidden = true;
  $('carriage-open')?.focus();
}

// ── opening question — handled inline inside renderStop / renderJourneyStop ──
function renderOpening() {
  const el = $('ride-opening');
  if (el) el.hidden = true;
}

// ── ride choices (curated next-stop options) ──
function renderRideChoices() {
  const el = $('ride-choices');
  if (!el || mode === 'journey') {
    if (el) el.hidden = true;
    if (mode === 'journey') renderJourneyNextDep();
    return;
  }
  // Story mode: stop-footer handles navigation; hide ride choices and clear out-window
  el.hidden = true;
  const owEl = $('out-window');
  const ndWrap = $('next-dep-wrap');
  if (owEl) owEl.innerHTML = '';
  if (ndWrap) ndWrap.hidden = true;
}

// ── story ride choices (called from renderChangeTrain) ──
function _buildRideChoices() {
  const nid = curStory?.nid;
  const isSecondStop = route.length === 1;
  const curatedStops = nid ? getCuratedNextStops(nid, isSecondStop) : [];
  const autoStops = [];
  if (curatedStops.length < 3) {
    const autoNext = getAutoNextTown();
    const changelines = getChangeLineOptions(2);
    const opts = [autoNext, ...changelines.map(t => t.id)];
    for (const tid of opts) {
      if (curatedStops.length + autoStops.length >= 3) break;
      const pool = (storiesInBothTowns(curTown, tid).length
        ? storiesInBothTowns(curTown, tid)
        : storiesInTown(tid))
        .filter(s => !curatedStops.some(c => c.story.id === s.id));
      if (!pool.length) continue;
      autoStops.push({ story: pickRandom(pool), why: '', kind: 'auto', townId: tid });
    }
  }
  return [...curatedStops, ...autoStops].slice(0, 3);
}

// ── final question for the ending (shared by renderCombineSection + renderEnding) ──
function _endingQuestion() {
  if (mode === 'journey') {
    return curJourney?.questionForYou || curJourney?.question
        || pickRandom(Object.values(threadQuestions).filter(Boolean)) || '';
  }
  const pcs  = carriage.length >= 2 ? carriage : passedThrough.slice(-2);
  const last = pcs[pcs.length - 1];
  let q = (last?.nextQuestion) || '';
  if (!q && last) for (const t of (last.thread || [])) { if (threadQuestions[t]) { q = threadQuestions[t]; break; } }
  if (!q) for (const p of passedThrough) { for (const t of (p.thread || [])) { if (threadQuestions[t]) { q = threadQuestions[t]; break; } } if (q) break; }
  if (!q) { const allT = Object.values(threadQuestions).filter(Boolean); if (allT.length) q = pickRandom(allT); }
  return q;
}

// ── inline combine section — merge SVG visual divider only ──
function renderCombineSection() {
  const el = $('ride-combine-section');
  if (!el) return;

  const show = mode === 'journey'
    ? jStep === 3
    : (carriage.length >= 2 || passedThrough.length >= 4);
  if (!show) { el.hidden = true; return; }

  el.innerHTML = `<div class="ride-combine-inner">
    <div class="merge-point"><svg class="merge-svg" width="40" height="52" viewBox="0 0 40 52" fill="none" aria-hidden="true">
      <line x1="10" y1="0" x2="20" y2="47" class="merge-track-line" stroke-dasharray="4 6"/>
      <line x1="30" y1="0" x2="20" y2="47" class="merge-track-line" stroke-dasharray="4 6"/>
      <circle cx="20" cy="50" r="2.5" class="merge-track-dot"/>
    </svg></div>
  </div>`;
  el.hidden = false;
}

// ── ending section ──
function renderEnding() {
  const el = $('ride-ending');
  if (!el) return;
  if (mode === 'journey' ? jStep !== 3 : (carriage.length < 2 && passedThrough.length < 4)) { el.hidden = true; return; }

  const q = _endingQuestion();
  const qHtml = q
    ? `<p class="ending-q">${esc(q).replace(/\?$/, '<span class="q-signal">?</span>')}</p>`
    : '';

  const talkHref  = '/work';
  const talkLabel = esc(trainCopy.startConversation || 'Start a conversation');

  const iframeHtml = `<div class="ride-embed-wrap"><iframe src="https://think-better-nine.vercel.app/embed" class="ride-embed-frame" title="The Reasoning Machine" loading="lazy" sandbox="allow-scripts allow-same-origin allow-forms"></iframe></div>`;
  const tryItHtml  = `<p class="ride-ending-line">Heard someone sound very sure this week? Paste what they said. See if it holds up.</p>`;
  const afterHtml  = (mode === 'journey' && curJourney?.after)
    ? `<p class="ride-ending-line">${esc(curJourney.after)}</p>`
    : '';
  const firstScreenContent = mode === 'journey'
    ? `${afterHtml}${qHtml}${tryItHtml}${iframeHtml}`
    : `${qHtml}${tryItHtml}${iframeHtml}`;

  el.innerHTML = `<div class="ride-ending-inner">
    <div class="ending-first-screen">
      ${firstScreenContent}
    </div>
    <div class="ride-ending-actions">
      <button class="btn-ride-action" id="copy-ride-end">Copy link to ride</button>
      <button class="btn-ride-action" id="another-q-btn">Ride another line</button>
      <button class="btn-ride-action" id="share-ride">Share ride</button>
    </div>
    <a href="${talkHref}" class="ride-conv-link">${talkLabel}</a>
  </div>`;
  el.hidden = false;

  window.addEventListener('message', function onRmHeight(e) {
    if (!e.data || e.data.type !== 'rm-embed-height') return;
    if (e.origin !== 'https://think-better-nine.vercel.app') return;
    const frame = el.querySelector('.ride-embed-frame');
    if (frame) frame.style.height = Math.max(200, e.data.height) + 'px';
  }, { once: false });

  const copyBtn = $('copy-ride-end');
  if (copyBtn) copyBtn.onclick = async () => doCopy(location.origin + encodeState(), copyBtn);

  const anotherBtn = $('another-q-btn');
  if (anotherBtn) {
    if (mode === 'journey') {
      anotherBtn.onclick = () => {
        const others = journeys.filter(jj => jj.slug !== curJourney?.slug);
        if (others.length) boardJourney(pickRandom(others));
      };
    } else {
      anotherBtn.onclick = () => {
        const pool = storiesInTown(curTown).filter(s => s.id !== curStory?.id);
        board_(pickRandom(pool.length ? pool : storiesInTown(curTown)));
      };
    }
  }
}

// ── out the window — stories in adjacent towns ──
function renderOutWindow() {
  const el = $('out-window'); if (!el) return;
  const adj = getAdjacentTowns();
  if (!adj.length) { el.innerHTML = ''; return; }

  const autoNext = getAutoNextTown();
  const nextTown = townById(autoNext);
  const curTownName = esc(townById(curTown)?.name || curTown);

  const cards = [];
  const usedTowns = new Set();
  for (const tid of adj) {
    if (cards.length >= 4) break;
    if (usedTowns.has(tid)) continue;
    const bridges = storiesInBothTowns(curTown, tid);
    if (!bridges.length) continue;
    const s = pickRandom(bridges);
    cards.push({ s, town: townById(tid) });
    usedTowns.add(tid);
  }
  if (!cards.length) { el.innerHTML = ''; return; }

  // OFF THE LINE: curated connection from a carriage piece to a non-story item
  const offLine = carriage.length ? _pickOffLine() : null;
  if (offLine) shownOffLine.add(offLine.item.nid);
  const offLineHtml = offLine ? (() => {
    const { item, why } = offLine;
    const inner = `<span class="otl-title">${esc(item.t)}</span><span class="otl-why">${esc(why)}</span>`;
    return item.url
      ? `<div class="otl-wrap"><a class="otl-card" href="${esc(item.url)}" target="_blank" rel="noopener noreferrer">${inner}<span class="sr-only"> (opens in a new tab)</span></a></div>`
      : `<div class="otl-wrap"><div class="otl-card">${inner}</div></div>`;
  })() : '';

  el.innerHTML = `
    <p class="ow-label">Out the window · between ${curTownName} and ${esc(nextTown?.name || autoNext)}</p>
    <div class="ow-cards">
      ${cards.map(({ s, town }) => {
        const col = townColor(town?.id || s.towns[0]);
        const weekStr = s.w ? `Week ${String(s.w).padStart(3, '0')} · ` : '';
        return `<button class="ow-card" data-sid="${esc(s.id)}" data-tid="${esc(town?.id || s.towns[0])}">
          <div class="ow-town-bar" style="background:${col}"></div>
          <span class="ow-meta">${weekStr}${esc(s.f || '')}</span>
          <span class="ow-title">${esc(s.t)}</span>
          <span class="ow-hop">Hop off here →</span>
        </button>`;
      }).join('')}
    </div>
    ${offLineHtml}`;

  el.querySelectorAll('.ow-card').forEach(card => {
    card.onclick = () => {
      const sid = card.dataset.sid, tid = card.dataset.tid;
      const story = stories.find(x => x.id === sid);
      if (!story || !tid) return;
      if (!route.includes(tid)) route.push(tid);
      curTown = tid;
      curStory = story;
      passedThrough.push(story);
      renderAll();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };
  });
}

// ── next departures — 4 clickable stop options ──
function renderNextDepartures() {
  const el = $('next-departures'); if (!el) return;
  const autoNext = getAutoNextTown();
  const changelines = getChangeLineOptions(3);

  const opts = [];
  const addOpt = (tid) => {
    if (opts.length >= 4) return;
    const town = townById(tid); if (!town) return;
    const pool = storiesInBothTowns(curTown, tid).length
      ? storiesInBothTowns(curTown, tid) : storiesInTown(tid);
    const s = pickRandom(pool); if (!s) return;
    opts.push({ s, town });
  };
  addOpt(autoNext);
  changelines.forEach(t => addOpt(t.id));

  el.innerHTML = opts.map(({ s, town }) => {
    return `<button class="nd-card" data-town="${esc(town.id)}">
      <span class="nd-title">${esc(s.t)}</span>
      <span class="nd-town">${esc(town.name)}</span>
    </button>`;
  }).join('');

  el.querySelectorAll('.nd-card').forEach(card => {
    card.onclick = () => moveToTown(card.dataset.town);
  });
}

// ── carriage panel (desktop sidebar) ──
function updateCarriagePanel() {
  if (mode === 'journey') { updateJourneyCarriagePanel(); return; }
  const panel = $('carriage-panel'); if (!panel) return;
  const count = carriage.length;

  const itemsHtml = carriage.map(s => {
    const town = townById(s.towns[0]);
    return `<div class="cp-item">
      <div class="cp-info">
        <span class="cp-town">${esc(town?.name || s.towns[0])} · ${esc(s.f || '')}</span>
        <span class="cp-item-title">${esc(s.t)}</span>
      </div>
      <button class="cp-rm" data-id="${esc(s.id)}" aria-label="Remove ${esc(s.t)}">×</button>
    </div>`;
  }).join('');

  let bridgeHtml = '';
  if (count >= 2) {
    const a = carriage[0], b = carriage[1];
    const ta = a.towns[0], tb = b.towns[0];
    let cpQ = '';
    for (const piece of [a, b]) {
      for (const t of (piece.thread || [])) { if (threadQuestions[t]) { cpQ = threadQuestions[t]; break; } }
      if (cpQ) break;
    }
    if (!cpQ) {
      const allT = Object.values(threadQuestions).filter(Boolean);
      if (allT.length) cpQ = pickRandom(allT);
    }
    const q = (cpQ || 'What connects these two pieces?').replace(/\?$/, '<span class="q-signal">?</span>');
    const bridge = storiesInBothTowns(ta, tb).find(s => s.id !== a.id && s.id !== b.id);
    bridgeHtml = `<div class="cp-bridge">
      <p class="cp-where">Where they meet</p>
      <p class="cp-q">${q}</p>
      ${bridge ? `<p class="cp-src">Bridges: ${bridge.w ? 'Week ' + bridge.w + ' · ' : ''}<a href="${esc(bridge.url || '#')}" target="_blank" rel="noopener noreferrer">${esc(bridge.t)}<span class="sr-only"> (opens in a new tab)</span></a></p>` : ''}
    </div>`;
  }

  // Discovery lines from picked-up pieces
  const discPieces = carriage.filter(s => s.discovery);
  const discHtml = discPieces.length
    ? `<div class="cp-discoveries">${discPieces.map(s => `<div class="cp-discovery" style="--disc-spine:${spineColor(s.f)}">
        <div class="cp-disc-rule" aria-hidden="true"></div>
        <p class="cp-disc-text">${esc(s.discovery)}</p>
      </div>`).join('')}</div>`
    : '';

  panel.innerHTML = `
    <div class="cp-hd">
      <span class="cp-title">Your carriage</span>
      <span class="cp-seats">${count} of 3 seats</span>
    </div>
    ${count === 0 ? '<p class="cp-empty">Pick up stories as you go. Up to 3 pieces travel with you.</p>' : ''}
    ${count > 0 ? `<div class="cp-items">${itemsHtml}</div>` : ''}
    ${discHtml}
    ${count >= 2 ? `<button class="btn-combine" id="panel-combine">Combine these two</button>` : ''}
    ${bridgeHtml}
    <button class="btn-copy-ride" id="copy-ride">Copy link to this ride</button>`;

  panel.querySelectorAll('.cp-rm').forEach(btn => {
    btn.onclick = () => {
      const s = carriage.find(c => c.id === btn.dataset.id);
      if (s) toggleCarriage(s);
    };
  });
  const combineBtn = $('panel-combine');
  if (combineBtn) combineBtn.onclick = () => {
    const sec = $('ride-combine-section');
    if (sec && !sec.hidden) sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
    else renderCombineSheet(0);
  };
}

// ── render all ride components ──
function renderAll() {
  if (mode === 'journey') renderJourneyRoute(); else renderRoute();
  renderOpening();
  renderStop();
  if (mode === 'journey') renderJourneyQuestionCard();
  else { const jqEl = $('journey-q-card'); if (jqEl) jqEl.innerHTML = ''; }
  renderRideChoices();
  renderCombineSection();
  renderEnding();
  updateCarriagePanel();
  updateCarriageBar();
}

function moveToTown(tid) {
  const pool = storiesInBothTowns(curTown, tid).length
    ? storiesInBothTowns(curTown, tid)
    : storiesInTown(tid);
  if (!pool.length) return;
  if (!route.includes(tid)) route.push(tid);
  curTown = tid;
  curStory = pickRandom(pool);
  passedThrough.push(curStory);
  renderAll();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// ── carriage (fixed bottom bar) ──
function toggleCarriage(s) {
  const idx = carriage.findIndex(c => c.id === s.id);
  if (idx >= 0) {
    carriage.splice(idx, 1);
  } else {
    if (carriage.length >= 3) return;
    carriage.push(s);
  }
  try { sessionStorage.setItem('nook-carriage', JSON.stringify(carriage.map(c => ({id: c.id, t: c.t, url: c.url})))); } catch(e) {}
  updateCarriagePanel();
  updateCarriageBar();
  renderStop();
  if (mode !== 'journey') {
    renderCombineSection();
    renderEnding();
  }
}

function updateCarriageBar() {
  if (mode === 'journey') { updateJourneyCarriageBar(); return; }
  const bar = $('carriage-bar');
  const chips = $('cb-chips');
  const combineBtn = $('cb-combine');
  if (!bar || !chips || !combineBtn) return;

  bar.hidden = carriage.length === 0;

  chips.innerHTML = carriage.map(s => {
    return `<button class="cb-chip" data-id="${esc(s.id)}" aria-label="Remove ${esc(s.t)} from carriage">${esc(s.t)}<span class="chip-x">×</span></button>`;
  }).join('');

  chips.querySelectorAll('.cb-chip').forEach(chip => {
    chip.onclick = () => {
      const s = carriage.find(c => c.id === chip.dataset.id);
      if (s) { toggleCarriage(s); }
    };
  });

  combineBtn.hidden = carriage.length < 2;
  if (carriage.length >= 2) {
    combineBtn.onclick = () => {
      const sec = $('ride-combine-section');
      if (sec && !sec.hidden) sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
      else renderCombineSheet(0);
    };
  }

  const openBtn = $('carriage-open');
  if (openBtn) {
    openBtn.textContent = `Your carriage · ${carriage.length} of 3`;
    openBtn.hidden = false;
    openBtn.onclick = openCarriageSheet;
  }
}

// ── combine sheet ──
function renderCombineSheet(pairIdx) {
  const sheet = $('combine-sheet'), inner = $('combine-inner');
  if (!sheet || !inner) return;
  const a = carriage[pairIdx], b = carriage[pairIdx + 1];
  if (!a || !b) return;
  const ta = a.towns[0], tb = b.towns[0];
  const lastPiece = carriage[carriage.length - 1];
  let q = (lastPiece && lastPiece.nextQuestion) || '';
  if (!q) {
    const thread = lastPiece?.thread || [];
    for (const t of thread) { if (threadQuestions[t]) { q = threadQuestions[t]; break; } }
  }
  if (!q) {
    for (const piece of carriage) {
      for (const t of (piece.thread || [])) { if (threadQuestions[t]) { q = threadQuestions[t]; break; } }
      if (q) break;
    }
  }
  if (!q) {
    const allT = Object.values(threadQuestions).filter(Boolean);
    if (allT.length) q = pickRandom(allT);
  }
  if (!q) q = 'What connects these two pieces?';
  const bridges = storiesInBothTowns(ta, tb).filter(s => s.id !== a.id && s.id !== b.id).slice(0, 3);
  const qHtml = q.replace(/\?$/, '<span class="q-signal">?</span>');

  inner.innerHTML = `
    <div class="combine-hd">
      <span>Combine</span>
      <button class="btn-ghost" id="close-combine" style="padding:4px 10px;min-height:0">Done</button>
    </div>
    <div class="combine-pair">
      <div class="combine-piece"><span class="cp-town">${esc(townById(ta)?.name || ta)}</span><strong>${esc(a.t)}</strong></div>
      <span class="combine-amp">+</span>
      <div class="combine-piece"><span class="cp-town">${esc(townById(tb)?.name || tb)}</span><strong>${esc(b.t)}</strong></div>
    </div>
    <p class="combine-q">${qHtml}</p>
    ${bridges.length ? `<div class="bridge-label">Bridge pieces</div><div class="bridge-row">${bridges.map(s=>`<div class="bridge-card"><span class="bc-town">${esc(s.towns.map(t=>townById(t)?.name).join(', '))}</span><strong>${esc(s.t)}</strong>${s.url?(s.readOnSite&&s.nid?`<button class="bc-link read-inline" data-nid="${esc(s.nid)}" data-type="story" data-t="${esc(s.t)}" data-meta="${esc(s.f||'')}" data-url="${esc(s.url)}">Read</button>`:`<a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer" class="bc-link">Read<span class="sr-only"> (opens in a new tab)</span></a>`):''}</div>`).join('')}</div>` : ''}
    ${carriage.length > 2 ? `<button class="btn-ghost" id="next-combine" style="margin-top:16px">Next pair →</button>` : ''}
  `;
  sheet.hidden = false;
  $('close-combine').onclick = () => { sheet.hidden = true; };
  const nextBtn = $('next-combine');
  if (nextBtn) nextBtn.onclick = () => renderCombineSheet((pairIdx + 1) % (carriage.length - 1));
  sheet.onclick = e => { if (e.target === sheet) sheet.hidden = true; };
}

// ── URL sharing ──
function encodeState() {
  if (mode === 'journey' && curJourney) {
    return location.pathname + '?j=' + curJourney.slug;
  }
  const r = route.join(',');
  const c = carriage.map(s => s.id).join(',');
  const params = new URLSearchParams({ r, s: curStory?.id || '', ...(c ? { c } : {}) });
  return location.pathname + '?' + params.toString();
}

function restoreFromURL() {
  const p = new URLSearchParams(location.search);

  // Journey link: ?j=<slug>
  const jSlug = p.get('j');
  if (jSlug && journeys.length >= 3) {
    const ji = journeys.findIndex(j => j.slug === jSlug);
    if (ji >= 0) { boardJourney(journeys[ji]); return true; }
  }

  // Shareable departure link: ?d=YYYY-MM-DD&t=HH:MM
  const d = p.get('d'), t = p.get('t');
  if (d && t) {
    const tt = buildTimetable(d);
    const entry = tt.find(e => e.time === t);
    if (entry) { board_(entry.story); return true; }
  }

  const r = p.get('r'), sid = p.get('s') || p.get('board'), c = p.get('c');
  if (sid) {
    const s = stories.find(x => x.id === sid);
    if (s) {
      route = r ? r.split(',') : [s.towns[0]];
      curTown = route[route.length - 1];
      curStory = s;
      carriage = c ? c.split(',').map(id => stories.find(x => x.id === id)).filter(Boolean) : [];
      updateCarriageBar();
      showRide();
      renderAll();
      return true;
    }
  }
  if (r) {
    const tids = r.split(',');
    const tid = tids[tids.length - 1];
    if (townById(tid)) { boardTown(tid); return true; }
  }
  return false;
}

function shareTitle() {
  const first = townById(route[0])?.name || '';
  const last  = townById(route[route.length - 1])?.name || '';
  return first ? `A ride from ${first} to ${last || first}` : "A ride through Mohammad Khan’s Library";
}

function shareText() {
  if (carriage.length >= 2) {
    for (const piece of carriage) {
      for (const t of (piece.thread || [])) { if (threadQuestions[t]) return threadQuestions[t]; }
    }
    const allT = Object.values(threadQuestions).filter(Boolean);
    if (allT.length) return pickRandom(allT);
  }
  return "A ride through Mohammad Khan’s Library";
}

function feedbackBtn(btn, label) {
  if (!btn) return;
  const target = btn.querySelector('.btn-label') || btn;
  const orig = target.dataset.origLabel || target.textContent.trim();
  target.dataset.origLabel = orig;
  target.textContent = label;
  btn.disabled = true;
  setTimeout(() => { target.textContent = orig; btn.disabled = false; delete target.dataset.origLabel; }, 2000);
}

function ariaAnnounce(msg) {
  const el = $('share-announce'); if (!el) return;
  el.textContent = '';
  requestAnimationFrame(() => { el.textContent = msg; });
}

async function doCopy(url, btn) {
  try {
    await navigator.clipboard.writeText(url);
    feedbackBtn(btn, '✓ Link copied');
    ariaAnnounce('Link copied to clipboard');
  } catch(err) {
    const inp = Object.assign(document.createElement('input'), { type: 'text', value: url, readOnly: true });
    Object.assign(inp.style, { position: 'fixed', top: '-200px', left: '0', opacity: '0' });
    document.body.appendChild(inp);
    inp.select();
    try { document.execCommand('copy'); feedbackBtn(btn, '✓ Link copied'); ariaAnnounce('Link copied to clipboard'); } catch(e) {}
    setTimeout(() => inp.remove(), 2000);
  }
}

function openShareSheet(callerBtn) {
  const sheet = $('share-sheet'); if (!sheet) return;
  const url   = location.origin + encodeState();
  const stateQs = encodeState().split('?')[1] || '';
  const img = $('share-ticket');
  if (img) img.src = '/og/ride?' + stateQs;

  const shareBtn = $('sheet-share');
  const copyBtn  = $('sheet-copy');
  if (shareBtn) shareBtn.hidden = typeof navigator.share !== 'function';

  if (shareBtn) shareBtn.onclick = async () => {
    try {
      await navigator.share({ title: shareTitle(), text: shareText(), url });
      feedbackBtn(callerBtn, '✓ Shared');
      ariaAnnounce('Ride shared');
      sheet.hidden = true;
    } catch(e) {}
  };

  if (copyBtn) copyBtn.onclick = async () => {
    await doCopy(url, copyBtn);
    if (callerBtn) feedbackBtn(callerBtn, '✓ Link copied');
    setTimeout(() => { sheet.hidden = true; }, 900);
  };

  const closeBtn = $('close-share');
  if (closeBtn) closeBtn.onclick = () => { sheet.hidden = true; };
  sheet.onclick = e => { if (e.target === sheet) sheet.hidden = true; };
  sheet.hidden = false;
}

document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  const ss = $('share-sheet');  if (ss  && !ss.hidden)  { ss.hidden = true; return; }
  const ct = $('ct-panel');     if (ct  && !ct.hidden)  { closeChangeTrain(); return; }
  const cp = $('cp-overlay');   if (cp  && !cp.hidden)  { closeCarriageSheet(); return; }
});

document.addEventListener('click', e => {
  if (e.target.closest('#share-ride') || e.target.closest('#copy-ride')) {
    openShareSheet(e.target.closest('#share-ride') || e.target.closest('#copy-ride'));
  }
});

// ── Journey mode ─────────────────────────────────────────────

const JCHIP = { story: '#064f6e', post: '#d8a37b', book: '#71502f' };

let jBoardRows    = [];
let jDepartActive = false;
let jDepartTimer  = null;

function stopJourneyDepartureLoop() {
  jDepartActive = false;
  if (jDepartTimer) { clearTimeout(jDepartTimer); jDepartTimer = null; }
}

function boardJourney(j, keepCarriage) {
  if (!j) return;
  mode = 'journey';
  curJourney = j;
  jStep = 0;
  if (!keepCarriage) jCarriage = [];
  const rideEl = $('train-ride');
  if (rideEl) rideEl.classList.add('journey-mode');
  showRide();
  stopDepartureLoop();
  stopJourneyDepartureLoop();
  history.replaceState({}, '', '/train?j=' + j.slug);
  renderJourneyAll();
}

function renderJourneyAll() {
  renderAll();
}

// ── Journey route strip ──

function renderJourneyRoute() {
  const bar = $('route-bar');
  if (!bar || !curJourney) return;
  const j = curJourney;
  const steps = [
    { full: j.question },
    { full: j.trapName },
    { full: j.keyName  },
    { full: 'End of the line' },
  ];

  const parts = [];
  steps.forEach((step, i) => {
    if (i > 0) parts.push('<span class="rd-track' + (i > jStep ? ' rd-future' : '') + '" aria-hidden="true"></span>');
    const isCur    = i === jStep;
    const isPast   = i < jStep;
    const isFuture = i > jStep;
    const cls = isCur ? 'rd-seg rd-cur' : isPast ? 'rd-seg rd-past' : 'rd-seg rd-future';
    parts.push(
      '<div class="' + cls + '">'
      + '<button class="rd-dot" aria-label="' + esc(isCur ? 'Current: ' + step.full : isPast ? 'Back to: ' + step.full : step.full) + '"'
      + (isCur || isFuture ? ' disabled' : '') + '></button>'
      + '</div>'
    );
  });
  bar.innerHTML = parts.join('');

  bar.querySelectorAll('.rd-past button').forEach(btn => {
    btn.onclick = () => {
      const segs = [...bar.querySelectorAll('.rd-seg')];
      const idx  = segs.indexOf(btn.closest('.rd-seg'));
      if (idx < 0) return;
      jStep = idx;
      renderJourneyAll();
    };
  });
}

// ── Journey question card — now inline inside renderJourneyStop footer ──

function renderJourneyQuestionCard() {
  const el = $('journey-q-card');
  if (el) el.innerHTML = '';
}

// ── Story question card (between stop card and out the window) ──

function renderQuestionCard() {
  const el = $('journey-q-card'); if (!el) return;
  let q = '';
  // Priority 1: last carriage piece's nextQuestion
  const lastPiece = carriage[carriage.length - 1];
  if (lastPiece && lastPiece.nextQuestion) q = lastPiece.nextQuestion;
  // Priority 2: Thread question from curStory
  if (!q && curStory && curStory.thread && curStory.thread.length) {
    for (const t of curStory.thread) {
      if (threadQuestions[t]) { q = threadQuestions[t]; break; }
    }
  }
  // Priority 3: any thread question
  if (!q) {
    const allT = Object.values(threadQuestions).filter(Boolean);
    if (allT.length) q = pickRandom(allT);
  }
  if (!q) { el.innerHTML = ''; return; }
  el.innerHTML = '<div class="jq-card">'
    + '<p class="jq-card-q">' + esc(q) + '</p>'
    + '</div>';
}

// ── Journey stop card ──

function jPieceRowHtml(p) {
  const spine  = JCHIP[p.type] || '#888';
  const picked = jCarriage.some(c => c.url === p.url);
  const titleEl = p.readOnSite && p.nid
    ? '<button class="piece-title read-inline" data-nid="' + esc(p.nid) + '" data-type="' + esc(p.type) + '" data-t="' + esc(p.title) + '" data-meta="" data-url="' + esc(p.url || '') + '">' + esc(p.title) + '</button>'
    : '<a href="' + esc(p.url) + '" class="piece-title" target="_blank" rel="noopener noreferrer">' + esc(p.title) + '<span class="sr-only"> (opens in a new tab)</span></a>';
  const metaStr = [p.f || p.type, p.w ? 'week ' + String(p.w).padStart(3,'0') : ''].filter(Boolean).join(', ');
  return '<div class="piece-row">'
    + '<div class="piece-spine" style="background:' + spine + '" aria-hidden="true"></div>'
    + '<div class="piece-info">'
    + titleEl
    + '<span class="piece-meta">' + esc(metaStr) + '</span>'
    + '</div>'
    + '<button class="piece-pickup j-pickup' + (picked ? ' picked' : '') + '" data-url="' + esc(p.url) + '" data-title="' + esc(p.title) + '" data-type="' + esc(p.type) + '">'
    + (picked ? '✓ In carriage' : 'Pick up')
    + '</button></div>';
}

function _journeyFooterHtml() {
  const stepQ = jStep === 1 ? (curJourney.problemQuestion || '')
              : jStep === 2 ? (curJourney.fixQuestion    || '')
              : '';
  let btnInner;
  if (stepQ) {
    btnInner = '<span class="qr-question">' + esc(stepQ).replace(/\?$/, '<span class="qr-signal">?</span>') + '</span>'
      + '<span class="qr-rideon">Ride on →</span>';
  } else {
    btnInner = '<span class="qr-rideon">Ride on →</span>';
  }
  return '<div class="stop-footer-inner">'
    + '<button class="btn-ride-q" id="btn-ride-q">' + btnInner + '</button>'
    + '<button class="btn-change-trains" id="btn-change-trains">Change trains</button>'
    + '</div>';
}

function _journeyWireFooter(container) {
  const rideBtn = container.querySelector('#btn-ride-q');
  if (rideBtn) rideBtn.onclick = () => {
    jStep++;
    renderJourneyAll();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const ctBtn = container.querySelector('#btn-change-trains');
  if (ctBtn) ctBtn.onclick = openChangeTrain;
}

function renderJourneyStop() {
  const el = $('current-stop'); if (!el || !curJourney) return;
  const j  = curJourney;

  if (jStep === 3) { el.innerHTML = ''; return; }

  let html = '';

  if (jStep === 0) {
    const qHtml = esc(j.question).replace(/\?$/, '<span class="ride-q-signal">?</span>');
    html = '<div class="stop-screen-first">'
      + '<p class="ride-q-text">' + qHtml + '</p>'
      + '<p class="stop-first-sent">' + esc(j.before) + '</p>'
      + _journeyFooterHtml()
      + '</div>';
  } else {
    const isKey     = jStep === 2;
    const title     = isKey ? j.keyName  : j.trapName;
    const mainText  = isKey ? (j.fixText  || j.key)  : (j.problemText || j.trap);
    const whereText = isKey ? (j.fixText  ? j.key  : '') : (j.problemText ? j.trap : '');
    const pieces    = isKey ? (j.keyPieces  || []) : (j.trapPieces || []);

    const piecesBlock = pieces.length
      ? '<hr class="stop-rule" aria-hidden="true">'
        + '<div class="stop-piece-rows">' + pieces.map(jPieceRowHtml).join('') + '</div>'
      : '';

    const whereBlock = whereText
      ? '<details class="stop-where"><summary class="stop-where-sum">Where I saw this</summary>'
        + '<p class="stop-where-text">' + esc(whereText) + '</p></details>'
      : '';

    html = '<div class="stop-screen-mid">'
      + '<h2 class="stop-heading" id="stop-title" tabindex="-1">' + esc(title) + '</h2>'
      + '<p class="stop-sentence">' + esc(mainText) + '</p>'
      + piecesBlock
      + whereBlock
      + _journeyFooterHtml()
      + '</div>';
  }

  el.innerHTML = html;
  _journeyWireFooter(el);
  el.querySelectorAll('.j-pickup').forEach(btn => {
    btn.onclick = () => toggleJCarriage({ title: btn.dataset.title, url: btn.dataset.url, type: btn.dataset.type });
  });
  requestAnimationFrame(() => {
    if (jStep > 0) {
      const h = el.querySelector('#stop-title');
      if (h) h.focus({ preventScroll: true });
    }
    ariaAnnounce('Stop: ' + (jStep === 0 ? j.name : jStep === 1 ? j.trapName : j.keyName));
  });
}

// ── Journey next departures ──

function getChangeTrainJourneys(n) {
  const curPieces = jStep === 1 ? (curJourney.trapPieces || [])
                  : jStep === 2 ? (curJourney.keyPieces  || [])
                  : [];
  const curUrls = new Set(curPieces.map(p => p.url).filter(Boolean));
  const others  = journeys.filter(j => j.slug !== curJourney.slug);
  const scored  = others.map(j => {
    const jAll   = [...(j.trapPieces || []), ...(j.keyPieces || [])];
    const shared = curUrls.size > 0 ? jAll.filter(p => p.url && curUrls.has(p.url)).length : 0;
    return { j, shared };
  });
  scored.sort((a, b) => b.shared - a.shared);
  const picked = [];
  for (const { j } of scored) {
    if (picked.length >= n) break;
    picked.push(j);
  }
  return picked;
}

function renderJourneyNextDep() {
  const ow   = $('out-window');
  const el   = $('next-departures');
  const wrap = $('next-dep-wrap');
  if (ow)   ow.innerHTML   = '';
  if (el)   el.innerHTML   = '';
  if (wrap) wrap.hidden    = true;
}

// ── Journey carriage ──

function toggleJCarriage(piece) {
  const idx = jCarriage.findIndex(c => c.url === piece.url);
  if (idx >= 0) {
    jCarriage.splice(idx, 1);
  } else {
    if (jCarriage.length >= 3) return;
    jCarriage.push(piece);
  }
  try { sessionStorage.setItem('nook-carriage', JSON.stringify(jCarriage.map(p => ({id: p.url, t: p.title, url: p.url})))); } catch(e) {}
  renderJourneyStop();
  renderCombineSection();
  updateJourneyCarriagePanel();
  updateJourneyCarriageBar();
}

function updateJourneyCarriagePanel() {
  const panel = $('carriage-panel'); if (!panel) return;
  const count = jCarriage.length;
  const itemsHtml = jCarriage.map(p => {
    return '<div class="cp-item">'
      + '<div class="cp-info"><span class="cp-town">' + esc(p.type) + '</span>'
      + '<span class="cp-item-title">' + esc(p.title) + '</span></div>'
      + '<button class="cp-rm" data-url="' + esc(p.url) + '" aria-label="Remove ' + esc(p.title) + '">×</button>'
      + '</div>';
  }).join('');
  const combineSection = count >= 2
    ? '<button class="btn-combine" id="j-panel-combine">Combine</button>'
    : count === 1
    ? '<p class="cp-empty" style="margin-top:8px">Pick up one more piece to combine.</p>'
    : '';
  panel.innerHTML =
    '<div class="cp-hd"><span class="cp-title">Your carriage</span><span class="cp-seats">' + count + ' of 3 seats</span></div>'
    + (count === 0 ? '<p class="cp-empty">Pick up pieces as you read. Up to 3 travel with you.</p>' : '')
    + (count > 0 ? '<div class="cp-items">' + itemsHtml + '</div>' : '')
    + combineSection
    + '<button class="btn-copy-ride" id="copy-ride">Copy link to this journey</button>';
  panel.querySelectorAll('.cp-rm').forEach(btn => {
    const p = jCarriage.find(c => c.url === btn.dataset.url);
    if (p) btn.onclick = () => toggleJCarriage(p);
  });
  const jCombineBtn = $('j-panel-combine');
  if (jCombineBtn) jCombineBtn.onclick = () => renderJourneyCombine();
}

function updateJourneyCarriageBar() {
  const bar = $('carriage-bar');
  if (bar) bar.hidden = true;

  const openBtn = $('carriage-open');
  if (openBtn) {
    openBtn.textContent = 'Your carriage · ' + jCarriage.length + ' of 3';
    openBtn.hidden = false;
    openBtn.onclick = openJourneyCarriageSheet;
  }
}

function openJourneyCarriageSheet() {
  const overlay = $('cp-overlay'); if (!overlay) return;
  const sheet   = $('cp-sheet');   if (!sheet)   return;

  const count = jCarriage.length;
  const itemsHtml = count === 0
    ? '<p class="cp-empty">Pick up pieces as you read. Up to 3 travel with you.</p>'
    : jCarriage.map(p => {
        return '<div class="cp-item">'
          + '<div class="cp-info"><span class="cp-town">' + esc(p.type) + '</span>'
          + '<span class="cp-item-title">' + esc(p.title) + '</span></div>'
          + '<button class="cp-rm" data-url="' + esc(p.url) + '" aria-label="Remove ' + esc(p.title) + '">×</button>'
          + '</div>';
      }).join('');

  sheet.innerHTML =
    '<div class="cp-hd"><span class="cp-title">Your carriage</span><span class="cp-seats">' + count + ' of 3 seats</span>'
    + '<button class="cp-sheet-close" id="cp-sheet-close" aria-label="Close carriage">✕</button></div>'
    + '<div class="cp-items">' + itemsHtml + '</div>'
    + (count >= 2 ? '<button class="btn-combine" id="j-sheet-combine">Combine</button>' : '')
    + '<button class="btn-copy-ride" id="copy-ride">Copy link to this journey</button>';

  sheet.querySelectorAll('.cp-rm').forEach(btn => {
    const p = jCarriage.find(c => c.url === btn.dataset.url);
    if (p) btn.onclick = () => { toggleJCarriage(p); openJourneyCarriageSheet(); };
  });
  const closeBtn = sheet.querySelector('#cp-sheet-close');
  if (closeBtn) closeBtn.onclick = () => { overlay.hidden = true; $('carriage-open')?.focus(); };
  const combineBtn = sheet.querySelector('#j-sheet-combine');
  if (combineBtn) combineBtn.onclick = () => { overlay.hidden = true; renderJourneyCombine(); };

  overlay.hidden = false;
  overlay.onclick = e => { if (e.target === overlay) { overlay.hidden = true; $('carriage-open')?.focus(); } };
  requestAnimationFrame(() => closeBtn?.focus());
}

// ── Journey combine sheet ──

function renderJourneyCombine() {
  const sheet = $('combine-sheet'), inner = $('combine-inner');
  if (!sheet || !inner || jCarriage.length < 2) return;
  const q    = journeyQuestions.length ? pickRandom(journeyQuestions).text : 'What connects these two pieces?';
  const qHtml = q.replace(/\?$/, '<span class="q-signal">?</span>');
  inner.innerHTML =
    '<div class="combine-hd">'
    + '<span>Combine</span>'
    + '<button class="btn-ghost" id="close-combine" style="padding:4px 10px;min-height:0">Done</button>'
    + '</div>'
    + '<div class="combine-pair">'
    + '<div class="combine-piece"><span class="cp-town">' + esc(jCarriage[0].type) + '</span><strong>' + esc(jCarriage[0].title) + '</strong></div>'
    + '<span class="combine-amp">+</span>'
    + '<div class="combine-piece"><span class="cp-town">' + esc(jCarriage[1].type) + '</span><strong>' + esc(jCarriage[1].title) + '</strong></div>'
    + '</div>'
    + '<p class="combine-q">' + qHtml + '</p>'
    + '<div style="margin-top:16px">'
    + '<button class="btn-sec" id="j-share-combine">Share ride</button>'
    + '</div>';
  sheet.hidden = false;
  $('close-combine').onclick = () => { sheet.hidden = true; };
  $('j-share-combine').onclick = () => openShareSheet($('j-share-combine'));
  sheet.onclick = e => { if (e.target === sheet) sheet.hidden = true; };
}

// ── Journey departures board ──

function buildJourneyBoard() {
  const board = $('depart-rows'); if (!board) return;
  let mins = 6 * 60;
  jBoardRows = Array.from({ length: 6 }, (_, i) => {
    const h    = Math.floor(mins / 60) % 24;
    const m    = mins % 60;
    const time = String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
    mins += 90 + Math.floor(Math.random() * 30);
    return { j: journeys[i % journeys.length], time };
  });
  board.innerHTML = '';
  jBoardRows.forEach((row, i) => board.appendChild(buildJourneyRowEl(row, i, false)));
  startJourneyDepartureLoop();
}

function buildJourneyRowEl(row, rowIdx, blankContent) {
  const btn = document.createElement('button');
  btn.className = 'depart-row depart-row--journey';
  btn.setAttribute('aria-label', esc('Board: ' + row.j.question));
  const destText = blankContent ? '' : esc(row.j.name || row.j.question);
  const line = blankContent ? makeFlapChars('', LINE_LEN) : makeFlapChars('JOURNEY', LINE_LEN);
  const st   = rowIdx === 0 ? { cls: 'dr-status--boarding', text: 'BOARDING' } : { cls: '', text: 'ON TIME' };
  btn.innerHTML =
    '<span class="dr-time">' + esc(row.time) + '</span>'
    + '<span class="dr-dest dr-dest--journey">' + destText + '</span>'
    + '<span class="dr-line">' + line + '</span>'
    + '<span class="dr-status' + (st.cls ? ' ' + st.cls : '') + '">' + st.text + '</span>'
    + '<span class="dr-board">BOARD →</span>';
  btn.onclick = () => boardJourney(row.j);
  return btn;
}

function startJourneyDepartureLoop() {
  if (jDepartActive) return;
  jDepartActive = true;
  attachBoardPauseListeners();
  scheduleJDep();
  function scheduleJDep() {
    if (!jDepartActive) return;
    jDepartTimer = setTimeout(() => {
      if (!boardPaused && !document.hidden) doJourneyDeparture();
      scheduleJDep();
    }, 10000 + Math.random() * 2000);
  }
}

function doJourneyDeparture() {
  const board   = $('depart-rows');
  const boardEl = $('depart-board');
  if (!board || !boardEl) return;
  if (board.querySelector('.depart-row:active')) return;
  const topRow = board.querySelector('.depart-row'); if (!topRow) return;
  const reduced = window.matchMedia('(prefers-reduced-motion:reduce)').matches;

  const last      = jBoardRows[jBoardRows.length - 1];
  const lastIdx   = journeys.findIndex(j => j.slug === last.j.slug);
  const nextJ     = journeys[(lastIdx + 1) % journeys.length];
  const [lh, lm]  = last.time.split(':').map(Number);
  const nextMins  = (lh * 60 + lm + 90 + Math.floor(Math.random() * 30)) % (24 * 60);
  const nextTime  = String(Math.floor(nextMins / 60)).padStart(2, '0') + ':' + String(nextMins % 60).padStart(2, '0');
  const nextRow   = { j: nextJ, time: nextTime };
  jBoardRows.push(nextRow);
  jBoardRows.shift();

  if (reduced) {
    topRow.remove();
    const newR = buildJourneyRowEl(nextRow, 5, false);
    newR.classList.add('dr-new-entry');
    board.appendChild(newR);
    board.querySelectorAll('.depart-row').forEach((r, i) => {
      const st = r.querySelector('.dr-status'); if (!st) return;
      st.className = 'dr-status' + (i === 0 ? ' dr-status--boarding' : '');
      st.textContent = i === 0 ? 'BOARDING' : 'ON TIME';
    });
    newR.addEventListener('animationend', () => newR.classList.remove('dr-new-entry'), { once: true });
    return;
  }

  const jdTopDest = topRow.querySelector('.dr-dest'); if (jdTopDest) jdTopDest.textContent = '';
  animateFlapEl(topRow.querySelector('.dr-line'), '', LINE_LEN, false);
  setTimeout(() => {
    const newRow  = buildJourneyRowEl(nextRow, 5, true);
    board.appendChild(newRow);
    const frozenH = boardEl.offsetHeight;
    boardEl.style.height = frozenH + 'px';
    const rowH = topRow.getBoundingClientRect().height || 44;
    board.style.transition = 'transform 250ms ease';
    board.style.transform  = `translateY(-${rowH}px)`;
    setTimeout(() => {
      board.style.transition = '';
      board.style.transform  = '';
      boardEl.style.height   = '';
      topRow.remove();
      board.querySelectorAll('.depart-row').forEach((r, i) => {
        const st = r.querySelector('.dr-status'); if (!st) return;
        st.className  = 'dr-status' + (i === 0 ? ' dr-status--boarding' : '');
        st.textContent = i === 0 ? 'BOARDING' : 'ON TIME';
      });
      const jdNewDest = newRow.querySelector('.dr-dest'); if (jdNewDest) jdNewDest.textContent = nextJ.name || nextJ.question;
      animateFlapEl(newRow.querySelector('.dr-line'), 'JOURNEY', LINE_LEN, false);
    }, 260);
  }, 650);
}

function initLanding() {
  try { if (sessionStorage.getItem('trainHasRidden')) collapseLanding(); } catch(e) {}

  var toggle = $('train-landing-toggle');
  if (toggle) toggle.addEventListener('click', function() {
    var landing = $('train-landing');
    if (landing) landing.classList.remove('train-landing--collapsed');
  });

  var entryRandom = $('entry-random');
  if (entryRandom) entryRandom.addEventListener('click', boardRandom);

  var entryPick = $('entry-pick');
  if (entryPick) entryPick.addEventListener('click', function() {
    var board = $('depart-board');
    if (!board) return;
    var reduced = window.matchMedia('(prefers-reduced-motion:reduce)').matches;
    var top = board.getBoundingClientRect().top + window.scrollY - 60;
    window.scrollTo({ top: Math.max(0, top), behavior: reduced ? 'instant' : 'smooth' });
  });
}

// ── match.js API (used by /match.js) ──
window.__train = {
  boardStory: function(id) {
    var s = stories.find(function(x) { return x.id === id; });
    if (s) board_(s);
  },
  boardRandom: boardRandom,
};

// ── init ──
initLanding();
if (!restoreFromURL()) showLobby();
}
