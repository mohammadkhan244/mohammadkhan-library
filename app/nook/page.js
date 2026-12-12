import Script from 'next/script';
import { getLibrary, getStoryExcerpt } from '../../lib/notion';
import { classifyStory } from '../../lib/dewey';
import Radio from '../../components/Radio';
import ReaderPanel from '../../components/ReaderPanel';
import { copy } from '../../data/copy';

export const revalidate = 3600;

export const metadata = {
  title: 'The reading nook · Mohammad Khan',
  description: 'Rain, a lamp and something to read. Stay a while.',
  openGraph: {
    title: 'The reading nook · Mohammad Khan',
    description: 'Rain, a lamp and something to read. Stay a while.',
    images: [{ url: '/og/nook', width: 1200, height: 630 }],
  },
  twitter: { card: 'summary_large_image' },
};

const FICTION_FORMATS = new Set(['Short Story', 'Screenplay', 'Poem', 'Rap', 'StagePlay', 'Song', 'Anthology']);
const SKIP_INTRO = new Set(['Screenplay', 'StagePlay', 'Song', 'Rap', 'Poem']);

// Extract Notion page UUID from a Notion URL or /img/ path
function notionIdFromStory(s) {
  if (s.nid) return s.nid;
  const m = s.url?.match(/([0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12})(?:\?|$)/i);
  if (m) {
    const h = m[1].replace(/-/g, '');
    return `${h.slice(0,8)}-${h.slice(8,12)}-${h.slice(12,16)}-${h.slice(16,20)}-${h.slice(20)}`;
  }
  const im = s.img?.match(/\/img\/([0-9a-f]{32})/i);
  if (im) {
    const h = im[1];
    return `${h.slice(0,8)}-${h.slice(8,12)}-${h.slice(12,16)}-${h.slice(16,20)}-${h.slice(20)}`;
  }
  return null;
}

function spineColor(format) {
  switch (format) {
    case 'Short Story': return 'var(--spine-short-story)';
    case 'Screenplay':  return 'var(--spine-screenplay)';
    case 'Poem':        return 'var(--spine-poem)';
    case 'Rap':         return 'var(--spine-rap)';
    case 'Essay':
    case 'Memoir':      return 'var(--spine-essay)';
    default:            return 'var(--spine-post)';
  }
}

function spineTextColor(format) {
  if (format === 'Poem') return '#111314';
  return '#f5ecc2';
}

function callLabel(classified, story) {
  if (classified.room === 'fiction') return 'FIC';
  return classified.dewey || '808';
}

// Pick a story that changes each ISR cycle (seeded by day)
function pickFeatured(eligible) {
  if (!eligible.length) return null;
  const day = Math.floor(Date.now() / 86400000);
  return eligible[day % eligible.length];
}

function buildShelfRows(stories, rowCount = 4, perRow = 10) {
  const pool = stories.slice(0, rowCount * perRow);
  const rows = [];
  for (let r = 0; r < rowCount; r++) {
    rows.push(pool.slice(r * perRow, r * perRow + perRow));
  }
  return rows;
}

function spineHeight(title) {
  let h = 0;
  for (let i = 0; i < title.length; i++) h = (h * 31 + title.charCodeAt(i)) | 0;
  return 88 + (Math.abs(h) % 32);
}

