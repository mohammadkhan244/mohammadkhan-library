import { getLibrary } from '../../lib/notion';
import labLines from '../../data/lab-lines.json';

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
  'keep-your-2027-goal-or-drop-it-decide-in-one-hour-jan-9': 'https://luma.com/zoscifq6',
  'imagining-life-with-ai-pilot-webinar-run-of-show':        'https://luma.com/f6rrsnk0',
  'making-sense-of-the-future-season-1': 'https://www.thesensemakersclub.com/discussion-groups',
  'making-sense-of-the-future-season-2': 'https://www.thesensemakersclub.com/discussion-groups',
};

const HIDDEN = new Set([
  'fictioneering-strategy-deck',
  'test-your-2027-goal-before-it-costs-you-a-year-jan-9th',
]);

export default async function LabPage() {
  const { tools } = await getLibrary();
  const visible = tools.filter(t => t.img !== '' && !HIDDEN.has(toolSlug(t.t)));

  return (
    <main className="lb-page">
      <div className="lb-header">
        <h1 className="lb-h1">The Lab</h1>
        <p className="lb-sub">
          <strong>See what I&rsquo;m experimenting on.</strong>{' '}
          Tools you can use, workshops you can join, and a few things still cooking.
        </p>
      </div>
      <div className="lb-grid">
        {visible.map(t => {
          const slug = toolSlug(t.t);
          const line = labLines[slug] ?? '';
          const href = LINK[slug] ?? (t.url || '#');
          const isExt = href.startsWith('http');
          return (
            <article key={slug} className="lb-card">
              <div className="lb-card-art">
                <img
                  src={t.img}
                  alt={t.t}
                  width={600}
                  height={600}
                  className="lb-card-img"
                />
              </div>
              <div className="lb-card-body">
                <span className={`lb-card-stage lb-card-stage--${t.st === 'Launched' ? 'live' : 'cooking'}`}>
                  {t.st === 'Launched' ? 'LIVE' : 'STILL COOKING'}
                </span>
                <h2 className="lb-card-title">{t.t}</h2>
                {line && <p className="lb-card-line">{line}</p>}
                <a
                  href={href}
                  className="lb-card-pill"
                  target={isExt ? '_blank' : undefined}
                  rel={isExt ? 'noopener noreferrer' : undefined}
                >
                  {pillLabel(t.ty)}
                </a>
              </div>
            </article>
          );
        })}
      </div>
    </main>
  );
}
