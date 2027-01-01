import { chromium } from 'playwright';

const br = await chromium.launch({ headless: true });

// 1. WANDER SECTION (overlay dismissed)
{
  const ctx = await br.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));

  await page.addInitScript(() => { try { localStorage.setItem('welcomed', '1'); } catch (_) {} });
  await page.goto('http://localhost:3003/', { waitUntil: 'load', timeout: 20000 });
  await page.waitForTimeout(1500);

  const jq     = await page.$('#journey-question');
  const idle   = await page.$('#wander-idle');
  const cards  = await page.$$('#wander-cards > *');
  const shuffle= await page.$('#wander-shuffle');

  console.log('journey-question found:', !!jq);
  console.log('wander-idle found:', !!idle);
  console.log('wander-shuffle found:', !!shuffle);
  console.log('wander cards:', cards.length);

  await page.evaluate(() => { const el = document.getElementById('wander'); if (el) el.scrollIntoView({ behavior: 'instant' }); });
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'verify-shots/wander-correct-1280-light.png' });

  // Check "Where I saw this" and "I don't know" copy in wander
  const pageText = await page.evaluate(() => document.body.innerText);
  console.log('has "Where I saw this":', pageText.includes('Where I saw this'));
  console.log('has "I don\'t know":', pageText.includes("don't know") || pageText.includes("curious"));

  // Mobile
  const ctx2 = await br.newContext({ viewport: { width: 390, height: 844 } });
  const p2   = await ctx2.newPage();
  await p2.addInitScript(() => { try { localStorage.setItem('welcomed', '1'); } catch (_) {} });
  await p2.goto('http://localhost:3003/', { waitUntil: 'load', timeout: 20000 });
  await p2.waitForTimeout(1200);
  await p2.evaluate(() => { const el = document.getElementById('wander'); if (el) el.scrollIntoView({ behavior: 'instant' }); });
  await p2.waitForTimeout(500);
  await p2.screenshot({ path: 'verify-shots/wander-correct-390-light.png' });
  await ctx2.close();

  console.log('home console errors:', errors.length, errors.slice(0, 3));
  await ctx.close();
}

// 2. HEROLINE PHRASE CYCLING
{
  const ctx  = await br.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  await page.addInitScript(() => { try { localStorage.setItem('welcomed', '1'); } catch (_) {} });
  await page.goto('http://localhost:3003/', { waitUntil: 'load', timeout: 20000 });
  await page.waitForTimeout(500);

  const p1 = await page.$eval('.fd-phrase-accent', el => el.textContent).catch(() => null);
  await page.waitForTimeout(3500);
  const p2 = await page.$eval('.fd-phrase-accent', el => el.textContent).catch(() => null);
  await page.waitForTimeout(3500);
  const p3 = await page.$eval('.fd-phrase-accent', el => el.textContent).catch(() => null);
  console.log('HeroLine phrases seen:', [p1, p2, p3]);
  console.log('HeroLine cycling:', p1 !== p2 || p2 !== p3);

  await page.screenshot({ path: 'verify-shots/hero-phrase2-1280-light.png' });
  await ctx.close();
}

// 3. COMBINE — pick 2 pieces then open
{
  const ctx  = await br.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  await page.goto('http://localhost:3003/train?j=the-musician-who-could-make-anyone-feel', { waitUntil: 'load', timeout: 20000 });
  await page.waitForTimeout(1000);

  // Advance to trap (step 1) via first dep ticket
  const firstTicket = await page.$('.j-dep-ticket:first-child');
  if (firstTicket) { await firstTicket.click(); await page.waitForTimeout(700); }

  // Pick up piece at trap
  await page.evaluate(() => { const b = document.querySelector('.j-pickup'); if (b) b.click(); });
  await page.waitForTimeout(500);

  // Check if advance to key via q-btn is needed
  const qBtn = await page.$('#j-stop-q');
  if (qBtn) { await qBtn.click(); await page.waitForTimeout(600); }

  // Pick up piece at key
  await page.evaluate(() => { const b = document.querySelector('.j-pickup'); if (b) b.click(); });
  await page.waitForTimeout(500);

  const seats = await page.$eval('.cp-seats', el => el.textContent).catch(() => 'n/a');
  console.log('carriage seats after 2 pickups:', seats);

  await page.screenshot({ path: 'verify-shots/carriage-2pieces-1280-light.png' });

  // Try opening combine
  const opened = await page.evaluate(() => {
    const panelBtn = document.getElementById('j-panel-combine');
    if (panelBtn) { panelBtn.click(); return 'panel'; }
    const barBtn = document.getElementById('cb-combine');
    if (barBtn && !barBtn.hidden) { barBtn.click(); return 'bar'; }
    return null;
  });
  await page.waitForTimeout(500);
  const combineOpen = await page.isVisible('#combine-sheet');
  console.log('combine opened via:', opened, '| sheet visible:', combineOpen);
  if (combineOpen) {
    await page.screenshot({ path: 'verify-shots/combine-open-1280-light.png' });
    const combineContent = await page.$eval('#combine-inner', el => el.innerText).catch(() => '');
    console.log('combine content (first 200):', combineContent.slice(0, 200));
  }

  await ctx.close();
}

// 4. CHECK NEXT.JS DEV ISSUE (run from terminal, check dev-server.log)
{
  const ctx  = await br.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const jsErrors = [];
  page.on('pageerror', e => jsErrors.push(e.message));
  await page.goto('http://localhost:3003/', { waitUntil: 'load', timeout: 20000 });
  await page.waitForTimeout(1000);
  // Check for Next.js dev-mode indicator (the N badge)
  const nextBadge = await page.$$('[class*="nextjs"], [id*="__NEXT"]');
  console.log('Next.js dev badge elements:', nextBadge.length);
  console.log('JS errors on /:', jsErrors.slice(0, 3));
  await ctx.close();
}

// 5. LIBRARY OG CHECK (via metadata link)
{
  const ctx  = await br.newContext({ viewport: { width: 1200, height: 630 } });
  const page = await ctx.newPage();
  await page.goto('http://localhost:3003/library', { waitUntil: 'load', timeout: 20000 });
  const ogImg = await page.$eval('meta[property="og:image"]', el => el.content).catch(() => null);
  console.log('library og:image:', ogImg);
  await ctx.close();
}

// 6. /og/story OG check (the library card)
{
  const ctx  = await br.newContext({ viewport: { width: 1200, height: 630 } });
  const page = await ctx.newPage();
  const resp = await page.goto('http://localhost:3003/og/story', { waitUntil: 'load', timeout: 20000 });
  console.log('og/story status:', resp?.status(), resp?.headers()['content-type']);
  await ctx.close();
}

// 7. /og/nook OG check
{
  const ctx  = await br.newContext({ viewport: { width: 1200, height: 630 } });
  const page = await ctx.newPage();
  const resp = await page.goto('http://localhost:3003/og/nook', { waitUntil: 'load', timeout: 20000 });
  console.log('og/nook status:', resp?.status(), resp?.headers()['content-type']);
  await ctx.close();
}

await br.close();
console.log('Done.');
