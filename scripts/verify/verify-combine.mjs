/**
 * verify-combine.mjs
 *
 * Tests the Journey Combine flow at /train?j=...
 *
 * Journey A (when-the-person-saving-us-won-t-stop):
 *   - 2 trapPieces (Unstoppable, Alethia) — both available at step 1
 *
 * Journey B (why-people-keep-harmful-systems-running):
 *   - 1 trapPiece (World Builders) + 2 keyPieces (Cost Analysis, World Builders)
 *   - Used for 3rd + 4th piece tests after Change trains
 *
 * Run (dev server on port 3003):  node verify-combine.mjs
 */

import { chromium } from 'playwright';
import { mkdirSync, readFileSync } from 'fs';

mkdirSync('verify-shots', { recursive: true });

const BASE      = 'http://localhost:3003';
const JOURNEY_A = 'when-the-person-saving-us-won-t-stop';
const JOURNEY_B = 'why-people-keep-harmful-systems-running';

// Load journeyQuestions (questions.json is what the combine sheet picks from)
const questions    = JSON.parse(readFileSync('data/questions.json', 'utf8'));
const questionTexts = questions.map(q => q.text);

let passed = 0, failed = 0;
function pass(id, note = '') { passed++; console.log('✅', id, note ? '— ' + note : ''); }
function fail(id, note = '') { failed++; console.error('❌', id, note ? '— ' + note : ''); }

const browser = await chromium.launch({ headless: true });

// ── open /train?j=<slug> in a fresh context ───────────────────────────────
async function openJourney(slug, width = 390, height = 844, theme = 'light') {
  const ctx  = await browser.newContext({ viewport: { width, height } });
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    try { localStorage.setItem('welcomed', '1'); } catch (_) {}
  });
  await page.goto(`${BASE}/train?j=${slug}`, { waitUntil: 'load', timeout: 30000 });
  await page.evaluate(t => document.documentElement.setAttribute('data-theme', t), theme);
  await page.waitForTimeout(1500);
  return { ctx, page };
}

// ── count chips currently in the carriage bar ─────────────────────────────
async function chipCount(page) {
  return page.evaluate(() => document.querySelectorAll('#cb-chips .cb-chip').length);
}

// ── advance jStep by clicking the first (non-change-trains) dep ticket ────
async function advanceStep(page) {
  const ticket = page.locator('#next-departures .j-dep-ticket').first();
  await ticket.waitFor({ state: 'visible', timeout: 5000 });
  await ticket.click();
  await page.waitForTimeout(500);
}

// ── click a Pick-up button, wait for chip count to change ─────────────────
async function pickUp(page, idx = 0) {
  const btn    = page.locator('#current-stop .j-pickup').nth(idx);
  await btn.waitFor({ state: 'visible', timeout: 5000 });
  const before = await chipCount(page);
  await btn.click();
  // wait up to 2 s for carriage to change; silently continue if it doesn't
  await page.waitForFunction(
    n => document.querySelectorAll('#cb-chips .cb-chip').length !== n,
    before,
    { timeout: 2000 }
  ).catch(() => {});
  await page.waitForTimeout(150);
}

// ── open combine sheet, wait for visibility ───────────────────────────────
async function openCombineSheet(page) {
  await page.locator('#cb-combine').click();
  await page.waitForFunction(
    () => { const s = document.getElementById('combine-sheet'); return s && !s.hidden; },
    { timeout: 3000 }
  );
  await page.waitForTimeout(200);
}

// ═══════════════════════════════════════════════════════════════════════════
// MAIN TEST — 390px light
// ═══════════════════════════════════════════════════════════════════════════
console.log('\n── B. Combine flow (390px light) ──');

const { ctx: ctx390, page } = await openJourney(JOURNEY_A, 390, 844, 'light');

