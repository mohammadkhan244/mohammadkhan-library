#!/usr/bin/env node
/**
 * Verify the Reasoning Machine embed at the ride ending:
 * - Frame loads with a claim input
 * - Frame grows from 280px to fit content
 * - Typing a claim and submitting shows a result inside the frame
 * - No CSP errors in console
 * At 390px + 1280px, both themes.
 */
import { chromium } from '@playwright/test';
import { mkdirSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT    = join(__dirname, '../..');
const OUT_DIR = join(ROOT, 'audit', 'embed-check');
mkdirSync(OUT_DIR, { recursive: true });

const BASE_URL = process.argv.find(a => a.startsWith('--url='))?.slice(6) ?? 'http://localhost:3030';

const VIEWPORTS = [
  { name: '390',  width: 390,  height: 844 },
  { name: '1280', width: 1280, height: 800 },
];
const THEMES = ['light', 'dark'];

const browser = await chromium.launch({ args: ['--disable-web-security'] });

const results = [];

for (const vp of VIEWPORTS) {
  for (const theme of THEMES) {
    const label = `${vp.name}_${theme}`;
    const errors = [];

    const ctx = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      deviceScaleFactor: 2,
    });

    const p = await ctx.newPage();

    // Capture console errors (CSP violations, JS errors)
    p.on('console', msg => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    p.on('pageerror', err => errors.push('pageerror: ' + err.message));

    await p.addInitScript(({ t }) => {
      try {
        localStorage.setItem('theme', t);
        document.documentElement.setAttribute('data-theme', t);
        localStorage.setItem('welcomed', '1');
      } catch (_) {}
    }, { t: theme });

    await p.goto(BASE_URL + '/train', { waitUntil: 'networkidle', timeout: 30_000 });
    await p.waitForTimeout(500);

    // Board first story via first .depart-row
    const row = await p.$('.depart-row');
    if (!row) { results.push({ label, error: 'No .depart-row found' }); await ctx.close(); continue; }
    await row.click();
    await p.waitForTimeout(600);

    // Advance with btn-ride-on until ending appears (max 25 steps)
    let reachedEnd = false;
    for (let i = 0; i < 25; i++) {
      const ending = await p.$('#ride-ending:not([hidden])');
      if (ending) { reachedEnd = true; break; }
      const ro = await p.$('.btn-ride-on');
      const rc = await p.$('.rc-card');
      if (ro) { await ro.click(); await p.waitForTimeout(500); }
      else if (rc) { await rc.click(); await p.waitForTimeout(500); }
      else break;
    }

    if (!reachedEnd) {
      results.push({ label, error: 'Ride ending never appeared' });
      await ctx.close();
      continue;
    }

    // Scroll ending into view
    await p.evaluate(() => {
      document.getElementById('ride-ending')?.scrollIntoView({ behavior: 'instant', block: 'start' });
    });
    await p.waitForTimeout(1000);

    // Check iframe presence
    const iframe = await p.$('iframe.ride-embed-frame');
    if (!iframe) {
      results.push({ label, error: 'iframe.ride-embed-frame not found in ending' });
      await ctx.close();
      continue;
    }

    // Measure initial iframe height
    const initialHeight = await iframe.evaluate(el => el.getBoundingClientRect().height);

    // Wait up to 15s for the embed to load a claim input inside the frame
    const frameEl = p.frameLocator('iframe.ride-embed-frame');
    let claimInput = null;
    for (let attempt = 0; attempt < 30; attempt++) {
      try {
        claimInput = frameEl.locator('input[type="text"],input:not([type]),textarea').first();
        await claimInput.waitFor({ state: 'visible', timeout: 500 });
        break;
      } catch (_) {
        claimInput = null;
        await p.waitForTimeout(500);
      }
    }

    // Screenshot: empty embed state
    await p.screenshot({ path: join(OUT_DIR, `${label}_embed_empty.png`), fullPage: false });

    if (!claimInput) {
      results.push({ label, error: 'Claim input not found inside embed frame after 15s', initialHeight, consoleErrors: errors.slice() });
      await ctx.close();
      continue;
    }

    // Type a claim and submit
    await claimInput.fill('People perform better under pressure than when relaxed.');
    await p.waitForTimeout(300);

    // Try submitting via Enter or a submit button inside the frame
    const submitBtn = frameEl.locator('button[type="submit"],button').first();
    try {
      await submitBtn.click({ timeout: 2000 });
    } catch (_) {
      await claimInput.press('Enter');
    }

    // Wait up to 20s for a result to appear inside the frame
    let resultAppeared = false;
    for (let attempt = 0; attempt < 40; attempt++) {
      await p.waitForTimeout(500);
      try {
        // Look for any text content that isn't just the input
        const textContent = await frameEl.locator('body').innerText({ timeout: 300 });
        if (textContent && textContent.length > 60) { resultAppeared = true; break; }
      } catch (_) {}
    }

    // Measure final iframe height (after postMessage resize)
    const finalHeight = await iframe.evaluate(el => el.getBoundingClientRect().height);

    // Screenshot: result state
    await p.screenshot({ path: join(OUT_DIR, `${label}_embed_result.png`), fullPage: false });

    results.push({
      label,
      initialHeight,
      finalHeight,
      grew: finalHeight > initialHeight,
      resultAppeared,
      consoleErrors: errors.filter(e => e.toLowerCase().includes('csp') || e.toLowerCase().includes('content-security') || e.toLowerCase().includes('refused') || e.toLowerCase().includes('blocked')),
      allErrors: errors.slice(),
    });

    await ctx.close();
    console.log(`  ${label} done — initial:${Math.round(initialHeight)}px final:${Math.round(finalHeight)}px grew:${finalHeight > initialHeight} result:${resultAppeared}`);
  }
}

await browser.close();

console.log('\n── Embed check results ──');
for (const r of results) {
  if (r.error) {
    console.log(`  ✗ ${r.label}: ${r.error}`);
  } else {
    const csp = r.consoleErrors.length ? '⚠ CSP: ' + r.consoleErrors[0] : '✓ no CSP errors';
    console.log(`  ${r.resultAppeared && r.grew ? '✓' : '✗'} ${r.label}: grew=${r.grew} result=${r.resultAppeared} ${csp}`);
  }
  if (r.allErrors?.length) {
    r.allErrors.slice(0, 3).forEach(e => console.log(`    err: ${e.slice(0, 120)}`));
  }
}
console.log(`\nScreenshots in: ${OUT_DIR}`);
