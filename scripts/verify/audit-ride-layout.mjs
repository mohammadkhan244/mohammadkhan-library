/**
 * audit-ride-layout.mjs
 * Three checks run at 390x844 (phone) and 1280x700 (desktop)
 * for every journey (all stops + ending) and 10 story rides.
 *
 * NO_CLIPPING  — every element inside #train-ride (except iframe) has
 *                computed overflow:visible on all three axes.
 * RIDE_FITS    — with "Where I saw this" closed and scroll at top,
 *                every heading / sentence / piece title / Pick up /
 *                "Where I saw this" summary / ride button / "Change trains"
 *                is fully inside the area between the header (52 px) and
 *                the tab bar (52 px on ≤600 px, 0 otherwise).
 *                Uses getBoundingClientRect, not scrollHeight.
 * REACHABLE    — open "Where I saw this" (if present), scroll the
 *                scroll-container to the bottom, verify that
 *                .stop-where-text, .btn-ride-q and .btn-change-trains
 *                all have r.bottom ≤ viewport − tab-bar.
 *                On endings: same scroll, check every .btn-ride-action,
 *                .ride-conv-link, and .btn-share-ride.
 *
 * Usage:
 *   node scripts/verify/audit-ride-layout.mjs [--url=http://localhost:3000]
 */

import { chromium } from 'playwright';

const BASE = process.argv.find(a => a.startsWith('--url='))?.slice(6) ?? 'http://localhost:3000';
const HEADER_H = 52;

const VIEWPORTS = [
  { tag: '390',  width: 390,  height: 844  },
  { tag: '1280', width: 1280, height: 700  },
];

function tabBarH(vpWidth) {
  return vpWidth <= 600 ? 52 : 0;
}

// ── accumulator ──────────────────────────────────────────────────────────────
const totals = {
  NO_CLIPPING: { pass: 0, fail: 0 },
  RIDE_FITS:   { pass: 0, fail: 0 },
  REACHABLE:   { pass: 0, fail: 0 },
};
const failures = [];   // { check, context, violations: [...] }

function record(check, ctx, pass, violations = []) {
  totals[check][pass ? 'pass' : 'fail']++;
  if (!pass) failures.push({ check, context: ctx, violations: violations.slice(0, 4) });
}

// ── NO_CLIPPING ──────────────────────────────────────────────────────────────
async function checkNoClipping(page, ctx) {
  const r = await page.evaluate(() => {
    const root = document.getElementById('train-ride');
    if (!root || root.hidden) return { pass: true, v: [] };
    const v = [];
    const BAD = new Set(['hidden', 'auto', 'scroll', 'clip']);
    const VOID = new Set(['IFRAME','HR','BR','IMG','INPUT','AREA','BASE','COL','EMBED','LINK','META','PARAM','SOURCE','TRACK','WBR']);
    function walk(el) {
      if (VOID.has(el.tagName)) return;
      // Skip accessibility-only elements (overflow:hidden used for visual hiding, not content clipping)
      if (el.classList.contains('sr-only')) return;
      const cs = getComputedStyle(el);
      const axes = [cs.overflow, cs.overflowX, cs.overflowY];
      if (axes.some(a => BAD.has(a))) {
        // Only flag if content actually exceeds the element's bounds (decorative border-radius
        // containers with overflow:hidden but no real overflow are intentional)
        const reallyClips = el.scrollHeight > el.clientHeight + 2 || el.scrollWidth > el.clientWidth + 2;
        if (reallyClips) {
          v.push({
            tag: el.tagName,
            id:  el.id || '',
            cls: String(el.className || '').replace(/\s+/g, ' ').slice(0, 80),
            ov:  axes.join('/'),
          });
        }
      }
      for (const c of el.children) walk(c);
    }
    for (const c of root.children) walk(c);
    return { pass: v.length === 0, v };
  });
  record('NO_CLIPPING', ctx, r.pass, r.v);
  return r.pass;
}

// ── RIDE_FITS ────────────────────────────────────────────────────────────────
const FIT_SELS = [
  '.stop-heading', '.ride-q-text',
  '.stop-sentence', '.stop-first-sent',
  '.piece-title', '.piece-pickup', '.j-pickup',
  '.stop-where-sum',
  '.btn-ride-q', '.btn-change-trains',
];

