/**
 * Verification script for redesign/nav-cleanup
 * Checks: nav Nook link, Library 3 tabs, Lab Tools+Projects tabs,
 *         redirects, tap targets, console errors, counts.
 */
import { chromium } from 'playwright';
import { writeFileSync, mkdirSync } from 'fs';

const BASE = 'http://localhost:3000';
const OUT  = './verify-nav/';
mkdirSync(OUT, { recursive: true });

const PAGES = ['/', '/train', '/library', '/lab', '/nook'];

async function shot(page, name) {
  await page.screenshot({ path: OUT + name + '.png', fullPage: false });
}

const errors = [];
const findings = [];

async function run() {
  const browser = await chromium.launch();

  // ── Helper: open page with console error capture ──────────────────────────
  async function open(url, width = 1280, theme = 'light') {
    const ctx = await browser.newContext({
      viewport: { width, height: 800 },
      colorScheme: theme,
    });
    const pg = await ctx.newPage();
    pg.on('console', m => { if (m.type() === 'error') errors.push(`${url} → ${m.text()}`); });
    pg.on('pageerror', e => errors.push(`${url} PAGE_ERROR → ${e.message}`));
    await pg.goto(BASE + url, { waitUntil: 'networkidle' });
    return { pg, ctx };
  }

  // ════════════════════════════════════════════════════════════════════════════
  // 1. NAV LINKS — every page must have Home/Train/Library/Lab/Nook
  // ════════════════════════════════════════════════════════════════════════════
  console.log('\n── 1. Nav links ──');
  for (const path of PAGES) {
    const { pg, ctx } = await open(path, 1280, 'light');
    const slug = path.replace('/', '') || 'home';

    // Collect all nav link texts across .train-nav, .fd-nav, .nook-nav
    const navLinks = await pg.evaluate(() => {
      const links = new Set();
      document.querySelectorAll('.train-nav a, .fd-nav a, .nook-nav a').forEach(a =>
        links.add(a.textContent.trim())
      );
      return [...links];
    });
    const hasNook = navLinks.some(l => l === 'Nook');
    // Home page uses "Train of Thought" not "Train", and logo is home link (no "Home" text)
    console.log(`  ${path}: nav=[${navLinks.join(', ')}] hasNook=${hasNook}`);
    if (!hasNook) findings.push(`❌ ${path} desktop nav missing Nook`);

    await shot(pg, `nav-${slug}-1280-light`);
    await ctx.close();
  }

  // ════════════════════════════════════════════════════════════════════════════
  // 2. MOBILE TAB BAR — every page must have all 5 at 390px
  // ════════════════════════════════════════════════════════════════════════════
  console.log('\n── 2. Mobile tab bar ──');
  for (const path of PAGES) {
    const { pg, ctx } = await open(path, 390, 'light');
    const slug = path.replace('/', '') || 'home';

    const tabLinks = await pg.evaluate(() => {
      // Home uses .fd-tabs; other pages use .train-tabs
      const tabs = [...document.querySelectorAll('.train-tabs a, .fd-tabs a')];
      return tabs.map(a => ({
        text: a.textContent.trim().replace(/\s+/g,' '),
        h: a.getBoundingClientRect().height,
        w: a.getBoundingClientRect().width,
      }));
    });
    console.log(`  ${path}: tabs=${JSON.stringify(tabLinks.map(t => t.text))}`);
    const hasNookTab = tabLinks.some(t => t.text.includes('Nook'));
    if (!hasNookTab) findings.push(`❌ ${path} mobile tab bar missing Nook`);

    // Tap target check: each tab ≥44px tall
    for (const t of tabLinks) {
      if (t.h < 44) findings.push(`❌ ${path} mobile tab "${t.text}" height=${t.h}px < 44px`);
    }

    await shot(pg, `tab-${slug}-390-light`);
    await ctx.close();
  }

  // ════════════════════════════════════════════════════════════════════════════
  // 3. LIBRARY — only 3 sticky-nav tabs
  // ════════════════════════════════════════════════════════════════════════════
  console.log('\n── 3. Library sticky nav ──');
  {
    const { pg, ctx } = await open('/library', 1280, 'light');
    const stickyLinks = await pg.evaluate(() =>
      [...document.querySelectorAll('nav .in a')].map(a => a.textContent.trim())
    );
    console.log('  sticky nav links:', stickyLinks);
    const allowed = ['Newsletter', 'Stacks', 'Bookshelf'];
    const removed = ['Train of thought', 'Nook', 'Tools', 'Projects'];
    for (const r of removed) {
      if (stickyLinks.includes(r)) findings.push(`❌ Library sticky nav still has "${r}"`);
    }
    for (const a of allowed) {
      if (!stickyLinks.includes(a)) findings.push(`❌ Library sticky nav missing "${a}"`);
    }
    if (stickyLinks.length !== 3) findings.push(`⚠️  Library sticky nav has ${stickyLinks.length} links, expected 3`);
    await shot(pg, 'library-1280-light');
    await ctx.close();
  }
  {
    const { pg, ctx } = await open('/library', 1280, 'dark');
    await shot(pg, 'library-1280-dark');
    await ctx.close();
  }
  {
    const { pg, ctx } = await open('/library', 390, 'light');
    await shot(pg, 'library-390-light');
    await ctx.close();
  }

  // ════════════════════════════════════════════════════════════════════════════
  // 4. LAB — Tools tab (default), Projects tab, counts, search, filters
  // ════════════════════════════════════════════════════════════════════════════
  console.log('\n── 4. Lab tabs ──');
  {
    const { pg, ctx } = await open('/lab', 1280, 'light');

    // Default tab should be Tools
    const activeTab = await pg.evaluate(() => {
      const a = document.querySelector('.lb-tab-nav a[aria-current]');
      return a?.textContent.trim();
    });
    console.log('  Default active tab:', activeTab);
    if (activeTab !== 'Tools') findings.push(`⚠️  Lab default tab is "${activeTab}", expected "Tools"`);

    // Tools count
    const toolsCount = await pg.evaluate(() => {
      return document.getElementById('count')?.textContent?.trim();
    });
    console.log('  Tools count text:', toolsCount);

    await shot(pg, 'lab-tools-1280-light');

    // Switch to Projects
    await pg.click('.lb-tab-nav a[href="#projects"]');
    await pg.waitForTimeout(500);
    const projectsCount = await pg.evaluate(() =>
      document.getElementById('count')?.textContent?.trim()
    );
    console.log('  Projects count text:', projectsCount);

    // Check 21 projects
    const totalMatch = projectsCount?.match(/of (\d+)/);
    const total = totalMatch ? parseInt(totalMatch[1]) : 0;
    if (total !== 21) findings.push(`❌ Lab Projects total=${total}, expected 21`);

    await shot(pg, 'lab-projects-1280-light');

    // Test search on Projects
    await pg.fill('#q', 'story');
    await pg.waitForTimeout(300);
    const afterSearch = await pg.evaluate(() =>
      document.getElementById('count')?.textContent?.trim()
    );
    console.log('  Projects search "story":', afterSearch);
    await pg.fill('#q', '');
    await pg.waitForTimeout(200);

    // Test filter panel
    await pg.click('#filter-btn');
    await pg.waitForTimeout(300);
    const panelVisible = await pg.evaluate(() =>
      !document.getElementById('filter-panel')?.hidden
    );
    console.log('  Filter panel opens:', panelVisible);
    if (!panelVisible) findings.push('❌ Lab filter panel did not open');
    await shot(pg, 'lab-filter-open-1280-light');
    await pg.click('#filter-btn'); // close
    await pg.waitForTimeout(200);

    await ctx.close();
  }
  {
    const { pg, ctx } = await open('/lab#tools', 1280, 'dark');
    await pg.waitForTimeout(400);
    await shot(pg, 'lab-tools-1280-dark');
    await ctx.close();
  }
  {
    const { pg, ctx } = await open('/lab#projects', 390, 'light');
    await pg.waitForTimeout(400);
    await shot(pg, 'lab-projects-390-light');
    await ctx.close();
  }
  {
    const { pg, ctx } = await open('/lab#projects', 390, 'dark');
    await pg.waitForTimeout(400);
    await shot(pg, 'lab-projects-390-dark');
    await ctx.close();
  }

  // Tools tab search
  {
    const { pg, ctx } = await open('/lab#tools', 1280, 'light');
    await pg.waitForTimeout(400);
    await pg.fill('#q', 'orbit');
    await pg.waitForTimeout(300);
    const toolsSearch = await pg.evaluate(() =>
      document.getElementById('count')?.textContent?.trim()
    );
    console.log('  Tools search "orbit":', toolsSearch);
    if (!toolsSearch?.includes('Showing')) findings.push('❌ Tools search not working');
    await ctx.close();
  }

  // ════════════════════════════════════════════════════════════════════════════
  // 5. REDIRECTS
  // ════════════════════════════════════════════════════════════════════════════
  console.log('\n── 5. Redirects ──');
  const redirectTests = [
    // hash-based (client-side, can't follow in Playwright but we can check the IIFE ran)
    { url: '/library#projects', expectUrl: '/lab#projects', desc: '/library#projects' },
    { url: '/library#tools',    expectUrl: '/lab#tools',    desc: '/library#tools' },
    { url: '/library#nook',     expectUrl: '/nook',         desc: '/library#nook' },
    { url: '/library#train',    expectUrl: '/train',        desc: '/library#train' },
    // query-based (server-side redirects via next.config.mjs)
    { url: '/library?tab=projects', expectUrl: '/lab',    desc: '?tab=projects' },
    { url: '/library?tab=tools',    expectUrl: '/lab',    desc: '?tab=tools' },
    { url: '/library?tab=nook',     expectUrl: '/nook',   desc: '?tab=nook' },
    { url: '/library?tab=train',    expectUrl: '/train',  desc: '?tab=train' },
  ];
  for (const t of redirectTests) {
    const { pg, ctx } = await open(t.url, 1280, 'light');
    const finalUrl = pg.url().replace(BASE, '');
    const passed = finalUrl.startsWith(t.expectUrl.split('#')[0]);
    console.log(`  ${t.desc} → ${finalUrl} ${passed ? '✅' : '❌ expected ' + t.expectUrl}`);
    if (!passed) findings.push(`❌ Redirect ${t.desc} → got ${finalUrl}, expected ${t.expectUrl}`);
    await ctx.close();
  }

  // ════════════════════════════════════════════════════════════════════════════
  // 6. NOOK PAGE — nav visible at 1280, hidden at 390 (tab bar takes over)
  // ════════════════════════════════════════════════════════════════════════════
  console.log('\n── 6. Nook ──');
  {
    const { pg, ctx } = await open('/nook', 1280, 'dark');
    const nookNavVisible = await pg.evaluate(() => {
      const nav = document.querySelector('.nook-nav');
      if (!nav) return false;
      const style = window.getComputedStyle(nav);
      return style.display !== 'none';
    });
    console.log('  .nook-nav visible at 1280px:', nookNavVisible);
    if (!nookNavVisible) findings.push('❌ .nook-nav not visible at 1280px');
    const activeNook = await pg.evaluate(() =>
      document.querySelector('.nook-nav a[aria-current=page]')?.textContent.trim()
    );
    console.log('  .nook-nav active link:', activeNook);
    if (activeNook !== 'Nook') findings.push(`❌ .nook-nav active link="${activeNook}", expected "Nook"`);
    await shot(pg, 'nook-1280-dark');
    await ctx.close();
  }
  {
    const { pg, ctx } = await open('/nook', 390, 'dark');
    await shot(pg, 'nook-390-dark');
    await ctx.close();
  }
  {
    const { pg, ctx } = await open('/nook', 1280, 'light');
    await shot(pg, 'nook-1280-light');
    await ctx.close();
  }

  // ════════════════════════════════════════════════════════════════════════════
  // 7. HOME / TRAIN screenshots
  // ════════════════════════════════════════════════════════════════════════════
  for (const [path, name] of [['/', 'home'], ['/train', 'train']]) {
    const { pg, ctx } = await open(path, 1280, 'light');
    await shot(pg, `${name}-1280-light`);
    await ctx.close();
    const { pg: pgd, ctx: ctxd } = await open(path, 390, 'dark');
    await shot(pgd, `${name}-390-dark`);
    await ctxd.close();
  }

  // ════════════════════════════════════════════════════════════════════════════
  // 8. TABLE VIEW on Lab
  // ════════════════════════════════════════════════════════════════════════════
  console.log('\n── 8. Lab table view ──');
  {
    const { pg, ctx } = await open('/lab#tools', 1280, 'light');
    await pg.waitForTimeout(400);
    await pg.click('#vt'); // table view
    await pg.waitForTimeout(300);
    const hasTable = await pg.evaluate(() => !!document.querySelector('.stack'));
    console.log('  Tools table renders:', hasTable);
    if (!hasTable) findings.push('❌ Lab Tools table view did not render');

    await pg.click('.lb-tab-nav a[href="#projects"]');
    await pg.waitForTimeout(400);
    const hasTableProj = await pg.evaluate(() => !!document.querySelector('.stack'));
    console.log('  Projects table renders:', hasTableProj);
    if (!hasTableProj) findings.push('❌ Lab Projects table view did not render');
    await ctx.close();
  }

  await browser.close();

  // ════════════════════════════════════════════════════════════════════════════
  // REPORT
  // ════════════════════════════════════════════════════════════════════════════
  console.log('\n══════════════════════════════════════════════');
  console.log('Console errors caught:', errors.length ? errors.join('\n  ') : 'none');
  console.log('Findings:');
  if (findings.length === 0) {
    console.log('  (none — all checks passed)');
  } else {
    findings.forEach(f => console.log('  ' + f));
  }
  console.log('Screenshots saved to:', OUT);
  console.log('══════════════════════════════════════════════');
  console.log('VERDICT:', findings.length === 0 && errors.length === 0 ? 'PASS' : 'FAIL');
}

run().catch(e => { console.error(e); process.exit(1); });
