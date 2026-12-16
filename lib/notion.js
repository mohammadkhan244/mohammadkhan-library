import { unstable_cache } from 'next/cache';
import siteContentSnapshot from './snapshot.json';
import hiSnapshot from './howithink-snapshot.json';

// ── Allowlisted Notion data sources ───────────────────────────────────────────
// The site may read ONLY these data sources. Do not add others here.
// NEVER add My Products (baeb195e-4e81-404b-95a2-183e57d977e8) — use DS.siteContent instead.
const DS = {
  stories:     'a394e75e-4f31-4506-85f5-f865146fa054', // Story Database
  posts:       'd738c733-9c76-40ae-bf02-ecb31d93229e', // Newsletter
  books:       '89470796-5927-8232-a7b2-0726fa082b62', // Books I've Read
  howIThink:   '42570796-5927-819c-9c41-000bb60a021c', // How I Think · Homepage Examples
  siteContent: '43370796-5927-812d-bd31-000b281d4a2c', // Site Content (projects + tools)
  connections: '43770796-5927-8103-a51f-000bda303317', // Connections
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

const slugify = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);

// Image fallback for tools when Image path field is empty
const TOOL_IMAGES = {
  'the-reasoning-machine':                             '/tools/reasoning-machine.svg',
  'orbit':                                             '/tools/orbit.png',
  'write-your-future-early-warning-system':            '/tools/write-your-future.svg',
  'making-sense-of-the-future-season-1':               '/tools/making-sense-s1.png',
  'making-sense-of-the-future-season-2':               '/tools/making-sense-s2.png',
  'five-stories-strong-season-1':                      '/tools/five-stories-s1.png',
  'fictioneering-strategy-deck':                       '/tools/fictioneering-deck.png',
  'imagining-life-with-ai-pilot-webinar':              '/tools/imagining-life-with-ai.png',
  'imagining-life-with-ai-pilot-webinar-run-of-show':  '/tools/imagining-life-with-ai-luma.jpg',
  'keep-your-2027-goal-or-drop-it-decide-in-one-hour-jan-9': '/tools/test-your-2027-goal.jpg',
};

// ── Body block renderer ────────────────────────────────────────────────────────
// Returns an array of plain-text nodes. Never builds raw HTML strings.
// Allowed: paragraph, heading, bulleted/numbered list, quote. Links are preserved as hrefs.

const BODY_TYPES = new Set([
  'paragraph', 'heading_1', 'heading_2', 'heading_3',
  'bulleted_list_item', 'numbered_list_item', 'quote',
]);

function blockTypeKey(type) {
  if (type === 'heading_1')           return 'h1';
  if (type === 'heading_2')           return 'h2';
  if (type === 'heading_3')           return 'h3';
  if (type === 'bulleted_list_item')  return 'li';
  if (type === 'numbered_list_item')  return 'oli';
  if (type === 'quote')               return 'q';
  return 'p';
}

async function _fetchBody(pageId) {
  const data = await notion(`blocks/${pageId}/children?page_size=100`);
  const nodes = [];
  let skipped = 0;
  for (const b of (data.results || [])) {
    if (!BODY_TYPES.has(b.type)) { skipped++; continue; }
    const rt = (b[b.type]?.rich_text || []);
    const runs = rt
      .map(t => ({ text: t.plain_text, href: t.href || null }))
      .filter(r => r.text);
    if (!runs.length) continue;
    nodes.push({ t: blockTypeKey(b.type), runs });
  }
  if (skipped > 0) console.log(`body ${pageId}: skipped ${skipped} unsupported blocks`);
  return nodes;
}

// ── Site Content (projects + tools) ──────────────────────────────────────────

async function _getSiteContent() {
  const rows = await queryAll(DS.siteContent, {
    filter: { property: 'Show on site', checkbox: { equals: true } },
  });

  const items = await Promise.all(rows.map(async pg => {
    const P = pg.properties;
    const name = text(P.Name);
    const id = slugify(name);
    const imgPath = text(P['Image path']).trim();
    const img = imgPath || TOOL_IMAGES[id] || '';

    let body = [];
    try { body = await _fetchBody(pg.id); } catch (e) {
      console.error(`body fetch ${name}:`, e.message);
    }

    return {
      id,
      nid:        pg.id,
      t:          name,
      type:       sel(P.Type),
      cat:        sel(P.Category) || text(P.Category),
      d:          date(P.Start),
      end:        date(P.End),
      ongoing:    bool(P.Ongoing),
      one:        text(P['One-liner']),
      img,
      link1Label:   text(P['Link 1 label']),
      link1:        P['Link 1']?.url || '',
      link2Label:   text(P['Link 2 label']),
      link2:        P['Link 2']?.url || '',
      st:           sel(P.Stage),
      body,
      question:     text(P.Question)        || null,
      discovery:    text(P.Discovery)       || null,
      nextQuestion: text(P['Next question']) || null,
    };
  }));

  return items;
}

export const getSiteContent = unstable_cache(
  async () => {
    if (!process.env.NOTION_TOKEN) return siteContentSnapshot.siteContent || [];
    try {
      const r = await _getSiteContent();
      if (r.length) return r;
      console.warn('siteContent: empty result, using snapshot');
      return siteContentSnapshot.siteContent || [];
    } catch (e) {
      console.error('siteContent:', e.message);
      return siteContentSnapshot.siteContent || [];
    }
  },
  ['site-content'],
  { revalidate: 3600 },
);

