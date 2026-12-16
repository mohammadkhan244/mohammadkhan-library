import Script from 'next/script';
import { getSiteContent } from '../../lib/notion';
import labLines from '../../data/lab-lines.json';
import SiteChrome from '../components/SiteChrome';
import SiteQuote from '../../components/SiteQuote';

export const revalidate = 3600;

export const metadata = {
  title: 'The Lab · Mohammad Khan',
  description: 'Tools you can use, workshops you can join, and a few things still cooking.',
};

const slugify = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);

// Story Map is always the first tool (not in Notion)
const STORY_MAP = {
  id:         'story-map',
  nid:        '',
  t:          'Story Map',
  type:       'Tool',
  cat:        'Digital Tool',
  d:          '',
  end:        '',
  ongoing:    false,
  one:        'Test a big decision before you have to live with it.',
  img:        '/tools/posters/story-map.svg',
  link1Label: 'Open',
  link1:      'https://story-graph-three.vercel.app/',
  link2Label: '',
  link2:      '',
  st:         'Launched',
  body:       [],
};

export default async function LabPage() {
  const siteContent = await getSiteContent();

  // Projects: Type=Project, sorted by Start descending
  const projects = siteContent
    .filter(x => x.type === 'Project')
    .sort((a, b) => (b.d || '').localeCompare(a.d || ''));

  // Tools: Type=Tool, sorted Launched before In Development; enrich one-liner from labLines
  const notionTools = siteContent
    .filter(x => x.type === 'Tool')
    .sort((a, b) => a.st === b.st ? a.t.localeCompare(b.t) : a.st === 'Launched' ? -1 : 1)
    .map(t => ({
      ...t,
      one: labLines[t.id] ?? t.one ?? '',
    }));

  const tools = [STORY_MAP, ...notionTools];

  const labData = { tools, projects };
  const labJson = JSON.stringify(labData).replace(/</g, '\\u003c');

  return (
    <>
      <SiteChrome page="lab" />
      <main className="lb-page">
        <div className="lb-header">
          <h1 className="lb-h1">The Lab</h1>
          <p className="lb-sub">
            <strong>See what I&rsquo;m experimenting on.</strong>{' '}
            Tools you can use, workshops you can join, and a few things still cooking.
          </p>
        </div>

        {/* Tab nav */}
        <nav className="lb-tab-nav">
          <div className="in">
            <a href="#tools">Tools</a>
            <a href="#projects">Projects</a>
          </div>
        </nav>

        {/* Search + filter + view controls */}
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

      <SiteQuote variant="footer" />

      {/* Reader panel */}
      <div id="reader-panel" className="reader-panel" hidden aria-modal="true" role="dialog" aria-labelledby="reader-title">
        <div className="reader-backdrop" id="reader-backdrop"></div>
        <div className="reader-sheet">
          <button className="reader-close" id="reader-close" aria-label="Close reader">
            <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <path d="M4 4l12 12M16 4L4 16" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round"/>
            </svg>
          </button>
          <div className="reader-img-wrap" id="reader-img-wrap"></div>
          <h2 className="reader-title" id="reader-title"></h2>
          <p className="reader-meta" id="reader-meta"></p>
          <div className="reader-body" id="reader-body"></div>
          <div className="reader-nq" id="reader-nq" hidden></div>
          <div className="reader-actions" id="reader-actions"></div>
        </div>
      </div>

      <div className="toast" id="toast" role="status" />

      <script id="lab-data" type="application/json" dangerouslySetInnerHTML={{ __html: labJson }} />
      <Script src="/theme.js" strategy="afterInteractive" />
      <Script src="/lab.js"   strategy="afterInteractive" />
    </>
  );
}