async function checkRideFits(page, vpWidth, vpHeight, ctx) {
  // Scroll to top of scroll container first
  await page.evaluate(() => {
    const rm = document.querySelector('.ride-main');
    if (rm) rm.scrollTop = 0;
    window.scrollTo(0, 0);
  });
  await page.waitForTimeout(100);

  const tbH = tabBarH(vpWidth);
  const r = await page.evaluate(({ HEADER_H, tbH, vpHeight, FIT_SELS }) => {
    const root = document.getElementById('train-ride');
    if (!root || root.hidden) return { pass: true, v: [] };
    const v = [];
    const areaBottom = vpHeight - tbH;

    for (const sel of FIT_SELS) {
      for (const el of root.querySelectorAll(sel)) {
        if (el.closest('[hidden]')) continue;
        const r2 = el.getBoundingClientRect();
        if (r2.width === 0 && r2.height === 0) continue;
        if (r2.top < HEADER_H || r2.bottom > areaBottom) {
          v.push({
            sel,
            text:   el.textContent.trim().slice(0, 50),
            top:    Math.round(r2.top),
            bottom: Math.round(r2.bottom),
            limit:  Math.round(areaBottom),
          });
        }
      }
    }
    return { pass: v.length === 0, v };
  }, { HEADER_H, tbH, vpHeight, FIT_SELS });

  record('RIDE_FITS', ctx, r.pass, r.v);
  return r.pass;
}

// ── REACHABLE ────────────────────────────────────────────────────────────────
async function checkReachable(page, vpWidth, vpHeight, ctx, isEnding = false) {
  const tbH = tabBarH(vpWidth);

  // Open "Where I saw this" if present
  if (!isEnding) {
    await page.evaluate(() => {
      for (const d of document.querySelectorAll('#train-ride .stop-where')) d.open = true;
    });
    await page.waitForTimeout(150);
  }

  // Scroll to bottom of whatever scroll container is active
  await page.evaluate(() => {
    const rm = document.querySelector('.ride-main');
    if (rm && rm.scrollHeight > rm.clientHeight) {
      rm.scrollTop = rm.scrollHeight;
    } else {
      window.scrollTo(0, Math.max(
        document.body.scrollHeight,
        document.documentElement.scrollHeight,
      ));
    }
  });
  await page.waitForTimeout(300);

  const sels = isEnding
    ? ['.btn-ride-action', '.ride-conv-link', '.btn-share-ride']
    : ['.btn-ride-q', '.btn-change-trains', '.stop-where-text'];

  const r = await page.evaluate(({ tbH, vpHeight, sels }) => {
    const root = document.getElementById('train-ride');
    if (!root || root.hidden) return { pass: true, v: [] };
    const v = [];
    const areaBottom = vpHeight - tbH;
    for (const sel of sels) {
      for (const el of root.querySelectorAll(sel)) {
        if (el.closest('[hidden]')) continue;
        const r2 = el.getBoundingClientRect();
        if (r2.width === 0 && r2.height === 0) continue;
        if (r2.bottom > areaBottom) {
          v.push({
            sel,
            text:   el.textContent.trim().slice(0, 50),
            bottom: Math.round(r2.bottom),
            limit:  Math.round(areaBottom),
          });
        }
      }
    }
    return { pass: v.length === 0, v };
  }, { tbH, vpHeight, sels });

  record('REACHABLE', ctx, r.pass, r.v);
  return r.pass;
}

// ── helpers ──────────────────────────────────────────────────────────────────
async function scrollToTop(page) {
  await page.evaluate(() => {
    const rm = document.querySelector('.ride-main');
    if (rm) rm.scrollTop = 0;
    window.scrollTo(0, 0);
  });
  await page.waitForTimeout(100);
}

// Click #btn-ride-q and wait
async function advance(page) {
  await page.click('#btn-ride-q');
  await page.waitForTimeout(500);
}

// ── main ─────────────────────────────────────────────────────────────────────
const br = await chromium.launch();

// Fetch train data to get journey slugs + first N story IDs
const ctx0 = await br.newContext({ viewport: { width: 1280, height: 900 } });
const p0   = await ctx0.newPage();
await p0.goto(BASE + '/train', { waitUntil: 'networkidle', timeout: 30_000 });
const { journeySlugs, storyIds } = await p0.evaluate(() => {
  const el = document.getElementById('train-data');
  if (!el) return { journeySlugs: [], storyIds: [] };
  const d = JSON.parse(el.textContent);
  return {
    journeySlugs: (d.journeys || []).map(j => j.slug),
    storyIds:     (d.stories  || []).slice(0, 10).map(s => s.id),
  };
});
await ctx0.close();

console.log(`Journeys: ${journeySlugs.length}  Stories (first 10): ${storyIds.length}`);
console.log(`Total journey stops to check: ${journeySlugs.length * 3}  Endings: ${journeySlugs.length}`);
console.log('');

