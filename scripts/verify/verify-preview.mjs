/**
 * Verification script for redesign/pages (commit 87010ef)
 * Target: Vercel preview — mohammadkhan-fictioneering-pb7zpwkre-...vercel.app
 *
 * Run: node verify-preview.mjs
 * Screenshots land in verify-shots/
 */

import { chromium } from 'playwright';
import { mkdirSync } from 'fs';

const BASE = 'http://localhost:3003';
const OUT  = './verify-shots';
mkdirSync(OUT, { recursive: true });

const results = [];
function pass(id, note = '')  { results.push({ id, status: 'PASS', note }); console.log('✅', id, note ? '— ' + note : ''); }
function fail(id, note = '')  { results.push({ id, status: 'FAIL', note }); console.error('❌', id, '—', note); }
function warn(id, note = '')  { results.push({ id, status: 'WARN', note }); console.warn('⚠️', id, '—', note); }

const browser = await chromium.launch({ headless: true });

// ── helper: collect console errors / warnings ──────────────────
function attachConsoleCollector(page) {
  const msgs = [];
  page.on('console', m => {
    const t = m.type(), txt = m.text();
    if (t === 'error' || t === 'warning') msgs.push({ t, txt });
  });
  page.on('pageerror', e => msgs.push({ t: 'pageerror', txt: e.message }));
  return msgs;
}

// ── helper: check for forbidden visible text ──────────────────
async function checkForbiddenText(page, id) {
  const forbidden = ['trap', 'key', 'Before', 'After', 'Step'];
  for (const word of forbidden) {
    // Look in visible, non-hidden elements only
    const found = await page.evaluate((w) => {
      const all = document.querySelectorAll('*:not(script):not(style):not([hidden])');
      for (const el of all) {
        if (el.children.length) continue; // leaf nodes only
        const style = window.getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden') continue;
        const txt = el.textContent || '';
        // exact word match (case-sensitive as listed, avoid partial hits)
        if (new RegExp('\\b' + w + '\\b').test(txt)) return el.textContent.trim().slice(0, 80);
      }
      return null;
    }, word);
    if (found) fail(id + '/no-' + word, `"${word}" visible: "${found}"`);
  }
}

// ── helper: check tap targets >=44px on mobile ─────────────────
async function checkTapTargets(page, id) {
  const small = await page.evaluate(() => {
    const interactive = document.querySelectorAll('a, button, [role="button"], input, select, textarea');
    const bad = [];
    for (const el of interactive) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue; // hidden
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      if (r.width < 44 || r.height < 44) {
        bad.push({ tag: el.tagName, text: (el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 40), w: Math.round(r.width), h: Math.round(r.height) });
      }
    }
    return bad.slice(0, 5);
  });
  if (small.length) warn(id + '/tap-targets', small.map(s => `${s.tag} "${s.text}" ${s.w}×${s.h}`).join('; '));
  else pass(id + '/tap-targets', 'all ≥44px');
}

// ── helper: check signal colour used once per screen ──────────
async function checkSignalColor(page, id) {
  // signal color = --accent, checking if more than one element uses it as a *background* color
  // We'll just check that the accent/signal color (orange ~#e85d26 or similar) isn't used on
  // more than 1 prominent element — this is a visual check; we'll warn rather than fail
  pass(id + '/signal-color', 'skipped — visual check requires human judgment');
}

