/* Nook intro overlay — runs before nook.js; shows 3 picks, hands off chosen piece */
(function () {
  'use strict';

  var overlay = document.getElementById('nook-intro');
  if (!overlay) return;

  // ── Strip stray ?tab= forwarded by the /library redirect ────────────────────
  if (new URLSearchParams(location.search).has('tab')) {
    history.replaceState({}, '', location.pathname + (location.hash || ''));
  }

  // ── Skip conditions ──────────────────────────────────────────────────────────
  var params = new URLSearchParams(location.search);
  if (params.get('enter') === '1') { overlay.remove(); return; }

  // ── Make nook content inert behind the overlay ──────────────────────────────
  var nookScene = document.querySelector('.nook-scene');
  var nookTabs  = document.querySelector('.train-tabs.nook-tabs');
  var nookToast = document.getElementById('nook-toast');
  if (nookScene) { nookScene.setAttribute('aria-hidden', 'true'); nookScene.inert = true; }
  if (nookTabs)  { nookTabs.setAttribute('aria-hidden', 'true');  nookTabs.inert  = true; }
  if (nookToast) { nookToast.setAttribute('aria-hidden', 'true'); nookToast.inert = true; }

  // ── Read server data ─────────────────────────────────────────────────────────
  var D = {};
  try { D = JSON.parse(document.getElementById('nook-data').textContent); } catch (e) {}
  var eligible   = D.eligible   || [];
  var initBook   = D.initBook   || null;
  var introCards = D.introCards || [];

  // ── Carriage override: replace card 0 with first carriage piece ─────────────
  var carriage = [];
  try { carriage = JSON.parse(sessionStorage.getItem('nook-carriage') || '[]'); } catch (e) {}

  var cardData = [];
  if (carriage.length > 0 && introCards.length >= 2) {
    var c0 = carriage[0];
    cardData = [
      { id: c0.id || c0.url, type: 'From your ride', genre: '', mins: null,
        title: c0.t, url: c0.url, f: c0.f || '', wc: 0, call: 'FIC', fromRide: true },
      introCards[0],
      introCards[1],
    ];
  } else {
    cardData = introCards.slice(0, 3);
  }

  // ── Build 3 radio cards ──────────────────────────────────────────────────────
  var cardsEl    = document.getElementById('ni-cards');
  var selectedIdx = 0;
  var chosenCard  = cardData[0] || null;

  function setSelected(idx) {
    selectedIdx = idx;
    chosenCard  = cardData[idx];
    var cards = cardsEl ? Array.from(cardsEl.querySelectorAll('.ni-card')) : [];
    cards.forEach(function (c, i) {
      c.setAttribute('aria-checked', i === idx ? 'true' : 'false');
      c.tabIndex = i === idx ? 0 : -1;
    });
  }

  if (cardsEl && cardData.length > 0) {
    cardData.forEach(function (card, idx) {
      var div = document.createElement('div');
      div.className = 'ni-card';
      div.setAttribute('role', 'radio');
      div.setAttribute('aria-checked', idx === 0 ? 'true' : 'false');
      div.tabIndex = idx === 0 ? 0 : -1;

      // Type line
      var typeLine = '';
      if (card.fromRide) {
        typeLine = 'From your ride';
      } else {
        typeLine = card.type || 'Story';
        if (card.genre) typeLine += ' · ' + card.genre;
        if (card.mins)  typeLine += ' · ' + card.mins + ' min read';
      }

      var typeP = document.createElement('p');
      typeP.className = 'ni-card-type';
      typeP.textContent = typeLine;

      var titleP = document.createElement('p');
      titleP.className = 'ni-card-title';
      titleP.textContent = card.title;

      div.appendChild(typeP);
      div.appendChild(titleP);

      div.addEventListener('click', function () {
        setSelected(idx);
      });

      div.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          setSelected(idx);
          return;
        }
        var len = cardData.length;
        if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
          e.preventDefault();
          var next = (idx + 1) % len;
          setSelected(next);
          cardsEl.querySelectorAll('.ni-card')[next].focus();
        }
        if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
          e.preventDefault();
          var prev = (idx - 1 + len) % len;
          setSelected(prev);
          cardsEl.querySelectorAll('.ni-card')[prev].focus();
        }
      });

      cardsEl.appendChild(div);
    });
  }

  // ── Fade-in sequence ─────────────────────────────────────────────────────────
  var enterBtn  = document.getElementById('ni-enter');
  var rainBtn   = document.getElementById('ni-rain');
  var reduced   = window.matchMedia('(prefers-reduced-motion:reduce)').matches;

  var fadeEls = [
    document.querySelector('.nook-intro .ni-eyebrow'),
  ].concat(
    Array.from(document.querySelectorAll('.nook-intro .ni-line')),
    [
      document.querySelector('.nook-intro .ni-pick-label'),
      cardsEl,
      enterBtn,
      document.querySelector('.nook-intro .ni-divider'),
      rainBtn,
      document.querySelector('.nook-intro .ni-rain-note'),
    ]
  ).filter(Boolean);

  if (reduced) {
    fadeEls.forEach(function (el) { el.style.opacity = '1'; });
    // Focus first card immediately
    var firstCard = cardsEl ? cardsEl.querySelector('.ni-card') : null;
    if (firstCard) firstCard.focus();
    else if (enterBtn) enterBtn.focus();
  } else {
    fadeEls.forEach(function (el) {
      el.style.transition = 'opacity 600ms';
    });
    fadeEls.forEach(function (el, i) {
      setTimeout(function () {
        el.style.opacity = '1';
        // Focus first card when cards fade in
        if (el === cardsEl) {
          var fc = cardsEl.querySelector('.ni-card');
          if (fc) fc.focus();
        }
      }, 200 + i * 400);
    });
  }

  // ── Back logic (history.back if came from same site, else go home) ───────────
  function goBack() {
    var ref = document.referrer;
    if (ref && ref.startsWith(location.origin + '/')) {
      history.back();
    } else {
      location.href = '/';
    }
  }

  var backBtn = document.getElementById('ni-back');
  if (backBtn) backBtn.addEventListener('click', goBack);

  // ── Escape = back (NOT enter) ────────────────────────────────────────────────
  document.addEventListener('keydown', function kd(e) {
    if (e.key === 'Escape') {
      document.removeEventListener('keydown', kd);
      goBack();
    }
  });

  // ── Enter / rain-mode handlers ───────────────────────────────────────────────
  var entered       = false;
  var rainOnlyActive = false;
  function enterNook() {
    if (entered || rainOnlyActive) return;
    entered = true;

    // Restore nook content accessibility
    if (nookScene) { nookScene.removeAttribute('aria-hidden'); nookScene.inert = false; }
    if (nookTabs)  { nookTabs.removeAttribute('aria-hidden');  nookTabs.inert  = false; }
    if (nookToast) { nookToast.removeAttribute('aria-hidden'); nookToast.inert = false; }

    overlay.style.transition = 'opacity 350ms';
    overlay.style.opacity = '0';

    setTimeout(function () {
      overlay.remove();
      // Switch to chosen piece if different from the server-rendered pick
      if (chosenCard && (!initBook || chosenCard.url !== initBook.url)) {
        var full = eligible.find(function (e) { return e.url === chosenCard.url; });
        var book = full || {
          id:         chosenCard.id || chosenCard.url,
          t:          chosenCard.title,
          url:        chosenCard.url,
          f:          chosenCard.f || '',
          call:       chosenCard.call || 'FIC',
          wc:         chosenCard.wc || 0,
          excerpt:    '',
          readOnSite: chosenCard.readOnSite || false,
        };
        document.dispatchEvent(new CustomEvent('nook-pick', { detail: { book: book } }));
      }
    }, 360);
  }

  if (enterBtn) enterBtn.addEventListener('click', enterNook);

  // ── Rain-only mode ───────────────────────────────────────────────────────────
  function enterRainMode() {
    if (entered || rainOnlyActive) return;
    rainOnlyActive = true;

    if (nookScene) { nookScene.removeAttribute('aria-hidden'); nookScene.inert = false; }
    if (nookTabs)  { nookTabs.removeAttribute('aria-hidden');  nookTabs.inert  = false; }
    if (nookToast) { nookToast.removeAttribute('aria-hidden'); nookToast.inert = false; }

    overlay.style.transition = 'opacity 350ms';
    overlay.style.opacity = '0';
    setTimeout(function () { overlay.hidden = true; }, 360);

    var nookEl = document.querySelector('[data-nook]');
    if (nookEl) nookEl.setAttribute('data-rain-only', '');

    document.addEventListener('keydown', function rainEsc(e) {
      if (e.key === 'Escape') {
        document.removeEventListener('keydown', rainEsc);
        returnToIntro();
      }
    });
  }

  function returnToIntro() {
    if (!rainOnlyActive) return;
    rainOnlyActive = false;

    var nookEl = document.querySelector('[data-nook]');
    if (nookEl) nookEl.removeAttribute('data-rain-only');

    overlay.hidden = false;
    overlay.style.opacity = '0';
    requestAnimationFrame(function () {
      overlay.style.transition = 'opacity 350ms';
      overlay.style.opacity = '1';
    });

    if (nookScene) { nookScene.setAttribute('aria-hidden', 'true'); nookScene.inert = true; }
    if (nookTabs)  { nookTabs.setAttribute('aria-hidden', 'true');  nookTabs.inert  = true; }
    if (nookToast) { nookToast.setAttribute('aria-hidden', 'true'); nookToast.inert = true; }
  }

  if (rainBtn) rainBtn.addEventListener('click', enterRainMode);

  // Intercept the nook leave button while in rain-only mode (listener added before nook.js)
  var leaveBtn = document.getElementById('nook-leave');
  if (leaveBtn) {
    leaveBtn.addEventListener('click', function (e) {
      if (rainOnlyActive) {
        e.stopImmediatePropagation();
        returnToIntro();
      }
    });
  }
})();
