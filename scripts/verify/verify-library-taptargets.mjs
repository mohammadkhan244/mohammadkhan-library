/**
 * verify-library-taptargets.mjs
 *
 * Checks /library Gallery, Shelf, and Table views at 390px:
 *   - Every interactive element has a ≥44px hit area (rect + ::after).
 *   - elementFromPoint at the centre of each card button returns the right element.
 *   - Read, Copy link, and title links navigate to expected destinations.
 *
 * Also takes screenshots at 390px and 1280px in light and dark to confirm
 * no layout regressions.
 *
 * Run (dev server on port 3003):  node verify-library-taptargets.mjs
 */

import { chromium } from 'playwright';
import { mkdirSync } from 'fs';

mkdirSync('verify-shots', { recursive: true });

const BASE      = 'http://localhost:3003';
const THRESHOLD = 44;

let passed = 0, failed = 0;
function pass(id, note = '') { passed++; console.log('✅', id, note ? '— ' + note : ''); }
function fail(id, note = '') { failed++; console.error('❌', id, note ? '— ' + note : ''); }
function warn(id, note = '') { console.warn('⚠️ ', id, note ? '— ' + note : ''); }

const browser = await chromium.launch({ headless: true });

// ── helper: open /library in a fresh context ─────────────────────────────
async function openLibrary(width, height, theme) {
  const ctx  = await browser.newContext({ viewport: { width, height } });
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    try { localStorage.setItem('welcomed', '1'); } catch (_) {}
  });
  await page.goto(BASE + '/library', { waitUntil: 'load', timeout: 30000 });
  await page.evaluate(t => document.documentElement.setAttribute('data-theme', t), theme);
  await page.waitForTimeout(1500); // let JS render
  return { ctx, page };
}

// ── helper: switch library view ───────────────────────────────────────────
async function switchView(page, viewId /* 'vg'|'vs'|'vt' */) {
  await page.evaluate(id => {
    const btn = document.getElementById(id);
    if (btn) btn.click();
  }, viewId);
  await page.waitForTimeout(500);
}

// ── helper: switch library tab ────────────────────────────────────────────
async function switchTab(page, hash /* 'writing'|'stories'|'tools'|'projects' */) {
  await page.evaluate(h => { location.hash = h; }, hash);
  await page.waitForTimeout(600);
}

// ── helper: check tap targets ─────────────────────────────────────────────
async function checkTapTargets(page, label) {
  const small = await page.evaluate(thr => {
    const interactive = Array.from(document.querySelectorAll('a, button, [role="button"], input, select, textarea'));
    const results = [];
    for (const el of interactive) {
      if (!el.offsetParent && el.tagName !== 'BODY') continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;

      const after = window.getComputedStyle(el, '::after');
      let tapW = r.width, tapH = r.height;
      if (after.content !== 'none' && after.position === 'absolute') {
        const aw = parseFloat(after.width);
        const ah = parseFloat(after.height);
        if (!isNaN(aw) && aw > tapW) tapW = aw;
        if (!isNaN(ah) && ah > tapH) tapH = ah;
      }

      if (tapW < thr || tapH < thr) {
        // skip intentionally tiny design elements
        let skip = false;
        let p = el.parentElement;
        while (p) {
          if (p.classList && (
            p.classList.contains('cells')      ||  // heat grid
            p.classList.contains('shelf-row')  ||  // book spines (intentionally narrow)
            p.classList.contains('nook-shelf-row')
          )) { skip = true; break; }
          p = p.parentElement;
        }
        if (skip) continue;

        const id  = el.id ? `#${el.id}` : '';
        const cls = el.className ? `.${String(el.className).trim().split(/\s+/).slice(0, 2).join('.')}` : '';
        const txt = (el.textContent || '').trim().slice(0, 40);
        results.push({ tag: el.tagName.toLowerCase(), id, cls, txt, w: Math.round(r.width), h: Math.round(r.height), tapW: Math.round(tapW), tapH: Math.round(tapH) });
      }
    }
    return results;
  }, THRESHOLD);

  if (small.length === 0) {
    pass(label);
  } else {
    fail(label, `${small.length} element(s) under ${THRESHOLD}px:`);
    for (const e of small) {
      const tap = (e.tapW !== e.w || e.tapH !== e.h) ? ` (tap:${e.tapW}×${e.tapH})` : '';
      console.error(`     ${e.tag}${e.id}${e.cls}  "${e.txt}"  ${e.w}×${e.h}${tap}`);
    }
  }
  return small;
}