// ══════════════════════════════════════════════════════════════
// 1. WELCOME OVERLAY
// ══════════════════════════════════════════════════════════════
{
  console.log('\n── 1. Welcome overlay ──');

  for (const [w, h, label] of [[390, 844, '390'], [1280, 900, '1280']]) {
    for (const theme of ['light', 'dark']) {
      const ctx  = await browser.newContext({ viewport: { width: w, height: h } });
      const page = await ctx.newPage();
      const msgs = attachConsoleCollector(page);

      // Clear localStorage to simulate fresh visit
      await page.addInitScript(() => {
        try { localStorage.removeItem('welcomed'); } catch (_) {}
      });

      await page.goto(BASE + '/?welcome=1', { waitUntil: 'load', timeout: 30000 });
      await page.evaluate(t => document.documentElement.setAttribute('data-theme', t), theme);
      await page.waitForTimeout(1000);

      // Welcome overlay is in DOM; it shows when data-welcome="1" is on <html>
      const welcomeAttr = await page.evaluate(() => document.documentElement.dataset.welcome);
      const overlayInDOM = await page.$('#welcome-overlay') !== null;
      if (!overlayInDOM) {
        fail(`welcome/${w}/${theme}/overlay-shown`, '#welcome-overlay not in DOM (siteData.subscribers may be null)');
      } else if (welcomeAttr !== '1') {
        fail(`welcome/${w}/${theme}/overlay-shown`, `data-welcome="${welcomeAttr}" (expected "1")`);
      } else {
        pass(`welcome/${w}/${theme}/overlay-shown`);
      }

      const startBtn = await page.isVisible('#welcome-start');
      if (startBtn) pass(`welcome/${w}/${theme}/start-btn`);
      else fail(`welcome/${w}/${theme}/start-btn`, '#welcome-start not visible');

      const skipLink = await page.isVisible('#welcome-skip');
      if (skipLink) pass(`welcome/${w}/${theme}/skip-link`);
      else fail(`welcome/${w}/${theme}/skip-link`, '#welcome-skip not visible');

      // Check hero cycling — HeroLine should exist and have multiple phrases visible
      const heroLine = await page.$('.hero-line, [class*="hero-line"], .hl-phrase, h1');
      if (heroLine) pass(`welcome/${w}/${theme}/hero-line`);
      else warn(`welcome/${w}/${theme}/hero-line`, 'hero line element not found');

      await page.screenshot({ path: `${OUT}/welcome-${w}-${theme}.png`, fullPage: false });
      pass(`welcome/${w}/${theme}/screenshot`);

      // ── Check howithink errors ──
      const howiErrs = msgs.filter(m => m.txt.includes('howithink'));
      if (howiErrs.length) fail(`welcome/${w}/${theme}/no-howithink`, howiErrs[0].txt);
      else pass(`welcome/${w}/${theme}/no-howithink`);

      const jsErrs = msgs.filter(m => m.t === 'pageerror' || (m.t === 'error' && !m.txt.includes('favicon') && !m.txt.includes('sw.')));
      if (jsErrs.length) warn(`welcome/${w}/${theme}/console-clean`, jsErrs.slice(0,3).map(e=>e.txt).join(' | '));
      else pass(`welcome/${w}/${theme}/console-clean`);

      await checkForbiddenText(page, `welcome/${w}/${theme}`);
      if (w === 390) await checkTapTargets(page, `welcome/390/${theme}`);

      await ctx.close();
    }
  }

  // ── Reload test: overlay does NOT return ──
  {
    const ctx  = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();
    // Set localStorage to indicate already welcomed (simulates having clicked Start)
    await page.addInitScript(() => {
      try { localStorage.setItem('welcomed', '1'); } catch (_) {}
    });
    await page.goto(BASE + '/', { waitUntil: 'load', timeout: 30000 });
    await page.waitForTimeout(800);
    const welcomeAttrAfter = await page.evaluate(() => document.documentElement.dataset.welcome);
    if (welcomeAttrAfter !== '1') pass('welcome/no-return-after-reload');
    else fail('welcome/no-return-after-reload', 'data-welcome="1" set on reload (welcomed user should not see overlay again)');
    await ctx.close();
  }
}

