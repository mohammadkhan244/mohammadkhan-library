/* Shared inline reader — stories and newsletter posts.
   Loaded on Library, Nook, Train, and Home pages (NOT Lab).
   window.Reader.open(item)  — open the panel
   window.Reader.close()     — close the panel
   .read-inline buttons are handled via event delegation.
   item shape:
     { t, meta, nid?, type?:'story'|'post', url?, body?, img? }
   If body is provided: use it directly (no API fetch).
   If nid+type are provided: fetch from /api/read.
*/
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };

  var readerOpen       = false;
  var readerFocusBefore = null;

  /* ── Helpers ── */
  function esc(s) {
    return String(s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function findToast() {
    return $('reader-toast') || $('toast') || $('nook-toast');
  }

  var _tt;
  function toast(m) {
    var t = findToast();
    if (!t) return;
    t.textContent = m;
    t.classList.add('on');
    clearTimeout(_tt);
    _tt = setTimeout(function () { t.classList.remove('on'); }, 1800);
  }

  /* ── Body renderer — same logic as lab.js, never innerHTML with user content ── */
  function renderBodyNodes(nodes, container) {
    container.innerHTML = '';
    if (!nodes || !nodes.length) return;
    for (var i = 0; i < nodes.length; i++) {
      var node = nodes[i];
      var el;
      if      (node.t === 'h1')              el = document.createElement('h2');
      else if (node.t === 'h2')              el = document.createElement('h3');
      else if (node.t === 'h3')              el = document.createElement('h4');
      else if (node.t === 'li' || node.t === 'oli') el = document.createElement('li');
      else if (node.t === 'q')              el = document.createElement('blockquote');
      else                                   el = document.createElement('p');

      var runs = node.runs || [];
      for (var j = 0; j < runs.length; j++) {
        var run = runs[j];
        if (run.href) {
          var a = document.createElement('a');
          a.href = run.href;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          a.textContent = run.text;
          var sr = document.createElement('span');
          sr.className = 'sr-only';
          sr.textContent = ' (opens in a new tab)';
          a.appendChild(sr);
          el.appendChild(a);
        } else {
          el.appendChild(document.createTextNode(run.text));
        }
      }
      container.appendChild(el);
    }
  }

  /* ── API fetch ── */
  function fetchBody(nid, type) {
    return fetch('/api/read?nid=' + encodeURIComponent(nid) + '&type=' + encodeURIComponent(type))
      .then(function (res) {
        if (!res.ok) throw new Error('status ' + res.status);
        return res.json();
      });
  }

  /* ── Open ── */
  function openReader(item, pushState) {
    if (!item) return;
    readerFocusBefore = document.activeElement;
    readerOpen = true;

    /* Push history entry for Back-to-close */
    if (pushState !== false && item.nid) {
      var sp = new URLSearchParams(location.search);
      sp.set('open', item.nid);
      history.pushState({ open: item.nid }, '', '?' + sp.toString() + (location.hash || ''));
    }

    /* Image */
    var imgWrap = $('reader-img-wrap');
    if (imgWrap) {
      imgWrap.innerHTML = '';
      if (item.img) {
        var img = document.createElement('img');
        img.src = item.img;
        img.alt = '';
        img.className = 'reader-img';
        img.onerror = function () { imgWrap.hidden = true; };
        imgWrap.hidden = false;
        imgWrap.appendChild(img);
      } else {
        imgWrap.hidden = true;
      }
    }

    /* Title and meta */
    var titleEl = $('reader-title');
    if (titleEl) titleEl.textContent = item.t || '';
    var metaEl = $('reader-meta');
    if (metaEl) metaEl.textContent = item.meta || '';

    /* Body: show loading placeholder, then fill in */
    var bodyEl = $('reader-body');
    if (bodyEl) {
      if (item.body && item.body.length) {
        renderBodyNodes(item.body, bodyEl);
      } else if (item.nid && item.type) {
        bodyEl.innerHTML = '<p class="reader-loading">Loading…</p>';
      } else {
        bodyEl.innerHTML = '';
        if (item.one) {
          var p = document.createElement('p');
          p.className = 'reader-oneliner';
          p.textContent = item.one;
          bodyEl.appendChild(p);
        }
      }
    }

    /* Actions */
    var actionsEl = $('reader-actions');
    if (actionsEl) {
      actionsEl.innerHTML = '';

      /* Copy link copies the external canonical URL */
      var copyBtn = document.createElement('button');
      copyBtn.className = 'sh reader-copy-btn';
      copyBtn.textContent = 'Copy link';
      var copyUrl = item.url || location.href;
      copyBtn.onclick = function () {
        navigator.clipboard.writeText(copyUrl)
          .then(function () { toast('Link copied — send it to someone'); })
          .catch(function () { toast(copyUrl); });
      };
      actionsEl.appendChild(copyBtn);
    }

    /* Next question block */
    var nqEl = $('reader-nq');
    if (nqEl) {
      var nq = item.nextQuestion || '';
      if (nq) {
        var nqLbl = document.createElement('p');
        nqLbl.className = 'reader-nq-lbl';
        nqLbl.textContent = 'A QUESTION TO TAKE WITH YOU';
        var nqQ = document.createElement('p');
        nqQ.className = 'reader-nq-q';
        nqQ.textContent = nq;
        nqEl.innerHTML = '';
        nqEl.appendChild(nqLbl);
        nqEl.appendChild(nqQ);
        nqEl.hidden = false;
      } else {
        nqEl.innerHTML = '';
        nqEl.hidden = true;
      }
    }

    /* Fallback helper: adds external-link button to actionsEl when body can't render */
    function addFallbackLink() {
      if (!actionsEl || !item.url) return;
      var already = actionsEl.querySelector('.reader-btn--secondary');
      if (already) return;
      var srcLabel = item.type === 'post' ? 'Read the original on Substack' : 'Open in Notion';
      var srcBtn = document.createElement('a');
      srcBtn.href = item.url;
      srcBtn.target = '_blank';
      srcBtn.rel = 'noopener noreferrer';
      srcBtn.className = 'reader-btn reader-btn--secondary';
      srcBtn.textContent = srcLabel;
      var srcSr = document.createElement('span');
      srcSr.className = 'sr-only';
      srcSr.textContent = ' (opens in a new tab)';
      srcBtn.appendChild(srcSr);
      actionsEl.insertBefore(srcBtn, actionsEl.firstChild);
    }

    /* Show panel */
    var panel = $('reader-panel');
    if (!panel) return;
    panel.hidden = false;
    document.body.style.overflow = 'hidden';
    setTimeout(function () {
      panel.classList.add('reader-panel--open');
      var closeBtn = $('reader-close');
      if (closeBtn) closeBtn.focus();
    }, 10);

    /* Fetch body async if needed */
    if (bodyEl && !(item.body && item.body.length) && item.nid && item.type) {
      fetchBody(item.nid, item.type)
        .then(function (data) {
          if (!readerOpen) return;
          if (data.fallback || !data.body || !data.body.length) {
            bodyEl.innerHTML = '';
            var fallP = document.createElement('p');
            fallP.textContent = 'Full text not available inline.';
            bodyEl.appendChild(fallP);
            addFallbackLink();
          } else {
            renderBodyNodes(data.body, bodyEl);
          }
        })
        .catch(function () {
          if (!readerOpen) return;
          bodyEl.innerHTML = '';
          var errP = document.createElement('p');
          errP.textContent = 'Could not load. ';
          bodyEl.appendChild(errP);
          addFallbackLink();
        });
    }
  }

  /* ── Close ── */
  function closeReader(opts) {
    if (!readerOpen) return;
    readerOpen = false;
    var panel = $('reader-panel');
    if (panel) panel.classList.remove('reader-panel--open');
    document.body.style.overflow = '';

    if (opts && opts.popHistory) {
      history.back();
    } else {
      var sp = new URLSearchParams(location.search);
      sp.delete('open');
      var qs = sp.toString();
      history.replaceState(null, '', location.pathname + (qs ? '?' + qs : '') + (location.hash || ''));
    }

    setTimeout(function () {
      if (panel) panel.hidden = true;
      if (readerFocusBefore) {
        try { readerFocusBefore.focus(); } catch (e) {}
      }
    }, 200);
  }

  /* ── Keyboard ── */
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && readerOpen) closeReader({ popHistory: true });
  });

  /* ── Backdrop and close button (wait for DOM ready) ── */
  document.addEventListener('DOMContentLoaded', function () {
    var backdrop  = $('reader-backdrop');
    var closeBtn  = $('reader-close');
    if (backdrop) backdrop.addEventListener('click', function () {
      if (readerOpen) closeReader({ popHistory: true });
    });
    if (closeBtn) closeBtn.addEventListener('click', function () {
      closeReader({ popHistory: true });
    });
  });

  /* Attach immediately too in case DOMContentLoaded already fired */
  (function attachNow() {
    var backdrop = $('reader-backdrop');
    var closeBtn = $('reader-close');
    if (backdrop && !backdrop._readerBound) {
      backdrop._readerBound = true;
      backdrop.addEventListener('click', function () {
        if (readerOpen) closeReader({ popHistory: true });
      });
    }
    if (closeBtn && !closeBtn._readerBound) {
      closeBtn._readerBound = true;
      closeBtn.addEventListener('click', function () {
        closeReader({ popHistory: true });
      });
    }
  })();

  /* ── popstate — Back button closes reader ── */
  window.addEventListener('popstate', function () {
    var sp = new URLSearchParams(location.search);
    if (!sp.get('open') && readerOpen) {
      /* Back was pressed past the ?open= entry — close without another history.back() */
      readerOpen = false;
      var panel = $('reader-panel');
      if (panel) panel.classList.remove('reader-panel--open');
      document.body.style.overflow = '';
      setTimeout(function () {
        if (panel) panel.hidden = true;
        if (readerFocusBefore) {
          try { readerFocusBefore.focus(); } catch (e) {}
        }
      }, 200);
    }
  });

  /* ── Event delegation for .read-inline buttons ── */
  document.addEventListener('click', function (e) {
    var btn = e.target.closest('.read-inline');
    if (!btn) return;
    e.preventDefault();
    var d = btn.dataset;
    openReader({
      nid:  d.nid  || '',
      type: d.type || 'story',
      t:    d.t    || '',
      meta: d.meta || '',
      url:  d.url  || '',
    }, true);
  });

  /* ── Public API ── */
  window.Reader = {
    open:  function (item) { openReader(item, true); },
    close: function ()     { closeReader({}); },
  };

})();