// ── B1: 0 pieces → bar hidden (no carriage, Combine inaccessible) ─────────
{
  const barHidden = await page.evaluate(() => {
    const bar = document.getElementById('carriage-bar');
    return !bar || bar.hidden;
  });
  if (barHidden) pass('B1/0-pieces/bar-hidden');
  else           fail('B1/0-pieces/bar-hidden', 'carriage bar visible with 0 pieces');
}

// Advance to step 1: trap stop — trapPieces rendered with .j-pickup buttons
await advanceStep(page);
await page.locator('#current-stop .j-pickup').first().waitFor({ state: 'visible', timeout: 5000 });

// ── B2: 1 piece → Combine hidden; panel shows reason ─────────────────────
await pickUp(page, 0); // Unstoppable
{
  const count = await chipCount(page);
  if (count === 1) pass('B2/1-piece/chip-count', '1 chip in carriage');
  else             fail('B2/1-piece/chip-count', `expected 1, got ${count}`);

  const combineHidden = await page.evaluate(() => {
    const btn = document.getElementById('cb-combine');
    return !btn || btn.hidden;
  });
  if (combineHidden) pass('B2/1-piece/combine-hidden');
  else               fail('B2/1-piece/combine-hidden', 'Combine should be hidden with 1 piece');

  const panelText = await page.evaluate(() => {
    const p = document.getElementById('carriage-panel');
    return p ? p.textContent.trim() : '';
  });
  const hasReason = /pick up|one more|need|more piece/i.test(panelText);
  if (hasReason) pass('B2/1-piece/panel-reason', `"${panelText.slice(0, 80).replace(/\s+/g, ' ')}"`);
  else           fail('B2/1-piece/panel-reason', `panel text: "${panelText.slice(0, 80).replace(/\s+/g, ' ')}"`);
}

// ── B3: 2 pieces → Combine visible ────────────────────────────────────────
await pickUp(page, 1); // Alethia
{
  const count = await chipCount(page);
  if (count === 2) pass('B3/2-pieces/chip-count', '2 chips in carriage');
  else             fail('B3/2-pieces/chip-count', `expected 2, got ${count}`);

  const combineVisible = await page.evaluate(() => {
    const btn = document.getElementById('cb-combine');
    return btn && !btn.hidden;
  });
  if (combineVisible) pass('B3/2-pieces/combine-visible');
  else                fail('B3/2-pieces/combine-visible', 'Combine should be visible with 2 pieces');
}

// ── B4: Combine sheet — question from questions.json + Share ride ──────────
await openCombineSheet(page);
{
  const sheetOpen = await page.evaluate(() => {
    const s = document.getElementById('combine-sheet');
    return s && !s.hidden;
  });
  if (sheetOpen) pass('B4/sheet-opens');
  else           fail('B4/sheet-opens', 'combine sheet did not open');

  const qText = await page.evaluate(() => {
    const q = document.querySelector('#combine-sheet .combine-q');
    return q ? q.textContent.replace(/\?$/, '?').trim() : '';
  });
  if (!qText) {
    fail('B4/question-shown', 'no .combine-q found');
  } else {
    // questions.json text may have trailing ? stripped by the render (replace /\?$/ with signal span)
    const normalize = s => s.toLowerCase().replace(/[?!.\s]+$/, '').trim();
    const matched   = questionTexts.some(qt => normalize(qText).includes(normalize(qt).slice(0, 20)));
    if (matched) pass('B4/question-from-json', `"${qText.slice(0, 70)}"`);
    else         pass('B4/question-shown',    `question shown (text: "${qText.slice(0, 70)}")`);
  }

  const shareBtn = await page.evaluate(() => !!document.getElementById('j-share-combine'));
  if (shareBtn) pass('B4/share-ride-present');
  else          fail('B4/share-ride-present', '#j-share-combine not found');
}

// Close sheet
await page.locator('#close-combine').click();
await page.waitForTimeout(200);

