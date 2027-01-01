import { chromium } from 'playwright';

const br = await chromium.launch();
const ctx = await br.newContext({ viewport: { width: 390, height: 844 } });
const p = await ctx.newPage();
await p.goto('http://localhost:3010/train', { waitUntil: 'networkidle' });
const btn = await p.$('#board-random');
if (btn) await btn.click();
await p.waitForTimeout(700);
const pu1 = await p.$('.pickup-btn-new');
if (pu1) await pu1.click();
await p.waitForTimeout(200);
const ch = await p.$('.rc-card');
if (ch) await ch.click();
await p.waitForTimeout(600);
const pu2 = await p.$('.pickup-btn-new');
if (pu2) await pu2.click();
await p.waitForTimeout(200);
const end = await p.$('#ride-ending');
if (end) { await end.scrollIntoViewIfNeeded(); await p.waitForTimeout(600); }
await p.screenshot({ path: 'audit/shots/ride-ending-embed-390.png', fullPage: false });
console.log('done');
await br.close();
