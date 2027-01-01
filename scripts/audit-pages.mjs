#!/usr/bin/env node
/**
 * scripts/audit-pages.mjs
 * Playwright visual audit: overflow, tap targets, clipped text, console errors,
 * images without alt, and content hidden behind the bottom tab bar.
 *
 * Usage:
 *   npm run audit                      (expects server on localhost:3000)
 *   npm run audit -- --url=http://localhost:3001
 *
 * Writes audit-report.md at the project root.
 * Screenshots go to /audit/ (gitignored).
 * Exits non-zero when any findings are recorded.
 */
import { chromium } from '@playwright/test';
import { writeFileSync, mkdirSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT       = join(__dirname, '..');
const AUDIT_DIR  = join(ROOT, 'audit');

const BASE_URL = process.argv.find(a => a.startsWith('--url='))?.slice(6) ?? 'http://localhost:3000';
const LABEL    = process.argv.find(a => a.startsWith('--label='))?.slice(8) ?? 'report';

const ROUTES = ['/', '/train', '/library', '/lab', '/nook', '/work'];

const VIEWPORTS = [
  { name: '390',  width: 390,  height: 844 },
  { name: '1280', width: 1280, height: 800 },
];

const THEMES = ['light', 'dark'];

mkdirSync(AUDIT_DIR, { recursive: true });

/** @type {Array<{route:string, viewport:string, theme:string, type:string, detail:string}>} */
const findings = [];

function flag(route, viewport, theme, type, detail) {
  findings.push({ route, viewport, theme, type, detail });
}

// ── Per-stop ride audit: visual checks run inside a live ride page ────────────
async function rideStopAudit(page) {
  return page.evaluate(() => {
    const issues = [];
    function parseRgb(c) {
      if (!c || c === 'transparent') return null;
      const m = c.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
      if (!m) return null;
      const a = m[4] !== undefined ? +m[4] : 1;
      if (a < 0.05) return null;
      return { r: +m[1], g: +m[2], b: +m[3], a };
    }
    function lum({ r, g, b }) {
      return [r, g, b].reduce((acc, v, i) => {
        const s = v / 255;
        const ch = s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
        return acc + [0.2126, 0.7152, 0.0722][i] * ch;
      }, 0);
    }
    function cr(c1, c2) {
      const l1 = lum(c1), l2 = lum(c2);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    }
    function effectiveBg(el) {
      let node = el;
      while (node && node !== document.documentElement) {
        const bg = parseRgb(getComputedStyle(node).backgroundColor);
        if (bg && bg.a >= 0.9) return bg;
        node = node.parentElement;
      }
      return parseRgb(getComputedStyle(document.body).backgroundColor);
    }
    // LOW_CONTRAST
    const lcExcept = el => el.matches('.nook-spine-title') || el.closest('.nook-spine-title') || el.closest('[aria-hidden="true"]') || el.closest('.sr-only') || el.closest('svg');
    let lcCount = 0;
    for (const el of document.querySelectorAll('*')) {
      if (lcCount >= 5) break;
      if (lcExcept(el)) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.1) continue;
      const hasText = Array.from(el.childNodes).some(n => n.nodeType === 3 && (n.textContent || '').trim());
      if (!hasText) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const fg = parseRgb(cs.color);
      if (!fg) continue;
      const bg = effectiveBg(el);
      if (!bg) continue;
      const fs = parseFloat(cs.fontSize), bold = parseInt(cs.fontWeight) >= 700;
      const isLarge = fs >= 24 || (fs >= 18.67 && bold);
      const threshold = isLarge ? 3.0 : 4.5;
      const ratio = cr(fg, bg);
      if (ratio < threshold) {
        issues.push({ type: 'LOW_CONTRAST', detail: `${Math.round(ratio * 100) / 100}:1 (need ${threshold}:1) ${Math.round(fs)}px <${el.tagName} class="${(el.className + '').trim().slice(0, 50)}"> "${(el.textContent || '').trim().slice(0, 60)}"` });
        lcCount++;
      }
    }
    // TEXT_TOO_SMALL
    const ttsExcept = el => el.matches('.flap-ch') || el.closest('.flap-ch') || el.matches('.nook-spine-title') || el.closest('.nook-spine-title');
    let ttsCount = 0;
    for (const el of document.querySelectorAll('*')) {
      if (ttsCount >= 5) break;
      if (el.closest('[aria-hidden="true"]') || el.closest('svg') || el.closest('.sr-only')) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      const hasText = Array.from(el.childNodes).some(n => n.nodeType === 3 && (n.textContent || '').trim());
      if (!hasText || ttsExcept(el)) continue;
      const fs = parseFloat(cs.fontSize);
      if (fs < 13) {
        const r = el.getBoundingClientRect();
        if (r.width === 0 && r.height === 0) continue;
        issues.push({ type: 'TEXT_TOO_SMALL', detail: `${Math.round(fs * 10) / 10}px <${el.tagName} class="${(el.className + '').trim().slice(0, 50)}"> "${(el.textContent || '').trim().slice(0, 60)}"` });
        ttsCount++;
      }
    }
    // SENTENCE_TOO_SMALL
    let stsCount = 0;
    for (const el of document.querySelectorAll('*')) {
      if (stsCount >= 5) break;
      if (el.closest('.depart-board') || el.closest('.depart-timetable') || el.closest('[aria-hidden="true"]') || el.closest('svg')) continue;
      // metadata labels and notification chips are not prose sentences
      if (el.closest('.stop-meta-new') || el.classList.contains('stop-meta-new')) continue;
      if (el.closest('.match-banner') || el.classList.contains('match-banner')) continue;
      if (el.closest('.cp-src')) continue; // bridge link in carriage panel sidebar — not prose
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      const directText = Array.from(el.childNodes).filter(n => n.nodeType === 3).map(n => n.textContent || '').join(' ').trim();
      const words = directText.split(/\s+/).filter(Boolean).length;
      if (words < 8) continue;
      const fs = parseFloat(cs.fontSize);
      if (fs < 16) {
        issues.push({ type: 'SENTENCE_TOO_SMALL', detail: `${Math.round(fs * 10) / 10}px ${words}w <${el.tagName} class="${(el.className + '').trim().slice(0, 50)}"> "${directText.slice(0, 80)}"` });
        stsCount++;
      }
    }
    // MULTIPLE_PRIMARY (including <a> styled as buttons)
    const parseRgb2 = c => {
      if (!c || c === 'transparent') return null;
      const m = c.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
      if (!m || +(m[4] ?? 1) < 0.1) return null;
      return { r: +m[1], g: +m[2], b: +m[3] };
    };
    const eqBg2 = (a, b) => a && b && a.r === b.r && a.g === b.g && a.b === b.b;
    const pageBg2 = parseRgb2(getComputedStyle(document.body).backgroundColor);
    const primVisible = [];
    for (const el of document.querySelectorAll('button, a, [role="button"], input[type="submit"], input[type="button"]')) {
      if (el.closest('[aria-hidden="true"]') || el.closest('[hidden]')) continue;
      if (el.hasAttribute('aria-pressed') || el.hasAttribute('aria-selected')) continue;
      // route dots are decorative navigation indicators, not CTA buttons
      if (el.classList.contains('rd-dot')) continue;
      // active tab bar links use filled bg as current-page indicator, not a CTA
      if (el.closest('.train-tabs') || el.closest('.train-nav') || el.closest('.fd-tabs')) continue;
      // welcome overlay is a full-screen mode, not a competing CTA context
      if (el.closest('.welcome-overlay')) continue;
      // picked state buttons show selection state, not a primary action
      if (el.hasAttribute('data-picked') || el.classList.contains('picked')) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') continue;
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0 || r.top >= window.innerHeight || r.bottom <= 0) continue;
      const bg = parseRgb2(cs.backgroundColor);
      if (!bg || eqBg2(bg, pageBg2)) continue;
      primVisible.push({ cls: (el.className + '').trim().slice(0, 60), text: (el.textContent || '').trim().slice(0, 60) });
    }
    if (primVisible.length > 1) {
      issues.push({ type: 'MULTIPLE_PRIMARY', detail: `${primVisible.length} filled buttons visible: ${primVisible.map(b => `"${b.text}"(${b.cls})`).join(', ')}` });
    }
    return issues;
  });
}