// ── Deterministic shuffle (LCG) ──────────────────────────────────────────────
function seededShuffle(arr, seed) {
  const a = arr.slice();
  let s = (seed >>> 0) || 1;
  for (let i = a.length - 1; i > 0; i--) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const j = s % (i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ── Three intro card picks (deterministic by day) ───────────────────────────
function pickIntroCards(stories, posts, day) {
  const eligibleStories = stories
    .filter(s => !SKIP_INTRO.has(s.f) && s.t && (s.wc || 0) >= 300)
    .map(s => ({ ...s, _kind: 'story', _nid: notionIdFromStory(s) }));

  const eligiblePosts = posts
    .filter(p => p.t)
    .map(p => ({ ...p, _kind: 'post' }));

  const seed = ((day ^ 0x1e3f5a7c) >>> 0) || 1;
  const shuffStories = seededShuffle(eligibleStories, seed);
  const shuffPosts   = seededShuffle(eligiblePosts,   seed ^ 0xdeadbeef);

  const genreTag = item => {
    const s = item.subjects?.[0] || item.thread?.[0] || '';
    return s || (item._kind === 'story' ? (item.f || 'Fiction') : 'Ideas');
  };

  const toCard = item => {
    const mins = Math.max(1, Math.ceil((item.wc || 0) / 230));
    const genre = genreTag(item);
    const classified = item._kind === 'story' ? classifyStory(item) : null;
    const call = classified ? callLabel(classified, item) : 'NWL';
    return {
      id:          item._nid || item.nid || item.url,
      type:        item._kind === 'story' ? 'Story' : 'Newsletter',
      genre,
      mins,
      call,
      title:       item.t,
      url:         item.url,
      f:           item.f || (item._kind === 'post' ? 'Newsletter' : 'Story'),
      wc:          item.wc || 0,
      readOnSite:  item.readOnSite || false,
    };
  };

  const picks = [];
  const usedUrls = new Set();

  // Guarantee at least one story and one post when available
  if (shuffStories[0]) {
    picks.push(toCard(shuffStories[0]));
    usedUrls.add(shuffStories[0].url);
  }
  if (shuffPosts[0]) {
    picks.push(toCard(shuffPosts[0]));
    usedUrls.add(shuffPosts[0].url);
  }

  // Fill remaining slots from a shuffled pool, preferring genre diversity
  const usedGenres = new Set(picks.map(p => p.genre));
  const pool = seededShuffle(
    [...shuffStories.slice(1), ...shuffPosts.slice(1)],
    seed ^ 0xc0ffee
  );

  for (const item of pool) {
    if (picks.length >= 3) break;
    if (usedUrls.has(item.url)) continue;
    picks.push(toCard(item));
    usedUrls.add(item.url);
    usedGenres.add(picks[picks.length - 1].genre);
  }

  return picks.slice(0, 3);
}

export default async function NookPage() {
  const data = await getLibrary();

  const eligible = data.stories
    .filter(s => s.t && (FICTION_FORMATS.has(s.f) || s.f === 'Essay' || s.f === 'Memoir'))
    .map(s => ({ ...s, _nid: notionIdFromStory(s) }));

  const featured = pickFeatured(eligible);

  let excerpt = '';
  let classified = { room: 'fiction', shelf: 'Other', dewey: null };
  if (featured) {
    classified = classifyStory(featured);
    if (featured._nid) {
      excerpt = await getStoryExcerpt(featured._nid).catch(() => '');
    }
  }

  const shelfRows = buildShelfRows(data.stories);

  const clientEligible = eligible.map(s => ({
    id: s._nid || s.url, t: s.t, f: s.f, wc: s.wc || 0, url: s.url,
    readOnSite: s.readOnSite || false,
  }));
  const initBook = featured ? {
    id: featured._nid || featured.url,
    t: featured.t,
    f: featured.f,
    wc: featured.wc || 0,
    url: featured.url,
    excerpt,
    call: callLabel(classified, featured),
    readOnSite: featured.readOnSite || false,
  } : null;

  const day = Math.floor(Date.now() / 86400000);
  const introCards = pickIntroCards(data.stories, data.posts, day);

  const clientJson = JSON.stringify({ eligible: clientEligible, initBook, introCards })
    .replace(/</g, '\\u003c');

  const wc = featured?.wc ? featured.wc.toLocaleString() : '';
  const callBadge = featured ? callLabel(classified, featured) : '';

  const rainStreaks = Array.from({ length: 22 }, (_, i) => ({
    left: `${4 + i * 4.3}%`,
    height: `${32 + (i * 7) % 28}px`,
    delay: `${((i * 0.37) % 2).toFixed(2)}s`,
    speed: `${(0.8 + (i * 0.19) % 0.9).toFixed(2)}s`,
    color: i % 3 === 0 ? '#b5b1d8' : '#40456a',
    opacity: i % 3 === 0 ? 0.55 : 0.4,
  }));

  const nookCopy = copy.nook;

  return (
    <>
      {/* ── Intro overlay (nook-intro.js hides or animates this) ── */}
      <div id="nook-intro" className="nook-intro" role="dialog" aria-modal="true" aria-labelledby="ni-title">
        <div className="ni-box">
          <button type="button" className="ni-back-btn" id="ni-back">{nookCopy.backBtn}</button>

          {/* Small lamp icon — decorative */}
          <svg className="ni-lamp" width="18" height="26" viewBox="0 0 18 26" fill="none" aria-hidden="true">
            <path d="M3 11L1 3h16l-2 8H3z" fill="currentColor" opacity=".55"/>
            <circle cx="9" cy="3" r="2.5" fill="currentColor" opacity=".8"/>
            <rect x="8" y="11" width="2" height="9" rx="1" fill="currentColor" opacity=".45"/>
            <rect x="4" y="20" width="10" height="3" rx="1.5" fill="currentColor" opacity=".45"/>
          </svg>

          <p className="ni-eyebrow" id="ni-title">{nookCopy.eyebrow}</p>
          {nookCopy.lines.map((line, i) => (
            <p key={i} className="ni-line">{line}</p>
          ))}

          <p className="ni-pick-label">{nookCopy.pickLabel}</p>
          {/* Cards built by nook-intro.js (first may come from carriage sessionStorage) */}
          <div className="ni-cards" role="radiogroup" aria-label={nookCopy.pickLabel} id="ni-cards" />

          <button type="button" className="ni-enter-btn" id="ni-enter">{nookCopy.enterBtn}</button>
          <div className="ni-divider" aria-hidden="true">or</div>
          <button type="button" className="ni-rain-btn" id="ni-rain">{nookCopy.rainBtn}</button>
          <p className="ni-rain-note">{nookCopy.rainNote}</p>
        </div>
      </div>

      <div data-nook>
        {/* ── Chrome ── */}
        <header className="nook-chrome">
          <a className="nook-home" href="/">
            <span className="nook-home-name">Mohammad Khan</span>
          </a>
          <nav className="nook-nav" aria-label="Site">
            <a href="/">Home</a>
            <a href="/train">Train</a>
            <a href="/library">Library</a>
            <a href="/lab">Lab</a>
            <a href="/nook" aria-current="page">Nook</a>
          </nav>
          <span className="nook-timer-display" id="nook-timer-display" hidden />
          <div className="nook-chrome-right">
            <button type="button" className="nk-leave-btn" id="nook-leave">{nookCopy.leaveBtn}</button>
            <button id="nook-theme" className="nook-theme-btn" aria-label="Switch theme">
              <svg id="nk-sun" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>
              <svg id="nk-moon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>
            </button>
          </div>
        </header>

        {/* ── Scene ── */}
        <div className="nook-scene">

          {/* Left — arched window */}
          <aside className="nook-window-col" aria-hidden="true">
            <div className="nook-arch-frame">
              <div className="nook-window-glass" id="nook-rain">
                <div className="nook-moon" />
                <div className="nook-rain-layer">
                  {rainStreaks.map((s, i) => (
                    <span
                      key={i}
                      className="rs"
                      style={{
                        left: s.left,
                        height: s.height,
                        animationDelay: s.delay,
                        animationDuration: s.speed,
                        background: s.color,
                        opacity: s.opacity,
                      }}
                    />
                  ))}
                </div>
              </div>
            </div>
          </aside>

          {/* Centre — lamp + reading */}
          <main className="nook-read-col">
            {/* Lamp */}
            <div className="nook-lamp" aria-hidden="true">
              <div className="nook-lamp-shade">
                <div className="nook-lamp-bulb" id="nook-bulb" />
              </div>
              <div className="nook-lamp-neck" />
              <div className="nook-lamp-base" />
            </div>

            {/* Book */}
            <article className="nook-book" id="nook-book" aria-live="polite" aria-atomic="true">
              {featured ? (
                <>
                  <p className="nook-call-line" id="book-call">
                    <span className="nook-call-badge">{callBadge}</span>
                    <span className="nook-call-sep">·</span>
                    <span className="nook-call-format">{featured.f}</span>
                    {wc && <><span className="nook-call-sep">·</span><span className="nook-call-wc">{wc} words</span></>}
                  </p>
                  <h1 className="nook-title" id="book-title">{featured.t}</h1>
                  {excerpt ? (
                    <div className="nook-excerpt" id="book-excerpt">
                      <p>{excerpt}</p>
                    </div>
                  ) : (
                    <div className="nook-excerpt nook-excerpt--empty" id="book-excerpt">
                      <p>No preview available for this piece.</p>
                    </div>
                  )}
                  <div className="nook-actions">
                    {featured.readOnSite ? (
                      <button
                        className="nook-btn-read read-inline"
                        id="keep-reading"
                        data-nid={featured._nid || featured.url}
                        data-type="story"
                        data-t={featured.t}
                        data-meta={`${featured.f}${featured.wc ? ' · ' + featured.wc.toLocaleString() + ' words' : ''}`}
                        data-url={featured.url}
                      >Keep reading</button>
                    ) : (
                      <a
                        className="nook-btn-read"
                        id="keep-reading"
                        href={featured.url}
                        target="_blank"
                        rel="noopener noreferrer"
                      >Keep reading</a>
                    )}
                    <button className="nook-btn-sec" id="pull-book">Pull another book</button>
                    <button className="nook-btn-ghost" id="copy-link">Copy link</button>
                  </div>
                </>
              ) : (
                <p className="nook-excerpt--empty">The shelf is quiet tonight.</p>
              )}
            </article>

            {/* Radio */}
            <Radio radioId="nook-radio" />
          </main>

          {/* Right — dim shelf */}
          <aside className="nook-shelf-col" aria-label="Reading room shelf" aria-hidden="true">
            {shelfRows.map((row, ri) => (
              <div key={ri} className="nook-shelf-section">
                <div className="nook-shelf-row">
                  {row.map((s, si) => (
                    <div
                      key={si}
                      className="nook-spine-dim"
                      style={{
                        background: spineColor(s.f),
                        color: spineTextColor(s.f),
                        height: `${spineHeight(s.t)}px`,
                      }}
                    >
                      <span className="nook-spine-title">{s.t}</span>
                    </div>
                  ))}
                </div>
                <div className="nook-shelf-plank" />
              </div>
            ))}
          </aside>
        </div>

        {/* ── Toast ── */}
        <div className="toast" id="nook-toast" role="status" />

        {/* ── Mobile bottom tab bar ── */}
        <nav className="train-tabs nook-tabs" aria-label="Pages">
          <a href="/">Home</a>
          <a href="/train">Train</a>
          <a href="/library">Library</a>
          <a href="/lab">Lab</a>
          <a href="/nook" aria-current="page">Nook</a>
        </nav>
      </div>

      <ReaderPanel />
      <script id="nook-data" type="application/json" dangerouslySetInnerHTML={{ __html: clientJson }} />
      <Script src="/radio.js"      strategy="afterInteractive" />
      <Script src="/reader.js"     strategy="afterInteractive" />
      <Script src="/nook-intro.js" strategy="afterInteractive" />
      <Script src="/nook.js"       strategy="afterInteractive" />
    </>
  );
}
