/**
 * Checkpoint 2: every stop of one journey + one story ride
 * 390x844 and 1280x700, light + dark themes
 *
 * Usage: node scripts/verify/checkpoint2.mjs [--url=http://localhost:3000]
 */
import { chromium } from 'playwright';
import path from 'path';
import { fileURLToPath } from 'url';
import { mkdirSync } from 'fs';

const __dir = path.dirname(fileURLToPath(import.meta.url));
const BASE  = process.argv.find(a => a.startsWith('--url='))?.slice(6) ?? 'http://localhost:3000';
const OUT   = path.join(__dir, '../../audit/cp2');
mkdirSync(OUT, { recursive: true });

const VIEWPORTS = [
  { tag: '390',  width: 390,  height: 844 },
  { tag: '1280', width: 1280, height: 700 },
];
const THEMES = ['light', 'dark'];

const br = await chromium.launch();

async function shot(page, name) {
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT, name), fullPage: false });
  console.log('  ✓', name);
}

async function setTheme(page, theme) {
  await page.evaluate(t => {
    document.documentElement.setAttribute('data-theme', t);
    try { localStorage.setItem('theme', t); } catch (_) {}
  }, theme);
  await page.waitForTimeout(200);
}

// ── get journey slug ──────────────────────────────────────────────────────────
const ctx0 = await br.newContext({ viewport: { width: 1280, height: 900 } });
const p0   = await ctx0.newPage();
await p0.goto(BASE + '/train', { waitUntil: 'networkidle', timeout: 30_000 });
const jSlug = await p0.evaluate(() => {
  const el = document.getElementById('train-data');
  if (!el) return null;
  try {
    const d = JSON.parse(el.textContent);
    return d.journeys?.length ? d.journeys[0].slug : null;
  } catch (_) { return null; }
});
console.log('Journey slug:', jSlug);
await ctx0.close();

// ── loop over viewports + themes ──────────────────────────────────────────────
for (const vp of VIEWPORTS) {
  for (const theme of THEMES) {
    const ctx = await br.newContext({
      viewport: { width: vp.width, height: vp.height },
    });
    const p = await ctx.newPage();
    p.on('console', m => { if (m.type() === 'error') console.error(`[console error] ${m.text().slice(0, 120)}`); });

    const pre = `${vp.tag}-${theme}`;

    // ── Journey: every stop ───────────────────────────────────────────────────
    if (jSlug) {
      console.log(`\n[${pre}] Journey ride…`);
      await p.goto(`${BASE}/train?j=${jSlug}`, { waitUntil: 'networkidle', timeout: 30_000 });
      await setTheme(p, theme);

      await shot(p, `${pre}-j-step0.png`);   // question stop

      let rideOn = await p.$('.btn-ride-on');
      if (rideOn) {
        await rideOn.click(); await p.waitForTimeout(600);
        await shot(p, `${pre}-j-step1.png`); // trap stop

        rideOn = await p.$('.btn-ride-on');
        if (rideOn) {
          await rideOn.click(); await p.waitForTimeout(600);
          await shot(p, `${pre}-j-step2.png`); // key stop

          rideOn = await p.$('.btn-ride-on');
          if (rideOn) {
            await rideOn.click(); await p.waitForTimeout(600);
            await shot(p, `${pre}-j-step3.png`); // ending stop
          } else { console.log(`  ⚠ no .btn-ride-on at step 2`); }
        } else { console.log(`  ⚠ no .btn-ride-on at step 1`); }
      } else { console.log(`  ⚠ no .btn-ride-on at step 0`); }
    } else {
      console.log(`\n[${pre}] No journey slug — skipping journey screenshots`);
    }

    // ── Story: every stop ─────────────────────────────────────────────────────
    console.log(`\n[${pre}] Story ride…`);
    await p.goto(`${BASE}/train`, { waitUntil: 'networkidle', timeout: 30_000 });
    await setTheme(p, theme);

    // board via the "Board a random train" button
    const boardBtn = await p.$('#board-random');
    if (!boardBtn) { console.log(`  ⚠ #board-random not found`); await ctx.close(); continue; }
    await boardBtn.click();
    await p.waitForTimeout(800);

    await shot(p, `${pre}-s-stop1.png`); // first stop (question + first sentence)

    for (let i = 2; i <= 5; i++) {
      const rideQ = await p.$('#btn-ride-q');
      if (!rideQ) { console.log(`  ✓ no more #btn-ride-q at stop ${i - 1} — ride complete`); break; }
      await rideQ.click();
      await p.waitForTimeout(700);
      await shot(p, `${pre}-s-stop${i}.png`);

      // stop after we see the ending (combine section or ride-ending visible)
      const ended = await p.$('#ride-ending:not([hidden])');
      if (ended) {
        await p.evaluate(el => el.scrollIntoView({ behavior: 'instant', block: 'start' }), ended);
        await p.waitForTimeout(300);
        await shot(p, `${pre}-s-ending.png`);
        break;
      }
      if (i >= 5) break;
    }

    await ctx.close();
  }
}

await br.close();
console.log('\nCheckpoint 2 screenshots saved →', OUT);
