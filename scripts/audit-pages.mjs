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

    await ctx.close();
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
  const ORDER = ['OVERFLOW', 'TAP_TARGET', 'TAB_OVERLAP', 'PILL_MISSING', 'PILL_MISPOSITIONED', 'CHILD_OVERFLOW', 'SHEET_BTN_BEHIND_TAB', 'STOP_OW_GAP', 'CLIPPED_TEXT', 'IMG_NO_ALT', 'CONSOLE_ERROR'];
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
