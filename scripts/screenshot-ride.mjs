/**
 * screenshot-ride.mjs
 * Takes ride screenshots for review: 390x844 + 1280x700, both themes.
 * Covers: all 4 journey stops, stop 2 with "Where I saw this" open, ending.
 *
 * Usage:
 *   node scripts/screenshot-ride.mjs [--url=http://localhost:3099] [--journey=slug]
 */

import { chromium } from 'playwright';
import { mkdirSync } from 'fs';
import { join } from 'path';

const BASE    = process.argv.find(a => a.startsWith('--url='))?.slice(6)     ?? 'http://localhost:3099';
const JOURNEY = process.argv.find(a => a.startsWith('--journey='))?.slice(10) ?? 'the-musician-who-could-make-anyone-feel';
const OUT     = join(process.cwd(), 'screenshots');
mkdirSync(OUT, { recursive: true });

const VIEWPORTS = [
  { tag: '390x844',   width: 390,  height: 844  },
  { tag: '1280x700',  width: 1280, height: 700  },
];
const THEMES = ['light', 'dark'];

async function shot(page, name) {
  await page.waitForTimeout(400);
  const file = join(OUT, name + '.png');
  await page.screenshot({ path: file, fullPage: false });
  console.log('  saved:', name + '.png');
}

async function setTheme(page, theme) {
  await page.evaluate(t => {
    document.documentElement.dataset.theme = t;
  }, theme);
  await page.waitForTimeout(100);
}

async function advance(page) {
  const btn = await page.$('#btn-ride-q');
  if (!btn) return false;
  await btn.click();
  await page.waitForTimeout(500);
  return true;
}

const br = await chromium.launch();

for (const vp of VIEWPORTS) {
  for (const theme of THEMES) {
    console.log(`\n── ${vp.tag} ${theme} ──`);
    const ctx = await br.newContext({ viewport: { width: vp.width, height: vp.height } });
    const pg  = await ctx.newPage();
    const prefix = `${vp.tag}-${theme}`;

    // Load journey
    await pg.goto(`${BASE}/train?j=${JOURNEY}`, { waitUntil: 'networkidle', timeout: 30_000 });
    await setTheme(pg, theme);
    await pg.waitForTimeout(500);

    // Stop 0
    await pg.evaluate(() => window.scrollTo(0, 0));
    await shot(pg, `${prefix}-stop0`);

    // Stop 1
    await advance(pg);
    await pg.evaluate(() => window.scrollTo(0, 0));
    await shot(pg, `${prefix}-stop1`);

    // Stop 2 — also capture with "Where I saw this" open
    await advance(pg);
    await pg.evaluate(() => window.scrollTo(0, 0));
    await shot(pg, `${prefix}-stop2`);

    // Open "Where I saw this" and scroll to bottom
    await pg.evaluate(() => {
      for (const d of document.querySelectorAll('#train-ride .stop-where')) d.open = true;
    });
    await pg.evaluate(() => {
      const rm = document.querySelector('.ride-main');
      if (rm) rm.scrollTop = rm.scrollHeight;
      else window.scrollTo(0, document.body.scrollHeight);
    });
    await shot(pg, `${prefix}-stop2-where`);

    // Stop 3 / Ending — scroll to bottom
    await advance(pg);
    await pg.evaluate(() => {
      const rm = document.querySelector('.ride-main');
      if (rm) rm.scrollTop = rm.scrollHeight;
      else window.scrollTo(0, document.body.scrollHeight);
    });
    await shot(pg, `${prefix}-ending`);

    await ctx.close();
  }
}

await br.close();
console.log(`\nAll screenshots saved to: ${OUT}`);
