/* ── Welcome overlay ──────────────────────────────────────── */
(function () {
  if (document.documentElement.dataset.welcome !== '1') return;
  var overlay  = document.getElementById('welcome-overlay');
  var startBtn = document.getElementById('welcome-start');
  if (!overlay || !startBtn) return;

  startBtn.focus();

  function scrollToWander() {
    var el = document.getElementById('wander');
    if (!el) return;
    var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({ behavior: reduced ? 'instant' : 'smooth' });
  }

  function returnFocus() {
    document.body.setAttribute('tabindex', '-1');
    document.body.focus();
    document.body.removeAttribute('tabindex');
  }

  function closeOverlay(thenScroll) {
    try { localStorage.setItem('welcomed', '1'); } catch (_) {}
    var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    overlay.classList.add('welcome-closing');
    function finish() {
      delete document.documentElement.dataset.welcome;
      overlay.classList.remove('welcome-closing');
      returnFocus();
      if (thenScroll) scrollToWander();
    }
    if (reduced) { finish(); } else { setTimeout(finish, 150); }
  }

  startBtn.addEventListener('click', function () { closeOverlay(true); });

  document.addEventListener('keydown', function (e) {
    if (document.documentElement.dataset.welcome !== '1') return;
    if (e.key === 'Escape') { e.preventDefault(); closeOverlay(true); }
  });

  /* Tab trap: cycle within all visible focusable elements in the overlay */
  overlay.addEventListener('keydown', function (e) {
    if (e.key !== 'Tab') return;
    var sel = 'button:not([disabled]),input:not([disabled]):not([type=hidden]),a[href],[tabindex]:not([tabindex="-1"])';
    var els = Array.from(overlay.querySelectorAll(sel)).filter(function (el) {
      return !el.closest('[hidden]') && getComputedStyle(el).display !== 'none' && getComputedStyle(el).visibility !== 'hidden';
    });
    if (els.length < 2) return;
    var first = els[0], last = els[els.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault(); last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault(); first.focus();
    }
  });

  /* Subscribe pill in top bar */
  var subTrigger = document.querySelector('.welcome-sub-trigger');
  var subPanel   = document.getElementById('welcome-sub-panel');
  var subClose   = document.querySelector('.welcome-sub-close');
  var subField   = document.getElementById('sub-email-overlay');

  if (subTrigger && subPanel) {
    function openSub() {
      subPanel.hidden = false;
      subTrigger.hidden = true;
      if (subField) subField.focus();
    }
    function closeSub() {
      subPanel.hidden = true;
      subTrigger.hidden = false;
      subTrigger.focus();
    }
    subTrigger.addEventListener('click', openSub);
    if (subClose) subClose.addEventListener('click', closeSub);
    /* Esc inside the panel closes only the panel, not the whole overlay */
    subPanel.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { e.stopPropagation(); closeSub(); }
    });
  }

  /* Nav links close the overlay so welcomed is stored before navigation */
  overlay.addEventListener('click', function (e) {
    var link = e.target.closest('.welcome-nav-link');
    if (!link) return;
    e.preventDefault();
    var href = link.getAttribute('href');
    var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    closeOverlay(false);
    setTimeout(function () { location.href = href; }, reduced ? 0 : 160);
  });
})();

/* home.js — front door interactivity */