// ── Connectivity check ────────────────────────────────────────────────────────
async function checkServer() {
  try {
    const r = await fetch(BASE_URL, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
  } catch (e) {
    console.error(`\n✗ Cannot reach ${BASE_URL}: ${e.message}`);
    console.error('  Start the dev server first: npm run dev\n');
    process.exit(2);
  }
}

// ── Per-page checks ───────────────────────────────────────────────────────────
async function checkPage(page, route, viewport, theme, screenshotName) {
  const consoleErrors = [];
  const pageErrors    = [];
  page.on('console', msg => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });
  page.on('pageerror', err => pageErrors.push(err.message));

  try {
    await page.goto(BASE_URL + route, { waitUntil: 'networkidle', timeout: 30_000 });
  } catch {
    await page.goto(BASE_URL + route, { waitUntil: 'domcontentloaded', timeout: 30_000 });
  }
  await page.waitForTimeout(600);

  // ── 1. Horizontal overflow ──────────────────────────────────────────────────
  const { scrollW, clientW } = await page.evaluate(() => ({
    scrollW:  document.documentElement.scrollWidth,
    clientW:  document.documentElement.clientWidth,
  }));
  // Only flag when the page can actually be scrolled horizontally (body{overflow-x:hidden}
  // prevents user-visible scroll but scrollWidth may still report larger value).
  if (scrollW > clientW + 2) {
    const { canScroll, culprit } = await page.evaluate(() => {
      const before = document.documentElement.scrollLeft;
      document.documentElement.scrollLeft = 10;
      const canScroll = document.documentElement.scrollLeft > 0;
      document.documentElement.scrollLeft = before;

      // Find element whose right edge truly exceeds the viewport.
      const vw = window.innerWidth;
      let worst = null, worstOver = 0;
      for (const el of document.querySelectorAll('*')) {
        const r = el.getBoundingClientRect();
        const over = r.right - vw;
        if (over > worstOver) { worstOver = over; worst = el; }
      }
      let culprit = 'unknown';
      if (worst) {
        const tag = worst.tagName.toLowerCase();
        const id  = worst.id ? '#' + worst.id : '';
        const cls = worst.className && typeof worst.className === 'string'
          ? '.' + worst.className.trim().split(/\s+/).slice(0, 2).join('.') : '';
        culprit = `${tag}${id}${cls} right=${Math.round(worst.getBoundingClientRect().right)}px`;
      }
      return { canScroll, culprit };
    });
    if (canScroll) {
      flag(route, viewport, theme, 'OVERFLOW',
        `scrollWidth ${scrollW}px > clientWidth ${clientW}px (+${scrollW - clientW}px) — culprit: ${culprit}`);
    }
    // else: phantom overflow (body{overflow-x:hidden} prevents actual scroll)
  }

  // ── 2. Tap targets < 44px ───────────────────────────────────────────────────
  // Skip elements that have a ::after pseudo with content (expanded hit area).
  const smallTargets = await page.evaluate(() => {
    const sel = 'a[href], button, [role="button"], input:not([type="hidden"]), select, textarea, label[for]';
    const results = [];
    for (const el of document.querySelectorAll(sel)) {
      if (el.closest('[aria-hidden="true"]')) continue;
      if (el.classList.contains('sr-only')) continue;
      // Tracker heatmap cells are intentionally 2×2px — skip them
      if (el.closest('#grid')) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      if (r.height >= 44 || r.width >= 44) continue; // passes on at least one axis

      // If ::after has content (empty-string content is a hit-area extension), skip.
      const afterContent = getComputedStyle(el, '::after').content;
      if (afterContent && afterContent !== 'none') continue;

      const label = (el.getAttribute('aria-label') || el.textContent || el.getAttribute('value') || '').trim().slice(0, 60);
      results.push({
        tag: el.tagName,
        label,
        w: Math.round(r.width),
        h: Math.round(r.height),
        top: Math.round(r.top + window.scrollY),
      });
    }
    return results;
  });
  for (const t of smallTargets) {
    flag(route, viewport, theme, 'TAP_TARGET',
      `<${t.tag}> "${t.label}" rendered ${t.w}×${t.h}px`);
  }

  // ── 3. Text-overflow ellipsis actually firing ───────────────────────────────
  const truncated = await page.evaluate(() => {
    const results = [];
    for (const el of document.querySelectorAll('*')) {
      const cs = getComputedStyle(el);
      if (cs.textOverflow !== 'ellipsis') continue;
      if (cs.overflow === 'hidden' || cs.overflowX === 'hidden') {
        if (el.scrollWidth > el.clientWidth + 2) {
          results.push({
            tag: el.tagName,
            cls: (el.className + '').slice(0, 60),
            text: (el.textContent || '').trim().slice(0, 80),
          });
        }
      }
    }
    return results.slice(0, 15);
  });
  for (const c of truncated) {
    flag(route, viewport, theme, 'CLIPPED_TEXT',
      `<${c.tag} class="${c.cls}"> "${c.text}"`);
  }

  // ── 4. Images without alt ───────────────────────────────────────────────────
  const noAlt = await page.evaluate(() =>
    Array.from(document.querySelectorAll('img:not([alt])'))
      .filter(img => { const r = img.getBoundingClientRect(); return r.width > 0 && r.height > 0; })
      .map(img => img.getAttribute('src')?.slice(0, 100) ?? '(no src)')
  );
  for (const src of noAlt) {
    flag(route, viewport, theme, 'IMG_NO_ALT', `src="${src}"`);
  }

  // ── 5. Console errors ───────────────────────────────────────────────────────
  const allErrors = [...consoleErrors, ...pageErrors];
  if (allErrors.length) {
    const preview = allErrors.slice(0, 3).join(' | ').slice(0, 200);
    flag(route, viewport, theme, 'CONSOLE_ERROR',
      `${allErrors.length} error(s): ${preview}`);
  }

  // ── 6. Bottom tab bar overlapping content ───────────────────────────────────
  const tabOverlap = await page.evaluate(() => {
    const tabBar = document.querySelector('.train-tabs, .fd-tabs');
    if (!tabBar) return null;
    if (getComputedStyle(tabBar).display === 'none') return null;

    // Scroll to very bottom synchronously, then check the region just above the tab bar.
    window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' });
    const tabRect = tabBar.getBoundingClientRect();

    const sel = 'a[href], button, [role="button"], input:not([type="hidden"])';
    const hidden = [];
    for (const el of document.querySelectorAll(sel)) {
      if (tabBar.contains(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      const cs = getComputedStyle(el);
      if (cs.position === 'fixed' || cs.position === 'sticky') continue;
      // overlaps with the tab bar region
      if (r.top < tabRect.bottom && r.bottom > tabRect.top) {
        hidden.push((el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 60));
      }
    }
    return hidden.length ? { tabTop: Math.round(tabRect.top), items: hidden.slice(0, 5) } : null;
  });
  if (tabOverlap) {
    flag(route, viewport, theme, 'TAB_OVERLAP',
      `${tabOverlap.items.length} element(s) hidden behind tab bar at y=${tabOverlap.tabTop}px: ${tabOverlap.items.join(', ')}`);
  }

  // ── 7. Active-tab pill: tab matching current URL must have aria-current ────────
  const activePill = await page.evaluate(() => {
    const tabs = document.querySelector('.train-tabs, .fd-tabs');
    if (!tabs) return null;
    if (getComputedStyle(tabs).display === 'none') return null;
    const links = [...tabs.querySelectorAll('a[href]')];
    const path  = location.pathname;
    // Find the link whose href matches the current page path
    const match = links.find(a => a.getAttribute('href') === path);
    if (!match) return null; // current page not in tab bar — no requirement
    if (!match.hasAttribute('aria-current')) {
      return { missing: true, href: match.getAttribute('href') };
    }
    const r    = match.getBoundingClientRect();
    const tabR = tabs.getBoundingClientRect();
    if (r.top < tabR.top - 4 || r.bottom > tabR.bottom + 4) {
      return { mispositioned: true, detail: `active tab (${path}) rect (${Math.round(r.top)}–${Math.round(r.bottom)}) vs tabs bar (${Math.round(tabR.top)}–${Math.round(tabR.bottom)})` };
    }
    return null;
  });
  if (activePill?.missing)        flag(route, viewport, theme, 'PILL_MISSING', `a[href="${activePill.href}"] in tabs has no aria-current`);
  if (activePill?.mispositioned)  flag(route, viewport, theme, 'PILL_MISPOSITIONED', activePill.detail);

  // ── 8. Chart/card child overflow (child.right > parent.right) ───────────────
  const childOverflows = await page.evaluate(() => {
    const results = [];
    for (const c of document.querySelectorAll('.chart, .card')) {
      const cr = c.getBoundingClientRect();
      for (const child of c.children) {
        const childR = child.getBoundingClientRect();
        if (childR.right > cr.right + 2) {
          results.push({
            tag: child.tagName,
            cls: (child.className + '').trim().slice(0, 60),
            over: Math.round(childR.right - cr.right),
          });
        }
      }
    }
    return results.slice(0, 8);
  });
  for (const f of childOverflows) {
    flag(route, viewport, theme, 'CHILD_OVERFLOW',
      `<${f.tag} class="${f.cls}"> extends ${f.over}px past parent right edge`);
  }

  // ── 9. Bottom sheet: last button above tab bar ───────────────────────────────
  const sheetBtnCheck = await page.evaluate(() => {
    const tabBar = document.querySelector('.train-tabs, .fd-tabs');
    if (!tabBar || getComputedStyle(tabBar).display === 'none') return [];
    const tabTop = tabBar.getBoundingClientRect().top;
    const findings = [];
    for (const sel of ['.spine-panel', '.reader-sheet', '.combine-inner', '.share-inner']) {
      const sheet = document.querySelector(sel);
      if (!sheet) continue;
      if (sheet.hidden || sheet.closest('[hidden]')) continue;
      if (getComputedStyle(sheet).display === 'none') continue;
      const btns = sheet.querySelectorAll('button, a[href], input:not([type=hidden])');
      if (!btns.length) continue;
      const last = btns[btns.length - 1];
      const r = last.getBoundingClientRect();
      if (r.bottom > tabTop) {
        findings.push({ sel, label: (last.textContent || last.getAttribute('aria-label') || '').trim().slice(0, 40), overBy: Math.round(r.bottom - tabTop) });
      }
    }
    return findings;
  });
  for (const f of sheetBtnCheck) {
    flag(route, viewport, theme, 'SHEET_BTN_BEHIND_TAB',
      `${f.sel}: last button "${f.label}" is ${f.overBy}px below tab bar top`);
  }

  // ── 10. Gap between stop card and "Out the window" ≥ 24px ───────────────────
  const stopGap = await page.evaluate(() => {
    const stop = document.querySelector('#current-stop');
    const ow   = document.querySelector('#out-window');
    if (!stop || !ow) return null;
    if (!stop.children.length || !ow.children.length) return null; // lobby mode
    const stopR = stop.getBoundingClientRect();
    const owR   = ow.getBoundingClientRect();
    const gap   = Math.round(owR.top - stopR.bottom);
    return gap < 24 ? { gap } : null;
  });
  if (stopGap) flag(route, viewport, theme, 'STOP_OW_GAP',
    `Gap between #current-stop and #out-window is ${stopGap.gap}px (need ≥24px)`);

  // ── 11. Footer quote: present on required pages, not behind tab bar ──────────
  const QUOTE_ROUTES = ['/', '/library', '/lab', '/work'];
  if (QUOTE_ROUTES.includes(route)) {
    const quoteCheck = await page.evaluate(({ isMobile }) => {
      const wrap = document.querySelector('.sq-footer-wrap');
      if (!wrap) return { missing: true };
      if (!isMobile) return { ok: true };
      const tabBar = document.querySelector('.train-tabs, .fd-tabs');
      if (!tabBar || getComputedStyle(tabBar).display === 'none') return { ok: true };
      window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' });
      // Check the figure (content), not the wrap (which intentionally extends into tab bar space via padding-bottom)
      const fig  = wrap.querySelector('figure') ?? wrap;
      const figR = fig.getBoundingClientRect();
      const tabR = tabBar.getBoundingClientRect();
      if (figR.bottom > tabR.top + 2) {
        return { covered: true, figBottom: Math.round(figR.bottom), tabTop: Math.round(tabR.top) };
      }
      return { ok: true };
    }, { isMobile: viewport === '390' });
    if (quoteCheck?.missing) flag(route, viewport, theme, 'QUOTE_MISSING', '.sq-footer-wrap not found on required page');
    if (quoteCheck?.covered) flag(route, viewport, theme, 'QUOTE_BEHIND_TAB',
      `Quote content bottom ${quoteCheck.figBottom}px > tab bar top ${quoteCheck.tabTop}px`);
  }

  // ── 12. TEXT_TOO_SMALL: computed font-size < 13px (minus listed exceptions) ──
  const smallText = await page.evaluate(() => {
    const isExcept = el =>
      el.matches('.flap-ch') || el.closest('.flap-ch') ||
      el.matches('.nook-spine-title') || el.closest('.nook-spine-title');
    const results = [];
    for (const el of document.querySelectorAll('*')) {
      if (el.closest('[aria-hidden="true"]')) continue;
      if (el.closest('svg')) continue;
      if (el.closest('.sr-only')) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      const hasDirectText = Array.from(el.childNodes)
        .some(n => n.nodeType === 3 && (n.textContent || '').trim().length > 0);
      if (!hasDirectText) continue;
      if (isExcept(el)) continue;
      const fs = parseFloat(cs.fontSize);
      if (fs < 13) {
        const r = el.getBoundingClientRect();
        if (r.width === 0 && r.height === 0) continue;
        results.push({
          tag: el.tagName,
          cls: (el.className + '').trim().slice(0, 50),
          fs: Math.round(fs * 10) / 10,
          text: (el.textContent || '').trim().slice(0, 60),
        });
      }
    }
    return results.slice(0, 20);
  });
  for (const t of smallText) {
    flag(route, viewport, theme, 'TEXT_TOO_SMALL',
      `${t.fs}px <${t.tag} class="${t.cls}"> "${t.text}"`);
  }

  // ── 13. SENTENCE_TOO_SMALL: any element with 8+ words of its own text under 16px ──
  const smallSentences = await page.evaluate(() => {
    const isExcept = el =>
      el.closest('.depart-board') || el.closest('.depart-timetable') ||
      el.closest('[aria-hidden="true"]') || el.closest('svg') ||
      // metadata labels and notification chips are not prose sentences
      el.closest('.stop-meta-new') || el.classList.contains('stop-meta-new') ||
      el.closest('.match-banner') || el.classList.contains('match-banner') ||
      el.closest('.cp-src'); // bridge link in carriage panel sidebar — not prose
    const results = [];
    for (const el of document.querySelectorAll('*')) {
      if (isExcept(el)) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      const directText = Array.from(el.childNodes)
        .filter(n => n.nodeType === 3)
        .map(n => n.textContent || '')
        .join(' ')
        .trim();
      const words = directText.split(/\s+/).filter(Boolean).length;
      if (words < 8) continue;
      const fs = parseFloat(cs.fontSize);
      if (fs < 16) {
        results.push({
          tag: el.tagName,
          cls: (el.className + '').trim().slice(0, 50),
          fs: Math.round(fs * 10) / 10,
          words,
          text: directText.slice(0, 80),
        });
      }
    }
    return results.slice(0, 15);
  });
  for (const t of smallSentences) {
    flag(route, viewport, theme, 'SENTENCE_TOO_SMALL',
      `${t.fs}px ${t.words}w <${t.tag} class="${t.cls}"> "${t.text}"`);
  }

  // ── 14. LOW_CONTRAST: text below WCAG 4.5:1 (3:1 at 24px+) ─────────────
  const lowContrast = await page.evaluate(() => {
    function parseRgb(c) {
      if (!c || c === 'transparent') return null;
      const m = c.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
      if (!m) return null;
      const a = m[4] !== undefined ? +m[4] : 1;
      if (a < 0.05) return null;
      return { r: +m[1], g: +m[2], b: +m[3], a };
    }
    function lum({ r, g, b }) {
      return [r, g, b].reduce((acc, v, i) => {
        const s = v / 255;
        const ch = s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
        return acc + [0.2126, 0.7152, 0.0722][i] * ch;
      }, 0);
    }
    function cr(c1, c2) {
      const l1 = lum(c1), l2 = lum(c2);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    }
    function effectiveBg(el) {
      // Start from the element itself so filled buttons use their own bg
      let node = el;
      while (node && node !== document.documentElement) {
        const bg = parseRgb(getComputedStyle(node).backgroundColor);
        if (bg && bg.a >= 0.9) return bg;
        node = node.parentElement;
      }
      return parseRgb(getComputedStyle(document.body).backgroundColor);
    }
    const isExcept = el =>
      el.matches('.nook-spine-title') || el.closest('.nook-spine-title') ||
      el.closest('[aria-hidden="true"]') || el.closest('.sr-only') ||
      el.closest('svg');
    const results = [];
    for (const el of document.querySelectorAll('*')) {
      if (isExcept(el)) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      if (parseFloat(cs.opacity) < 0.1) continue;
      const hasDirectText = Array.from(el.childNodes)
        .some(n => n.nodeType === 3 && (n.textContent || '').trim().length > 0);
      if (!hasDirectText) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const fg = parseRgb(cs.color);
      if (!fg) continue;
      const bg = effectiveBg(el);
      if (!bg) continue;
      const fs = parseFloat(cs.fontSize);
      const bold = parseInt(cs.fontWeight) >= 700;
      const isLarge = fs >= 24 || (fs >= 18.67 && bold);
      const threshold = isLarge ? 3.0 : 4.5;
      const ratio = cr(fg, bg);
      if (ratio < threshold) {
        results.push({
          tag: el.tagName,
          cls: (el.className + '').trim().slice(0, 50),
          ratio: Math.round(ratio * 100) / 100,
          threshold,
          fs: Math.round(fs),
          text: (el.textContent || '').trim().slice(0, 60),
        });
      }
    }
    return results.slice(0, 15);
  });
  for (const c of lowContrast) {
    flag(route, viewport, theme, 'LOW_CONTRAST',
      `${c.ratio}:1 (need ${c.threshold}:1) ${c.fs}px <${c.tag} class="${c.cls}"> "${c.text}"`);
  }

  // ── 15. MULTIPLE_PRIMARY: more than one filled button in viewport ──────────
  const primaryBtns = await page.evaluate(() => {
    const parseRgb = c => {
      if (!c || c === 'transparent') return null;
      const m = c.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
      if (!m) return null;
      if (+(m[4] ?? 1) < 0.1) return null;
      return { r: +m[1], g: +m[2], b: +m[3] };
    };
    const eqBg = (a, b) => a && b && a.r === b.r && a.g === b.g && a.b === b.b;
    const pageBg = parseRgb(getComputedStyle(document.body).backgroundColor);
    const visible = [];
    for (const el of document.querySelectorAll('button, a, [role="button"], input[type="submit"], input[type="button"]')) {
      if (el.closest('[aria-hidden="true"]') || el.closest('[hidden]')) continue;
      if (el.hasAttribute('aria-pressed') || el.hasAttribute('aria-selected')) continue;
      // route dots are decorative navigation indicators, not CTA buttons
      if (el.classList.contains('rd-dot')) continue;
      // active tab bar links use filled bg as current-page indicator, not a CTA
      if (el.closest('.train-tabs') || el.closest('.train-nav') || el.closest('.fd-tabs')) continue;
      // welcome overlay is a full-screen mode, not a competing CTA context
      if (el.closest('.welcome-overlay')) continue;
      // picked state buttons show selection state, not a primary action
      if (el.hasAttribute('data-picked') || el.classList.contains('picked')) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') continue;
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0 || r.top >= window.innerHeight || r.bottom <= 0) continue;
      const bg = parseRgb(cs.backgroundColor);
      if (!bg) continue;                // transparent
      if (eqBg(bg, pageBg)) continue;  // ghost-on-bg style (same as page — visually unfilled)
      visible.push({ cls: (el.className + '').trim().slice(0, 60), text: (el.textContent || '').trim().slice(0, 60) });
    }
    return visible;
  });
  if (primaryBtns.length > 1) {
    const summary = primaryBtns.map(b => `"${b.text}"(${b.cls})`).join(', ');
    flag(route, viewport, theme, 'MULTIPLE_PRIMARY',
      `${primaryBtns.length} filled buttons visible: ${summary}`);
  }

  // ── Screenshot (viewport, not full-page) ────────────────────────────────────
  // Scroll back to top for a consistent screenshot.
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: join(AUDIT_DIR, screenshotName), fullPage: false });
}

