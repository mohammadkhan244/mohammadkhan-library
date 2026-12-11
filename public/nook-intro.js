/* Nook intro overlay — runs before nook.js; fades in copy, then hands off chosen piece */
(function () {
  'use strict';

  var overlay = document.getElementById('nook-intro');
  if (!overlay) return;

  // ── Strip stray ?tab= forwarded by the /library redirect ────────
  if (new URLSearchParams(location.search).has('tab')) {
    history.replaceState({}, '', location.pathname + (location.hash || ''));
  }

  // ── Skip conditions ──────────────────────────────────────────────
  var params = new URLSearchParams(location.search);
  if (params.get('enter') === '1') { overlay.remove(); return; }
  try { if (sessionStorage.getItem('nook-intro-seen')) { overlay.remove(); return; } } catch (e) {}

  // ── Read data ────────────────────────────────────────────────────
  var D = {};
  try { D = JSON.parse(document.getElementById('nook-data').textContent); } catch (e) {}
  var eligible = D.eligible || [];
  var initBook = D.initBook || null;

  var carriage = [];
  try { carriage = JSON.parse(sessionStorage.getItem('nook-carriage') || '[]'); } catch (e) {}

  // ── Build suggestion area ────────────────────────────────────────
  var suggEl = document.getElementById('ni-suggestion');
  var chosenPiece = null;

  if (suggEl) {
    if (carriage.length > 0) {
      var prompt = document.createElement('p');
      prompt.className = 'ni-prompt';
      prompt.textContent = 'Start with a piece you picked up:';

      var chipsEl = document.createElement('div');
      chipsEl.className = 'ni-chips';

      carriage.forEach(function (item, idx) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'ni-chip' + (idx === 0 ? ' ni-chip--active' : '');
        btn.textContent = item.t;
        btn.addEventListener('click', function () {
          chipsEl.querySelectorAll('.ni-chip').forEach(function (c) { c.classList.remove('ni-chip--active'); });
          btn.classList.add('ni-chip--active');
          chosenPiece = item;
        });
        chipsEl.appendChild(btn);
        if (idx === 0) chosenPiece = item;
      });

      suggEl.appendChild(prompt);
      suggEl.appendChild(chipsEl);
    } else if (initBook) {
      var prompt2 = document.createElement('p');
      prompt2.className = 'ni-prompt';
      prompt2.textContent = 'Start with this one:';

      var titleEl = document.createElement('p');
      titleEl.className = 'ni-suggestion-title';
      titleEl.textContent = initBook.t;

      suggEl.appendChild(prompt2);
      suggEl.appendChild(titleEl);
    }
  }

  // ── Fade-in sequence ─────────────────────────────────────────────
  var enterBtn = document.getElementById('ni-enter');
  var reduced = window.matchMedia('(prefers-reduced-motion:reduce)').matches;

  var fadeEls = [
    document.querySelector('.nook-intro .ni-eyebrow'),
  ].concat(
    Array.from(document.querySelectorAll('.nook-intro .ni-line')),
    [suggEl, enterBtn]
  ).filter(Boolean);

  if (reduced) {
    fadeEls.forEach(function (el) { el.style.opacity = '1'; });
    if (enterBtn) enterBtn.focus();
  } else {
    fadeEls.forEach(function (el) {
      el.style.transition = 'opacity 600ms';
    });
    fadeEls.forEach(function (el, i) {
      setTimeout(function () {
        el.style.opacity = '1';
        if (el === enterBtn) el.focus();
      }, 200 + i * 400);
    });
  }

  // ── Enter handler ────────────────────────────────────────────────
  var entered = false;
  function enterNook() {
    if (entered) return;
    entered = true;
    try { sessionStorage.setItem('nook-intro-seen', '1'); } catch (e) {}

    overlay.style.transition = 'opacity 350ms';
    overlay.style.opacity = '0';

    setTimeout(function () {
      overlay.remove();
      // Switch to chosen piece if different from the server pick
      if (chosenPiece && (!initBook || chosenPiece.url !== initBook.url)) {
        var full = eligible.find(function (e) { return e.url === chosenPiece.url; });
        var book = full || { id: chosenPiece.id || chosenPiece.url, t: chosenPiece.t, url: chosenPiece.url, f: '', wc: 0, excerpt: '' };
        document.dispatchEvent(new CustomEvent('nook-pick', { detail: { book: book } }));
      }
    }, 360);
  }

  if (enterBtn) enterBtn.addEventListener('click', enterNook);

  document.addEventListener('keydown', function kd(e) {
    if (e.key === 'Escape') { document.removeEventListener('keydown', kd); enterNook(); }
  });
})();
