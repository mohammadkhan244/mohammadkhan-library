/* ── Welcome overlay ──────────────────────────────────────── */
(function () {
  if (document.documentElement.dataset.welcome !== '1') return;
  var overlay  = document.getElementById('welcome-overlay');
  var startBtn = document.getElementById('welcome-start');
  var skipLink = document.getElementById('welcome-skip');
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

  if (skipLink) {
    skipLink.addEventListener('click', function () {
      try { localStorage.setItem('welcomed', '1'); } catch (_) {}
      /* natural navigation to /library proceeds via href */
    });
  }

  document.addEventListener('keydown', function (e) {
    if (document.documentElement.dataset.welcome !== '1') return;
    if (e.key === 'Escape') { e.preventDefault(); closeOverlay(true); }
  });

  /* Tab trap: cycle between the two controls only */
  overlay.addEventListener('keydown', function (e) {
    if (e.key !== 'Tab') return;
    var focusable = [startBtn, skipLink].filter(Boolean);
    if (focusable.length < 2) return;
    var first = focusable[0], last = focusable[focusable.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault(); last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault(); first.focus();
    }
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

  /* ── Rotating H1 phrase ───────────────────────────────────── */
  var phraseEl = document.getElementById('h1-phrase');
  var accentEl = phraseEl ? phraseEl.querySelector('.fd-phrase-accent') : null;
  var restEl   = phraseEl ? phraseEl.querySelector('.fd-phrase-rest')   : null;
  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (phraseEl && accentEl && restEl && !reduced) {
    var phrases = [
      { accent: 'write stories',     rest: ' to see where an idea leads.' },
      { accent: 'build tools',       rest: ' to see problems differently.' },
      { accent: 'take things apart', rest: ' to understand how they work.' },
    ];
    var pIdx = 0;
    setInterval(function () {
      pIdx = (pIdx + 1) % phrases.length;
      phraseEl.style.opacity = '0';
      setTimeout(function () {
        var p = phrases[pIdx];
        accentEl.textContent = p.accent;
        restEl.textContent = p.rest;
        phraseEl.style.opacity = '1';
      }, 200);
    }, 4000);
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
    return (
      '<div class="fd-wcard" data-card-type="' + type + '">' +
        '<div class="fd-wcard-top fd-wcard-top--' + type + '">' + MARKS[type] + '</div>' +
        '<div class="fd-wcard-body">' +
          '<span class="fd-wcard-type">' + label + '</span>' +
          '<a id="wcard-' + type + '-link" href="' + esc(item.url || '#')
            + '" class="fd-wcard-title"' + extAttrs + '>' + esc(item.t)
            + (isExt ? '<span class="sr-only"> (opens in a new tab)</span>' : '') + '</a>' +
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
