/**
 * Regenerates lib/howithink-snapshot.json from live Notion.
 * Run: node scripts/regen-howithink.mjs
 * Requires NOTION_TOKEN in env or .env.local
 */
import { readFileSync, writeFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');

// Load .env.local if NOTION_TOKEN not already set
if (!process.env.NOTION_TOKEN) {
  try {
    const env = readFileSync(join(root, '.env.local'), 'utf8');
    for (const line of env.split('\n')) {
      const m = line.match(/^NOTION_TOKEN\s*=\s*"?([^"]+)"?/);
      if (m) { process.env.NOTION_TOKEN = m[1].trim(); break; }
    }
  } catch (_) {}
}

const TOKEN   = process.env.NOTION_TOKEN;
const VERSION = '2025-09-03';
const DB_ID   = '42570796-5927-819c-9c41-000bb60a021c';

if (!TOKEN) {
  console.error('howithink: NOTION_TOKEN not set — set it in .env.local or export it');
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
      body: JSON.stringify({
        ...body,
        page_size: 100,
        ...(cursor ? { start_cursor: cursor } : {}),
      }),
    });
    if (!res.ok) {
      const txt = await res.text();
      console.error(`howithink: ${res.status} ${txt}`);
      process.exit(1);
    }
    const data = await res.json();
    out.push(...data.results);
    cursor = data.has_more ? data.next_cursor : undefined;
  } while (cursor);
  return out;
}

const text = p => (p?.title || p?.rich_text || []).map(t => t.plain_text).join('');
const num  = p => p?.number ?? 0;

console.log('howithink: fetching…');
const pages = await queryAll(DB_ID, {
  filter: { and: [
    { property: 'Show on site', checkbox: { equals: true } },
    { property: 'Status', select: { equals: 'Ready' } },
  ]},
  sorts: [{ property: 'Order', direction: 'ascending' }],
});

console.log(`howithink: HTTP 200, ${pages.length} raw rows`);

const rows = pages
  .map(pg => {
    const P = pg.properties;
    return {
      name:            text(P.Name),
      order:           num(P.Order),
      question:        text(P.Question),
      before:          text(P.Before),
      trapName:        text(P['Trap name']),
      trap:            text(P.Trap),
      keyName:         text(P['Key name']),
      key:             text(P.Key),
      after:           text(P.After),
      questionForYou:  text(P['Question for you']),
      problemText:     text(P['Problem in plain words']),
      problemQuestion: text(P['Problem question']),
      fixText:         text(P['Fix in plain words']),
      fixQuestion:     text(P['Fix question']),
      piecesIds:       (P.Pieces?.relation || []).map(r => r.id),
      newsletterIds:   (P['Newsletter articles']?.relation || []).map(r => r.id),
    };
  })
  .filter(j => j.name && j.question);

console.log(`howithink: ${rows.length} rows pass filter (name + question set)`);

if (rows.length === 0) {
  console.warn('howithink: 0 ready rows — snapshot unchanged to avoid blanking the site');
  process.exit(0);
}

writeFileSync(
  join(root, 'lib', 'howithink-snapshot.json'),
  JSON.stringify(rows, null, 2) + '\n',
);
console.log('howithink: wrote lib/howithink-snapshot.json');
