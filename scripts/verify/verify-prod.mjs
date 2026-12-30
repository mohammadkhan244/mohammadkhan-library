#!/usr/bin/env node
/**
 * Post-merge production check:
 * 1. Screenshots at 390 + 1280, light + dark: Home, /library, /train, mid-ride stop, ride ending
 * 2. One board ride (no picks) → copy the share URL → open it → verify it restores
 * 3. One journey ride → copy the ?j= URL → open it → verify it restores
 */
import { chromium } from '@playwright/test';
import { mkdirSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT    = join(__dirname, '../..');
const OUT_DIR = join(ROOT, 'audit', 'prod-check');
mkdirSync(OUT_DIR, { recursive: true });

const BASE = process.argv.find(a => a.startsWith('--url='))?.slice(6) ?? 'https://mohammadkhan-library.vercel.app';

const VIEWPORTS = [
  { name: '390',  width: 390,  height: 844 },
  { name: '1280', width: 1280, height: 800 },
];
const THEMES = ['light', 'dark'];

const browser = await chromium.launch();
const errors  = [];

// ── 1. Page screenshots ──────────────────────────────────────────────────────
for (const vp of VIEWPORTS) {
  for (const theme of THEMES) {
    const pre = `${vp.name}_${theme}`;
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 2 });
    const p   = await ctx.newPage();
    p.on('console', m => { if (m.type() === 'error') errors.push(`${pre}: ${m.text().slice(0, 80)}`); });

    await p.addInitScript(({ t }) => {
      try { localStorage.setItem('theme', t); document.documentElement.setAttribute('data-theme', t); localStorage.setItem('welcomed', '1'); } catch (_) {}
    }, { t: theme });

    // Home
    await p.goto(BASE + '/', { waitUntil: 'networkidle', timeout: 30_000 });
    await p.waitForTimeout(500);
    await p.screenshot({ path: join(OUT_DIR, `${pre}_home.png`), fullPage: false });
    console.log(`  ${pre} home ✓`);

    // /library
    await p.goto(BASE + '/library', { waitUntil: 'networkidle', timeout: 30_000 });
    await p.waitForTimeout(500);
    await p.screenshot({ path: join(OUT_DIR, `${pre}_library.png`), fullPage: false });
    console.log(`  ${pre} library ✓`);

    // /train station
    await p.goto(BASE + '/train', { waitUntil: 'networkidle', timeout: 30_000 });
    await p.waitForTimeout(500);
    await p.screenshot({ path: join(OUT_DIR, `${pre}_train.png`), fullPage: false });
    console.log(`  ${pre} train ✓`);

    // mid-ride stop
    const row = await p.$('.depart-row');
    if (row) {
      await row.click();
      await p.waitForTimeout(600);
      await p.screenshot({ path: join(OUT_DIR, `${pre}_ride_stop1.png`), fullPage: false });
      console.log(`  ${pre} stop1 ✓`);

      // advance to ending
      for (let i = 0; i < 25; i++) {
        const ended = await p.$('#ride-ending:not([hidden])');
        if (ended) break;
        const ro = await p.$('.btn-ride-on');
        const rc = await p.$('.rc-card');
        if (ro) { await ro.click(); await p.waitForTimeout(500); }
        else if (rc) { await rc.click(); await p.waitForTimeout(500); }
        else break;
      }
      await p.evaluate(() => document.getElementById('ride-ending')?.scrollIntoView({ behavior: 'instant', block: 'start' }));
      await p.waitForTimeout(1500);
      await p.screenshot({ path: join(OUT_DIR, `${pre}_ride_ending.png`), fullPage: false });
      console.log(`  ${pre} ending ✓`);
    }

    await ctx.close();
  }
}