// ── Main ──────────────────────────────────────────────────────────────────────
await checkServer();

const browser = await chromium.launch();

for (const vp of VIEWPORTS) {
  for (const theme of THEMES) {
    const ctx = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      deviceScaleFactor: 2,
    });

    // ── Route pages ──────────────────────────────────────────────────────────
    for (const route of ROUTES) {
      const page = await ctx.newPage();

      await page.addInitScript(({ t }) => {
        try {
          localStorage.setItem('theme', t);
          document.documentElement.setAttribute('data-theme', t);
          localStorage.setItem('welcomed', '1');   // suppress welcome overlay
        } catch (_) {}
      }, { t: theme });

      const slug = route.replace(/\//g, '_') || '_home';
      const fname = `${slug}_${vp.name}_${theme}.png`;
      process.stdout.write(`  ${vp.name}px ${theme} ${route.padEnd(10)} …`);
      await checkPage(page, route, vp.name, theme, fname);
      process.stdout.write(' ✓\n');

      await page.close();
    }

    // ── Welcome-overlay screenshot (home only, no welcomed flag) ─────────────
    for (const welcomeTheme of THEMES) {
      if (theme !== welcomeTheme) continue; // only do once per viewport/theme
      const wPage = await ctx.newPage();
      await wPage.addInitScript(({ t }) => {
        try {
          localStorage.setItem('theme', t);
          document.documentElement.setAttribute('data-theme', t);
          localStorage.removeItem('welcomed');
        } catch (_) {}
      }, { t: theme });
      await wPage.goto(BASE_URL + '/', { waitUntil: 'networkidle', timeout: 30_000 });
      await wPage.waitForTimeout(400);
      await wPage.screenshot({
        path: join(AUDIT_DIR, `_welcome_${vp.name}_${theme}.png`),
        fullPage: false,
      });
      await wPage.close();
    }

    // ── Reader panel button/overflow checks ──────────────────────────────────
    {
      // Extract all item IDs from the lab page (mirror lab.js uid/slugify logic)
      const labPage = await ctx.newPage();
      await labPage.addInitScript(({ t }) => {
        try {
          localStorage.setItem('theme', t);
          document.documentElement.setAttribute('data-theme', t);
          localStorage.setItem('welcomed', '1');
        } catch (_) {}
      }, { t: theme });
      try {
        await labPage.goto(BASE_URL + '/lab', { waitUntil: 'networkidle', timeout: 30_000 });
      } catch {
        await labPage.goto(BASE_URL + '/lab', { waitUntil: 'domcontentloaded', timeout: 30_000 });
      }
      await labPage.waitForTimeout(600);

      // Extract full item data (id + link labels) mirroring lab.js uid/slugify
      const allReaderItems = await labPage.evaluate(() => {
        const el = document.getElementById('lab-data');
        if (!el) return [];
        try {
          const d = JSON.parse(el.textContent);
          const slugify = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);
          const seen = {};
          const uid = base => { let id = base, n = 2; while (seen[id]) id = base + '-' + n++; seen[id] = 1; return id; };
          const mapItem = x => ({
            id:         x.id || uid((x.type === 'Tool' ? 't-' : 'x-') + slugify(x.t)),
            t:          x.t || '',
            cat:        x.cat || '',
            d:          x.d || '',
            end:        x.end || '',
            ongoing:    !!x.ongoing,
            st:         x.st || '',
            type:       x.type || '',
            img:        x.img || '',
            one:        x.one || '',
            link1Label: x.link1Label || '',
            link1:      x.link1 || '',
            link2Label: x.link2Label || '',
            link2:      x.link2 || '',
            body:       x.body || [],
          });
          return [...(d.tools||[]).map(mapItem), ...(d.projects||[]).map(mapItem)];
        } catch { return []; }
      });

      const SNAP_READER_IDS = new Set([
        'the-reasoning-machine',
        'test-your-2027-goal-in-one-hour',
      ]);

      for (const item of allReaderItems) {
        // Replicate openReader() DOM mutations directly — lab.js afterInteractive
        // scripts are preloaded but not injected in headless Playwright (no client
        // component triggers React effects), so we drive the reader DOM ourselves.
        const opened = await labPage.evaluate((it) => {
          const panel = document.getElementById('reader-panel');
          if (!panel) return false;

          const imgWrap = document.getElementById('reader-img-wrap');
          if (imgWrap) {
            imgWrap.innerHTML = '';
            if (it.img) {
              const img = document.createElement('img');
              img.src = it.img; img.alt = ''; img.className = 'reader-img';
              imgWrap.hidden = false; imgWrap.appendChild(img);
            } else { imgWrap.hidden = true; }
          }

          const titleEl = document.getElementById('reader-title');
          if (titleEl) titleEl.textContent = it.t;

          const metaEl = document.getElementById('reader-meta');
          if (metaEl) {
            const parts = [];
            if (it.cat) parts.push(it.cat);
            if (it.d) {
              const fmt = dateStr => new Date((dateStr.length > 7 ? dateStr : dateStr + '-01') + 'T12:00')
                .toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
              const start = fmt(it.d);
              if (it.ongoing)    parts.push(start + ' – Ongoing');
              else if (it.end)   parts.push(start + ' – ' + fmt(it.end));
              else               parts.push(start);
            }
            if (it.st && it.type === 'Tool') parts.push(it.st);
            metaEl.textContent = parts.join(' · ');
          }

          const bodyEl = document.getElementById('reader-body');
          if (bodyEl) {
            bodyEl.innerHTML = '';
            if (it.body && it.body.length) {
              for (const node of it.body) {
                let el;
                if      (node.t === 'h1') el = document.createElement('h2');
                else if (node.t === 'h2') el = document.createElement('h3');
                else if (node.t === 'h3') el = document.createElement('h4');
                else if (node.t === 'li' || node.t === 'oli') el = document.createElement('li');
                else if (node.t === 'q')  el = document.createElement('blockquote');
                else                      el = document.createElement('p');
                for (const run of (node.runs || [])) {
                  if (run.href) {
                    const a = document.createElement('a');
                    a.href = run.href; a.target = '_blank'; a.rel = 'noopener noreferrer';
                    a.textContent = run.text; el.appendChild(a);
                  } else { el.appendChild(document.createTextNode(run.text)); }
                }
                bodyEl.appendChild(el);
              }
            } else if (it.one) {
              const p = document.createElement('p');
              p.className = 'reader-oneliner'; p.textContent = it.one;
              bodyEl.appendChild(p);
            }
          }

          const actionsEl = document.getElementById('reader-actions');
          if (actionsEl) {
            actionsEl.innerHTML = '';
            if (it.link1 && it.link1Label) {
              const a = document.createElement('a');
              a.href = it.link1; a.target = '_blank'; a.rel = 'noopener noreferrer';
              a.className = 'reader-btn reader-btn--primary'; a.textContent = it.link1Label;
              actionsEl.appendChild(a);
            }
            if (it.link2 && it.link2Label) {
              const a = document.createElement('a');
              a.href = it.link2; a.target = '_blank'; a.rel = 'noopener noreferrer';
              a.className = 'reader-btn reader-btn--secondary'; a.textContent = it.link2Label;
              actionsEl.appendChild(a);
            }
          }

          panel.hidden = false;
          panel.classList.add('reader-panel--open');
          document.body.style.overflow = 'hidden';
          return true;
        }, item);

        if (!opened) {
          flag('/lab', vp.name, theme, 'READER_NOT_OPENED', `id="${item.id}"`);
          continue;
        }

        // Let CSS transition complete (0.22s) so elements have real dimensions
        await labPage.waitForTimeout(300);

        // Check each link button for text overflow (scrollWidth > clientWidth)
        const btnOverflows = await labPage.evaluate(() =>
          Array.from(document.querySelectorAll('.reader-btn'))
            .filter(b => b.scrollWidth > b.clientWidth + 1)
            .map(b => ({ text: b.textContent.trim().slice(0, 80), sw: b.scrollWidth, cw: b.clientWidth }))
        );
        for (const b of btnOverflows) {
          flag('/lab', vp.name, theme, 'READER_BTN_OVERFLOW',
            `id="${item.id}" btn "${b.text}" scrollWidth=${b.sw} > clientWidth=${b.cw}`);
        }

        // Check reader sheet for horizontal scrollbar
        const sheetOverflow = await labPage.evaluate(() => {
          const sheet = document.querySelector('.reader-sheet');
          if (!sheet) return null;
          return sheet.scrollWidth > sheet.clientWidth + 1
            ? { sw: sheet.scrollWidth, cw: sheet.clientWidth }
            : null;
        });
        if (sheetOverflow) {
          flag('/lab', vp.name, theme, 'READER_SHEET_OVERFLOW',
            `id="${item.id}" .reader-sheet scrollWidth=${sheetOverflow.sw} > clientWidth=${sheetOverflow.cw}`);
        }

        // Named reader screenshots
        if (SNAP_READER_IDS.has(item.id)) {
          const snapName = `_reader_${item.id}_${vp.name}_${theme}.png`;
          process.stdout.write(`  [reader] ${vp.name}px ${theme} id=${item.id} …`);
          await labPage.screenshot({ path: join(AUDIT_DIR, snapName), fullPage: false });
          process.stdout.write(' ✓\n');
        }

        // Reset for next item
        await labPage.evaluate(() => {
          const panel = document.getElementById('reader-panel');
          if (panel) { panel.hidden = true; panel.classList.remove('reader-panel--open'); }
          document.body.style.overflow = '';
          const actions = document.getElementById('reader-actions');
          if (actions) actions.innerHTML = '';
        });
      }

      await labPage.close();
    }

    // ── Connections: curated-card CSS + end-of-ride question checks ──────────
    {
      // ── 1 & 2. xp-kind label present, xp-why not clipped ──────────────────
      const libPage = await ctx.newPage();
      await libPage.addInitScript(({ t }) => {
        try {
          localStorage.setItem('theme', t);
          document.documentElement.setAttribute('data-theme', t);
          localStorage.setItem('welcomed', '1');
        } catch (_) {}
      }, { t: theme });
      try {
        await libPage.goto(BASE_URL + '/library', { waitUntil: 'networkidle', timeout: 30_000 });
      } catch {
        await libPage.goto(BASE_URL + '/library', { waitUntil: 'domcontentloaded', timeout: 30_000 });
      }
      await libPage.waitForTimeout(600);
      process.stdout.write(`  xp-checks ${vp.name}px ${theme} …`);

      // Inject synthetic curated card off-screen to test xp-why wrapping
      const cardCheck = await libPage.evaluate(() => {
        const wrap = document.createElement('div');
        wrap.style.cssText = 'position:fixed;top:-9999px;left:0;width:300px;visibility:hidden';
        wrap.innerHTML = '<div class="xp-strip"><div class="xp-card">'
          + '<span class="xp-type">Story</span><span class="xp-title">Test</span>'
          + '<span class="xp-why">A longer sentence used to verify xp-why wraps freely '
          + 'without clipping, truncation, or overflow:hidden being applied.</span>'
          + '</div></div>';
        document.body.appendChild(wrap);
        const why = wrap.querySelector('.xp-why');
        const out = { whyClipped: why ? (why.scrollHeight > why.clientHeight + 2) : null };
        document.body.removeChild(wrap);
        return out;
      });

      if (cardCheck.whyClipped === null) {
        flag('/library', vp.name, theme, 'CURATED_WHY_MISSING', '.xp-why element not found in test card');
      } else if (cardCheck.whyClipped) {
        flag('/library', vp.name, theme, 'CURATED_WHY_CLIPPED', '.xp-why scrollHeight > clientHeight+2 — text is clipped');
      }

      // NO_STEP_LABELS: none of the removed step labels should appear in rendered text
      const stepLabelCheck = await libPage.evaluate(() => {
        const banned = [
          'SAME IDEA, ANOTHER ANGLE', 'SAME IDEA FROM ANOTHER ANGLE',
          'THE OTHER SIDE', 'WHERE THIS LED', 'WHERE THIS CAME FROM',
          'BUILDS ON THIS', 'OFF THE LINE',
          'A question for you', 'A QUESTION TO TAKE WITH YOU',
        ];
        const text = document.body.innerText || '';
        return banned.filter(s => text.includes(s));
      });
      for (const hit of stepLabelCheck) {
        flag('/library', vp.name, theme, 'NO_STEP_LABELS', `step label still visible: "${hit}"`);
      }

      // Also check any real .xp-why elements already in the DOM
      const realClipped = await libPage.evaluate(() =>
        Array.from(document.querySelectorAll('.xp-why'))
          .filter(el => el.scrollHeight > el.clientHeight + 2)
          .map(el => ({ text: el.textContent.trim().slice(0, 60), sh: el.scrollHeight, ch: el.clientHeight }))
      );
      for (const r of realClipped) {
        flag('/library', vp.name, theme, 'CURATED_WHY_CLIPPED', `"${r.text}" sh=${r.sh} ch=${r.ch}`);
      }

      await libPage.close();

      // ── 3. End-of-ride question: town-pair questions must all be non-empty ─
      const trainPage = await ctx.newPage();
      await trainPage.addInitScript(({ t }) => {
        try { localStorage.setItem('theme', t); localStorage.setItem('welcomed', '1'); } catch (_) {}
      }, { t: theme });
      try {
        await trainPage.goto(BASE_URL + '/train', { waitUntil: 'networkidle', timeout: 45_000 });
      } catch {
        await trainPage.goto(BASE_URL + '/train', { waitUntil: 'domcontentloaded', timeout: 45_000 });
      }
      await trainPage.waitForTimeout(800);

      const qCheck = await trainPage.evaluate(() => {
        const el = document.getElementById('train-data');
        if (!el) return { missing: true };
        try {
          const d = JSON.parse(el.textContent);
          const qs = d.questions || {};
          const emptyKeys = Object.entries(qs)
            .filter(([, v]) => typeof v === 'string' && !v.trim())
            .map(([k]) => k);
          return { total: Object.keys(qs).length, emptyKeys };
        } catch { return { parseError: true }; }
      });

      if (qCheck.missing) {
        flag('/train', vp.name, theme, 'TRAIN_DATA_MISSING', '#train-data not found');
      } else if (qCheck.parseError) {
        flag('/train', vp.name, theme, 'TRAIN_DATA_PARSE', '#train-data could not be parsed');
      } else if (qCheck.emptyKeys && qCheck.emptyKeys.length > 0) {
        flag('/train', vp.name, theme, 'TRAIN_END_Q_EMPTY',
          `town-pair questions with empty value: ${qCheck.emptyKeys.slice(0, 5).join(', ')}`);
      }

      // NO_STEP_LABELS on /train (OFF THE LINE, A question for you)
      const trainLabelCheck = await trainPage.evaluate(() => {
        const banned = ['OFF THE LINE', 'A question for you', 'A QUESTION TO TAKE WITH YOU'];
        const text = document.body.innerText || '';
        return banned.filter(s => text.includes(s));
      });
      for (const hit of trainLabelCheck) {
        flag('/train', vp.name, theme, 'NO_STEP_LABELS', `step label still visible: "${hit}"`);
      }

      await trainPage.close();
      process.stdout.write(' ✓\n');
    }

    // ── RIDE_LAYOUT: board row, #board-random, custom thought → ride to end ──
    {
      const RIDE_ENTRIES = [
        {
          name: 'board-row',
          // Always click a real .depart-row (no boardStory() shortcut)
          start: async p => { const r = await p.$('.depart-row'); if (r) await r.click(); },
        },
        {
          name: 'board-random',
          start: async p => { const r = await p.$('#board-random'); if (r) await r.click(); },
        },
        {
          name: 'custom-thought',
          start: async p => {
            const ec = await p.$('#entry-custom');
            if (ec) { await ec.click(); await p.waitForTimeout(400); }
            const inp = await p.$('#custom-thought-input');
            const btn = await p.$('#custom-thought-submit');
            if (inp && btn) { await inp.fill('a winding story'); await btn.click(); }
          },
        },
      ];

      // Run each entry twice: once picking up every piece, once skipping all
      for (const pickAll of [true, false]) {
        for (const entry of RIDE_ENTRIES) {
          const runLabel = `${entry.name}:${pickAll ? 'pick' : 'skip'}`;
          const ridePage = await ctx.newPage();
          await ridePage.addInitScript(({ t }) => {
            try { localStorage.setItem('theme', t); document.documentElement.setAttribute('data-theme', t); localStorage.setItem('welcomed', '1'); } catch (_) {}
          }, { t: theme });
          try {
            await ridePage.goto(BASE_URL + '/train', { waitUntil: 'networkidle', timeout: 45_000 });
          } catch {
            await ridePage.goto(BASE_URL + '/train', { waitUntil: 'domcontentloaded', timeout: 45_000 });
          }
          await ridePage.waitForTimeout(800);

          // Wait for train.js (afterInteractive) to run. In dev mode the page-chunk
          // may be missing, so fall back to a direct script injection.
          const trainReady = await ridePage.waitForFunction(
            () => !!window.__train, { timeout: 5_000 }
          ).catch(() => false);
          if (!trainReady) {
            await ridePage.addScriptTag({ url: BASE_URL + '/train.js' });
            await ridePage.waitForFunction(() => !!window.__train, { timeout: 5_000 }).catch(() => {});
          }
          await ridePage.waitForTimeout(400);

          process.stdout.write(`  ride-layout ${runLabel} ${vp.name}px ${theme} …`);

          // Deduplicate per-stop visual issues so the same finding isn't flagged 4× per run
          const seenVisual = new Set();
          const flagVisualOnce = (type, detail) => {
            const key = `${type}::${detail.slice(0, 100)}`;
            if (seenVisual.has(key)) return;
            seenVisual.add(key);
            flag('/train', vp.name, theme, type, `[${runLabel}] ${detail}`);
          };

          try {
            await entry.start(ridePage);
            await ridePage.waitForTimeout(800);

            // Ride must have started (lobby hidden)
            const rideStarted = await ridePage.$('#train-ride:not([hidden])');
            if (!rideStarted) {
              flag('/train', vp.name, theme, 'RIDE_LAYOUT', `${runLabel}: #train-ride not visible after boarding`);
            }

            // Per-stop visual checks at stop 1
            for (const issue of await rideStopAudit(ridePage)) flagVisualOnce(issue.type, `@stop1 ${issue.detail}`);

            // Opening question must be present — either #ride-opening (journey/legacy) or
            // the new Phase-2 story mode shows the question inside #current-stop instead.
            const openQText = await ridePage.evaluate(() => {
              const el = document.getElementById('ride-opening');
              if (el && !el.hidden && (el.textContent || '').trim()) return 'opening';
              // Phase-2 story mode: question lives in #current-stop (.ride-q-text)
              const stopEl = document.getElementById('current-stop');
              if (stopEl && (stopEl.textContent || '').trim()) return 'stop';
              return null;
            });
            if (!openQText) flag('/train', vp.name, theme, 'RIDE_LAYOUT', `${runLabel}: #ride-opening missing or empty after boarding`);

            // Auto-ride to ending
            let atEnd = false;
            let stopCount = 1;
            for (let step = 0; step < 20; step++) {
              if (await ridePage.$('#ride-ending:not([hidden])')) { atEnd = true; break; }
              if (pickAll) {
                const pu_story = await ridePage.$('.piece-pickup:not(.picked), .pickup-btn-new:not(.picked)');
                if (pu_story) { await pu_story.click(); await ridePage.waitForTimeout(300); continue; }
                const pu_journey = await ridePage.$('.j-pickup:not(.picked)');
                if (pu_journey) { await pu_journey.click(); await ridePage.waitForTimeout(300); continue; }
              }
              const rc = await ridePage.$('.rc-card');
              if (rc) {
                await rc.click();
                await ridePage.waitForTimeout(600);
                stopCount++;
                for (const issue of await rideStopAudit(ridePage)) flagVisualOnce(issue.type, `@stop${stopCount} ${issue.detail}`);
                continue;
              }
              const ro = await ridePage.$('.btn-ride-on');
              if (ro) {
                await ro.click();
                await ridePage.waitForTimeout(600);
                stopCount++;
                for (const issue of await rideStopAudit(ridePage)) flagVisualOnce(issue.type, `@stop${stopCount} ${issue.detail}`);
                continue;
              }
              // Phase-2 story mode: footer uses #btn-ride-q instead of .btn-ride-on
              const rq = await ridePage.$('#btn-ride-q');
              if (rq) {
                await rq.click();
                await ridePage.waitForTimeout(600);
                stopCount++;
                for (const issue of await rideStopAudit(ridePage)) flagVisualOnce(issue.type, `@stop${stopCount} ${issue.detail}`);
                continue;
              }
              break;
            }

            if (!atEnd) {
              flag('/train', vp.name, theme, 'RIDE_LAYOUT', `${runLabel}: could not reach #ride-ending (auto-ride exhausted after ${stopCount} stops)`);
            } else {
              // Per-stop visual checks at ending
              for (const issue of await rideStopAudit(ridePage)) flagVisualOnce(issue.type, `@ending ${issue.detail}`);

              // Final question: must exist — either in #ride-ending (.ending-q, Phase 3 story)
              // or in #ride-combine-section (.combine-final-q, journey mode), non-empty.
              const finalQResult = await ridePage.evaluate(() => {
                // Phase-3 story mode: question is .ending-q inside #ride-ending
                const endingEl = document.getElementById('ride-ending');
                if (endingEl && !endingEl.hidden) {
                  const eqEl = endingEl.querySelector('.ending-q');
                  if (eqEl && (eqEl.textContent || '').trim()) return { ok: true };
                }
                // Journey mode: question in #ride-combine-section .combine-final-q
                const combineEl = document.getElementById('ride-combine-section');
                if (!combineEl || combineEl.hidden) return { missing: true };
                const qEl = combineEl.querySelector('.combine-final-q');
                if (!qEl || !(qEl.textContent || '').trim()) return { empty: true };
                const jqEl = document.getElementById('journey-q-card');
                if (jqEl && !jqEl.hidden && (jqEl.textContent || '').trim()) {
                  const jqText = (jqEl.querySelector('.jq-card-q')?.textContent || '').trim();
                  const combineText = qEl.textContent.trim();
                  if (jqText && combineText && jqText === combineText) return { duplicate: true, text: combineText.slice(0, 60) };
                }
                return { ok: true };
              });
              if (finalQResult.missing)    flag('/train', vp.name, theme, 'RIDE_LAYOUT', `${runLabel}: #ride-combine-section not visible at ending (final Q missing)`);
              else if (finalQResult.empty) flag('/train', vp.name, theme, 'RIDE_LAYOUT', `${runLabel}: final question is empty`);
              else if (finalQResult.duplicate) flag('/train', vp.name, theme, 'RIDE_LAYOUT', `${runLabel}: final question appears twice (journey-q-card + combine-section): "${finalQResult.text}"`);

              // Tool embed frame must be present
              const embed = await ridePage.$('#ride-ending .ride-embed-frame');
              if (!embed) flag('/train', vp.name, theme, 'RIDE_LAYOUT', `${runLabel}: .ride-embed-frame not found inside #ride-ending`);
            }
          } catch (e) {
            flag('/train', vp.name, theme, 'RIDE_LAYOUT', `${runLabel}: error — ${e.message.slice(0, 120)}`);
          }

          await ridePage.close();
          process.stdout.write(' ✓\n');
        }
      }
    }

    await ctx.close();
  }
}

