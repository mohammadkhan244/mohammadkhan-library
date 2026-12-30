import { chromium } from 'playwright';
const BASE = 'http://localhost:3002';
const browser = await chromium.launch();

async function mkPage(url, viewport = { width: 1280, height: 900 }, dark = false) {
  const ctx = await browser.newContext({ viewport });
  const p = await ctx.newPage();
  if (dark) await ctx.emulateMedia({ colorScheme: 'dark' });
  await p.addInitScript(() => {
    try { sessionStorage.clear(); } catch(e){}
  });
  await p.goto(BASE + url, { waitUntil: 'networkidle' });
  return { p, ctx };
}

// 1. 3 cards show on intro
{
  const { p, ctx } = await mkPage('/nook');
  await p.waitForTimeout(1200);
  const cards = await p.$$('.ni-card');
  console.log(`1. Cards: ${cards.length} (expected 3) — ${cards.length === 3 ? 'PASS' : 'FAIL'}`);
  if (cards.length > 0) {
    const types  = await Promise.all(cards.map(c => c.$eval('.ni-card-type',  el => el.textContent)));
    const titles = await Promise.all(cards.map(c => c.$eval('.ni-card-title', el => el.textContent)));
    types.forEach((t, i) => console.log(`   Card ${i+1}: ${t.trim()} | ${titles[i]?.trim().slice(0,45)}`));
    // Check type diversity (at least 1 Story + 1 Newsletter)
    const hasStory = types.some(t => t.includes('Story'));
    const hasPost  = types.some(t => t.includes('Newsletter'));
    console.log(`   Has Story: ${hasStory} Has Newsletter: ${hasPost} — ${hasStory && hasPost ? 'PASS' : 'FAIL'}`);
  }
  await ctx.close();
}

// 2. nook-scene inert while intro showing
{
  const { p, ctx } = await mkPage('/nook');
  await p.waitForTimeout(600);
  const sceneInert = await p.$eval('.nook-scene', el => el.inert).catch(() => null);
  const tabsInert  = await p.$eval('.train-tabs.nook-tabs', el => el.inert).catch(() => null);
  console.log(`2. Inert: scene=${sceneInert} tabs=${tabsInert} — ${sceneInert && tabsInert ? 'PASS' : 'FAIL'}`);
  await ctx.close();
}

// 3. Header links on top of overlay (elementFromPoint)
{
  const { p, ctx } = await mkPage('/nook');
  await p.waitForTimeout(600);
  const results = await p.evaluate(() => {
    return Array.from(document.querySelectorAll('.nook-nav a')).map(a => {
      const r  = a.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const top = document.elementFromPoint(cx, cy);
      const isLink = top === a || a.contains(top);
      return { href: a.pathname, isLink };
    });
  });
  const allClickable = results.every(r => r.isLink);
  results.forEach(r => console.log(`   Header ${r.href}: link on top=${r.isLink}`));
  console.log(`3. Header clickable: ${allClickable ? 'PASS' : 'FAIL'}`);
  await ctx.close();
}

// 4. Escape navigates away (not enter)
{
  const { p, ctx } = await mkPage('/nook');
  await p.waitForTimeout(800);
  await Promise.race([
    p.waitForNavigation({ waitUntil: 'commit', timeout: 3000 }).catch(() => {}),
    (async () => {
      await p.keyboard.press('Escape');
      await p.waitForTimeout(2000);
    })(),
  ]);
  const url = p.url().replace(BASE, '') || '/';
  const movedAway = url !== '/nook';
  console.log(`4. Escape -> ${url} (moved away=${movedAway}) — ${movedAway ? 'PASS' : 'FAIL (stayed on /nook)'}`);
  await ctx.close();
}

// 5. Enter btn enters
{
  const { p, ctx } = await mkPage('/nook');
  await p.waitForTimeout(1600);
  await p.click('#ni-enter');
  await p.waitForTimeout(500);
  const overlayGone = !(await p.$('#nook-intro'));
  const sceneActive = await p.$eval('.nook-scene', el => !el.inert).catch(() => false);
  console.log(`5. Enter: overlay gone=${overlayGone} scene.inert=false=${sceneActive} — ${overlayGone && sceneActive ? 'PASS' : 'FAIL'}`);
  await ctx.close();
}

