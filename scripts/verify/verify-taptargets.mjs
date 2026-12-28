import { chromium } from 'playwright';
import { mkdirSync } from 'fs';

mkdirSync('verify-shots', { recursive: true });

const BASE = 'http://localhost:3003';
const THRESHOLD = 44;

const br = await chromium.launch({ headless: true });

async function measurePage(url, label, clearWelcome = true) {
  const ctx = await br.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();

  await page.addInitScript((cw) => {
    try {
      if (cw) localStorage.setItem('welcomed', '1');
      else localStorage.removeItem('welcomed');
    } catch (_) {}
  }, clearWelcome);

  await page.goto(url, { waitUntil: 'load', timeout: 30000 });
  await page.waitForTimeout(2000);

  const small = await page.evaluate((threshold) => {
    const sel = 'a, button, [role="button"], input, select, textarea';
    const els = Array.from(document.querySelectorAll(sel));
    const results = [];
    for (const el of els) {
      if (!el.offsetParent && el.tagName !== 'BODY') continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;

      // Check ::after pseudo-element for extended tap target
      const after = window.getComputedStyle(el, '::after');
      let tapW = r.width;
      let tapH = r.height;
      if (after.content !== 'none' && after.position === 'absolute') {
        const aw = parseFloat(after.width);
        const ah = parseFloat(after.height);
        if (!isNaN(aw) && aw > tapW) tapW = aw;
        if (!isNaN(ah) && ah > tapH) tapH = ah;
      }

      if (tapW < threshold || tapH < threshold) {
        const id = el.id ? `#${el.id}` : '';
        const cls = el.className ? `.${String(el.className).trim().split(/\s+/).slice(0, 2).join('.')}` : '';
        const txt = (el.textContent || '').trim().slice(0, 40);
        // Skip heat grid cells (intentional tiny design element) — check ancestor
        let inHeatGrid = false;
        let p = el.parentElement;
        while (p) {
          if (p.classList && p.classList.contains('cells')) { inHeatGrid = true; break; }
          p = p.parentElement;
        }
        if (inHeatGrid) continue;
        results.push({
          tag: el.tagName.toLowerCase(),
          id,
          cls,
          txt,
          w: Math.round(r.width),
          h: Math.round(r.height),
          tapW: Math.round(tapW),
          tapH: Math.round(tapH),
        });
      }
    }
    return results;
  }, THRESHOLD);

  if (small.length === 0) {
    console.log(`✅ ${label} — all interactive elements ≥44px tap area`);
  } else {
    console.log(`❌ ${label} — ${small.length} element(s) under 44px:`);
    for (const e of small) {
      const tap = (e.tapW !== e.w || e.tapH !== e.h) ? ` (tap:${e.tapW}×${e.tapH})` : '';
      console.log(`   ${e.tag}${e.id}${e.cls}  "${e.txt}"  ${e.w}×${e.h}${tap}`);
    }
  }

  await ctx.close();
  return small;
}

// 1. Home (overlay dismissed)
await measurePage(BASE + '/', '/');

// 2. Welcome overlay active
await measurePage(BASE + '/?welcome=1', 'welcome overlay', false);

// 3. /train board
await measurePage(BASE + '/train', '/train (board)');

// 4. /train ride (hop-on)
await measurePage(BASE + '/train?j=the-musician-who-could-make-anyone-feel', '/train (ride)');

// 5. /library
await measurePage(BASE + '/library', '/library');

// 6. /lab
await measurePage(BASE + '/lab', '/lab');

// 7. /nook
await measurePage(BASE + '/nook', '/nook');

// 8. /work
await measurePage(BASE + '/work', '/work');

await br.close();
console.log('Done.');