// ── Welcome overlay layout checks (5 viewports) ───────────────────────────────
const WELCOME_CHECK_VPS = [
  { name: '1280x720',  width: 1280, height: 720 },
  { name: '1280x800',  width: 1280, height: 800 },
  { name: '1440x900',  width: 1440, height: 900 },
  { name: '390x667',   width: 390,  height: 667 },
  { name: '390x844',   width: 390,  height: 844 },
];

for (const wvp of WELCOME_CHECK_VPS) {
  for (const theme of THEMES) {
    const ctx = await browser.newContext({
      viewport: { width: wvp.width, height: wvp.height },
      deviceScaleFactor: 2,
    });
    const wPage = await ctx.newPage();
    await wPage.addInitScript(({ t }) => {
      try {
        localStorage.setItem('theme', t);
        document.documentElement.setAttribute('data-theme', t);
        localStorage.removeItem('welcomed');
      } catch (_) {}
    }, { t: theme });
    await wPage.goto(BASE_URL + '/', { waitUntil: 'networkidle', timeout: 30_000 });
    await wPage.waitForTimeout(400);

    process.stdout.write(`  welcome ${wvp.name} ${theme} …`);

    // ── a. First element top ≥ 0 ────────────────────────────────────────────
    const topCheck = await wPage.evaluate(() => {
      const overlay = document.getElementById('welcome-overlay');
      if (!overlay || getComputedStyle(overlay).display === 'none') return { skip: true };
      const first = overlay.firstElementChild;
      if (!first) return { noChild: true };
      const r = first.getBoundingClientRect();
      return { top: Math.round(r.top), ok: r.top >= -1 };
    });
    if (topCheck.noChild)   flag('/', wvp.name, theme, 'WELCOME_NO_CHILD', 'Overlay has no children');
    else if (topCheck.ok === false) flag('/', wvp.name, theme, 'WELCOME_TOP_CLIPPED', `First element top = ${topCheck.top}px`);

    // ── b. Can scroll to last element ───────────────────────────────────────
    const scrollCheck = await wPage.evaluate(() => {
      const overlay = document.getElementById('welcome-overlay');
      if (!overlay || getComputedStyle(overlay).display === 'none') return { skip: true };
      const inner = overlay.querySelector('.welcome-inner');
      if (!inner) return { noInner: true };
      const last = inner.lastElementChild;
      if (!last) return { noLastChild: true };
      last.scrollIntoView({ block: 'end', behavior: 'instant' });
      const r = last.getBoundingClientRect();
      return { bottom: Math.round(r.bottom), viewH: window.innerHeight, ok: r.bottom <= window.innerHeight + 2 };
    });
    if (scrollCheck.noInner)     flag('/', wvp.name, theme, 'WELCOME_NO_INNER', '.welcome-inner not found');
    else if (scrollCheck.noLastChild) flag('/', wvp.name, theme, 'WELCOME_NO_LAST', '.welcome-inner has no children');
    else if (scrollCheck.ok === false) flag('/', wvp.name, theme, 'WELCOME_UNREACHABLE_END',
      `Last element bottom ${scrollCheck.bottom}px > viewport ${scrollCheck.viewH}px`);

    // ── c. Start wandering button reachable ─────────────────────────────────
    const startCheck = await wPage.evaluate(() => {
      const btn = document.getElementById('welcome-start');
      if (!btn) return { missing: true };
      btn.scrollIntoView({ block: 'nearest', behavior: 'instant' });
      const r = btn.getBoundingClientRect();
      return { top: Math.round(r.top), bottom: Math.round(r.bottom), viewH: window.innerHeight,
               ok: r.bottom > 0 && r.top < window.innerHeight };
    });
    if (startCheck.missing)   flag('/', wvp.name, theme, 'WELCOME_START_MISSING', '#welcome-start not found');
    else if (!startCheck.ok)  flag('/', wvp.name, theme, 'WELCOME_START_UNREACHABLE',
      `Start wandering not in viewport (top=${startCheck.top} bottom=${startCheck.bottom} vh=${startCheck.viewH})`);

    // ── d. Subscribe pill opens; field visible and focusable ────────────────
    const subCheck = await wPage.evaluate(() => new Promise(function (resolve) {
      var trigger = document.querySelector('.welcome-sub-trigger');
      if (!trigger) { resolve({ missing: true }); return; }
      trigger.click();
      setTimeout(function () {
        var panel = document.getElementById('welcome-sub-panel');
        if (!panel || panel.hidden) { resolve({ panelHidden: true }); return; }
        var field = document.getElementById('sub-email-overlay');
        if (!field) { resolve({ fieldMissing: true }); return; }
        var r = field.getBoundingClientRect();
        var visible  = r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < window.innerHeight;
        var focusable = !field.disabled && !field.closest('[inert]');
        resolve({ visible: visible, focusable: focusable, ok: visible && focusable });
      }, 200);
    }));
    if (subCheck.missing)      flag('/', wvp.name, theme, 'WELCOME_SUB_MISSING', '.welcome-sub-trigger not found');
    else if (subCheck.panelHidden) flag('/', wvp.name, theme, 'WELCOME_SUB_PANEL', 'Panel did not open on trigger click');
    else if (subCheck.fieldMissing) flag('/', wvp.name, theme, 'WELCOME_SUB_FIELD_MISSING', '#sub-email-overlay not in open panel');
    else if (!subCheck.ok)     flag('/', wvp.name, theme, 'WELCOME_SUB_FIELD_INVISIBLE',
      `Email field visible:${subCheck.visible} focusable:${subCheck.focusable}`);

    // ── Screenshots for selected viewports ──────────────────────────────────
    const SNAP_VPS = ['1280x720', '1280x800', '390x844'];
    if (SNAP_VPS.includes(wvp.name)) {
      // Reset: scroll to top, close subscribe panel if open
      await wPage.evaluate(() => {
        const inner = document.querySelector('.welcome-inner');
        if (inner) inner.scrollTop = 0;
        const panel = document.getElementById('welcome-sub-panel');
        if (panel && !panel.hidden) panel.hidden = true;
        const trigger = document.querySelector('.welcome-sub-trigger');
        if (trigger) trigger.hidden = false;
      });
      await wPage.screenshot({ path: join(AUDIT_DIR, `_wov_closed_${wvp.name}_${theme}.png`), fullPage: false });

      // Open subscribe panel, take screenshot
      await wPage.evaluate(() => {
        const trigger = document.querySelector('.welcome-sub-trigger');
        if (trigger && !trigger.hidden) trigger.click();
      });
      await wPage.waitForTimeout(200);
      await wPage.screenshot({ path: join(AUDIT_DIR, `_wov_sub_${wvp.name}_${theme}.png`), fullPage: false });
    }

    process.stdout.write(' ✓\n');
    await wPage.close();
    await ctx.close();
  }
}