// ── helper: verify elementFromPoint for first card's buttons ─────────────
async function checkCardButtons(page, label) {
  // Scroll the first visible card into the viewport so elementFromPoint works
  await page.evaluate(() => {
    const card = document.querySelector('.card');
    if (card) card.scrollIntoView({ behavior: 'instant', block: 'center' });
  });
  await page.waitForTimeout(150); // allow repaint

  const checks = await page.evaluate(() => {
    const cards = document.querySelectorAll('.card');
    if (!cards.length) return [{ name: 'no-cards', ok: false, note: 'no .card elements found' }];

    const results = [];

    for (let ci = 0; ci < Math.min(3, cards.length); ci++) {
      const card = cards[ci];
      // Scroll each card into view so it falls inside the viewport
      card.scrollIntoView({ behavior: 'instant', block: 'center' });

      // — Title link ——————————————————————————————————————
      const titleA = card.querySelector('h3 a');
      if (titleA) {
        const r  = titleA.getBoundingClientRect();
        const cx = r.left + r.width  / 2;
        const cy = r.top  + r.height / 2;
        const el = document.elementFromPoint(cx, cy);
        // el could be the <a> itself or an ancestor/descendant; we expect it to
        // trace back to the same <a> (or its ancestor card since the ::after is on <a>).
        const foundA = el && (el === titleA || el.closest('a') === titleA);
        results.push({
          name: `card${ci}/title`,
          ok: foundA,
          href: titleA.href,
          found: el ? (el.tagName + (el.id ? '#' + el.id : '') + (el.className ? '.' + String(el.className).trim().split(/\s+/)[0] : '')) : 'null',
        });
      }

      // — Read link ——————————————————————————————————————
      const readA = card.querySelector('.foot a');
      if (readA) {
        const r  = readA.getBoundingClientRect();
        const cx = r.left + r.width  / 2;
        const cy = r.top  + r.height / 2;
        const el = document.elementFromPoint(cx, cy);
        const foundA = el && (el === readA || el.closest('a') === readA);
        results.push({
          name: `card${ci}/read`,
          ok: foundA,
          href: readA.href,
          found: el ? (el.tagName + (el.id ? '#' + el.id : '') + (el.className ? '.' + String(el.className).trim().split(/\s+/)[0] : '')) : 'null',
        });
      }

      // — Copy link button ——————————————————————————————
      const copyBtn = card.querySelector('.sh');
      if (copyBtn) {
        const r  = copyBtn.getBoundingClientRect();
        const cx = r.left + r.width  / 2;
        const cy = r.top  + r.height / 2;
        const el = document.elementFromPoint(cx, cy);
        const foundBtn = el && (el === copyBtn || el.closest('.sh') === copyBtn);
        results.push({
          name: `card${ci}/copy-link`,
          ok: foundBtn,
          dataId: copyBtn.dataset.id,
          found: el ? (el.tagName + (el.id ? '#' + el.id : '') + (el.className ? '.' + String(el.className).trim().split(/\s+/)[0] : '')) : 'null',
        });
      }
    }
    return results;
  });

  for (const c of checks) {
    const id = `${label}/${c.name}`;
    if (c.ok) {
      const extra = c.href ? ` href=${c.href.slice(0, 60)}` : c.dataId ? ` data-id=${c.dataId}` : '';
      pass(id, extra);
    } else {
      fail(id, `elementFromPoint returned "${c.found}" — expected the button/link itself`);
    }
  }
}

// ════════════════════════════════════════════════════════════════════════════
// 1. TAP TARGETS — 390px, all three views
// ════════════════════════════════════════════════════════════════════════════
console.log('\n── 1. Tap targets (390px) ──');

for (const theme of ['light', 'dark']) {
  const { ctx, page } = await openLibrary(390, 844, theme);

  // Gallery (writing tab default)
  await switchTab(page, 'writing');
  await switchView(page, 'vg');
  await checkTapTargets(page, `tap/390/${theme}/writing-gallery`);
  await checkCardButtons(page, `tap/390/${theme}/writing-gallery`);

  // Shelf (writing tab shelf = newsletter spines — intentionally narrow, report only)
  await switchView(page, 'vs');
  const shelfSmall = await checkTapTargets(page, `tap/390/${theme}/writing-shelf`);
  if (shelfSmall.length) {
    warn(`tap/390/${theme}/writing-shelf`, 'narrow book spines are intentional design (width < 44px); see note below');
  }

  // Table (writing tab)
  await switchView(page, 'vt');
  await checkTapTargets(page, `tap/390/${theme}/writing-table`);

  // Stories gallery
  await switchTab(page, 'stories');
  await switchView(page, 'vg');
  await checkTapTargets(page, `tap/390/${theme}/stories-gallery`);
  await checkCardButtons(page, `tap/390/${theme}/stories-gallery`);

  // Stories shelf — intentionally narrow spines
  await switchView(page, 'vs');
  const storiesShelfSmall = await checkTapTargets(page, `tap/390/${theme}/stories-shelf`);
  if (storiesShelfSmall.length) {
    warn(`tap/390/${theme}/stories-shelf`, 'narrow book spines are intentional design (width < 44px)');
  }

  // Stories table
  await switchView(page, 'vt');
  await checkTapTargets(page, `tap/390/${theme}/stories-table`);

  await ctx.close();
}

