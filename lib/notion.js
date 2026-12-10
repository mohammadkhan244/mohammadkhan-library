import snapshot from './snapshot.json';
import projects from './projects.json';
import { unstable_cache } from 'next/cache';
import hiSnapshot from './howithink-snapshot.json';

// ── Allowlisted Notion data sources ───────────────────────────────────────────
// The site may read ONLY these five databases. Do not add others here.
const DS = {
  stories:   'a394e75e-4f31-4506-85f5-f865146fa054', // Story Database
  posts:     'd738c733-9c76-40ae-bf02-ecb31d93229e', // Newsletter
  tools:     'baeb195e-4e81-404b-95a2-183e57d977e8', // My Products
  books:     '89470796-5927-8232-a7b2-0726fa082b62', // Books I've Read
  howIThink: '42570796-5927-819c-9c41-000bb60a021c', // How I Think · Homepage Examples
};
const VERSION = '2025-09-03';

export async function notion(path, body) {
  const res = await fetch('https://api.notion.com/v1/' + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      Authorization: 'Bearer ' + process.env.NOTION_TOKEN,
      'Notion-Version': VERSION,
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
    next: { revalidate: 3600 },
  });
  if (!res.ok) throw new Error(`Notion ${path}: ${res.status} ${await res.text()}`);
  return res.json();
}

async function queryAll(id, body = {}) {
  const out = [];
  let cursor;
  do {
    const r = await notion(`data_sources/${id}/query`, { ...body, page_size: 100, start_cursor: cursor });
    out.push(...r.results);
    cursor = r.has_more ? r.next_cursor : undefined;
  } while (cursor);
  return out;
}

const text = p => (p?.title || p?.rich_text || []).map(t => t.plain_text).join('');
const sel = p => p?.select?.name || p?.status?.name || '';
const multi = p => (p?.multi_select || []).map(o => o.name);
const date = p => p?.date?.start?.slice(0, 10) || '';
const num = p => p?.number ?? 0;
const bool = p => p?.checkbox || false;
const coverUrl = pg => pg.cover?.external?.url || '';

async function getStories() {
  const pages = await queryAll(DS.stories, { sorts: [{ property: 'Date', direction: 'descending' }] });
  return pages
    .map(pg => {
      const P = pg.properties;
      const name = text(P.Name);
      const m = name.match(/^Week\s+([\d-]+)\s*:\s*(.*)$/);
      const result = sel(P.Result);
      return {
        w: m ? m[1] : '',
        t: (m ? m[2] : name).trim(),
        d: date(P.Date) || pg.created_time.slice(0, 10),
        f: sel(P.Format),
        g: multi(P.Genre),
        subjects: multi(P.Subjects),
        thread: multi(P.Thread),
        why: text(P['Why it fits']),
        fav: !!P['Personal Favorite']?.checkbox,
        aw: result && result !== 'Did not advance' ? `${result} · ${text(P.Contest)}` : '',
        nid: pg.id,
        url: pg.public_url || pg.url,
        img: coverUrl(pg) || `/img/${pg.id.replace(/-/g, '')}`,
        wc: num(P['Word Count']),
        wksc: num(P['Weeks Covered']),
        comp: bool(P['Competition Entry']),
        result: sel(P.Result),
      };
    })
    .filter(s => s.t && s.d && s.f !== 'Anthology');
}

async function getPosts() {
  const pages = await queryAll(DS.posts, { sorts: [{ property: 'Published', direction: 'descending' }] });
  return pages
    .map(pg => {
      const P = pg.properties;
      const url = P['Article URL']?.url || '';
      return {
        nid: pg.id,
        d: date(P.Published),
        t: text(P.Title),
        url,
        img: url ? `/og?u=${encodeURIComponent(url)}` : '',
        thread:   multi(P.Thread),
        subjects: multi(P.Subjects),
        why:      text(P['Why it fits']),
      };
    })
    .filter(p => p.t && p.d && p.url);
}

const toolSlug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const TOOL_IMAGES = {
  'the-reasoning-machine': '/tools/reasoning-machine.svg',
  'orbit': '/tools/orbit.png',
  'write-your-future-early-warning-system': '/tools/write-your-future.svg',
  'making-sense-of-the-future-season-1': '/tools/making-sense-s1.png',
  'making-sense-of-the-future-season-2': '/tools/making-sense-s2.png',
  'five-stories-strong-season-1': '/tools/five-stories-s1.png',
  'fictioneering-strategy-deck': '/tools/fictioneering-deck.png',
  'imagining-life-with-ai-pilot-webinar': '/tools/imagining-life-with-ai.png',
  'imagining-life-with-ai-pilot-webinar-run-of-show': '/tools/imagining-life-with-ai-luma.jpg',
  'keep-your-2027-goal-or-drop-it-decide-in-one-hour-jan-9': '/tools/test-your-2027-goal.jpg',
};