// ── RIDE_FITS, NOTHING_CUT, RIDE_TAP, QUESTION_STANDS_ALONE ─────────────────
// Every stop fits in one screen, no text cutting inside ride containers,
// all ride tap targets ≥44px tall, questions don't open with a bare referential.
{
  const RF_VPS = [
    { name: '390x844',  width: 390,  height: 844  },
    { name: '1280x700', width: 1280, height: 700  },
  ];

  async function checkStopFits(page, vpName, theme, rideLabel, stopLabel, seenCuts, vpHeight = 844) {
    // 1. No vertical scrolling needed
    const { scrollH, innerH } = await page.evaluate(() =>
      ({ scrollH: document.scrollHeight, innerH: window.innerHeight })
    );
    if (scrollH > innerH) {
      flag('/train', vpName, theme, 'RIDE_FITS',
        `${rideLabel} @${stopLabel}: scrollHeight ${scrollH} > innerHeight ${innerH} (+${scrollH - innerH}px)`);
    }

    // 2. Old .stop-card markup absent
    const hasStopCard = await page.evaluate(() => !!document.querySelector('.stop-card'));
    if (hasStopCard) {
      flag('/train', vpName, theme, 'RIDE_FITS',
        `${rideLabel} @${stopLabel}: old .stop-card present`);
    }

    // 3. Ride button fully visible above tab bar (without scrolling)
    const btnCheck = await page.evaluate(() => {
      const el = document.querySelector('.btn-ride-on, .btn-ride-q, #btn-ride-q');
      if (!el) return { missing: true };
      const r  = el.getBoundingClientRect();
      const tb = document.querySelector('.train-tabs, .fd-tabs');
      const tabVisible = tb && getComputedStyle(tb).display !== 'none';
      const tabTop = tabVisible ? tb.getBoundingClientRect().top : window.innerHeight;
      return {
        top: Math.round(r.top), bottom: Math.round(r.bottom),
        tabTop: Math.round(tabTop),
        ok: r.top >= 0 && r.bottom <= tabTop + 2,
      };
    });
    if (btnCheck.missing) {
      flag('/train', vpName, theme, 'RIDE_FITS',
        `${rideLabel} @${stopLabel}: no ride button (.btn-ride-on / .btn-ride-q) found`);
    } else if (!btnCheck.ok) {
      flag('/train', vpName, theme, 'RIDE_FITS',
        `${rideLabel} @${stopLabel}: ride button not fully visible above tab bar (bottom=${btnCheck.bottom}px tabTop=${btnCheck.tabTop}px)`);
    }

    // NOTHING_CUT: no text-overflow:ellipsis, -webkit-line-clamp, or code-added '…'
    // in #train-ride, #ct-panel, #cp-sheet (panels forced visible for computed style)
    const cuts = await page.evaluate(() => {
      const results = [];
      const toRestore = [];
      for (const contSel of ['#train-ride', '#ct-panel', '#cp-sheet']) {
        const cont = document.querySelector(contSel);
        if (!cont) continue;
        if (contSel === '#cp-sheet') {
          const ov = document.getElementById('cp-overlay');
          if (ov && ov.hidden) { ov.hidden = false; toRestore.push(ov); }
        }
        if (cont.hidden) { cont.hidden = false; toRestore.push(cont); }
        for (const el of cont.querySelectorAll('*')) {
          const cs = getComputedStyle(el);
          if (cs.textOverflow === 'ellipsis') {
            results.push({ kind: 'text-overflow:ellipsis', contSel, tag: el.tagName, cls: (el.className+'').trim().slice(0,40), txt: (el.textContent||'').trim().slice(0,60) });
          }
          const clamp = cs.webkitLineClamp;
          if (clamp && clamp !== 'none' && parseInt(clamp) > 0) {
            results.push({ kind: `-webkit-line-clamp:${clamp}`, contSel, tag: el.tagName, cls: (el.className+'').trim().slice(0,40), txt: (el.textContent||'').trim().slice(0,60) });
          }
          const direct = Array.from(el.childNodes).filter(n => n.nodeType === 3).map(n => n.textContent||'').join('');
          if (direct.includes('…')) {
            results.push({ kind: 'code:… in text', contSel, tag: el.tagName, cls: (el.className+'').trim().slice(0,40), txt: direct.trim().slice(0,60) });
          }
        }
        for (const el of toRestore) el.hidden = true;
        toRestore.length = 0;
      }
      return results.slice(0, 40);
    });
    for (const c of cuts) {
      const key = `${c.kind}|${c.contSel}|${c.cls}`;
      if (seenCuts.has(key)) continue;
      seenCuts.add(key);
      flag('/train', vpName, theme, 'NOTHING_CUT',
        `${rideLabel}: ${c.kind} in ${c.contSel} <${c.tag} class="${c.cls}">${c.txt ? ' "' + c.txt + '"' : ''}`);
    }

    // RIDE_TAP: buttons, links, summaries inside #train-ride ≥44px tall
    const smallBtns = await page.evaluate(() => {
      const results = [];
      for (const el of document.querySelectorAll('#train-ride button, #train-ride a[href], #train-ride summary')) {
        if (el.closest('[aria-hidden="true"]')) continue;
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden') continue;
        const r = el.getBoundingClientRect();
        if (r.width === 0 && r.height === 0) continue;
        if (r.height >= 44) continue;
        const afterContent = getComputedStyle(el, '::after').content;
        if (afterContent && afterContent !== 'none') continue;
        results.push({ tag: el.tagName, h: Math.round(r.height), cls: (el.className+'').trim().slice(0,40), lbl: (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0,60) });
      }
      return results.slice(0, 10);
    });
    for (const t of smallBtns) {
      flag('/train', vpName, theme, 'RIDE_TAP',
        `${rideLabel} @${stopLabel}: <${t.tag} class="${t.cls}"> "${t.lbl}" ${t.h}px (need 44)`);
    }

    // QUESTION_STANDS_ALONE (report only): question starts with a bare referential pronoun
    const qTexts = await page.evaluate(() => {
      const texts = [];
      for (const sel of ['.jq-card-q', '.ending-q', '.qr-question', '.ride-q-text', '.combine-final-q']) {
        for (const el of document.querySelectorAll(sel)) {
          const t = (el.textContent||'').trim();
          if (t) texts.push(t);
        }
      }
      return texts;
    });
    const bareRef = /^(It|This|That|They|These|Those|He|She|Its|Their|Them)\b/;
    for (const q of qTexts) {
      if (bareRef.test(q)) {
        flag('/train', vpName, theme, 'QUESTION_STANDS_ALONE',
          `${rideLabel} @${stopLabel}: "${q.slice(0, 100)}"`);
      }
    }

    // NO_CLIPPING: every element inside #train-ride (except iframe) with a clipping
    // overflow value must not actually clip content (scrollHeight > clientHeight+2)
    const clipIssues = await page.evaluate(() => {
      const root = document.getElementById('train-ride');
      if (!root || root.hidden) return [];
      const BAD  = new Set(['hidden', 'auto', 'scroll', 'clip']);
      const VOID = new Set(['IFRAME','HR','BR','IMG','INPUT','AREA','BASE','COL','EMBED','LINK','META','PARAM','SOURCE','TRACK','WBR']);
      const v = [];
      function walk(el) {
        if (VOID.has(el.tagName)) return;
        if (el.classList.contains('sr-only')) return;
        const cs   = getComputedStyle(el);
        const axes = [cs.overflow, cs.overflowX, cs.overflowY];
        if (axes.some(a => BAD.has(a))) {
          const clips = el.scrollHeight > el.clientHeight + 2 || el.scrollWidth > el.clientWidth + 2;
          if (clips) v.push({ tag: el.tagName, id: el.id || '', cls: String(el.className||'').replace(/\s+/g,' ').slice(0,60), ov: axes.join('/') });
        }
        for (const c of el.children) walk(c);
      }
      for (const c of root.children) walk(c);
      return v.slice(0, 6);
    });
    for (const c of clipIssues) {
      const key = `NO_CLIPPING|${c.cls}|${c.ov}`;
      if (seenCuts.has(key)) continue;
      seenCuts.add(key);
      flag('/train', vpName, theme, 'NO_CLIPPING',
        `${rideLabel} @${stopLabel}: <${c.tag}${c.id ? '#'+c.id : ''} class="${c.cls}"> overflow:${c.ov}`);
    }

    // REACHABLE: scroll to bottom, wait for smooth-scroll, verify buttons are above tab bar
    await page.evaluate(() => {
      const rm = document.querySelector('.ride-main');
      if (rm && rm.scrollHeight > rm.clientHeight) rm.scrollTop = rm.scrollHeight;
      else window.scrollTo(0, Math.max(document.body.scrollHeight, document.documentElement.scrollHeight));
    });
    await page.waitForTimeout(500);

    const tbH = vpName.startsWith('390') ? 52 : 0;
    const reachSels = ['.btn-ride-q', '#btn-ride-q', '.btn-change-trains', '.stop-where-text'];
    const reachIssues = await page.evaluate(({ tbH, vpH, sels }) => {
      const root = document.getElementById('train-ride');
      if (!root || root.hidden) return [];
      const areaBottom = vpH - tbH;
      const v = [];
      for (const sel of sels) {
        for (const el of root.querySelectorAll(sel)) {
          if (el.closest('[hidden]')) continue;
          const r = el.getBoundingClientRect();
          if (r.width === 0 && r.height === 0) continue;
          if (r.bottom > areaBottom) {
            v.push({ sel, text: el.textContent.trim().slice(0,40), bottom: Math.round(r.bottom), limit: Math.round(areaBottom) });
          }
        }
      }
      return v.slice(0, 6);
    }, { tbH, vpH: vpHeight, sels: reachSels });
    for (const r of reachIssues) {
      flag('/train', vpName, theme, 'REACHABLE',
        `${rideLabel} @${stopLabel}: "${r.sel}" bottom=${r.bottom}px > limit=${r.limit}px`);
    }

    // Scroll back to top after REACHABLE
    await page.evaluate(() => {
      const rm = document.querySelector('.ride-main');
      if (rm) rm.scrollTop = 0;
      window.scrollTo(0, 0);
    });
  }

  for (const rfvp of RF_VPS) {
    for (const rfTheme of THEMES) {
      const ctx = await browser.newContext({
        viewport: { width: rfvp.width, height: rfvp.height },
        deviceScaleFactor: 2,
      });

      // Collect journey slugs from train page
      const slugPage = await ctx.newPage();
      await slugPage.addInitScript(({ t }) => {
        try { localStorage.setItem('theme', t); localStorage.setItem('welcomed', '1'); } catch(_) {}
      }, { t: rfTheme });
      try {
        await slugPage.goto(BASE_URL + '/train', { waitUntil: 'networkidle', timeout: 45_000 });
      } catch {
        await slugPage.goto(BASE_URL + '/train', { waitUntil: 'domcontentloaded', timeout: 45_000 });
      }
      await slugPage.waitForTimeout(800);
      const jSlugs = await slugPage.evaluate(() => {
        try { return JSON.parse(document.getElementById('train-data').textContent).journeys.map(j => j.slug); }
        catch { return []; }
      });
      await slugPage.close();

      const tasks = [
        ...jSlugs.map(slug => ({ kind: 'journey', slug })),
        ...Array.from({ length: 10 }, (_, i) => ({ kind: 'random', idx: i })),
      ];

      for (const task of tasks) {
        const rideLabel = task.kind === 'journey' ? `j=${task.slug}` : `random#${task.idx + 1}`;
        const ridePage  = await ctx.newPage();
        await ridePage.addInitScript(({ t }) => {
          try { localStorage.setItem('theme', t); localStorage.setItem('welcomed', '1'); } catch(_) {}
        }, { t: rfTheme });

        process.stdout.write(`  ride-fits ${rfvp.name} ${rfTheme} ${rideLabel} …`);
        const seenCuts = new Set();

        try {
          const url = task.kind === 'journey'
            ? BASE_URL + '/train?j=' + task.slug
            : BASE_URL + '/train';
          try {
            await ridePage.goto(url, { waitUntil: 'networkidle', timeout: 45_000 });
          } catch {
            await ridePage.goto(url, { waitUntil: 'domcontentloaded', timeout: 45_000 });
          }
          await ridePage.waitForTimeout(800);

          const ready = await ridePage.waitForFunction(() => !!window.__train, { timeout: 5_000 }).catch(() => false);
          if (!ready) {
            await ridePage.addScriptTag({ url: BASE_URL + '/train.js' });
            await ridePage.waitForFunction(() => !!window.__train, { timeout: 5_000 }).catch(() => {});
          }
          await ridePage.waitForTimeout(400);

          if (task.kind === 'random') {
            const btn = await ridePage.$('#board-random');
            if (btn) { await btn.click(); await ridePage.waitForTimeout(800); }
          }

          const rideVisible = await ridePage.$('#train-ride:not([hidden])');
          if (!rideVisible) {
            flag('/train', rfvp.name, rfTheme, 'RIDE_FITS', `${rideLabel}: ride never started`);
            await ridePage.close();
            process.stdout.write(' ✓\n');
            continue;
          }

          let stopNum = 1;
          await checkStopFits(ridePage, rfvp.name, rfTheme, rideLabel, `stop${stopNum}`, seenCuts, rfvp.height);

          let atEnd = false;
          for (let step = 0; step < 20; step++) {
            if (await ridePage.$('#ride-ending:not([hidden])')) { atEnd = true; break; }
            const rideBtn = await ridePage.$('.btn-ride-on, .btn-ride-q, #btn-ride-q');
            if (rideBtn) {
              await rideBtn.click();
              await ridePage.waitForTimeout(600);
              await ridePage.evaluate(() => window.scrollTo(0, 0));
              stopNum++;
              if (!await ridePage.$('#ride-ending:not([hidden])')) {
                await checkStopFits(ridePage, rfvp.name, rfTheme, rideLabel, `stop${stopNum}`, seenCuts, rfvp.height);
              } else {
                atEnd = true; break;
              }
              continue;
            }
            break;
          }

          if (!atEnd) {
            flag('/train', rfvp.name, rfTheme, 'RIDE_FITS',
              `${rideLabel}: never reached ending after ${stopNum} stops`);
          } else {
            // Ending: final question + top 120px of tool frame visible without scrolling
            const ec = await ridePage.evaluate(() => {
              const ending = document.getElementById('ride-ending');
              if (!ending || ending.hidden) return { endingHidden: true };
              const q = ending.querySelector('.ending-q, .combine-final-q');
              const frame = ending.querySelector('.ride-embed-frame, iframe');
              if (!q) return { noQ: true };
              const qR = q.getBoundingClientRect();
              const qVis = qR.top >= -1 && qR.bottom <= window.innerHeight + 1;
              if (!frame) return { qVis, noFrame: true, qTop: Math.round(qR.top), vh: window.innerHeight };
              const fR = frame.getBoundingClientRect();
              const fTop120 = fR.top >= -1 && fR.top + 120 <= window.innerHeight + 1;
              return { qVis, fTop120, qTop: Math.round(qR.top), fTop: Math.round(fR.top), vh: window.innerHeight };
            });
            if (ec.endingHidden) {
              flag('/train', rfvp.name, rfTheme, 'RIDE_FITS', `${rideLabel} @ending: #ride-ending hidden`);
            } else if (ec.noQ) {
              flag('/train', rfvp.name, rfTheme, 'RIDE_FITS', `${rideLabel} @ending: no .ending-q found`);
            } else {
              if (!ec.qVis) {
                flag('/train', rfvp.name, rfTheme, 'RIDE_FITS',
                  `${rideLabel} @ending: final question not in viewport without scrolling (qTop=${ec.qTop} vh=${ec.vh})`);
              }
              if (!ec.noFrame && !ec.fTop120) {
                flag('/train', rfvp.name, rfTheme, 'RIDE_FITS',
                  `${rideLabel} @ending: top 120px of tool frame not visible (fTop=${ec.fTop} vh=${ec.vh})`);
              }
            }

            // REACHABLE @ending: scroll to bottom, verify action buttons above tab bar
            await ridePage.evaluate(() => {
              const rm = document.querySelector('.ride-main');
              if (rm && rm.scrollHeight > rm.clientHeight) rm.scrollTop = rm.scrollHeight;
              else window.scrollTo(0, Math.max(document.body.scrollHeight, document.documentElement.scrollHeight));
            });
            await ridePage.waitForTimeout(500);
            const tbHEnd = rfvp.name.startsWith('390') ? 52 : 0;
            const endReach = await ridePage.evaluate(({ tbH, vpH }) => {
              const root = document.getElementById('train-ride');
              if (!root || root.hidden) return [];
              const areaBottom = vpH - tbH;
              const v = [];
              for (const sel of ['.btn-ride-action', '.ride-conv-link']) {
                for (const el of root.querySelectorAll(sel)) {
                  if (el.closest('[hidden]')) continue;
                  const r = el.getBoundingClientRect();
                  if (r.width === 0 && r.height === 0) continue;
                  if (r.bottom > areaBottom) {
                    v.push({ sel, text: el.textContent.trim().slice(0,40), bottom: Math.round(r.bottom), limit: Math.round(areaBottom) });
                  }
                }
              }
              return v.slice(0, 6);
            }, { tbH: tbHEnd, vpH: rfvp.height });
            for (const r of endReach) {
              flag('/train', rfvp.name, rfTheme, 'REACHABLE',
                `${rideLabel} @ending: "${r.sel}" bottom=${r.bottom}px > limit=${r.limit}px`);
            }
          }
        } catch (e) {
          flag('/train', rfvp.name, rfTheme, 'RIDE_FITS',
            `${rideLabel}: error — ${e.message.slice(0, 120)}`);
        }

        await ridePage.close();
        process.stdout.write(' ✓\n');
      }

      await ctx.close();
    }
  }
}