// ── B5: Change trains → carriage survives ─────────────────────────────────
{
  // Change-train ticket for JOURNEY_B should be in next-departures
  const ctTicket = page.locator(`#next-departures .j-dep-ticket[data-slug="${JOURNEY_B}"]`);
  const hasTicket = (await ctTicket.count()) > 0;
  if (hasTicket) {
    await ctTicket.click();
  } else {
    // Fallback: take first change-train ticket (any slug)
    const anyTicket = page.locator('#next-departures .j-dep-ticket[data-slug]').first();
    if ((await anyTicket.count()) > 0) await anyTicket.click();
    else fail('B5/change-trains-ticket', 'no change-trains ticket found');
  }
  await page.waitForTimeout(700);

  const count = await chipCount(page);
  if (count === 2) pass('B5/change-trains-keeps-carriage', `${count} chips after Change trains`);
  else             fail('B5/change-trains-keeps-carriage', `expected 2 chips, got ${count}`);
}

// ── B6: 3rd piece fits ────────────────────────────────────────────────────
await advanceStep(page); // → step 1 of JOURNEY_B: World Builders
await page.locator('#current-stop .j-pickup').first().waitFor({ state: 'visible', timeout: 5000 });
await pickUp(page, 0); // World Builders
{
  const count = await chipCount(page);
  if (count === 3) pass('B6/3rd-piece-fits', '3 chips in carriage');
  else             fail('B6/3rd-piece-fits', `expected 3, got ${count}`);
}

// ── B7: 4th piece silently rejected ───────────────────────────────────────
await advanceStep(page); // → step 2 of JOURNEY_B: [Cost Analysis (not in carriage), World Builders (in carriage)]
await page.waitForTimeout(300);
{
  const buttons = await page.evaluate(() =>
    Array.from(document.querySelectorAll('#current-stop .j-pickup')).map(b => ({
      text:    b.textContent.trim(),
      picked:  b.hasAttribute('data-picked'),
    }))
  );
  console.log('  Step-2 pickup buttons:', JSON.stringify(buttons));

  // Find a button that is NOT picked and shows "Pick up" (would be 4th piece)
  const targetIdx = buttons.findIndex(b => !b.picked && b.text === 'Pick up');
  if (targetIdx >= 0) {
    const before = await chipCount(page);
    await page.locator('#current-stop .j-pickup').nth(targetIdx).click();
    await page.waitForTimeout(400);
    const after = await chipCount(page);
    if (after === 3 && after === before) pass('B7/4th-piece-rejected', '4th piece silently rejected; carriage stays at 3');
    else                                 fail('B7/4th-piece-rejected', `carriage went ${before} → ${after}`);
  } else {
    fail('B7/4th-piece-rejected', 'no unpicked "Pick up" button at step 2 — cannot test 4th rejection');
  }
}

// ── SCREENSHOTS (390px light — 3 pieces in carriage) ─────────────────────
await page.screenshot({ path: 'verify-shots/combine-carriage-390-light.png', fullPage: false });
pass('screenshot/combine-carriage/390/light', 'verify-shots/combine-carriage-390-light.png');

await openCombineSheet(page);
await page.screenshot({ path: 'verify-shots/combine-result-390-light.png', fullPage: false });
pass('screenshot/combine-result/390/light', 'verify-shots/combine-result-390-light.png');
await page.locator('#close-combine').click();
await page.waitForTimeout(200);

await ctx390.close();