// ── Stories ───────────────────────────────────────────────────────────────────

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
        thread:   multi(P.Thread),
        themes:   multi(P.Themes),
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
        readOnSite:   bool(P['Read on site']),
        pdfUrl:       P['PDF URL']?.url || '',
        question:     text(P.Question)        || null,
        discovery:    text(P.Discovery)       || null,
        nextQuestion: text(P['Next question']) || null,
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
        thread:    multi(P.Thread),
        subjects:  multi(P.Subjects),
        themes:    multi(P.Themes),
        mainIdea:     text(P['Main idea']),
        why:          text(P['Why it fits']),
        readOnSite:   bool(P['Read on site']),
        question:     text(P.Question)        || null,
        discovery:    text(P.Discovery)       || null,
        nextQuestion: text(P['Next question']) || null,
      };
    })
    .filter(p => p.t && p.d && p.url);
}

// ── Notion books ───────────────────────────────────────────────────────────────

async function _fetchNotionBooks() {
  const pages = await queryAll(DS.books);
  return pages
    .map(pg => {
      const P = pg.properties;
      return {
        nid:            pg.id,
        t:              text(P.Name) || text(P.Title),
        author:         text(P.Author),
        rating:         num(P.Rating),
        pages:          num(P.Pages),
        wc:             num(P['Word Count']),
        subjects:       multi(P.Subjects),
        thread:         multi(P.Thread),
        themes:         multi(P.Themes),
        mainIdea:       text(P['Main idea']),
        whyIReadIt:     text(P['Why I read it']),
        why:            text(P['Why it fits']),
        relatedBooks:   (P['Related books']?.relation   || []).map(r => r.id),
        relatedPosts:   (P['Related posts']?.relation   || []).map(r => r.id),
        relatedStories: (P['Related stories']?.relation || []).map(r => r.id),
        d:              date(P['Last read']),
        url:            pg.public_url || '',
        nextQuestion:   text(P['Next question']) || null,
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

// ── Nook excerpt ───────────────────────────────────────────────────────────────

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

// ── Connections ───────────────────────────────────────────────────────────────

async function _getConnections() {
  const pages = await queryAll(DS.connections, {
    filter: { property: 'Show on site', checkbox: { equals: true } },
  });

  const rows = [];
  for (const pg of pages) {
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

    if (ends.length !== 2) {
      console.log(`connections: skip "${name}" — ${ends.length} endpoint(s) (need exactly 2)`);
      continue;
    }
    if (!why.trim()) {
      console.log(`connections: skip "${name}" — empty Why`);
      continue;
    }

    // Parse name for direction hints (resolved browser-side for "Builds on" only)
    let fromHint = null, toHint = null;
    if (kind === 'Builds on') {
      const arrow = name.indexOf('→');
      if (arrow !== -1) {
        fromHint = name.slice(0, arrow).trim().slice(0, 20).toLowerCase();
        toHint   = name.slice(arrow + 1).trim().slice(0, 20).toLowerCase();
      }
    }

    rows.push({ id: pg.id, name, why: why.trim(), kind, ends, fromHint, toHint });
  }

  return rows;
}

export const getConnections = unstable_cache(
  async () => {
    if (!process.env.NOTION_TOKEN) return siteContentSnapshot.connections || [];
    try {
      return await _getConnections();
    } catch (e) {
      console.error('connections:', e.message);
      return siteContentSnapshot.connections || [];
    }
  },
  ['connections'],
  { revalidate: 3600 },
);

// ── Library (stories + posts + site content counts for metrics) ───────────────
// Each database falls back to the bundled snapshot on its own.
// Tools/projects are adapted to retain url and links fields that app.js expects.

function adaptForLibrary(siteContent) {
  const tools = siteContent
    .filter(x => x.type === 'Tool')
    .map(x => ({ ...x, url: x.link1 || '' }));
  const projects = siteContent
    .filter(x => x.type === 'Project')
    .map(x => ({
      ...x,
      links: [[x.link1Label, x.link1], [x.link2Label, x.link2]].filter(([l, u]) => l && u),
    }));
  return { tools, projects };
}

async function _getLibrary() {
  if (!process.env.NOTION_TOKEN) {
    const sc = siteContentSnapshot.siteContent || [];
    return {
      stories:     siteContentSnapshot.stories     || [],
      posts:       siteContentSnapshot.posts       || [],
      notionBooks: [],
      connections: siteContentSnapshot.connections || [],
      ...adaptForLibrary(sc),
      live: false,
    };
  }
  const safe = async (fn, fb) => {
    try { const r = await fn(); return r.length ? r : fb; } catch (e) { console.error(e); return fb; }
  };
  const sc = siteContentSnapshot.siteContent || [];
  const [stories, posts, siteContent, notionBooks, connections] = await Promise.all([
    safe(getStories,        siteContentSnapshot.stories     || []),
    safe(getPosts,          siteContentSnapshot.posts       || []),
    safe(_getSiteContent,   sc),
    safe(_fetchNotionBooks, []),
    safe(_getConnections,   siteContentSnapshot.connections || []),
  ]);
  return { stories, posts, notionBooks, connections, ...adaptForLibrary(siteContent), live: true };
}

export const getLibrary = unstable_cache(
  _getLibrary,
  ['library'],
  { revalidate: 3600 },
);