// ── CHANGE_TRAINS: tap first card, verify panel closes + correct mode ────────
{
  const CT_VPS = [
    { name: '390',  width: 390,  height: 844  },
    { name: '1280', width: 1280, height: 700  },
  ];

  for (const ctvp of CT_VPS) {
    for (const ctTheme of THEMES) {
      const ctx = await browser.newContext({
        viewport: { width: ctvp.width, height: ctvp.height },
        deviceScaleFactor: 2,
      });

      async function ctSetupPage(thm) {
        const p = await ctx.newPage();
        await p.addInitScript(({ t }) => {
          try { localStorage.setItem('theme', t); localStorage.setItem('welcomed', '1'); } catch(_) {}
        }, { t: thm });
        return p;
      }

      // ── A. Journey ride ──────────────────────────────────────────────────────
      {
        const page = await ctSetupPage(ctTheme);
        process.stdout.write(`  change-trains journey ${ctvp.name} ${ctTheme} …`);
        try {
          try { await page.goto(BASE_URL + '/train', { waitUntil: 'networkidle', timeout: 30_000 }); }
          catch { await page.goto(BASE_URL + '/train', { waitUntil: 'domcontentloaded', timeout: 30_000 }); }
          await page.waitForTimeout(800);
          if (!await page.waitForFunction(() => !!window.__train, { timeout: 5_000 }).catch(() => false)) {
            await page.addScriptTag({ url: BASE_URL + '/train.js' });
            await page.waitForFunction(() => !!window.__train, { timeout: 5_000 }).catch(() => {});
          }

          const firstSlug = await page.evaluate(() => {
            try { return JSON.parse(document.getElementById('train-data').textContent).journeys[0]?.slug || null; }
            catch { return null; }
          });

          if (!firstSlug) {
            flag('/train', ctvp.name, ctTheme, 'CHANGE_TRAINS', 'journey: could not get first journey slug');
          } else {
            try { await page.goto(BASE_URL + '/train?j=' + firstSlug, { waitUntil: 'networkidle', timeout: 30_000 }); }
            catch { await page.goto(BASE_URL + '/train?j=' + firstSlug, { waitUntil: 'domcontentloaded', timeout: 30_000 }); }
            await page.waitForTimeout(800);
            await page.waitForFunction(() => !!window.__train, { timeout: 5_000 }).catch(() => {});
            await page.waitForTimeout(400);

            // Advance to stop 2 (change trains button appears at later stops)
            const rq = await page.$('#btn-ride-q');
            if (rq) { await rq.click(); await page.waitForTimeout(600); }

            const ctBtn = await page.$('.btn-change-trains');
            if (!ctBtn) {
              flag('/train', ctvp.name, ctTheme, 'CHANGE_TRAINS', 'journey: .btn-change-trains not found at stop 2');
            } else {
              await ctBtn.click();
              await page.waitForTimeout(400);
              const panelOpen = await page.$('#ct-panel:not([hidden])');
              if (!panelOpen) {
                flag('/train', ctvp.name, ctTheme, 'CHANGE_TRAINS', 'journey: ct-panel did not open');
              } else {
                const jBefore = await page.evaluate(() => new URLSearchParams(location.search).get('j'));
                const card = await page.$('#ct-inner .jct-card, #ct-inner .rc-card, #ct-inner button:not(#ct-close)');
                if (!card) {
                  flag('/train', ctvp.name, ctTheme, 'CHANGE_TRAINS', 'journey: no card found in ct-inner');
                } else {
                  await card.click();
                  await page.waitForTimeout(500);
                  const { jAfter, stillOpen } = await page.evaluate(() => ({
                    jAfter:   new URLSearchParams(location.search).get('j'),
                    stillOpen: !document.getElementById('ct-panel')?.hidden,
                  }));
                  if (stillOpen) flag('/train', ctvp.name, ctTheme, 'CHANGE_TRAINS', 'journey: panel stayed open after tapping card');
                  if (!jAfter || jAfter === jBefore) {
                    flag('/train', ctvp.name, ctTheme, 'CHANGE_TRAINS',
                      `journey: URL did not update to a different journey (before=?j=${jBefore} after=?j=${jAfter})`);
                  }
                }
              }
            }
          }
        } catch (e) {
          flag('/train', ctvp.name, ctTheme, 'CHANGE_TRAINS', `journey: error — ${e.message.slice(0, 120)}`);
        }
        process.stdout.write(' ✓\n');
        await page.close();
      }

      // ── B. Story ride ────────────────────────────────────────────────────────
      {
        const page = await ctSetupPage(ctTheme);
        process.stdout.write(`  change-trains story  ${ctvp.name} ${ctTheme} …`);
        try {
          try { await page.goto(BASE_URL + '/train', { waitUntil: 'networkidle', timeout: 30_000 }); }
          catch { await page.goto(BASE_URL + '/train', { waitUntil: 'domcontentloaded', timeout: 30_000 }); }
          await page.waitForTimeout(800);
          if (!await page.waitForFunction(() => !!window.__train, { timeout: 5_000 }).catch(() => false)) {
            await page.addScriptTag({ url: BASE_URL + '/train.js' });
            await page.waitForFunction(() => !!window.__train, { timeout: 5_000 }).catch(() => {});
          }
          await page.waitForTimeout(400);

          const boardBtn = await page.$('#board-random');
          if (boardBtn) { await boardBtn.click(); await page.waitForTimeout(800); }

          // Advance to stop 2
          const rq = await page.$('#btn-ride-q');
          if (rq) { await rq.click(); await page.waitForTimeout(600); }

          const stopBefore = await page.evaluate(() => (document.getElementById('current-stop')?.textContent || '').trim().slice(0, 200));
          const ctBtn = await page.$('.btn-change-trains');
          if (!ctBtn) {
            flag('/train', ctvp.name, ctTheme, 'CHANGE_TRAINS', 'story: .btn-change-trains not found at stop 2');
          } else {
            await ctBtn.click();
            await page.waitForTimeout(400);
            const panelOpen = await page.$('#ct-panel:not([hidden])');
            if (!panelOpen) {
              flag('/train', ctvp.name, ctTheme, 'CHANGE_TRAINS', 'story: ct-panel did not open');
            } else {
              const card = await page.$('#ct-inner .rc-card, #ct-inner .jct-card, #ct-inner button:not(#ct-close)');
              if (!card) {
                flag('/train', ctvp.name, ctTheme, 'CHANGE_TRAINS', 'story: no card found in ct-inner');
              } else {
                await card.click();
                await page.waitForTimeout(500);
                const { stopAfter, stillOpen } = await page.evaluate(() => ({
                  stopAfter:  (document.getElementById('current-stop')?.textContent || '').trim().slice(0, 200),
                  stillOpen:  !document.getElementById('ct-panel')?.hidden,
                }));
                if (stillOpen) flag('/train', ctvp.name, ctTheme, 'CHANGE_TRAINS', 'story: panel stayed open after tapping card');
                if (stopAfter === stopBefore) flag('/train', ctvp.name, ctTheme, 'CHANGE_TRAINS', 'story: stop content did not change after tapping card');
              }
            }
          }
        } catch (e) {
          flag('/train', ctvp.name, ctTheme, 'CHANGE_TRAINS', `story: error — ${e.message.slice(0, 120)}`);
        }
        process.stdout.write(' ✓\n');
        await page.close();
      }

      await ctx.close();
    }
  }
}

