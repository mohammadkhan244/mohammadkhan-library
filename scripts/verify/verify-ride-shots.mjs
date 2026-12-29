#!/usr/bin/env node
/**
 * Phase-check screenshots for the readability redesign:
 * - All 4 stops of a board ride (story mode, pick nothing)
 * - Random ride with nothing picked up at ending
 * - Both endings (story + journey) with tool loaded
 * At 390px + 1280px, both themes.
 */
import { chromium } from '@playwright/test';
import { mkdirSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT     = join(__dirname, '../..');
const OUT_DIR  = join(ROOT, 'audit', 'phase-check');
mkdirSync(OUT_DIR, { recursive: true });

const BASE_URL = process.argv.find(a => a.startsWith('--url='))?.slice(6) ?? 'http://localhost:3030';

const VIEWPORTS = [
  { name: '390',  width: 390,  height: 844 },
  { name: '1280', width: 1280, height: 800 },
];

const THEMES = ['light', 'dark'];

const browser = await chromium.launch();

for (const vp of VIEWPORTS) {
  for (const theme of THEMES) {
    const ctx = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      deviceScaleFactor: 2,
    });
    const pre = `${vp.name}_${theme}`;

    // ── A: board-ride 4 stops (story mode, skip all picks) ──────────────────
    {
      const p = await ctx.newPage();
      await p.addInitScript(({ t }) => {
        try { localStorage.setItem('theme', t); document.documentElement.setAttribute('data-theme', t); localStorage.setItem('welcomed', '1'); } catch (_) {}
      }, { t: theme });
      await p.goto(BASE_URL + '/train', { waitUntil: 'networkidle', timeout: 30_000 });
      await p.waitForTimeout(500);

      // Click first .depart-row
      const row = await p.$('.depart-row');
      if (row) await row.click();
      await p.waitForTimeout(600);
      await p.screenshot({ path: join(OUT_DIR, `${pre}_board_stop1.png`), fullPage: false });

      for (let stop = 2; stop <= 4; stop++) {
        const rc = await p.$('.rc-card');
        const ro = await p.$('.btn-ride-on');
        if (rc) await rc.click();
        else if (ro) await ro.click();
        else break;
        await p.waitForTimeout(600);
        const atEnd = await p.$('#ride-ending:not([hidden])');
        if (atEnd) {
          await p.waitForTimeout(2000); // allow embed to begin loading
          await p.screenshot({ path: join(OUT_DIR, `${pre}_board_stop${stop}_ending.png`), fullPage: false });
          break;
        }
        await p.screenshot({ path: join(OUT_DIR, `${pre}_board_stop${stop}.png`), fullPage: false });
      }
      await p.close();
    }

    // ── B: random ride — nothing picked, capture ending ──────────────────────
    {
      const p = await ctx.newPage();
      await p.addInitScript(({ t }) => {
        try { localStorage.setItem('theme', t); document.documentElement.setAttribute('data-theme', t); localStorage.setItem('welcomed', '1'); } catch (_) {}
      }, { t: theme });
      await p.goto(BASE_URL + '/train', { waitUntil: 'networkidle', timeout: 30_000 });
      await p.waitForTimeout(500);

      const rndBtn = await p.$('#board-random');
      if (rndBtn) await rndBtn.click();
      await p.waitForTimeout(600);

      // Auto-advance without picking — ride-on advances passedThrough; rc-card just picks up
      for (let step = 0; step < 20; step++) {
        const atEnd = await p.$('#ride-ending:not([hidden])');
        if (atEnd) break;
        const ro = await p.$('.btn-ride-on');
        const rc = await p.$('.rc-card');
        if (ro) { await ro.click(); await p.waitForTimeout(500); }
        else if (rc) { await rc.click(); await p.waitForTimeout(500); }
        else break;
      }
      await p.waitForTimeout(2000); // allow embed to load
      await p.screenshot({ path: join(OUT_DIR, `${pre}_random_no_pick_ending.png`), fullPage: false });
      await p.close();
    }

    await ctx.close();
    console.log(`  ${pre} done`);
  }
}

await browser.close();
console.log(`\nScreenshots in: ${OUT_DIR}`);
