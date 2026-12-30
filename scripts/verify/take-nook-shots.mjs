import { chromium } from 'playwright';
const BASE = 'http://localhost:3002';
const browser = await chromium.launch();

async function shot(url, file, viewport, dark = false, opts = {}) {
  const ctx = await browser.newContext({ viewport });
  const p = await ctx.newPage();
  if (dark) await p.emulateMedia({ colorScheme: 'dark' });
  await p.addInitScript((o) => {
    try {
      sessionStorage.clear();
      if (o.skipIntro) sessionStorage.setItem('nook-intro-seen', '1');
      if (o.theme) document.documentElement.setAttribute('data-theme', o.theme);
      // Override reducedMotion to skip fade-in for screenshots
      if (o.skipFade) {
        const orig = window.matchMedia;
        window.matchMedia = q => {
          const r = orig.call(window, q);
          if (q.includes('reduced-motion')) return { ...r, matches: true };
          return r;
        };
      }
      if (o.carriage) {
        sessionStorage.setItem('nook-carriage', JSON.stringify(o.carriage));
      }
    } catch(e){}
  }, opts);
  await p.goto(BASE + url, { waitUntil: 'networkidle' });
  await p.waitForTimeout(opts.wait || 800);
  if (opts.theme) await p.evaluate(t => document.documentElement.setAttribute('data-theme', t), opts.theme);
  // Force intro fade-ins visible for screenshots
  if (opts.skipFade) {
    await p.evaluate(() => {
      document.querySelectorAll(
        '.nook-intro .ni-eyebrow,.nook-intro .ni-line,.nook-intro .ni-pick-label,.nook-intro .ni-cards,.nook-intro .ni-enter-btn'
      ).forEach(el => { el.style.opacity = '1'; el.style.transition = 'none'; });
    });
  }
  await p.screenshot({ path: file, fullPage: false });
  await ctx.close();
  console.log('✓', file);
}

const W = { w1280: { width: 1280, height: 900 }, w390: { width: 390, height: 844 } };
const introOpts = { skipFade: true, wait: 1200 };

// ── Nook intro: 3 cards, no carriage ─────────────────────────────────────────
await shot('/nook', 'nook-intro-1280-dark.png',  W.w1280, true,  { ...introOpts });
await shot('/nook', 'nook-intro-1280-light.png', W.w1280, false, { ...introOpts, theme: 'light' });
await shot('/nook', 'nook-intro-390-dark.png',   W.w390,  true,  { ...introOpts });
await shot('/nook', 'nook-intro-390-light.png',  W.w390,  false, { ...introOpts, theme: 'light' });

// ── Nook intro: with "From your ride" card ───────────────────────────────────
const fakeCarriage = [{ id: 'fake-1', t: 'The Reasoning Machine', url: 'https://example.com/reasoning', f: 'Short Story' }];
await shot('/nook', 'nook-intro-carriage-1280-dark.png', W.w1280, true,  { ...introOpts, carriage: fakeCarriage });
await shot('/nook', 'nook-intro-carriage-390-light.png', W.w390,  false, { ...introOpts, carriage: fakeCarriage, theme: 'light' });

// ── Entered nook (Leave the nook visible) ─────────────────────────────────────
await shot('/nook?enter=1', 'nook-entered-1280-dark.png', W.w1280, true,  { wait: 800 });
await shot('/nook?enter=1', 'nook-entered-390-dark.png',  W.w390,  true,  { wait: 800 });

// ── Nav pill: all 5 pages × 1280 light/dark ───────────────────────────────────
for (const [slug, url] of [['home','/'],[' train','/train'],['library','/library'],['lab','/lab'],['nook','/nook?enter=1']]) {
  const s = slug.trim();
  await shot(url, `pill2-${s}-1280-light.png`, W.w1280, false, { skipIntro: true, wait: 800, theme: 'light' });
  await shot(url, `pill2-${s}-1280-dark.png`,  W.w1280, true,  { skipIntro: true, wait: 800 });
}

// ── Nav pill: all 5 pages × 390 (tab bar) ─────────────────────────────────────
for (const [slug, url] of [['home','/'],[' train','/train'],['library','/library'],['lab','/lab'],['nook','/nook?enter=1']]) {
  const s = slug.trim();
  await shot(url, `pill2-bot-${s}-390-light.png`, W.w390, false, { skipIntro: true, wait: 800, theme: 'light' });
  await shot(url, `pill2-bot-${s}-390-dark.png`,  W.w390, true,  { skipIntro: true, wait: 800 });
}

await browser.close();
console.log('Screenshots done.');
