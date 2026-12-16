/**
 * scripts/check-connections.mjs
 * Audit the Connections database and report fill counts for new metadata fields.
 *
 * Usage: node scripts/check-connections.mjs
 * Requires NOTION_TOKEN in env or .env.local
 */
import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');

if (!process.env.NOTION_TOKEN) {
  try {
    const env = readFileSync(join(root, '.env.local'), 'utf8');
    for (const line of env.split('\n')) {
      const m = line.match(/^NOTION_TOKEN\s*=\s*"?([^"]+)"?/);
      if (m) { process.env.NOTION_TOKEN = m[1].trim(); break; }
    }
  } catch (_) {}
}

const TOKEN = process.env.NOTION_TOKEN;
const VERSION = '2025-09-03';

const DS = {
  stories:     'a394e75e-4f31-4506-85f5-f865146fa054',
  posts:       'd738c733-9c76-40ae-bf02-ecb31d93229e',
  books:       '89470796-5927-8232-a7b2-0726fa082b62',
  siteContent: '43370796-5927-812d-bd31-000b281d4a2c',
  connections: '43770796-5927-8103-a51f-000bda303317',
};

if (!TOKEN) {
  console.error('NOTION_TOKEN not set — set it in .env.local or export it');
  process.exit(1);
}

async function queryAll(id, body = {}) {
  const out = [];
  let cursor;
  do {
    const res = await fetch(`https://api.notion.com/v1/data_sources/${id}/query`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${TOKEN}`,
        'Notion-Version': VERSION,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ ...body, page_size: 100, ...(cursor ? { start_cursor: cursor } : {}) }),
    });
    if (!res.ok) {
      console.error(`query ${id}: ${res.status} ${await res.text()}`);
      process.exit(1);
    }
    const data = await res.json();
    out.push(...data.results);
    cursor = data.has_more ? data.next_cursor : undefined;
  } while (cursor);
  return out;
}

const text  = p => (p?.title || p?.rich_text || []).map(t => t.plain_text).join('');
const sel   = p => p?.select?.name || '';
const bool  = p => p?.checkbox || false;
const slugify = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);

console.log('Fetching all databases…\n');

const [storyPages, postPages, bookPages, scPages, connPages] = await Promise.all([
  queryAll(DS.stories,     { sorts: [{ property: 'Date', direction: 'descending' }] }),
  queryAll(DS.posts,       { sorts: [{ property: 'Published', direction: 'descending' }] }),
  queryAll(DS.books),
  queryAll(DS.siteContent, { filter: { property: 'Show on site', checkbox: { equals: true } } }),
  queryAll(DS.connections, { filter: { property: 'Show on site', checkbox: { equals: true } } }),
]);

// Build site-NID sets for endpoint validation
const siteNids = new Set();
const nidToLabel = {};

for (const pg of storyPages) {
  if (sel(pg.properties.Format) === 'Anthology') continue;
  const t = text(pg.properties.Name);
  const m = t.match(/^Week\s+[\d-]+\s*:\s*(.*)$/);
  const title = (m ? m[1] : t).trim();
  if (title && text(pg.properties.Date || { date: null })) {
    siteNids.add(pg.id);
    nidToLabel[pg.id] = `story: "${title}"`;
  }
}
for (const pg of postPages) {
  const url = pg.properties['Article URL']?.url || '';
  const t   = text(pg.properties.Title);
  if (t && url) { siteNids.add(pg.id); nidToLabel[pg.id] = `post: "${t}"`; }
}
for (const pg of bookPages) {
  const t = text(pg.properties.Name) || text(pg.properties.Title);
  if (t) { siteNids.add(pg.id); nidToLabel[pg.id] = `book: "${t}"`; }
}
for (const pg of scPages) {
  const t = text(pg.properties.Name);
  if (t) { siteNids.add(pg.id); nidToLabel[pg.id] = `site: "${t}"`; }
}

// ── Connections audit ─────────────────────────────────────────────────────────

const shown   = [];
const invalid = [];

for (const pg of connPages) {
  const P    = pg.properties;
  const name = text(P.Name);
  const why  = text(P.Why);
  const kind = sel(P.Kind);

  const ends = [
    ...(P.Story?.relation              || []).map(r => ({ type: 'story', nid: r.id })),
    ...(P.Post?.relation               || []).map(r => ({ type: 'post',  nid: r.id })),
    ...(P.Book?.relation               || []).map(r => ({ type: 'book',  nid: r.id })),
    ...(P['Project or tool']?.relation || []).map(r => ({ type: 'site',  nid: r.id })),
  ];

  const reasons = [];
  if (ends.length !== 2) reasons.push(`endpoint count = ${ends.length} (need 2)`);
  if (!why.trim())       reasons.push('empty Why');

  const notOnSite = ends.filter(e => !siteNids.has(e.nid));
  if (notOnSite.length) reasons.push(`endpoint(s) not on site: ${notOnSite.map(e => e.nid).join(', ')}`);

  if (reasons.length) {
    invalid.push({ name, reasons });
  } else {
    shown.push({
      name,
      kind,
      why: why.trim(),
      ends: ends.map(e => nidToLabel[e.nid] || `${e.type}:${e.nid}`),
    });
  }
}

// ── Fill counts for new metadata fields ───────────────────────────────────────

function fillCounts(pages, fields, labelFn) {
  const counts = Object.fromEntries(fields.map(f => [f, 0]));
  for (const pg of pages) {
    for (const f of fields) {
      if (text(pg.properties[f]).trim()) counts[f]++;
    }
  }
  return counts;
}

const storiesActive = storyPages.filter(pg => sel(pg.properties.Format) !== 'Anthology' && text(pg.properties.Name));
const postsActive   = postPages.filter(pg => pg.properties['Article URL']?.url);

const storyCounts = fillCounts(storiesActive, ['Question', 'Discovery', 'Next question'], pg => text(pg.properties.Name));
const postCounts  = fillCounts(postsActive,  ['Question', 'Discovery', 'Next question'], pg => text(pg.properties.Title));
const bookCounts  = fillCounts(bookPages,    ['Next question'],                           pg => text(pg.properties.Name) || text(pg.properties.Title));
const scCounts    = fillCounts(scPages,      ['Question', 'Discovery', 'Next question'], pg => text(pg.properties.Name));

// ── Report ────────────────────────────────────────────────────────────────────

console.log('═══════════════════════════════════════════════');
console.log(' CONNECTIONS CHECK');
console.log('═══════════════════════════════════════════════\n');

console.log(`✓ SHOWN (${shown.length})`);
for (const r of shown) {
  console.log(`  "${r.name}"  [${r.kind}]`);
  console.log(`    ${r.ends[0]}`);
  console.log(`    ${r.ends[1]}`);
  console.log(`    Why: ${r.why.slice(0, 80)}${r.why.length > 80 ? '…' : ''}`);
}

if (invalid.length) {
  console.log(`\n✗ INVALID / SKIPPED (${invalid.length})`);
  for (const r of invalid) {
    console.log(`  "${r.name}"`);
    for (const reason of r.reasons) console.log(`    — ${reason}`);
  }
} else {
  console.log('\n✓ No invalid rows.');
}

console.log('\n── METADATA FILL COUNTS ─────────────────────────');
console.log(`Stories (${storiesActive.length} active):`);
for (const [f, n] of Object.entries(storyCounts)) console.log(`  ${f}: ${n}/${storiesActive.length}`);

console.log(`\nPosts (${postsActive.length} active):`);
for (const [f, n] of Object.entries(postCounts)) console.log(`  ${f}: ${n}/${postsActive.length}`);

console.log(`\nBooks (${bookPages.length}):`);
for (const [f, n] of Object.entries(bookCounts)) console.log(`  ${f}: ${n}/${bookPages.length}`);

console.log(`\nSite Content (${scPages.length} shown on site):`);
for (const [f, n] of Object.entries(scCounts)) console.log(`  ${f}: ${n}/${scPages.length}`);