(function () {
  'use strict';

  /* ── Theme toggle ─────────────────────────────────────────── */
  var toggle = document.getElementById('theme-toggle');
  if (toggle) {
    toggle.addEventListener('click', function () {
      var html = document.documentElement;
      var cur = html.getAttribute('data-theme') ||
        (window.matchMedia('(prefers-color-scheme:dark)').matches ? 'dark' : 'light');
      var next = cur === 'dark' ? 'light' : 'dark';
      html.setAttribute('data-theme', next);
      try { localStorage.setItem('theme', next); } catch (_) {}
      toggle.setAttribute('aria-label',
        'Switch to ' + (next === 'dark' ? 'light' : 'dark') + ' theme');
    });
  }

  /* ── Wander ───────────────────────────────────────────────── */
  var dataEl = document.getElementById('wander-data');
  if (!dataEl) return;
  var wanderData;
  try { wanderData = JSON.parse(dataEl.textContent); } catch (_) { return; }
  if (!wanderData || !wanderData.threads || !wanderData.threads.length) return;

  var threads = wanderData.threads;
  var state = { ti: wanderData.initialIdx || 0, story: 0, newsletter: 0, book: 0 };

  var questionEl = document.getElementById('wander-question');
  var threadEl   = document.getElementById('wander-thread');
  var trainEl    = document.getElementById('wander-train');
  var cardsEl    = document.getElementById('wander-cards');
  var shuffleBtn = document.getElementById('wander-shuffle');
  var idleEl     = document.getElementById('wander-idle');
  var innerEl    = document.querySelector('.fd-wander-inner');
  var wanderReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (!questionEl || !cardsEl) return;

  /* ── SVG marks ──────────────────────────────────────────────── */
  var MARKS = {
    story: [
      '<svg width="32" height="40" viewBox="0 0 32 40" fill="none" aria-hidden="true">',
        '<rect x="2" y="2" width="20" height="28" rx="2"',
          ' fill="rgba(255,255,255,0.15)" stroke="rgba(255,255,255,0.5)" stroke-width="1.5"/>',
        '<path d="M18 2 L22 2 L22 8 Z" fill="rgba(255,255,255,0.3)"/>',
        '<path d="M18 2 L18 8 L22 8" fill="none" stroke="rgba(255,255,255,0.5)" stroke-width="1.5"/>',
        '<line x1="6" y1="13" x2="18" y2="13" stroke="rgba(255,255,255,0.6)" stroke-width="1.5" stroke-linecap="round"/>',
        '<line x1="6" y1="18" x2="18" y2="18" stroke="rgba(255,255,255,0.6)" stroke-width="1.5" stroke-linecap="round"/>',
        '<line x1="6" y1="23" x2="13" y2="23" stroke="rgba(255,255,255,0.6)" stroke-width="1.5" stroke-linecap="round"/>',
      '</svg>'
    ].join(''),
    newsletter: [
      '<svg width="38" height="28" viewBox="0 0 38 28" fill="none" aria-hidden="true">',
        '<rect x="1" y="1" width="36" height="26" rx="2"',
          ' fill="rgba(0,0,0,0.08)" stroke="rgba(0,0,0,0.4)" stroke-width="1.5"/>',
        '<path d="M1 1 L19 16 L37 1" fill="none" stroke="rgba(0,0,0,0.4)"',
          ' stroke-width="1.5" stroke-linejoin="round"/>',
      '</svg>'
    ].join(''),
    book: [
      '<svg width="52" height="32" viewBox="0 0 52 32" fill="none" aria-hidden="true">',
        '<rect x="2"  y="2" width="8"  height="26" rx="1.5" fill="rgba(255,255,255,0.3)"/>',
        '<rect x="13" y="6" width="6"  height="22" rx="1.5" fill="rgba(255,255,255,0.25)"/>',
        '<rect x="22" y="1" width="9"  height="27" rx="1.5" fill="rgba(255,255,255,0.3)"/>',
        '<rect x="34" y="5" width="7"  height="23" rx="1.5" fill="rgba(255,255,255,0.25)"/>',
        '<rect x="44" y="3" width="6"  height="25" rx="1.5" fill="rgba(255,255,255,0.2)"/>',
        '<line x1="0" y1="29.5" x2="52" y2="29.5" stroke="rgba(255,255,255,0.3)" stroke-width="1"/>',
      '</svg>'
    ].join('')
  };

  /* ── HTML escaping ──────────────────────────────────────────── */
  function esc(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /* ── Build one card HTML string ─────────────────────────────── */
  function cardHtml(type, items, idx) {
    var item = items[idx % items.length];
    var n    = items.length;
    var label      = type === 'newsletter' ? 'NEWSLETTER' : type === 'book' ? 'BOOK I READ' : 'STORY';
    var ariaLabel  = type === 'newsletter' ? 'Another post' : type === 'book' ? 'Another book' : 'Another story';
    var isExt      = item.url && item.url.indexOf('http') === 0;
    var extAttrs   = isExt ? ' target="_blank" rel="noopener noreferrer"' : '';
    var whyHtml    = item.why
      ? '<p id="wcard-' + type + '-why" class="fd-wcard-why">' + esc(item.why) + '</p>'
      : '';
    var anotherBtn = n > 1
      ? '<button class="fd-wcard-another" data-another="' + type + '" aria-label="' + ariaLabel
          + '" type="button">Another ↻</button>'
      : '';
    var readerType = type === 'newsletter' ? 'post' : 'story';
    var titleEl = (item.readOnSite && item.nid && type !== 'book')
      ? '<button id="wcard-' + type + '-link" class="fd-wcard-title read-inline"'
          + ' data-nid="' + esc(item.nid) + '" data-type="' + readerType + '"'
          + ' data-t="' + esc(item.t) + '" data-meta="" data-url="' + esc(item.url || '') + '">'
          + esc(item.t) + '</button>'
      : '<a id="wcard-' + type + '-link" href="' + esc(item.url || '#')
          + '" class="fd-wcard-title"' + extAttrs + '>' + esc(item.t)
          + (isExt ? '<span class="sr-only"> (opens in a new tab)</span>' : '') + '</a>';
    return (
      '<div class="fd-wcard" data-card-type="' + type + '">' +
        '<div class="fd-wcard-top fd-wcard-top--' + type + '">' + MARKS[type] + '</div>' +
        '<div class="fd-wcard-body">' +
          '<span class="fd-wcard-type">' + label + '</span>' +
          titleEl +
          whyHtml +
        '</div>' +
        '<div class="fd-wcard-foot">' +
          '<span id="wcard-' + type + '-count" class="fd-wcard-count">'
            + (idx + 1) + ' of ' + n + '</span>' +
          anotherBtn +
        '</div>' +
      '</div>'
    );
  }

  /* ── Render cards for current state ────────────────────────── */
  function renderCards() {
    var t   = threads[state.ti];
    var out = '';
    if (t.story      && t.story.length)      out += cardHtml('story',      t.story,      state.story);
    if (t.newsletter && t.newsletter.length) out += cardHtml('newsletter', t.newsletter, state.newsletter);
    if (t.book       && t.book.length)       out += cardHtml('book',       t.book,       state.book);
    cardsEl.innerHTML = out;
  }

  /* ── Update question text, thread label, train link ─────────── */
  function renderMeta() {
    var t = threads[state.ti];
    if (questionEl) questionEl.textContent = t.visitorQuestion;
    if (threadEl)   threadEl.textContent   = 'THREAD: ' + t.name;
    if (trainEl)    trainEl.href           = '/train?thread=' + encodeURIComponent(t.name);
  }

  /* ── Full swap with optional crossfade ─────────────────────── */
  var animating = false;
  function fullSwap() {
    if (!wanderReduced && innerEl) {
      animating = true;
      innerEl.style.opacity = '0';
      setTimeout(function () {
        renderMeta();
        renderCards();
        innerEl.style.opacity = '';
        animating = false;
        if (questionEl) questionEl.focus();
      }, 200);
    } else {
      renderMeta();
      renderCards();
      if (questionEl) questionEl.focus();
    }
  }

  /* ── Another question ───────────────────────────────────────── */
  if (shuffleBtn) {
    shuffleBtn.addEventListener('click', function () {
      if (animating) return;
      state.ti          = (state.ti + 1) % threads.length;
      state.story       = 0;
      state.newsletter  = 0;
      state.book        = 0;
      hideIdle();
      fullSwap();
    });
  }

  /* ── Per-card Another (event delegation on cardsEl) ─────────── */
  cardsEl.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-another]');
    if (!btn) return;
    var type  = btn.dataset.another;
    var t     = threads[state.ti];
    var items = t[type];
    if (!items || !items.length) return;
    state[type] = (state[type] + 1) % items.length;
    hideIdle();
    var cardEl = btn.closest('[data-card-type]');
    if (cardEl) {
      var tmp = document.createElement('div');
      tmp.innerHTML = cardHtml(type, items, state[type]);
      cardsEl.replaceChild(tmp.firstChild, cardEl);
    }
  });

  /* ── Idle timer ─────────────────────────────────────────────── */
  var idleTimer    = null;
  var wanderVisible = false;

  function showIdle() {
    if (!idleEl) return;
    idleEl.setAttribute('aria-hidden', 'false');
    idleEl.classList.add('fd-wander-idle--on');
  }

  function hideIdle() {
    if (idleEl) {
      idleEl.setAttribute('aria-hidden', 'true');
      idleEl.classList.remove('fd-wander-idle--on');
    }
    clearTimeout(idleTimer);
    if (wanderVisible) scheduleIdle();
  }

  function scheduleIdle() {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(function () {
      if (wanderVisible) showIdle();
    }, 20000);
  }

  var wanderSection = document.getElementById('wander');
  if (wanderSection && 'IntersectionObserver' in window) {
    new IntersectionObserver(function (entries) {
      wanderVisible = entries[0].isIntersecting;
      if (wanderVisible) {
        scheduleIdle();
      } else {
        clearTimeout(idleTimer);
        if (idleEl) {
          idleEl.setAttribute('aria-hidden', 'true');
          idleEl.classList.remove('fd-wander-idle--on');
        }
      }
    }, { threshold: 0.1 }).observe(wanderSection);
  }

  /* Reset idle on any page interaction */
  document.addEventListener('click',   function () { if (wanderVisible) hideIdle(); });
  document.addEventListener('keydown', function () { if (wanderVisible) hideIdle(); });
  document.addEventListener('scroll',  function () { if (wanderVisible) hideIdle(); }, { passive: true });

})();