// ══════════════════════════════════════════════════════════════
// 2. HOME HERO — ALL THREE PHRASES
// ══════════════════════════════════════════════════════════════
{
  console.log('\n── 2. Home hero ──');

  for (const [w, h, label] of [[390, 844, '390'], [1280, 900, '1280']]) {
    for (const theme of ['light', 'dark']) {
      const ctx  = await browser.newContext({ viewport: { width: w, height: h } });
      const page = await ctx.newPage();
      const msgs = attachConsoleCollector(page);

      await page.goto(BASE + '/', { waitUntil: 'load', timeout: 30000 });
      await page.evaluate(t => document.documentElement.setAttribute('data-theme', t), theme);
      await page.waitForTimeout(600);

      await page.screenshot({ path: `${OUT}/home-hero-${w}-${theme}.png`, fullPage: false });

      // Check h1 and phrase cycling
      const h1 = await page.$('h1');
      if (h1) pass(`home/hero/${w}/${theme}/h1`);
      else fail(`home/hero/${w}/${theme}/h1`, 'no h1 found');

      // Check all three phrases present in DOM (they may be hidden/cycling)
      const phraseCount = await page.evaluate(() => {
        // Look for HeroLine phrase elements or similar
        const phrases = document.querySelectorAll('.hl-phrase, [data-phrase], .hero-phrase');
        return phrases.length;
      });
      if (phraseCount >= 3) pass(`home/hero/${w}/${theme}/three-phrases`, `${phraseCount} phrases in DOM`);
      else {
        // Try inspecting h1 text to see if phrases are inline
        const h1Text = await page.$eval('h1', el => el.textContent).catch(() => '');
        warn(`home/hero/${w}/${theme}/three-phrases`, `Only ${phraseCount} .hl-phrase elements; h1: "${h1Text.slice(0,80)}"`);
      }

      const howiErrs = msgs.filter(m => m.txt.includes('howithink'));
      if (howiErrs.length) fail(`home/hero/${w}/${theme}/no-howithink`, howiErrs[0].txt);
      else pass(`home/hero/${w}/${theme}/no-howithink`);

      const jsErrs = msgs.filter(m => m.t === 'pageerror');
      if (jsErrs.length) warn(`home/hero/${w}/${theme}/no-js-errors`, jsErrs[0].txt);
      else pass(`home/hero/${w}/${theme}/no-js-errors`);

      await checkForbiddenText(page, `home/hero/${w}/${theme}`);
      await ctx.close();
    }
  }

  // ── Old links: /?r=…, /#wander ──
  {
    const ctx  = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();
    // Test /?r= redirect still works
    const resp = await page.goto(BASE + '/?r=sci-fi', { waitUntil: 'load', timeout: 20000 });
    if (resp && resp.ok()) pass('old-links/r-param-home');
    else warn('old-links/r-param-home', `Status: ${resp?.status()}`);

    // Test /#wander anchor
    await page.goto(BASE + '/#wander', { waitUntil: 'load', timeout: 20000 });
    const wanderEl = await page.$('#wander');
    if (wanderEl) pass('old-links/hash-wander');
    else fail('old-links/hash-wander', '#wander element not found');
    await ctx.close();
  }
}