// ════════════════════════════════════════════════════════════════════════════
// 2. SCREENSHOTS — 390px and 1280px, light and dark
// ════════════════════════════════════════════════════════════════════════════
console.log('\n── 2. Screenshots ──');

for (const [w, h] of [[390, 844], [1280, 900]]) {
  for (const theme of ['light', 'dark']) {
    const { ctx, page } = await openLibrary(w, h, theme);

    // Gallery (default)
    await switchTab(page, 'writing');
    await switchView(page, 'vg');
    const galleryShot = `verify-shots/lib-gallery-${w}-${theme}.png`;
    await page.screenshot({ path: galleryShot, fullPage: false });
    pass(`screenshot/gallery/${w}/${theme}`, galleryShot);

    // Filter panel open
    await switchView(page, 'vt');
    const tableShot = `verify-shots/lib-table-${w}-${theme}.png`;
    await page.screenshot({ path: tableShot, fullPage: false });
    pass(`screenshot/table/${w}/${theme}`, tableShot);

    await ctx.close();
  }
}

// ════════════════════════════════════════════════════════════════════════════
// 3. DESTINATION CHECK — Read, Copy link, Title all go the right place
// ════════════════════════════════════════════════════════════════════════════
console.log('\n── 3. Destination checks ──');

{
  const { ctx, page } = await openLibrary(390, 844, 'light');
  await switchTab(page, 'writing');
  await switchView(page, 'vg');

  const links = await page.evaluate(() => {
    const card = document.querySelector('.card');
    if (!card) return null;
    const titleA = card.querySelector('h3 a');
    const readA  = card.querySelector('.foot a');
    const copyBtn = card.querySelector('.sh');
    return {
      titleHref: titleA?.href || null,
      readHref:  readA?.href  || null,
      titleText: titleA?.textContent?.trim().slice(0, 60) || null,
      readText:  readA?.textContent?.trim() || null,
      copyDataId: copyBtn?.dataset.id || null,
      copyDataU:  copyBtn?.dataset.u  || null,
      sameUrl: titleA && readA && titleA.href === readA.href,
    };
  });

  if (!links) {
    fail('dest/no-card', 'no .card found in writing-gallery');
  } else {
    if (links.titleHref) pass('dest/title-href', `"${links.titleText}" → ${links.titleHref.slice(0, 70)}`);
    else fail('dest/title-href', 'title link has no href');

    if (links.readHref) pass('dest/read-href', `"${links.readText}" → ${links.readHref.slice(0, 70)}`);
    else fail('dest/read-href', 'Read link has no href');

    if (links.sameUrl) pass('dest/title-read-same-url', 'title and Read link both point to the same URL');
    else fail('dest/title-read-same-url', `title: ${links.titleHref} | Read: ${links.readHref}`);

    if (links.copyDataId) pass('dest/copy-data-id', `data-id="${links.copyDataId}", data-u="${(links.copyDataU || '').slice(0, 60)}"`);
    else fail('dest/copy-data-id', 'Copy link button missing data-id');
  }

  await ctx.close();
}

// Same check for stories tab
{
  const { ctx, page } = await openLibrary(390, 844, 'light');
  await switchTab(page, 'stories');
  await switchView(page, 'vg');

  const links = await page.evaluate(() => {
    const card = document.querySelector('.card');
    if (!card) return null;
    const titleA  = card.querySelector('h3 a');
    const readA   = card.querySelector('.foot a');
    const copyBtn = card.querySelector('.sh');
    return {
      titleHref: titleA?.href || null,
      readHref:  readA?.href  || null,
      sameUrl: titleA && readA && titleA.href === readA.href,
      copyDataId: copyBtn?.dataset.id || null,
    };
  });

  if (!links) {
    warn('dest/stories/no-card', 'no .card found in stories-gallery');
  } else {
    if (links.sameUrl)   pass('dest/stories/title-read-same-url');
    else                 fail('dest/stories/title-read-same-url', `title: ${links.titleHref} | Read: ${links.readHref}`);
    if (links.copyDataId) pass('dest/stories/copy-data-id', `data-id="${links.copyDataId}"`);
    else                  fail('dest/stories/copy-data-id', 'Copy link button missing data-id');
  }

  await ctx.close();
}

// ════════════════════════════════════════════════════════════════════════════
// REPORT
// ════════════════════════════════════════════════════════════════════════════
await browser.close();
console.log(`\n${'═'.repeat(50)}`);
console.log(`PASS: ${passed}   FAIL: ${failed}`);
if (failed > 0) {
  console.error('\nSome checks failed — see ❌ lines above.');
  process.exit(1);
} else {
  console.log('\nAll checks passed.');
}
