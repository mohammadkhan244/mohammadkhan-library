#!/usr/bin/env node
/**
 * scripts/reconcile-books.mjs
 * Compare books.json against Notion DS.books.
 *
 * Matching strategy:
 *   1. Exact normalised-title match (strip non-alphanumerics, lowercase)
 *   2. Prefix match for titles ≥50 normalised chars — handles Notion's
 *      ~90-char title truncation (e.g. "Wired for Love…")
 *
 * Reports:
 *   (a) In Notion but not books.json
 *   (b) In books.json but not Notion
 *   (c) Duplicates within Notion / within books.json
 *   (d) Word-count / page coverage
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

const norm  = s => (s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const text  = p => (p?.title || p?.rich_text || []).map(t => t.plain_text).join('');
const num   = p => p?.number ?? 0;

// Returns true when two normalised titles should be considered the same book.
// Handles Notion's ~90-char hard truncation by comparing only the shared prefix
// when both sides are ≥50 normalised chars.
function titlesMatch(a, b) {
  const na = norm(a), nb = norm(b);
  if (na === nb) return true;
  if (na.length < 50 || nb.length < 50) return false;
  const minLen = Math.min(na.length, nb.length);
  return na.slice(0, minLen) === nb.slice(0, minLen);
}

// Collect duplicate entries within one list (same normalised title appears >1×).
function findDuplicates(books, titleFn) {
  const seen = {};
  const dups = {};
  for (const b of books) {
    const key = norm(titleFn(b)).slice(0, 80);
    if (!key) continue;
    (seen[key] = seen[key] || []).push(b);
  }
  for (const [key, group] of Object.entries(seen)) {
    if (group.length > 1) dups[key] = group;
  }
  return dups;
}

// ── Fetch ─────────────────────────────────────────────────────────────────────
console.log('Fetching Notion books…');
const pages = await queryAll(DS_BOOKS);
const notionBooks = pages.map(pg => {
  const P = pg.properties;
  return {
    title:  text(P.Name) || text(P.Title),
    author: text(P.Author),
    wc:     num(P['Word Count']),
    pages:  num(P.Pages),
  };
}).filter(b => b.title);

const staticBooks = JSON.parse(readFileSync(join(ROOT, 'data', 'books.json'), 'utf8'));

console.log(`Notion: ${notionBooks.length}  |  books.json: ${staticBooks.length}\n`);

// ── Match ─────────────────────────────────────────────────────────────────────
// For each Notion book, find its best match in books.json (or null).
const matched = new Set();   // indices into staticBooks that have a Notion match
const onlyInNotion  = [];
const probableMatch = [];    // matched via prefix — flag for review

for (const nb of notionBooks) {
  let found = false;
  for (let i = 0; i < staticBooks.length; i++) {
    if (matched.has(i)) continue;
    const sb = staticBooks[i];
    const na = norm(nb.title), ns = norm(sb.title);
    if (na === ns) {
      matched.add(i); found = true; break;
    }
  }
  if (!found) {
    // Try prefix / truncation match
    for (let i = 0; i < staticBooks.length; i++) {
      if (matched.has(i)) continue;
      if (titlesMatch(nb.title, staticBooks[i].title)) {
        matched.add(i); found = true;
        probableMatch.push({ notion: nb.title, static: staticBooks[i].title });
        break;
      }
    }
  }
  if (!found) onlyInNotion.push(nb);
}

const onlyInStatic = staticBooks.filter((_, i) => !matched.has(i));

// ── Duplicates ────────────────────────────────────────────────────────────────
const notionDups  = findDuplicates(notionBooks,  b => b.title);
const staticDups  = findDuplicates(staticBooks,  b => b.title);

// ── Coverage ──────────────────────────────────────────────────────────────────
const wcCoverage = notionBooks.filter(b => b.wc > 0 || b.pages > 0).length;

// ── Report ────────────────────────────────────────────────────────────────────
const lines = [
  `# Books Reconcile Report`,
  `Generated: ${new Date().toISOString()}`,
  ``,
  `## Counts`,
  `- Notion: **${notionBooks.length}** books`,
  `- books.json: **${staticBooks.length}** books`,
  `- Net diff: **${notionBooks.length - staticBooks.length}** (Notion has more)`,
  `- Matched (exact + prefix): **${notionBooks.length - onlyInNotion.length}** pairs`,
  ``,
  `## (a) In Notion but not books.json (${onlyInNotion.length})`,
  ``,
  ...onlyInNotion.map(b => `- ${b.title}${b.author ? ` — ${b.author}` : ''}`),
  ``,
  `## (b) In books.json but not Notion (${onlyInStatic.length})`,
  ``,
  ...onlyInStatic.map(b => `- ${b.title}${b.authors ? ` — ${b.authors}` : ''}`),
  ``,
  `## (c) Duplicates`,
  ``,
  `### In Notion (${Object.keys(notionDups).length} duplicate title(s))`,
  ``,
  ...Object.values(notionDups).flatMap(group =>
    [`**${group[0].title}** (${group.length}×)`, ...group.map(b => `  - "${b.title}" — ${b.author || '—'}`), ``]
  ),
  `### In books.json (${Object.keys(staticDups).length} duplicate title(s))`,
  ``,
  ...Object.values(staticDups).flatMap(group =>
    [`**${group[0].title}** (${group.length}×)`, ...group.map(b => `  - "${b.title}" — ${b.authors || '—'}`), ``]
  ),
  `## Prefix matches (review for accuracy) (${probableMatch.length})`,
  ``,
  ...probableMatch.map(m => `- Notion: "${m.notion}"\n  books.json: "${m.static}"`),
  ``,
  `## Word-count / page coverage`,
  `${wcCoverage} of ${notionBooks.length} Notion books have wc or pages > 0 (${Math.round(wcCoverage / notionBooks.length * 100)}%)`,
  ``,
];

const reportPath = join(ROOT, 'books-reconcile.md');
writeFileSync(reportPath, lines.join('\n'), 'utf8');
console.log(lines.join('\n'));
console.log(`Report written to ${reportPath}`);
