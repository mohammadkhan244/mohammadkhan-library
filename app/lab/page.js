import Script from 'next/script';
import { getLibrary } from '../../lib/notion';
import labLines from '../../data/lab-lines.json';
import allProjects from '../../lib/projects.json';
import SiteChrome from '../components/SiteChrome';

export const revalidate = 3600;

export const metadata = {
  title: 'The Lab · Mohammad Khan',
  description: 'Tools you can use, workshops you can join, and a few things still cooking.',
};

const toolSlug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const LINK = {
  'keep-your-2027-goal-or-drop-it-decide-in-one-hour-jan-9':  'https://luma.com/zoscifq6',
  'test-your-2027-goal-before-it-costs-you-a-year-jan-9th':   'https://luma.com/zoscifq6',
  'imagining-life-with-ai-pilot-webinar-run-of-show':          'https://luma.com/f6rrsnk0',
  'making-sense-of-the-future-season-1': 'https://www.thesensemakersclub.com/discussion-groups',
  'making-sense-of-the-future-season-2': 'https://www.thesensemakersclub.com/discussion-groups',
};

const TITLE_OVERRIDE = {
  'test-your-2027-goal-before-it-costs-you-a-year-jan-9th': 'Test Your 2027 Goals in One Hour',
};

const POSTER = new Map([
  ['orbit',                                            'orbit'],
  ['the-reasoning-machine',                            'the-reasoning-machine'],
  ['write-your-future-early-warning-system',           'write-your-future-early-warning-system'],
  ['making-sense-of-the-future-season-1',              'making-sense-of-the-future-season-1'],
  ['making-sense-of-the-future-season-2',              'making-sense-of-the-future-season-2'],
  ['five-stories-strong-season-1',                     'five-stories-strong-season-1'],
  ['imagining-life-with-ai-pilot-webinar',             'imagining-life-with-ai-pilot-webinar'],
  ['imagining-life-with-ai-pilot-webinar-run-of-show', 'imagining-life-with-ai-pilot-webinar-run-of-show'],
  ['keep-your-2027-goal-or-drop-it-decide-in-one-hour-jan-9', 'goal-two-days'],
  ['test-your-2027-goal-before-it-costs-you-a-year-jan-9th',  'goal-two-days'],
]);

// Story Map is always the first tool (not in Notion)
const STORY_MAP = {
  t:   'Story Map',
  img: '/tools/posters/story-map.svg',
  url: 'https://story-graph-three.vercel.app/',
  ty:  'Digital Tool',
  st:  'Launched',
  one: 'Test a big decision before you have to live with it.',
};

export default async function LabPage() {
  const { tools: notionTools } = await getLibrary();

  // Enrich all Notion tools — no image filtering so counts match Library
  const enrichedTools = notionTools.map(t => {
    const sl = toolSlug(t.t);
    return {
      t:   TITLE_OVERRIDE[sl] ?? t.t,
      img: POSTER.has(sl) ? `/tools/posters/${POSTER.get(sl)}.svg` : (t.img || null),
      url: LINK[sl] ?? (t.url || null),
      ty:  t.ty,
      st:  t.st,
      one: labLines[sl] ?? t.one ?? '',
    };
  });

  const labTools = [STORY_MAP, ...enrichedTools];

  const labData = { tools: labTools, projects: allProjects };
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

      <div className="toast" id="toast" role="status" />

      <script id="lab-data" type="application/json" dangerouslySetInnerHTML={{ __html: labJson }} />
      <Script src="/theme.js" strategy="afterInteractive" />
      <Script src="/lab.js"   strategy="afterInteractive" />
    </>
  );
}
