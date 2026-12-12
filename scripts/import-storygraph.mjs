#!/usr/bin/env node
/**
 * scripts/import-storygraph.mjs
 * Import a StoryGraph CSV export into Notion DS.books.
 *
 * StoryGraph CSV columns (typical):
 *   Title, Authors, ISBN/UID, My Rating, Date Added, Date Read,
 *   Read Status, Number of Pages, Format, Tags, Genres
 *
 * Usage:
 *   node scripts/import-storygraph.mjs <storygraph.csv>
 *   node scripts/import-storygraph.mjs <storygraph.csv> --dry-run
 *   node scripts/import-storygraph.mjs <storygraph.csv> --test
 *
 * Flags:
 *   --dry-run  Show what would be created; don't write to Notion.
 *   --test     Create exactly one new row in Notion, then exit.
 *
 * Requires NOTION_TOKEN env var.
 */

import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');

const DS_BOOKS = '89470796-5927-8232-a7b2-0726fa082b62';
const VERSION  = '2025-09-03';

const TOKEN   = process.env.NOTION_TOKEN;
const csvPath = process.argv.find(a => !a.startsWith('-') && a.endsWith('.csv'));
const DRY_RUN = process.argv.includes('--dry-run');
const TEST    = process.argv.includes('--test');

if (!TOKEN)  { console.error('NOTION_TOKEN is not set.'); process.exit(1); }
if (!csvPath) { console.error('Usage: node scripts/import-storygraph.mjs <file.csv> [--dry-run|--test]'); process.exit(1); }

// ── Minimal CSV parser (handles quoted fields) ────────────────────────────────
function parseCSV(text) {
  const rows = [];
  let i = 0;
  while (i < text.length) {
    const row = [];
    while (i < text.length) {
      if (text[i] === '"') {
        // Quoted field
        i++;
        let val = '';
        while (i < text.length) {
          if (text[i] === '"' && text[i + 1] === '"') { val += '"'; i += 2; }
          else if (text[i] === '"') { i++; break; }
          else { val += text[i++]; }
        }
        row.push(val);
        if (text[i] === ',') i++;
        else break;
      } else {
        let val = '';
        while (i < text.length && text[i] !== ',' && text[i] !== '\r' && text[i] !== '\n') {
          val += text[i++];
        }
        row.push(val.trim());
        if (text[i] === ',') i++;
        else break;
      }
    }
    while (text[i] === '\r' || text[i] === '\n') i++;
    if (row.length > 1 || row[0]) rows.push(row);
  }
  return rows;
}

// ── Notion helpers ────────────────────────────────────────────────────────────
async function notionReq(method, path, body) {
  const res = await fetch('https://api.notion.com/v1/' + path, {
    method,
    headers: {
      Authorization: 'Bearer ' + TOKEN,
      'Notion-Version': VERSION,
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`Notion ${method} ${path}: ${res.status} ${txt}`);
  }
  return res.json();
}

async function queryAll(id) {
  const out = [];
  let cursor;
  do {
    const r = await notionReq('POST', `data_sources/${id}/query`, { page_size: 100, start_cursor: cursor });
    out.push(...r.results);
    cursor = r.has_more ? r.next_cursor : undefined;
  } while (cursor);
  return out;
}

async function createBook(book) {
  const props = {
    Name: { title: [{ text: { content: book.title } }] },
  };
  if (book.author)   props.Author   = { rich_text: [{ text: { content: book.author } }] };
  if (book.rating)   props.Rating   = { number: book.rating };
  if (book.dateRead) props['Last read'] = { date: { start: book.dateRead } };
  if (book.pages)    props.Pages    = { number: book.pages };

  return notionReq('POST', 'pages', {
    parent: { database_id: DS_BOOKS },
    properties: props,
  });
}

// ── Parse CSV ─────────────────────────────────────────────────────────────────
const csv = readFileSync(csvPath, 'utf8');
const rows = parseCSV(csv);
if (!rows.length) { console.error('Empty CSV.'); process.exit(1); }

const header = rows[0].map(h => h.trim().toLowerCase());
const col = name => header.findIndex(h => h.includes(name));

const iTitle   = col('title');
const iAuthors = col('author');
const iRating  = col('rating');
const iDateR   = col('date read');
const iPages   = col('pages');
const iStatus  = col('read status');

if (iTitle < 0) { console.error('CSV must have a Title column.'); process.exit(1); }

const norm = s => (s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

const csvBooks = rows.slice(1).map(r => ({
  title:    r[iTitle]   || '',
  author:   iAuthors >= 0 ? (r[iAuthors] || '') : '',
  rating:   iRating  >= 0 ? parseFloat(r[iRating])  || 0 : 0,
  dateRead: iDateR   >= 0 ? (r[iDateR]   || '').slice(0, 10).replace(/\//g, '-') : '',
  pages:    iPages   >= 0 ? parseInt(r[iPages], 10)  || 0 : 0,
  status:   iStatus  >= 0 ? (r[iStatus]  || '') : 'read',
})).filter(b => b.title && (b.status === 'read' || b.status === '' || iStatus < 0));

console.log(`CSV: ${csvBooks.length} read books found.`);

// ── Fetch existing Notion books ───────────────────────────────────────────────
const textProp = p => (p?.title || p?.rich_text || []).map(t => t.plain_text).join('');
console.log('Fetching existing Notion books…');
const existing = await queryAll(DS_BOOKS);
const notionTitles = new Set(existing.map(pg => norm(textProp(pg.properties.Name) || textProp(pg.properties.Title))));
console.log(`Notion: ${notionTitles.size} existing books.\n`);

const toCreate = csvBooks.filter(b => !notionTitles.has(norm(b.title)));
console.log(`${toCreate.length} book(s) in CSV not yet in Notion:\n`);
for (const b of toCreate) {
  console.log(`  + ${b.title}${b.author ? ` — ${b.author}` : ''}${b.dateRead ? ` (${b.dateRead})` : ''}`);
}

if (!toCreate.length) { console.log('\nNothing to import.'); process.exit(0); }
if (DRY_RUN) { console.log('\n--dry-run: no rows created.'); process.exit(0); }

const batch = TEST ? toCreate.slice(0, 1) : toCreate;
if (TEST) console.log('\n--test: creating 1 row only.');

let created = 0;
for (const book of batch) {
  try {
    const pg = await createBook(book);
    console.log(`  ✓ Created: ${book.title} → ${pg.id}`);
    created++;
  } catch (e) {
    console.error(`  ✗ Failed:  ${book.title} — ${e.message}`);
  }
}

console.log(`\n${created} of ${batch.length} row(s) created.`);
if (TEST && toCreate.length > 1) {
  console.log(`${toCreate.length - 1} more book(s) would be created without --test.`);
}