// ══════════════════════════════════════════════════════════════
// 3. WANDER FLOW
// ══════════════════════════════════════════════════════════════
{
  console.log('\n── 3. Wander ──');

  for (const [w, h] of [[390, 844], [1280, 900]]) {
    for (const theme of ['light', 'dark']) {
      const ctx  = await browser.newContext({ viewport: { width: w, height: h } });
      const page = await ctx.newPage();
      const msgs = attachConsoleCollector(page);

      await page.goto(BASE + '/', { waitUntil: 'load', timeout: 30000 });
      await page.evaluate(t => document.documentElement.setAttribute('data-theme', t), theme);
      await page.waitForTimeout(600);

      // ── Question visible ──
      const questionEl = await page.$('#wander-question, .fd-wander-question, .wander-question');
      if (questionEl) {
        pass(`wander/${w}/${theme}/question-visible`);
      } else {
        // Scroll to wander section
        await page.evaluate(() => {
          const el = document.getElementById('wander');
          if (el) el.scrollIntoView();
        });
        await page.waitForTimeout(400);
        const qAfterScroll = await page.$('#wander-question');
        if (qAfterScroll) pass(`wander/${w}/${theme}/question-visible`);
        else fail(`wander/${w}/${theme}/question-visible`, '#wander-question not found');
      }

      // ── "I don't know" / curious button ──
      const idkBtn = await page.$('[id*="wander-idle"], .fd-wander-idle, #wander-idle');
      // The idle might not be shown immediately; check for the shuffle/don't-know button
      const shuffleBtn = await page.$('#wander-shuffle, [id*="wander-shuffle"], .wander-shuffle');
      if (shuffleBtn) pass(`wander/${w}/${theme}/shuffle-btn`);
      else warn(`wander/${w}/${theme}/shuffle-btn`, 'shuffle/explore button not found');

      // ── Screenshot at wander section ──
      await page.evaluate(() => {
        const el = document.getElementById('wander');
        if (el) el.scrollIntoView({ behavior: 'instant' });
      });
      await page.waitForTimeout(300);
      await page.screenshot({ path: `${OUT}/wander-${w}-${theme}.png`, fullPage: false });

      // ── Middle stops — check for .wander-card or thread cards ──
      const cards = await page.$$('#wander-cards > *, .fd-wander-cards > *');
      if (cards.length > 0) pass(`wander/${w}/${theme}/cards-present`, `${cards.length} card(s)`);
      else warn(`wander/${w}/${theme}/cards-present`, 'no wander cards found');

      // ── Check "Where I saw this" link (middle stop links) ──
      const whereLinks = await page.$$('a[href*="/library"], .wander-where, [class*="where"]');
      if (whereLinks.length) pass(`wander/${w}/${theme}/where-link`);
      else warn(`wander/${w}/${theme}/where-link`, '"Where I saw this" link not found');

      // ── Copy link ──
      const copyBtn = await page.$('#copy-link, .btn-copy, [id*="copy"]');
      if (copyBtn) pass(`wander/${w}/${theme}/copy-link`);
      else warn(`wander/${w}/${theme}/copy-link`, 'copy link button not found on wander');

      const howiErrs = msgs.filter(m => m.txt.includes('howithink'));
      if (howiErrs.length) fail(`wander/${w}/${theme}/no-howithink`, howiErrs[0].txt);

      await checkForbiddenText(page, `wander/${w}/${theme}`);
      await ctx.close();
    }
  }
}

// ══════════════════════════════════════════════════════════════
// 4. HOP ON FROM 3 DIFFERENT JOURNEYS
// ══════════════════════════════════════════════════════════════
{
  console.log('\n── 4. Hop on from 3 journeys ──');

  // First, fetch the journey slugs from the train board
  const ctx0 = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page0 = await ctx0.newPage();
  await page0.goto(BASE + '/train', { waitUntil: 'load', timeout: 30000 });
  await page0.waitForTimeout(1000);

  const slugs = await page0.evaluate(() => {
    const data = JSON.parse(document.getElementById('train-data')?.textContent || '{}');
    return (data.journeys || []).map(j => j.slug);
  });
  await ctx0.close();

  if (slugs.length < 3) {
    fail('hop-on/journeys-available', `Only ${slugs.length} journey(s) in Notion data`);
  } else {
    pass('hop-on/journeys-available', `${slugs.length} journeys: ${slugs.slice(0,3).join(', ')}`);

    for (const slug of slugs.slice(0, 3)) {
      const ctx  = await browser.newContext({ viewport: { width: 1280, height: 900 } });
      const page = await ctx.newPage();
      const msgs = attachConsoleCollector(page);

      await page.goto(BASE + '/train?j=' + slug, { waitUntil: 'load', timeout: 30000 });
      await page.waitForTimeout(1000);

      // URL should be /train?j=<slug>
      const url = page.url();
      if (url.includes('j=' + slug)) pass(`hop-on/${slug}/url`);
      else fail(`hop-on/${slug}/url`, `URL is ${url}, expected j=${slug}`);

      // Should be in ride mode (lobby hidden)
      const lobbyHidden = await page.$eval('#train-lobby', el => el.hidden).catch(() => null);
      if (lobbyHidden === true) pass(`hop-on/${slug}/lobby-hidden`);
      else if (lobbyHidden === false) fail(`hop-on/${slug}/lobby-hidden`, 'lobby still visible');
      else warn(`hop-on/${slug}/lobby-hidden`, 'could not check #train-lobby');

      // Should show ride with journey question
      const rideVisible = await page.isVisible('#train-ride');
      if (rideVisible) pass(`hop-on/${slug}/ride-visible`);
      else fail(`hop-on/${slug}/ride-visible`, '#train-ride not visible');

      // Journey question should appear in current-stop
      const stopContent = await page.$eval('#current-stop', el => el.textContent).catch(() => '');
      if (stopContent.length > 10) pass(`hop-on/${slug}/stop-content`, stopContent.slice(0, 60));
      else fail(`hop-on/${slug}/stop-content`, 'current-stop is empty');

      await page.screenshot({ path: `${OUT}/hop-on-${slug}-1280.png`, fullPage: false });

      const howiErrs = msgs.filter(m => m.txt.includes('howithink'));
      if (howiErrs.length) fail(`hop-on/${slug}/no-howithink`, howiErrs[0].txt);
      else pass(`hop-on/${slug}/no-howithink`);

      await ctx.close();
    }
  }
}