await browser.close();

// ── Build report ──────────────────────────────────────────────────────────────
const lines = [
  `# Audit Report — ${LABEL}`,
  `Generated: ${new Date().toISOString()}`,
  `Base URL: ${BASE_URL}`,
  '',
  '## Summary',
  `Total findings: **${findings.length}**`,
  '',
];

if (findings.length === 0) {
  lines.push('All checks passed. ✓');
} else {
  const ORDER = ['OVERFLOW', 'MULTIPLE_PRIMARY', 'LOW_CONTRAST', 'TEXT_TOO_SMALL', 'SENTENCE_TOO_SMALL', 'TAP_TARGET', 'TAB_OVERLAP', 'QUOTE_MISSING', 'QUOTE_BEHIND_TAB', 'PILL_MISSING', 'PILL_MISPOSITIONED', 'CHILD_OVERFLOW', 'SHEET_BTN_BEHIND_TAB', 'READER_BTN_OVERFLOW', 'READER_SHEET_OVERFLOW', 'READER_NOT_OPENED', 'STOP_OW_GAP', 'CURATED_KIND_MISSING', 'CURATED_WHY_MISSING', 'CURATED_WHY_CLIPPED', 'TRAIN_END_Q_EMPTY', 'TRAIN_DATA_MISSING', 'TRAIN_DATA_PARSE', 'RIDE_LAYOUT', 'CHANGE_TRAINS', 'RIDE_FITS', 'NO_CLIPPING', 'NOTHING_CUT', 'RIDE_TAP', 'REACHABLE', 'QUESTION_STANDS_ALONE', 'WELCOME_TOP_CLIPPED', 'WELCOME_UNREACHABLE_END', 'WELCOME_START_MISSING', 'WELCOME_START_UNREACHABLE', 'WELCOME_SUB_MISSING', 'WELCOME_SUB_PANEL', 'WELCOME_SUB_FIELD_MISSING', 'WELCOME_SUB_FIELD_INVISIBLE', 'WELCOME_NO_CHILD', 'WELCOME_NO_INNER', 'WELCOME_NO_LAST', 'CLIPPED_TEXT', 'IMG_NO_ALT', 'NO_STEP_LABELS', 'CONSOLE_ERROR'];
  const byType = {};
  for (const f of findings) (byType[f.type] = byType[f.type] ?? []).push(f);

  for (const type of [...ORDER, ...Object.keys(byType).filter(k => !ORDER.includes(k))]) {
    const items = byType[type];
    if (!items) continue;
    lines.push(`### ${type} (${items.length})`);
    lines.push('');
    for (const f of items) {
      lines.push(`- **${f.viewport}px ${f.theme}** \`${f.route}\`: ${f.detail}`);
    }
    lines.push('');
  }
}

lines.push('## Screenshots');
lines.push('');
lines.push('Viewport screenshots (before welcome overlay scroll) in `/audit/`.');
lines.push('Welcome-overlay shots: `_welcome_{390|1280}_{light|dark}.png`');
lines.push('');

const reportPath = join(ROOT, `audit-report${LABEL === 'report' ? '' : '-' + LABEL}.md`);
writeFileSync(reportPath, lines.join('\n'), 'utf8');

const icon = findings.length === 0 ? '✓' : '✗';
console.log(`\n${icon} ${findings.length} finding(s). Report: ${reportPath}\n`);
process.exit(findings.length > 0 ? 1 : 0);