/* ── Journeys (Wander redesign) ───────────────────────────────── */
(function () {
  'use strict';

  var jDataEl = document.getElementById('journey-data');
  if (!jDataEl) return;
  var jData;
  try { jData = JSON.parse(jDataEl.textContent); } catch (_) { return; }
  if (!jData || !jData.journeys || jData.journeys.length < 3) return;

  var journeys = jData.journeys;
  var journeyReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* State */
  var state = { ji: jData.initialIdx || 0, stop: 0, remaining: [], animating: false };

  /* ?j= slug override */
  var params = new URLSearchParams(window.location.search);
  var jSlug = params.get('j');
  if (jSlug) {
    var idx = journeys.findIndex(function (j) { return j.slug === jSlug; });
    if (idx >= 0) state.ji = idx;
  }

  /* Shuffle helper (Fisher-Yates) */
  function shuffle(arr) {
    for (var i = arr.length - 1; i > 0; i--) {
      var k = Math.floor(Math.random() * (i + 1));
      var t = arr[i]; arr[i] = arr[k]; arr[k] = t;
    }
    return arr;
  }
  function refillRemaining() {
    var arr = [];
    for (var i = 0; i < journeys.length; i++) { if (i !== state.ji) arr.push(i); }
    state.remaining = shuffle(arr);
  }
  refillRemaining();

  /* DOM refs */
  var innerEl    = document.querySelector('.fd-wander-inner');
  var questionEl = document.getElementById('journey-question');
  var beforeEl   = document.getElementById('journey-before');
  var stopsEl    = document.getElementById('journey-stops');
  var keepGoBtn  = document.getElementById('journey-keep-going');
  var anotherBtn = document.getElementById('journey-another');
  var copyBtn    = document.getElementById('journey-copy');
  var announceEl = document.getElementById('journey-announce');
  var jIdleEl    = document.getElementById('wander-idle');
  if (!questionEl || !stopsEl) return;

  /* If ?j= overrides the daily pick, update the DOM immediately */
  if (state.ji !== (jData.initialIdx || 0)) {
    var jOverride = journeys[state.ji];
    questionEl.textContent = jOverride.question;
    if (beforeEl) beforeEl.textContent = jOverride.before;
  }

  /* HTML escaping */
  function esc(s) {
    return String(s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  /* Type colour chips */
  var CHIP = { story: '#064f6e', post: '#d8a37b', book: '#71502f' };

  /* Piece row HTML */
  function pieceRowHtml(p) {
    var chip = CHIP[p.type] || '#888';
    var readerType = p.type === 'post' ? 'post' : 'story';
    var titleEl = p.readOnSite && p.nid
      ? '<button class="fd-journey-piece-title read-inline"'
          + ' data-nid="' + esc(p.nid) + '" data-type="' + readerType + '"'
          + ' data-t="' + esc(p.title) + '" data-meta="" data-url="' + esc(p.url || '') + '">'
          + esc(p.title) + '</button>'
      : '<a href="' + esc(p.url) + '" class="fd-journey-piece-title"'
          + ' target="_blank" rel="noopener noreferrer">'
          + esc(p.title) + '<span class="sr-only"> (opens in a new tab)</span></a>';
    var readEl = p.readOnSite && p.nid
      ? '<button class="fd-journey-piece-read read-inline"'
          + ' data-nid="' + esc(p.nid) + '" data-type="' + readerType + '"'
          + ' data-t="' + esc(p.title) + '" data-meta="" data-url="' + esc(p.url || '') + '">'
          + 'Read</button>'
      : '<a href="' + esc(p.url) + '" class="fd-journey-piece-read"'
          + ' target="_blank" rel="noopener noreferrer">'
          + 'Read<span class="sr-only"> ' + esc(p.title) + ' (opens in a new tab)</span></a>';
    return '<div class="fd-journey-piece-row">'
      + '<span class="fd-journey-piece-chip" style="background:' + chip + '" aria-hidden="true"></span>'
      + titleEl
      + readEl
      + '</div>';
  }

  function piecesHtml(pieces) {
    if (!pieces || !pieces.length) return '';
    return '<div class="fd-journey-pieces">' + pieces.map(pieceRowHtml).join('') + '</div>';
  }

  /* Stop HTML builders */
  function trapStopHtml(j) {
    var hasQ = j.problemText || j.problemQuestion;
    if (!hasQ) {
      return '<div class="fd-journey-stop">'
        + '<h3 id="journey-trap-name" class="fd-journey-stop-h" tabindex="-1">' + esc(j.trapName) + '</h3>'
        + '<p class="fd-journey-stop-text">' + esc(j.trap) + '</p>'
        + piecesHtml(j.trapPieces)
        + '</div>';
    }
    return '<div class="fd-journey-stop">'
      + '<h3 id="journey-trap-name" class="fd-journey-stop-h" tabindex="-1">' + esc(j.trapName) + '</h3>'
      + (j.problemText ? '<p class="fd-journey-stop-plain">' + esc(j.problemText) + '</p>' : '')
      + (j.problemQuestion ? '<button class="fd-journey-q-btn" id="j-trap-q">' + esc(j.problemQuestion) + '</button>' : '')
      + '<div class="fd-journey-stop-where">'
      + '<p class="fd-journey-stop-where-label">Where I saw this</p>'
      + '<p class="fd-journey-stop-text">' + esc(j.trap) + '</p>'
      + piecesHtml(j.trapPieces)
      + '</div>'
      + '</div>';
  }

  function keyStopHtml(j) {
    var hasQ = j.fixText || j.fixQuestion;
    if (!hasQ) {
      return '<div class="fd-journey-stop">'
        + '<h3 id="journey-key-name" class="fd-journey-stop-h" tabindex="-1">' + esc(j.keyName) + '</h3>'
        + '<p class="fd-journey-stop-text">' + esc(j.key) + '</p>'
        + piecesHtml(j.keyPieces)
        + '</div>';
    }
    return '<div class="fd-journey-stop">'
      + '<h3 id="journey-key-name" class="fd-journey-stop-h" tabindex="-1">' + esc(j.keyName) + '</h3>'
      + (j.fixText ? '<p class="fd-journey-stop-plain">' + esc(j.fixText) + '</p>' : '')
      + (j.fixQuestion ? '<button class="fd-journey-q-btn" id="j-key-q">' + esc(j.fixQuestion) + '</button>' : '')
      + '<div class="fd-journey-stop-where">'
      + '<p class="fd-journey-stop-where-label">Where I saw this</p>'
      + '<p class="fd-journey-stop-text">' + esc(j.key) + '</p>'
      + piecesHtml(j.keyPieces)
      + '</div>'
      + '</div>';
  }

  function closingStopHtml(j) {
    var more = '';
    if (j.morePieces && j.morePieces.length) {
      more = '<div class="fd-journey-more">'
        + '<p class="fd-journey-more-label">MORE ON THIS</p>'
        + piecesHtml(j.morePieces)
        + '</div>';
    }
    return '<div class="fd-journey-stop fd-journey-stop--closing" tabindex="-1">'
      + '<p class="fd-journey-after">' + esc(j.after) + '</p>'
      + '<p class="fd-journey-qfy"><strong>' + esc(j.questionForYou) + '</strong></p>'
      + '<div class="fd-journey-closing-actions">'
      + '<a href="/train?j=' + esc(j.slug) + '" class="fd-btn-outlined">Hop on this train of thought</a>'
      + '<a href="/work" class="fd-btn-outlined">Disagree? Good. Let\'s talk</a>'
      + '</div>'
      + more
      + '</div>';
  }

  /* Reveal the next stop */
  function revealStop() {
    var j = journeys[state.ji];
    var html, labelText, headingId;
    if (state.stop === 0) {
      html = trapStopHtml(j); labelText = j.trapName; headingId = 'journey-trap-name'; state.stop = 1;
    } else if (state.stop === 1) {
      html = keyStopHtml(j);  labelText = j.keyName;  headingId = 'journey-key-name';  state.stop = 2;
    } else if (state.stop === 2) {
      html = closingStopHtml(j); labelText = j.questionForYou; headingId = null; state.stop = 3;
      if (keepGoBtn) keepGoBtn.style.display = 'none';
    } else { return; }

    var tmp = document.createElement('div');
    tmp.innerHTML = html;
    var stopEl = tmp.firstChild;
    stopsEl.appendChild(stopEl);

    /* Wire up the in-stop question button (if present) */
    var qBtn = stopEl.querySelector('.fd-journey-q-btn');
    if (qBtn) {
      qBtn.addEventListener('click', function () {
        /* Neutralise this button so it no longer reads as signal-colour */
        qBtn.style.background = '';
        qBtn.style.color      = '';
        qBtn.classList.remove('fd-journey-q-btn');
        qBtn.classList.add('fd-journey-q-btn--used');
        qBtn.disabled = true;
        revealStop();
      });
      if (keepGoBtn) keepGoBtn.style.display = 'none';
    }

    /* Announce before moving focus */
    if (announceEl) announceEl.textContent = labelText;

    if (headingId) {
      var hEl = document.getElementById(headingId);
      if (hEl) hEl.focus();
    } else {
      var closingDiv = stopsEl.querySelector('.fd-journey-stop--closing');
      if (closingDiv) closingDiv.focus();
    }

    if (jIdleEl) jHideIdle();
  }

  /* Keep Going */
  if (keepGoBtn) {
    keepGoBtn.addEventListener('click', function () {
      if (state.animating) return;
      revealStop();
    });
  }

  /* Atomic swap: update question + before, clear stops, reset state */
  function swapJourney(newJi) {
    var j = journeys[newJi];
    state.ji   = newJi;
    state.stop = 0;
    if (keepGoBtn) keepGoBtn.style.display = '';
    stopsEl.innerHTML = '';

    history.replaceState({}, '', '/?j=' + j.slug);
    refillRemaining();

    if (!journeyReduced && innerEl) {
      state.animating = true;
      innerEl.style.opacity = '0';
      setTimeout(function () {
        questionEl.textContent = j.question;
        if (beforeEl) beforeEl.textContent = j.before;
        innerEl.style.opacity = '';
        state.animating = false;
        questionEl.focus();
      }, 200);
    } else {
      questionEl.textContent = j.question;
      if (beforeEl) beforeEl.textContent = j.before;
      questionEl.focus();
    }
  }

  /* Another question — no-repeat cycle */
  if (anotherBtn) {
    anotherBtn.addEventListener('click', function () {
      if (state.animating) return;
      if (!state.remaining.length) refillRemaining();
      var nextJi = state.remaining.pop();
      if (nextJi === undefined) return;
      swapJourney(nextJi);
      if (jIdleEl) jHideIdle();
    });
  }

  /* Copy link */
  if (copyBtn) {
    copyBtn.addEventListener('click', function () {
      var j = journeys[state.ji];
      var url = window.location.origin + '/?j=' + j.slug;
      if (navigator.clipboard) {
        navigator.clipboard.writeText(url).then(function () {
          var orig = copyBtn.textContent;
          copyBtn.textContent = 'Copied!';
          setTimeout(function () { copyBtn.textContent = orig; }, 2000);
        }).catch(function () {});
      }
    });
  }

  /* Idle timer */
  var jIdleTimer = null, journeyVisible = false;
  function jShowIdle() {
    if (!jIdleEl) return;
    jIdleEl.setAttribute('aria-hidden', 'false');
    jIdleEl.classList.add('fd-wander-idle--on');
  }
  function jHideIdle() {
    if (jIdleEl) {
      jIdleEl.setAttribute('aria-hidden', 'true');
      jIdleEl.classList.remove('fd-wander-idle--on');
    }
    clearTimeout(jIdleTimer);
    if (journeyVisible) jScheduleIdle();
  }
  function jScheduleIdle() {
    clearTimeout(jIdleTimer);
    jIdleTimer = setTimeout(function () { if (journeyVisible) jShowIdle(); }, 20000);
  }

  var journeySection = document.getElementById('wander');
  if (journeySection && 'IntersectionObserver' in window) {
    new IntersectionObserver(function (entries) {
      journeyVisible = entries[0].isIntersecting;
      if (journeyVisible) {
        jScheduleIdle();
      } else {
        clearTimeout(jIdleTimer);
        if (jIdleEl) {
          jIdleEl.setAttribute('aria-hidden', 'true');
          jIdleEl.classList.remove('fd-wander-idle--on');
        }
      }
    }, { threshold: 0.1 }).observe(journeySection);
  }

  document.addEventListener('click',   function () { if (journeyVisible) jHideIdle(); });
  document.addEventListener('keydown', function () { if (journeyVisible) jHideIdle(); });
  document.addEventListener('scroll',  function () { if (journeyVisible) jHideIdle(); }, { passive: true });

})();
