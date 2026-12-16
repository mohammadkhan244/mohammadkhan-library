/**
 * scripts/build-match-index.mjs
 * Builds public/match-index.json from snapshot stories/posts and optionally
 * Notion books (if NOTION_TOKEN is set). No LLM calls, no network at run-time.
 *
 * Usage:
 *   node scripts/build-match-index.mjs
 *   NOTION_TOKEN=... node scripts/build-match-index.mjs
 */
import { readFileSync, writeFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __dir = dirname(fileURLToPath(import.meta.url));
const root  = join(__dir, '..');

// ── load source data ─────────────────────────────────────────────────────────

const snapshot  = JSON.parse(readFileSync(join(root, 'lib/snapshot.json'), 'utf8'));
const lexicon   = JSON.parse(readFileSync(join(root, 'data/lexicon.json'),  'utf8'));
const synonyms  = JSON.parse(readFileSync(join(root, 'data/synonyms.json'), 'utf8'));
const townsMod  = await import('../lib/towns.js');
const classifyT = townsMod.classifyTowns;

// ── stopwords ────────────────────────────────────────────────────────────────

const STOP = new Set([
  'the','a','an','and','or','but','in','on','at','to','for','of','is','it','its',
  'be','was','are','were','been','have','has','had','do','does','did','will',
  'would','could','should','may','might','shall','can','need','i','you','he',
  'she','we','they','me','him','her','us','them','my','your','his','our','their',
  'this','that','these','those','what','which','who','when','where','why','how',
  'all','both','each','few','more','most','other','some','such','no','not','only',
  'same','so','than','too','very','just','about','above','after','before','by',
  'from','here','into','like','near','now','off','out','over','since','through',
  'under','until','up','with','without','there','then','than','its','also',
  'one','two','three','new','old','good','big','own','long','right','still',
]);

function tokenize(text) {
  if (!text) return [];
  return text.toLowerCase().split(/[^a-z]+/).filter(w => w.length >= 3 && !STOP.has(w));
}

// ── build token map with field weights ───────────────────────────────────────

function addTokens(text, weight, map) {
  for (const w of tokenize(text)) {
    map[w] = (map[w] || 0) + weight;
  }
}

function buildTokMap(fields) {
  // fields: [{text, weight}, ...]
  const map = {};
  for (const { text, weight } of fields) {
    if (text) addTokens(text, weight, map);
  }
  return map;
}

// ── Notion books fetch ────────────────────────────────────────────────────────

const BOOKS_DS = '89470796-5927-8232-a7b2-0726fa082b62';

async function fetchNotionBooks(token) {
  const books = [];
  let cursor = null;
  for (let page = 0; page < 10; page++) {
    const body = { pageSize: 100 };
    if (cursor) body.startCursor = cursor;
    const res = await fetch(`https://api.notion.com/v1/data_sources/${BOOKS_DS}/query`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        'Notion-Version': '2022-06-28',
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      console.warn(`[build-match-index] Notion API ${res.status} — skipping books`);
      return [];
    }
    const data = await res.json();
    for (const item of (data.results || [])) {
      const p = item.properties || {};
      const getText = key => {
        const prop = p[key];
        if (!prop) return '';
        if (prop.title) return prop.title.map(t => t.plain_text).join('');
        if (prop.rich_text) return prop.rich_text.map(t => t.plain_text).join('');
        if (prop.select) return prop.select.name || '';
        if (prop.multi_select) return prop.multi_select.map(x => x.name).join(' ');
        return '';
      };
      const thread   = p['Thread']?.multi_select?.map(x => x.name) || [];
      const subjects = p['Subjects']?.multi_select?.map(x => x.name) || [];
      const title    = getText('Title') || getText('Name');
      if (!title || (!thread.length && !subjects.length)) continue;
      books.push({
        type:      'book',
        t:         title,
        thread,
        subjects,
        why:       getText('Why it fits'),
        mainIdea:  getText('Main idea'),
        whyIRead:  getText('Why I read it'),
        nid:       item.id.replace(/-/g, ''),
        url:       item.url || '',
        readOnSite: false,
        hasTowns:  false,
      });
    }
    if (!data.has_more) break;
    cursor = data.next_cursor;
  }
  console.log(`[build-match-index] Fetched ${books.length} books from Notion`);
  return books;
}

// ── assemble document list ────────────────────────────────────────────────────

const rawDocs = [];

// Train stories (with towns)
for (const s of snapshot.stories) {
  if (!s.f || !s.d) continue;
  const towns = classifyT(s);
  if (!towns.length) continue;
  rawDocs.push({
    type:       'story',
    t:          s.t,
    thread:     s.thread   || [],
    subjects:   s.subjects || [],
    why:        s.why || '',
    nid:        s.nid,
    url:        s.url,
    readOnSite: s.readOnSite || false,
    hasTowns:   true,
    _id:        's-' + (s.w || s.t.slice(0, 20).replace(/[^a-z0-9]/gi, '-').toLowerCase()),
  });
}

// Posts
for (const p of snapshot.posts) {
  if (!p.thread?.length && !p.subjects?.length) continue;
  rawDocs.push({
    type:       'post',
    t:          p.t,
    thread:     p.thread   || [],
    subjects:   p.subjects || [],
    why:        p.why || '',
    nid:        p.nid || '',
    url:        p.url,
    readOnSite: p.readOnSite || false,
    hasTowns:   false,
    _id:        'p-' + (p.nid || '').slice(0, 16).replace(/-/g, '') || p.t.slice(0, 20).replace(/[^a-z0-9]/gi, '-').toLowerCase(),
  });
}

// Books from Notion (optional)
const token = process.env.NOTION_TOKEN;
if (token) {
  const books = await fetchNotionBooks(token);
  for (const b of books) {
    rawDocs.push({
      ...b,
      _id: 'b-' + b.nid.slice(0, 16),
    });
  }
} else {
  console.log('[build-match-index] No NOTION_TOKEN — skipping books (index will work without them)');
}

// ── build token maps ──────────────────────────────────────────────────────────

const docs = rawDocs.map(d => {
  const fields = [
    { text: d.t,                  weight: 3 },
    { text: d.why,                weight: 2 },
    { text: (d.mainIdea  || ''),  weight: 2 },
    { text: (d.whyIRead  || ''),  weight: 2 },
    { text: d.subjects.join(' '), weight: 2 },
    { text: d.thread.join(' '),   weight: 2 },
  ];
  const toks = buildTokMap(fields);
  const dl   = Object.values(toks).reduce((s, v) => s + v, 0);
  return {
    id:         d._id,
    type:       d.type,
    t:          d.t,
    thread:     d.thread,
    subjects:   d.subjects,
    url:        d.url,
    nid:        d.nid || '',
    readOnSite: d.readOnSite,
    hasTowns:   d.hasTowns,
    toks,
    dl,
  };
});

// ── compute IDF ───────────────────────────────────────────────────────────────

const N   = docs.length;
const df  = {};
for (const doc of docs) {
  const seen = new Set(Object.keys(doc.toks));
  for (const w of seen) df[w] = (df[w] || 0) + 1;
}
const idf = {};
for (const [w, freq] of Object.entries(df)) {
  idf[w] = Math.log((N - freq + 0.5) / (freq + 0.5) + 1);
}

const avgDl = docs.reduce((s, d) => s + d.dl, 0) / (docs.length || 1);

// ── clean lexicon (remove draft keys, pre-tokenize seeds) ─────────────────────

const cleanLexicon = {};
for (const [thread, seeds] of Object.entries(lexicon)) {
  if (thread.startsWith('_')) continue;
  cleanLexicon[thread] = seeds;
}

const cleanSynonyms = {};
for (const [k, v] of Object.entries(synonyms)) {
  if (k.startsWith('_')) continue;
  cleanSynonyms[k] = v;
}

// ── strip bulky toks fields from output (keep only idf-relevant terms) ────────
// Keep all toks — the index will be lazy-loaded so size is acceptable.
// Strip the internal _id already promoted to id.
const outputDocs = docs.map(({ toks, ...rest }) => ({ ...rest, toks }));

// ── write output ──────────────────────────────────────────────────────────────

const output = {
  docs:     outputDocs,
  idf,
  avgDl,
  lexicon:  cleanLexicon,
  synonyms: cleanSynonyms,
  threads:  Object.keys(cleanLexicon),
};

const outPath = join(root, 'public/match-index.json');
writeFileSync(outPath, JSON.stringify(output), 'utf8');

const sizeKb = (Buffer.byteLength(JSON.stringify(output)) / 1024).toFixed(1);
console.log(`[build-match-index] Done — ${outputDocs.length} docs, ${Object.keys(idf).length} terms, ${sizeKb} KB → public/match-index.json`);
