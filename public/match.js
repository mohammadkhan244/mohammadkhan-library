(function () {
'use strict';

// ── helpers ──────────────────────────────────────────────────────────────────

var $ = function (id) { return document.getElementById(id); };
var esc = function (s) {
  return String(s).replace(/[&<>"]/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
  });
};

// ── stopwords (same as build script) ─────────────────────────────────────────

var STOP = new Set([
  'the','a','an','and','or','but','in','on','at','to','for','of','is','it','its',
  'be','was','are','were','been','have','has','had','do','does','did','will',
  'would','could','should','may','might','shall','can','need','i','you','he',
  'she','we','they','me','him','her','us','them','my','your','his','our','their',
  'this','that','these','those','what','which','who','when','where','why','how',
  'all','both','each','few','more','most','other','some','such','no','not','only',
  'same','so','than','too','very','just','about','above','after','before','by',
  'from','here','into','like','near','now','off','out','over','since','through',
  'under','until','up','with','without','there','then','than','its','also',
  'one','two','three','new','old','good','big','own','long','right','still',
]);

function tokenize(text) {
  if (!text) return [];
  return text.toLowerCase()
    .replace(/https?:\/\/\S+/g, '')
    .split(/[^a-z]+/)
    .filter(function (w) { return w.length >= 3 && !STOP.has(w); });
}

// ── prefix/exact matching ─────────────────────────────────────────────────────

function tokMatch(qt, iw) {
  if (qt === iw) return true;
  if (qt.length >= 4 && iw.startsWith(qt)) return true;
  if (iw.length >= 4 && qt.startsWith(iw)) return true;
  return false;
}

// ── BM25 scoring ──────────────────────────────────────────────────────────────

function bm25Score(qToks, doc, idf, avgDl) {
  var k1 = 1.2, b = 0.75;
  var dl  = doc.dl || 1;
  var score   = 0;
  var matched = [];
  for (var qi = 0; qi < qToks.length; qi++) {
    var qt = qToks[qi];
    var tf = 0;
    var hitWord = null;
    var toks = doc.toks;
    for (var w in toks) {
      if (tokMatch(qt, w)) { tf += toks[w]; hitWord = w; }
    }
    if (tf === 0) continue;
    var idfVal = idf[qt] || (hitWord && idf[hitWord]) || 0.5;
    score += idfVal * (tf * (k1 + 1)) / (tf + k1 * (1 - b + b * dl / avgDl));
    if (matched.indexOf(qt) < 0) matched.push(qt);
  }
  return { score: score, matched: matched };
}

// ── lexicon scoring ───────────────────────────────────────────────────────────

function lexiconScore(qToks, lexicon) {
  var scores = {};
  for (var thread in lexicon) {
    var seeds    = lexicon[thread];
    var hits     = 0;
    var hitWords = [];
    for (var qi = 0; qi < qToks.length; qi++) {
      var qt = qToks[qi];
      for (var si = 0; si < seeds.length; si++) {
        if (tokMatch(qt, seeds[si])) {
          hits++;
          if (hitWords.indexOf(qt) < 0) hitWords.push(qt);
          break;
        }
      }
    }
    scores[thread] = {
      score:    hits / Math.max(1, Math.sqrt(seeds.length)),
      hitWords: hitWords,
    };
  }
  return scores;
}

// ── full matching pipeline ────────────────────────────────────────────────────

function findMatch(query, index) {
  var raw = query.toLowerCase().trim().slice(0, 280);
  var rawToks = tokenize(raw);

  var expanded = rawToks.slice();
  for (var i = 0; i < rawToks.length; i++) {
    var syns = index.synonyms[rawToks[i]] || [];
    for (var j = 0; j < syns.length; j++) {
      if (expanded.indexOf(syns[j]) < 0) expanded.push(syns[j]);
    }
  }
  var qToks = expanded.filter(function (v, i, a) { return a.indexOf(v) === i; });
  if (qToks.length === 0) return null;

  var docResults = [];
  for (var di = 0; di < index.docs.length; di++) {
    var doc = index.docs[di];
    var r   = bm25Score(qToks, doc, index.idf, index.avgDl);
    if (r.score > 0) docResults.push({ doc: doc, score: r.score, matched: r.matched });
  }
  docResults.sort(function (a, b) { return b.score - a.score; });

  var lexScores = lexiconScore(qToks, index.lexicon);

  var totalDocScore = docResults.reduce(function (s, r) { return s + r.score; }, 0) || 1;
  var docVotes = {};
  for (var ri = 0; ri < Math.min(10, docResults.length); ri++) {
    var dres   = docResults[ri];
    var thread = dres.doc.thread;
    for (var ti = 0; ti < thread.length; ti++) {
      var t = thread[ti];
      docVotes[t] = (docVotes[t] || 0) + dres.score / totalDocScore;
    }
  }

  var allThreads  = index.threads;
  var maxDocVote  = 0.001;
  for (var ai = 0; ai < allThreads.length; ai++) {
    var v = docVotes[allThreads[ai]] || 0;
    if (v > maxDocVote) maxDocVote = v;
  }

  var threadScores = {};
  for (var si2 = 0; si2 < allThreads.length; si2++) {
    var th   = allThreads[si2];
    var ls   = lexScores[th] ? lexScores[th].score : 0;
    var dv   = (docVotes[th] || 0) / maxDocVote;
    threadScores[th] = ls * 0.5 + dv * 0.5;
  }

  var sorted = allThreads.slice().sort(function (a, b) { return threadScores[b] - threadScores[a]; });
  var bestThread = sorted[0];
  var bestScore  = threadScores[bestThread];

  if (bestScore < 0.08) return null;

  var allMatched  = [];
  for (var fi = 0; fi < Math.min(5, docResults.length); fi++) {
    var m = docResults[fi].matched;
    for (var mi = 0; mi < m.length; mi++) {
      if (allMatched.indexOf(m[mi]) < 0) allMatched.push(m[mi]);
    }
  }
  var lexHits = lexScores[bestThread] ? lexScores[bestThread].hitWords : [];
  var pool = lexHits.concat(allMatched);
  var matchedWords = [];
  for (var pi = 0; pi < pool.length; pi++) {
    var pw = pool[pi];
    if (!STOP.has(pw) && matchedWords.indexOf(pw) < 0) matchedWords.push(pw);
    if (matchedWords.length >= 4) break;
  }

  var topStory = null;
  for (var di2 = 0; di2 < docResults.length; di2++) {
    if (docResults[di2].doc.hasTowns && docResults[di2].doc.thread.indexOf(bestThread) >= 0) {
      topStory = docResults[di2].doc; break;
    }
  }
  if (!topStory) {
    for (var di3 = 0; di3 < docResults.length; di3++) {
      if (docResults[di3].doc.hasTowns) { topStory = docResults[di3].doc; break; }
    }
  }
  // Lexicon matched a thread but no doc scored (title/why don't contain the query words) —
  // pick any train story from the best-matched thread so the ride opens correctly.
  if (!topStory) {
    for (var di4 = 0; di4 < index.docs.length; di4++) {
      if (index.docs[di4].hasTowns && index.docs[di4].thread.indexOf(bestThread) >= 0) {
        topStory = index.docs[di4]; break;
      }
    }
  }
  if (!topStory) return null;

  return {
    storyId:      topStory.id,
    thread:       bestThread,
    matchedWords: matchedWords,
    score:        bestScore,
  };
}

// ── lazy index loading ────────────────────────────────────────────────────────

var _index     = null;
var _loading   = false;
var _cbs       = [];

function loadIndex(cb) {
  if (_index)   { cb(_index); return; }
  _cbs.push(cb);
  if (_loading) return;
  _loading = true;
  fetch('/match-index.json')
    .then(function (r) { return r.json(); })
    .then(function (data) {
      _index   = data;
      _loading = false;
      for (var i = 0; i < _cbs.length; i++) _cbs[i](data);
      _cbs = [];
    })
    .catch(function () {
      _loading = false;
      _cbs = [];
    });
}

// ── match banner ──────────────────────────────────────────────────────────────

function showMatchBanner(matchedWords, isNothing) {
  var ride = $('train-ride');
  if (!ride) return;
  var existing = $('match-banner');
  if (existing) existing.remove();

  var banner = document.createElement('div');
  banner.id        = 'match-banner';
  banner.className = 'match-banner' + (isNothing ? ' match-banner--nothing' : '');
  banner.setAttribute('role', 'status');
  banner.setAttribute('aria-live', 'polite');

  if (isNothing) {
    banner.innerHTML = 'Nothing close yet. Here’s a random ride instead.';
  } else {
    banner.innerHTML = '<strong>Matched on:</strong> ' + matchedWords.map(esc).join(', ');
  }

  var closeBtn = document.createElement('button');
  closeBtn.className = 'match-banner-close';
  closeBtn.textContent = '×';
  closeBtn.setAttribute('aria-label', 'Dismiss');
  closeBtn.onclick = function () { banner.remove(); };
  banner.appendChild(closeBtn);

  ride.insertBefore(banner, ride.firstChild);

  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  setTimeout(function () { if (banner.parentNode) banner.remove(); }, reduced ? 5000 : 8000);
}

// ── UI: submit handler ────────────────────────────────────────────────────────

function setHint(msg, isErr) {
  var hint = $('custom-thought-hint');
  if (!hint) return;
  hint.textContent = msg;
  hint.style.color = isErr ? 'var(--signal)' : 'var(--muted)';
}

function setSubmitDisabled(disabled) {
  var btn = $('custom-thought-submit');
  if (btn) btn.disabled = disabled;
}

function handleSubmit() {
  var input = $('custom-thought-input');
  if (!input) return;
  var query = input.value.trim();

  if (query.length < 3) {
    setHint('Type a bit more — at least a few words work best.', false);
    input.focus();
    return;
  }

  setHint('Finding your train…', false);
  setSubmitDisabled(true);

  loadIndex(function (idx) {
    setSubmitDisabled(false);
    var result = findMatch(query, idx);

    if (!result) {
      setHint('', false);
      showMatchBanner([], true);
      if (window.__train) window.__train.boardRandom();
      return;
    }

    setHint('', false);
    if (window.__train) window.__train.boardStory(result.storyId);
    showMatchBanner(result.matchedWords, false);
  });
}

// ── UI: open form ─────────────────────────────────────────────────────────────

function openCustomForm() {
  var form = $('entry-custom-form');
  if (!form) return;
  form.hidden = false;
  var input = $('custom-thought-input');
  if (!input) return;
  input.focus();
  loadIndex(function () {});  // pre-warm
  setTimeout(function () {
    var submitBtn = $('custom-thought-submit');
    if (submitBtn) submitBtn.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, 350);
}

// ── UI: scroll-on-keyboard (mobile) ──────────────────────────────────────────

function attachScrollOnFocus(input) {
  input.addEventListener('focus', function () {
    setTimeout(function () {
      var btn = $('custom-thought-submit');
      if (btn) btn.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 350);
  });
}

// ── init ──────────────────────────────────────────────────────────────────────

function init() {
  var card = $('entry-custom');
  if (card) {
    card.addEventListener('click', openCustomForm);
  }

  var input = $('custom-thought-input');
  if (input) {
    attachScrollOnFocus(input);
    input.addEventListener('focus', function () {
      loadIndex(function () {});  // pre-warm on first focus
    });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); handleSubmit(); }
    });
    input.addEventListener('input', function () {
      if (input.value.trim().length >= 3) setHint('', false);
    });
  }

  var submitBtn = $('custom-thought-submit');
  if (submitBtn) submitBtn.addEventListener('click', handleSubmit);

  var chips = document.querySelectorAll('.custom-thought-chip');
  for (var i = 0; i < chips.length; i++) {
    chips[i].addEventListener('click', (function (chip) {
      return function () {
        var inp = $('custom-thought-input');
        if (inp) {
          inp.value = chip.textContent.trim().replace(/\?$/, '');
          inp.focus();
          setHint('', false);
        }
      };
    })(chips[i]));
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}

})();
