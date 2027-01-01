/**
 * scripts/take-screenshots.mjs
 * Captures required checkpoint screenshots at 390x844 and 1280x700 in both themes.
 * Usage: node scripts/take-screenshots.mjs [--url=http://localhost:3000]
 */
import { chromium } from '@playwright/test';
import { mkdirSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const SHOT_DIR = join(ROOT, 'screenshots');
mkdirSync(SHOT_DIR, { recursive: true });

const BASE = process.argv.find(a => a.startsWith('--url='))?.slice(6) ?? 'http://localhost:3000';

const VIEWPORTS = [
  { tag: '390x844',  width: 390,  height: 844  },
  { tag: '1280x700', width: 1280, height: 700  },
];
const THEMES = ['light', 'dark'];

const browser = await chromium.launch();

for (const vp of VIEWPORTS) {
  for (const theme of THEMES) {
    const ctx = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      deviceScaleFactor: 2,
    });

    async function newPage() {
      const p = await ctx.newPage();
      await p.addInitScript(({ t }) => {
        try {
          localStorage.setItem('theme', t);
          document.documentElement.setAttribute('data-theme', t);
          localStorage.setItem('welcomed', '1');
        } catch(_) {}
      }, { t: theme });
      return p;
    }

    async function loadTrain(p, url) {
      try { await p.goto(url, { waitUntil: 'networkidle', timeout: 30_000 }); }
      catch { await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 30_000 }); }
      await p.waitForTimeout(800);
      if (!await p.waitForFunction(() => !!window.__train, { timeout: 5_000 }).catch(() => false)) {
        await p.addScriptTag({ url: BASE + '/train.js' });
        await p.waitForFunction(() => !!window.__train, { timeout: 5_000 }).catch(() => {});
      }
      await p.waitForTimeout(400);
    }

    const lbl = `${vp.tag}_${theme}`;

    // 1. Board ride stop 2 (story ride)
    {
      const p = await newPage();
      await loadTrain(p, BASE + '/train');
      const boardBtn = await p.$('#board-random');
      if (boardBtn) { await boardBtn.click(); await p.waitForTimeout(800); }
      // Advance to stop 2
      const rq = await p.$('#btn-ride-q');
      if (rq) { await rq.click(); await p.waitForTimeout(600); }
      await p.screenshot({ path: join(SHOT_DIR, `stop2_${lbl}.png`), fullPage: false });
      console.log(`  stop2_${lbl}.png`);
      await p.close();
    }

    // 2. Change trains panel on a board (journey) ride
    {
      const p = await newPage();
      // Get first journey slug
      await loadTrain(p, BASE + '/train');
      const firstSlug = await p.evaluate(() => {
        try { return JSON.parse(document.getElementById('train-data').textContent).journeys[0]?.slug || null; }
        catch { return null; }
      });
      if (firstSlug) {
        await loadTrain(p, BASE + '/train?j=' + firstSlug);
        // Advance to stop 2
        const rq = await p.$('#btn-ride-q');
        if (rq) { await rq.click(); await p.waitForTimeout(600); }
        // Open change trains
        const ctBtn = await p.$('.btn-change-trains');
        if (ctBtn) { await ctBtn.click(); await p.waitForTimeout(500); }
        await p.screenshot({ path: join(SHOT_DIR, `change_trains_${lbl}.png`), fullPage: false });
        console.log(`  change_trains_${lbl}.png`);
      }
      await p.close();
    }

    // 3. Carriage panel with one piece in it (journey ride)
    {
      const p = await newPage();
      const firstSlug = await (async () => {
        await loadTrain(p, BASE + '/train');
        return p.evaluate(() => {
          try { return JSON.parse(document.getElementById('train-data').textContent).journeys[0]?.slug || null; }
          catch { return null; }
        });
      })();
      if (firstSlug) {
        await loadTrain(p, BASE + '/train?j=' + firstSlug);
        // Pick up the piece on stop 1
        const pickup = await p.$('.j-pickup:not(.picked)');
        if (pickup) { await pickup.click(); await p.waitForTimeout(300); }
        // Open carriage panel
        const carriageBtn = await p.$('#carriage-open, .carriage-open, [id="carriage-open"]');
        if (carriageBtn) { await carriageBtn.click(); await p.waitForTimeout(500); }
        else {
          // Try journey carriage button
          const jBtn = await p.$('#j-carriage-open');
          if (jBtn) { await jBtn.click(); await p.waitForTimeout(500); }
        }
        await p.screenshot({ path: join(SHOT_DIR, `carriage_panel_${lbl}.png`), fullPage: false });
        console.log(`  carriage_panel_${lbl}.png`);
      }
      await p.close();
    }

    // 4. Ending — top of screen (scroll to top)
    {
      const p = await newPage();
      const firstSlug = await (async () => {
        await loadTrain(p, BASE + '/train');
        return p.evaluate(() => {
          try { return JSON.parse(document.getElementById('train-data').textContent).journeys[0]?.slug || null; }
          catch { return null; }
        });
      })();
      if (firstSlug) {
        await loadTrain(p, BASE + '/train?j=' + firstSlug);
        // Auto-ride to ending
        for (let i = 0; i < 10; i++) {
          if (await p.$('#ride-ending:not([hidden])')) break;
          const btn = await p.$('#btn-ride-q');
          if (!btn) break;
          await btn.click();
          await p.waitForTimeout(600);
        }
        // Scroll to top
        await p.evaluate(() => window.scrollTo(0, 0));
        await p.waitForTimeout(300);
        await p.screenshot({ path: join(SHOT_DIR, `ending_top_${lbl}.png`), fullPage: false });
        console.log(`  ending_top_${lbl}.png`);
        // Scroll to bottom (tool loaded)
        await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
        await p.waitForTimeout(800);
        await p.screenshot({ path: join(SHOT_DIR, `ending_bottom_${lbl}.png`), fullPage: false });
        console.log(`  ending_bottom_${lbl}.png`);
      }
      await p.close();
    }

    await ctx.close();
  }
}

await browser.close();
console.log('\nScreenshots written to:', SHOT_DIR);
