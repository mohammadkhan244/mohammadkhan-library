import Script from 'next/script';
import { readFileSync } from 'fs';
import { join } from 'path';
import { getLibrary } from '../../lib/notion';
import { computeMetrics } from '../../lib/metrics';
import { benchmarks } from '../../lib/benchmarks';
import { classifyStory, classifyPost } from '../../lib/dewey';
import ReaderPanel from '../../components/ReaderPanel';

export const revalidate = 3600;

export const metadata = {
  title: 'Mohammad Khan · Library',
  description: 'Fiction, essays, tools and projects. One story a week since 2020.',
};

function loadBooks() {
  try {
    return JSON.parse(readFileSync(join(process.cwd(), 'data', 'books.json'), 'utf8'));
  } catch {
    return [];
  }
}

const normalizeTitle = t => (t || '').toLowerCase().replace(/[^a-z0-9]/g, '');

function buildShelfBooks(notionBooks, staticBooks) {
  if (!notionBooks.length) return staticBooks;
  const bjMap = {};
  for (const b of staticBooks) bjMap[normalizeTitle(b.title)] = b;
  return notionBooks.map(nb => {
    const bj = bjMap[normalizeTitle(nb.t)];
    return {
      title:    nb.t,
      authors:  nb.author || bj?.authors || '',
      rating:   nb.rating || bj?.rating  || 0,
      lastRead: nb.d      || bj?.lastRead || '',
      wc:       nb.wc     || 0,
      pages:    nb.pages  || 0,
    };
  });
}