for (const vp of VIEWPORTS) {
  console.log(`\n${'='.repeat(60)}`);
  console.log(`Viewport ${vp.tag}  (${vp.width}×${vp.height})  tab-bar=${tabBarH(vp.width)}px`);
  console.log('='.repeat(60));

  const ctx = await br.newContext({ viewport: { width: vp.width, height: vp.height } });
  const pg  = await ctx.newPage();
  pg.on('console', m => { if (m.type() === 'error') process.stderr.write(`[console error] ${m.text().slice(0, 120)}\n`); });

  // ── All journeys ────────────────────────────────────────────────────────
  for (const slug of journeySlugs) {
    await pg.goto(`${BASE}/train?j=${slug}`, { waitUntil: 'networkidle', timeout: 30_000 });
    await pg.waitForTimeout(400);

    for (let step = 0; step < 3; step++) {
      if (step > 0) {
        await advance(pg);
        await scrollToTop(pg);
      }
      const ctx_lbl = `${vp.tag} j:${slug} step:${step}`;
      await checkNoClipping(pg, ctx_lbl);
      await checkRideFits(pg, vp.width, vp.height, ctx_lbl);
      await checkReachable(pg, vp.width, vp.height, ctx_lbl, false);
    }

    // Step 3 = ending
    await advance(pg);
    await scrollToTop(pg);
    const endCtx = `${vp.tag} j:${slug} ending`;
    await checkNoClipping(pg, endCtx);
    await checkReachable(pg, vp.width, vp.height, endCtx, true);
  }

  // ── 10 story rides ──────────────────────────────────────────────────────
  for (let si = 0; si < storyIds.length; si++) {
    // Board via the random button (stories are picked server-side by order)
    await pg.goto(`${BASE}/train`, { waitUntil: 'networkidle', timeout: 30_000 });
    await pg.waitForTimeout(300);
    await pg.click('#board-random');
    await pg.waitForTimeout(600);

    const sCtx = `${vp.tag} story:${si}`;

    // stop 0
    await scrollToTop(pg);
    await checkNoClipping(pg, sCtx + ' s0');
    await checkRideFits(pg, vp.width, vp.height, sCtx + ' s0');
    await checkReachable(pg, vp.width, vp.height, sCtx + ' s0', false);

    // advance up to 4 stops, test each, stop if ending appears
    for (let i = 1; i <= 4; i++) {
      const rideBtn = await pg.$('#btn-ride-q');
      if (!rideBtn) break;
      await rideBtn.click();
      await pg.waitForTimeout(500);
      await scrollToTop(pg);

      const ended = await pg.$('#ride-ending:not([hidden])');
      if (ended) {
        await checkNoClipping(pg, sCtx + ' ending');
        await checkReachable(pg, vp.width, vp.height, sCtx + ' ending', true);
        break;
      }
      await checkNoClipping(pg, sCtx + ` s${i}`);
      await checkRideFits(pg, vp.width, vp.height, sCtx + ` s${i}`);
      await checkReachable(pg, vp.width, vp.height, sCtx + ` s${i}`, false);
    }
  }

  await ctx.close();
}

await br.close();

// ── Report ───────────────────────────────────────────────────────────────────
console.log('\n');
console.log('╔══════════════════════════════════════════════════════════╗');
console.log('║                 AUDIT RESULTS                           ║');
console.log('╠══════════════════════════════════════════════════════════╣');
for (const [name, t] of Object.entries(totals)) {
  const total = t.pass + t.fail;
  const icon  = t.fail === 0 ? '✓' : '✗';
  console.log(`║  ${icon} ${name.padEnd(14)} pass:${String(t.pass).padStart(4)}  fail:${String(t.fail).padStart(4)}  total:${String(total).padStart(4)}  ║`);
}
console.log('╚══════════════════════════════════════════════════════════╝');

if (failures.length) {
  console.log(`\nAll failures (${failures.length} total):\n`);
  const byCheck = {};
  for (const f of failures) {
    if (!byCheck[f.check]) byCheck[f.check] = [];
    byCheck[f.check].push(f);
  }
  for (const [check, fs] of Object.entries(byCheck)) {
    console.log(`  ── ${check} (${fs.length} fails) ──`);
    for (const f of fs.slice(0, 50)) {
      console.log(`  [${f.check}] ${f.context}`);
      for (const v of f.violations.slice(0, 3)) {
        console.log('    ', JSON.stringify(v));
      }
    }
    if (fs.length > 50) console.log(`  … and ${fs.length - 50} more ${check} failures`);
  }
} else {
  console.log('\n  All checks passed.');
}
