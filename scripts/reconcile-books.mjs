#!/usr/bin/env node
/**
 * scripts/reconcile-books.mjs
 * Compare books.json (211 static entries) against Notion DS.books (216 rows).
 *
 * Reports:
 *   - Books in Notion but not books.json
 *   - Books in books.json but not Notion
 *   - Word-count coverage (% of Notion rows that have wc or pages > 0)
 *
 * Usage:
 *   node scripts/reconcile-books.mjs
 *   Requires NOTION_TOKEN env var.
 */

import { readFileSync, writeFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');

const DS_BOOKS = '89470796-5927-8232-a7b2-0726fa082b62';
const VERSION  = '2025-09-03';

const TOKEN = process.env.NOTION_TOKEN;
if (!TOKEN) { console.error('NOTION_TOKEN is not set.'); process.exit(1); }

async function notionPost(path, body) {
  const res = await fetch('https://api.notion.com/v1/' + path, {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + TOKEN,
      'Notion-Version': VERSION,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Notion ${path}: ${res.status} ${await res.text()}`);
  return res.json();
}

async function queryAll(id) {
  const out = [];
  let cursor;
  do {
    const r = await notionPost(`data_sources/${id}/query`, { page_size: 100, start_cursor: cursor });
    out.push(...r.results);
    cursor = r.has_more ? r.next_cursor : undefined;
  } while (cursor);
  return out;
}

const norm = s => (s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const text = p => (p?.title || p?.rich_text || []).map(t => t.plain_text).join('');
const num  = p => p?.number ?? 0;

console.log('Fetching Notion books…');
const pages = await queryAll(DS_BOOKS);
const notionBooks = pages.map(pg => {
  const P = pg.properties;
  return {
    title:  text(P.Name) || text(P.Title),
    author: text(P.Author),
    wc:     num(P['Word Count']),
    pages:  num(P.Pages),
    d:      pg.properties.Date?.date?.start || pg.properties['Last read']?.date?.start || '',
  };
}).filter(b => b.title);

const staticBooks = JSON.parse(readFileSync(join(ROOT, 'data', 'books.json'), 'utf8'));

console.log(`Notion: ${notionBooks.length} books  |  books.json: ${staticBooks.length} books\n`);

const notionSet  = new Map(notionBooks.map(b  => [norm(b.title), b]));
const staticSet  = new Map(staticBooks.map(b  => [norm(b.title), b]));

const onlyInNotion  = notionBooks.filter(b => !staticSet.has(norm(b.title)));
const onlyInStatic  = staticBooks.filter(b => !notionSet.has(norm(b.title)));

const wcCoverage = notionBooks.filter(b => b.wc > 0 || b.pages > 0).length;

const lines = [
  `# Books Reconcile Report`,
  `Generated: ${new Date().toISOString()}`,
  ``,
  `## Counts`,
  `- Notion: **${notionBooks.length}** books`,
  `- books.json: **${staticBooks.length}** books`,
  `- Diff: **${notionBooks.length - staticBooks.length}** (Notion has more)`,
  ``,
  `## In Notion but not books.json (${onlyInNotion.length})`,
  ``,
  ...onlyInNotion.map(b => `- ${b.title}${b.author ? ` — ${b.author}` : ''}`),
  ``,
  `## In books.json but not Notion (${onlyInStatic.length})`,
  ``,
  ...onlyInStatic.map(b => `- ${b.title}${b.authors ? ` — ${b.authors}` : ''}`),
  ``,
  `## Word-count / page coverage`,
  `${wcCoverage} of ${notionBooks.length} Notion books have wc or pages set (${Math.round(wcCoverage / notionBooks.length * 100)}%)`,
  ``,
];

const reportPath = join(ROOT, 'books-reconcile.md');
writeFileSync(reportPath, lines.join('\n'), 'utf8');
console.log(lines.join('\n'));
console.log(`Report written to ${reportPath}`);