export default async function LibraryPage() {
  const data = await getLibrary();
  const staticBooks = loadBooks();
  // Notion books are the primary shelf source; fall closed to books.json.
  const books = buildShelfBooks(data.notionBooks || [], staticBooks);
  const metrics = computeMetrics({
    stories: data.stories,
    posts: data.posts,
    tools: data.tools,
    projects: data.projects,
    booksRead: books.length,
  });
  const bm = benchmarks(metrics);

  // Add Dewey classification to each story for the Stacks shelf view
  const classifiedStories = data.stories.map(s => ({ ...s, ...classifyStory(s) }));

  // Add Dewey classification to each post for the Newsletter shelf view
  const classifiedPosts = data.posts.map(p => ({ ...p, dewey: classifyPost(p) }));

  const clientData = { ...data, stories: classifiedStories, posts: classifiedPosts, metrics, books, bm };
  const json = JSON.stringify(clientData).replace(/</g, '\\u003c');

  const fmtNum = n => n.toLocaleString();

  const metricCards = [
    { key: 'wp', raw: metrics.weeksPublished, val: fmtNum(metrics.weeksPublished), label: bm.weeksPublished?.label, cmp: bm.weeksPublished?.comparison },
    { key: 'lr', raw: metrics.longestRun,     val: fmtNum(metrics.longestRun),     label: bm.longestRun?.label,     cmp: bm.longestRun?.comparison },
    { key: 'wc', raw: metrics.words,          val: fmtNum(metrics.words),          label: bm.words?.label,          cmp: bm.words?.comparison },
    { key: 'sc', raw: metrics.stories,        val: fmtNum(metrics.stories),        label: bm.stories?.label,        cmp: bm.stories?.comparison },
    { key: 'aw', raw: metrics.avgWords,       val: fmtNum(metrics.avgWords),       label: bm.avgWords?.label,       cmp: bm.avgWords?.comparison },
    { key: 'br', raw: metrics.booksRead,      val: fmtNum(metrics.booksRead),      label: bm.booksRead?.label,      cmp: bm.booksRead?.comparison },
  ].filter(({ raw }) => raw > 0);

  return (
    <>
      {/* ── Site chrome ── */}
      <div className="train-chrome">
        <a className="train-home" href="/">
          <span className="train-name">Mohammad Khan</span>
        </a>
        <nav className="train-nav">
          <a href="/">Home</a>
          <a href="/train">Train</a>
          <a href="/library" aria-current="page">Library</a>
          <a href="/lab">Lab</a>
          <a href="/nook">Nook</a>
        </nav>
        <button id="theme-toggle" aria-label="Switch theme" className="train-theme-btn">
          <svg id="icon-sun" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>
          <svg id="icon-moon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>
        </button>
      </div>

      <header className="band">
        {metricCards.length > 0 && (
          <section className="m-stats" aria-label="Library by the numbers">
            {metricCards.map(({ key, val, label, cmp }) => (
              <div key={key} className="m-stat">
                <b>{val}</b>
                {label && <span className="m-lbl">{label}</span>}
                {cmp   && <span className="m-cmp">{cmp}</span>}
              </div>
            ))}
          </section>
        )}

        <section className="trk" aria-label="Build tracker">
          <div className="trk-hd">
            <div className="seg" role="group" aria-label="View">
              <button id="tab-tracker" aria-pressed="true">Tracker</button>
              <button id="tab-charts" aria-pressed="false">Charts</button>
            </div>
          </div>
          <div id="tracker-view">
            <div className="stats" id="stats" />
            <div className="chips" id="chips">
              <button data-k="" aria-pressed="true">Everything</button>
              <button data-k="Story" aria-pressed="false">Stories</button>
              <button data-k="Newsletter" aria-pressed="false">Newsletter</button>
              <button data-k="Tool" aria-pressed="false">Tools</button>
              <button data-k="Project" aria-pressed="false">Projects</button>
            </div>
            <div id="grid" />
            <div className="legend">
              <span>Each square is one week · tap one to see what I made</span>
              <span>Less{' '}
                <i style={{ background: 'var(--heat-0)' }} />
                <i style={{ background: 'var(--heat-1)' }} />
                <i style={{ background: 'var(--heat-2)' }} />
                <i style={{ background: 'var(--heat-3)' }} />
                <i style={{ background: 'var(--heat-4)' }} />
                {' '}More
              </span>
            </div>
            <div className="det" id="det" hidden />
          </div>
          <div id="charts-view" hidden />
        </section>
      </header>

      <nav>
        <div className="in">
          <a href="#writing">Newsletter</a>
          <a href="#stories">Stacks</a>
          <a href="#bookshelf">Books I&apos;ve read</a>
        </div>
      </nav>

      <main className="band">
        <div className="bar">
          <input id="q" type="search" placeholder="Search titles" aria-label="Search titles" />
          <button id="filter-btn" className="filter-btn" aria-expanded="false" aria-controls="filter-panel">
            Filters<span id="filter-cnt"></span>
            <svg className="filter-chevron" aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="none">
              <path d="M2 4l4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
          </button>
          <div className="seg" role="group" aria-label="View">
            <button id="vg" aria-pressed="true">Gallery</button>
            <button id="vs" aria-pressed="false">Shelf</button>
            <button id="vt" aria-pressed="false">Table</button>
          </div>
        </div>
        <div id="active-chips" className="active-chips"></div>
        <div id="filter-panel" className="filter-panel" hidden>
          <div className="filter-panel-row" id="f1-row">
            <span className="filter-row-lbl" id="f1-row-lbl"></span>
            <div id="f1" className="fc-chips" role="group" aria-label="Filter"></div>
          </div>
          <div className="filter-panel-row" id="f2-row">
            <span className="filter-row-lbl" id="f2-row-lbl"></span>
            <div id="f2" className="fc-chips" role="group" aria-label="Filter"></div>
          </div>
          <button id="filter-clear" className="filter-clear-btn" hidden>Clear all</button>
        </div>
        <div className="count" id="count" />
        <div id="out" />
      </main>

      <footer className="band">Posts open on Substack; stories open in my Notion Story Database.{data.live ? '' : ' (Snapshot — live sync starts once NOTION_TOKEN is set.)'}</footer>
      <div className="toast" id="toast" role="status" />
      <ReaderPanel />

      {/* ── Mobile bottom tabs ── */}
      <nav className="train-tabs" aria-label="Pages">
        <a href="/">Home</a>
        <a href="/train">Train</a>
        <a href="/library" aria-current="page">Library</a>
        <a href="/lab">Lab</a>
        <a href="/nook">Nook</a>
      </nav>

      {/* Redirect old Library tab links that now live elsewhere */}
      <script dangerouslySetInnerHTML={{ __html: `(function(){var h=decodeURIComponent(location.hash.slice(1));var sp=new URLSearchParams(location.search);var t=sp.get('tab')||h;if(t==='projects'){location.replace('/lab#projects');}else if(t==='tools'){location.replace('/lab#tools');}else if(t==='nook'){location.replace('/nook');}else if(t==='train'){location.replace('/train');}})();` }} />

      <script id="data" type="application/json" dangerouslySetInnerHTML={{ __html: json }} />
      <Script src="/reader.js" strategy="afterInteractive" />
      <Script src="/app.js"    strategy="afterInteractive" />
    </>
  );
}
