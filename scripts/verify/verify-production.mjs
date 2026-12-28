/**
 * verify-production.mjs
 *
 * Post-deploy smoke test for https://mohammadkhan-library.vercel.app
 * Run:  node verify-production.mjs
 */

import { chromium } from 'playwright';
import { mkdirSync } from 'fs';

mkdirSync('verify-shots', { recursive: true });

const BASE = 'https://mohammadkhan-library.vercel.app';
const TIMEOUT = 30000;

let passed = 0, failed = 0;
const errors = [];
function pass(id, note = '') { passed++; console.log('✅', id, note ? '— ' + note : ''); }
function fail(id, note = '') { failed++; errors.push(`${id}: ${note}`); console.error('❌', id, note ? '— ' + note : ''); }
function warn(id, note = '') { console.warn('⚠️ ', id, note ? '— ' + note : ''); }

const browser = await chromium.launch({ headless: true });

// ── open page, optionally clear localStorage (simulate first visit) ────────
async function openPage(url, { width = 390, height = 844, theme = 'light', clearStorage = false } = {}) {
  const ctx  = await browser.newContext({ viewport: { width, height } });
  const page = await ctx.newPage();
  if (clearStorage) {
    await page.addInitScript(() => {
      try { localStorage.clear(); } catch (_) {}
    });
  } else {
    await page.addInitScript(() => {
      try { localStorage.setItem('welcomed', '1'); } catch (_) {}
    });
  }
  const consoleErrors = [];
  page.on('console', msg => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', err => consoleErrors.push(err.message));
  await page.goto(url, { waitUntil: 'load', timeout: TIMEOUT });
  await page.evaluate(t => document.documentElement.setAttribute('data-theme', t), theme);
  await page.waitForTimeout(2000);
  return { ctx, page, consoleErrors };
}

// ═══════════════════════════════════════════════════════════════════════════
// D1. Welcome overlay
// ═══════════════════════════════════════════════════════════════════════════
console.log('\n── D1. Welcome overlay ──');
{
  // First visit (no welcomed key)
  const { ctx, page } = await openPage(BASE + '/', { clearStorage: true });
  const overlayVisible = await page.evaluate(() => {
    const ov = document.querySelector('.welcome-overlay, [class*="welcome"], #welcome-overlay');
    if (ov) return !ov.hidden && getComputedStyle(ov).display !== 'none';
    // Also check for the fd-overlay pattern
    const fd = document.querySelector('.fd-overlay, .fd-welcome');
    if (fd) return !fd.hidden && getComputedStyle(fd).display !== 'none';
    return false;
  });
  if (overlayVisible) pass('D1/overlay-first-visit', 'overlay present on first visit');
  else                fail('D1/overlay-first-visit', 'welcome overlay not found on first visit');
  await ctx.close();

  // Second visit (welcomed key set)
  const { ctx: ctx2, page: page2 } = await openPage(BASE + '/');
  const overlayGone = await page2.evaluate(() => {
    const candidates = document.querySelectorAll('.welcome-overlay, .fd-overlay, .fd-welcome, [class*="welcome"]');
    for (const el of candidates) {
      if (!el.hidden && getComputedStyle(el).display !== 'none') return false;
    }
    return true;
  });
  if (overlayGone) pass('D1/overlay-no-return', 'overlay absent on return visit');
  else             fail('D1/overlay-no-return', 'overlay still visible on return visit');
  await ctx2.close();
}

// ═══════════════════════════════════════════════════════════════════════════
// D2. Home page — hero cycles, Wander journeys, journey stops
// ═══════════════════════════════════════════════════════════════════════════
console.log('\n── D2. Home — hero, Wander ──');
{
  const { ctx, page, consoleErrors } = await openPage(BASE + '/');

  // Hero slot: some cycling text should be present
  const heroText = await page.evaluate(() => {
    const h = document.querySelector('.fd-hero-line, .hero-line, [class*="hero"]');
    return h ? h.textContent.trim() : '';
  });
  if (heroText) pass('D2/hero-slot', `"${heroText.slice(0, 60)}"`);
  else          warn('D2/hero-slot', 'no hero text found (may be cycling via JS)');

  // Wander: at least one journey card or journey element
  const wanderItems = await page.evaluate(() => {
    const items = document.querySelectorAll('.fd-journey, .wander-item, [class*="journey"], .j-dep-ticket, .depart-row');
    return items.length;
  });
  if (wanderItems > 0) pass('D2/wander-journeys', `${wanderItems} journey element(s) found`);
  else                 fail('D2/wander-journeys', 'no journey elements found on home');

  // No "howithink:" errors in page text
  const bodyText = await page.evaluate(() => document.body.innerText);
  const hasHowithink = /howithink:/i.test(bodyText);
  if (!hasHowithink) pass('D2/no-howithink-errors');
  else               fail('D2/no-howithink-errors', 'page text contains "howithink:" error strings');

  // No debug labels visible
  const badWords = ['trap', 'key', 'Before', 'After', 'Step'];
  const visibleBad = await page.evaluate(words => {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const found = [];
    let node;
    while ((node = walker.nextNode())) {
      const txt = node.textContent.trim();
      const el = node.parentElement;
      if (!el || getComputedStyle(el).display === 'none' || getComputedStyle(el).visibility === 'hidden') continue;
      for (const w of words) {
        if (txt === w) { found.push(w); break; }
      }
    }
    return [...new Set(found)];
  }, badWords);
  if (visibleBad.length === 0) pass('D2/no-debug-labels');
  else                         fail('D2/no-debug-labels', `visible debug labels: ${visibleBad.join(', ')}`);

  // Console errors
  const realErrors = consoleErrors.filter(e =>
    !e.includes('favicon') && !e.includes('robots') && !e.includes('extension')
  );
  if (realErrors.length === 0) pass('D2/no-console-errors');
  else {
    warn('D2/console-errors', `${realErrors.length} error(s):`);
    realErrors.slice(0, 5).forEach(e => console.warn('  ', e.slice(0, 120)));
  }

  await ctx.close();
}

// ═══════════════════════════════════════════════════════════════════════════
// D3. Journey stops — first stop, middle stop structure
// ═══════════════════════════════════════════════════════════════════════════
console.log('\n── D3. Journey stop structure ──');
{
  // Use a journey known to have full data
  const SLUG = 'the-musician-who-could-make-anyone-feel';
  const { ctx, page } = await openPage(`${BASE}/train?j=${SLUG}`);

  // Step 0: first stop (question)
  const step0 = await page.evaluate(() => {
    const stop = document.getElementById('current-stop');
    return stop ? stop.innerText.trim() : '';
  });
  if (step0) pass('D3/step0-renders', `"${step0.slice(0, 80).replace(/\n/g, ' ')}"`);
  else       fail('D3/step0-renders', '#current-stop empty at step 0');

  // Three departure tickets present (All aboard + 2 change trains)
  const ticketCount = await page.evaluate(() =>
    document.querySelectorAll('#next-departures .j-dep-ticket').length
  );
  if (ticketCount >= 3) pass('D3/three-tickets', `${ticketCount} departure tickets`);
  else                  fail('D3/three-tickets', `expected ≥3 tickets, got ${ticketCount}`);

  // Advance to step 1 (trap stop) — should show plain sentence + question button + "Where I saw this"
  const firstTicket = page.locator('#next-departures .j-dep-ticket').first();
  await firstTicket.waitFor({ state: 'visible', timeout: 5000 });
  await firstTicket.click();
  await page.waitForTimeout(500);

  const step1 = await page.evaluate(() => {
    const stop = document.getElementById('current-stop');
    const text = stop ? stop.innerText : '';
    return {
      hasPlainSentence:  /[A-Z]/.test(text) && text.length > 20,
      hasWhereISawThis:  /where i saw this/i.test(text),
      hasQuestionButton: !!stop?.querySelector('.fd-journey-q-btn, [class*="q-btn"]'),
    };
  });
  if (step1.hasPlainSentence)  pass('D3/step1-plain-sentence');
  else                         fail('D3/step1-plain-sentence', 'no plain sentence text at step 1');
  if (step1.hasWhereISawThis)  pass('D3/step1-where-i-saw-this');
  else                         fail('D3/step1-where-i-saw-this', '"Where I saw this" missing at step 1');
  if (step1.hasQuestionButton) pass('D3/step1-question-button');
  else                         fail('D3/step1-question-button', 'no question button at step 1');

  // Advance to step 2 (key stop)
  const secondTicket = page.locator('#next-departures .j-dep-ticket').first();
  await secondTicket.click();
  await page.waitForTimeout(500);

  const step2 = await page.evaluate(() => {
    const stop = document.getElementById('current-stop');
    const text = stop ? stop.innerText : '';
    return {
      hasPlainSentence:  /[A-Z]/.test(text) && text.length > 20,
      hasWhereISawThis:  /where i saw this/i.test(text),
      hasQuestionButton: !!stop?.querySelector('.fd-journey-q-btn, [class*="q-btn"]'),
    };
  });
  if (step2.hasPlainSentence)  pass('D3/step2-plain-sentence');
  else                         fail('D3/step2-plain-sentence', 'no plain sentence text at step 2');
  if (step2.hasWhereISawThis)  pass('D3/step2-where-i-saw-this');
  else                         fail('D3/step2-where-i-saw-this', '"Where I saw this" missing at step 2');
  if (step2.hasQuestionButton) pass('D3/step2-question-button');
  else                         fail('D3/step2-question-button', 'no question button at step 2');

  await ctx.close();
}

// ═══════════════════════════════════════════════════════════════════════════
// D4. Hop-on → /train?j=<slug>, ride matches
// ═══════════════════════════════════════════════════════════════════════════
console.log('\n── D4. Hop on ──');
{
  const { ctx, page } = await openPage(BASE + '/');

  // Find a hop-on / board button on the home page
  const hopOnHref = await page.evaluate(() => {
    // Look for a link that goes to /train?j=
    const links = Array.from(document.querySelectorAll('a[href*="/train?j="]'));
    if (links.length) return links[0].href;
    // Also check buttons that do navigation
    return null;
  });

  if (hopOnHref) {
    pass('D4/hop-on-link', `href: ${hopOnHref.slice(0, 80)}`);
    const slug = new URL(hopOnHref).searchParams.get('j');
    // Load that journey directly
    const { ctx: ctx2, page: page2 } = await openPage(`${BASE}/train?j=${slug}`);
    const rideLoaded = await page2.evaluate(() => {
      return document.getElementById('train-ride') !== null;
    });
    if (rideLoaded) pass('D4/ride-loads', `slug: ${slug}`);
    else            fail('D4/ride-loads', '#train-ride not found');
    await ctx2.close();
  } else {
    warn('D4/hop-on-link', 'no /train?j= link found on home — checking via departure board');
    // Check the board has journey rows
    const rows = await page.evaluate(() =>
      document.querySelectorAll('.depart-row--journey, .depart-row').length
    );
    if (rows > 0) pass('D4/departure-board-rows', `${rows} departure rows`);
    else          fail('D4/departure-board-rows', 'no departure rows found');
  }
  await ctx.close();
}

// ═══════════════════════════════════════════════════════════════════════════
// D5. All routes load
// ═══════════════════════════════════════════════════════════════════════════
console.log('\n── D5. Routes ──');

const routes = [
  { path: '/library',   label: '/library' },
  { path: '/lab',       label: '/lab' },
  { path: '/nook',      label: '/nook' },
  { path: '/work',      label: '/work' },
  { path: '/train',     label: '/train' },
  { path: '/?r=test-story', label: '/?r=… (old link)' },
  { path: '/train?r=test-story', label: '/train?r=… (old link)' },
];

for (const { path, label } of routes) {
  const status = await (async () => {
    try {
      const ctx  = await browser.newContext({ viewport: { width: 390, height: 844 } });
      const page = await ctx.newPage();
      await page.addInitScript(() => { try { localStorage.setItem('welcomed', '1'); } catch (_) {} });
      const res = await page.goto(BASE + path, { waitUntil: 'load', timeout: TIMEOUT });
      await page.waitForTimeout(1000);
      await ctx.close();
      return res?.status() ?? 0;
    } catch (e) { return `ERR: ${e.message.slice(0, 60)}`; }
  })();
  if (status === 200) pass(`D5/${label}`);
  else                fail(`D5/${label}`, `HTTP ${status}`);
}

// ═══════════════════════════════════════════════════════════════════════════
// D6. OG image routes
// ═══════════════════════════════════════════════════════════════════════════
console.log('\n── D6. OG images ──');

const ogRoutes = [
  { path: '/og',          label: '/og' },
  { path: '/og/nook',     label: '/og/nook' },
  { path: '/og/ride?s=s-237', label: '/og/ride' },
  { path: '/og/story?id=s-237', label: '/og/story' },
];

for (const { path, label } of ogRoutes) {
  const result = await (async () => {
    try {
      const res = await (await import('node:http')).default.request; // unused, using fetch
      const r = await fetch(BASE + path, { redirect: 'follow' });
      const ct = r.headers.get('content-type') || '';
      return { status: r.status, isImage: ct.startsWith('image/') };
    } catch (e) { return { status: 0, isImage: false }; }
  })();
  if (result.status === 200 && result.isImage) pass(`D6/${label}`, `HTTP 200 image`);
  else if (result.status === 200)              warn(`D6/${label}`, `HTTP 200 but content-type unclear`);
  else                                         fail(`D6/${label}`, `HTTP ${result.status}`);
}

// ═══════════════════════════════════════════════════════════════════════════
// D7. Screenshots — home and one ride, 390px + 1280px
// ═══════════════════════════════════════════════════════════════════════════
console.log('\n── D7. Screenshots ──');

for (const [w, h] of [[390, 844], [1280, 900]]) {
  for (const theme of ['light', 'dark']) {
    // Home
    {
      const { ctx, page } = await openPage(BASE + '/', { width: w, height: h, theme });
      const shot = `verify-shots/prod-home-${w}-${theme}.png`;
      await page.screenshot({ path: shot, fullPage: false });
      pass(`D7/home/${w}/${theme}`, shot);
      await ctx.close();
    }
    // One ride
    {
      const { ctx, page } = await openPage(`${BASE}/train?j=the-musician-who-could-make-anyone-feel`, { width: w, height: h, theme });
      const shot = `verify-shots/prod-ride-${w}-${theme}.png`;
      await page.screenshot({ path: shot, fullPage: false });
      pass(`D7/ride/${w}/${theme}`, shot);
      await ctx.close();
    }
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// REPORT
// ═══════════════════════════════════════════════════════════════════════════
await browser.close();
console.log(`\n${'═'.repeat(55)}`);
console.log(`PASS: ${passed}   FAIL: ${failed}`);
if (errors.length) {
  console.error('\nFailed checks:');
  errors.forEach(e => console.error(' ❌', e));
  process.exit(1);
} else {
  console.log('\nAll production checks passed.');
}