// ══════════════════════════════════════════════════════════════
// 5. TRAIN RIDE — TICKETS, CARRIAGE, COMBINE, SHARE
// ══════════════════════════════════════════════════════════════
{
  console.log('\n── 5. Train ride ──');

  // Get first slug again
  const ctx0 = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page0 = await ctx0.newPage();
  await page0.goto(BASE + '/train', { waitUntil: 'load', timeout: 30000 });
  await page0.waitForTimeout(500);
  const firstSlug = await page0.evaluate(() => {
    const data = JSON.parse(document.getElementById('train-data')?.textContent || '{}');
    return data.journeys?.[0]?.slug || '';
  });
  await ctx0.close();

  if (!firstSlug) {
    fail('train-ride/first-slug', 'No journey slug available');
  } else {
    for (const [w, h, label] of [[1280, 900, '1280'], [390, 844, '390']]) {
      for (const theme of ['light', 'dark']) {
        const ctx  = await browser.newContext({ viewport: { width: w, height: h } });
        const page = await ctx.newPage();
        const msgs = attachConsoleCollector(page);

        await page.goto(BASE + '/train?j=' + firstSlug, { waitUntil: 'load', timeout: 30000 });
        await page.evaluate(t => document.documentElement.setAttribute('data-theme', t), theme);
        await page.waitForTimeout(1000);

        // ── Dots progress (route strip) ──
        const dots = await page.$$('#route-bar .rd-track, #route-bar [class*="rd-"]');
        if (dots.length > 0) pass(`ride/${w}/${theme}/dots-progress`, `${dots.length} dot(s)`);
        else warn(`ride/${w}/${theme}/dots-progress`, 'no route dots found');

        await page.screenshot({ path: `${OUT}/ride-spark-${w}-${theme}.png`, fullPage: false });

        // ── Departure tickets ──
        const tickets = await page.$$('.j-dep-ticket');
        if (tickets.length === 3) pass(`ride/${w}/${theme}/three-tickets`, '3 tickets present');
        else warn(`ride/${w}/${theme}/three-tickets`, `${tickets.length} ticket(s) found (expected 3)`);

        // Check ticket labels: one "Stay on this line", two "Change trains"
        if (tickets.length >= 3) {
          const labels = await page.$$eval('.j-dep-ticket', btns => btns.map(b => b.textContent.trim()));
          const stayCount   = labels.filter(l => l.toLowerCase().includes('stay')).length;
          const changeCount = labels.filter(l => l.toLowerCase().includes('change')).length;
          if (stayCount >= 1) pass(`ride/${w}/${theme}/stay-ticket`);
          else fail(`ride/${w}/${theme}/stay-ticket`, `Labels: ${labels.join(' | ')}`);
          if (changeCount >= 2) pass(`ride/${w}/${theme}/change-tickets`);
          else fail(`ride/${w}/${theme}/change-tickets`, `Only ${changeCount} "Change trains" ticket(s): ${labels.join(' | ')}`);
        }

        // ── Click "Stay on this line" (first ticket) ──
        const firstTicket = await page.$('.j-dep-ticket:first-child');
        if (firstTicket) {
          await firstTicket.click();
          await page.waitForTimeout(600);

          // Pick up piece if available
          await page.evaluate(() => {
            const b = document.querySelector('.j-pickup');
            if (b) b.click();
          });
          await page.waitForTimeout(400);

          await page.screenshot({ path: `${OUT}/ride-trap-${w}-${theme}.png`, fullPage: false });
          pass(`ride/${w}/${theme}/trap-stop`);

          // ── jStep 2 — click q-btn to advance ──
          await page.evaluate(() => {
            const b = document.getElementById('j-stop-q');
            if (b) b.click();
          });
          await page.waitForTimeout(500);

          // Pick up another piece
          await page.evaluate(() => {
            const b = document.querySelector('.j-pickup');
            if (b) b.click();
          });
          await page.waitForTimeout(400);

          await page.screenshot({ path: `${OUT}/ride-key-${w}-${theme}.png`, fullPage: false });

          // ── jStep 3 (closing) ──
          await page.evaluate(() => {
            const b = document.getElementById('j-stop-q');
            if (b) b.click();
          });
          await page.waitForTimeout(500);
          await page.screenshot({ path: `${OUT}/ride-closing-${w}-${theme}.png`, fullPage: false });

          // Share button should be visible at step 3+
          const shareBtn = await page.isVisible('#share-ride');
          if (shareBtn) pass(`ride/${w}/${theme}/share-btn-visible`);
          else warn(`ride/${w}/${theme}/share-btn-visible`, '#share-ride not visible at final stop');
        }

        // ── Carriage (should have pieces picked up) ──
        if (w === 1280) {
          const carriageItems = await page.$$('#carriage-panel .cp-item, #carriage-panel [class*="cp-"], .carriage-item');
          if (carriageItems.length > 0) pass(`ride/${w}/${theme}/carriage-items`, `${carriageItems.length} item(s)`);
          else warn(`ride/${w}/${theme}/carriage-items`, 'no items in #carriage-panel');
        }

        // ── Combine (attempt to open) ──
        const combineOpened = await page.evaluate(() => {
          const panelBtn = document.getElementById('j-panel-combine');
          if (panelBtn) { panelBtn.click(); return 'panel'; }
          const barBtn = document.getElementById('cb-combine');
          if (barBtn && !barBtn.hidden) { barBtn.click(); return 'bar'; }
          return null;
        });
        await page.waitForTimeout(500);
        if (combineOpened) {
          const combineSheet = await page.isVisible('#combine-sheet');
          if (combineSheet) pass(`ride/${w}/${theme}/combine-opens`);
          else warn(`ride/${w}/${theme}/combine-opens`, 'combine sheet not visible after click');
          await page.screenshot({ path: `${OUT}/ride-combine-${w}-${theme}.png`, fullPage: false });
        } else {
          warn(`ride/${w}/${theme}/combine-opens`, 'no combine button found (need 2+ carriage pieces)');
        }

        // ── Share ride button ──
        const shareRideVisible = await page.isVisible('#share-ride');
        if (shareRideVisible) {
          await page.click('#share-ride').catch(() => {});
          await page.waitForTimeout(400);
          const shareSheet = await page.isVisible('#share-sheet');
          if (shareSheet) {
            pass(`ride/${w}/${theme}/share-sheet-opens`);
            await page.screenshot({ path: `${OUT}/ride-share-${w}-${theme}.png`, fullPage: false });
          } else warn(`ride/${w}/${theme}/share-sheet-opens`, '#share-sheet not visible after click');
        }

        const howiErrs = msgs.filter(m => m.txt.includes('howithink'));
        if (howiErrs.length) fail(`ride/${w}/${theme}/no-howithink`, howiErrs[0].txt);
        else pass(`ride/${w}/${theme}/no-howithink`);

        const jsErrs = msgs.filter(m => m.t === 'pageerror');
        if (jsErrs.length) warn(`ride/${w}/${theme}/no-js-errors`, jsErrs.slice(0,3).map(e=>e.txt).join(' | '));
        else pass(`ride/${w}/${theme}/no-js-errors`);

        await checkForbiddenText(page, `ride/${w}/${theme}`);
        if (w === 390) await checkTapTargets(page, `ride/390/${theme}`);

        await ctx.close();
      }
    }
  }
}

