import { chromium } from 'playwright';

const br = await chromium.launch();

// ── Carriage with 2 pieces + Combine panel ──
{
  const ctx = await br.newContext({ viewport: { width: 1280, height: 900 } });
  const p = await ctx.newPage();
  await p.goto('http://localhost:3003/train?j=the-winning-streak-nobody-understands', { waitUntil: 'networkidle' });
  await p.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
  await p.waitForTimeout(400);

  // Advance to jStep 1 (trap stop)
  await p.click('.j-dep-ticket:first-child');
  await p.waitForTimeout(600);

  // Pick up piece at jStep 1 via JS (bypasses visibility)
  await p.evaluate(() => { const b = document.querySelector('.j-pickup'); if (b) b.click(); });
  await p.waitForTimeout(400);

  // Use "Change trains" ticket to hop to another journey keeping carriage
  const changeTicket = await p.$('.j-dep-ticket[data-slug]');
  if (changeTicket) {
    await changeTicket.click({ force: true });
    await p.waitForTimeout(600);
  }

  // Advance to jStep 1 of the new journey
  await p.click('.j-dep-ticket:first-child');
  await p.waitForTimeout(600);

  // Pick up a different piece from this stop
  await p.evaluate(() => { const b = document.querySelector('.j-pickup'); if (b) b.click(); });
  await p.waitForTimeout(400);

  const seats = await p.$eval('#carriage-panel .cp-seats', el => el.textContent).catch(() => '?');
  console.log('seats:', seats);

  await p.screenshot({ path: 'carriage-combine-1280-light.png', fullPage: false });
  console.log('carriage-combine-1280-light done');

  // Open combine — try panel button first, then bar button via JS
  const combineOpened = await p.evaluate(() => {
    const panelBtn = document.getElementById('j-panel-combine');
    if (panelBtn) { panelBtn.click(); return 'panel'; }
    const barBtn = document.getElementById('cb-combine');
    if (barBtn) { barBtn.click(); return 'bar'; }
    return null;
  });
  console.log('combine opened via:', combineOpened);
  await p.waitForTimeout(500);
  await p.screenshot({ path: 'combine-open-1280-light.png', fullPage: false });
  console.log('combine-open-1280-light done');
  await ctx.close();
}

// ── Final stop 1280px light + dark ──
for (const [theme, suffix] of [['light', 'light'], ['dark', 'dark']]) {
  const ctx = await br.newContext({ viewport: { width: 1280, height: 900 } });
  const p = await ctx.newPage();
  await p.goto('http://localhost:3003/train?j=the-winning-streak-nobody-understands', { waitUntil: 'networkidle' });
  await p.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
  await p.waitForTimeout(400);
  await p.click('.j-dep-ticket:first-child'); await p.waitForTimeout(400);
  // Click in-stop q btn to advance to jStep 2
  await p.evaluate(() => { const b = document.getElementById('j-stop-q'); if (b) b.click(); });
  await p.waitForTimeout(400);
  // Click in-stop q btn to advance to jStep 3
  await p.evaluate(() => { const b = document.getElementById('j-stop-q'); if (b) b.click(); });
  await p.waitForTimeout(400);
  await p.screenshot({ path: `final-stop-1280-${suffix}.png`, fullPage: false });
  console.log(`final-stop-1280-${suffix} done`);
  await ctx.close();
}

// ── Final stop 390px light ──
{
  const ctx = await br.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage();
  await p.goto('http://localhost:3003/train?j=the-winning-streak-nobody-understands', { waitUntil: 'networkidle' });
  await p.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
  await p.waitForTimeout(400);
  await p.click('.j-dep-ticket:first-child'); await p.waitForTimeout(400);
  await p.evaluate(() => { const b = document.getElementById('j-stop-q'); if (b) b.click(); });
  await p.waitForTimeout(400);
  await p.evaluate(() => { const b = document.getElementById('j-stop-q'); if (b) b.click(); });
  await p.waitForTimeout(400);
  await p.screenshot({ path: 'final-stop-390-light.png', fullPage: false });
  console.log('final-stop-390-light done');
  await ctx.close();
}

await br.close();
console.log('All done');
