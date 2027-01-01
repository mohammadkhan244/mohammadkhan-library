import { chromium } from 'playwright';
import path from 'path';
import { fileURLToPath } from 'url';

const __dir = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(__dir, '../../audit/shots');

const br = await chromium.launch();

async function shot(page, name) {
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT, name), fullPage: true });
  console.log('✓', name);
}

// First, get the first journey slug from the page data
const ctx0 = await br.newContext({ viewport: { width: 1280, height: 900 } });
const p0 = await ctx0.newPage();
await p0.goto('http://localhost:3030/train', { waitUntil: 'networkidle' });
const jSlug = await p0.evaluate(() => {
  const el = document.getElementById('train-data');
  if (!el) return null;
  const d = JSON.parse(el.textContent);
  return d.journeys && d.journeys.length >= 3 ? d.journeys[0].slug : null;
});
console.log('Journey slug:', jSlug);
await ctx0.close();

for (const theme of ['dark', 'light']) {
  for (const width of [390, 1280]) {
    const ctx = await br.newContext({ viewport: { width, height: 900 } });
    const p = await ctx.newPage();

    // ── 1. Journey from a board row (direct URL) ──
    if (jSlug) {
      await p.goto(`http://localhost:3030/train?j=${jSlug}`, { waitUntil: 'networkidle' });
      await p.evaluate(t => document.documentElement.setAttribute('data-theme', t), theme);
      await p.waitForTimeout(600);
      await shot(p, `cp1-journey-step0-${width}-${theme}.png`);

      // Click Ride on (step 0 → 1)
      let rideOn = await p.$('.btn-ride-on');
      if (rideOn) {
        await rideOn.click();
        await p.waitForTimeout(600);
        await shot(p, `cp1-journey-step1-${width}-${theme}.png`);

        // Pick up a piece at step 1
        const pickup = await p.$('.j-pickup:not([data-picked])');
        if (pickup) { await pickup.click(); await p.waitForTimeout(300); }

        // Check if combine section appeared
        const comb1 = await p.$('#ride-combine-section:not([hidden])');
        if (comb1) {
          await comb1.scrollIntoViewIfNeeded();
          await p.waitForTimeout(300);
          await shot(p, `cp1-journey-combine-step1-${width}-${theme}.png`);
        }

        // Ride on (step 1 → 2)
        rideOn = await p.$('.btn-ride-on');
        if (rideOn) {
          await rideOn.click();
          await p.waitForTimeout(600);
          await shot(p, `cp1-journey-step2-${width}-${theme}.png`);

          // Pick up a piece at step 2
          const pickup2 = await p.$('.j-pickup:not([data-picked])');
          if (pickup2) { await pickup2.click(); await p.waitForTimeout(300); }

          // Ride on to ending (step 2 → 3)
          rideOn = await p.$('.btn-ride-on');
          if (rideOn) {
            await rideOn.click();
            await p.waitForTimeout(600);
            await shot(p, `cp1-journey-step3-${width}-${theme}.png`);

            // Scroll to combine section
            const comb = await p.$('#ride-combine-section:not([hidden])');
            if (comb) {
              await comb.scrollIntoViewIfNeeded();
              await p.waitForTimeout(300);
              await shot(p, `cp1-journey-combine-${width}-${theme}.png`);
            } else {
              console.log('No combine section at step3', width, theme);
            }

            // Scroll to ending embed
            const ending = await p.$('#ride-ending:not([hidden])');
            if (ending) {
              await ending.scrollIntoViewIfNeeded();
              await p.waitForTimeout(600);
              await shot(p, `cp1-journey-tool-${width}-${theme}.png`);
            } else {
              console.log('No ride-ending visible at step3', width, theme);
            }
          }
        }
      }
    } else {
      console.log('No journeys available — skipping journey shots');
    }

    // ── 2. Random thought (story mode via #board-random) ──
    await p.goto('http://localhost:3030/train', { waitUntil: 'networkidle' });
    await p.evaluate(t => document.documentElement.setAttribute('data-theme', t), theme);
    await p.waitForTimeout(500);

    const boardRandom = await p.$('#board-random');
    if (boardRandom) {
      await boardRandom.click();
      await p.waitForTimeout(800);
      await shot(p, `cp1-story-step1-${width}-${theme}.png`);

      const pickup = await p.$('.pickup-btn-new');
      if (pickup) { await pickup.click(); await p.waitForTimeout(300); }
      const choice = await p.$('.rc-card');
      if (choice) {
        await choice.click();
        await p.waitForTimeout(600);
        await shot(p, `cp1-story-step2-${width}-${theme}.png`);

        const pu2 = await p.$('.pickup-btn-new');
        if (pu2) { await pu2.click(); await p.waitForTimeout(300); }

        const comb = await p.$('#ride-combine-section:not([hidden])');
        if (comb) {
          await comb.scrollIntoViewIfNeeded();
          await p.waitForTimeout(400);
          await shot(p, `cp1-story-combine-${width}-${theme}.png`);
        }
        const ending = await p.$('#ride-ending:not([hidden])');
        if (ending) {
          await ending.scrollIntoViewIfNeeded();
          await p.waitForTimeout(600);
          await shot(p, `cp1-story-ending-${width}-${theme}.png`);
        }
      }
    }

    await ctx.close();
  }
}

await br.close();
console.log('Checkpoint 1 shots done →', OUT);