// ── 2. Shared ?r= link test ──────────────────────────────────────────────────
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const p   = await ctx.newPage();
  await p.addInitScript(() => {
    try { localStorage.setItem('theme', 'light'); localStorage.setItem('welcomed', '1'); } catch (_) {}
  });
  await p.goto(BASE + '/train', { waitUntil: 'networkidle', timeout: 30_000 });
  await p.waitForTimeout(500);

  // board a story
  const row = await p.$('.depart-row');
  if (row) {
    await row.click();
    await p.waitForTimeout(800);

    // grab the encoded share URL from JS state (encodeState is a global in train.js)
    const shareUrl = await p.evaluate(() => {
      try {
        if (typeof encodeState === 'function') return location.origin + encodeState();
        // fallback: construct from globals
        const r = typeof route !== 'undefined' ? route.join(',') : '';
        const s = typeof curStory !== 'undefined' ? curStory?.id || '' : '';
        if (s) return location.origin + location.pathname + '?r=' + r + '&s=' + s;
        return location.href;
      } catch (_) { return location.href; }
    });
    const stateUrl = shareUrl || BASE + '/train';
    console.log(`\n  ?r= share URL: ${stateUrl}`);

    // open the share URL in a fresh context
    const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    const p2   = await ctx2.newPage();
    await p2.addInitScript(() => {
      try { localStorage.setItem('theme', 'light'); localStorage.setItem('welcomed', '1'); } catch (_) {}
    });
    await p2.goto(stateUrl, { waitUntil: 'networkidle', timeout: 30_000 });
    await p2.waitForTimeout(1000);
    const stopCard = await p2.$('.stop-card-new, .stop-card');
    console.log(`  ?r= restored: ${stopCard ? '✓ stop card found' : '✗ stop card missing'}`);
    await p2.screenshot({ path: join(OUT_DIR, 'shared_r_link.png'), fullPage: false });
    await ctx2.close();
  }
  await ctx.close();
}

// ── 3. Shared ?j= link test ──────────────────────────────────────────────────
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const p   = await ctx.newPage();
  await p.addInitScript(() => {
    try { localStorage.setItem('theme', 'light'); localStorage.setItem('welcomed', '1'); } catch (_) {}
  });
  await p.goto(BASE + '/train', { waitUntil: 'networkidle', timeout: 30_000 });
  await p.waitForTimeout(500);

  // grab a journey slug from train.js globals (journeys array is global)
  const jSlug = await p.evaluate(() => {
    try {
      if (typeof journeys !== 'undefined' && journeys.length) return journeys[0].slug;
      const btn = document.querySelector('.j-dep-ticket[data-slug]');
      if (btn) return btn.dataset.slug;
      return null;
    } catch (_) { return null; }
  });

  // Try to find a journey ticket on the depart board or via __train
  const jUrl = jSlug ? `${BASE}/train?j=${jSlug}` : null;

  if (jUrl) {
    console.log(`\n  ?j= URL: ${jUrl}`);
    const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    const p2   = await ctx2.newPage();
    await p2.addInitScript(() => {
      try { localStorage.setItem('theme', 'light'); localStorage.setItem('welcomed', '1'); } catch (_) {}
    });
    await p2.goto(jUrl, { waitUntil: 'networkidle', timeout: 30_000 });
    await p2.waitForTimeout(1000);
    const jCard = await p2.$('.jq-card, .j-dep-ticket, .journey-mode');
    console.log(`  ?j= restored: ${jCard ? '✓ journey element found' : '✗ journey element missing'}`);
    await p2.screenshot({ path: join(OUT_DIR, 'shared_j_link.png'), fullPage: false });
    await ctx2.close();
  } else {
    // Try known journey slugs from the depart board
    console.log(`  ?j= slug not found via DOM — trying to board a journey directly`);
    const jTicket = await p.$('.j-dep-ticket');
    if (jTicket) {
      const slug = await jTicket.evaluate(el => el.dataset.slug);
      if (slug) {
        const url = `${BASE}/train?j=${slug}`;
        console.log(`  ?j= URL: ${url}`);
        const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
        const p2   = await ctx2.newPage();
        await p2.addInitScript(() => {
          try { localStorage.setItem('theme', 'light'); localStorage.setItem('welcomed', '1'); } catch (_) {}
        });
        await p2.goto(url, { waitUntil: 'networkidle', timeout: 30_000 });
        await p2.waitForTimeout(1000);
        const jCard = await p2.$('.jq-card, .j-dep-ticket, .journey-mode');
        console.log(`  ?j= restored: ${jCard ? '✓ journey element found' : '✗ journey element missing'}`);
        await p2.screenshot({ path: join(OUT_DIR, 'shared_j_link.png'), fullPage: false });
        await ctx2.close();
      }
    }
  }
  await ctx.close();
}

await browser.close();
console.log(`\nScreenshots in: ${OUT_DIR}`);
if (errors.length) {
  console.log('\nConsole errors:');
  errors.forEach(e => console.log('  ' + e));
}
