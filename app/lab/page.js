import Script from 'next/script';
import { getLibrary } from '../../lib/notion';
import labLines from '../../data/lab-lines.json';
import allProjects from '../../lib/projects.json';
import LabProductGrid from './LabProductGrid';
import LabProjectGrid from './LabProjectGrid';
import SiteChrome from '../components/SiteChrome';

export const revalidate = 3600;

export const metadata = {
  title: 'The Lab · Mohammad Khan',
  description: 'Tools you can use, workshops you can join, and a few things still cooking.',
};

const toolSlug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const pillLabel = ty => {
  if (ty === 'Digital Tool') return 'Try it →';
  if (ty === 'Series')       return 'See the series →';
  if (ty === 'Workshop')     return 'See the workshop →';
  if (ty === 'Card Deck')    return 'Peek inside →';
  return 'Take a look →';
};

const LINK = {
  'keep-your-2027-goal-or-drop-it-decide-in-one-hour-jan-9':  'https://luma.com/zoscifq6',
  'test-your-2027-goal-before-it-costs-you-a-year-jan-9th':   'https://luma.com/zoscifq6',
  'imagining-life-with-ai-pilot-webinar-run-of-show':          'https://luma.com/f6rrsnk0',
  'making-sense-of-the-future-season-1': 'https://www.thesensemakersclub.com/discussion-groups',
  'making-sense-of-the-future-season-2': 'https://www.thesensemakersclub.com/discussion-groups',
};

const HIDDEN = new Set([
  'fictioneering-strategy-deck',
  'keep-your-2027-goal-or-drop-it-decide-in-one-hour-jan-9',
]);

// Display title overrides — take priority over whatever Notion returns.
const TITLE_OVERRIDE = {
  'test-your-2027-goal-before-it-costs-you-a-year-jan-9th': 'Test Your 2027 Goals in One Hour',
};

// Map slug → poster filename (without .svg). Two slugs can point to the same poster.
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

export default async function LabPage() {
  const { tools } = await getLibrary();

  // Show if Notion image exists OR a poster SVG is mapped — and not hidden
  const visible = tools.filter(t =>
    (t.img !== '' || POSTER.has(toolSlug(t.t))) && !HIDDEN.has(toolSlug(t.t))
  );

  // Pre-compute display values on the server so the client component stays lean
  const enriched = visible.map(t => {
    const sl = toolSlug(t.t);
    return {
      _slug:   sl,
      _imgSrc: POSTER.has(sl) ? `/tools/posters/${POSTER.get(sl)}.svg` : (t.img || null),
      _href:   LINK[sl] ?? (t.url || '#'),
      _line:   labLines[sl] ?? '',
      t:  TITLE_OVERRIDE[sl] ?? t.t,
      ty: t.ty,
      st: t.st,
    };
  });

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
        <LabProductGrid tools={enriched} />
        <LabProjectGrid projects={allProjects} />
      </main>
      <Script src="/theme.js" strategy="afterInteractive" />
    </>
  );
}
