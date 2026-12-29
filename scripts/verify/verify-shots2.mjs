/**
 * Phase-check screenshots: Home, /library stats, /train landing+board,
 * full board ride, ending with tool embed.
 * 390px + 1280px, both themes.
 */
import { chromium } from 'playwright';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';

const __dir = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(__dir, '../../audit/phase-check');
fs.mkdirSync(OUT, { recursive: true });

const BASE = 'http://localhost:3030';

const br = await chromium.launch();

async function shot(page, name) {
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT, name), fullPage: false });
  console.log('✓', name);
}

for (const theme of ['light', 'dark']) {
  for (const width of [390, 1280]) {
    const ctx = await br.newContext({ viewport: { width, height: 844 }, deviceScaleFactor: 2 });
    const p = await ctx.newPage();

    await p.addInitScript(t => {
      try { localStorage.setItem('theme', t); document.documentElement.setAttribute('data-theme', t); localStorage.setItem('welcomed', '1'); } catch (_) {}
    }, theme);

    // ── 1. Home ──
    await p.goto(BASE + '/', { waitUntil: 'networkidle' });
    await p.evaluate(t => document.documentElement.setAttribute('data-theme', t), theme);
    await shot(p, `home-${width}-${theme}.png`);

    // ── 2. Library stats ──
    await p.goto(BASE + '/library', { waitUntil: 'networkidle' });
    await p.evaluate(t => document.documentElement.setAttribute('data-theme', t), theme);
    await p.evaluate(() => {
      const s = document.querySelector('.stats-grid, .th, [class*="stat"]');
      if (s) s.scrollIntoView({ block: 'start', behavior: 'instant' });
    });
    await shot(p, `library-stats-${width}-${theme}.png`);

    // ── 3. Train landing + board ──
    await p.goto(BASE + '/train', { waitUntil: 'networkidle' });
    await p.evaluate(t => document.documentElement.setAttribute('data-theme', t), theme);
    await shot(p, `train-landing-${width}-${theme}.png`);
    await p.evaluate(() => {
      const b = document.getElementById('depart-board');
      if (b) b.scrollIntoView({ block: 'start', behavior: 'instant' });
    });
    await p.waitForTimeout(300);
    await shot(p, `train-board-${width}-${theme}.png`);

    // ── 4+5. Full board ride + ending (fresh page for clean JS state) ──
    const rideP = await ctx.newPage();
    await rideP.addInitScript(t => {
      try { localStorage.setItem('theme', t); document.documentElement.setAttribute('data-theme', t); localStorage.setItem('welcomed', '1'); } catch (_) {}
    }, theme);
    await rideP.goto(BASE + '/train', { waitUntil: 'networkidle' });
    await rideP.evaluate(t => document.documentElement.setAttribute('data-theme', t), theme);
    await rideP.waitForTimeout(500);

    // Board via first depart-row (journey mode in dev — uses btn-ride-on)
    const firstRow = await rideP.$('.depart-row');
    if (firstRow) await firstRow.click();
    await rideP.waitForTimeout(1000);
    await rideP.evaluate(() => window.scrollTo(0, 0));
    await rideP.waitForTimeout(400);
    await rideP.screenshot({ path: path.join(OUT, `ride-opening-${width}-${theme}.png`), fullPage: false });
    console.log('✓', `ride-opening-${width}-${theme}.png`);

    // Auto-ride: pick pieces, advance, repeat until ending or stuck
    let atEnd = false;
    for (let step = 0; step < 20; step++) {
      if (await rideP.$('#ride-ending:not([hidden])')) { atEnd = true; break; }
      const pu = await rideP.$('.pickup-btn-new:not(.picked)');
      if (pu) { await pu.click(); await rideP.waitForTimeout(400); continue; }
      const rc2 = await rideP.$('.rc-card');
      if (rc2) { await rc2.click(); await rideP.waitForTimeout(800); continue; }
      const ro = await rideP.$('.btn-ride-on');
      if (ro) { await ro.click(); await rideP.waitForTimeout(800); continue; }
      // No more actions — try boarding another random story and re-riding
      await rideP.evaluate(() => window.__train && window.__train.boardRandom());
      await rideP.waitForTimeout(1000);
      break;
    }

    const comb = await rideP.$('#ride-combine-section:not([hidden])');
    if (comb) {
      await comb.scrollIntoViewIfNeeded();
      await rideP.waitForTimeout(300);
      await rideP.screenshot({ path: path.join(OUT, `ride-combine-${width}-${theme}.png`), fullPage: false });
      console.log('✓', `ride-combine-${width}-${theme}.png`);
    } else {
      console.log(`  ⚠ No combine section at ${width}px ${theme} (snapshot data may lack connections)`);
    }

    const ending = await rideP.$('#ride-ending:not([hidden])');
    if (ending) {
      await ending.scrollIntoViewIfNeeded();
      await rideP.waitForTimeout(600);
      await rideP.screenshot({ path: path.join(OUT, `ride-ending-${width}-${theme}.png`), fullPage: false });
      console.log('✓', `ride-ending-${width}-${theme}.png`);
    } else {
      console.log(`  ⚠ No ending at ${width}px ${theme} (snapshot data may lack connections)`);
    }

    await rideP.close();

    await ctx.close();
  }
}

await br.close();
console.log('\nPhase-check shots →', OUT);