async function getTools() {
  const pages = await queryAll(DS.tools);
  return pages
    .map(pg => {
      const P = pg.properties;
      const name = text(P.Name);
      return {
        t: name,
        ty: sel(P['Product Type']),
        st: sel(P.Stage),
        one: text(P['One-liner']),
        d: pg.created_time.slice(0, 10),
        url: pg.public_url || '',
        img: TOOL_IMAGES[toolSlug(name)] || '',
      };
    })
    .filter(t => t.t && ['Launched', 'In Development'].includes(t.st) && t.ty !== 'Conference Proposal')
    .sort((a, b) => (a.st === b.st ? a.t.localeCompare(b.t) : a.st === 'Launched' ? -1 : 1));
}

// ── Notion books (Title, Author, Subjects — for homepage connections only) ────
// data/books.json is still the source of truth for the full Bookshelf.

async function _fetchNotionBooks() {
  const pages = await queryAll(DS.books);
  return pages
    .map(pg => {
      const P = pg.properties;
      return {
        t:        text(P.Name) || text(P.Title),
        author:   text(P.Author),
        subjects: multi(P.Subjects),
        thread:   multi(P.Thread),
        why:      text(P['Why it fits']),
        d:        date(P['Last read']),
        url:      pg.public_url || '',
      };
    })
    .filter(b => b.t);
}

export const getNotionBooks = unstable_cache(
  async () => {
    if (!process.env.NOTION_TOKEN) return [];
    try { return await _fetchNotionBooks(); } catch (e) { console.error(e); return []; }
  },
  ['notion-books'],
  { revalidate: 3600 },
);

// ── Nook excerpt (first ~150 words from a story's Notion page blocks) ─────────

function _richText(block) {
  return (block[block.type]?.rich_text || []).map(t => t.plain_text).join('');
}

const TEXT_TYPES = new Set([
  'paragraph', 'heading_1', 'heading_2', 'heading_3',
  'quote', 'callout', 'bulleted_list_item', 'numbered_list_item',
]);

async function _fetchExcerpt(pageId) {
  if (!process.env.NOTION_TOKEN) return '';
  try {
    const data = await notion(`blocks/${pageId}/children?page_size=50`);
    const chunks = [];
    for (const b of (data.results || [])) {
      if (!TEXT_TYPES.has(b.type)) continue;
      const t = _richText(b).trim();
      if (t) chunks.push(t);
    }
    const full = chunks.join(' ');
    const words = full.split(/\s+/);
    if (words.length <= 150) return full;
    // take up to 170 words, cut at last sentence boundary
    const candidate = words.slice(0, 170).join(' ');
    const m = candidate.match(/^(.*[.!?])\s+\S/s);
    return m ? m[1].trim() : words.slice(0, 150).join(' ');
  } catch {
    return '';
  }
}

export const getStoryExcerpt = unstable_cache(
  _fetchExcerpt,
  ['nook-excerpt'],
  { revalidate: 3600 },
);

// ── How I Think journeys ──────────────────────────────────────────────────────

async function _getHowIThink() {
  const pages = await queryAll(DS.howIThink, {
    filter: { and: [
      { property: 'Show on site', checkbox: { equals: true } },
      { property: 'Status', select: { equals: 'Ready' } },
    ]},
    sorts: [{ property: 'Order', direction: 'ascending' }],
  });
  return pages.map(pg => {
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
  }).filter(j => j.name && j.question);
}

export const getJourneys = unstable_cache(
  async () => {
    if (!process.env.NOTION_TOKEN) return hiSnapshot;
    try {
      const r = await _getHowIThink();
      if (r.length) return r;
      console.warn('howithink: empty result, using snapshot');
      return hiSnapshot;
    } catch (e) {
      console.error('howithink:', e.message);
      return hiSnapshot;
    }
  },
  ['howithink'],
  { revalidate: 3600 },
);

// Each database falls back to the bundled snapshot on its own, so one failure never blanks the site.
// Wrapped in unstable_cache so the hourly revalidate is respected on Vercel (without this,
// next: {revalidate} on individual Notion fetches still caused DYNAMIC_SERVER_USAGE warnings).
async function _getLibrary() {
  if (!process.env.NOTION_TOKEN) return { ...snapshot, projects, live: false };
  const safe = async (fn, fb) => {
    try { const r = await fn(); return r.length ? r : fb; } catch (e) { console.error(e); return fb; }
  };
  const [stories, posts, tools] = await Promise.all([
    safe(getStories, snapshot.stories),
    safe(getPosts, snapshot.posts),
    safe(getTools, snapshot.tools),
  ]);
  return { stories, posts, tools, projects, live: true };
}

export const getLibrary = unstable_cache(
  _getLibrary,
  ['library'],
  { revalidate: 3600 },
);