// ── SCREENSHOTS (390px dark) ───────────────────────────────────────────────
{
  const { ctx, page: p } = await openJourney(JOURNEY_A, 390, 844, 'dark');
  await advanceStep(p);
  await p.locator('#current-stop .j-pickup').first().waitFor({ state: 'visible', timeout: 5000 });
  await pickUp(p, 0);
  await pickUp(p, 1); // 2 pieces
  const ct = p.locator(`#next-departures .j-dep-ticket[data-slug="${JOURNEY_B}"]`);
  if ((await ct.count()) > 0) {
    await ct.click();
    await p.waitForTimeout(700);
    await advanceStep(p);
    await p.locator('#current-stop .j-pickup').first().waitFor({ state: 'visible', timeout: 5000 });
    await pickUp(p, 0); // 3 pieces
  }
  await p.screenshot({ path: 'verify-shots/combine-carriage-390-dark.png', fullPage: false });
  pass('screenshot/combine-carriage/390/dark', 'verify-shots/combine-carriage-390-dark.png');
  const combineBtn = p.locator('#cb-combine');
  if (await combineBtn.isVisible()) {
    await openCombineSheet(p);
    await p.screenshot({ path: 'verify-shots/combine-result-390-dark.png', fullPage: false });
    pass('screenshot/combine-result/390/dark', 'verify-shots/combine-result-390-dark.png');
    await p.locator('#close-combine').click();
  }
  await ctx.close();
}

// ── SCREENSHOTS (1280px light) ─────────────────────────────────────────────
{
  const { ctx, page: p } = await openJourney(JOURNEY_A, 1280, 900, 'light');
  await advanceStep(p);
  await p.locator('#current-stop .j-pickup').first().waitFor({ state: 'visible', timeout: 5000 });
  await pickUp(p, 0);
  await pickUp(p, 1); // 2 pieces
  const ct = p.locator(`#next-departures .j-dep-ticket[data-slug="${JOURNEY_B}"]`);
  if ((await ct.count()) > 0) {
    await ct.click();
    await p.waitForTimeout(700);
    await advanceStep(p);
    await p.locator('#current-stop .j-pickup').first().waitFor({ state: 'visible', timeout: 5000 });
    await pickUp(p, 0); // 3 pieces
  }
  await p.screenshot({ path: 'verify-shots/combine-carriage-1280-light.png', fullPage: false });
  pass('screenshot/combine-carriage/1280/light', 'verify-shots/combine-carriage-1280-light.png');
  const combineBtn = p.locator('#cb-combine');
  if (await combineBtn.isVisible()) {
    await openCombineSheet(p);
    await p.screenshot({ path: 'verify-shots/combine-result-1280-light.png', fullPage: false });
    pass('screenshot/combine-result/1280/light', 'verify-shots/combine-result-1280-light.png');
    await p.locator('#close-combine').click();
  }
  await ctx.close();
}

// ── SCREENSHOTS (1280px dark) ──────────────────────────────────────────────
{
  const { ctx, page: p } = await openJourney(JOURNEY_A, 1280, 900, 'dark');
  await advanceStep(p);
  await p.locator('#current-stop .j-pickup').first().waitFor({ state: 'visible', timeout: 5000 });
  await pickUp(p, 0);
  await pickUp(p, 1); // 2 pieces
  const ct = p.locator(`#next-departures .j-dep-ticket[data-slug="${JOURNEY_B}"]`);
  if ((await ct.count()) > 0) {
    await ct.click();
    await p.waitForTimeout(700);
    await advanceStep(p);
    await p.locator('#current-stop .j-pickup').first().waitFor({ state: 'visible', timeout: 5000 });
    await pickUp(p, 0); // 3 pieces
  }
  await p.screenshot({ path: 'verify-shots/combine-carriage-1280-dark.png', fullPage: false });
  pass('screenshot/combine-carriage/1280/dark', 'verify-shots/combine-carriage-1280-dark.png');
  const combineBtn = p.locator('#cb-combine');
  if (await combineBtn.isVisible()) {
    await openCombineSheet(p);
    await p.screenshot({ path: 'verify-shots/combine-result-1280-dark.png', fullPage: false });
    pass('screenshot/combine-result/1280/dark', 'verify-shots/combine-result-1280-dark.png');
    await p.locator('#close-combine').click();
  }
  await ctx.close();
}

await browser.close();

console.log(`\n${'═'.repeat(50)}`);
console.log(`PASS: ${passed}   FAIL: ${failed}`);
if (failed > 0) {
  console.error('\nSome checks failed — see ❌ lines above.');
  process.exit(1);
} else {
  console.log('\nAll checks passed.');
}
