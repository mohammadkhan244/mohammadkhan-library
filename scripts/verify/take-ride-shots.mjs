import { chromium } from 'playwright';
import path from 'path';
import { fileURLToPath } from 'url';

const __dir = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(__dir, '../../audit/shots');

const br = await chromium.launch();

async function shot(page, name) {
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(OUT, name), fullPage: true });
  console.log('✓', name);
}

for (const theme of ['light', 'dark']) {
  for (const width of [390, 1280]) {
    const ctx = await br.newContext({ viewport: { width, height: 844 } });
    const p = await ctx.newPage();

    // Board a random story-mode train
    await p.goto('http://localhost:3010/train', { waitUntil: 'networkidle' });
    await p.evaluate(t => document.documentElement.setAttribute('data-theme', t), theme);
    await p.waitForTimeout(300);

    // Click "Board a random train"
    const boardBtn = await p.$('#board-random');
    if (boardBtn) await boardBtn.click();
    await p.waitForTimeout(800);

    await shot(p, `ride-stop1-${width}-${theme}.png`);

    // Pick up the current piece then scroll down
    const pickupBtn = await p.$('.pickup-btn-new');
    if (pickupBtn) await pickupBtn.click();
    await p.waitForTimeout(300);

    // Click a next-stop choice if available
    const choiceBtn = await p.$('.rc-card');
    if (choiceBtn) {
      await choiceBtn.click();
      await p.waitForTimeout(600);
      await shot(p, `ride-stop2-connector-${width}-${theme}.png`);

      // Pick up second piece
      const pu2 = await p.$('.pickup-btn-new');
      if (pu2) await pu2.click();
      await p.waitForTimeout(300);

      // Scroll to combine section
      const comb = await p.$('#ride-combine-section');
      if (comb) {
        await comb.scrollIntoViewIfNeeded();
        await p.waitForTimeout(400);
        await shot(p, `ride-combine-${width}-${theme}.png`);
      }

      // Scroll to ending
      const ending = await p.$('#ride-ending');
      if (ending) {
        await ending.scrollIntoViewIfNeeded();
        await p.waitForTimeout(400);
        await shot(p, `ride-ending-${width}-${theme}.png`);
      }
    }

    await ctx.close();
  }
}

await br.close();
console.log('All ride shots done.');