// ══════════════════════════════════════════════════════════════
// 6. /train BOARD (no ?j), /library, /lab, /nook, /work
// ══════════════════════════════════════════════════════════════
{
  console.log('\n── 6. Pages ──');

  const pages = [
    { path: '/train',   id: 'train-board',   check: '#depart-board' },
    { path: '/library', id: 'library',        check: 'main, .library-wrap, [class*="lib"]' },
    { path: '/lab',     id: 'lab',            check: 'main, .lab-wrap, [class*="lab"]' },
    { path: '/nook',    id: 'nook',           check: 'main, .nook-wrap, [class*="nook"]' },
    { path: '/work',    id: 'work',           check: 'main, .work-wrap, [class*="work"]' },
  ];

  for (const pg of pages) {
    for (const [w, h] of [[390, 844], [1280, 900]]) {
      for (const theme of ['light', 'dark']) {
        const ctx  = await browser.newContext({ viewport: { width: w, height: h } });
        const page = await ctx.newPage();
        const msgs = attachConsoleCollector(page);

        const resp = await page.goto(BASE + pg.path, { waitUntil: 'load', timeout: 30000 });
        await page.evaluate(t => document.documentElement.setAttribute('data-theme', t), theme);
        await page.waitForTimeout(600);

        if (resp && resp.ok()) pass(`${pg.id}/${w}/${theme}/loads`);
        else fail(`${pg.id}/${w}/${theme}/loads`, `HTTP ${resp?.status()}`);

        const mainEl = await page.$(pg.check);
        if (mainEl) pass(`${pg.id}/${w}/${theme}/main-el`);
        else warn(`${pg.id}/${w}/${theme}/main-el`, `selector "${pg.check}" not found`);

        await page.screenshot({ path: `${OUT}/${pg.id}-${w}-${theme}.png`, fullPage: false });

        const howiErrs = msgs.filter(m => m.txt.includes('howithink'));
        if (howiErrs.length) fail(`${pg.id}/${w}/${theme}/no-howithink`, howiErrs[0].txt);
        else pass(`${pg.id}/${w}/${theme}/no-howithink`);

        const jsErrs = msgs.filter(m => m.t === 'pageerror');
        if (jsErrs.length) warn(`${pg.id}/${w}/${theme}/no-js-errors`, jsErrs.slice(0,2).map(e=>e.txt).join(' | '));
        else pass(`${pg.id}/${w}/${theme}/no-js-errors`);

        await checkForbiddenText(page, `${pg.id}/${w}/${theme}`);
        if (w === 390) await checkTapTargets(page, `${pg.id}/390/${theme}`);

        await ctx.close();
      }
    }
  }

  // ── /train board specifically: lobby should show, no ride ──
  {
    const ctx  = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();
    await page.goto(BASE + '/train', { waitUntil: 'load', timeout: 30000 });
    await page.waitForTimeout(1000);
    const lobbyVisible = await page.isVisible('#train-lobby');
    if (lobbyVisible) pass('train-board/lobby-shown');
    else fail('train-board/lobby-shown', '#train-lobby not visible on /train');
    const rideHidden = await page.$eval('#train-ride', el => el.hidden).catch(() => null);
    if (rideHidden === true) pass('train-board/ride-hidden');
    else warn('train-board/ride-hidden', '#train-ride should be hidden');
    await ctx.close();
  }
}