// 6. Leave button visible and 44px+
{
  const { p, ctx } = await mkPage('/nook?enter=1');
  await p.waitForTimeout(500);
  const leaveBtn = await p.$('#nook-leave');
  const h = leaveBtn ? Math.round((await leaveBtn.boundingBox()).height) : 0;
  console.log(`6. Leave btn: h=${h}px — ${h >= 44 ? 'PASS' : 'FAIL'}`);
  await ctx.close();
}

// 7. Arrow keys move between cards
{
  const { p, ctx } = await mkPage('/nook');
  await p.waitForTimeout(1600);
  const c0 = await p.$('.ni-card');
  if (c0) {
    await c0.focus();
    await p.keyboard.press('ArrowDown');
    await p.waitForTimeout(80);
    const c1checked = await p.$eval('.ni-card:nth-child(2)', el => el.getAttribute('aria-checked'));
    console.log(`7. ArrowDown -> card2 aria-checked=${c1checked} — ${c1checked === 'true' ? 'PASS' : 'FAIL'}`);
  } else {
    console.log('7. Arrow keys: no card found — FAIL');
  }
  await ctx.close();
}

// 8. Same picks on 2 loads (deterministic)
{
  const getTitles = async () => {
    const { p, ctx } = await mkPage('/nook');
    await p.waitForTimeout(1000);
    const t = await p.$$eval('.ni-card-title', els => els.map(e => e.textContent?.trim()));
    await ctx.close();
    return t;
  };
  const r1 = await getTitles();
  const r2 = await getTitles();
  const same = JSON.stringify(r1) === JSON.stringify(r2);
  console.log(`8. Deterministic: ${same ? 'PASS' : 'FAIL'} (${r1.map(t => t?.slice(0,20)).join(' | ')})`);
}

// 9. Redirect / stray param
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage();
  await p.addInitScript(() => { try { sessionStorage.clear(); } catch(e){} });
  await p.goto(BASE + '/library?tab=nook', { waitUntil: 'networkidle' });
  await p.waitForTimeout(600);
  const u = p.url().replace(BASE, '');
  console.log(`9. /library?tab=nook -> ${u} — ${u === '/nook' ? 'PASS' : 'FAIL'}`);
  await ctx.close();
}

// 10. Tap targets at 390px
{
  const { p, ctx } = await mkPage('/nook', { width: 390, height: 844 });
  await p.waitForTimeout(1200);
  const checks = [
    { sel: '#ni-back',  label: 'Back btn'  },
    { sel: '#ni-enter', label: 'Enter btn' },
    { sel: '.ni-card',  label: 'Card 1'    },
  ];
  for (const c of checks) {
    const el = await p.$(c.sel);
    const h  = el ? Math.round((await el.boundingBox()).height) : 0;
    console.log(`10. Tap ${c.label}: ${h}px — ${h >= 44 ? 'PASS' : 'FAIL'}`);
  }
  // Also check Leave btn at 390px (after entering)
  const { p: p2, ctx: ctx2 } = await mkPage('/nook?enter=1', { width: 390, height: 844 });
  await p2.waitForTimeout(500);
  const leaveEl = await p2.$('#nook-leave');
  const lh = leaveEl ? Math.round((await leaveEl.boundingBox()).height) : 0;
  console.log(`10. Tap Leave btn 390px: ${lh}px — ${lh >= 44 ? 'PASS' : 'FAIL'}`);
  await ctx.close(); await ctx2.close();
}

// 11. No console errors on nook entry
{
  const { p, ctx } = await mkPage('/nook?enter=1');
  const errors = [];
  p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await p.waitForTimeout(1500);
  console.log(`11. Console errors: ${errors.length === 0 ? 'none — PASS' : errors.join('; ')}`);
  await ctx.close();
}

await browser.close();
console.log('\nAll checks done.');