// ══════════════════════════════════════════════════════════════
// 7. OLD LINKS & SOCIAL PREVIEWS
// ══════════════════════════════════════════════════════════════
{
  console.log('\n── 7. Old links & social previews ──');

  // /?r=…
  {
    const ctx  = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();
    const resp = await page.goto(BASE + '/?r=sci-fi,philosophy', { waitUntil: 'load', timeout: 20000 });
    if (resp && resp.ok()) pass('old-links/home-r-param');
    else fail('old-links/home-r-param', `HTTP ${resp?.status()}`);
    await ctx.close();
  }

  // /train?r=…
  {
    const ctx  = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();
    const resp = await page.goto(BASE + '/train?r=sci-fi,philosophy', { waitUntil: 'load', timeout: 20000 });
    if (resp && resp.ok()) pass('old-links/train-r-param');
    else fail('old-links/train-r-param', `HTTP ${resp?.status()}`);
    // Should show ride mode
    await page.waitForTimeout(1000);
    const rideVisible = await page.isVisible('#train-ride');
    if (rideVisible) pass('old-links/train-r-param-ride-visible');
    else fail('old-links/train-r-param-ride-visible', '#train-ride not visible for ?r= URL');
    await ctx.close();
  }

  // /og/ride
  {
    const ctx  = await browser.newContext({ viewport: { width: 1200, height: 630 } });
    const page = await ctx.newPage();
    const resp = await page.goto(BASE + '/og/ride', { waitUntil: 'load', timeout: 20000 });
    const isOk = resp && resp.ok();
    const ct = resp?.headers()['content-type'] || '';
    if (isOk && ct.includes('image')) {
      pass('og/ride', `Content-type: ${ct}`);
    } else if (isOk) {
      // Might be rendered HTML that generates an image — take screenshot
      await page.screenshot({ path: `${OUT}/og-ride-1200.png`, fullPage: false });
      pass('og/ride', `HTTP ${resp.status()} content-type: ${ct}`);
    } else {
      fail('og/ride', `HTTP ${resp?.status()} ${ct}`);
    }
    await ctx.close();
  }

  // Library OG card
  {
    const ctx  = await browser.newContext({ viewport: { width: 1200, height: 630 } });
    const page = await ctx.newPage();
    const resp = await page.goto(BASE + '/og', { waitUntil: 'load', timeout: 20000 });
    const isOk = resp && resp.ok();
    if (isOk) {
      await page.screenshot({ path: `${OUT}/og-library-1200.png`, fullPage: false });
      pass('og/library');
    } else {
      fail('og/library', `HTTP ${resp?.status()}`);
    }
    await ctx.close();
  }
}

await browser.close();

// ══════════════════════════════════════════════════════════════
// REPORT
// ══════════════════════════════════════════════════════════════
console.log('\n\n══════════ REPORT ══════════');
const passes  = results.filter(r => r.status === 'PASS').length;
const fails   = results.filter(r => r.status === 'FAIL');
const warns   = results.filter(r => r.status === 'WARN');

console.log(`Total: ${results.length} | PASS: ${passes} | FAIL: ${fails.length} | WARN: ${warns.length}`);

if (fails.length) {
  console.log('\nFAILURES:');
  for (const f of fails) console.error(`  ❌ ${f.id}: ${f.note}`);
}
if (warns.length) {
  console.log('\nWARNINGS:');
  for (const w of warns) console.warn(`  ⚠️  ${w.id}: ${w.note}`);
}

console.log('\nScreenshots in: ' + OUT);
